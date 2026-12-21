import { pool } from '../db.js';
import { DEPARTMENTS } from '../utils.js';

export async function catalogAdminData(query = {}) {
  // Filtros por catálogo: cada consulta usa solo las columnas de sus propias tablas.
  // - municipalities: filtra por estado (m.state_id)
  // - schools: filtra por estado del municipio (m.state_id) y/o por municipio (sc.municipality_id)
  // - languages: filtra por tipo (kind), solo valores válidos
  const stateId = query.state_id ? String(query.state_id) : '';
  const municipalityId = query.municipality_id ? String(query.municipality_id) : '';
  const kind = ['lengua', 'idioma'].includes(query.kind) ? query.kind : '';

  const municipalitiesWhere = stateId ? 'WHERE m.state_id = ?' : '';
  const municipalitiesParams = stateId ? [stateId] : [];

  const schoolConditions = [];
  const schoolParams = [];
  if (stateId) {
    schoolConditions.push('m.state_id = ?');
    schoolParams.push(stateId);
  }
  if (municipalityId) {
    schoolConditions.push('sc.municipality_id = ?');
    schoolParams.push(municipalityId);
  }
  const schoolsWhere = schoolConditions.length ? `WHERE ${schoolConditions.join(' AND ')}` : '';

  const languagesWhere = kind ? 'WHERE kind = ?' : '';
  const languagesParams = kind ? [kind] : [];

  const [[meta], [states], [municipalities], [schools], [languages], [careers], [departmentQuestions], [questions], [suggestions], [weights], [careerQuestions]] = await Promise.all([
    pool.query('SELECT version,updated_at FROM catalog_meta WHERE id=1'),
    pool.query('SELECT * FROM states ORDER BY active DESC,name'),
    pool.query(`SELECT m.*,s.name state_name FROM municipalities m JOIN states s ON s.id=m.state_id ${municipalitiesWhere} ORDER BY m.active DESC,s.name,m.name`, municipalitiesParams),
    pool.query(`SELECT sc.*,m.state_id,s.name state_name,m.name municipality_name FROM schools sc LEFT JOIN municipalities m ON m.id=sc.municipality_id LEFT JOIN states s ON s.id=m.state_id ${schoolsWhere} ORDER BY sc.active DESC,sc.name`, schoolParams),
    pool.query(`SELECT * FROM languages ${languagesWhere} ORDER BY active DESC,kind,name,variant`, languagesParams),
    pool.query('SELECT * FROM careers ORDER BY active DESC,name'),
    pool.query('SELECT * FROM department_open_questions ORDER BY department'),
    pool.query('SELECT * FROM questions ORDER BY active DESC,id'),
    pool.query("SELECT cs.*,m.name municipality_name,st.name state_name FROM catalog_suggestions cs LEFT JOIN municipalities m ON m.id=cs.municipality_id LEFT JOIN states st ON st.id=m.state_id ORDER BY FIELD(cs.status,'pending','approved','rejected'),cs.created_at DESC LIMIT 200"),
    pool.query('SELECT career_id,dimension,weight FROM career_riasec_weights'),
    pool.query('SELECT career_id,question_id FROM career_questions ORDER BY question_id'),
  ]);
  const weightMap = {};
  for (const row of weights) {
    weightMap[row.career_id] ??= {};
    weightMap[row.career_id][row.dimension] = Number(row.weight);
  }
  const questionMap = {};
  for (const row of careerQuestions) {
    questionMap[row.career_id] ??= [];
    questionMap[row.career_id].push(row.question_id);
  }
  const careersWithRules = careers.map(row => ({...row, weights: weightMap[row.id] ?? {}, question_ids: questionMap[row.id] ?? []}));
  return { meta: meta ?? { version: 1 }, states, municipalities, schools, languages, careers: careersWithRules, departmentQuestions, departments: DEPARTMENTS, questions, suggestions };
}
