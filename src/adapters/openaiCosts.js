import { getIdentity } from '../identity/context.js';
import { userHasOpenaiSpend } from '../identity/capabilities.js';
import { config } from '../config.js';
import { moneyUsd, openaiCostsDashboard } from '../openai/costs.js';

function assertAccess() {
  if (config.dryRun) return;
  if (!userHasOpenaiSpend(getIdentity()?.user)) {
    const err = new Error('No tienes permiso para ver el gasto de OpenAI.');
    err.code = 'FORBIDDEN';
    throw err;
  }
}

export async function openaiCostsStatus(args = {}) {
  assertAccess();
  const days = Number(args.days) || 30;
  if (config.dryRun) {
    return { dry_run: true, app: 'openai', mensaje: 'Dry-run: consultaría el gasto de OpenAI.' };
  }
  const data = await openaiCostsDashboard({ days });
  return { app: 'openai', ...data };
}

export { moneyUsd };
