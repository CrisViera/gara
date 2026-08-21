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

/** Une secciones no vacías con línea en blanco. */
export function joinSections(...parts) {
  return parts
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join('\n\n');
}
