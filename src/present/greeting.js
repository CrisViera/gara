import { decorateAction } from './cards.js';
import { getIdentity } from '../identity/context.js';
import { firstName } from '../identity/name.js';
import { executeTool } from '../adapters/index.js';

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

function chipsFor({ linked, hour, empty }) {
  if (empty) return ['Vincular Mindra', 'Vincular iGym', 'Vincular QueFalta'];
  const chips = [];
  if (hour < 12) {
    if (linked.includes('igym')) chips.push('¿Qué he comido hoy?', 'Hazme una tabla para hoy');
    if (linked.includes('mindra')) chips.push('Hoy me encuentro…');
  } else if (hour < 20) {
    if (linked.includes('igym')) chips.push('¿Qué entrené hoy?', '8 reps de press con 30 kg');
    if (linked.includes('quefalta')) chips.push('Qué ceno con lo que hay', '¿Qué falta?');
  } else {
    if (linked.includes('mindra')) chips.push('Cómo me he sentido hoy');
    if (linked.includes('questly')) chips.push('Tareas pendientes en Questly');
  }
  if (linked.includes('quefalta') && !chips.some((c) => /falta|lista/.test(c))) {
    chips.push('¿Qué falta?');
  }
  return chips.slice(0, 5);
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
  const greet = name ? `${hello}, ${name}` : hello;
  const hour = new Date().getHours();

  const linked = Object.entries(links)
    .filter(([, v]) => v?.token)
    .map(([k]) => k);

  if (!linked.length) {
    return {
      reply: `${greet}. Soy Gara. Vincula una app desde cuenta y empiezo a echarte un cable de verdad. La primera victoria puede ser algo simple: un vaso de agua, lo que falta o cómo te sientes.`,
      actions: [],
      chips: chipsFor({ linked, hour, empty: true }),
      context: { linked: [], empty: true },
    };
  }

  const jobs = [];
  if (links.mindra?.token) jobs.push(safeTool('mindra_list_emotions', { period: 'today' }));
  if (links.igym?.token) {
    jobs.push(safeTool('igym_get_nutricion_hoy', {}));
    jobs.push(safeTool('igym_list_workout', {}));
  }
  if (links.quefalta?.token) jobs.push(safeTool('quefalta_query_shopping_list', {}));
  if (links.questly?.token) jobs.push(safeTool('questly_list_pending_tasks', {}));

  const actions = (await Promise.all(jobs)).filter(Boolean);
  const bits = actions.map(snippet).filter(Boolean).slice(0, 3);

  const reply = bits.length
    ? `${greet}. ${bits.join(' ')} ¿En qué te ayudo?`
    : `${greet}. Soy Gara. Estoy al tanto de ${linked.length === 1 ? 'tu app' : 'tus apps'}. ¿En qué te ayudo?`;

  return {
    reply,
    actions,
    chips: chipsFor({ linked, hour, empty: false }),
    context: { linked, empty: false },
  };
}

