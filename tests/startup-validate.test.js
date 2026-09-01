import test from 'node:test';
import assert from 'node:assert/strict';
import { validateStartup } from '../src/startup/validate.js';

test('validateStartup no falla en desarrollo', () => {
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  assert.doesNotThrow(() =>
    validateStartup({
      dryRun: true,
      llmApiKey: '',
      jwtSecret: 'gara-dev-jwt-change-me',
      identityVaultKey: '',
    }),
  );
  process.env.NODE_ENV = prev;
});

test('validateStartup exige secretos en producción', () => {
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  assert.throws(
    () =>
      validateStartup({
        dryRun: true,
        llmApiKey: '',
        jwtSecret: 'short',
        identityVaultKey: '',
      }),
    /GARA_DRY_RUN/,
  );
  process.env.NODE_ENV = prev;
});
