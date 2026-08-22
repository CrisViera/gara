/**
 * Ventanas de historial, retrieval y bloques verificados.
 */

export function estimateTokens(text) {
  const s = String(text || '');
  // Aprox. español/inglés: ~3.5 chars/token
  return Math.max(1, Math.ceil(s.length / 3.5));
}

export function sliceHistory(messages = [], limit = 24) {
  const list = Array.isArray(messages) ? messages : [];
  if (list.length <= limit) return list;
  return list.slice(-limit);
}

/** Recorta por presupuesto de tokens (recientes primero). */
export function sliceByTokens(messages = [], maxTokens = 6000) {
  const list = Array.isArray(messages) ? messages : [];
  if (!list.length) return [];
  const out = [];
  let used = 0;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const m = list[i];
    const content = String(m?.content || m?.text || '');
    const cost = estimateTokens(content) + 4;
    if (used + cost > maxTokens && out.length) break;
    out.push(m);
    used += cost;
  }
  return out.reverse();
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

function fold(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function tokenize(text) {
  return fold(text)
    .split(/[^a-z0-9áéíóúñü]+/i)
    .filter((w) => w.length >= 3);
}

/**
 * Recupera turnos viejos relevantes al mensaje actual (además de la ventana reciente).
 */
export function retrieveRelevantTurns(history = [], query = '', { maxTurns = 4, excludeRecent = 8 } = {}) {
  const list = Array.isArray(history) ? history : [];
  if (list.length <= excludeRecent) return [];
  const older = list.slice(0, Math.max(0, list.length - excludeRecent));
  const qTokens = new Set(tokenize(query));
  if (!qTokens.size) return [];

  const scored = older
    .map((m, idx) => {
      const content = String(m.content || m.text || '');
      const tokens = tokenize(content);
      let score = 0;
      for (const t of tokens) {
        if (qTokens.has(t)) score += 1;
      }
      return { m, idx, score };
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score || b.idx - a.idx)
    .slice(0, maxTurns);

  return scored
    .sort((a, b) => a.idx - b.idx)
    .map(({ m }) => ({
      role: m.role === 'gara' ? 'assistant' : m.role === 'user' ? 'user' : m.role,
      content: String(m.content || m.text || '').slice(0, 500),
    }));
}

/** Historial para plan/synth: recientes por tokens + retrieval. */
export function buildModelHistory(history = [], query = '', { maxTokens = 6000, synthLimit = 14 } = {}) {
  const recent = sliceByTokens(sliceForSynth(history, 40), maxTokens);
  const retrieved = retrieveRelevantTurns(history, query, {
    maxTurns: 4,
    excludeRecent: Math.min(synthLimit, recent.length),
  });
  if (!retrieved.length) return recent.slice(-synthLimit);

  const seen = new Set(recent.map((m) => `${m.role}:${m.content.slice(0, 80)}`));
  const extra = [];
  for (const m of retrieved) {
    const key = `${m.role}:${m.content.slice(0, 80)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    extra.push(m);
  }
  return [...extra, ...recent].slice(-Math.max(synthLimit, recent.length));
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

/** Datos estructurados para UI (bloque expandible). */
export function dataBlockFromActions(actions = []) {
  for (const a of actions || []) {
    if (a.status !== 'executed') continue;
    const r = a.result || {};
    if (r.macros || (Array.isArray(r.meals) && r.meals.length) || r.mensaje) {
      const block = {
        title: 'Datos',
        mensaje: r.mensaje || r.message || '',
        macros: r.macros || null,
        meals: Array.isArray(r.meals) ? r.meals : null,
        items: Array.isArray(r.items) ? r.items.slice(0, 20) : null,
        visuals: [],
      };
      return block;
    }
  }
  return null;
}

/**
 * ¿El mensaje es demasiado ambiguo para un atajo rápido?
 * (mejor dejarlo al planificador / aclaración)
 */
export function isAmbiguousForQuick(text = '') {
  const t = fold(text);
  if (t.length < 4) return true;
  if (/\b(eso|esto|lo mismo|otra vez|igual|como antes|como ayer)\b/.test(t) && t.length < 40) {
    return true;
  }
  if (/\b(o|pero)\b/.test(t) && /(?:\bo\b.+\bo\b)|(?:\?\s*$)/.test(t)) return true;
  if ((t.match(/\?/g) || []).length >= 1 && !/^(que|como|cuant|cual|dime)/.test(t)) {
    // pregunta mixta con orden → LLM
    if (/\by\b.+\b(apunta|anade|registra)\b/.test(t)) return true;
  }
  return false;
}
