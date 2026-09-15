import test from 'node:test';
import assert from 'node:assert/strict';
import { toolsByName } from '../src/contracts/tools.js';
import { resolveLaunch } from '../src/identity/launch.js';
import { buildSystemPrompt } from '../src/prompts/system.js';

test('open_app está en el catálogo y es auto', () => {
  const tool = toolsByName().get('open_app');
  assert.ok(tool);
  assert.equal(tool.autonomy, 'auto');
  assert.deepEqual(tool.parameters.properties.app.enum, [
    'mindra',
    'igym',
    'quefalta',
    'musametrica',
    'questly',
    'mediatools',
    'fck',
    'easyout',
    'carmen',
  ]);
});

test('resolveLaunch emociones abre Mindra /emotions', () => {
  const launch = resolveLaunch('mindra', 'emotions');
  assert.equal(launch.type, 'open_app');
  assert.equal(launch.app, 'mindra');
  assert.equal(launch.label, 'Mindra');
  assert.match(launch.url, /\/emotions$/);
});

test('resolveLaunch planes e intimidad de Mindra', () => {
  assert.match(resolveLaunch('mindra', 'plans').url, /\/couple-plans$/);
  assert.match(resolveLaunch('mindra', 'intimacy').url, /\/intimacy$/);
  assert.match(resolveLaunch('mindra', 'couple').url, /\/couple-tasks$/);
  assert.match(resolveLaunch('mindra', 'planes de pareja').url, /\/couple-plans$/);
});

test('resolveLaunch QueFalta abre la home', () => {
  const launch = resolveLaunch('quefalta', 'home');
  assert.equal(launch.label, 'QueFalta');
  assert.match(launch.url, /quefalta/);
});

test('el prompt distingue abrir vs registrar', () => {
  const prompt = buildSystemPrompt({ dryRun: true });
  assert.match(prompt, /open_app/);
  assert.match(prompt, /Quiero ver mis emociones/);
  assert.match(prompt, /Abre QueFalta/);
});
