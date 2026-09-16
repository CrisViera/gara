import { houseHealth } from '../reliability/health.js';
import { listQueuedActions, cancelQueueItem, takeRetryBatch, markQueueItem } from '../reliability/queue.js';
import { getIdentity } from '../identity/context.js';
import { executeTool } from './index.js';
import { flags } from '../reliability/util.js';

export async function garaHouseHealth() {
  return houseHealth();
}

export async function garaListPending() {
  const userId = getIdentity()?.user?.id;
  if (!userId) {
    return { app: 'gara', items: [], mensaje: 'No hay sesión para ver pedidos pendientes.' };
  }
  const items = listQueuedActions(userId);
  if (!items.length) {
    return { app: 'gara', items: [], mensaje: 'No tienes pedidos en cola. Todo al día.' };
  }
  const lines = items.slice(0, 10).map((i) => `· ${i.toolName.replace(/_/g, ' ')} (${i.app}) — ${i.error || 'pendiente'}`);
  return {
    app: 'gara',
    items,
    mensaje: `Tienes ${items.length} pedido${items.length === 1 ? '' : 's'} en cola:\n${lines.join('\n')}`,
  };
}

export async function garaRetryPending(args = {}) {
  const userId = getIdentity()?.user?.id;
  if (!userId) return { app: 'gara', mensaje: 'Sin sesión.' };
  const id = String(args.id || '').trim();
  let batch = [];
  if (id) {
    const all = listQueuedActions(userId);
    const one = all.find((i) => i.id === id);
    if (!one) return { app: 'gara', mensaje: `No encuentro el pedido ${id}.` };
    markQueueItem(userId, id, { status: 'retrying', attempts: Number(one.attempts || 0) + 1 });
    batch = [one];
  } else {
    batch = takeRetryBatch(userId, Number(args.limit) || 3);
  }
  if (!batch.length) return { app: 'gara', mensaje: 'No hay nada pendiente que reintentar.' };

  const results = [];
  for (const item of batch) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const result = await executeTool(item.toolName, { ...item.arguments, confirmed: true });
      markQueueItem(userId, item.id, { status: 'done' });
      results.push({ id: item.id, ok: true, mensaje: result?.mensaje });
    } catch (err) {
      markQueueItem(userId, item.id, {
        status: Number(item.attempts || 0) >= 5 ? 'failed' : 'pending',
        error: err.message,
      });
      results.push({ id: item.id, ok: false, error: err.message });
    }
  }
  const ok = results.filter((r) => r.ok).length;
  return {
    app: 'gara',
    results,
    mensaje: `Reintento: ${ok}/${results.length} bien.${results
      .map((r) => (r.ok ? `\n· ${r.id} ok` : `\n· ${r.id} falló: ${r.error}`))
      .join('')}`,
  };
}

export async function garaCancelPending(args = {}) {
  const userId = getIdentity()?.user?.id;
  const id = String(args.id || '').trim();
  if (!userId || !id) {
    return { needs_context: true, question: '¿Qué pedido cancelo? Dime el id.', await: 'id' };
  }
  cancelQueueItem(userId, id);
  return { app: 'gara', mensaje: `He cancelado el pedido ${id}.` };
}

export async function garaReliabilityStatus() {
  const f = flags();
  return {
    app: 'gara',
    flags: f,
    mensaje: `Fiabilidad: cola ${f.queue ? 'on' : 'off'}, circuit ${f.circuit ? 'on' : 'off'}, idempotencia ${f.idempotency ? 'on' : 'off'}, auditoría ${f.audit ? 'on' : 'off'}, anomalía ${f.anomaly ? 'on' : 'off'}, solo-lectura ${f.readOnly ? 'on' : 'off'}.`,
  };
}
