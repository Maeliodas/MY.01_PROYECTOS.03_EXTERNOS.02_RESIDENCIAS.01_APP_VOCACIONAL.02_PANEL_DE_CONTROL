import { pool } from '../db.js';

export function buildEvaluationFilter(query) {
  const clauses = [];
  const params = [];
  const push = (sql, value) => { if (value) { clauses.push(sql); params.push(value); } };
  push('COALESCE(st.id, pst.id) = ?', query.state);
  push('COALESCE(m.id, pm.id) = ?', query.municipality);
  push('s.school_id = ?', query.school);
  push('e.holland_code = ?', query.profile);
  push('e.top_career_id = ?', query.career);
  if (['Masculino', 'Femenino', 'Otro'].includes(query.gender)) push('s.gender = ?', query.gender);
  if (query.gender === 'sin_dato') clauses.push("(s.gender IS NULL OR s.gender = '')");
  // Calidad analítica (opcional, sin borrar datos).
  // «Más reciente a conciencia» por aspirante: misma definición en el alias
  // histórico first_only y en latest_conscientious.
  if (query.latest_conscientious || query.first_only) {
    const conscientious = (evalAlias) => `(${evalAlias}.duration_seconds >= 30 AND ${evalAlias}.longstring <= 10 AND ${evalAlias}.irv >= 1.0
      AND EXISTS (SELECT 1 FROM evaluation_open_answers oa WHERE oa.evaluation_id = ${evalAlias}.id))`;
    clauses.push(`(s.local_profile_id IS NOT NULL AND ${conscientious('e')}
      AND NOT EXISTS (
        SELECT 1 FROM evaluations e_new JOIN students s_new ON s_new.id = e_new.student_id
        WHERE s_new.local_profile_id = s.local_profile_id AND ${conscientious('e_new')}
          AND (e_new.completed_at > e.completed_at OR (e_new.completed_at = e.completed_at AND e_new.id > e.id))
      ))`);
  }
  if (query.exclude_flat) {
    // Poco diferenciado: rango entre dimensiones <= 5 (antes: los seis idénticos).
    clauses.push('(GREATEST(e.score_r,e.score_i,e.score_a,e.score_s,e.score_e,e.score_c) - LEAST(e.score_r,e.score_i,e.score_a,e.score_s,e.score_e,e.score_c)) > 5');
  }
  // Variante declarada por el estudiante (por tipo): con = al menos una con variante;
  // sin = declaró ese tipo pero ninguna con variante; ninguna = no declaró ese tipo.
  const pushVariantFilter = (paramName, kind) => {
    const value = ['con', 'sin', 'ninguna'].includes(query[paramName]) ? query[paramName] : '';
    if (!value) return;
    const declared = `EXISTS (SELECT 1 FROM student_languages sv WHERE sv.student_id = s.id AND sv.kind = '${kind}')`;
    const withVariant = `EXISTS (SELECT 1 FROM student_languages sv WHERE sv.student_id = s.id AND sv.kind = '${kind}' AND sv.variant IS NOT NULL AND sv.variant <> '')`;
    if (value === 'con') clauses.push(withVariant);
    if (value === 'sin') clauses.push(`(${declared} AND NOT ${withVariant})`);
    if (value === 'ninguna') clauses.push(`NOT ${declared}`);
  };
  pushVariantFilter('lengua_variante', 'lengua');
  pushVariantFilter('idioma_variante', 'idioma');
  if (query.from) { clauses.push('DATE(e.completed_at) >= ?'); params.push(query.from); }
  if (query.to) { clauses.push('DATE(e.completed_at) <= ?'); params.push(query.to); }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

// Filas nombre+variante -> top 10 nombres por total (para las barras apiladas y el
// desglose del PDF) + resumen de declaraciones con/sin variante sobre TODO el conjunto.
function shapeLanguageRows(rows) {
  const totals = new Map();
  const summary = { con: 0, sin: 0 };
  for (const r of rows || []) {
    totals.set(r.name, (totals.get(r.name) || 0) + Number(r.value || 0));
    if (r.variant) summary.con += Number(r.value || 0);
    else summary.sin += Number(r.value || 0);
  }
  const topNames = new Set([...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name]) => name));
  const shaped = (rows || [])
    .filter((r) => topNames.has(r.name))
    .map((r) => ({
      label: r.variant ? `${r.name} (${r.variant})` : r.name,
      name: r.name,
      variant: r.variant || '',
      value: Number(r.value || 0),
    }));
  shaped.sort((a, b) => (totals.get(b.name) - totals.get(a.name)) || (b.value - a.value));
  return { rows: shaped, summary };
}

export async function dashboardData(query = {}) {
  const { where, params } = buildEvaluationFilter(query);
  const base = `FROM evaluations e
    JOIN students s ON s.id=e.student_id
    LEFT JOIN schools sc ON sc.id=s.school_id
    LEFT JOIN municipalities m ON m.id=COALESCE(s.municipality_id, sc.municipality_id)
    LEFT JOIN states st ON st.id=COALESCE(s.state_id, m.state_id)
    LEFT JOIN catalog_suggestions cs ON cs.id=s.school_suggestion_id AND cs.kind='escuela'
    LEFT JOIN municipalities pm ON pm.id=COALESCE(cs.municipality_id, s.municipality_id)
    LEFT JOIN states pst ON pst.id=COALESCE(s.state_id, pm.state_id)`;
  const [[totals]] = await pool.query(
    `SELECT COUNT(*) total_evaluations, COUNT(DISTINCT COALESCE(sc.name,cs.name)) schools,
            ROUND(AVG(e.top_career_affinity),1) average_affinity,
            COUNT(DISTINCT e.holland_code) profiles,
            COUNT(DISTINCT s.local_profile_id) distinct_profiles,
            SUM(CASE WHEN (GREATEST(e.score_r,e.score_i,e.score_a,e.score_s,e.score_e,e.score_c) - LEAST(e.score_r,e.score_i,e.score_a,e.score_s,e.score_e,e.score_c)) <= 5 THEN 1 ELSE 0 END) flat_count ${base} ${where}`,
    params,
  );
  const [careers] = await pool.query(`SELECT e.top_career_name label, COUNT(*) value ${base} ${where} GROUP BY e.top_career_name ORDER BY value DESC LIMIT 10`, params);
  const [schools] = await pool.query(`SELECT COALESCE(sc.name,cs.name,'No especificada') label, COUNT(*) value ${base} ${where} GROUP BY COALESCE(sc.name,cs.name,'No especificada') ORDER BY value DESC LIMIT 10`, params);
  const [provenance] = await pool.query(`SELECT CONCAT(COALESCE(m.name,pm.name,'No especificado'), ', ', COALESCE(st.name,pst.name,'No especificado')) label, COUNT(*) value ${base} ${where} GROUP BY CONCAT(COALESCE(m.name,pm.name,'No especificado'), ', ', COALESCE(st.name,pst.name,'No especificado')) ORDER BY value DESC LIMIT 10`, params);
  const [profiles] = await pool.query(`SELECT e.holland_code label, COUNT(*) value ${base} ${where} GROUP BY e.holland_code ORDER BY value DESC LIMIT 10`, params);
  const [genders] = await pool.query(`SELECT COALESCE(NULLIF(s.gender,''),'No especificado') label, COUNT(*) value ${base} ${where} GROUP BY label ORDER BY value DESC`, params);
  const [affinity] = await pool.query(
    `SELECT CASE WHEN e.top_career_affinity < 50 THEN 'Menos de 50%' WHEN e.top_career_affinity < 65 THEN '50–64%' WHEN e.top_career_affinity < 80 THEN '65–79%' WHEN e.top_career_affinity < 90 THEN '80–89%' ELSE '90–100%' END label,
            COUNT(*) value,
            CASE WHEN e.top_career_affinity < 50 THEN 1 WHEN e.top_career_affinity < 65 THEN 2 WHEN e.top_career_affinity < 80 THEN 3 WHEN e.top_career_affinity < 90 THEN 4 ELSE 5 END sort_order
     ${base} ${where} GROUP BY label,sort_order ORDER BY sort_order`,
    params,
  );
  // Languages are filtered through the selected evaluation students.
  const languageFilter = where ? where.replaceAll('e.', 'e.').replace('WHERE', 'AND') : '';
  const [languagesRaw] = await pool.query(
    `SELECT sl.name, sl.variant, COUNT(*) value FROM student_languages sl
     JOIN students s ON s.id=sl.student_id JOIN evaluations e ON e.student_id=s.id
     LEFT JOIN schools sc ON sc.id=s.school_id LEFT JOIN municipalities m ON m.id=COALESCE(s.municipality_id, sc.municipality_id) LEFT JOIN states st ON st.id=COALESCE(s.state_id, m.state_id)
     LEFT JOIN catalog_suggestions cs ON cs.id=s.school_suggestion_id AND cs.kind='escuela' LEFT JOIN municipalities pm ON pm.id=COALESCE(cs.municipality_id, s.municipality_id) LEFT JOIN states pst ON pst.id=COALESCE(s.state_id, pm.state_id)
     WHERE sl.kind='lengua' ${languageFilter} GROUP BY sl.name, sl.variant ORDER BY value DESC`,
    params,
  );
  const [idiomsRaw] = await pool.query(
    `SELECT sl.name, sl.variant, COUNT(*) value FROM student_languages sl
     JOIN students s ON s.id=sl.student_id JOIN evaluations e ON e.student_id=s.id
     LEFT JOIN schools sc ON sc.id=s.school_id LEFT JOIN municipalities m ON m.id=COALESCE(s.municipality_id, sc.municipality_id) LEFT JOIN states st ON st.id=COALESCE(s.state_id, m.state_id)
     LEFT JOIN catalog_suggestions cs ON cs.id=s.school_suggestion_id AND cs.kind='escuela' LEFT JOIN municipalities pm ON pm.id=COALESCE(cs.municipality_id, s.municipality_id) LEFT JOIN states pst ON pst.id=COALESCE(s.state_id, pm.state_id)
     WHERE sl.kind='idioma' ${languageFilter} GROUP BY sl.name, sl.variant ORDER BY value DESC`,
    params,
  );
  const languagesShaped = shapeLanguageRows(languagesRaw);
  const idiomsShaped = shapeLanguageRows(idiomsRaw);
  const languages = languagesShaped.rows;
  const idioms = idiomsShaped.rows;
  const languageVariantSummary = { lengua: languagesShaped.summary, idioma: idiomsShaped.summary };
  // La tabla de resultados no depende de un JOIN/GROUP BY con student_languages.
  // Esto evita que una evaluación válida desaparezca del panel por diferencias
  // de SQL mode o por no tener lenguas/idiomas asociados.
  const [recentEvaluations] = await pool.query(
    `SELECT e.id,COALESCE(st.name,pst.name) state_name,COALESCE(m.name,pm.name) municipality_name,COALESCE(sc.name,cs.name) school_name,e.holland_code,
            s.gender,e.top_career_name,e.top_career_affinity,e.completed_at,
            (SELECT GROUP_CONCAT(DISTINCT CASE WHEN sl.variant IS NOT NULL AND sl.variant <> '' THEN CONCAT(sl.name,' (',sl.variant,')') ELSE sl.name END ORDER BY sl.name SEPARATOR ', ')
               FROM student_languages sl WHERE sl.student_id=s.id AND sl.kind='lengua') lenguas,
            (SELECT GROUP_CONCAT(DISTINCT CASE WHEN sl.variant IS NOT NULL AND sl.variant <> '' THEN CONCAT(sl.name,' (',sl.variant,')') ELSE sl.name END ORDER BY sl.name SEPARATOR ', ')
               FROM student_languages sl WHERE sl.student_id=s.id AND sl.kind='idioma') idiomas
     ${base} ${where}
     ORDER BY e.completed_at DESC, e.id DESC LIMIT 300`,
    params,
  );
  const [openAnswers] = await pool.query(
    `SELECT oa.evaluation_id, c.name career_name,
            COALESCE(NULLIF(oa.question_text,''), dq.question_text) question_text, oa.answer
       FROM evaluation_open_answers oa
       JOIN careers c ON c.id=oa.career_id
       LEFT JOIN department_open_questions dq ON dq.department=c.department
       JOIN evaluations e ON e.id=oa.evaluation_id
       JOIN students s ON s.id=e.student_id
       LEFT JOIN schools sc ON sc.id=s.school_id
       LEFT JOIN municipalities m ON m.id=COALESCE(s.municipality_id, sc.municipality_id)
       LEFT JOIN states st ON st.id=COALESCE(s.state_id, m.state_id)
       LEFT JOIN catalog_suggestions cs ON cs.id=s.school_suggestion_id AND cs.kind='escuela'
       LEFT JOIN municipalities pm ON pm.id=COALESCE(cs.municipality_id, s.municipality_id)
       LEFT JOIN states pst ON pst.id=COALESCE(s.state_id, pm.state_id)
       ${where}
       ORDER BY e.completed_at DESC, oa.id`,
    params,
  );
  const answersByEvaluation = {};
  for (const row of openAnswers) {
    answersByEvaluation[row.evaluation_id] ??= [];
    answersByEvaluation[row.evaluation_id].push(row);
  }
  for (const row of recentEvaluations) row.open_answers = answersByEvaluation[row.id] ?? [];
  return { totals, careers, schools, provenance, profiles, genders, affinity, languages, idioms, languageVariantSummary, evaluations: recentEvaluations };
}
