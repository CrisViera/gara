import { humanToolLabel, pickRemoteId, toolApp, toolAppKey, WRITE_TOOLS } from './labels.js';
import { getAppCatalogEntry } from '../identity/catalog.js';
import { visualsFromResult } from './visuals.js';

function compactResult(result) {
  if (!result || typeof result !== 'object') return {};
  return {
    id: pickRemoteId(result),
    mensaje: result.mensaje || result.message || null,
    dry_run: Boolean(result.dry_run),
    _gara: result._gara || null,
    items: result.items || result.body?.items || result._gara?.items || null,
    emotions: Array.isArray(result.emotions) ? result.emotions.slice(0, 8) : null,
    tasks: Array.isArray(result.tasks) ? result.tasks.slice(0, 8) : null,
    poems: Array.isArray(result.poems) ? result.poems.slice(0, 6) : null,
    entrenamientos: Array.isArray(result.entrenamientos)
      ? result.entrenamientos.slice(0, 4)
      : null,
  };
}

function cardType(tool, action) {
  if (action.status === 'pending_confirmation') return 'confirm';
  if (action.status === 'needs_context' || tool === 'ask_clarification') return 'clarify';
  if (action.status === 'error') return 'error';
  if (tool === 'open_app' || tool === 'carmen_open_file') return 'open';
  if (tool === 'request_location') return 'location';
  if (tool === 'mindra_create_emotion' || tool === 'mindra_list_emotions' || tool === 'mindra_delete_emotions') return 'emotion';
  if (tool === 'mindra_get_weekly_report') return 'report';
  if (tool === 'igym_register_serie' || tool === 'igym_list_workout' || tool === 'igym_start_workout' || tool === 'igym_create_workout_plan' || tool === 'igym_adjust_workout' || tool === 'igym_manage_plan' || tool === 'igym_create_cardio_session' || tool === 'igym_progress_action' || tool === 'igym_finish_workout' || tool === 'igym_register_swim' || tool === 'igym_list_swim' || tool === 'igym_register_distance' || tool === 'igym_list_challenges' || tool === 'igym_accept_challenge' || tool === 'igym_get_wearables' || tool === 'igym_register_metrics' || tool === 'igym_get_metrics') {
    return 'workout';
  }
  if (tool === 'igym_get_nutricion_hoy' || tool === 'igym_register_water' || tool === 'igym_register_consumo' || tool === 'igym_register_creatine' || tool === 'igym_nutrition_action') {
    return 'nutrition';
  }
  if (tool === 'quefalta_query_shopping_list' || tool === 'quefalta_add_to_list' || tool === 'quefalta_remove_from_list' || tool === 'quefalta_kitchen_action') return 'shopping';
  if (tool === 'quefalta_query_stock' || tool === 'quefalta_register_consumption' || tool === 'quefalta_add_to_pantry' || tool === 'quefalta_register_purchase' || tool === 'quefalta_query_menu' || tool === 'quefalta_query_price') return 'stock';
  if (tool === 'questly_list_pending_tasks' || tool === 'questly_complete_task' || tool === 'questly_list_history' || tool === 'questly_list_rewards' || tool === 'questly_redeem_reward' || tool === 'questly_create_task' || tool === 'questly_list_reviews' || tool === 'questly_review_item' || tool === 'questly_parent_plan') return 'tasks';
  if (tool === 'musametrica_list_recent_poems' || tool === 'musametrica_create_poem' || tool === 'musametrica_get_poem' || tool === 'musametrica_revise_poem') return 'poem';
  if (String(tool || '').startsWith('mediatools_')) return 'media';
  if (
    tool === 'carmen_torrent_status' ||
    tool === 'carmen_torrent_list' ||
    tool === 'carmen_torrent_detect' ||
    tool === 'carmen_torrent_add' ||
    tool === 'carmen_torrent_pause' ||
    tool === 'carmen_torrent_resume' ||
    tool === 'carmen_torrent_remove'
  ) {
    return 'torrent';
  }
  if (String(tool || '').startsWith('carmen_')) return 'generic';
  if (String(tool || '').startsWith('crowdsec_')) return 'generic';
  if (String(tool || '').startsWith('openai_')) return 'generic';
  if (tool === 'mindra_list_notes' || tool === 'mindra_create_note' || tool === 'mindra_thought_record' || tool === 'mindra_couple_task' || tool === 'mindra_couple_plan' || tool === 'mindra_intimacy') return 'emotion';
  return 'generic';
}

function formatTorrentBytes(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let x = v;
  while (x >= 1024 && i < units.length - 1) {
    x /= 1024;
    i += 1;
  }
  return `${x.toFixed(i ? 1 : 0)} ${units[i]}`;
}

function torrentStatusLabel(raw) {
  const s = String(raw || '').toLowerCase();
  if (s.includes('paus')) return 'Pausado';
  if (s.includes('error')) return 'Error';
  if (s.includes('cola')) return 'En cola';
  if (s.includes('comprob')) return 'Comprobando';
  if (s.includes('parado')) return 'Parado';
  if (s.includes('inici')) return 'Bajando';
  return raw ? String(raw) : '—';
}

function torrentsFrom(action) {
  const r = action.result || {};
  const list = Array.isArray(r.items) ? r.items : Array.isArray(r._gara?.torrents) ? r._gara.torrents : [];
  return list.slice(0, 12).map((t) => {
    const progress = Math.max(0, Math.min(100, Number(t.progress) || 0));
    const speed = Number(t.downSpeed) || 0;
    const statusRaw = String(t.status || '');
    const paused = /paus|parado/i.test(statusRaw);
    return {
      name: String(t.name || t.title || 'Sin nombre').slice(0, 120),
      hash: t.hash || null,
      progress,
      status: torrentStatusLabel(t.status),
      statusRaw,
      sizeLabel: formatTorrentBytes(t.size),
      speedLabel: progress < 100 && speed > 0 ? `${formatTorrentBytes(speed)}/s` : '',
      paused,
      active: progress < 100 && !paused && !/error/i.test(statusRaw),
    };
  });
}

function itemsFrom(action) {
  const tool = action.tool || action.toolName || '';
  if (String(tool).startsWith('carmen_torrent_')) return [];
  const r = action.result || {};
  if (Array.isArray(r.emotions) && r.emotions.length) {
    return r.emotions.map((e) => {
      const intensity = e.intensity != null ? ` · ${e.intensity}` : '';
      return `${e.emotion || e.emocion}${intensity}`;
    });
  }
  if (Array.isArray(r.tasks) && r.tasks.length) {
    return r.tasks.map((t) => t.title || t.name || `Tarea #${t.id ?? t.task_id ?? ''}`);
  }
  if (Array.isArray(r.poems) && r.poems.length) {
    return r.poems.map((p) => p.title || p.category || 'Poema');
  }
  const gara = r._gara || {};
  if (gara.ejercicio) {
    const kg = gara.peso_kg != null ? ` · ${gara.peso_kg} kg` : '';
    const reps = gara.repeticiones != null ? `${gara.repeticiones} reps` : '';
    return [`${gara.ejercicio}${reps ? `: ${reps}` : ''}${kg}`];
  }
  if (Array.isArray(gara.items) && gara.items.length) {
    return gara.items.map((i) => {
      if (i.gramos != null) return `${i.nombre || i.producto} (${i.gramos} g)`;
      if (i.producto) return `${i.producto}${i.cantidad ? ` ×${i.cantidad}` : ''}`;
      return i.nombre || String(i);
    });
  }
  if (Array.isArray(r.meals) && r.meals.length) {
    return r.meals.flatMap((meal) => {
      const label = meal.label || meal.tipo || 'Comida';
      const items = Array.isArray(meal.items) ? meal.items : [];
      if (!items.length) return [label];
      return items.map((i) => {
        const kcal = i.calorias != null ? ` · ${Math.round(Number(i.calorias))} kcal` : '';
        return `${label}: ${i.nombre || 'alimento'}${kcal}`;
      });
    });
  }
  if (Array.isArray(r.hits) && r.hits.length) {
    return r.hits.map((h) => h.name || h.path || String(h));
  }
  if (Array.isArray(r.items) && r.items.length) {
    return r.items.map((i) => i.producto || i.name || String(i));
  }
  return [];
}

export function buildCard(action) {
  const tool = action.tool || action.toolName || '';
  const app = toolApp(tool);
  const type = cardType(tool, action);
  const result = action.result || {};
  const title =
    type === 'confirm'
      ? `Confirmar en ${app}`
      : type === 'clarify'
        ? result.question || 'Necesito un detalle'
        : type === 'error'
          ? `No pude completar en ${app}`
          : type === 'open'
            ? `Abrir ${result.label || app}`
            : type === 'location'
              ? 'Ubicación'
              : type === 'torrent'
                ? tool === 'carmen_torrent_detect'
                  ? 'Cliente torrent'
                  : tool === 'carmen_torrent_list'
                    ? 'Cola torrent'
                    : 'Descargas'
                : humanToolLabel(tool);

  const torrents = type === 'torrent' ? torrentsFrom(action) : [];
  const rawBody =
    result.mensaje ||
    result.message ||
    result.question ||
    action.message ||
    action.error ||
    '';
  // En torrents el detalle va en filas; el body es solo el resumen (primera línea).
  const body =
    type === 'torrent'
      ? String(rawBody || '')
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('·'))[0] || ''
      : rawBody;

  const options = result.options || action.options || [];
  const fallbackApp = getAppCatalogEntry(toolAppKey(tool));
  const errorOptions =
    type === 'error' && !options.length
      ? action.code === 'APP_NOT_LINKED'
        ? ['Vincular']
        : ['Reintentar', fallbackApp ? `Abrir ${fallbackApp.label}` : null].filter(Boolean)
      : options;
  const gara = result._gara || {};
  const emotions = Array.isArray(result.emotions)
    ? result.emotions.slice(0, 8).map((e) => ({
        emotion: e.emotion || e.emocion || String(e),
        intensity: e.intensity ?? e.intensidad ?? null,
      }))
    : [];
  const shoppingChecks =
    type === 'torrent'
      ? []
      : (gara.items || result.items || [])
          .filter((i) => i && (i.producto || (i.name && !i.hash && i.progress == null)))
          .slice(0, 12)
          .map((i) => ({
            label: `${i.producto || i.name}${i.cantidad ? ` ×${i.cantidad}` : ''}`,
            producto: i.producto || i.name,
          }));
  const serie =
    gara.ejercicio
      ? {
          ejercicio: gara.ejercicio,
          repeticiones: gara.repeticiones,
          peso_kg: gara.peso_kg,
        }
      : null;
  const macros = result.macros || null;
  const visuals = visualsFromResult(result);
  const downloadUrl = result.downloadPath || null;
  const downloadName = result.filename || null;
  const downloadMime = result.mime || null;
  const expiresAt = result.expiresAt || null;
  const sourcePreviewUrl = result.sourcePreviewUrl || null;
  const sourceName = result.sourceName || null;
  const outputSize = result.size ?? result.outputSize ?? null;
  const sourceSize = result.sourceSize ?? null;
  const conversionFormat = result.format || null;
  const mediatoolsUrl = result.openUrl || result.mediatoolsUrl || null;
  const errorCode = result.code || null;
  const errorHint = result.hint || null;
  const torrentStats =
    type === 'torrent'
      ? {
          active: result.active ?? torrents.filter((t) => t.active).length,
          done: result.done ?? torrents.filter((t) => t.progress >= 100).length,
          total: result.count ?? torrents.length,
          client: result.client === 'bittorrent' ? 'BitTorrent' : result.client === 'utorrent' ? 'µTorrent' : '',
          ok: result.ok !== false,
        }
      : null;

  return {
    type,
    app,
    appKey: toolAppKey(tool),
    title,
    body: String(body || '').replace(/\*/g, '').trim(),
    items: itemsFrom(action),
    torrents,
    torrentStats,
    options: Array.isArray(errorOptions) ? errorOptions.slice(0, 12) : [],
    openUrl:
      result.type === 'open_app'
        ? result.url
        : type === 'error'
          ? fallbackApp?.defaultAppUrl || null
          : null,
    openLabel: result.label || fallbackApp?.label || null,
    emotions,
    checks: shoppingChecks,
    serie,
    macros,
    visuals,
    downloadUrl,
    downloadName,
    downloadMime,
    expiresAt,
    sourcePreviewUrl,
    sourceName,
    outputSize,
    sourceSize,
    conversionFormat,
    mediatoolsUrl,
    errorCode,
    errorHint: result.hint || null,
    askLocation: result.type === 'location_request',
  };
}

export function buildUndoHint(action) {
  const tool = action.tool || action.toolName;
  if (action.status !== 'executed' || !WRITE_TOOLS.has(tool)) return null;
  return {
    tool,
    app: toolApp(tool),
    label: `Deshacer en ${toolApp(tool)}`,
    result: compactResult(action.result),
    arguments: {
      ...(action.arguments && typeof action.arguments === 'object' ? action.arguments : {}),
      ...(action.result?._gara && typeof action.result._gara === 'object' ? action.result._gara : {}),
    },
  };
}

export function decorateAction(action) {
  if (!action || typeof action !== 'object') return action;
  return {
    ...action,
    card: buildCard(action),
    undo: buildUndoHint(action),
  };
}

export function enrichPending(pending) {
  if (!pending?.toolName) return pending;
  return {
    ...pending,
    label: humanToolLabel(pending.toolName),
    app: toolApp(pending.toolName),
  };
}

export function emitReplyChunks(reply, onEvent) {
  if (!onEvent || reply == null) return;
  const parts = String(reply).split(/(\s+)/);
  for (const part of parts) {
    if (part) onEvent({ type: 'token', delta: part });
  }
}
