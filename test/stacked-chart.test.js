import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Ejecuta la función REAL de public/admin.js en un entorno mínimo (sin navegador):
// se extrae por conteo de llaves y se le inyectan document/Chart falsos.
const source = fs.readFileSync(new URL('../public/admin.js', import.meta.url), 'utf8');
const start = source.indexOf('function drawStackedLanguages');
assert.ok(start >= 0, 'no se encontró drawStackedLanguages en admin.js');
let depth = 0;
let end = -1;
for (let i = source.indexOf('{', start); i < source.length; i++) {
  if (source[i] === '{') depth += 1;
  else if (source[i] === '}') {
    depth -= 1;
    if (!depth) { end = i + 1; break; }
  }
}
const fnSource = source.slice(start, end);

function captureConfig(rows) {
  let captured;
  const element = { hidden: false, parentElement: null };
  const documentStub = { getElementById: () => element };
  class ChartStub { constructor(_el, config) { captured = config; } }
  const chartInstances = {};
  const factory = new Function('document', 'Chart', 'chartInstances', `${fnSource}; return drawStackedLanguages;`);
  const draw = factory(documentStub, ChartStub, chartInstances);
  draw('languageChart', rows);
  return captured;
}

test('una barra por nombre y un segmento por variante', () => {
  const config = captureConfig([
    { name: 'Náhuatl', variant: '', value: 1 },
    { name: 'Zapoteco', variant: 'Sierra Noroeste', value: 1 },
  ]);
  assert.deepEqual(config.data.labels, ['Náhuatl', 'Zapoteco']);
  const byLabel = Object.fromEntries(config.data.datasets.map((d) => [d.label, d.data]));
  assert.deepEqual(byLabel['Sin variante'], [1, 0]);
  assert.deepEqual(byLabel['Sierra Noroeste'], [0, 1]);
});

test('las variantes de un mismo nombre se apilan en su barra', () => {
  const config = captureConfig([
    { name: 'Zapoteco', variant: '', value: 5 },
    { name: 'Mixteco', variant: 'Alta', value: 2 },
    { name: 'Mixteco', variant: 'Costa', value: 1 },
  ]);
  const totals = config.data.labels.map((_, index) =>
    config.data.datasets.reduce((sum, d) => sum + d.data[index], 0));
  assert.deepEqual(totals, [5, 3]);
});

test('«Sin variante» no aparece en la leyenda si ninguna fila la usa', () => {
  const config = captureConfig([
    { name: 'Mixteco', variant: 'Alta', value: 2 },
    { name: 'Zapoteco', variant: 'Costa', value: 1 },
  ]);
  const labels = config.data.datasets.map((d) => d.label);
  assert.equal(labels.includes('Sin variante'), false);
  assert.deepEqual(labels.sort(), ['Alta', 'Costa']);
});
