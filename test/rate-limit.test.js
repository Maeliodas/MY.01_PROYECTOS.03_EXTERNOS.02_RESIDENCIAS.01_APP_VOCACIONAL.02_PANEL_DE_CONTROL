import test from 'node:test';
import assert from 'node:assert/strict';

// El modo explícito de desarrollo permite importar el middleware sin credenciales
// de prueba; las pruebas funcionales de configuración cubren el modo cerrado.
process.env.NODE_ENV = 'development';
const { limitApiWrites } = await import('../src/auth.js');

test('limita escrituras por IP y responde 429 con Retry-After', () => {
  const ip = `test-${process.pid}-${Date.now()}`;
  let passed = 0;
  let status = 200;
  let body;
  const headers = {};
  const res = {
    setHeader(name, value) { headers[name] = value; },
    status(code) { status = code; return this; },
    json(value) { body = value; return this; },
  };
  for (let i = 0; i < 600; i++) limitApiWrites({ ip }, res, () => { passed += 1; });
  limitApiWrites({ ip }, res, () => { passed += 1; });
  assert.equal(passed, 600);
  assert.equal(status, 429);
  assert.ok(Number(headers['Retry-After']) > 0);
  assert.match(body.error, /límite temporal/i);
});
