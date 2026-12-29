import { config } from '../config.js';
import { getIdentity } from '../identity/context.js';
import { trackToolResult } from '../analytics/track.js';
import { assertAppConfigured, getAppAuthHeaders } from '../auth/index.js';
import { resolveLaunch } from '../identity/launch.js';
import { circuitStatus, circuitRecordFailure, circuitRecordSuccess } from '../reliability/circuitBreaker.js';
import { isAppEnabled } from '../reliability/util.js';
import { afterToolFailure, afterToolSuccess, guardBeforeTool } from '../reliability/guard.js';
import { noteWrite } from '../reliability/anomaly.js';
import { WRITE_TOOLS } from '../present/labels.js';
import { toGramos, resolveAlimentoAndRegister } from './igymConsumo.js';
import { maybeQuefaltaBatchConfirm } from './quefaltaBatch.js';
import { findActiveEntrenamiento, resolveSerieAndRegister } from './igymSerie.js';
import { createWorkoutPlan } from './igymRoutine.js';
import { resolveTasksAndComplete, unwrapTasks, pickBestTask } from './questlyTasks.js';
import {
  resolveRewardRedeem,
  summarizeHistory,
  summarizeRewards,
} from './questlyRewards.js';
import {
  loadPoems,
  resolvePoem,
  summarizePoems,
  createAndFillPoem,
} from './musametricaPoems.js';
import {
  createParentTask,
  listQuestlyPending,
  listQuestlyReviews,
  resolveQuestlyReview,
} from './questlyParent.js';
import {
  inferDistanceSport,
  registerDistance,
  registerSwim,
  summarizeChallenges,
  summarizeMetrics,
  summarizeSwim,
  summarizeWearables,
} from './igymCardio.js';
import { generateCreativeText } from '../orchestrator/llm.js';
import { summarizeMindraEmotions, emotionsForPeriod } from './mindraEmotions.js';
import { summarizeNutricion, summarizeWorkouts, todayStamp } from './igymSummaries.js';
import { compactListMessage, orderedConfirm } from '../present/format.js';
import {
  addReminder,
  cancelReminder,
  formatReminder,
  listReminders,
} from '../reminders/store.js';
import {
  igymAdjustWorkout,
  igymManagePlan,
  igymCreateCardioSession,
  igymNutritionAction,
  igymProgressAction,
  quefaltaKitchenAction,
  mindraThoughtRecord,
  mindraCoupleTask,
  mindraCouplePlan,
  mindraIntimacy,
  questlyParentPlan,
  musametricaRevisePoem,
  garaPrepareDay,
  garaSetHabit,
} from './backlog.js';
import {
  convertYoutubeAudio,
  fetchMediaHealth,
  runMediaConversion,
} from './mediatools.js';
import {
  fckListSubjects,
  fckCreateSubject,
  fckUploadDocument,
  fckGenerateExam,
  fckFromFailures,
  fckListExams,
  fckGetExam,
  fckSubmitExam,
  fckLastResult,
} from './fckStudy.js';
import {
  easyoutGetAvailable,
  easyoutAddExpense,
  easyoutAddIncome,
} from './easyout.js';
import {
  carmenPcStatus,
  carmenListFolders,
  carmenSearch,
  carmenOpenFile,
  carmenTorrentDetect,
  carmenTorrentStatus,
  carmenTorrentList,
  carmenTorrentAdd,
  carmenTorrentPause,
  carmenTorrentResume,
  carmenTorrentRemove,
} from './carmen.js';
import {
  garaHouseHealth,
  garaListPending,
  garaRetryPending,
  garaCancelPending,
  garaReliabilityStatus,
} from './reliability.js';
import {
  crowdsecStatus,
  crowdsecSearchIp,
  crowdsecRemoveBan,
  crowdsecAddBan,
} from './crowdsec.js';
import { openaiCostsStatus } from './openaiCosts.js';
import {
  deviceCreateAlarm,
  deviceCreateCalendarEvent,
  deviceCreateReminder,
  deviceGetBattery,
  deviceListCommands,
  deviceShowNotification,
  deviceStartTimer,
  deviceStatus,
} from './device.js';
import { getTurnContext } from '../orchestrator/turnContext.js';
import { parseConversionIntent } from '../intent/mediaConvert.js';
import {
  checkEmotionDraft,
  checkNoteDraft,
  withOptionalInvite,
} from './mindraForms.js';

export async function apiFetch(appKey, path, { method = 'GET', body, requireToken = true, retries = 3 } = {}) {
  assertAppConfigured(appKey, { requireToken });

  if (!isAppEnabled(appKey)) {
    const err = new Error(`${appKey} está desactivada (GARA_DISABLED_APPS).`);
    err.code = 'APP_DISABLED';
    throw err;
  }

  const circ = circuitStatus(appKey);
  if (!circ.allowed) {
    const err = new Error(circ.mensaje || `${appKey} en pausa por fallos recientes.`);
    err.code = 'CIRCUIT_OPEN';
    err.status = 503;
    throw err;
  }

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

  let lastErr = null;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const data = await apiFetchOnce(appKey, path, { method, body, app });
      circuitRecordSuccess(appKey);
      return data;
    } catch (err) {
      lastErr = err;
      const status = Number(err?.status);
      const retryable =
        status === 502 || status === 503 || status === 504 || status === 429 || err?.code === 'APP_UNREACHABLE';
      if (retryable && attempt >= retries) circuitRecordFailure(appKey);
      if (!retryable || attempt >= retries) throw err;
      const jitter = Math.floor(Math.random() * 120);
      await new Promise((r) => setTimeout(r, 250 * attempt + jitter));
    }
  }
  throw lastErr;
}

async function apiFetchOnce(appKey, path, { method = 'GET', body, app: appIn }) {
  const app = appIn || config.apps[appKey];
  const headers = getAppAuthHeaders(appKey);
  const timeoutMs = Number(process.env.GARA_APP_FETCH_TIMEOUT_MS || 12000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${app.baseUrl.replace(/\/$/, '')}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const wrapped = new Error(
      err?.name === 'AbortError'
        ? `${appKey} tardó demasiado.`
        : `No pude contactar con ${appKey} en ${app.baseUrl}. Si Gara corre en Docker, usa la URL pública (p. ej. https://igym.cristianvieracruz.es/api), no localhost.`,
    );
    wrapped.status = 502;
    wrapped.code = 'APP_UNREACHABLE';
    wrapped.cause = err;
    throw wrapped;
  }
  clearTimeout(timer);

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      const userId = getIdentity()?.user?.id;
      if (userId) {
        try {
          const { tryRefreshAppLink } = await import('../identity/refresh.js');
          const refreshed = await tryRefreshAppLink(appKey, { userId });
          if (refreshed.ok) {
            return await apiFetchOnce(appKey, path, { method, body, app });
          }
          const { markLinkStale } = await import('../identity/store.js');
          markLinkStale(userId, appKey, remote || 'Sesión de la app caducada');
        } catch {
          // ignore refresh errors
        }
      }
    }
    throw remoteAppError(appKey, method, path, res.status, data);
  }

  return data;
}

export function remoteAppError(appKey, method, path, status, data = {}) {
  const code = typeof data?.code === 'string' ? data.code : '';
  const producto = data?.producto ? String(data.producto) : '';
  const remote = String(data?.error || data?.mensaje || data?.message || '').trim();
  let message = remote;

  if (code === 'PRODUCTO_NO_RECONOCIDO') {
    message = producto
      ? `No reconozco «${producto}» en QueFalta. Prueba el nombre del ticket o ábrelo y créalo ahí.`
      : 'No reconozco ese producto en QueFalta. Prueba el nombre del ticket o ábrelo y créalo ahí.';
  } else if (code === 'PRODUCTO_AMBIGUO') {
    message = producto
      ? `Hay varias coincidencias de «${producto}» en QueFalta.`
      : 'Hay varias coincidencias en QueFalta.';
  } else if (status === 401) {
    message = remote || 'La sesión de esa app caducó. Vuelve a vincularla en Cuenta.';
  } else if (!message || /\b(GET|POST|PUT|PATCH|DELETE) \//.test(message) || /→\s*\d{3}$/.test(message)) {
    message =
      status === 404
        ? 'QueFalta no encontró eso. Prueba otro nombre o ábrelo y créalo ahí.'
        : `${appKey} ${method} ${path} → ${status}`;
  }

  const err = new Error(message);
  err.status = status;
  err.code = code || `HTTP_${status}`;
  err.data = data;
  return err;
}

async function quefaltaProxy(orden) {
  try {
    return await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: orden,
    });
  } catch (err) {
    if (err?.data?.code === 'PRODUCTO_AMBIGUO') {
      const cands = Array.isArray(err.data.candidatos) ? err.data.candidatos : [];
      const options = cands
        .map((c) => c?.nombre_normalizado || c?.nombre)
        .filter(Boolean)
        .slice(0, 5);
      const producto = err.data.producto ? String(err.data.producto) : '';
      return {
        needs_context: true,
        reason: 'ambiguous_product',
        question: producto
          ? `¿Cuál ${producto}? Hay varias en QueFalta.`
          : 'Hay varias coincidencias en QueFalta. ¿Cuál quieres?',
        options,
        draft: orden,
      };
    }
    throw err;
  }
}

function quefaltaItems(args) {
  const rows = [
    ...(Array.isArray(args?.items) ? args.items : []),
    args?.producto ? { producto: args.producto, cantidad: args.cantidad } : null,
  ]
    .map((item) => ({
      producto: String(item?.producto || '').trim(),
      cantidad: Number(item?.cantidad) > 0 ? Number(item.cantidad) : 1,
    }))
    .filter((item) => item.producto);
  const seen = new Set();
  return rows.filter((item) => {
    const key = item.producto.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function quefaltaProxyItems(intencion, args, extra = {}) {
  const items = quefaltaItems(args);
  if (items.length > 1) {
    return quefaltaProxy({ intencion, items, ...extra });
  }
  return quefaltaProxy({
    intencion,
    producto: items[0]?.producto ?? args.producto ?? null,
    cantidad: items[0]?.cantidad ?? args.cantidad ?? 1,
    ...extra,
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
    return resolveLaunch(args.app, args.screen, args);
  },

  async request_location() {
    const loc = getIdentity()?.location;
    if (loc?.summary || loc?.label) {
      return {
        type: 'location',
        mensaje: `Ya te ubico cerca de ${loc.label || loc.summary}.`,
        label: loc.label || loc.summary,
      };
    }
    return {
      type: 'location_request',
      mensaje: 'Para eso necesito tu ubicación. Pulsa Permitir cuando te lo pida el teléfono.',
    };
  },

  async gara_set_reminder(args) {
    const userId = getIdentity()?.user?.id;
    const text = String(args?.text || '').trim();
    if (!text) return { mensaje: 'Dime qué quieres que te recuerde.' };
    const patch = { text, once: Boolean(args?.once) };
    if (Number(args?.in_minutes) > 0) {
      patch.at = Date.now() + Number(args.in_minutes) * 60 * 1000;
      patch.once = true;
    }
    if (args?.hour != null && args.hour !== '') {
      patch.hour = Number(args.hour);
      patch.minute = Number(args.minute) || 0;
    }
    const item = addReminder(userId, patch);
    return {
      type: 'reminder',
      mensaje: item ? `Te recuerdo: ${formatReminder(item)}.` : 'No pude guardar el aviso.',
      reminder: item,
      _gara: item ? { id: item.id, text: item.text } : {},
    };
  },

  async gara_list_reminders() {
    const list = listReminders(getIdentity()?.user?.id);
    if (!list.length) return { type: 'reminder', mensaje: 'No tienes avisos pendientes.' };
    return {
      type: 'reminder',
      mensaje: orderedBlock(
        list.length === 1 ? 'Tienes este aviso:' : 'Tienes estos avisos:',
        list.map(formatReminder),
      ),
      reminders: list,
    };
  },

  async gara_cancel_reminder(args) {
    const hit = cancelReminder(getIdentity()?.user?.id, args?.query);
    return {
      type: 'reminder',
      mensaje: hit ? `He quitado el aviso de ${hit.text}.` : 'No encontré ese aviso.',
    };
  },

  async device_create_reminder(args) {
    return deviceCreateReminder(args);
  },
  async device_create_alarm(args) {
    return deviceCreateAlarm(args);
  },
  async device_start_timer(args) {
    return deviceStartTimer(args);
  },
  async device_create_calendar_event(args) {
    return deviceCreateCalendarEvent(args);
  },
  async device_show_notification(args) {
    return deviceShowNotification(args);
  },
  async device_get_battery() {
    return deviceGetBattery();
  },
  async device_status() {
    return deviceStatus();
  },
  async device_list_commands() {
    return deviceListCommands();
  },

  async mindra_create_emotion(args) {
    const check = checkEmotionDraft(args);
    if (!check.ok) {
      return {
        needs_context: true,
        reason: check.reason,
        question: check.question,
        options: check.options,
        draft: check.draft,
        await: check.await,
      };
    }
    const normalized = check.draft.emotions;

    const created = [];
    for (const entry of normalized) {
      const row = await apiFetch('mindra', '/emotions', {
        method: 'POST',
        body: {
          emotion: entry.emotion,
          intensity: entry.intensity,
          trigger: entry.trigger ?? null,
          notes: entry.notes ?? null,
        },
      });
      const emotion = entry.emotion || row?.emotion || row?.data?.emotion;
      const id = row?.id || row?.data?.id || row?.uuid;
      created.push({ ...row, emotion, intensity: entry.intensity, id });
    }
    const names = created.map((c) => c.emotion).filter(Boolean);
    const ids = created.map((c) => c.id).filter(Boolean);
    const detail = created
      .map((c) => (c.intensity != null ? `${c.emotion} (${c.intensity}/10)` : c.emotion))
      .filter(Boolean);
    const base = detail.length
      ? orderedConfirm('He apuntado en Mindra', detail)
      : 'He apuntado cómo te sientes en Mindra.';
    return {
      ...created[0],
      id: ids[0] || null,
      mensaje: withOptionalInvite(base, check),
      _gara: { id: ids[0] || null, ids, emotion: names[0], emotions: names },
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

  async mindra_delete_emotions(args) {
    const period = args?.period || 'today';
    if (period === 'all' && !args?.confirmed) {
      return {
        needs_confirmation: true,
        mensaje:
          '¿Seguro que quieres borrar TODAS las emociones de Mindra (no solo las de hoy)? Di «sí» para confirmar.',
      };
    }
    const data = await apiFetch('mindra', '/emotions');
    if (data?.dry_run) {
      return {
        ...data,
        mensaje: `Eliminaría en Mindra las emociones de ${period === 'all' ? 'todo el historial' : period}.`,
      };
    }
    const { list, label } = emotionsForPeriod(data, period);
    const want = args?.emotion ? String(args.emotion).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') : null;
    const scoped = want
      ? list.filter((e) =>
          String(e.emotion || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .includes(want.replace(/ia$/, '')),
        )
      : list;
    const withId = scoped.filter((e) => e.id != null);
    if (!withId.length) {
      return {
        deleted: 0,
        mensaje: want
          ? `En Mindra no hay «${args.emotion}» de ${label} para borrar.`
          : `En Mindra no hay emociones de ${label} para borrar.`,
      };
    }
    const ids = [];
    const failures = [];
    for (const row of withId) {
      try {
        await apiFetch('mindra', `/emotions/${row.id}`, { method: 'DELETE' });
        ids.push(row.id);
      } catch (err) {
        failures.push({ id: row.id, error: err?.message || 'error' });
      }
    }
    if (!ids.length) {
      throw new Error(failures[0]?.error || 'No pude borrar las emociones en Mindra.');
    }
    const failNote =
      failures.length > 0 ? ` (${failures.length} no se pudieron borrar)` : '';
    return {
      deleted: ids.length,
      mensaje: `He eliminado ${ids.length} emoción${ids.length === 1 ? '' : 'es'} de ${label} en Mindra.${failNote}`,
      _gara: { ids, period, label },
    };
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

  async mindra_list_notes() {
    const data = await apiFetch('mindra', '/notes');
    if (data?.dry_run) {
      return { ...data, mensaje: 'Consultaría tus notas en Mindra.' };
    }
    const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
    const lines = list.map((n) => n.title || n.titulo || 'Nota');
    return {
      notes: list,
      mensaje: compactListMessage('Notas en Mindra', lines, {
        max: 5,
        empty: 'No hay notas en Mindra.',
      }),
    };
  },

  async mindra_create_note(args) {
    const check = checkNoteDraft(args);
    if (!check.ok) {
      return {
        needs_context: true,
        reason: check.reason,
        question: check.question,
        options: check.options,
        draft: check.draft,
        await: check.await,
      };
    }
    const { title, content, tag } = check.draft;
    const created = await apiFetch('mindra', '/notes', {
      method: 'POST',
      body: { title, content, tag: tag ?? null },
    });
    return {
      ...created,
      mensaje: created?.mensaje || `He creado la nota «${title}» en Mindra.`,
      _gara: { id: created?.id || created?.data?.id || null, title },
    };
  },

  async mindra_create_crisis_event() {
    throw new Error('Tool bloqueada por política (never)');
  },

  async igym_get_nutricion_hoy(args = {}) {
    const fecha = todayStamp();
    const data = await apiFetch('igym', '/nutricion/resumen-hoy');
    if (data?.dry_run) {
      return { ...data, mensaje: 'Consultaría tu nutrición de hoy en iGym.' };
    }
    let consumos = null;
    try {
      consumos = await apiFetch('igym', `/alimentos/consumos?fecha=${fecha}&per_page=50`);
    } catch {
      consumos = null;
    }
    const focusTipo = args?.tipo_comida || null;
    return summarizeNutricion(data, consumos, { focusTipo });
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

  async igym_register_creatine(args) {
    const gramos = Number(args.gramos) > 0 ? Number(args.gramos) : 5;
    const data = await apiFetch('igym', '/nutricion/creatina', {
      method: 'POST',
      body: { gramos },
    });
    return {
      ...data,
      mensaje: data?.mensaje || `He apuntado ${gramos} g de creatina en iGym.`,
      _gara: { gramos, id: data?.id || data?.data?.id || null },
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

  async igym_create_workout_plan(args) {
    return createWorkoutPlan(args, { apiFetch, dryRun: config.dryRun });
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

  async igym_finish_workout() {
    const data = await apiFetch('igym', `/entrenamientos?fecha=${todayStamp()}`);
    if (data?.dry_run) {
      return { ...data, mensaje: 'Cerraría el entrenamiento en curso en iGym.' };
    }
    const activo = findActiveEntrenamiento(data);
    if (!activo?.id) {
      return { mensaje: 'No hay un entrenamiento en curso en iGym.' };
    }
    const closed = await apiFetch('igym', `/entrenamientos/${activo.id}/finalizar`, {
      method: 'PUT',
    });
    return {
      ...closed,
      mensaje: closed?.mensaje || closed?.message || 'He cerrado el entrenamiento en iGym.',
      _gara: { entrenamiento_id: activo.id },
    };
  },

  async igym_register_swim(args) {
    return registerSwim(args, { apiFetch, dryRun: config.dryRun });
  },

  async igym_list_swim() {
    const data = await apiFetch('igym', '/natacion/sesiones');
    if (data?.dry_run) return { ...data, mensaje: 'Consultaría tus sesiones de natación en iGym.' };
    return summarizeSwim(data);
  },

  async igym_register_distance(args) {
    return registerDistance(
      { ...args, deporte: args.deporte || inferDistanceSport(args.nombre) || 'running' },
      { apiFetch, dryRun: config.dryRun },
    );
  },

  async igym_register_metrics(args) {
    const body = {};
    for (const key of ['peso', 'altura', 'grasa_corporal', 'musculo', 'cintura_cm']) {
      if (args[key] != null) body[key] = args[key];
    }
    if (!Object.keys(body).length) {
      return { mensaje: 'Dime al menos el peso u otra medida.' };
    }
    const data = await apiFetch('igym', '/metricas', { method: 'POST', body });
    return {
      ...data,
      mensaje: data?.mensaje || `He apuntado tu métrica en iGym${body.peso != null ? ` (${body.peso} kg)` : ''}.`,
      _gara: { id: data?.id || data?.data?.id || null, ...body },
    };
  },

  async igym_get_metrics() {
    const data = await apiFetch('igym', '/metricas/ultima');
    if (data?.dry_run) return { ...data, mensaje: 'Consultaría tu última métrica en iGym.' };
    return summarizeMetrics(data);
  },

  async igym_list_challenges() {
    const data = await apiFetch('igym', '/retos');
    if (data?.dry_run) return { ...data, mensaje: 'Consultaría tus retos en iGym.' };
    return summarizeChallenges(data);
  },

  async igym_accept_challenge(args) {
    const data = await apiFetch('igym', '/retos');
    if (data?.dry_run) return { ...data, mensaje: `Aceptaría el reto «${args.query}» en iGym.` };
    const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
    const mapped = list.map((r) => ({ ...r, title: r.titulo || r.title }));
    const picked = pickBestTask(mapped, args.query);
    if (picked.ambiguous && picked.close.length >= 2) {
      return {
        needs_context: true,
        reason: 'ambiguous_challenge',
        question: `Hay varios retos parecidos a «${args.query}» en iGym. ¿Cuál es?`,
        options: picked.close.map((r) => r.title || r.titulo).filter(Boolean).slice(0, 5),
      };
    }
    if (!picked.best) {
      return { mensaje: `No encontré un reto parecido a «${args.query}» en iGym.` };
    }
    const accepted = await apiFetch('igym', `/retos/${picked.best.id}/aceptar`, { method: 'POST' });
    return {
      ...accepted,
      mensaje: `He aceptado «${picked.best.title}» en iGym.`,
      _gara: { id: picked.best.id },
    };
  },

  async igym_get_wearables() {
    const data = await apiFetch('igym', '/wearables/resumen');
    if (data?.dry_run) return { ...data, mensaje: 'Consultaría tus wearables en iGym.' };
    return summarizeWearables(data);
  },

  async quefalta_add_to_list(args) {
    const batch = maybeQuefaltaBatchConfirm('quefalta_add_to_list', args);
    if (batch) return batch;
    const items = quefaltaItems(args);
    const data = await quefaltaProxyItems('DESEO_COMPRA', args);
    const names = items.map((i) => (i.cantidad > 1 ? `${i.producto} ×${i.cantidad}` : i.producto));
    return {
      ...data,
      mensaje:
        data?.mensaje ||
        data?.message ||
        orderedConfirm('He añadido a la lista de QueFalta', names),
      _gara: { items },
    };
  },

  async quefalta_add_to_pantry(args) {
    const batch = maybeQuefaltaBatchConfirm('quefalta_add_to_pantry', args);
    if (batch) return batch;
    const items = quefaltaItems(args);
    const data = await quefaltaProxyItems('ENTRADA_DESPENSA', args, { modoEntrada: 'sumar' });
    const names = items.map((i) => (i.cantidad > 1 ? `${i.producto} ×${i.cantidad}` : i.producto));
    return {
      ...data,
      mensaje:
        data?.mensaje ||
        data?.message ||
        (items.length
          ? orderedConfirm('He metido en la despensa de QueFalta', names)
          : 'He actualizado la despensa de QueFalta.'),
      _gara: { items },
    };
  },

  async quefalta_register_purchase(args) {
    const batch = maybeQuefaltaBatchConfirm('quefalta_register_purchase', args);
    if (batch) return batch;
    const items = quefaltaItems(args);
    if (!items.length) {
      return { mensaje: 'No me has dicho qué has comprado.' };
    }
    const entrada = await quefaltaProxyItems('ENTRADA_DESPENSA', args, { modoEntrada: 'sumar' });
    let lista;
    try {
      lista = await quefaltaProxyItems('QUITAR_DE_LISTA', args);
    } catch {
      lista = null;
    }
    const names = items.map((i) => (i.cantidad > 1 ? `${i.producto} ×${i.cantidad}` : i.producto));
    const fromApi = [entrada?.mensaje || entrada?.message, lista?.mensaje || lista?.message]
      .filter(Boolean)
      .join('\n');
    return {
      ...entrada,
      mensaje:
        fromApi ||
        orderedConfirm('He metido en la despensa y quitado de la lista en QueFalta', names),
      _gara: { items },
    };
  },

  async quefalta_query_stock(args) {
    const map = {
      total: 'CONSULTA_STOCK_TOTAL',
      bajo: 'CONSULTA_STOCK_BAJO',
      especifico: 'CONSULTA_STOCK_ESPECIFICO',
    };
    const products = quefaltaItems(args);
    if (args.mode === 'especifico' && products.length > 1) {
      const parts = [];
      for (const item of products) {
        const data = await quefaltaProxy({
          intencion: 'CONSULTA_STOCK_ESPECIFICO',
          producto: item.producto,
        });
        parts.push(data?.mensaje || data?.message || item.producto);
      }
      return {
        mensaje: parts.join('\n'),
        _gara: { items: products },
      };
    }
    const data = await quefaltaProxy({
      intencion: map[args.mode],
      producto: products[0]?.producto ?? args.producto ?? null,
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
      mensaje: items.length
        ? orderedBlock(
            'Lista en QueFalta:',
            items.map((i) => (Number(i.cantidad) > 1 ? `${i.producto} ×${i.cantidad}` : i.producto)),
          )
        : data?.mensaje || data?.message || 'La lista de QueFalta está vacía.',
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
    return {
      ...last,
      mensaje:
        last?.mensaje ||
        last?.message ||
        orderedConfirm('He quitado de la lista de QueFalta', unique),
      _gara: { items: unique.map((producto) => ({ producto })) },
    };
  },

  async quefalta_register_consumption(args) {
    const products = [
      ...(Array.isArray(args.items) ? args.items.map((i) => i?.producto) : []),
      args.producto,
    ]
      .map((p) => String(p || '').trim())
      .filter(Boolean);
    const unique = [...new Set(products)];
    if (!unique.length) {
      return { mensaje: 'No me has dicho qué se ha gastado de la despensa.' };
    }
    const results = [];
    for (const producto of unique) {
      results.push(
        await quefaltaProxy({
          intencion: 'GASTO_DIRECTO',
          producto,
          cantidad: args.cantidad ?? 1,
          motivo: args.motivo ?? 'consumido',
        }),
      );
    }
    const last = results[results.length - 1] || {};
    return {
      ...last,
      mensaje:
        last?.mensaje ||
        last?.message ||
        orderedConfirm('He anotado el gasto en QueFalta', unique),
      _gara: { items: unique.map((producto) => ({ producto })) },
    };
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

  async quefalta_query_menu() {
    const data = await quefaltaProxy({ intencion: 'CONSULTA_MENU' });
    return {
      ...data,
      mensaje: data?.mensaje || data?.message || 'He mirado ideas de menú en QueFalta.',
    };
  },

  async quefalta_query_price(args) {
    const data = await quefaltaProxy({
      intencion: 'CONSULTA_PRECIO',
      producto: args.producto,
    });
    return {
      ...data,
      mensaje: data?.mensaje || data?.message || `He consultado el precio de ${args.producto} en QueFalta.`,
    };
  },

  async musametrica_list_recent_poems(args) {
    const limit = Math.min(Math.max(Number(args.limit) || 5, 1), 10);
    if (config.dryRun) {
      return { dry_run: true, mensaje: 'Consultaría tus poemas en MusaMetrica.' };
    }
    const list = (await loadPoems(apiFetch, { category: args.category, limit })).slice(0, limit);
    return {
      poems: list,
      mensaje: summarizePoems(list, args.category),
    };
  },

  async musametrica_get_poem(args) {
    return resolvePoem(args, { apiFetch, dryRun: config.dryRun });
  },

  async musametrica_create_poem(args) {
    return createAndFillPoem(args, {
      apiFetch,
      dryRun: config.dryRun,
      generateText: generateCreativeText,
    });
  },

  async questly_list_pending_tasks() {
    return listQuestlyPending(apiFetch, { dryRun: config.dryRun });
  },

  async questly_complete_task(args) {
    return resolveTasksAndComplete(args, { apiFetch, dryRun: config.dryRun });
  },

  async questly_list_rewards() {
    const data = await apiFetch('questly', '/child/rewards');
    if (data?.dry_run) {
      return { ...data, mensaje: 'Consultaría tus recompensas en Questly.' };
    }
    return {
      ...data,
      rewards: data?.rewards || data?.data?.rewards || [],
      mensaje: summarizeRewards(data),
    };
  },

  async questly_redeem_reward(args) {
    return resolveRewardRedeem(args, { apiFetch, dryRun: config.dryRun });
  },

  async questly_list_history() {
    const data = await apiFetch('questly', '/child/tasks/history');
    if (data?.dry_run) {
      return { ...data, mensaje: 'Consultaría tu historial de Questly.' };
    }
    const list = unwrapTasks(data);
    return {
      tasks: list,
      mensaje: summarizeHistory(data),
    };
  },

  async questly_create_task(args) {
    return createParentTask(args, { apiFetch, dryRun: config.dryRun });
  },

  async questly_list_reviews() {
    return listQuestlyReviews(apiFetch, { dryRun: config.dryRun });
  },

  async questly_review_item(args) {
    return resolveQuestlyReview(args, { apiFetch, dryRun: config.dryRun });
  },

  async igym_adjust_workout(args) {
    return igymAdjustWorkout(args, { apiFetch, dryRun: config.dryRun });
  },
  async igym_manage_plan(args) {
    return igymManagePlan(args, { apiFetch, dryRun: config.dryRun });
  },
  async igym_create_cardio_session(args) {
    return igymCreateCardioSession(args, { apiFetch, dryRun: config.dryRun });
  },
  async igym_nutrition_action(args) {
    return igymNutritionAction(args, { apiFetch, dryRun: config.dryRun });
  },
  async igym_progress_action(args) {
    return igymProgressAction(args, { apiFetch, dryRun: config.dryRun });
  },
  async quefalta_kitchen_action(args) {
    return quefaltaKitchenAction(args, { apiFetch, dryRun: config.dryRun });
  },
  async mindra_thought_record(args) {
    return mindraThoughtRecord(args, { apiFetch, dryRun: config.dryRun });
  },
  async mindra_couple_task(args) {
    return mindraCoupleTask(args, { apiFetch, dryRun: config.dryRun });
  },
  async mindra_couple_plan(args) {
    return mindraCouplePlan(args, { apiFetch, dryRun: config.dryRun });
  },
  async mindra_intimacy(args) {
    return mindraIntimacy(args, { apiFetch, dryRun: config.dryRun });
  },
  async questly_parent_plan(args) {
    return questlyParentPlan(args, { apiFetch, dryRun: config.dryRun });
  },
  async musametrica_revise_poem(args) {
    return musametricaRevisePoem(args, { apiFetch, dryRun: config.dryRun });
  },
  async gara_prepare_day() {
    return garaPrepareDay({ apiFetch, dryRun: config.dryRun });
  },
  async gara_set_habit(args) {
    return garaSetHabit(args, { apiFetch, dryRun: config.dryRun });
  },

  async mediatools_get_capabilities() {
    const data = await fetchMediaHealth();
    const formats = [
      ...(data.formats || []),
      ...(data.imageFormats || []),
      ...(data.documentOperations || []),
    ].filter(Boolean);
    return {
      type: 'media_capabilities',
      mensaje: data.mensaje || 'Media Tools disponible.',
      formats: [...new Set(formats)],
      libreOffice: data.libreOffice,
      sharp: data.sharp,
      dry_run: data.dry_run,
    };
  },

  async mediatools_convert_youtube(args) {
    const userId = getIdentity()?.user?.id;
    return convertYoutubeAudio(String(args.url || '').trim(), args.format || 'mp3', userId);
  },

  async mediatools_convert_file(args) {
    const userId = getIdentity()?.user?.id;
    const file = getTurnContext().attachment;
    if (!file) {
      return {
        type: 'media_conversion',
        needs_context: true,
        question: 'Adjunta el archivo en el chat y dime a qué formato lo quieres.',
        options: ['Abrir Media Tools', 'MP3', 'PDF', 'WebP'],
      };
    }
    const intent =
      parseConversionIntent('', file) ||
      (args.operation
        ? { type: 'document', operation: args.operation }
        : args.kind === 'image'
          ? { type: 'image', format: args.format || 'webp' }
          : args.kind === 'document'
            ? { type: 'document', operation: args.operation || 'docx-to-pdf' }
            : { type: 'file', format: args.format || 'mp3', kind: args.kind || 'video' });
    if (args.format && intent.type === 'file') intent.format = args.format;
    if (args.format && intent.type === 'image') intent.format = args.format;
    return runMediaConversion(file, intent, userId);
  },

  async fck_list_subjects() {
    return fckListSubjects();
  },
  async fck_create_subject(args) {
    return fckCreateSubject(args);
  },
  async fck_upload_document(args) {
    return fckUploadDocument(args);
  },
  async fck_generate_exam(args) {
    return fckGenerateExam(args);
  },
  async fck_from_failures(args) {
    return fckFromFailures(args);
  },
  async fck_list_exams(args) {
    return fckListExams(args);
  },
  async fck_get_exam(args) {
    return fckGetExam(args);
  },
  async fck_submit_exam(args) {
    return fckSubmitExam(args);
  },
  async fck_last_result(args) {
    return fckLastResult(args);
  },

  async easyout_get_available() {
    return easyoutGetAvailable({ apiFetch, dryRun: config.dryRun });
  },
  async easyout_add_expense(args) {
    return easyoutAddExpense(args, { apiFetch, dryRun: config.dryRun });
  },
  async easyout_add_income(args) {
    return easyoutAddIncome(args, { apiFetch, dryRun: config.dryRun });
  },
  async carmen_pc_status() {
    return carmenPcStatus({ apiFetch, dryRun: config.dryRun });
  },
  async carmen_list_folders() {
    return carmenListFolders({ apiFetch, dryRun: config.dryRun });
  },
  async carmen_search(args) {
    return carmenSearch(args, { apiFetch, dryRun: config.dryRun });
  },
  async carmen_open_file(args) {
    return carmenOpenFile(args, { apiFetch, dryRun: config.dryRun });
  },
  async carmen_torrent_detect() {
    return carmenTorrentDetect({ apiFetch, dryRun: config.dryRun });
  },
  async carmen_torrent_status() {
    return carmenTorrentStatus({ apiFetch, dryRun: config.dryRun });
  },
  async carmen_torrent_list(args) {
    return carmenTorrentList(args, { apiFetch, dryRun: config.dryRun });
  },
  async carmen_torrent_add(args) {
    return carmenTorrentAdd(args, { apiFetch, dryRun: config.dryRun });
  },
  async carmen_torrent_pause(args) {
    return carmenTorrentPause(args, { apiFetch, dryRun: config.dryRun });
  },
  async carmen_torrent_resume(args) {
    return carmenTorrentResume(args, { apiFetch, dryRun: config.dryRun });
  },
  async carmen_torrent_remove(args) {
    return carmenTorrentRemove(args, { apiFetch, dryRun: config.dryRun });
  },
  async crowdsec_status() {
    return crowdsecStatus();
  },
  async crowdsec_lookup(args) {
    return crowdsecSearchIp(args);
  },
  async crowdsec_unban(args) {
    return crowdsecRemoveBan(args);
  },
  async crowdsec_ban(args) {
    return crowdsecAddBan(args);
  },
  async openai_costs(args) {
    return openaiCostsStatus(args);
  },
  async gara_house_health() {
    return garaHouseHealth();
  },
  async gara_list_pending() {
    return garaListPending();
  },
  async gara_retry_pending(args) {
    return garaRetryPending(args);
  },
  async gara_cancel_pending(args) {
    return garaCancelPending(args);
  },
  async gara_reliability_status() {
    return garaReliabilityStatus();
  },
};

export async function executeTool(name, args) {
  const fn = adapters[name];
  if (!fn) {
    throw new Error(`Sin adaptador para ${name}`);
  }
  const started = Date.now();
  const userId = getIdentity()?.user?.id || null;
  const safeArgs = args || {};
  try {
    const gate = guardBeforeTool(name, safeArgs);
    if (gate?.blocked) {
      return { app: 'gara', blocked: true, mensaje: gate.mensaje };
    }
    if (gate?.needs_confirmation) {
      return {
        needs_confirmation: true,
        mensaje: gate.mensaje,
        anomaly: gate.anomaly,
        ...gate,
      };
    }
    if (gate?.cached) {
      trackToolResult({ name, userId, durationMs: Date.now() - started, ok: true });
      return gate.result;
    }

    const result = await fn(safeArgs);
    afterToolSuccess(name, safeArgs, result);
    if (WRITE_TOOLS.has(name) && result && !result.needs_confirmation && !result.needs_context && !result.dry_run) {
      noteWrite(userId, name);
    }
    trackToolResult({
      name,
      userId,
      durationMs: Date.now() - started,
      ok: true,
    });
    return result;
  } catch (err) {
    afterToolFailure(name, safeArgs, err);
    trackToolResult({
      name,
      userId,
      durationMs: Date.now() - started,
      ok: false,
      error: err.message,
      code: err.code,
    });
    throw err;
  }
}

export { toGramos };
