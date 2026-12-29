import { foldText } from '../intent/phrases.js';
import { parseReminder } from '../reminders/parse.js';

export function mentionsPhoneDevice(text) {
  const t = foldText(text);
  if (!t) return false;
  if (/\bgara bridge\b/.test(t) || /\batajo gara\b/.test(t)) return true;
  if (/\ben (mi |el )?(iphone|movil|telefono)\b/.test(t)) return true;
  if (/\b(iphone|movil|telefono)\b/.test(t) && /\b(recordatorio|alarma|aviso|temporizador|timer|calendario|bateria|notificacion)\b/.test(t)) {
    return true;
  }
  if (/\b(recordatorio|alarma|aviso|temporizador) del (iphone|movil|telefono)\b/.test(t)) return true;
  if (/\balarma del (telefono|iphone|movil)\b/.test(t)) return true;
  return false;
}

function parseClockLoose(t) {
  const m = t.match(/\ba las? (\d{1,2})(?::(\d{2}))?(?:\s*(am|pm|de la (manana|tarde|noche)))?/);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  const suffix = m[3] || '';
  if (/pm|tarde|noche/.test(suffix) && hour < 12) hour += 12;
  if (/am|manana/.test(suffix) && hour === 12) hour = 0;
  if (hour > 23) return null;
  return { hour, minute };
}

function stripPhoneCue(t) {
  return t
    .replace(/\b(en (mi |el )?(iphone|movil|telefono)|del (iphone|movil|telefono)|gara bridge|atajo gara)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function reminderTitleFrom(text) {
  const t = stripPhoneCue(foldText(text));
  const parsed = parseReminder(text);
  if (parsed?.text && !parsed.list && !parsed.cancel) {
    return stripPhoneCue(foldText(parsed.text)) || parsed.text;
  }
  const m =
    t.match(/(?:recordatorio|aviso)(?: para| de)?\s+(.+)$/) ||
    t.match(/(?:crea(?:r)?|pon(?:me)?|anade|añade)\s+(?:un |el )?(?:recordatorio|aviso)\s+(?:para |de )?(.+)$/) ||
    t.match(/(?:recuerdame|avisame)\s+(.+)$/);
  let title = (m?.[1] || t)
    .replace(/\bmanana\b/g, ' ')
    .replace(/\ba las? \d{1,2}(?::\d{2})?(?:\s*(?:am|pm|de la (?:manana|tarde|noche)))?/g, ' ')
    .replace(/\ben \d+\s*(?:minutos?|horas?)\b/g, ' ')
    .replace(/^(para|de|que)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return title || 'aviso';
}

export function inferDeviceIntent(text) {
  if (!mentionsPhoneDevice(text)) return null;
  const t = foldText(text);

  if (
    /\b(esta vinculado|iphone vinculado|estado del (iphone|movil|telefono)|bridge)\b/.test(t) ||
    /^(mi )?(iphone|movil|telefono)( vinculado)?$/.test(t)
  ) {
    return { tool: 'device_status', args: {} };
  }

  if (/\b(pendiente|ordenes|comandos|ya (esta|se creo)|se creo)\b/.test(t) && /\b(iphone|movil|telefono|bridge)\b/.test(t)) {
    return { tool: 'device_list_commands', args: {} };
  }

  if (/\bbateria\b/.test(t)) {
    return { tool: 'device_get_battery', args: {} };
  }

  if (/\b(temporizador|timer|cuenta atras)\b/.test(t)) {
    const mins = t.match(/(\d+)\s*min/);
    const secs = t.match(/(\d+)\s*s(egundos?)?\b/);
    return {
      tool: 'device_start_timer',
      args: {
        minutes: mins ? Number(mins[1]) : secs ? null : 5,
        seconds: secs ? Number(secs[1]) : null,
        label: 'Temporizador de Gara',
      },
    };
  }

  if (/\balarma\b/.test(t)) {
    const clock = parseClockLoose(t);
    return {
      tool: 'device_create_alarm',
      args: {
        hour: clock?.hour ?? null,
        minute: clock?.minute ?? 0,
        label: reminderTitleFrom(text).replace(/^alarma\s*/, '') || 'Alarma de Gara',
      },
    };
  }

  if (/\b(calendario|evento|cita)\b/.test(t) && /\b(crea|pon|anade|agenda)\b/.test(t)) {
    const clock = parseClockLoose(t);
    return {
      tool: 'device_create_calendar_event',
      args: {
        title: reminderTitleFrom(text),
        hour: clock?.hour ?? null,
        minute: clock?.minute ?? 0,
      },
    };
  }

  if (/\bnotificacion\b/.test(t)) {
    return {
      tool: 'device_show_notification',
      args: { title: reminderTitleFrom(text), body: reminderTitleFrom(text) },
    };
  }

  if (/\b(recordatorio|recuerdame|avisame|aviso)\b/.test(t) || /\bcrea(?:r)?\b/.test(t)) {
    const parsed = parseReminder(text);
    const clock = parsed?.hour != null ? { hour: parsed.hour, minute: parsed.minute || 0 } : parseClockLoose(t);
    const args = { text: reminderTitleFrom(text) };
    if (parsed?.in_minutes) args.in_minutes = parsed.in_minutes;
    if (clock) {
      args.hour = clock.hour;
      args.minute = clock.minute || 0;
    }
    if (/\bmanana\b/.test(t) && clock) {
      const when = new Date();
      when.setDate(when.getDate() + 1);
      when.setHours(clock.hour, clock.minute || 0, 0, 0);
      args.due_at = when.toISOString();
    }
    return { tool: 'device_create_reminder', args };
  }

  return { tool: 'device_status', args: {} };
}
