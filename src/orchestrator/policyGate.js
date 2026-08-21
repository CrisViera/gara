import { toolsByName } from '../contracts/tools.js';
import {
  AUTONOMY,
  CRISIS_KEYWORDS,
  POLICY_MESSAGES,
} from '../policy/autonomy.js';

const catalog = toolsByName();

export function detectCrisisSignal(text) {
  const lower = String(text || '').toLowerCase();
  return CRISIS_KEYWORDS.some((k) => lower.includes(k));
}

/**
 * Evalúa una tool call según autonomía y confirmaciones pendientes.
 * @param {{ name: string, arguments: object }} call
 * @param {{ confirmedTools?: Set<string>, userText?: string }} ctx
 */
export function evaluateToolCall(call, ctx = {}) {
  const def = catalog.get(call.name);
  if (!def) {
    return {
      status: 'blocked',
      reason: 'unknown_tool',
      message: `Tool desconocida: ${call.name}`,
    };
  }

  if (def.autonomy === AUTONOMY.NEVER) {
    return {
      status: 'blocked',
      reason: 'never',
      message: POLICY_MESSAGES.blocked_never(call.name),
      tool: def,
    };
  }

  if (def.autonomy === AUTONOMY.CONFIRM) {
    const args = call.arguments || {};
    const alreadyConfirmed =
      args.confirmed === true ||
      ctx.confirmedTools?.has(call.name) ||
      isAffirmativeFollowUp(ctx.userText);

    if (!alreadyConfirmed) {
      return {
        status: 'pending_confirmation',
        reason: 'confirm',
        message: POLICY_MESSAGES.needs_confirmation(
          call.name,
          summarizeArgs(args),
        ),
        tool: def,
        proposedArguments: args,
      };
    }
  }

  return { status: 'allowed', tool: def };
}

function isAffirmativeFollowUp(text) {
  const t = String(text || '')
    .trim()
    .toLowerCase();
  if (['sí', 'si', 'ok', 'vale', 'confirmo', 'adelante', 'yes'].includes(t)) return true;
  return /^(sí|si)\b/.test(t) && t.length < 48;
}

function summarizeArgs(args) {
  try {
    return '```json\n' + JSON.stringify(args, null, 2) + '\n```';
  } catch {
    return String(args);
  }
}
