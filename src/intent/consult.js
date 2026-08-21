import { inferMindraConsult } from '../adapters/mindraEmotions.js';
import { inferPoemCategory } from '../adapters/musametricaPoems.js';
import { extractStockQueryProducts, foldText } from './phrases.js';

function isQuestion(t) {
  return (
    /^(dime|muestrame|ensename|consulta|resumen|lee)\b/.test(t) ||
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
  const t = foldText(text);
  if (!t || isOpenApp(t)) return null;

  if (isQuestion(t) && /\bnotas?\b/.test(t) && /mindra|tengo/.test(t)) {
    return { tool: 'mindra_list_notes', args: {} };
  }

  const mindra = inferMindraConsult(text);
  if (mindra) {
    return { tool: 'mindra_list_emotions', args: { period: mindra.period } };
  }

  if (/^(lee|ensename|muestrame)\b/.test(t) && /poem|soneto|romance|elegia|\boda\b/.test(t)) {
    const query = t
      .replace(/^(lee|ensename|muestrame)\s+(el |la |los |las )?/, '')
      .replace(/^(poem[ae]s?|soneto|romance|elegia|oda)\s+(de |del |titulado )?/, '')
      .trim();
    if (query.length >= 2) {
      return {
        tool: 'musametrica_get_poem',
        args: { query, category: inferPoemCategory(t) || undefined },
      };
    }
  }

  if (isQuestion(t) && /poem|musametrica|soneto|romance|elegia/.test(t)) {
    const category = inferPoemCategory(t);
    return {
      tool: 'musametrica_list_recent_poems',
      args: category ? { limit: 10, category } : { limit: 5 },
    };
  }

  if (isQuestion(t) && /aprobar|revisar|revision/.test(t)) {
    return { tool: 'questly_list_reviews', args: {} };
  }

  if (isQuestion(t) && /recompensa|premio|puntos/.test(t)) {
    return { tool: 'questly_list_rewards', args: {} };
  }

  if (isQuestion(t) && /historial|que (tareas )?he (hecho|completado)/.test(t)) {
    return { tool: 'questly_list_history', args: {} };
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

  if (isQuestion(t) && /cocinar|cenar|menu|ideas para (comer|cenar|comer)/.test(t)) {
    return { tool: 'quefalta_query_menu', args: {} };
  }

  if (isQuestion(t) && /precio|cuanto (costo|vale|sale)|a que precio/.test(t)) {
    const producto =
      t.match(/precio (?:de |del |de la )?(.+)/)?.[1] ||
      t.match(/cuanto (?:costo|vale|sale)(?:n)?(?: la | el | )(.+)/)?.[1] ||
      extractStockQueryProducts(text)[0];
    if (producto && !/^(hoy|ayer|precio)$/.test(producto.trim())) {
      return { tool: 'quefalta_query_price', args: { producto: producto.trim() } };
    }
  }

  const products = extractStockQueryProducts(text).filter(
    (p) => !/^(hoy|ayer|en|la|el|un|una)$/.test(p),
  );
  if (products.length && /despensa|stock|hay|queda/.test(t) && !/lista|comprar/.test(t)) {
    if (products.length === 1) {
      return {
        tool: 'quefalta_query_stock',
        args: { mode: 'especifico', producto: products[0] },
      };
    }
    return {
      tool: 'quefalta_query_stock',
      args: { mode: 'especifico', items: products.map((producto) => ({ producto })) },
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

  if (isQuestion(t) && /\b(nadado|nado|natacion|piscina)\b/.test(t)) {
    return { tool: 'igym_list_swim', args: {} };
  }

  if (isQuestion(t) && /reto/.test(t)) {
    return { tool: 'igym_list_challenges', args: {} };
  }

  if (isQuestion(t) && /wearable|pasos|sueno/.test(t)) {
    return { tool: 'igym_get_wearables', args: {} };
  }

  if (isQuestion(t) && /\bpeso\b|metrica|imc/.test(t) && !/press|muerto/.test(t)) {
    return { tool: 'igym_get_metrics', args: {} };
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
