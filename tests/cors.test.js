import test from 'node:test'
import assert from 'node:assert/strict'
import { extrasFromEnv, isHouseOrigin } from '../src/lib/cors.js'

test('sin Origin (Gara→Carmen, curl) está permitido', () => {
  assert.equal(isHouseOrigin(undefined), true)
  assert.equal(isHouseOrigin(''), true)
})

test('las apps de la casa entran por https', () => {
  assert.equal(isHouseOrigin('https://gara.cristianvieracruz.es'), true)
  assert.equal(isHouseOrigin('https://www.gara.cristianvieracruz.es'), true)
  assert.equal(isHouseOrigin('https://carmen.cristianvieracruz.es'), true)
  assert.equal(isHouseOrigin('https://cristianvieracruz.es'), true)
})

test('localhost y 127.0.0.1 valen en cualquier puerto', () => {
  assert.equal(isHouseOrigin('https://localhost:4173'), true)
  assert.equal(isHouseOrigin('http://127.0.0.1:4055'), true)
  assert.equal(isHouseOrigin('http://localhost:5174'), true)
})

test('http en el dominio público no vale', () => {
  assert.equal(isHouseOrigin('http://gara.cristianvieracruz.es'), false)
})

test('orígenes ajenos no entran', () => {
  assert.equal(isHouseOrigin('https://evil.com'), false)
  assert.equal(isHouseOrigin('https://cristianvieracruz.es.evil.com'), false)
  assert.equal(isHouseOrigin('https://notcristianvieracruz.es'), false)
})

test('CORS_ORIGINS suma orígenes extra exactos', () => {
  const extra = extrasFromEnv('https://otra.casa, http://192.168.1.20:4173')
  assert.equal(isHouseOrigin('https://otra.casa', extra), true)
  assert.equal(isHouseOrigin('http://192.168.1.20:4173', extra), true)
  assert.equal(isHouseOrigin('https://otra.casa.evil', extra), false)
})
