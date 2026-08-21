import { config } from '../config.js';
import { assertAppConfigured, getAppAuthHeaders } from '../auth/index.js';
import { resolveLaunch } from '../identity/launch.js';
import { toGramos, resolveAlimentoAndRegister } from './igymConsumo.js';
import { resolveSerieAndRegister } from './igymSerie.js';
import { summarizeMindraEmotions } from './mindraEmotions.js';
import { summarizeNutricion, summarizeWorkouts, todayStamp } from './igymSummaries.js';

export async function apiFetch(appKey, path, { method = 'GET', body, requireToken = true } = {}) {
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
    const created = await apiFetch('mindra', '/emotions', {
      method: 'POST',
      body: {
        emotion: args.emotion,
        intensity: args.intensity,
        trigger: args.trigger ?? null,
        notes: args.notes ?? null,
      },
    });
    const emotion = args.emotion || created?.emotion || created?.data?.emotion;
    const id = created?.id || created?.data?.id || created?.uuid;
    return {
      ...created,
      mensaje: emotion
        ? `He apuntado ${emotion} en Mindra.`
        : 'He apuntado cómo te sientes en Mindra.',
      _gara: { id: id || null, emotion },
    };
  },

  async mindra_list_emotions(args) {
    const period = args?.period || 'today';
    const data = await apiFetch('mindra', '/emotions');
    if (data?.dry_run) {
      return {
        ...data,
        mensaje: `Consultaría en Mindra cómo te has sentido (${period}).`,
      };
    }
    return summarizeMindraEmotions(data, period);
  },

  async mindra_get_weekly_report() {
    const data = await apiFetch('mindra', '/reports/weekly');
    if (data?.dry_run) {
      return { ...data, mensaje: 'Consultaría tu informe semanal en Mindra.' };
    }
    const summary =
      data?.narrative ||
      data?.resumen ||
      data?.summary ||
      data?.data?.narrative ||
      data?.data?.summary;
    const count = data?.emotions_count ?? data?.data?.emotions_count;
    const top = data?.most_common_emotion ?? data?.data?.most_common_emotion;
    const mensaje =
      summary ||
      (top
        ? `En Mindra, esta semana la emoción más frecuente fue ${top}${count != null ? ` (${count} registros)` : ''}.`
        : count
          ? `En Mindra esta semana hay ${count} emociones registradas.`
          : 'He mirado tu informe semanal en Mindra.');
    return { ...data, mensaje };
  },

  async mindra_create_crisis_event() {
    throw new Error('Tool bloqueada por política (never)');
  },

  async igym_get_nutricion_hoy() {
    const data = await apiFetch('igym', '/nutricion/resumen-hoy');
    if (data?.dry_run) {
      return { ...data, mensaje: 'Consultaría tu nutrición de hoy en iGym.' };
    }
    return summarizeNutricion(data);
  },

  async igym_register_water(args) {
    const data = await apiFetch('igym', '/nutricion/agua', {
      method: 'POST',
      body: { ml: args.ml },
    });
    return {
      ...data,
      mensaje: data?.mensaje || `He apuntado ${args.ml} ml de agua en iGym.`,
      _gara: { ml: args.ml, id: data?.id || data?.data?.id || null },
    };
  },

  async igym_register_consumo(args) {
    return resolveAlimentoAndRegister(args, { apiFetch, dryRun: config.dryRun });
  },

  async igym_start_workout(args) {
    const data = await apiFetch('igym', '/entrenamientos', {
      method: 'POST',
      body: {
        rutina_id: args.rutina_id ?? null,
        notas: args.notas ?? null,
      },
    });
    return {
      ...data,
      mensaje: data?.mensaje || 'He abierto un entrenamiento en iGym.',
      _gara: { entrenamiento_id: data?.id || data?.data?.id || null },
    };
  },

  async igym_register_serie(args) {
    return resolveSerieAndRegister(args, { apiFetch, dryRun: config.dryRun });
  },

  async igym_list_workout() {
    const data = await apiFetch('igym', `/entrenamientos?fecha=${todayStamp()}`);
    if (data?.dry_run) {
      return { ...data, mensaje: 'Consultaría tus entrenamientos de hoy en iGym.' };
    }
    return summarizeWorkouts(data);
  },

  async quefalta_add_to_list(args) {
    const items = (args.items || []).map((item) => ({
      producto: item.producto,
      cantidad: item.cantidad ?? 1,
    }));
    const data = await quefaltaProxy({
      intencion: 'DESEO_COMPRA',
      items,
    });
    return {
      ...data,
      mensaje: data?.mensaje || data?.message || `He añadido a la lista de QueFalta.`,
      _gara: { items },
    };
  },

  async quefalta_query_stock(args) {
    const map = {
      total: 'CONSULTA_STOCK_TOTAL',
      bajo: 'CONSULTA_STOCK_BAJO',
      especifico: 'CONSULTA_STOCK_ESPECIFICO',
    };
    const data = await quefaltaProxy({
      intencion: map[args.mode],
      producto: args.producto ?? null,
    });
    return {
      ...data,
      mensaje:
        data?.mensaje ||
        data?.message ||
        (args.mode === 'especifico'
          ? `He consultado ${args.producto} en QueFalta.`
          : 'He consultado la despensa en QueFalta.'),
    };
  },

  async quefalta_query_shopping_list() {
    const data = await quefaltaProxy({ intencion: 'CONSULTA_LISTA_COMPRA' });
    const raw = data?.items || data?.lista || data?.body?.items || [];
    const items = (Array.isArray(raw) ? raw : []).map((i) =>
      typeof i === 'string'
        ? { producto: i, cantidad: 1 }
        : { producto: i.producto || i.name || 'producto', cantidad: i.cantidad ?? 1 },
    );
    return {
      ...data,
      items,
      mensaje: data?.mensaje || data?.message || 'He consultado la lista de la compra en QueFalta.',
      _gara: { items },
    };
  },

  async quefalta_remove_from_list(args) {
    const products = [
      ...(Array.isArray(args.items) ? args.items.map((i) => i?.producto) : []),
      args.producto,
    ]
      .map((p) => String(p || '').trim())
      .filter(Boolean);
    const unique = [...new Set(products)];
    if (!unique.length) {
      return { mensaje: 'No me has dicho qué quitar de la lista.' };
    }
    const results = [];
    for (const producto of unique) {
      const data = await quefaltaProxy({
        intencion: 'QUITAR_DE_LISTA',
        producto,
      });
      results.push(data);
    }
    const last = results[results.length - 1] || {};
    const names = unique.join(', ');
    return {
      ...last,
      mensaje:
        last?.mensaje ||
        last?.message ||
        (unique.length === 1
          ? `He quitado ${names} de la lista de la compra.`
          : `He quitado ${names} de la lista de la compra.`),
      _gara: { items: unique.map((producto) => ({ producto })) },
    };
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
    const created = await apiFetch('musametrica', '/poems', {
      method: 'POST',
      body: {
        category: args.category,
        title: args.title,
      },
    });
    return {
      ...created,
      mensaje: created?.mensaje || `He creado el poema en MusaMetrica.`,
      _gara: { id: created?.id || created?.data?.id || null, title: args.title },
    };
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
    const data = await apiFetch('questly', `/child/tasks/${args.task_id}/complete`, {
      method: 'PATCH',
      body: {},
    });
    return {
      ...data,
      mensaje: data?.mensaje || data?.message || 'He marcado esa tarea como hecha en Questly.',
      _gara: { task_id: args.task_id },
    };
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
