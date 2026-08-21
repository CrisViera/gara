import { inferMindraConsult } from '../adapters/mindraEmotions.js';

function fold(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isQuestion(t) {
  return (
    /^(dime|muestrame|ensename|consulta|resumen)\b/.test(t) ||
    /\b(que|como|cuant[oa]s?|cual(es)?|cuanta)\b/.test(t)
  );
}

function isOpenApp(t) {
  return /\b(abre|abrir|abreme|ll[eé]vame|llevame)\b/.test(t) || /\bquiero ver\b/.test(t);
}

/**
 * Pregunta / consulta de datos ya guardados → tool de lectura.
 * No intercepta registros ni «abre la app».
 * @param {string} text
 * @returns {{ tool: string, args: object } | null}
 */
export function inferConsult(text) {
  const t = fold(text);
  if (!t || isOpenApp(t)) return null;

  const mindra = inferMindraConsult(text);
  if (mindra) {
    return { tool: 'mindra_list_emotions', args: { period: mindra.period } };
  }

  if (isQuestion(t) && /poem|musametrica|soneto|romance|elegia/.test(t)) {
    return { tool: 'musametrica_list_recent_poems', args: { limit: 5 } };
  }

  if (isQuestion(t) && /questly|tarea/.test(t) && !/\bcomplet/.test(t)) {
    return { tool: 'questly_list_pending_tasks', args: {} };
  }

  if (
    isQuestion(t) &&
    (/lista( de la)? compra|que (tengo que |debo )?comprar|que me falta\b/.test(t) ||
      /^que falta\b/.test(t) ||
      /que hay en la lista/.test(t))
  ) {
    return { tool: 'quefalta_query_shopping_list', args: {} };
  }

  const product =
    t.match(
      /(?:cuanta|cuanto|hay(?: de)?)\s+([a-zñ]+(?:\s+[a-zñ]+){0,2})(?:\s+en (?:la )?despensa)?$/,
    )?.[1] || t.match(/hay ([a-zñ]+) (en (la )?despensa|en casa|en el stock)/)?.[1];
  if (
    product &&
    !/^(hoy|ayer|en|la|el|un|una)$/.test(product) &&
    /despensa|stock|hay/.test(t)
  ) {
    return {
      tool: 'quefalta_query_stock',
      args: { mode: 'especifico', producto: product.trim() },
    };
  }

  if (isQuestion(t) && /despensa|stock|que hay/.test(t) && !/lista|comprar/.test(t)) {
    const bajo = /bajo|poco|acab/.test(t);
    return {
      tool: 'quefalta_query_stock',
      args: { mode: bajo ? 'bajo' : 'total' },
    };
  }

  if (
    isQuestion(t) &&
    /nutrici|macro|caloria|proteina|que he comido|que comi|cuanta agua|como voy (de )?(comida|dieta|macros)/.test(
      t,
    )
  ) {
    return { tool: 'igym_get_nutricion_hoy', args: {} };
  }

  if (
    isQuestion(t) &&
    /entren|serie|ejercicio|gym|igym/.test(t) &&
    !/\d+\s*(reps?|repeticiones|kg)/.test(t)
  ) {
    return { tool: 'igym_list_workout', args: { period: 'today' } };
  }

  return null;
}
