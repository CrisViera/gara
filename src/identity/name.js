/** Nombre de pila para hablarle a la persona, sin inventar. */
export function firstName(user) {
  const raw = String(user?.name || '').trim();
  const first = raw.split(/\s+/)[0] || '';
  if (first.length < 2) return '';
  return first.charAt(0).toUpperCase() + first.slice(1);
}
