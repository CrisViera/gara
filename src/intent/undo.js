function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/** El usuario quiere deshacer la última escritura. */
export function inferUndo(text) {
  const t = normalize(text);
  if (!t) return false;
  if (/^(deshaz|deshacer|undo|cancelalo|echa atras|echalo atras)$/.test(t)) return true;
  if (/^deshaz(lo| me lo)?$/.test(t)) return true;
  if (/deshaz lo (de |ultimo|ultima|eso)/.test(t)) return true;
  if (/deshacer (lo )?(ultimo|eso|la ultima accion)/.test(t)) return true;
  if (/borra(r)? (eso|lo ultimo|la ultima)/.test(t)) return true;
  return false;
}
