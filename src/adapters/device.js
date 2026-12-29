import { getIdentity } from '../identity/context.js';
import {
  cancelCommand,
  enqueueCommand,
  listUserCommands,
} from '../device/commandStore.js';
import { listActiveDevices, pickActiveDevice } from '../device/deviceStore.js';
import { resolveDueAt, sanitizePayload } from '../device/devicePolicy.js';

function userId() {
  return getIdentity()?.user?.id || null;
}

function formatWhen(payload) {
  if (payload?.dueAt) {
    const d = new Date(payload.dueAt);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
    }
  }
  if (payload?.hour != null) {
    const hh = String(payload.hour).padStart(2, '0');
    const mm = String(payload.minute || 0).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  if (payload?.inMinutes) return `en ${payload.inMinutes} min`;
  return '';
}

function missingDevice() {
  return {
    needs_context: true,
    reason: 'device_not_linked',
    question:
      'Aún no hay un iPhone vinculado. En Cuenta, genera un código de Gara Bridge, pégalo en el atajo del iPhone y vuelve a pedírmelo.',
    options: ['Abrir cuenta', 'Ahora no'],
  };
}

function queuedMessage(device, actionLabel, extra = '') {
  const when = extra ? ` ${extra}` : '';
  return `He dejado pendiente en ${device.name} ${actionLabel}${when}. Ejecuta el atajo Gara Bridge en el iPhone. Todavía no está hecho en el teléfono: te confirmo cuando el atajo devuelva el resultado.`;
}

function enqueueForUser(action, payload, toolName) {
  const uid = userId();
  if (!uid) {
    return { mensaje: 'Inicia sesión para usar el iPhone.' };
  }
  const devices = listActiveDevices(uid);
  if (!devices.length) return missingDevice();
  const device = pickActiveDevice(uid);
  try {
    const clean = sanitizePayload(action, payload);
    if (clean.hour != null || clean.inMinutes || clean.dueAt || clean.startAt) {
      const due = resolveDueAt(clean);
      if (due && action === 'create_reminder') clean.dueAt = due;
      if (due && action === 'create_calendar_event') clean.startAt = due;
    }
    const command = enqueueCommand({
      userId: uid,
      deviceId: device.id,
      action,
      payload: clean,
      toolName,
    });
    return { device, command, payload: clean };
  } catch (err) {
    if (err.code === 'DEVICE_PAYLOAD_INVALID') {
      return {
        needs_context: true,
        reason: 'device_payload',
        question: err.message,
        options: ['Ahora no'],
      };
    }
    throw err;
  }
}

function statusLabel(cmd) {
  if (cmd.status === 'pending') return 'pendiente de que abras el atajo';
  if (cmd.status === 'claimed') return 'el atajo la ha recogido, falta el resultado';
  if (cmd.status === 'completed') return 'hecha en el iPhone';
  if (cmd.status === 'failed') return 'falló en el iPhone';
  if (cmd.status === 'expired') return 'caducó sin ejecutarse';
  if (cmd.status === 'cancelled') return 'cancelada';
  return cmd.status;
}

export async function deviceStatus() {
  const uid = userId();
  const devices = listActiveDevices(uid);
  if (!devices.length) {
    return {
      type: 'device',
      mensaje:
        'No hay ningún iPhone vinculado. En Cuenta puedes generar un código para el atajo Gara Bridge.',
      devices: [],
    };
  }
  const lines = devices.map((d) => {
    const seen = d.lastSeenAt
      ? `visto ${new Date(d.lastSeenAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}`
      : 'aún no ha hablado con Gara';
    return `${d.name}: ${seen}`;
  });
  return {
    type: 'device',
    devices,
    mensaje:
      devices.length === 1
        ? `Tu iPhone vinculado es ${devices[0].name} (${lines[0].split(': ')[1]}).`
        : `Tienes estos iPhone vinculados:\n${lines.map((l) => `· ${l}`).join('\n')}`,
  };
}

export async function deviceListCommands() {
  const uid = userId();
  const list = listUserCommands(uid, { limit: 8 });
  if (!list.length) {
    return { type: 'device', mensaje: 'No hay órdenes recientes para el iPhone.', commands: [] };
  }
  const lines = list.map((c) => {
    const title = c.payload?.title || c.payload?.label || c.action;
    return `${title}: ${statusLabel(c)}`;
  });
  return {
    type: 'device',
    commands: list,
    mensaje: `Órdenes del iPhone:\n${lines.map((l) => `· ${l}`).join('\n')}`,
  };
}

export async function deviceCreateReminder(args = {}) {
  const queued = enqueueForUser(
    'create_reminder',
    {
      title: args.text || args.title,
      notes: args.notes,
      hour: args.hour,
      minute: args.minute,
      in_minutes: args.in_minutes,
      due_at: args.due_at,
      list_name: args.list_name,
    },
    'device_create_reminder',
  );
  if (queued.needs_context || queued.mensaje) return queued;
  const when = formatWhen(queued.payload);
  return {
    type: 'device_command',
    pending_device: true,
    command: queued.command,
    mensaje: queuedMessage(queued.device, `el recordatorio «${queued.payload.title}»`, when ? `para ${when}` : ''),
    _gara: { id: queued.command.id, action: 'create_reminder', deviceId: queued.device.id },
  };
}

export async function deviceCreateAlarm(args = {}) {
  const queued = enqueueForUser(
    'create_alarm',
    { hour: args.hour, minute: args.minute, label: args.label || args.text },
    'device_create_alarm',
  );
  if (queued.needs_context || queued.mensaje) return queued;
  const when = formatWhen(queued.payload);
  return {
    type: 'device_command',
    pending_device: true,
    command: queued.command,
    mensaje: queuedMessage(queued.device, `la alarma «${queued.payload.label}»`, when ? `a las ${when}` : ''),
    _gara: { id: queued.command.id, action: 'create_alarm', deviceId: queued.device.id },
  };
}

export async function deviceStartTimer(args = {}) {
  const queued = enqueueForUser(
    'start_timer',
    { minutes: args.minutes, seconds: args.seconds, in_minutes: args.in_minutes, label: args.label },
    'device_start_timer',
  );
  if (queued.needs_context || queued.mensaje) return queued;
  return {
    type: 'device_command',
    pending_device: true,
    command: queued.command,
    mensaje: queuedMessage(queued.device, `el temporizador de ${queued.payload.minutes} min`),
    _gara: { id: queued.command.id, action: 'start_timer', deviceId: queued.device.id },
  };
}

export async function deviceCreateCalendarEvent(args = {}) {
  const queued = enqueueForUser(
    'create_calendar_event',
    {
      title: args.title || args.text,
      notes: args.notes,
      hour: args.hour,
      minute: args.minute,
      start_at: args.start_at || args.due_at,
      duration_minutes: args.duration_minutes,
    },
    'device_create_calendar_event',
  );
  if (queued.needs_context || queued.mensaje) return queued;
  const when = formatWhen(queued.payload);
  return {
    type: 'device_command',
    pending_device: true,
    command: queued.command,
    mensaje: queuedMessage(queued.device, `el evento «${queued.payload.title}»`, when ? `para ${when}` : ''),
    _gara: { id: queued.command.id, action: 'create_calendar_event', deviceId: queued.device.id },
  };
}

export async function deviceShowNotification(args = {}) {
  const queued = enqueueForUser(
    'show_notification',
    { title: args.title || args.text, body: args.body },
    'device_show_notification',
  );
  if (queued.needs_context || queued.mensaje) return queued;
  return {
    type: 'device_command',
    pending_device: true,
    command: queued.command,
    mensaje: queuedMessage(queued.device, `la notificación «${queued.payload.title}»`),
    _gara: { id: queued.command.id, action: 'show_notification', deviceId: queued.device.id },
  };
}

export async function deviceGetBattery() {
  const queued = enqueueForUser('get_battery', {}, 'device_get_battery');
  if (queued.needs_context || queued.mensaje) return queued;
  return {
    type: 'device_command',
    pending_device: true,
    command: queued.command,
    mensaje: queuedMessage(queued.device, 'la consulta de batería'),
    _gara: { id: queued.command.id, action: 'get_battery', deviceId: queued.device.id },
  };
}

export function undoDeviceCommand(commandId) {
  const uid = userId();
  const cmd = cancelCommand(uid, commandId);
  if (!cmd) return { undone: false, mensaje: 'No encontré esa orden del iPhone.' };
  if (cmd.status === 'cancelled') {
    return { undone: true, mensaje: 'He cancelado la orden pendiente del iPhone. El teléfono no la ejecutará.' };
  }
  if (cmd.status === 'completed') {
    return {
      undone: false,
      localOnly: true,
      mensaje: 'Esa orden ya se ejecutó en el iPhone. Gara no puede deshacerla desde aquí.',
    };
  }
  return { undone: false, mensaje: `Esa orden ya está ${statusLabel(cmd)}.` };
}
