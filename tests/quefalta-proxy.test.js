import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const serverSrc = readFileSync(join(root, 'QueFalta/backend/server.js'), 'utf8');
const garaRoute = readFileSync(join(root, 'QueFalta/backend/src/routes/gara.js'), 'utf8');

test('QueFalta registra router /api/gara', () => {
  assert.match(serverSrc, /app\.use\('\/api\/gara',\s*garaRouter\)/);
});

test('proxy QueFalta usa ejecutarOrdenIntencion', () => {
  assert.match(garaRoute, /ejecutarOrdenIntencion/);
  assert.match(garaRoute, /router\.post\('\/proxy'/);
  assert.match(garaRoute, /requireJwtAuth/);
  assert.match(garaRoute, /familiaContext/);
});
