import { frequencyDigestMessage } from '../present/format.js';

function unwrapList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.data)) return payload.data.data;
  return [];
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function periodRange(period) {
  const today = startOfDay(new Date());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (period === 'yesterday') {
    const start = new Date(today);
    start.setDate(start.getDate() - 1);
    return { start, end: today, label: 'ayer' };
  }
  if (period === 'week') {
    const start = new Date(today);
    const day = start.getDay();
    start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
    return { start, end: tomorrow, label: 'esta semana' };
  }
  if (period === 'all') {
    return { start: new Date(0), end: tomorrow, label: 'todo el historial' };
  }
  return { start: today, end: tomorrow, label: 'hoy' };
}

function formatWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Emociones del periodo con id (para borrar o listar).
 * @param {unknown} payload
 * @param {'today'|'yesterday'|'week'|'all'} period
 */
export function emotionsForPeriod(payload, period = 'today') {
  const { start, end, label } = periodRange(period);
  const list = unwrapList(payload)
    .map((e) => ({
      id: e.id ?? e.uuid ?? null,
      emotion: e.emotion || e.emocion || e.name,
      intensity: e.intensity ?? e.intensidad,
      createdAt: e.created_at || e.createdAt,
      notes: e.notes || null,
      trigger: e.trigger || null,
    }))
    .filter((e) => {
      if (!e.emotion || !e.createdAt) return false;
      const d = new Date(e.createdAt);
      return !Number.isNaN(d.getTime()) && d >= start && d < end;
    })
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  return { list, label, start, end };
}

/**
 * Pregunta por emociones ya registradas (no las está declarando ahora).
 * @param {string} text
 * @returns {{ period: 'today' | 'yesterday' | 'week' } | null}
 */
export function inferMindraConsult(text) {
  const t = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\b(abre|abrir|abreme)\b/.test(t) && /mindra|emocion/.test(t)) return null;
  if (/\b(elimin|borra|limpia|quita)\w*/.test(t)) return null;

  const consult =
    /como me (he )?sent/.test(t) ||
    /como (estuve|estaba|me senti)/.test(t) ||
    /que emociones/.test(t) ||
    /emociones (de |que tuve )?hoy/.test(t) ||
    /resumen emocional/.test(t) ||
    /informe (semanal|emocional)/.test(t) ||
    /como me siento/.test(t);

  if (!consult) return null;

  const period = /semana|semanal|ultimos dias|estos dias/.test(t)
    ? 'week'
    : /ayer/.test(t)
      ? 'yesterday'
      : 'today';
  return { period };
}

/**
 * «elimina las emociones de hoy», «borra todo lo de hoy» (Mindra).
 * @returns {{ period: 'today'|'yesterday'|'week'|'all' } | null}
 */
export function inferMindraDeleteEmotions(text) {
  const t = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (!/\b(elimin|borra|limpia|quita)\w*/.test(t)) return null;

  const emotionNames = [
    ['tristeza', /tristeza|triste\b/],
    ['ansiedad', /ansiedad|ansios|ansia\b/],
    ['alegría', /alegria|alegre|contento/],
    ['enfado', /enfado|enojad|enfad/],
    ['estrés', /estres/],
    ['calma', /calma|tranquilo/],
    ['alivio', /alivio|aliviad/],
    ['preocupación', /preocupad|preocupacion/],
    ['miedo', /miedo|asustad/],
    ['frustración', /frustrad|frustracion/],
    ['motivación', /motivad|motivacion/],
    ['ilusión', /ilusionad|ilusion/],
  ];
  let emotion = null;
  for (const [name, re] of emotionNames) {
    if (re.test(t)) {
      emotion = name;
      break;
    }
  }

  const emotionCue =
    Boolean(emotion) ||
    /emocion|mindra|como me (he )?sent/.test(t) ||
    /todo lo de (hoy|ayer)|todas? (las )?(de )?(hoy|ayer)|historial (emocional|de emociones)/.test(t);
  if (!emotionCue) return null;

  if (/plan(es)? de pareja|intimidad|nota(s)?\b|diario de pareja/.test(t) && !/emocion/.test(t) && !emotion) {
    return null;
  }

  const period = /tod(o|as?) (el )?historial|todas las emociones|borra(r)? todas\b/.test(t)
    ? 'all'
    : /semana|semanal|ultimos dias/.test(t)
      ? 'week'
      : /ayer/.test(t)
        ? 'yesterday'
        : 'today';
  return emotion ? { period, emotion } : { period };
}

export function summarizeMindraEmotions(payload, period = 'today') {
  const { list, label } = emotionsForPeriod(payload, period);

  const entries = list.map((e) => ({
    label: e.emotion,
    weight: e.intensity,
    when: formatWhen(e.createdAt),
  }));

  return {
    emotions: list,
    period,
    mensaje: frequencyDigestMessage(entries, {
      periodLabel: label,
      app: 'Mindra',
      maxTops: 4,
      maxRecent: 3,
      detailMax: 4,
    }),
  };
}
