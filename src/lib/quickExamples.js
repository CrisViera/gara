/**
 * Ejemplos rápidos según apps vinculadas.
 * «Qué tiempo hace» funciona sin vincular ninguna app.
 */
export function buildQuickExamples(links = {}) {
  const list = ['Qué tiempo hace'];
  const keys = Object.keys(links || {}).filter((k) => links[k]);

  if (keys.includes('igym')) {
    list.push('Un vaso de agua', '¿Qué he comido hoy?');
  } else {
    list.push('Un vaso de agua');
  }
  if (keys.includes('quefalta')) list.push('Falta leche y pan');
  if (keys.includes('mindra')) list.push('Hoy me siento bien');
  if (keys.includes('questly')) list.push('¿Qué tareas tengo?');
  if (keys.includes('easyout')) list.push('¿Cuánto me queda?');
  if (keys.includes('carmen')) list.push('Busca en el PC');

  if (!keys.length) {
    return ['Qué tiempo hace', 'Recuérdame algo a las 10', 'Un vaso de agua'];
  }
  return [...new Set(list)].slice(0, 4);
}
