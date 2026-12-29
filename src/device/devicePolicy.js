/**
 * Allowlist del iPhone Bridge.
 * Solo estas acciones pueden viajar al Atajo. Nada de shell, scripts ni control libre.
 */

export const DEVICE_PLATFORM = 'ios';

export const DEVICE_ACTIONS = {
  ping: {
    tool: 'device_status',
    effect: false,
    confirm: false,
    capability: 'ping',
  },
  create_reminder: {
    tool: 'device_create_reminder',
    effect: true,
    confirm: true,
    capability: 'reminders',
  },
  create_alarm: {
    tool: 'device_create_alarm',
    effect: true,
    confirm: true,
    capability: 'alarms',
  },
  start_timer: {
    tool: 'device_start_timer',
    effect: true,
    confirm: true,
    capability: 'timers',
  },
  create_calendar_event: {
    tool: 'device_create_calendar_event',
    effect: true,
    confirm: true,
    capability: 'calendar',
  },
  show_notification: {
    tool: 'device_show_notification',
    effect: true,
    confirm: true,
    capability: 'notifications',
  },
  get_battery: {
    tool: 'device_get_battery',
    effect: false,
    confirm: false,
    capability: 'battery',
  },
};

export const DEFAULT_CAPABILITIES = [
  'ping',
  'reminders',
  'alarms',
  'timers',
  'calendar',
  'notifications',
  'battery',
];

export const FORBIDDEN_ACTION_HINTS = [
  'shell',
  'script',
  'ssh',
  'exec',
  'eval',
  'tap',
  'click',
  'swipe',
  'open_app',
  'run_shortcut_named',
];

function clip(value, max) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function intIn(value, min, max, fallback = null) {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function isoOrNull(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function actionDef(action) {
  return DEVICE_ACTIONS[String(action || '')] || null;
}

export function isAllowedAction(action) {
  return Boolean(actionDef(action));
}

export function toolForAction(action) {
  return actionDef(action)?.tool || null;
}

export function actionRequiresConfirm(action) {
  return Boolean(actionDef(action)?.confirm);
}

export function sanitizeCapabilities(list) {
  const allowed = new Set(DEFAULT_CAPABILITIES);
  const src = Array.isArray(list) && list.length ? list : DEFAULT_CAPABILITIES;
  return [...new Set(src.map((c) => String(c || '').trim()).filter((c) => allowed.has(c)))];
}

export function deviceHasCapability(device, action) {
  const def = actionDef(action);
  if (!def) return false;
  const caps = sanitizeCapabilities(device?.capabilities);
  return caps.includes(def.capability);
}

/**
 * Normaliza y recorta el payload. Rechaza acciones fuera de allowlist
 * y cualquier intento de colar control arbitrario.
 */
export function sanitizePayload(action, raw = {}) {
  const def = actionDef(action);
  if (!def) {
    const err = new Error('Esa acción no está permitida en el iPhone.');
    err.code = 'DEVICE_ACTION_DENIED';
    err.status = 400;
    throw err;
  }

  const hint = String(raw?.action || raw?.command || raw?.script || '').toLowerCase();
  if (FORBIDDEN_ACTION_HINTS.some((h) => hint.includes(h))) {
    const err = new Error('Esa acción no está permitida en el iPhone.');
    err.code = 'DEVICE_ACTION_DENIED';
    err.status = 400;
    throw err;
  }

  if (action === 'ping') {
    return { note: clip(raw.note, 80) || null };
  }

  if (action === 'create_reminder') {
    const title = clip(raw.title || raw.text, 160);
    if (!title) {
      const err = new Error('Dime qué quieres recordar en el iPhone.');
      err.code = 'DEVICE_PAYLOAD_INVALID';
      err.status = 400;
      throw err;
    }
    return {
      title,
      notes: clip(raw.notes, 400) || null,
      dueAt: isoOrNull(raw.dueAt || raw.due_at),
      hour: intIn(raw.hour, 0, 23),
      minute: intIn(raw.minute, 0, 59, raw.hour != null ? 0 : null),
      inMinutes: intIn(raw.inMinutes ?? raw.in_minutes, 1, 24 * 60),
      listName: clip(raw.listName || raw.list_name, 60) || null,
    };
  }

  if (action === 'create_alarm') {
    const hour = intIn(raw.hour, 0, 23);
    if (hour == null) {
      const err = new Error('Dime a qué hora quieres la alarma del iPhone.');
      err.code = 'DEVICE_PAYLOAD_INVALID';
      err.status = 400;
      throw err;
    }
    return {
      hour,
      minute: intIn(raw.minute, 0, 59, 0),
      label: clip(raw.label || raw.title || raw.text, 80) || 'Alarma de Gara',
    };
  }

  if (action === 'start_timer') {
    const minutes = intIn(raw.minutes ?? raw.in_minutes, 1, 180);
    const seconds = intIn(raw.seconds, 1, 180 * 60);
    if (minutes == null && seconds == null) {
      const err = new Error('Dime cuántos minutos dura el temporizador.');
      err.code = 'DEVICE_PAYLOAD_INVALID';
      err.status = 400;
      throw err;
    }
    return {
      minutes: minutes ?? Math.max(1, Math.round((seconds || 60) / 60)),
      seconds: seconds ?? (minutes || 1) * 60,
      label: clip(raw.label || raw.title, 80) || 'Temporizador de Gara',
    };
  }

  if (action === 'create_calendar_event') {
    const title = clip(raw.title || raw.text, 160);
    if (!title) {
      const err = new Error('Dime el título del evento en el calendario del iPhone.');
      err.code = 'DEVICE_PAYLOAD_INVALID';
      err.status = 400;
      throw err;
    }
    return {
      title,
      notes: clip(raw.notes, 400) || null,
      startAt: isoOrNull(raw.startAt || raw.start_at || raw.dueAt),
      hour: intIn(raw.hour, 0, 23),
      minute: intIn(raw.minute, 0, 59, raw.hour != null ? 0 : null),
      durationMinutes: intIn(raw.durationMinutes ?? raw.duration_minutes, 5, 24 * 60, 60),
    };
  }

  if (action === 'show_notification') {
    const title = clip(raw.title || raw.text, 80);
    if (!title) {
      const err = new Error('Dime el texto de la notificación del iPhone.');
      err.code = 'DEVICE_PAYLOAD_INVALID';
      err.status = 400;
      throw err;
    }
    return {
      title,
      body: clip(raw.body || raw.notes, 240) || title,
    };
  }

  if (action === 'get_battery') {
    return {};
  }

  const err = new Error('Esa acción no está permitida en el iPhone.');
  err.code = 'DEVICE_ACTION_DENIED';
  err.status = 400;
  throw err;
}

export function resolveDueAt(payload, now = Date.now()) {
  if (payload?.dueAt) return payload.dueAt;
  if (payload?.startAt) return payload.startAt;
  if (Number(payload?.inMinutes) > 0) {
    return new Date(now + Number(payload.inMinutes) * 60 * 1000).toISOString();
  }
  if (payload?.hour != null) {
    const when = new Date(now);
    when.setSeconds(0, 0);
    when.setHours(Number(payload.hour), Number(payload.minute) || 0, 0, 0);
    if (when.getTime() <= now) when.setDate(when.getDate() + 1);
    return when.toISOString();
  }
  return null;
}
