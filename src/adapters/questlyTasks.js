import { tokenize } from './igymSerie.js';
import { extractAfterCue, foldText, splitNamedList } from '../intent/phrases.js';
import { orderedConfirm, compactListMessage } from '../present/format.js';

export function unwrapTasks(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.tasks)) return payload.tasks;
  return [];
}

function taskTitle(task) {
  return String(task?.title || task?.name || '').trim();
}

function stripTaskCue(part) {
  let s = String(part || '').trim();
  for (let i = 0; i < 4; i += 1) {
    const next = s
      .replace(/^(el|la|los|las|un|una|unos|unas|del|de las|de los|de la|de)\s+/i, '')
      .replace(/^(tarea|tareas)\s+(de |del |de la )?/, '')
      .trim();
    if (next === s) break;
    s = next;
  }
  return s;
}

function firstNonEmpty(...lists) {
  return lists.find((list) => list.length) || [];
}

export function extractTaskQueries(text) {
  const t = foldText(text);
  if (/tareas? pendientes|pendientes en questly|que tareas/.test(t) && !/(?:he|hemos) (?:hecho|terminado|completado)/.test(t)) {
    return [];
  }
  const raw = firstNonEmpty(
    extractAfterCue(text, /(?:ya )?(?:he|hemos) (?:hecho|terminado|completado|acabado)\s+(.+)/),
    extractAfterCue(text, /(?:completa|completar|marca|marcar)(?:me)?(?: como hecha?s?)?\s+(.+)/),
    extractAfterCue(text, /tareas?\s+(?:de |del |de la )?(.+)/),
  );
  return raw
    .map(stripTaskCue)
    .map((q) => q.replace(/\s+/g, ' ').trim())
    .filter((q) => q.length >= 2)
    .slice(0, 12);
}

function tokenHits(queryTokens, nameTokens) {
  return queryTokens.filter((q) => nameTokens.some((n) => n === q || n.startsWith(q) || q.startsWith(n)))
    .length;
}

/**
 * Empareja «la del cole» con «Deberes del cole» sin exigir el título exacto.
 * Varios títulos que cubren todos los tokens → ambiguous (preguntar).
 */
export function pickBestTask(tasks, query) {
  const list = unwrapTasks(tasks);
  const qTokens = tokenize(query);
  const qNorm = qTokens.join(' ');
  if (!list.length || !qTokens.length) return { best: null, close: [], ambiguous: false };

  const scored = list.map((task, index) => {
    const title = taskTitle(task);
    const nTokens = tokenize(title);
    const nNorm = nTokens.join(' ');
    const hits = tokenHits(qTokens, nTokens);
    let score = hits * 24;
    if (nNorm === qNorm) score += 120;
    if (nNorm.includes(qNorm) || qNorm.includes(nNorm)) score += 40;
    if (hits === qTokens.length) score += qTokens.length >= 2 ? 50 : 22;
    score -= Math.max(0, nTokens.length - hits) * 2;
    score -= index * 0.05;
    return { task, score, hits };
  });
  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  const allTokens = best && best.hits === qTokens.length;
  const fullHits = scored.filter((s) => s.hits === qTokens.length && s.hits > 0);
  const ambiguous = fullHits.length >= 2;
  const closeSource = ambiguous
    ? fullHits.slice(0, 5)
    : scored.filter((s) => s.score >= 18 || s.hits >= 1).slice(0, 5);

  return {
    best: !ambiguous && (allTokens || (best?.score ?? 0) >= 24) ? best.task : null,
    close: closeSource.map((s) => s.task),
    ambiguous,
    score: best?.score ?? 0,
  };
}

function needContext(reason, question, options, extra = {}) {
  return {
    needs_context: true,
    reason,
    question,
    options: options.slice(0, 5),
    ...extra,
  };
}

function queriesFromArgs(args = {}) {
  const fromItems = Array.isArray(args.items)
    ? args.items.map((i) => i?.query || i?.title || i?.tarea || i?.name)
    : [];
  const fromQueries = Array.isArray(args.queries) ? args.queries : [];
  const names = [...fromItems, ...fromQueries, args.query, args.title, args.tarea]
    .map((q) => stripTaskCue(q))
    .filter(Boolean);
  return [...new Set(names)];
}

function isAllQuery(queries) {
  return queries.some((q) => /^(todas?|todo|todas las tareas)$/.test(foldText(q)));
}

export function summarizePending(list) {
  if (!list.length) return 'No hay tareas pendientes en Questly.';
  return compactListMessage(
    'Pendientes en Questly',
    list.map((t) => taskTitle(t) || `Tarea #${t.id ?? t.task_id}`),
    { max: 5 },
  );
}

/**
 * Resuelve títulos («la del cole») contra pendientes y las marca hechas.
 */
export async function resolveTasksAndComplete(args, { apiFetch, dryRun }) {
  const pendingPayload = dryRun ? { dry_run: true, data: [] } : await apiFetch('questly', '/child/tasks/pending');
  if (pendingPayload?.dry_run || dryRun) {
    const queries = queriesFromArgs(args);
    return {
      dry_run: true,
      mensaje: `Marcaría en Questly: ${queries.join(', ') || `tarea #${args.task_id}`}.`,
      _gara: { queries, task_id: args.task_id ?? null },
    };
  }

  const pending = unwrapTasks(pendingPayload).filter(
    (t) => !['done_waiting_review', 'approved'].includes(String(t.status || '')),
  );
  const queries = queriesFromArgs(args);
  const explicitIds = [args.task_id, ...(Array.isArray(args.task_ids) ? args.task_ids : [])].filter(
    (id) => Number.isFinite(Number(id)),
  );

  if (!queries.length && !explicitIds.length) {
    if (pending.length === 1) {
      return completeMany([pending[0]], { apiFetch });
    }
    if (!pending.length) {
      return { mensaje: 'No hay tareas pendientes en Questly.', tasks: [] };
    }
    return needContext(
      'which_task',
      '¿Cuál de estas tareas de Questly has hecho?',
      pending.map(taskTitle).filter(Boolean),
      { tasks: pending.slice(0, 8), draft: { ...args } },
    );
  }

  if (isAllQuery(queries)) {
    if (!pending.length) return { mensaje: 'No hay tareas pendientes en Questly.', tasks: [] };
    return completeMany(pending, { apiFetch });
  }

  const chosen = [];
  const used = new Set();

  for (const id of explicitIds) {
    const hit = pending.find((t) => Number(t.id ?? t.task_id) === Number(id));
    if (!hit) {
      return needContext(
        'task_not_found',
        `No veo la tarea #${id} entre las pendientes de Questly.`,
        [...pending.map(taskTitle).filter(Boolean).slice(0, 4), 'Cancelar'],
        { draft: { ...args } },
      );
    }
    chosen.push(hit);
    used.add(hit);
  }

  for (const query of queries) {
    const remaining = pending.filter((t) => !used.has(t));
    const picked = pickBestTask(remaining, query);
    if (picked.ambiguous && picked.close.length >= 2) {
      return needContext(
        'ambiguous_task',
        `Hay varias tareas parecidas a «${query}» en Questly. ¿Cuál es?`,
        picked.close.map(taskTitle).filter(Boolean),
        { query, candidates: picked.close, draft: { ...args, queries: [query] } },
      );
    }
    if (!picked.best) {
      const options = (picked.close.length ? picked.close : pending).map(taskTitle).filter(Boolean).slice(0, 4);
      return needContext(
        'task_not_found',
        `No encontré una tarea pendiente parecida a «${query}» en Questly. ¿Cuál es?`,
        options.length ? [...options, 'Cancelar'] : ['Cancelar'],
        { query, draft: { ...args, queries: [query] } },
      );
    }
    chosen.push(picked.best);
    used.add(picked.best);
  }

  return completeMany(chosen, { apiFetch });
}

async function completeMany(tasks, { apiFetch }) {
  const unique = [];
  const seen = new Set();
  for (const task of tasks) {
    const key = `${task.id ?? task.task_id}:${task.occurrence_date || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(task);
  }

  const done = [];
  const failures = [];
  for (const task of unique) {
    const id = task.id ?? task.task_id;
    try {
      const body = task.occurrence_date ? { occurrence_date: task.occurrence_date } : {};
      const created = await apiFetch('questly', `/child/tasks/${id}/complete`, {
        method: 'PATCH',
        body,
      });
      done.push({ ...task, ...created, title: taskTitle(task) || taskTitle(created) });
    } catch (err) {
      failures.push({ title: taskTitle(task) || `#${id}`, error: err });
    }
  }

  if (!done.length) {
    throw failures[0]?.error || new Error('No pude marcar la tarea en Questly.');
  }

  const names = done.map((t) => t.title).filter(Boolean);
  const failNote = failures.length
    ? `\nNo pude marcar:\n${failures.map((f) => f.title).join('\n')}`
    : '';
  const ids = done.map((t) => t.id ?? t.task_id).filter(Boolean);
  return {
    ...done[0],
    tasks: done,
    mensaje: orderedConfirm('He marcado como hecha en Questly', names, failNote),
    _gara: {
      task_id: ids[0] || null,
      task_ids: ids,
      titles: names,
      items: names.map((producto) => ({ producto })),
    },
  };
}
