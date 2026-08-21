import { executeTool } from '../adapters/index.js';
import { getIdentity } from '../identity/context.js';
import { decorateAction } from './cards.js';

function firstName(user) {
  const raw = String(user?.name || '').trim();
  return raw.split(/\s+/)[0] || '';
}

function helloByHour(date = new Date()) {
  const h = date.getHours();
  if (h < 6) return 'Buenas noches';
  if (h < 12) return 'Buenos días';
  if (h < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

async function safeTool(name, args) {
  try {
    const result = await executeTool(name, args);
    return decorateAction({ status: 'executed', tool: name, result });
  } catch {
    return null;
  }
}

function snippet(action) {
  const body = action?.card?.body || action?.result?.mensaje || '';
  return String(body).replace(/\s+/g, ' ').replace(/ ¿Seguimos.*$/, '').trim();
}

/**
 * Saludo corto con contexto real de las apps vinculadas.
 */
export async function buildGreeting() {
  const identity = getIdentity();
  const user = identity?.user || null;
  const links = identity?.links || {};
  const name = firstName(user);
  const hello = helloByHour();
  const greet = name ? `${hello}, ${name}.` : `${hello}.`;

  const linked = Object.entries(links)
    .filter(([, v]) => v?.token)
    .map(([k]) => k);

  if (!linked.length) {
    return {
      reply: `${greet} Vincula una app desde cuenta y empiezo a echarte un cable de verdad. ¿Por dónde empezamos?`,
      actions: [],
      context: { linked: [], empty: true },
    };
  }

  const jobs = [];
  if (links.mindra?.token) {
    jobs.push(safeTool('mindra_list_emotions', { period: 'today' }));
  }
  if (links.igym?.token) {
    jobs.push(safeTool('igym_list_workout', {}));
  }
  if (links.questly?.token) {
    jobs.push(safeTool('questly_list_pending_tasks', {}));
  }

  const actions = (await Promise.all(jobs)).filter(Boolean);
  const bits = actions.map(snippet).filter(Boolean).slice(0, 3);

  const reply = bits.length
    ? `${greet} ${bits.join(' ')} ¿En qué te ayudo?`
    : `${greet} Estoy al tanto de ${linked.length === 1 ? 'tu app' : 'tus apps'}. ¿En qué te ayudo?`;

  return {
    reply,
    actions,
    context: { linked, empty: false },
  };
}
