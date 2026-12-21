import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('la configuración falla cerrada fuera de desarrollo si faltan secretos', () => {
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', "import('./src/config.js')"], {
    cwd: projectDir,
    env: { PATH: process.env.PATH, NODE_ENV: 'production' },
    encoding: 'utf8',
  });
  assert.notEqual(child.status, 0);
  assert.match(child.stderr, /Configuración insegura\/incompleta/);
  assert.match(child.stderr, /API_INGEST_KEY/);
  assert.match(child.stderr, /ADMIN_PASSWORD/);
});

test('sin NODE_ENV tampoco se permite arrancar abierto', () => {
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', "import('./src/config.js')"], {
    cwd: projectDir,
    env: { PATH: process.env.PATH },
    encoding: 'utf8',
  });
  assert.notEqual(child.status, 0);
  assert.match(child.stderr, /Configuración insegura\/incompleta/);
});

test('el modo desarrollo debe activarse explícitamente', () => {
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', "import('./src/config.js').then(m=>{if(!m.developmentMode)process.exit(2)})"], {
    cwd: projectDir,
    env: { PATH: process.env.PATH, NODE_ENV: 'development' },
    encoding: 'utf8',
  });
  assert.equal(child.status, 0, child.stderr);
});
