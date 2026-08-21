import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const serverPath = join(root, 'QueFalta/backend/server.js');
const routePath = join(root, 'QueFalta/backend/src/routes/gara.js');
const hasQueFalta = existsSync(serverPath) && existsSync(routePath);

test('QueFalta registra router /api/gara', { skip: !hasQueFalta }, () => {
  const serverSrc = readFileSync(serverPath, 'utf8');
  assert.match(serverSrc, /app\.use\('\/api\/gara',\s*garaRouter\)/);
});

test('proxy QueFalta usa ejecutarOrdenIntencion', { skip: !hasQueFalta }, () => {
  const garaRoute = readFileSync(routePath, 'utf8');
  assert.match(garaRoute, /ejecutarOrdenIntencion/);
  assert.match(garaRoute, /router\.post\('\/proxy'/);
  assert.match(garaRoute, /requireJwtAuth/);
  assert.match(garaRoute, /familiaContext/);
});

test('remoteAppError traduce producto no reconocido', async () => {
  const { remoteAppError } = await import('../src/adapters/index.js');
  const err = remoteAppError('quefalta', 'POST', '/gara/proxy', 404, {
    code: 'PRODUCTO_NO_RECONOCIDO',
    error: 'Producto no reconocido',
    producto: 'kombucha',
  });
  assert.equal(err.code, 'PRODUCTO_NO_RECONOCIDO');
  assert.match(err.message, /kombucha/);
  assert.doesNotMatch(err.message, /\/gara\/proxy/);
});

test('remoteAppError traduce producto ambiguo', async () => {
  const { remoteAppError } = await import('../src/adapters/index.js');
  const err = remoteAppError('quefalta', 'POST', '/gara/proxy', 409, {
    code: 'PRODUCTO_AMBIGUO',
    error: 'Producto ambiguo',
    producto: 'leche',
  });
  assert.equal(err.code, 'PRODUCTO_AMBIGUO');
  assert.match(err.message, /leche/);
});
