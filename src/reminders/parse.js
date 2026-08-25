import { foldText } from '../intent/phrases.js';

function stripCue(t) {
  return t
    .replace(
      /^(oye |gara )?(recuerdame que |recuerdame |avisame que |avisame |notificame que |notificame |ponme un aviso (de |para )?|pon un aviso (de |para )?)/,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function parseClock(t) {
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

export function parseReminder(text) {
  const t = foldText(text);
  if (
    /^(que )?(recordatorios|avisos)( tengo| hay)?$/.test(t) ||
    /\b(que|mis|muestra(me)?|lista( de)?) (recordatorios|avisos)\b/.test(t) ||
    /recordatorios tengo|avisos tengo/.test(t)
  ) {
    return { list: true };
  }

  const cancel = t.match(/cancela(?:r)? (?:el |la |los |las )?(?:recordatorio|aviso|recordatorios|avisos)(?: de| del| de la)?\s*(.*)$/);
  if (cancel) {
    return { cancel: (cancel[1] || '').trim() || 'aviso' };
  }

  if (!/(recuerdame|avisame|notificame|pon(me)? un aviso)\b/.test(t)) return null;

  const rest = stripCue(t);
  if (!rest) return null;

  const inMin = rest.match(/en (\d+)\s*min/);
  if (inMin) {
    const n = Math.min(24 * 60, Math.max(1, Number(inMin[1])));
    const label = rest.replace(/en \d+\s*minutos?/, '').trim() || 'aviso';
    return { text: label, in_minutes: n, once: true };
  }

  const inHours = rest.match(/en (\d+)\s*h/);
  if (inHours) {
    const n = Math.min(48, Math.max(1, Number(inHours[1])));
    const label = rest.replace(/en \d+\s*horas?/, '').trim() || 'aviso';
    return { text: label, in_minutes: n * 60, once: true };
  }

  const clock = parseClock(rest);
  const label = rest
    .replace(/\ba las? \d{1,2}(?::\d{2})?(?:\s*(am|pm|de la (manana|tarde|noche)))?/, '')
    .replace(/\bcada dia\b|\btodos los dias\b|\ndiario\b/, '')
    .trim() || 'aviso';

  if (clock) {
    const once = /manana|esta noche|hoy/.test(rest) && !/cada dia|todos los dias|diario/.test(rest);
    return { text: label, hour: clock.hour, minute: clock.minute, once };
  }

  return { text: label || rest, in_minutes: 60, once: true };
}

export function inferReminderIntent(text) {
  const parsed = parseReminder(text);
  if (!parsed) return null;
  if (parsed.list) return { tool: 'gara_list_reminders', args: {} };
  if (parsed.cancel) return { tool: 'gara_cancel_reminder', args: { query: parsed.cancel } };
  const args = { text: parsed.text, once: Boolean(parsed.once) };
  if (parsed.in_minutes) args.in_minutes = parsed.in_minutes;
  if (parsed.hour != null) {
    args.hour = parsed.hour;
    args.minute = parsed.minute || 0;
  }
  return { tool: 'gara_set_reminder', args };
}
