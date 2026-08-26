import { inferMindraConsult } from '../adapters/mindraEmotions.js';
import { inferPoemCategory } from '../adapters/musametricaPoems.js';
import { extractStockQueryProducts, foldText } from './phrases.js';

function isQuestion(t) {
  if (/[?？]/.test(t)) return true;
  if (/^(dime|muestrame|ensename|consulta|resumen|lee)\b/.test(t)) return true;
  if (/^(que|como|cuant[oa]s?|cual(es)?|cuanta)\b/.test(t)) return true;
  if (/\bhay que\b/.test(t)) return false;
  return false;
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

  if (
    (isQuestion(t) || /tareas pendientes|pendientes en questly|\bpendientes\b.*\bquestly\b/.test(t)) &&
    /questly|tarea/.test(t) &&
    !/\bcomplet|he hecho|he terminado|he acabado|marca(?:r)? (?:como )?hecha/.test(t)
  ) {
    return { tool: 'questly_list_pending_tasks', args: {} };
  }

  if (
    isQuestion(t) &&
    (/lista( de la)? compra|\bque me falta\b|\bque falta\b/.test(t) ||
      /que hay en la lista/.test(t) ||
      /^(dime|muestrame|ensename|consulta|resumen)\b.*\blista\b/.test(t) ||
      /\bque (tengo que |debo )?comprar\s*$/.test(t)) &&
    !/\bhay que comprar\b/.test(t)
  ) {
    return { tool: 'quefalta_query_shopping_list', args: {} };
  }

  if (
    (isQuestion(t) && /cocinar|cenar|menu|ideas para (comer|cenar)|que ceno/.test(t)) ||
    /^ideas para (comer|cenar|cocinar)/.test(t) ||
    /ceno con lo que hay|cena con lo que hay/.test(t)
  ) {
    if (/con lo que hay|despensa|nevera|lista/.test(t)) {
      return { tool: 'quefalta_kitchen_action', args: { action: 'cook_and_list', descripcion: text } };
    }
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
  if (products.length && /despensa|stock|hay|queda|nevera/.test(t) && !/lista|comprar|ceno|cenar|cocinar|menu|ideas para/.test(t)) {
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

  if (
    (isQuestion(t) || /^(stock|inventario)\b/.test(t)) &&
    /despensa|stock|nevera|inventario|que hay|que queda/.test(t) &&
    !/lista|comprar|ceno|cenar|cocinar|menu|ideas para/.test(t)
  ) {
    const bajo = /bajo|poco|acab/.test(t);
    return {
      tool: 'quefalta_query_stock',
      args: { mode: bajo ? 'bajo' : 'total' },
    };
  }

  if (
    isQuestion(t) &&
    /nutrici|macro|caloria|proteina|que he comido|que comi|cuanta agua|como voy (de )?(comida|dieta|macros)|desayun|almorz|meriend|\bcene\b|\bceno\b|\bcena\b|que (comi|cen|almorz)/.test(
      t,
    )
  ) {
    const tipo =
      /desayun/.test(t)
        ? 'desayuno'
        : /almorz|\bcomida\b/.test(t) && !/que he comido|que comi/.test(t)
          ? 'almuerzo'
          : /meriend/.test(t)
            ? 'merienda'
            : /\bcen[aeoó]|\bcene\b|\bceno\b/.test(t)
              ? 'cena'
              : null;
    return {
      tool: 'igym_get_nutricion_hoy',
      args: tipo ? { tipo_comida: tipo } : {},
    };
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
