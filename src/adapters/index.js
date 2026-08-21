import { config } from '../config.js';
import { assertAppConfigured, getAppAuthHeaders } from '../auth/index.js';
import { resolveLaunch } from '../identity/launch.js';
import { toGramos, resolveAlimentoAndRegister } from './igymConsumo.js';
import { resolveSerieAndRegister } from './igymSerie.js';

async function apiFetch(appKey, path, { method = 'GET', body, requireToken = true } = {}) {
  assertAppConfigured(appKey, { requireToken });

  const app = config.apps[appKey];

  if (config.dryRun) {
    return {
      dry_run: true,
      app: appKey,
      method,
      path,
      body: body ?? null,
    };
  }

  const headers = getAppAuthHeaders(appKey);
  const res = await fetch(`${app.baseUrl.replace(/\/$/, '')}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const err = new Error(`${appKey} ${method} ${path} → ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

async function quefaltaProxy(orden) {
  return apiFetch('quefalta', '/gara/proxy', {
    method: 'POST',
    body: orden,
  });
}

export const adapters = {
  async ask_clarification(args) {
    return {
      type: 'clarification',
      question: args.question,
      options: args.options,
    };
  },

  async open_app(args) {
    return resolveLaunch(args.app, args.screen);
  },

  async mindra_create_emotion(args) {
    return apiFetch('mindra', '/emotions', {
      method: 'POST',
      body: {
        emotion: args.emotion,
        intensity: args.intensity,
        trigger: args.trigger ?? null,
        notes: args.notes ?? null,
      },
    });
  },

  async mindra_get_weekly_report() {
    return apiFetch('mindra', '/reports/weekly');
  },

  async mindra_create_crisis_event() {
    throw new Error('Tool bloqueada por política (never)');
  },

  async igym_get_nutricion_hoy() {
    return apiFetch('igym', '/nutricion/resumen-hoy');
  },

  async igym_register_water(args) {
    return apiFetch('igym', '/nutricion/agua', {
      method: 'POST',
      body: { ml: args.ml },
    });
  },

  async igym_register_consumo(args) {
    return resolveAlimentoAndRegister(args, { apiFetch, dryRun: config.dryRun });
  },

  async igym_start_workout(args) {
    return apiFetch('igym', '/entrenamientos', {
      method: 'POST',
      body: {
        rutina_id: args.rutina_id ?? null,
        notas: args.notas ?? null,
      },
    });
  },

  async igym_register_serie(args) {
    return resolveSerieAndRegister(args, { apiFetch, dryRun: config.dryRun });
  },

  async quefalta_add_to_list(args) {
    return quefaltaProxy({
      intencion: 'DESEO_COMPRA',
      items: (args.items || []).map((item) => ({
        producto: item.producto,
        cantidad: item.cantidad ?? 1,
      })),
    });
  },

  async quefalta_query_stock(args) {
    const map = {
      total: 'CONSULTA_STOCK_TOTAL',
      bajo: 'CONSULTA_STOCK_BAJO',
      especifico: 'CONSULTA_STOCK_ESPECIFICO',
    };
    return quefaltaProxy({
      intencion: map[args.mode],
      producto: args.producto ?? null,
    });
  },

  async quefalta_query_shopping_list() {
    return quefaltaProxy({ intencion: 'CONSULTA_LISTA_COMPRA' });
  },

  async quefalta_register_consumption(args) {
    return quefaltaProxy({
      intencion: 'GASTO_DIRECTO',
      producto: args.producto,
      cantidad: args.cantidad ?? 1,
      motivo: args.motivo ?? 'consumido',
    });
  },

  async quefalta_clear_shopping_list(args) {
    return quefaltaProxy({
      intencion: 'VACIAR_LISTA_COMPRA',
      confirmado: args.confirmed === true,
    });
  },

  async quefalta_clear_pantry(args) {
    return quefaltaProxy({
      intencion: 'VACIADO_DESPENSA',
      confirmado: args.confirmed === true,
    });
  },

  async musametrica_list_recent_poems(args) {
    const limit = Math.min(Math.max(Number(args.limit) || 5, 1), 10);
    const data = await apiFetch('musametrica', `/poems/recent?limit=${limit}`);
    if (config.dryRun && data?.dry_run) return data;
    const list = Array.isArray(data) ? data : [];
    return {
      poems: list,
      mensaje:
        list.length === 0
          ? 'No hay poemas recientes en MusaMetrica.'
          : `Poemas recientes:\n${list
              .map((p) => `• ${p.title || 'Sin título'} (${p.category})`)
              .join('\n')}`,
    };
  },

  async musametrica_create_poem(args) {
    return apiFetch('musametrica', '/poems', {
      method: 'POST',
      body: {
        category: args.category,
        title: args.title,
      },
    });
  },

  async questly_list_pending_tasks() {
    const data = await apiFetch('questly', '/child/tasks/pending');
    if (config.dryRun && data?.dry_run) return data;
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
    return {
      tasks: list,
      mensaje:
        list.length === 0
          ? 'No hay tareas pendientes en Questly.'
          : `Pendientes en Questly:\n${list
              .map((t) => `• #${t.id ?? t.task_id} ${t.title || t.name || 'tarea'}`)
              .join('\n')}`,
    };
  },

  async questly_complete_task(args) {
    return apiFetch('questly', `/child/tasks/${args.task_id}/complete`, {
      method: 'PATCH',
      body: {},
    });
  },
};

export async function executeTool(name, args) {
  const fn = adapters[name];
  if (!fn) {
    throw new Error(`Sin adaptador para ${name}`);
  }
  return fn(args || {});
}

export { toGramos };
