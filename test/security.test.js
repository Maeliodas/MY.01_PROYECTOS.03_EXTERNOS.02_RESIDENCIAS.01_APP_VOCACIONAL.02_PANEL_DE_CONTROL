import test from 'node:test';
import assert from 'node:assert/strict';
import { safeJsonForHtml, validateEvaluationPayload } from '../src/utils.js';

const legacyPayload = () => ({
  result_id: 'result-1',
  session_id: 'session-1',
  student: { name: 'Aspirante', age: 17, languages: ['Mixteco'], idioms: ['Inglés'] },
  result: {
    holland_code: 'RIA',
    score_r: 10, score_i: 8, score_a: 6, score_s: 4, score_e: 2, score_c: 1,
    top_career_name: 'Arquitectura',
    top_career_affinity: 82.5,
  },
});

test('safeJsonForHtml evita cerrar el elemento script y conserva los valores', () => {
  const value = { name: '</script><script>alert(1)</script>', separator: '\u2028 & >' };
  const serialized = safeJsonForHtml(value);
  assert.equal(serialized.includes('<'), false);
  assert.equal(serialized.includes('>'), false);
  assert.equal(serialized.includes('&'), false);
  assert.deepEqual(JSON.parse(serialized), value);
});

test('la ingesta mantiene compatibilidad con lenguas enviadas como strings', () => {
  assert.equal(validateEvaluationPayload(legacyPayload()), null);
});

test('la ingesta acepta variantes en objetos nuevos', () => {
  const payload = legacyPayload();
  payload.student.languages = [{ name: 'Mixteco', variant: 'Costa' }];
  payload.student.idioms = [{ name: 'Inglés', variant: null }];
  assert.equal(validateEvaluationPayload(payload), null);
});

test('la ingesta acepta item_answers y quality válidos y rechaza los inválidos', () => {
  const ok = legacyPayload();
  ok.item_answers = [{ question_id: 1, dimension: 'R', value: 9 }];
  ok.quality = { longstring: 3, irv: 2.5, duration_seconds: 120, answered_count: 30 };
  assert.equal(validateEvaluationPayload(ok), null);

  const badDimension = legacyPayload();
  badDimension.item_answers = [{ question_id: 1, dimension: 'X', value: 9 }];
  assert.match(validateEvaluationPayload(badDimension), /Dimensión inválida/);

  const badDuration = legacyPayload();
  badDuration.quality = { longstring: 3, irv: 2.5, duration_seconds: -5, answered_count: 30 };
  assert.match(validateEvaluationPayload(badDuration), /Duración inválida/);
});

test('la ingesta rechaza números fuera de rango y listas excesivas', () => {
  const badScore = legacyPayload();
  badScore.result.score_r = -1;
  assert.match(validateEvaluationPayload(badScore), /Puntaje R inválido/);

  const tooManyLanguages = legacyPayload();
  tooManyLanguages.student.languages = Array.from({ length: 51 }, () => 'Mixteco');
  assert.match(validateEvaluationPayload(tooManyLanguages), /Lista languages inválida/);
});
