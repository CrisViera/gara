import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCostsView, moneyUsd, utcDayStart } from '../src/openai/costs.js';
import { inferQuickAction } from '../src/intent/quick.js';
import { userHasOpenaiSpend, CAPABILITIES } from '../src/identity/capabilities.js';
import { toolsByName } from '../src/contracts/tools.js';
import { adapters } from '../src/adapters/index.js';

function bucket(start, lines) {
  return {
    start_time: start,
    results: lines.map(([line, value]) => ({
      line_item: line,
      amount: { value, currency: 'usd' },
    })),
  };
}

test('buildCostsView suma hoy, semana, mes y líneas', () => {
  const now = new Date(Date.UTC(2026, 8, 15, 14, 0, 0));
  const today = utcDayStart(now);
  const view = buildCostsView(
    [
      bucket(today, [['gpt-output', 0.03]]),
      bucket(today - 86400, [['gpt-input', 0.1]]),
      bucket(today - 40 * 86400, [['old', 9]]),
    ],
    { days: 30, now },
  );
  assert.equal(view.today, 0.03);
  assert.ok(view.last7 > 0.12);
  assert.equal(view.lines[0].name, 'gpt-input');
  assert.equal(moneyUsd(0.03), '$0,03');
});

test('quick openai_costs no se confunde con Easyout', () => {
  assert.equal(inferQuickAction('cuánto he gastado en openai')?.tool, 'openai_costs');
  assert.notEqual(inferQuickAction('cuánto me queda')?.tool, 'openai_costs');
});

test('openai_costs tiene adaptador', () => {
  assert.ok(toolsByName().has('openai_costs'));
  assert.equal(typeof adapters.openai_costs, 'function');
});

test('userHasOpenaiSpend solo para el correo de casa', () => {
  assert.equal(userHasOpenaiSpend({ email: 'cristianvieracruz@gmail.com' }), true);
  assert.equal(userHasOpenaiSpend({ capabilities: ['analytics'] }), false);
  assert.equal(userHasOpenaiSpend({ capabilities: [CAPABILITIES.OPENAI], email: 'otro@x.com' }), false);
});
