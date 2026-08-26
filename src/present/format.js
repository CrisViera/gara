/**
 * Bloques ordenados para respuestas de Gara.
 * Una línea por ítem; sin viñetas ni emojis (el chat ya usa pre-wrap).
 */

export function cleanLines(lines = []) {
  return (Array.isArray(lines) ? lines : [lines])
    .map((line) => String(line ?? '').trim())
    .filter(Boolean);
}

/** Título + ítems en líneas. */
export function orderedBlock(title, lines = []) {
  const items = cleanLines(lines);
  const head = String(title || '').trim();
  if (!items.length) return head;
  return head ? `${head}\n${items.join('\n')}` : items.join('\n');
}

/**
 * Confirmación breve: 1 ítem en la misma frase; 2+ en bloque.
 * @param {string} lead p. ej. «He apuntado en Mindra:»
 * @param {string[]} names
 * @param {string} [trailer] texto tras el listado
 */
export function orderedConfirm(lead, names = [], trailer = '') {
  const items = cleanLines(names);
  const head = String(lead || '').trim().replace(/:$/, '');
  const tail = String(trailer || '').trim();
  if (!items.length) {
    return [head, tail].filter(Boolean).join(tail.startsWith('\n') ? '' : ' ').trim();
  }
  if (items.length === 1) {
    const base = `${head} ${items[0]}`.replace(/\s+/g, ' ').trim();
    if (!tail) return base.endsWith('.') ? base : `${base}.`;
    return `${base}${tail.startsWith('\n') || /^[.,;:]/.test(tail) ? '' : ' '}${tail}`.trim();
  }
  const block = `${head}:\n${items.join('\n')}`;
  return tail ? `${block}\n${tail}` : block;
}

/**
 * Listado compacto para consultas: pocos ítems enteros; si hay muchos, muestra max + «y N más».
 * @param {string} title p. ej. «Notas en Mindra»
 * @param {string[]} lines
 * @param {{ max?: number, empty?: string }} [opts]
 */
export function compactListMessage(title, lines = [], { max = 5, empty = null } = {}) {
  const items = cleanLines(lines).map((line) => (/^[·•]\s/.test(line) ? line : `· ${line}`));
  const head = String(title || '').trim().replace(/:$/, '');
  if (!items.length) {
    return empty || (head ? `No hay nada en ${head}.` : 'No hay resultados.');
  }
  if (items.length === 1) {
    const line = `**${head}:** ${items[0].replace(/^[·•]\s*/, '')}`;
    return /[.!?]$/.test(line) ? line : `${line}.`;
  }
  if (items.length <= max) {
    return `## ${head} (${items.length})\n${items.join('\n')}`;
  }
  const shown = items.slice(0, max);
  const more = items.length - max;
  return `## ${head} (${items.length})\n${shown.join('\n')}\n… y *${more}* más.`;
}

/**
 * Resumen por frecuencia (emociones, etc.): total + top + últimas.
 * @param {{ label: string, count?: number, weight?: number, when?: string }[]} entries
 * @param {{ periodLabel?: string, app?: string, maxTops?: number, maxRecent?: number, detailMax?: number }} opts
 */
export function frequencyDigestMessage(entries = [], opts = {}) {
  const {
    periodLabel = 'hoy',
    app = 'Mindra',
    maxTops = 4,
    maxRecent = 3,
    detailMax = 4,
  } = opts;
  const list = (Array.isArray(entries) ? entries : []).filter((e) => e?.label);
  if (!list.length) {
    return `En ${app} no hay registros de ${periodLabel}.`;
  }

  const formatOne = (e) => {
    const w = e.weight != null && e.weight !== '' ? ` · ${e.weight}/10` : '';
    const when = e.when ? ` · ${e.when}` : '';
    return `${e.label}${w}${when}`;
  };

  if (list.length === 1) {
    return `En **${app}**, ${periodLabel} registraste ${formatOne(list[0])}.`;
  }

  if (list.length <= detailMax) {
    return `## En ${app}, ${periodLabel} (${list.length})\n${list.map((e) => `· ${formatOne(e)}`).join('\n')}`;
  }

  const byLabel = new Map();
  for (const e of list) {
    const key = String(e.label).toLowerCase();
    const cur = byLabel.get(key) || { label: e.label, n: 0, sum: 0, weights: 0 };
    cur.n += 1;
    if (e.weight != null && Number.isFinite(Number(e.weight))) {
      cur.sum += Number(e.weight);
      cur.weights += 1;
    }
    byLabel.set(key, cur);
  }
  const tops = [...byLabel.values()]
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'es'))
    .slice(0, maxTops)
    .map((t) => {
      const avg = t.weights ? Math.round((t.sum / t.weights) * 10) / 10 : null;
      return avg != null ? `${t.label} (${t.n}, media ${avg}/10)` : `${t.label} (${t.n})`;
    });

  const recent = list.slice(-maxRecent).reverse().map(formatOne);
  return `En **${app}**, ${periodLabel} hay **${list.length}** registros. Lo más frecuente: ${tops.join(', ')}. Últimas: ${recent.join('; ')}.`;
}

/** Une secciones no vacías con línea en blanco. */
export function joinSections(...parts) {
  return parts
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join('\n\n');
}
