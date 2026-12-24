import express from 'express';
import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import http from 'http';
import { Server as SocketServer } from 'socket.io';
import PDFDocument from 'pdfkit';
import { PassThrough } from 'stream';
import { pool } from './db.js';
import { port, host, panelVersion, adminUser, adminPassword, developmentMode, allowedPanelOrigins } from './config.js';
import { loginThrottled, registerFailedLogin, clearFailedLogins, requireApiKey, limitApiWrites, parseCookies, sessionToken, validSession, requireAdmin } from './auth.js';
import { slug, validateDepartment, generatedCatalogId, bumpCatalogVersion, bodyValues, normalizeDisplayName, safeJsonForHtml, validateEvaluationPayload, readCareerWeights, hollandFromWeights, validateRelatedCareer } from './utils.js';
import { dashboardData } from './services/dashboardData.js';
import { catalogAdminData } from './services/catalogAdminData.js';

const app = express();
app.disable('x-powered-by');
// Detrás de proxy inverso (Nginx/Caddy con HTTPS) para IP real y HSTS.
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new SocketServer(server, {
  cors: { origin: developmentMode ? true : (allowedPanelOrigins.length ? allowedPanelOrigins : false), credentials: true },
  path: '/socket.io',
});

/** Emite un evento a todos los paneles admin conectados (tiempo real). */
function notifyAdmins(event, payload = {}) {
  io.to('admins').emit(event, { ...payload, at: new Date().toISOString() });
}



const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '32kb' }));
// Aplicar encabezados también a estáticos; antes el middleware iba después de
// express.static y los archivos servidos directamente se lo saltaban.
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const proto = req.get('x-forwarded-proto') ?? req.protocol;
  if (proto === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
app.use(express.static(path.join(__dirname, '../public'), {
  // Solo public/ es visible por HTTP: src/, views/, sql/, .env y
  // node_modules jamás salen del servidor.
  dotfiles: 'deny',
  index: false,
  maxAge: '1h',
  setHeaders(res, filePath) {
    // JS/CSS y service worker siempre revalidan para que la PWA use la versión actual.
    if (filePath.endsWith('.js') || filePath.endsWith('.css')) res.setHeader('Cache-Control', 'no-cache');
  },
}));
// El favicon vive en assets/ (fuera de public/); se sirve solo ese archivo.
app.get('/assets/favicon.ico', (_req, res) => {
  res.sendFile(path.join(__dirname, '../assets/favicon.ico'));
});

// Verifica si existe una sesión administrativa activa.
app.get('/api/auth/session', (req, res) => {
  const token = parseCookies(req).app_vocacional_admin;
  if (token && validSession(token)) return res.json({ ok: true });
  res.status(401).json({ ok: false });
});

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'app-vocacional-ittux-panel' });
  } catch (error) {
    console.error('Health check: base de datos no disponible:', error.message);
    res.status(503).json({ ok: false, service: 'app-vocacional-ittux-panel' });
  }
});

// ---------------------------------------------------------------------------
// App: catálogo institucional. JSON se usa únicamente como transporte HTTP;
// la fuente maestra vive en MySQL/MariaDB y la app guarda una copia en SQLite.
// ---------------------------------------------------------------------------
app.get('/api/catalogs', requireApiKey, async (_req, res) => {
  try {
    const [[[meta]], [states], [municipalities], [schools], [languagesRaw], [questions], [careers], [departmentQuestions], [careerWeights], [careerQuestions]] = await Promise.all([
      pool.query('SELECT version, updated_at FROM catalog_meta WHERE id=1'),
      pool.query('SELECT id,name,active FROM states ORDER BY name'),
      pool.query('SELECT id,state_id,name,active FROM municipalities ORDER BY state_id,name'),
      pool.query('SELECT id,name,municipality_id,type,active FROM schools ORDER BY name'),
      pool.query('SELECT id,name,kind,variant,active FROM languages ORDER BY kind,name,variant'),
      pool.query('SELECT id,text,dimension,related_career_id,active FROM questions ORDER BY id'),
      pool.query('SELECT id,name,description,holland_code,department,website_url,active FROM careers ORDER BY name'),
      pool.query('SELECT department,question_text,updated_at FROM department_open_questions ORDER BY department'),
      pool.query('SELECT career_id,dimension,weight FROM career_riasec_weights ORDER BY career_id,dimension'),
      pool.query('SELECT career_id,question_id FROM career_questions ORDER BY career_id,question_id'),
    ]);
    const languages = languagesRaw.map(row => ({ ...row, type: row.kind }));
    res.json({
      version: meta?.version ?? 1,
      updated_at: meta?.updated_at ?? null,
      states,
      municipalities,
      schools,
      languages: languages.map(({ kind, ...row }) => row),
      questions,
      careers,
      department_questions: departmentQuestions,
      career_weights: careerWeights,
      career_questions: careerQuestions,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No fue posible obtener los catálogos' });
  }
});

// Versión ligera para que la app detecte novedades sin descargar todo el
// snapshot. La app lo consulta en vivo y al arrancar; sin red, difiere.
app.get('/api/catalog-version', requireApiKey, async (_req, res) => {
  try {
    const [[meta]] = await pool.query('SELECT version, updated_at FROM catalog_meta WHERE id=1');
    res.json({ version: meta?.version ?? 1, updated_at: meta?.updated_at ?? null });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No fue posible obtener la versión del catálogo' });
  }
});

// Estado de una sugerencia para la app: así sabe si su propuesta se aprobó
// (y deja de enviarla como pendiente) o se rechazó (y no insiste).
app.get('/api/suggestion-status', requireApiKey, async (req, res) => {
  const kind = ['escuela', 'lengua', 'idioma'].includes(req.query.kind) ? req.query.kind : null;
  const name = normalizeDisplayName(req.query.name);
  const variant = kind && kind !== 'escuela' ? (String(req.query.variant ?? '').trim() || null) : null;
  const municipalityId = req.query.municipality_id ? String(req.query.municipality_id) : null;
  const stateId = req.query.state_id ? String(req.query.state_id) : null;
  if (!kind || name.length < 2 || name.length > 200) return res.status(400).json({ error: 'Consulta inválida' });
  try {
    // El municipio es único a nivel global; si el estado viene, se valida que coincida.
    if (stateId && municipalityId) {
      const [[municipality]] = await pool.query('SELECT state_id FROM municipalities WHERE id = ? LIMIT 1', [municipalityId]);
      if (!municipality) return res.status(400).json({ error: 'Municipio desconocido' });
      if (municipality.state_id !== stateId) return res.status(400).json({ error: 'El municipio no pertenece al estado indicado' });
    }
    const [rows] = await pool.query(
      `SELECT cs.id, cs.status, cs.municipality_id FROM catalog_suggestions cs
       WHERE cs.kind = ? AND LOWER(cs.name) = LOWER(?)
         AND ((cs.variant IS NULL AND ? IS NULL) OR LOWER(cs.variant) = LOWER(?))
         AND (cs.municipality_id <=> ?)
       ORDER BY cs.id DESC LIMIT 1`,
      [kind, name, variant, variant, municipalityId],
    );
    const row = rows[0] ?? null;
    if (!row) return res.json({ status: null });
    if (row.status !== 'approved') return res.json({ status: row.status, suggestion_id: row.id });
    const [schools] = await pool.query(
      'SELECT id FROM schools WHERE (municipality_id <=> ?) AND LOWER(name) = LOWER(?) LIMIT 1',
      [row.municipality_id, name],
    );
    res.json({ status: 'approved', suggestion_id: row.id, school_id: schools[0]?.id ?? null });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No fue posible consultar el estado de la sugerencia' });
  }
});

app.post('/api/catalog-suggestions', requireApiKey, limitApiWrites, async (req, res) => {
  const kind = req.body?.kind;
  const name = normalizeDisplayName(req.body?.name);
  const variant = kind !== 'escuela' ? (String(req.body?.variant ?? '').trim() || null) : null;
  const municipalityId = req.body?.municipality_id ? String(req.body.municipality_id) : null;
  if (!['lengua', 'idioma', 'escuela'].includes(kind) || name.length < 2 || name.length > 200 || (variant && variant.length > 120) || (kind === 'escuela' && !municipalityId)) {
    return res.status(400).json({ error: 'Sugerencia inválida' });
  }
  try {
    const [existing] = kind === 'escuela'
      ? await pool.execute('SELECT id FROM schools WHERE municipality_id=? AND LOWER(name)=LOWER(?) LIMIT 1', [municipalityId, name])
      : await pool.query(
          `SELECT id FROM languages WHERE kind=? AND LOWER(name)=LOWER(?)
             AND ((variant IS NULL AND ? IS NULL) OR LOWER(variant)=LOWER(?)) LIMIT 1`,
          [kind, name, variant, variant],
        );
    if (existing.length) return res.status(200).json({ ok: true, already_exists: true });
    await pool.execute(
      `INSERT INTO catalog_suggestions(kind,name,variant,municipality_id,status) VALUES(?,?,?,?, 'pending')
       ON DUPLICATE KEY UPDATE created_at=created_at`,
      [kind, name, variant, kind === 'escuela' ? municipalityId : null],
    );
    notifyAdmins('suggestion-created', { kind, name, variant });
    res.status(201).json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No fue posible registrar la sugerencia' });
  }
});

app.post('/api/evaluations', requireApiKey, limitApiWrites, async (req, res) => {
  const body = req.body ?? {};
  const student = body.student ?? {};
  const result = body.result ?? {};
  const validationError = validateEvaluationPayload(body);
  if (validationError) return res.status(400).json({ error: validationError });

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.query('SELECT id FROM evaluations WHERE external_result_id = ? LIMIT 1', [body.result_id]);
    if (existing.length > 0) {
      await connection.rollback();
      return res.status(200).json({ ok: true, duplicated: true });
    }
    let schoolSuggestionId = null;
    let resolvedSchoolId = student.school_id ?? null;
    if (!resolvedSchoolId && student.pending_school?.name) {
      const pendingSchoolName = normalizeDisplayName(student.pending_school.name);
      // Municipio de la escuela pendiente; si la app no lo envía, el del estudiante.
      const pendingMunicipalityId = student.pending_school.municipality_id ?? student.municipality_id ?? null;
      let existingSchool = null;
      if (pendingMunicipalityId) {
        const [rows] = await connection.query(
          'SELECT id FROM schools WHERE municipality_id = ? AND LOWER(name) = LOWER(?) LIMIT 1',
          [pendingMunicipalityId, pendingSchoolName],
        );
        existingSchool = rows[0] ?? null;
      }
      if (existingSchool) {
        // La escuela ya está en el catálogo (p. ej. sugerencia aprobada y la app aún no sincronizada): reutilizarla, sin crear otra sugerencia.
        resolvedSchoolId = existingSchool.id;
      } else {
        // Misma sugerencia (tipo+nombre+municipio, nulos incluidos) según su estado:
        // pendiente se reutiliza, aprobada enlaza su escuela, rechazada no se repite.
        const [priorRows] = await connection.query(
          `SELECT id, status, municipality_id FROM catalog_suggestions
           WHERE kind='escuela' AND LOWER(name)=LOWER(?) AND (municipality_id <=> ?)
           ORDER BY id DESC LIMIT 1`,
          [pendingSchoolName, pendingMunicipalityId],
        );
        const prior = priorRows[0] ?? null;
        if (prior?.status === 'pending') {
          schoolSuggestionId = prior.id;
        } else if (prior?.status === 'approved') {
          const [schoolRows] = await connection.query(
            'SELECT id FROM schools WHERE (municipality_id <=> ?) AND LOWER(name) = LOWER(?) LIMIT 1',
            [prior.municipality_id, pendingSchoolName],
          );
          resolvedSchoolId = schoolRows[0]?.id ?? null;
        } else if (prior?.status !== 'rejected') {
          await connection.execute(
            `INSERT INTO catalog_suggestions(kind,name,municipality_id,status) VALUES('escuela',?,?,'pending')
             ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)`,
            [pendingSchoolName, pendingMunicipalityId],
          );
          const [suggestionRows] = await connection.execute(
            // <=> compara también con NULL (municipio ausente).
            `SELECT id FROM catalog_suggestions WHERE kind='escuela' AND LOWER(name)=LOWER(?) AND (municipality_id <=> ?) AND status='pending' LIMIT 1`,
            [pendingSchoolName, pendingMunicipalityId],
          );
          schoolSuggestionId = suggestionRows[0]?.id ?? null;
        }
        // rejected: se respeta el rechazo y el registro queda sin escuela.
      }
    }
    const [studentInsert] = await connection.execute(
      `INSERT INTO students (local_profile_id,name,age,gender,school_id,school_suggestion_id,state_id,municipality_id)
       VALUES (?,?,?,?,?,?,?,?)`,
      [student.local_profile_id ?? null, student.name, Number(student.age), normalizeGender(student.gender), resolvedSchoolId, schoolSuggestionId, student.state_id ?? null, student.municipality_id ?? null],
    );
    // Retrocompatible: cada entrada puede ser un string ("Mixteco") o un objeto ({name, variant}).
    const languageEntries = (list) => (Array.isArray(list) ? list : [])
      .map((item) => {
        if (item && typeof item === 'object') {
          return { name: String(item.name ?? '').trim(), variant: String(item.variant ?? '').trim() || null };
        }
        return { name: String(item ?? '').trim(), variant: null };
      })
      .filter((entry) => entry.name);
    for (const { name, variant } of languageEntries(student.languages)) {
      await connection.execute('INSERT INTO student_languages (student_id, kind, name, variant) VALUES (?, ?, ?, ?)', [studentInsert.insertId, 'lengua', name, variant]);
    }
    for (const { name, variant } of languageEntries(student.idioms)) {
      await connection.execute('INSERT INTO student_languages (student_id, kind, name, variant) VALUES (?, ?, ?, ?)', [studentInsert.insertId, 'idioma', name, variant]);
    }
    const quality = body.quality ?? {};
    const [evaluationInsert] = await connection.execute(
      `INSERT INTO evaluations
      (external_result_id,session_id,student_id,holland_code,score_r,score_i,score_a,score_s,score_e,score_c,top_career_id,top_career_name,top_career_affinity,longstring,irv,duration_seconds,answered_count,completed_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        body.result_id, body.session_id, studentInsert.insertId, result.holland_code ?? '',
        Number(result.score_r ?? 0), Number(result.score_i ?? 0), Number(result.score_a ?? 0),
        Number(result.score_s ?? 0), Number(result.score_e ?? 0), Number(result.score_c ?? 0),
        result.top_career_id ?? null, result.top_career_name, Number(result.top_career_affinity ?? 0),
        quality.longstring ?? null,
        quality.irv != null ? Number(quality.irv) : null,
        quality.duration_seconds ?? null,
        quality.answered_count ?? null,
        new Date(body.completed_at ?? Date.now()),
      ],
    );
    // Respuestas por pregunta en el orden presentado (confiabilidad/análisis de ítems).
    const itemAnswers = Array.isArray(body.item_answers) ? body.item_answers : [];
    for (let index = 0; index < itemAnswers.length; index++) {
      const item = itemAnswers[index];
      await connection.execute(
        'INSERT INTO evaluation_item_answers (evaluation_id,question_id,dimension,value,position_order) VALUES (?,?,?,?,?)',
        [evaluationInsert.insertId, item.question_id, item.dimension.toUpperCase(), Number(item.value), index],
      );
    }
    for (const item of Array.isArray(body.career_open_answers) ? body.career_open_answers : []) {
      const careerId = String(item?.career_id ?? '').trim();
      const answer = String(item?.answer ?? '').trim();
      if (careerId && answer) {
        const questionText = String(item?.question_text ?? '').trim();
        await connection.execute(
          `INSERT INTO evaluation_open_answers(evaluation_id,career_id,question_text,answer)
           SELECT ?, c.id,
                  COALESCE(NULLIF(?,''), dq.question_text),
                  ?
             FROM careers c
             LEFT JOIN department_open_questions dq ON dq.department=c.department
            WHERE c.id=?`,
          [evaluationInsert.insertId, questionText, answer, careerId],
        );
      }
    }
    await connection.commit();
    // Notificar en tiempo real a los paneles admin conectados
    notifyAdmins('new-evaluation', {
      id: evaluationInsert.insertId,
      result_id: body.result_id,
      holland_code: result.holland_code ?? '',
      top_career_name: result.top_career_name,
      school_name: student.school ?? null,
      state_name: student.state ?? null,
      municipality_name: student.municipality ?? null,
      completed_at: body.completed_at ?? new Date().toISOString(),
    });
    res.status(201).json({ ok: true });
  } catch (error) {
    await connection.rollback();
    console.error(error);
    res.status(500).json({ error: 'No fue posible guardar la evaluación' });
  } finally {
    connection.release();
  }
});

app.get('/api/dashboard/summary', requireAdmin, async (req, res) => {
  try { res.json(await dashboardData(req.query)); }
  catch (error) { console.error(error); res.status(500).json({ error: 'Error consultando estadísticas' }); }
});

app.get('/login', (req, res) => {
  if (!adminUser || !adminPassword) return res.redirect('/');
  const token = parseCookies(req).app_vocacional_admin;
  if (token && validSession(token)) return res.redirect('/');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.render('login', { error: null });
});
app.post('/login', (req, res) => {
  if (loginThrottled(req.ip)) {
    return res.status(429).render('login', { error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' });
  }
  const user = String(req.body.user ?? '');
  const password = String(req.body.password ?? '');
  if (user !== adminUser || password !== adminPassword) {
    registerFailedLogin(req.ip);
    return res.status(401).render('login', { error: 'Usuario o contraseña incorrectos.' });
  }
  clearFailedLogins(req.ip);
  // Secure solo cuando la petición llega por HTTPS (req.secure respeta
  // `trust proxy` tras ngrok/Nginx); por HTTP local la cookie sigue usable.
  const secureFlag = req.secure ? '; Secure' : '';
  // Sin Max-Age/Expires: cookie de sesión del navegador. El token firmado
  // mantiene además un vencimiento absoluto de 8 horas (validSession).
  res.setHeader('Set-Cookie', `app_vocacional_admin=${encodeURIComponent(sessionToken())}; HttpOnly; SameSite=Lax; Path=/${secureFlag}`);
  res.redirect('/');
});
app.post('/logout', (req, res) => {
  const secureFlag = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `app_vocacional_admin=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`);
  res.redirect('/login');
});

app.get('/', requireAdmin, async (req, res) => {
  try {
    const [data, catalogs] = await Promise.all([dashboardData(req.query), catalogAdminData(req.query)]);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const dashboardPayload = {
      careers: data.careers,
      schools: data.schools,
      provenance: data.provenance,
      profiles: data.profiles,
      genders: data.genders,
      affinity: data.affinity,
      languages: data.languages,
      idioms: data.idioms,
      municipalities: catalogs.municipalities,
      schoolCatalog: catalogs.schools,
    };
    res.render('dashboard', {
      data,
      catalogs,
      filters: req.query,
      panelVersion,
      dashboardJson: safeJsonForHtml(dashboardPayload),
    });
  } catch (error) {
    console.error(error);
    res.status(500).send('No fue posible cargar el panel.');
  }
});

// Género: solo las tres formas de la app (sin importar mayúsculas); vacío o
// desconocido queda NULL («No especificado»), nunca «Otro» por defecto.
function normalizeGender(value) {
  const clean = String(value ?? '').trim().toLocaleLowerCase('es-MX');
  if (clean === 'masculino') return 'Masculino';
  if (clean === 'femenino') return 'Femenino';
  if (clean === 'otro') return 'Otro';
  return null;
}

// Variante de lengua/idioma: nula = sin variante. El UNIQUE(kind,name,variant)
// de MySQL no impide duplicar nulos, por eso se verifica aqui (con cuidado de nulos).
async function assertLanguageUnique(kind, name, variant, excludeId = null) {
  const cleanKind = String(kind ?? '').trim();
  const cleanName = String(name ?? '').trim();
  const cleanVariant = String(variant ?? '').trim() || null;
  if (!['lengua', 'idioma'].includes(cleanKind)) throw new Error('Selecciona un tipo válido.');
  if (!cleanName) throw new Error('El nombre es obligatorio.');
  const [rows] = await pool.query(
    `SELECT id FROM languages
     WHERE kind = ? AND LOWER(name) = LOWER(?)
       AND ((variant IS NULL AND ? IS NULL) OR LOWER(variant) = LOWER(?))
       ${excludeId ? 'AND id <> ?' : ''}
     LIMIT 1`,
    excludeId ? [cleanKind, cleanName, cleanVariant, cleanVariant, excludeId] : [cleanKind, cleanName, cleanVariant, cleanVariant],
  );
  if (rows.length) throw new Error('Ya existe esta lengua o idioma con esa variante.');
  return { kind: cleanKind, name: cleanName, variant: cleanVariant };
}

const simpleCatalogs = {
  states: { table: 'states', fields: ['id','name','active'] },
  municipalities: { table: 'municipalities', fields: ['id','state_id','name','active'] },
  schools: { table: 'schools', fields: ['id','name','municipality_id','type','active'] },
  languages: { table: 'languages', fields: ['id','name','kind','variant','active'] },
};

app.post('/api/admin/catalog/:type', requireAdmin, async (req, res) => {
  const type = req.params.type;
  try {
    if (type === 'careers') {
      const id = `${slug(req.body.name) || 'career'}_${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`.slice(0,80);
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const weights = readCareerWeights(req.body);
        const hollandCode = hollandFromWeights(weights);
        if (!String(req.body.name ?? '').trim()) throw new Error('El nombre de la carrera es obligatorio.');
        const department = validateDepartment(req.body.department);
        await connection.execute(
          'INSERT INTO careers(id,name,description,holland_code,department,website_url,active) VALUES(?,?,?,?,?,?,?)',
          [id, String(req.body.name).trim(), req.body.description ?? '', hollandCode, department, req.body.website_url || null, Number(req.body.active ?? 1)],
        );
        for (const dim of ['R','I','A','S','E','C']) {
          await connection.execute('INSERT INTO career_riasec_weights(career_id,dimension,weight) VALUES(?,?,?)', [id, dim, weights[dim]]);
        }
        const questionIds = String(req.body.question_ids ?? '').split(',').map(x=>Number(x.trim())).filter(Number.isInteger);
        for (const questionId of questionIds) {
          await connection.execute('INSERT IGNORE INTO career_questions(career_id,question_id) VALUES(?,?)', [id, questionId]);
        }
        await bumpCatalogVersion(connection);
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally { connection.release(); }
      notifyAdmins('catalog-updated', { type: 'careers', action: 'create', id });
      return res.status(201).json({ ok: true, id });
    }
    if (type === 'questions') {
      const connection = await pool.getConnection();
      try {
        const text = String(req.body.text ?? '').trim();
        const dimension = String(req.body.dimension ?? '').toUpperCase();
        if (!text) throw new Error('El texto de la pregunta es obligatorio.');
        if (!['R','I','A','S','E','C'].includes(dimension)) throw new Error('Dimensión RIASEC inválida.');
        const related = await validateRelatedCareer(connection, req.body.related_career_id || null);
        const [[maxRow]] = await connection.query('SELECT COALESCE(MAX(id),0) max_id FROM questions');
        const id = Number(maxRow.max_id) + 1;
        await connection.execute('INSERT INTO questions(id,text,dimension,related_career_id,active) VALUES(?,?,?,?,?)', [id,text,dimension,related,Number(req.body.active ?? 1)]);
        await bumpCatalogVersion(connection);
        notifyAdmins('catalog-updated', { type: 'questions', action: 'create', id });
        return res.status(201).json({ok:true,id});
      } finally { connection.release(); }
    }
    const cfg = simpleCatalogs[type];
    if (!cfg) return res.status(404).json({ error: 'Catálogo no soportado' });
    const values = bodyValues(cfg.fields, req.body);
    if (type === 'languages') {
      const checked = await assertLanguageUnique(values.kind, values.name, values.variant);
      values.kind = checked.kind;
      values.name = checked.name;
      values.variant = checked.variant;
    }
    values.id = generatedCatalogId(type, values.name || values.text);
    const fields = Object.keys(values);
    await pool.execute(`INSERT INTO ${cfg.table} (${fields.join(',')}) VALUES (${fields.map(()=>'?').join(',')})`, fields.map(f => values[f]));
    await bumpCatalogVersion();
    notifyAdmins('catalog-updated', { type, action: 'create', id: values.id });
    res.status(201).json({ ok: true, id: values.id });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: error.sqlMessage ?? error.message ?? 'No fue posible crear el registro' });
  }
});

app.put('/api/admin/catalog/:type/:id', requireAdmin, async (req, res) => {
  const type = req.params.type;
  const id = req.params.id;
  try {
    if (type === 'careers') {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const weights = readCareerWeights(req.body);
        const hollandCode = hollandFromWeights(weights);
        if (!String(req.body.name ?? '').trim()) throw new Error('El nombre de la carrera es obligatorio.');
        const department = validateDepartment(req.body.department);
        await connection.execute(
          'UPDATE careers SET name=?,description=?,holland_code=?,department=?,website_url=?,active=? WHERE id=?',
          [String(req.body.name).trim(), req.body.description ?? '', hollandCode, department, req.body.website_url || null, Number(req.body.active ?? 1), id],
        );
        for (const dim of ['R','I','A','S','E','C']) {
          await connection.execute('INSERT INTO career_riasec_weights(career_id,dimension,weight) VALUES(?,?,?) ON DUPLICATE KEY UPDATE weight=VALUES(weight)', [id, dim, weights[dim]]);
        }
        if (req.body.question_ids !== undefined) {
          await connection.execute('DELETE FROM career_questions WHERE career_id=?', [id]);
          const questionIds = String(req.body.question_ids ?? '').split(',').map(x=>Number(x.trim())).filter(Number.isInteger);
          for (const questionId of questionIds) {
            await connection.execute('INSERT IGNORE INTO career_questions(career_id,question_id) VALUES(?,?)', [id, questionId]);
          }
        }
        await bumpCatalogVersion(connection);
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally { connection.release(); }
      notifyAdmins('catalog-updated', { type: 'careers', action: 'update', id: req.params.id });
      return res.json({ ok: true });
    }
    if (type === 'questions') {
      const connection = await pool.getConnection();
      try {
        const text = String(req.body.text ?? '').trim();
        const dimension = String(req.body.dimension ?? '').toUpperCase();
        if (!text) throw new Error('El texto de la pregunta es obligatorio.');
        if (!['R','I','A','S','E','C'].includes(dimension)) throw new Error('Dimensión RIASEC inválida.');
        const related = await validateRelatedCareer(connection, req.body.related_career_id || null);
        await connection.execute('UPDATE questions SET text=?,dimension=?,related_career_id=?,active=? WHERE id=?', [text,dimension,related,Number(req.body.active ?? 1),id]);
        await bumpCatalogVersion(connection);
        notifyAdmins('catalog-updated', { type: 'questions', action: 'update', id });
        return res.json({ok:true});
      } finally { connection.release(); }
    }
    const cfg = simpleCatalogs[type];
    if (!cfg) return res.status(404).json({ error: 'Catálogo no soportado' });
    const values = bodyValues(cfg.fields.filter(f => f !== 'id'), req.body);
    if (type === 'languages') {
      const [[current]] = await pool.query('SELECT kind,name,variant FROM languages WHERE id = ? LIMIT 1', [id]);
      if (!current) throw new Error('Registro no encontrado.');
      const merged = { ...current, ...values };
      const checked = await assertLanguageUnique(merged.kind, merged.name, merged.variant, id);
      values.kind = checked.kind;
      values.name = checked.name;
      values.variant = checked.variant;
    }
    const fields = Object.keys(values);
    if (!fields.length) return res.status(400).json({ error: 'Sin cambios' });
    await pool.execute(`UPDATE ${cfg.table} SET ${fields.map(f=>`${f}=?`).join(',')} WHERE id=?`, [...fields.map(f => values[f]), id]);
    await bumpCatalogVersion();
    notifyAdmins('catalog-updated', { type, action: 'update', id });
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: error.sqlMessage ?? error.message ?? 'No fue posible actualizar' });
  }
});

app.put('/api/admin/department-questions/:department', requireAdmin, async (req, res) => {
  try {
    const department = validateDepartment(req.params.department);
    const questionText = String(req.body.question_text ?? '').trim();
    if (!questionText) return res.status(400).json({ error: 'La pregunta es obligatoria.' });
    if (questionText.length > 800) return res.status(400).json({ error: 'La pregunta es demasiado larga.' });
    await pool.execute(
      `INSERT INTO department_open_questions(department,question_text)
       VALUES(?,?)
       ON DUPLICATE KEY UPDATE question_text=VALUES(question_text)`,
      [department, questionText],
    );
    await bumpCatalogVersion();
    notifyAdmins('catalog-updated', { type: 'department-questions', action: 'update', department });
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: error.sqlMessage ?? error.message ?? 'No fue posible guardar la pregunta departamental' });
  }
});

app.delete('/api/admin/catalog/:type/:id', requireAdmin, async (req, res) => {
  const type = req.params.type;
  const cfg = type === 'careers' ? { table: 'careers' } : type === 'questions' ? { table: 'questions' } : simpleCatalogs[type];
  if (!cfg) return res.status(404).json({ error: 'Catálogo no soportado' });
  try {
    // Baja lógica: la app recibe active=0 y deja de mostrar el registro sin romper históricos.
    await pool.execute(`UPDATE ${cfg.table} SET active=0 WHERE id=?`, [req.params.id]);
    await bumpCatalogVersion();
    notifyAdmins('catalog-updated', { type, action: 'delete', id: req.params.id });
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: error.sqlMessage ?? 'No fue posible dar de baja' });
  }
});

app.post('/api/admin/suggestions/:id/:action', requireAdmin, async (req, res) => {
  const action = req.params.action;
  if (!['approve','reject'].includes(action)) return res.status(400).json({ error: 'Acción inválida' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT * FROM catalog_suggestions WHERE id=? FOR UPDATE', [req.params.id]);
    if (!rows.length) { await connection.rollback(); return res.status(404).json({ error: 'Sugerencia no encontrada' }); }
    const item = rows[0];
    if (action === 'approve') {
      const id = `${item.kind}_${slug(item.name)}_${String(item.id).padStart(3,'0')}`.slice(0,80);
      if (item.kind === 'escuela') {
        // Si la escuela ya existe (sugerencia duplicada aprobada antes), reutilizar su ID:
        // un INSERT con ON DUPLICATE KEY no crea la fila nueva y el ID generado quedaría huérfano.
        const [existingSchools] = await connection.execute(
          'SELECT id FROM schools WHERE municipality_id = ? AND LOWER(name) = LOWER(?) LIMIT 1',
          [item.municipality_id, item.name],
        );
        const schoolId = existingSchools[0]?.id ?? id;
        if (existingSchools.length) {
          await connection.execute('UPDATE schools SET active = 1 WHERE id = ?', [schoolId]);
        } else {
          await connection.execute(
            'INSERT INTO schools(id,name,municipality_id,active) VALUES(?,?,?,1)',
            [schoolId, item.name, item.municipality_id],
          );
        }
        await connection.execute('UPDATE students SET school_id=?, school_suggestion_id=NULL WHERE school_suggestion_id=?', [schoolId, item.id]);
      } else {
        // Igual que escuelas: reutilizar la fila ya registrada (con o sin variante).
        // ON DUPLICATE KEY no protege la variante NULL: MySQL trata cada NULL como distinto.
        const itemVariant = item.variant ?? null;
        const [existingLanguages] = await connection.query(
          `SELECT id FROM languages WHERE kind = ? AND LOWER(name) = LOWER(?)
             AND ((variant IS NULL AND ? IS NULL) OR LOWER(variant) = LOWER(?)) LIMIT 1`,
          [item.kind, item.name, itemVariant, itemVariant],
        );
        if (existingLanguages.length) {
          await connection.execute('UPDATE languages SET active = 1 WHERE id = ?', [existingLanguages[0].id]);
        } else {
          await connection.execute(
            'INSERT INTO languages(id,name,kind,variant,active) VALUES(?,?,?,?,1)',
            [id, item.name, item.kind, itemVariant],
          );
        }
      }
      await connection.execute("UPDATE catalog_suggestions SET status='approved',reviewed_at=CURRENT_TIMESTAMP WHERE id=?", [item.id]);
      await bumpCatalogVersion(connection);
    } else {
      await connection.execute("UPDATE catalog_suggestions SET status='rejected',reviewed_at=CURRENT_TIMESTAMP WHERE id=?", [item.id]);
      if (item.kind === 'escuela') {
        // Al rechazar no se debe seguir mostrando ese nombre como escuela válida:
        // si la escuela ya existe se enlaza a ella; si no, se desvincula.
        let existingSchool = null;
        if (item.municipality_id) {
          const [rows] = await connection.execute(
            'SELECT id FROM schools WHERE municipality_id = ? AND LOWER(name) = LOWER(?) LIMIT 1',
            [item.municipality_id, item.name],
          );
          existingSchool = rows[0] ?? null;
        }
        await connection.execute(
          'UPDATE students SET school_id = ?, school_suggestion_id = NULL WHERE school_suggestion_id = ?',
          [existingSchool?.id ?? null, item.id],
        );
      }
    }
    await connection.commit();
    notifyAdmins('suggestion-updated', {
      id: item.id,
      action,
      kind: item.kind,
      name: item.name,
      variant: item.variant ?? null,
      catalogChanged: action === 'approve',
    });
    if (action === 'approve') {
      notifyAdmins('catalog-updated', { type: item.kind === 'escuela' ? 'schools' : 'languages', action: 'create', name: item.name });
    }
    res.json({ ok: true });
  } catch (error) {
    await connection.rollback();
    console.error(error);
    res.status(400).json({ error: error.sqlMessage ?? 'No fue posible revisar la sugerencia' });
  } finally { connection.release(); }
});


// ─── Estado en vivo + sugerencias (refresco sin recargar la página) ─────────
app.get('/api/admin/live-state', requireAdmin, async (req, res) => {
  try {
    const [metaResult, pendingResult, totalsResult] = await Promise.all([
      pool.query('SELECT version, updated_at FROM catalog_meta WHERE id=1'),
      pool.query("SELECT COUNT(*) AS c FROM catalog_suggestions WHERE status='pending'"),
      pool.query(`SELECT COUNT(*) total_evaluations,
                         COUNT(DISTINCT COALESCE(sc.name,cs.name)) schools,
                         COUNT(DISTINCT e.holland_code) profiles,
                         ROUND(AVG(e.top_career_affinity),1) average_affinity
                    FROM evaluations e JOIN students s ON s.id=e.student_id LEFT JOIN schools sc ON sc.id=s.school_id LEFT JOIN catalog_suggestions cs ON cs.id=s.school_suggestion_id`),
    ]);
    const meta = metaResult[0][0] ?? {};
    const pending = pendingResult[0][0] ?? {};
    const totals = totalsResult[0][0] ?? {};
    res.json({
      catalogVersion: meta.version ?? 1,
      catalogUpdatedAt: meta.updated_at ?? null,
      pendingSuggestions: Number(pending.c ?? 0),
      totals: {
        total_evaluations: Number(totals.total_evaluations ?? 0),
        schools: Number(totals.schools ?? 0),
        profiles: Number(totals.profiles ?? 0),
        average_affinity: totals.average_affinity != null ? Number(totals.average_affinity) : null,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No fue posible obtener el estado en vivo' });
  }
});

app.get('/api/admin/suggestions', requireAdmin, async (_req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT cs.id, cs.kind, cs.name, cs.variant, cs.municipality_id, m.name municipality_name, st.name state_name, cs.status, cs.created_at, cs.reviewed_at FROM catalog_suggestions cs LEFT JOIN municipalities m ON m.id=cs.municipality_id LEFT JOIN states st ON st.id=m.state_id ORDER BY FIELD(status,'pending','approved','rejected'), created_at DESC LIMIT 200",
    );
    res.json({ suggestions: rows });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No fue posible listar sugerencias' });
  }
});

// ─── Reporte PDF (plantilla formal + gráficos + encabezado/pie) ───────────────
app.get('/api/admin/report.pdf', requireAdmin, async (req, res) => {
  try {
    const data = await dashboardData(req.query);
    const filters = req.query ?? {};

    // Resolver nombres legibles de filtros (si vienen como id)
    let filterLabels = {
      state: filters.state || null,
      municipality: filters.municipality || null,
      school: filters.school || null,
      profile: filters.profile || null,
      career: filters.career || null,
      gender: filters.gender ? (filters.gender === 'sin_dato' ? 'No especificado' : filters.gender) : null,
      from: filters.from || null,
      to: filters.to || null,
    };
    try {
      if (filters.state) {
        const [[r]] = await pool.query('SELECT name FROM states WHERE id=? LIMIT 1', [filters.state]);
        if (r?.name) filterLabels.state = r.name;
      }
      if (filters.municipality) {
        const [[r]] = await pool.query('SELECT name FROM municipalities WHERE id=? LIMIT 1', [filters.municipality]);
        if (r?.name) filterLabels.municipality = r.name;
      }
      if (filters.school) {
        const [[r]] = await pool.query('SELECT name FROM schools WHERE id=? LIMIT 1', [filters.school]);
        if (r?.name) filterLabels.school = r.name;
      }
      if (filters.career) {
        const [[r]] = await pool.query('SELECT name FROM careers WHERE id=? LIMIT 1', [filters.career]);
        if (r?.name) filterLabels.career = r.name;
      }
    } catch (_) { /* nombres opcionales */ }

    const doc = new PDFDocument({
      size: 'A4',
      bufferPages: true,
      // Membretada §4.2 del Manual TecNM: la banda superior aloja el
      // encabezado institucional y la inferior el pie con filete y domicilio.
      margins: { top: 200, bottom: 130, left: 50, right: 50 },
      info: {
        Title: 'Reporte de orientación vocacional — App Vocacional ITTUX',
        Author: 'Instituto Tecnológico de Tuxtepec',
        Subject: 'Estadísticas de evaluaciones RIASEC filtradas',
        Creator: 'App Vocacional ITTUX Admin Panel',
      },
    });
    // Noto Sans: tipografía oficial del Manual de Identidad Gráfica TecNM.
    doc.registerFont('Noto', path.join(__dirname, '../fonts/NotoSans-Regular.ttf'));
    doc.registerFont('Noto-Bold', path.join(__dirname, '../fonts/NotoSans-Bold.ttf'));
    doc.registerFont('Noto-Italic', path.join(__dirname, '../fonts/NotoSans-Italic.ttf'));
    doc.registerFont('Noto-BoldItalic', path.join(__dirname, '../fonts/NotoSans-BoldItalic.ttf'));
    // Fecha local (no UTC): toISOString() desfazaba el folio y el nombre de
    // archivo respecto del texto del encabezado («22 de septiembre» vs
    // «RV-…-09-23»). Se declara antes de usarse en `filename`.
    const today = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const timePart = `${pad(today.getHours())}${pad(today.getMinutes())}${pad(today.getSeconds())}`;
    const filename = `reporte-vocacional-ittux-${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}-${timePart}.pdf`;
    // El PDF se arma completo en memoria y sólo se envía si terminó sin
    // errores: si algo falla a mitad del dibujo se responde 500 (JSON)
    // en vez de entregar un archivo truncado/corrupto al navegador.
    const pdfChunks = [];
    const pdfStream = new PassThrough();
    pdfStream.on('data', (chunk) => pdfChunks.push(chunk));
    const pdfReady = new Promise((resolve, reject) => {
      pdfStream.on('end', resolve);
      pdfStream.on('error', reject);
      doc.on('error', reject);
    });
    pdfReady.catch(() => {});   // evita unhandledRejection si se aborta antes
    doc.pipe(pdfStream);

    const ASSET = (name) => path.join(__dirname, '../assets', name);
    // Paleta oficial (Manual de Identidad Gráfica TecNM 2026, §2.3 Colores):
    //  · Pantone 294 C = RGB(27,57,106) = #1B396A (coincide con los PNG de
    //    ../assets, cuya tinta institucional mide exactamente lo mismo).
    //  · Cool Gray 10 C = #807E82, Negro 100% = #000000.
    //  · Guinda SEP = #A61D49, medida sobre el filete del pie de §4.2.
    const BLUE = '#1B396A';
    const GUINDA = '#A61D49';
    const GREEN = '#1B396A';   // serie de datos: se usa la azul institucional
    const INK = '#1a2432';
    const MUTED = '#5a6675';
    const LINE = '#c9d3e0';
    const BAR = '#1B396A';
    const BAR_BG = '#e6eaf3';
    const pageW = doc.page.width;
    const pageH = doc.page.height;
    const marginL = 50;
    const marginR = 50;
    const contentW = pageW - marginL - marginR;
    // Límite de contenido = maxY() de PDFKit; se usa en los saltos manuales.
    // Debe coincidir con margins.bottom si no, el pie invadiría el cuerpo.
    const bottomLimit = pageH - 130;

    const generatedAt = new Date().toLocaleString('es-MX', {
      dateStyle: 'long',
      timeStyle: 'short',
    });
    const issuedDate = new Date().toLocaleDateString('es-MX', {
      day: '2-digit', month: 'long', year: 'numeric',
    });
    // Folio único por segundo de emisión: RV-YYYY-MM-DD-HHMMSS (fecha local `today`, igual que `filename`).
    const reportFolio = `RV-${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}-${timePart}`;

    // Proporciones (ancho/alto) de los PNG en ../assets, para colocarlos sin
    // deformarlos aunque solo se indique una dimensión.
    const ASPECT = {
      sep: 4.8326,       // sep_educacion.png
      tecnm: 2.2627,     // tecnm_horizontal.png
      escudo: 1.1029,    // escudo_nacional_gris.png
      wordmark: 4.0623,  // tecnm_ittux_wordmark.png
      certIg: 1.5574,    // cert_igualdad.png
      certLp: 1.6304,    // cert_libreplastico.png
    };

    /**
     * Encabezado institucional — Manual de Identidad Gráfica TecNM 2026,
     * §4.2 «Hoja membretada IT Federal y Centro» (medido sobre el manual):
     *   · Izquierda: logotipo Educación (SEP) 50..219 x 55..88 ⟩ filete
     *     vertical dorado en x 233, y 58..85 ⟩ logotipo TecNM 248..314.
     *   · Derecha: escudo en gris 40..108, nombre del plantel en negrita
     *     (negro, no azul) y, debajo, unidad responsable, lugar/fecha y
     *     folio, todo alineado a la derecha.
     *   · §4.2 NO lleva filete de cierre bajo el encabezado: el cuerpo
     *     arranca directamente en y 207.
     */
    function drawHeader() {
      const RX = pageW - marginR;
      // Logo TecNM más grande para que el texto del bloque derecho empiece en x≈236 (como el PDF aprobado)
      const logoH = 78;
      const logoW = Math.round(logoH * ASPECT.tecnm * 100) / 100; // tecm_horizontal.png
      const textX = marginL + logoW + 12;

      // Logo TecNM a la izquierda del encabezado
      doc.image(ASSET('tecnm_horizontal.png'), marginL, 30, { width: logoW, height: logoH });

      // Título en 3 líneas — fuente 14pt en negrita, color azul institucional (#1B396A), alineado a la derecha del bloque (como el PDF aprobado)
      doc.fillColor(BLUE).font('Noto-Bold').fontSize(14)
        .text('Instituto Tecnológico de Tuxtepec -', textX, 40, { width: RX - textX, align: 'right' });
      doc.fillColor(BLUE).font('Noto-Bold').fontSize(14)
        .text('Sistema de reportes de la plataforma', textX, 64, { width: RX - textX, align: 'right' });
      doc.fillColor(BLUE).font('Noto-Bold').fontSize(14)
        .text('integral de orientación vocacional', textX, 88, { width: RX - textX, align: 'right' });

      // Unidad responsable — fuente 9pt, alineada a la derecha del bloque
      doc.fillColor(INK).font('Noto').fontSize(9)
        .text('Subdirección de Planeación y Vinculación', textX, 120, { width: RX - textX, align: 'right' });
      doc.fillColor(INK).font('Noto').fontSize(9)
        .text('Departamento de Servicios Escolares', textX, 134, { width: RX - textX, align: 'right' });

      // Fecha y folio en líneas separadas dentro del bloque derecho, ambos alineados a la derecha
      doc.fillColor(INK).font('Noto').fontSize(9)
        .text(`Tuxtepec, Oaxaca, ${issuedDate}`, textX, 154, { width: RX - textX, align: 'right' });
      doc.fillColor(INK).font('Noto').fontSize(9)
        .text(`Reporte No. ${reportFolio}`, textX, 168, { width: RX - textX, align: 'right' });

      // 1-2 renglones vacíos antes del contenido (espacio de separación del encabezado)
      doc.x = marginL;
      doc.y = 204;
      doc.fillColor(INK);
    }

    /**
     * Pie institucional — §4.2 «Hoja membretada», geometría medida sobre el
     * manual (carta, en pts):
     *   · logotipo del plantel a la izquierda, x 46..192, tocando el filete;
     *   · filete guinda #A61D49 de x 190 a 574, grosor 3.6, y 720;
     *   · domicilio y contacto ALINEADOS A LA IZQUIERDA bajo el filete,
     *     arrancando en el mismo x en que éste empieza (no centrados);
     *   · logos de certificación sobre el filete, alineados a la derecha.
     *
     * BUG DE PÁGINAS FANTASMA: PDFKit evalúa
     *   `if (document.y > page.maxY() || y + lineHeight > maxY) nextSection()`
     * con `maxY() = height − margins.bottom`. Cualquier `doc.text()` con y
     * dentro de la banda del pie superaba maxY y creaba una página nueva por
     * cada llamada (5 págs × 3 textos = 15 fantasma → 20 totales, y
     * «Página 1 de 5» porque bufferedPageRange() se lee antes del bucle).
     * Se anula el margen inferior sólo durante el dibujo del pie y se
     * restaura después. Sin save()/restore(): con bufferPages + switchToPage
     * esos operadores caían en streams de página equivocados.
     */
      function drawFooter() {
      const range = doc.bufferedPageRange();
      const RX = pageW - marginR;
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;

      const footerY = pageH - 34;
      // Logo ITTUX cuadrado, tamaño reducido para coincidir con el PDF aprobado
      const logoH = 80;
      const logoW = logoH; // cuadrado: mismo ancho que alto
      const lineX = marginL + logoW + 12;

      // Calcular ancho del paginado UNA SOLA VEZ antes del bucle
      // (evita problemas de widthOfString dentro de switchToPage con bufferedPageRange)
      const fontSize = 7;
      doc.font('Noto').fontSize(fontSize);
      const pageNumSample = 'Página 99 de 99';
      const pageNumWidth = doc.widthOfString(pageNumSample);
      const pageNumX = RX - pageNumWidth - 10;

      for (let i = 0; i < range.count; i++) {
        doc.switchToPage(range.start + i);

        // Logo ITTUX cuadrado a la izquierda del pie
        const logoTopY = footerY - logoH + 2;
        doc.image(ASSET('ITTUX.png'), marginL, logoTopY, { width: logoW, height: logoH });

        // Línea divisoria roja (guinda) a la MITAD del logo ITTUX
        const lineY = logoTopY + logoH / 2;
        doc.strokeColor(GUINDA).lineWidth(1.2)
          .moveTo(lineX, lineY)
          .lineTo(RX, lineY)
          .stroke();

        // Dirección y contacto inmediatamente debajo de la línea
        const fullAddress = 'Calzada Dr. Víctor Bravo Ahuja No. 561, Col. Predio el Paraíso, C.P. 68350, San Juan Bautista Tuxtepec, Oaxaca. Tel. 287 875 6191, 287 52170 y 287 875 1880 ext. 110  e-mail: ';
        const email = 'escolares@tuxtepec.tecnm.mx';
        const separator = '  |  ';
        const url = 'www.tuxtepec.tecnm.mx';

        doc.font('Noto').fontSize(fontSize);
        doc.text(fullAddress, lineX, lineY + 1.5, { continued: true });

        doc.font('Noto-Bold').fontSize(fontSize);
        doc.text(email, { continued: true });

        doc.font('Noto').fontSize(fontSize);
        doc.text(separator, { continued: true });

        // Último segmento SIN continued: true → cierra la cadena
        doc.font('Noto-Bold').fontSize(fontSize);
        doc.text(url);

        // Número de página en una sola línea, alineado a la derecha
        doc.fillColor(MUTED).font('Noto').fontSize(fontSize)
          .text(`Página ${i + 1} de ${range.count}`, marginL, footerY + 2, {
            width: contentW,
            align: 'right',
            lineBreak: false,
          });

        doc.fillColor(INK);
      }

      doc.page.margins.bottom = savedBottom;
    }

    function ensureSpace(needed = 80) {
      if (doc.y + needed > bottomLimit) {
        doc.addPage();
        drawHeader();
      }
    }

    function sectionTitle(title) {
      ensureSpace(36);
      doc.fillColor(BLUE).font('Noto-Bold').fontSize(12).text(title, marginL, doc.y, { width: contentW });
      doc.moveDown(0.25);
      doc.strokeColor(LINE).lineWidth(0.8)
        .moveTo(marginL, doc.y)
        .lineTo(marginL + contentW, doc.y)
        .stroke();
      doc.moveDown(0.6);
      doc.fillColor(INK);
    }

    // Cada punto del reporte abre su propia página (con encabezado §4.2):
    // ninguna sección continúa en la página donde terminó la anterior.
    function newSection(title) {
      doc.addPage();
      drawHeader();
      sectionTitle(title);
    }

    function formalParagraph(text) {
      // Medir antes de dibujar evita saltos automáticos a mitad de párrafo
      // (páginas sin encabezado).
      doc.fillColor(INK).font('Noto').fontSize(10);
      const h = doc.heightOfString(text, {
        width: contentW,
        align: 'justify',
        lineGap: 2,
      });
      ensureSpace(h + 14);
      doc.text(text, marginL, doc.y, {
        width: contentW,
        align: 'justify',
        lineGap: 2,
      });
      doc.moveDown(0.7);
    }

    /** Gráfico de barras horizontales dibujado con primitivas PDFKit */
    function drawBarChart(title, rows, { maxBars = 8, barHeight = 14, gap = 8 } = {}) {
      const series = (rows || []).slice(0, maxBars).filter(r => r && r.label != null);
      // Estimación exacta (título + filas + cierre): sobrestimar aquí creaba
      // saltos prematuros y dejaba páginas semivacías.
      ensureSpace(24 + series.length * (barHeight + gap));
      doc.fillColor(INK).font('Noto-Bold').fontSize(10).text(title, marginL, doc.y, { width: contentW });
      doc.moveDown(0.4);

      if (!series.length) {
        doc.fillColor(MUTED).font('Noto-Italic').fontSize(9)
          .text('Sin datos para los filtros seleccionados.', marginL, doc.y);
        doc.moveDown(0.8);
        return;
      }

      const maxVal = Math.max(...series.map(r => Number(r.value) || 0), 1);
      const labelW = 150;
      const valueW = 36;
      const barMaxW = contentW - labelW - valueW - 12;
      let y = doc.y;

      for (const row of series) {
        ensureSpace(barHeight + gap + 8);
        y = doc.y;
        const val = Number(row.value) || 0;
        const w = Math.max(2, (val / maxVal) * barMaxW);
        const label = String(row.label).slice(0, 34);

        doc.fillColor(INK).font('Noto').fontSize(8)
          .text(label, marginL, y + 2, { width: labelW, height: barHeight + 2, ellipsis: true });

        // fondo de barra
        doc.roundedRect(marginL + labelW + 6, y, barMaxW, barHeight, 3).fill(BAR_BG);
        // valor
        doc.roundedRect(marginL + labelW + 6, y, w, barHeight, 3).fill(BAR);

        doc.fillColor(INK).font('Noto-Bold').fontSize(8)
          .text(String(val), marginL + labelW + 6 + barMaxW + 6, y + 2, { width: valueW });

        doc.y = y + barHeight + gap;
      }
      doc.moveDown(0.5);
    }

    function kpiRow(totals) {
      ensureSpace(70);
      const items = [
        { label: 'Evaluaciones', value: String(totals.total_evaluations ?? 0) },
        { label: 'Escuelas', value: String(totals.schools ?? 0) },
        { label: 'Perfiles Holland', value: String(totals.profiles ?? 0) },
        {
          label: 'Afinidad media',
          value: totals.average_affinity != null ? `${totals.average_affinity}%` : '—',
        },
      ];
      const boxW = (contentW - 18) / 4;
      const y = doc.y;
      items.forEach((item, i) => {
        const x = marginL + i * (boxW + 6);
        doc.roundedRect(x, y, boxW, 48, 4).fill('#f2f5fa');
        doc.fillColor(MUTED).font('Noto').fontSize(7)
          .text(item.label.toUpperCase(), x + 8, y + 8, { width: boxW - 16 });
        doc.fillColor(GREEN).font('Noto-Bold').fontSize(14)
          .text(item.value, x + 8, y + 22, { width: boxW - 16 });
      });
      doc.y = y + 56;
      doc.moveDown(0.3);
    }

    // ── Página 1: portada / introducción ────────────────────────────────────
    drawHeader();

    doc.fillColor(BLUE).font('Noto-Bold').fontSize(16)
      .text('Reporte de orientación vocacional', marginL, doc.y, { width: contentW });
    doc.moveDown(0.3);
    doc.fillColor(MUTED).font('Noto').fontSize(9)
      .text(`Fecha de emisión: ${generatedAt}`, marginL, doc.y, { width: contentW });
    doc.moveDown(0.8);

    sectionTitle('1. Alcance del reporte');

    const scopeParts = [];
    if (filterLabels.state) scopeParts.push(`entidad federativa «${filterLabels.state}»`);
    if (filterLabels.municipality) scopeParts.push(`municipio «${filterLabels.municipality}»`);
    if (filterLabels.school) scopeParts.push(`plantel «${filterLabels.school}»`);
    if (filterLabels.profile) scopeParts.push(`código Holland «${filterLabels.profile}»`);
    if (filterLabels.career) scopeParts.push(`carrera principal «${filterLabels.career}»`);
    if (filterLabels.gender) scopeParts.push(`género «${filterLabels.gender}»`);
    if (filterLabels.from || filterLabels.to) {
      const a = filterLabels.from || 'inicio';
      const b = filterLabels.to || 'fecha actual';
      scopeParts.push(`periodo del ${a} al ${b}`);
    }

    const scopeText = scopeParts.length
      ? `El presente documento consolida los resultados de las evaluaciones vocacionales (modelo RIASEC / Holland) registradas en el sistema App Vocacional ITTUX, limitados a los siguientes criterios de filtrado: ${scopeParts.join('; ')}.`
      : 'El presente documento consolida los resultados de las evaluaciones vocacionales (modelo RIASEC / Holland) registradas en el sistema App Vocacional ITTUX, sin criterios de filtrado adicionales: se incluyen todos los registros disponibles en la base de datos al momento de la generación.';

    formalParagraph(scopeText);
    formalParagraph(
      'La información se presenta con fines de análisis institucional y toma de decisiones en materia de orientación educativa. Los datos personales de los estudiantes no se exponen de forma nominativa en este reporte; las cifras corresponden a agregados estadísticos y a registros anonimizados o seudonimizados según la configuración del panel.',
    );

    newSection('2. Indicadores generales');
    const qualityNote = data.totals
      ? ` En el conjunto filtrado se registraron ${data.totals.distinct_profiles ?? '—'} perfiles locales distintos y ${data.totals.flat_count ?? '—'} evaluaciones poco diferenciadas (rango entre las seis dimensiones menor o igual a 5).`
      : '';
    formalParagraph(
      'A continuación se resumen los indicadores principales derivados del conjunto de evaluaciones que cumplen los filtros indicados. La afinidad media expresa el promedio del porcentaje de coincidencia entre el perfil RIASEC del estudiante y la carrera recomendada en primer lugar.' + qualityNote,
    );
    kpiRow(data.totals ?? {});

    newSection('3. Distribución por género');
    formalParagraph(
      'La distribución describe a la población de aspirantes del conjunto filtrado según el género registrado en su perfil.',
    );
    const genderRows = data.genders ?? [];
    const genderTotal = Number(data.totals?.total_evaluations || 0);
    if (genderRows.length && genderTotal > 0) {
      const genderParts = genderRows.map((r) => `${r.label}: ${r.value} (${((Number(r.value || 0) / genderTotal) * 100).toFixed(1).replace('.', ',')}%)`);
      formalParagraph(`En el conjunto filtrado, la distribución por género es: ${genderParts.join('; ')}.`);
    }
    drawBarChart('Distribución por género', genderRows, { maxBars: 6 });

    newSection('4. Distribución de carreras recomendadas');
    formalParagraph(
      'La gráfica muestra las carreras con mayor frecuencia como recomendación principal. Cada barra representa el número de evaluaciones en las que dicha carrera ocupó el primer lugar del ranking individual.',
    );
    drawBarChart('Carreras más recomendadas', data.careers, { maxBars: 10 });

    newSection('5. Perfiles RIASEC (códigos Holland)');
    formalParagraph(
      'Los códigos Holland agrupan las tres dimensiones RIASEC predominantes de cada evaluación (Realista, Investigador, Artístico, Social, Emprendedor, Convencional). La distribución permite identificar los perfiles vocacionales más frecuentes en la población filtrada.',
    );
    drawBarChart('Frecuencia de códigos Holland', data.profiles, { maxBars: 10 });

    newSection('6. Afinidad con la carrera principal');
    formalParagraph(
      'Se agrupan las evaluaciones según el intervalo de afinidad porcentual respecto a la carrera recomendada en primer lugar. Intervalos altos sugieren una coincidencia sólida entre intereses del estudiante y la oferta formativa sugerida.',
    );
    drawBarChart('Distribución por rango de afinidad', data.affinity, { maxBars: 6 });

    newSection('7. Planteles y procedencia');
    formalParagraph(
      'Se detalla la participación por escuela de procedencia y por municipio/estado, útil para contrastar cobertura territorial y carga de orientación por plantel.',
    );
    drawBarChart('Evaluaciones por escuela', data.schools, { maxBars: 8 });
    drawBarChart('Evaluaciones por municipio / estado', data.provenance, { maxBars: 8 });

    // La sección 8 siempre se dibuja (como las demás): si no hay declaraciones
    // muestra «Sin datos» en lugar de saltar de la 7 a la 9.
    newSection('8. Lenguas originarias e idiomas');
    formalParagraph(
      'Cuando los estudiantes declararon lenguas originarias o idiomas adicionales, se resume su frecuencia en el conjunto filtrado. Estos datos contextualizan la diversidad lingüística de la población atendida.',
    );
    const variantSummary = data.languageVariantSummary ?? {};
    const summaryParts = [];
    // Solo se menciona el tipo que sí tiene declaraciones: en ceros la frase
    // no aporta y los gráficos ya muestran «Sin datos».
    if (variantSummary.lengua && ((variantSummary.lengua.con ?? 0) + (variantSummary.lengua.sin ?? 0)) > 0) {
      summaryParts.push(`las declaraciones de lenguas originarias con variante suman ${variantSummary.lengua.con ?? 0} y sin variante ${variantSummary.lengua.sin ?? 0}`);
    }
    if (variantSummary.idioma && ((variantSummary.idioma.con ?? 0) + (variantSummary.idioma.sin ?? 0)) > 0) {
      summaryParts.push(`las de idiomas adicionales, ${variantSummary.idioma.con ?? 0} con variante y ${variantSummary.idioma.sin ?? 0} sin variante`);
    }
    if (summaryParts.length) {
      formalParagraph(`En el conjunto filtrado, ${summaryParts.join('; ')}.`);
    }
    const aggregateByName = (rows) => {
      const totals = new Map();
      for (const r of rows || []) {
        const name = r.name || r.label;
        totals.set(name, (totals.get(name) || 0) + Number(r.value || 0));
      }
      return [...totals.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    };
    drawBarChart('Lenguas originarias declaradas', aggregateByName(data.languages), { maxBars: 8 });
    if ((data.languages ?? []).some((r) => r.variant)) {
      drawBarChart('Lenguas originarias declaradas por variante', [...data.languages].sort((a, b) => Number(b.value || 0) - Number(a.value || 0)), { maxBars: 8 });
    }
    drawBarChart('Idiomas declarados', aggregateByName(data.idioms), { maxBars: 8 });
    if ((data.idioms ?? []).some((r) => r.variant)) {
      drawBarChart('Idiomas declarados por variante', [...data.idioms].sort((a, b) => Number(b.value || 0) - Number(a.value || 0)), { maxBars: 8 });
    }

    newSection('9. Registro detallado de evaluaciones recientes');
    formalParagraph(
      'Se listan hasta cuarenta evaluaciones más recientes que cumplen los filtros. Cada fila indica procedencia, plantel, código Holland, carrera principal recomendada, afinidad y fecha de conclusión. Las respuestas abiertas complementarias, de existir, se indican de forma resumida.',
    );

    const evalRows = (data.evaluations ?? []).slice(0, 40);
    if (!evalRows.length) {
      doc.fillColor(MUTED).font('Noto-Italic').fontSize(9)
        .text('No hay evaluaciones para los filtros seleccionados.', marginL, doc.y);
    } else {
      // Encabezado de tabla (celdas con aire: HPAD horizontal, VPAD vertical).
      // Los anchos son pesos relativos: se escalan para que sumen EXACTAMENTE
      // contentW (antes sumaban 480 pts y dejaban una columna vacía a la
      // derecha del contorno).
      const HPAD = 7;
      const VPAD = 6;
      const headerH = 26;
      const cols = [
        { key: 'fecha', w: 62, title: 'Fecha' },
        { key: 'lugar', w: 110, title: 'Municipio / Edo.' },
        { key: 'escuela', w: 100, title: 'Escuela' },
        { key: 'holland', w: 40, title: 'Holland' },
        { key: 'carrera', w: 135, title: 'Carrera principal' },
        { key: 'afinidad', w: 48, title: 'Afinidad' },
      ];
      const weightSum = cols.reduce((sum, c) => sum + c.w, 0);
      for (const c of cols) c.w = (c.w * contentW) / weightSum;

      // Rejilla tipo Excel: contorno + divisiones verticales compartidas por
      // cabecera y filas (se repite el encabezado en cada página de la tabla).
      function drawTableHeader() {
        ensureSpace(headerH + 40);
        const headerY = doc.y;
        doc.rect(marginL, headerY, contentW, headerH).fill('#e8edf7');
        let x = marginL + HPAD;
        doc.fillColor(BLUE).font('Noto-Bold').fontSize(7);
        for (const c of cols) {
          doc.text(c.title, x, headerY + VPAD, { width: c.w - HPAD - 3 });
          x += c.w;
        }
        doc.strokeColor(LINE).lineWidth(0.6);
        doc.rect(marginL, headerY, contentW, headerH).stroke();
        let hx = marginL;
        for (const c of cols) {
          hx += c.w;
          doc.moveTo(hx, headerY).lineTo(hx, headerY + headerH).stroke();
        }
        doc.y = headerY + headerH;
      }

      drawTableHeader();

      doc.font('Noto').fontSize(7).fillColor(INK);
      for (let rowIndex = 0; rowIndex < evalRows.length; rowIndex++) {
        const row = evalRows[rowIndex];
        // Ceder el event loop cada 25 filas: Socket.IO y el resto de
        // peticiones no se congelan mientras se dibuja la tabla extensa.
        // El orden y el contenido del PDF no cambian.
        if (rowIndex > 0 && rowIndex % 25 === 0) {
          await new Promise((resolve) => setImmediate(resolve));
        }
        const fecha = row.completed_at
          ? new Date(row.completed_at).toLocaleDateString('es-MX')
          : '—';
        const lugar = `${row.municipality_name ?? '—'}, ${row.state_name ?? '—'}`;
        const escuela = String(row.school_name ?? '—');
        const holland = String(row.holland_code ?? '—');
        const carrera = String(row.top_career_name ?? '—');
        const afinidad = `${Number(row.top_career_affinity ?? 0).toFixed(1)}%`;
        const values = [fecha, lugar, escuela, holland, carrera, afinidad];
        // Alto medido por celda: el texto envuelve en vez de encimarse.
        const heights = values.map((v, i) =>
          doc.heightOfString(String(v), { width: cols[i].w - HPAD * 2 }),
        );
        const rowH = Math.min(Math.max(...heights, 10) + VPAD * 2 + 2, 64);
        const pagesBefore = doc.bufferedPageRange().count;
        ensureSpace(rowH + 6);
        // Si la fila forzó salto de página, el encabezado de la tabla debe
        // repetirse arriba: sin esto las páginas de continuación empezaban
        // directo en datos sin títulos de columna.
        if (doc.bufferedPageRange().count !== pagesBefore) drawTableHeader();
        const rowY = doc.y;
        let x = marginL + HPAD;
        values.forEach((v, i) => {
          doc.fillColor(INK).text(v, x, rowY + VPAD, {
            width: cols[i].w - HPAD * 2,
            height: rowH - VPAD * 2,
            ellipsis: true,
          });
          x += cols[i].w;
        });
        // Rejilla tipo Excel: contorno de la fila + divisiones verticales
        // (las filas quedan pegadas para que la cuadrícula sea continua).
        doc.strokeColor(LINE).lineWidth(0.6);
        doc.rect(marginL, rowY, contentW, rowH).stroke();
        let vx = marginL;
        for (const c of cols) {
          vx += c.w;
          doc.moveTo(vx, rowY).lineTo(vx, rowY + rowH).stroke();
        }
        doc.y = rowY + rowH;
      }
    }

    // El punto «9. Nota metodológica» se retiró del reporte a petición del
    // usuario: el documento termina en la tabla del punto 8 (la fecha de
    // emisión se conserva en la portada).

    // Pie de página en todas las páginas (después de buffer completo)
    drawFooter();
    doc.end();
    pdfReady.then(() => {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(Buffer.concat(pdfChunks));
    }).catch((error) => {
      console.error(error);
      if (!res.headersSent) res.status(500).json({ error: 'No fue posible generar el PDF' });
    });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.status(500).json({ error: 'No fue posible generar el PDF' });
  }
});

// ─── Socket.IO: salas de administradores ──────────────────────────────────────
io.use((socket, next) => {
  // Fuera de desarrollo, aceptar solo el origen configurado o el mismo origen
  // que anuncia el proxy; evita el acceso cruzado a Socket.IO desde otros sitios.
  const origin = socket.handshake.headers.origin;
  const forwardedHost = String(socket.handshake.headers['x-forwarded-host'] ?? socket.handshake.headers.host ?? '').split(',')[0].trim();
  const forwardedProto = String(socket.handshake.headers['x-forwarded-proto'] ?? (socket.request.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
  const sameOrigin = origin && forwardedHost && origin === `${forwardedProto}://${forwardedHost}`;
  const originAllowed = origin && (allowedPanelOrigins.includes(origin) || sameOrigin);
  if (!developmentMode && !originAllowed) return next(new Error('Origen no autorizado'));
  if (developmentMode && origin && allowedPanelOrigins.length && !allowedPanelOrigins.includes(origin)) {
    return next(new Error('Origen no autorizado'));
  }
  // Autenticación por cookie de sesión (mismo token que requireAdmin).
  const cookieHeader = socket.handshake.headers.cookie ?? '';
  const cookies = Object.fromEntries(
    String(cookieHeader).split(';').map(v => v.trim()).filter(Boolean).map(v => {
      const i = v.indexOf('=');
      return i < 0 ? [v, ''] : [v.slice(0, i), decodeURIComponent(v.slice(i + 1))];
    }),
  );
  const token = cookies.app_vocacional_admin;
  if ((!adminUser || !adminPassword) && developmentMode) return next();
  if (!adminUser || !adminPassword) return next(new Error('Acceso administrativo no configurado'));
  if (token && validSession(token)) return next();
  return next(new Error('No autorizado'));
});

io.on('connection', (socket) => {
  socket.join('admins');
  socket.emit('connected', { ok: true, message: 'Panel en tiempo real activo' });
  socket.on('disconnect', () => {});
});

server.listen(port, host, () => {
  console.log(`App Vocacional ITTUX Panel: http://localhost:${port}`);
  console.log(`  · Tiempo real (Socket.IO) activo`);
  console.log(`  · Reportes PDF: GET /api/admin/report.pdf`);
});