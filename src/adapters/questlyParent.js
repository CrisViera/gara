import { getIdentity } from '../identity/context.js';
import { compactListMessage } from '../present/format.js';
import { pickBestTask, summarizePending, unwrapTasks } from './questlyTasks.js';
import { orderedConfirm } from '../present/format.js';

function status403(err) {
  return Number(err?.status) === 403;
}

export function questlyCachedRole() {
  return getIdentity()?.links?.questly?.role || null;
}

export async function detectQuestlyRole(apiFetch) {
  const stored = getIdentity()?.links?.questly?.role;
  if (stored) return stored;
  try {
    const me = await apiFetch('questly', '/auth/me');
    const role = me?.role || me?.user?.role || me?.data?.role || null;
    const link = getIdentity()?.links?.questly;
    if (role && link) link.role = role;
    return role;
  } catch {
    return null;
  }
}

export async function listQuestlyPending(apiFetch, { dryRun } = {}) {
  if (dryRun) {
    return { dry_run: true, mensaje: 'Consultaría tus tareas en Questly.' };
  }
  const role = await detectQuestlyRole(apiFetch);
  if (role === 'parent') {
    return listParentTasks(apiFetch);
  }
  try {
    const data = await apiFetch('questly', '/child/tasks/pending');
    const list = unwrapTasks(data);
    return {
      tasks: list,
      mensaje: summarizePending(list),
      _gara: { role: 'child', items: list.map((t) => ({ producto: t.title || t.name })) },
    };
  } catch (err) {
    if (!status403(err)) throw err;
    return listParentTasks(apiFetch);
  }
}

async function listParentTasks(apiFetch) {
  const data = await apiFetch('questly', '/parent/tasks');
  const list = unwrapTasks(data);
  if (!list.length) {
    return { tasks: [], mensaje: 'No hay tareas en Questly (cuenta padre).' };
  }
  const lines = list.map((t) => {
    const child = t.child?.name || t.child_name || '';
    const status = t.status || 'pendiente';
    return `${t.title || t.name}${child ? ` · ${child}` : ''} · ${status}`;
  });
  return {
    tasks: list,
    mensaje: compactListMessage('Tareas en Questly', lines, { max: 5 }),
    _gara: { role: 'parent' },
  };
}

export async function listQuestlyChildren(apiFetch) {
  const data = await apiFetch('questly', '/parent/children');
  return Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
}

function pickChild(children, query) {
  if (!children.length) return { best: null, close: [], ambiguous: false };
  if (children.length === 1 && !query) return { best: children[0], close: children, ambiguous: false };
  if (!query) return { best: null, close: children, ambiguous: children.length > 1 };
  const mapped = children.map((c) => ({ ...c, title: c.name || c.email || `Hijo #${c.id}` }));
  const picked = pickBestTask(mapped, query);
  return {
    best: picked.best,
    close: picked.close.length ? picked.close : children,
    ambiguous: Boolean(picked.ambiguous),
  };
}

export async function createParentTask(args, { apiFetch, dryRun }) {
  const title = String(args.title || args.tarea || '').trim();
  if (!title) return { mensaje: 'Dime el título de la tarea.' };
  if (dryRun) {
    return { dry_run: true, mensaje: `Crearía la tarea «${title}» en Questly.` };
  }
  const children = await listQuestlyChildren(apiFetch);
  const picked = pickChild(children, args.child || args.hijo || args.child_query);
  if ((picked.ambiguous || !picked.best) && picked.close.length > 1) {
    return {
      needs_context: true,
      reason: picked.ambiguous ? 'ambiguous_child' : 'which_child',
      question: '¿Para qué hijo es la tarea?',
      options: picked.close.slice(0, 5).map((c) => c.name || c.email || `Hijo #${c.id}`),
    };
  }
  if (!picked.best) {
    return { mensaje: 'No veo hijos en esta cuenta de Questly. Vincula el perfil padre o crea el hijo en la app.' };
  }
  const due = args.due_date || new Date().toISOString().slice(0, 10);
  const points = Math.max(1, Number(args.points) || 10);
  const created = await apiFetch('questly', '/parent/tasks', {
    method: 'POST',
    body: {
      child_id: picked.best.id,
      title,
      description: args.description || null,
      points,
      due_date: due,
    },
  });
  return {
    ...created,
    mensaje: `He creado «${title}» para ${picked.best.name || 'tu hijo'} en Questly (${points} pts).`,
    _gara: { id: created?.id || created?.data?.id, title, child_id: picked.best.id },
  };
}

function unwrapReviews(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

function reviewTitle(row) {
  return (
    row?.task?.title ||
    row?.title ||
    row?.reward?.title ||
    row?.reward_title ||
    `Revisión #${row?.review_id || row?.id}`
  );
}

export function summarizeReviews(taskRows, redemptions) {
  const lines = [];
  for (const row of taskRows) {
    const child = row.task?.child?.name || row.child?.name || '';
    lines.push(`Tarea: ${reviewTitle(row)}${child ? ` · ${child}` : ''}`);
  }
  for (const row of redemptions) {
    const child = row.child?.name || '';
    lines.push(`Canje: ${reviewTitle(row)}${child ? ` · ${child}` : ''}`);
  }
  if (!lines.length) return 'No hay revisiones pendientes en Questly.';
  return compactListMessage('Pendiente de revisar en Questly', lines, { max: 5 });
}

export async function listQuestlyReviews(apiFetch, { dryRun } = {}) {
  if (dryRun) return { dry_run: true, mensaje: 'Consultaría las revisiones de Questly.' };
  let tasks = [];
  let redemptions = [];
  try {
    tasks = unwrapReviews(await apiFetch('questly', '/parent/reviews/tasks'));
  } catch (err) {
    if (!status403(err)) throw err;
    return { mensaje: 'Las revisiones de Questly son de la cuenta padre. Vincula el perfil padre para verlas.' };
  }
  try {
    redemptions = unwrapReviews(await apiFetch('questly', '/parent/reviews/redemptions'));
  } catch {
    redemptions = [];
  }
  return {
    reviews: tasks,
    redemptions,
    mensaje: summarizeReviews(tasks, redemptions),
  };
}

export async function resolveQuestlyReview(args, { apiFetch, dryRun }) {
  const query = String(args.query || args.title || '').trim();
  const decision = args.decision === 'rejected' ? 'rejected' : 'approved';
  if (dryRun) {
    return { dry_run: true, mensaje: `Revisaría «${query || 'eso'}» en Questly (${decision}).` };
  }
  const listed = await listQuestlyReviews(apiFetch, { dryRun: false });
  if (listed.mensaje && !listed.reviews && listed.mensaje.includes('cuenta padre')) return listed;
  const tasks = listed.reviews || [];
  const redemptions = listed.redemptions || [];
  const pool = [
    ...tasks.map((row) => ({ kind: row.review_kind || 'task', row, title: reviewTitle(row) })),
    ...redemptions.map((row) => ({ kind: 'redemption', row, title: reviewTitle(row) })),
  ];
  if (!pool.length) return { mensaje: 'No hay nada pendiente de revisar en Questly.' };

  let chosen = pool;
  if (query && !/^(todas?|todo)$/.test(query.toLowerCase())) {
    const picked = pickBestTask(pool, query);
    if (picked.ambiguous && picked.close.length > 1) {
      return {
        needs_context: true,
        reason: 'ambiguous_review',
        question: '¿Cuál de estas revisiones?',
        options: picked.close.slice(0, 5).map((r) => r.title),
      };
    }
    if (!picked.best) {
      return {
        needs_context: true,
        reason: 'review_not_found',
        question: `No encontré «${query}». ¿Cuál revisamos?`,
        options: pool.slice(0, 5).map((r) => r.title),
      };
    }
    chosen = [picked.best];
  }

  const done = [];
  for (const item of chosen) {
    if (item.kind === 'redemption') {
      const id = item.row.id || item.row.review_id;
      done.push(
        await apiFetch('questly', `/parent/reviews/redemptions/${id}`, {
          method: 'PATCH',
          body: { decision },
        }),
      );
    } else if (item.kind === 'occurrence') {
      const id = item.row.review_id || item.row.occurrence?.id || item.row.id;
      done.push(
        await apiFetch('questly', `/parent/reviews/occurrences/${id}`, {
          method: 'PATCH',
          body: { decision },
        }),
      );
    } else {
      const id = item.row.review_id || item.row.task?.id || item.row.id;
      done.push(
        await apiFetch('questly', `/parent/reviews/tasks/${id}`, {
          method: 'PATCH',
          body: { decision },
        }),
      );
    }
  }
  const verb = decision === 'approved' ? 'aprobado' : 'rechazado';
  const names = chosen.map((c) => c.title);
  return {
    ...done[0],
    mensaje: orderedConfirm(`He ${verb} en Questly`, names),
    _gara: { titles: names, decision },
  };
}
