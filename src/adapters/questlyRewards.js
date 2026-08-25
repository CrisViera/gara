import { pickBestTask, unwrapTasks } from './questlyTasks.js';
import { compactListMessage } from '../present/format.js';

export function unwrapRewards(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.rewards)) return payload.rewards;
  if (Array.isArray(payload?.data?.rewards)) return payload.data.rewards;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

export function pointsBalance(payload) {
  return payload?.points_balance ?? payload?.data?.points_balance ?? payload?.balance ?? null;
}

function rewardTitle(reward) {
  return String(reward?.title || reward?.name || '').trim();
}

export function summarizeRewards(payload) {
  const list = unwrapRewards(payload);
  const points = pointsBalance(payload);
  const head = points != null ? `Premios en Questly (${points} pts)` : 'Premios en Questly';
  if (!list.length) {
    return points != null
      ? `Tienes ${points} puntos en Questly. No hay premios disponibles ahora.`
      : 'No hay recompensas disponibles en Questly.';
  }
  const lines = list.map((r) => {
    const cost = r.cost_points != null ? ` · ${r.cost_points} pts` : '';
    return `${rewardTitle(r) || `Premio #${r.id}`}${cost}`;
  });
  return compactListMessage(head, lines, { max: 5 });
}

export function summarizeHistory(payload) {
  const list = unwrapTasks(payload);
  if (!list.length) return 'No hay historial de tareas en Questly.';
  return compactListMessage(
    'Hecho en Questly',
    list.map((t) => t.title || t.name || `Tarea #${t.id}`),
    { max: 5 },
  );
}

export async function resolveRewardRedeem(args, { apiFetch, dryRun }) {
  const query = String(args.query || args.title || args.reward || '').trim();
  if (!query) {
    return { mensaje: 'Dime qué recompensa quieres canjear.' };
  }
  if (dryRun) {
    return { dry_run: true, mensaje: `Canjearía «${query}» en Questly.` };
  }
  const payload = await apiFetch('questly', '/child/rewards');
  const list = unwrapRewards(payload).map((r) => ({ ...r, title: rewardTitle(r) }));
  const picked = pickBestTask(list, query);
  if (picked.ambiguous || (!picked.best && picked.close.length > 1)) {
    return {
      needs_context: true,
      reason: 'ambiguous_reward',
      question: '¿Cuál de estos premios quieres canjear?',
      options: picked.close.slice(0, 5).map((r) => rewardTitle(r) || `Premio #${r.id}`),
    };
  }
  if (!picked.best) {
    return { mensaje: `No he encontrado un premio que coincida con «${query}» en Questly.` };
  }
  const data = await apiFetch('questly', `/child/rewards/${picked.best.id}/redeem`, {
    method: 'POST',
    body: {},
  });
  return {
    ...data,
    mensaje:
      data?.mensaje ||
      data?.message ||
      `He pedido canjear «${rewardTitle(picked.best)}» en Questly.`,
    _gara: { id: picked.best.id, title: rewardTitle(picked.best) },
  };
}
