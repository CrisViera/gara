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

function periodRange(period) {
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
  return { start: today, end: tomorrow, label: 'hoy' };
}

function formatWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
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

export function summarizeMindraEmotions(payload, period = 'today') {
  const { start, end, label } = periodRange(period);
  const list = unwrapList(payload)
    .map((e) => ({
      emotion: e.emotion || e.emocion || e.name,
      intensity: e.intensity ?? e.intensidad,
      createdAt: e.created_at || e.createdAt,
    }))
    .filter((e) => {
      if (!e.emotion || !e.createdAt) return false;
      const d = new Date(e.createdAt);
      return !Number.isNaN(d.getTime()) && d >= start && d < end;
    })
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  if (!list.length) {
    return {
      emotions: [],
      period,
      mensaje: `En Mindra no tienes emociones apuntadas de ${label}.`,
    };
  }

  const lines = list.map((e) => {
    const hour = formatWhen(e.createdAt);
    const intensity =
      e.intensity != null && e.intensity !== '' ? ` (intensidad ${e.intensity})` : '';
    return hour ? `${e.emotion}${intensity} a las ${hour}` : `${e.emotion}${intensity}`;
  });

  return {
    emotions: list,
    period,
    mensaje:
      list.length === 1
        ? `En Mindra, ${label} registraste ${lines[0]}.`
        : `En Mindra, ${label} registraste: ${lines.join('; ')}.`,
  };
}
