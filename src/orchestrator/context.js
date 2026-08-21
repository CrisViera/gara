/**
 * Ventanas de historial y resumen ligero del hilo (sin segunda llamada cara).
 */

export function sliceHistory(messages = [], limit = 24) {
  const list = Array.isArray(messages) ? messages : [];
  if (list.length <= limit) return list;
  return list.slice(-limit);
}

/** Recorta por número de mensajes; prioriza turnos recientes user/assistant. */
export function sliceForSynth(messages = [], limit = 14) {
  return sliceHistory(
    (messages || []).filter((m) => m && (m.role === 'user' || m.role === 'assistant' || m.role === 'gara')),
    limit,
  ).map((m) => ({
    role: m.role === 'gara' ? 'assistant' : m.role,
    content: String(m.content || m.text || '').slice(0, 1200),
  }));
}

export function inferThreadTopic(actions = [], userText = '') {
  const tool = actions.find((a) => a.tool || a.toolName)?.tool
    || actions.find((a) => a.tool || a.toolName)?.toolName
    || '';
  if (String(tool).startsWith('igym_')) {
    if (/nutricion|consumo|agua|creatine|comida/i.test(tool) || /comid|macro|kcal|desayun|cen/i.test(userText)) {
      return 'nutrición';
    }
    if (/serie|workout|entren|swim|distance|cardio/i.test(tool) || /entren|serie|press|gym/i.test(userText)) {
      return 'entrenamiento';
    }
    return 'iGym';
  }
  if (String(tool).startsWith('quefalta_') || /lista|despensa|falta|compr/i.test(userText)) return 'compra/despensa';
  if (String(tool).startsWith('mindra_') || /emocion|triste|ansios/i.test(userText)) return 'emociones';
  if (String(tool).startsWith('questly_') || /tarea|questly/i.test(userText)) return 'tareas';
  if (String(tool).startsWith('musametrica_') || /poema/i.test(userText)) return 'poemas';
  return '';
}

/**
 * Resumen heurístico de 1 párrafo a partir del historial reciente.
 */
export function buildThreadSummary(history = [], { topic = '', maxChars = 320 } = {}) {
  const recent = sliceForSynth(history, 8);
  if (!recent.length && !topic) return '';
  const bits = [];
  if (topic) bits.push(`Tema reciente: ${topic}.`);
  for (const m of recent.slice(-4)) {
    const who = m.role === 'user' ? 'Usuario' : 'Gara';
    const text = String(m.content || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90);
    if (text) bits.push(`${who}: ${text}`);
  }
  return bits.join(' ').slice(0, maxChars);
}

export function verifiedBlocksFromActions(actions = []) {
  const blocks = [];
  for (const a of actions || []) {
    if (a.status !== 'executed' && a.status !== 'needs_context') continue;
    const msg = a.result?.mensaje || a.result?.message;
    if (msg && String(msg).trim()) {
      blocks.push(String(msg).replace(/\*/g, '').replace(/`/g, '').trim());
    }
  }
  return blocks;
}
