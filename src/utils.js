import crypto from 'crypto';
import { pool } from './db.js';

export function slug(value) {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    .slice(0, 50);
}


export const DEPARTMENTS = [
  'Ciencias de la Tierra',
  'Económico Administrativo',
  'Química',
  'Sistemas y Computación',
  'Metal Mecánica',
  'Eléctrica',
];

export function validateDepartment(value) {
  const department = String(value ?? '').trim();
  if (!DEPARTMENTS.includes(department)) {
    throw new Error('Selecciona un departamento válido.');
  }
  return department;
}

export function generatedCatalogId(type, label = '') {
  const token = `${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
  if (type === 'states') return `s${crypto.randomBytes(4).toString('hex').slice(0,7)}`;
  if (type === 'municipalities') return `m${crypto.randomBytes(6).toString('hex')}`;
  const prefix = { municipalities: 'mun', schools: 'esc', languages: 'lan' }[type] ?? type.slice(0, 3);
  const base = slug(label).slice(0, 48) || 'registro';
  return `${prefix}_${base}_${token}`.slice(0, 80);
}

export async function bumpCatalogVersion(connection = pool) {
  await connection.query('UPDATE catalog_meta SET version = version + 1 WHERE id = 1');
}

export function bodyValues(fields, body) {
  const values = {};
  for (const field of fields) {
    if (body[field] !== undefined) values[field] = body[field] === '' ? null : body[field];
  }
  if ('active' in values) values.active = Number(values.active) ? 1 : 0;
  return values;
}

// Serializa JSON para insertarlo dentro de un <script type="application/json">.
// Los caracteres HTML se escapan para evitar que valores como </script> cierren
// el elemento antes de que JSON.parse recupere el valor original.
export function safeJsonForHtml(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function validateEvaluationPayload(body = {}) {
  const student = body.student ?? {};
  const result = body.result ?? {};
  const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  if (!text(body.result_id, 80) || !text(body.session_id, 80)) return 'Identificadores de evaluación inválidos.';
  if (!text(student.name, 160)) return 'Nombre del aspirante inválido.';
  const optionalId = (value, max) => value == null || ((typeof value === 'string' || typeof value === 'number') && String(value).length <= max);
  if (!optionalId(student.local_profile_id, 64) || !optionalId(student.school_id, 80)
      || !optionalId(student.state_id, 8) || !optionalId(student.municipality_id, 16)) return 'Identificadores del aspirante inválidos.';
  if (student.pending_school != null) {
    if (!student.pending_school || typeof student.pending_school !== 'object'
        || !text(student.pending_school.name, 200)
        || !optionalId(student.pending_school.municipality_id, 16)) return 'Escuela pendiente inválida.';
  }
  const age = Number(student.age);
  if (!Number.isInteger(age) || age < 1 || age > 120) return 'Edad inválida.';
  if (!text(result.top_career_name, 200)) return 'Nombre de carrera inválido.';
  if (!optionalId(result.top_career_id, 80)) return 'Identificador de carrera inválido.';
  if (student.gender != null && (typeof student.gender !== 'string' || student.gender.length > 40)) return 'Género inválido.';
  if (result.holland_code != null && String(result.holland_code).length > 8) return 'Código Holland inválido.';
  for (const dim of ['r', 'i', 'a', 's', 'e', 'c']) {
    const value = Number(result[`score_${dim}`] ?? 0);
    if (!Number.isFinite(value) || value < 0 || value > 9999.99) return `Puntaje ${dim.toUpperCase()} inválido.`;
  }
  const affinity = Number(result.top_career_affinity ?? 0);
  if (!Number.isFinite(affinity) || affinity < 0 || affinity > 100) return 'Afinidad inválida.';
  if (body.completed_at != null && !Number.isFinite(new Date(body.completed_at).getTime())) return 'Fecha de evaluación inválida.';
  for (const [field, max] of [['languages', 50], ['idioms', 50]]) {
    const rows = student[field];
    if (rows == null) continue;
    if (!Array.isArray(rows) || rows.length > max) return `Lista ${field} inválida.`;
    for (const item of rows) {
      const name = typeof item === 'string' ? item : item && typeof item === 'object' ? item.name : null;
      const variant = item && typeof item === 'object' ? item.variant : null;
      if (typeof name !== 'string' || name.length > 120 || (variant != null && (typeof variant !== 'string' || variant.length > 120))) {
        return `Elemento inválido en ${field}.`;
      }
    }
  }
  if (body.career_open_answers != null) {
    if (!Array.isArray(body.career_open_answers) || body.career_open_answers.length > 50) return 'Lista de respuestas complementarias inválida.';
    for (const item of body.career_open_answers) {
      if (!item || typeof item !== 'object') return 'Respuesta complementaria inválida.';
      if (!optionalId(item.career_id, 80)) return 'Identificador de carrera inválido.';
      if (item.question_text != null && (typeof item.question_text !== 'string' || item.question_text.length > 800)) return 'Texto de pregunta demasiado largo.';
      if (item.answer != null && (typeof item.answer !== 'string' || item.answer.length > 16000)) return 'Respuesta complementaria demasiado larga.';
    }
  }
  return null;
}

export function normalizeDisplayName(value) {
  const clean = String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-MX');
  return clean ? clean.charAt(0).toLocaleUpperCase('es-MX') + clean.slice(1) : '';
}
export function readCareerWeights(body) {
  const weights = {};
  for (const dim of ['R','I','A','S','E','C']) {
    const value = Number(body[`weight_${dim}`]);
    if (!Number.isFinite(value) || value < 0 || value > 10) throw new Error(`El valor ${dim} debe estar entre 0 y 10.`);
    weights[dim] = value;
  }
  return weights;
}
export function hollandFromWeights(weights) {
  const order = ['R','I','A','S','E','C'];
  return [...order].sort((a,b) => weights[b] - weights[a] || order.indexOf(a)-order.indexOf(b)).slice(0,3).join('');
}
export async function validateRelatedCareer(connection, id) {
  if (!id) return null;
  const [rows] = await connection.execute('SELECT id FROM careers WHERE id=? LIMIT 1', [id]);
  if (!rows.length) throw new Error('La carrera relacionada no existe.');
  return id;
}
