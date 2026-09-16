import { getIdentity } from '../identity/context.js';
import { toolApp, toolAppKey, WRITE_TOOLS } from '../present/labels.js';
import { flags, isAppEnabled } from './util.js';
import { circuitStatus, circuitRecordFailure, circuitRecordSuccess } from './circuitBreaker.js';
import { idempotencyGet, idempotencyPut, idempotencyKey } from './idempotency.js';
import { enqueueFailedAction } from './queue.js';
import { auditWrite } from './audit.js';
import { shouldReconfirmAnomaly } from './anomaly.js';

export function guardBeforeTool(toolName, args = {}, { userText = '' } = {}) {
  const appKey = toolAppKey(toolName);
  if (!isAppEnabled(appKey) && appKey !== 'gara') {
    const err = new Error(`${toolApp(toolName)} está desactivada ahora mismo.`);
    err.code = 'APP_DISABLED';
    throw err;
  }

  if (flags().readOnly && WRITE_TOOLS.has(toolName)) {
    return {
      blocked: true,
      mensaje: 'Estoy en modo solo lectura: no escribo en las apps. Quítame GARA_READ_ONLY o dime «modo escritura» cuando lo tengamos en ajustes.',
    };
  }

  const circ = circuitStatus(appKey);
  if (!circ.allowed && WRITE_TOOLS.has(toolName)) {
    return {
      blocked: true,
      mensaje: circ.mensaje || `${toolApp(toolName)} está en pausa tras fallos. Prueba en un rato.`,
    };
  }

  const userId = getIdentity()?.user?.id || null;
  const anomaly = shouldReconfirmAnomaly(userId, toolName, args);
  if (anomaly && WRITE_TOOLS.has(toolName)) {
    return { needs_confirmation: true, ...anomaly, arguments: { ...args, anomaly_confirmed: false } };
  }

  if (flags().idempotency && WRITE_TOOLS.has(toolName) && args.confirmed === true) {
    const key = args._idempotencyKey || idempotencyKey(toolName, args, userText);
    const cached = idempotencyGet(userId, key);
    if (cached?.result) {
      return {
        cached: true,
        result: {
          ...cached.result,
          idempotent: true,
          mensaje: cached.result.mensaje || 'Eso ya lo hice hace un momento; no lo duplico.',
        },
      };
    }
  }

  return { ok: true };
}

export function afterToolSuccess(toolName, args, result) {
  const appKey = toolAppKey(toolName);
  circuitRecordSuccess(appKey);
  const userId = getIdentity()?.user?.id || null;
  if (WRITE_TOOLS.has(toolName) && result && !result.needs_confirmation && !result.needs_context) {
    auditWrite({ userId, toolName, args, result, status: 'executed' });
    if (flags().idempotency && args?.confirmed === true) {
      const key = args._idempotencyKey || idempotencyKey(toolName, args);
      idempotencyPut(userId, key, result);
    }
  }
}

export function afterToolFailure(toolName, args, err) {
  const appKey = toolAppKey(toolName);
  const status = Number(err?.status);
  const hard =
    err?.code === 'APP_UNREACHABLE' || status === 502 || status === 503 || status === 504 || status === 0;
  if (hard) circuitRecordFailure(appKey);
  const userId = getIdentity()?.user?.id || null;
  if (WRITE_TOOLS.has(toolName) && hard && userId) {
    const item = enqueueFailedAction(userId, {
      toolName,
      arguments: args,
      error: err?.message,
      app: appKey,
    });
    if (item) {
      err.queued = true;
      err.queueId = item.id;
      err.message = `${err.message} Lo he dejado en cola (id ${item.id}) para reintentarlo.`;
    }
  }
  auditWrite({
    userId,
    toolName,
    args,
    result: { mensaje: err?.message },
    status: 'error',
  });
}
