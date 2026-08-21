import { inferUsualIntent } from '../memory/store.js';

/**
 * Acciones frecuentes que no necesitan pasar por el LLM.
 */

function fold(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!.,;:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isQuestion(t) {
  return (
    /^(dime|muestrame|ensename|consulta|resumen)\b/.test(t) ||
    /\b(que|como|cuant[oa]s?|cual(es)?|cuanta)\b/.test(t)
  );
}

function isOpenCue(t) {
  return (
    /\b(abre|abrir|abreme|ll[eé]vame|llevame|ensename|muestrame)\b/.test(t) ||
    /\bquiero ver\b/.test(t)
  );
}

export function inferOpenTarget(text) {
  const t = fold(text);
  if (/emocion|mindra|bienestar|crisis|regulacion/.test(t)) {
    const screen = /crisis|regulacion/.test(t) ? 'crisis' : 'emotions';
    return { app: 'mindra', screen };
  }
  if (/quefalta|despensa|compra/.test(t)) {
    return { app: 'quefalta', screen: 'home' };
  }
  if (/igym|\bgym\b|entren|nutrici/.test(t)) {
    const screen = /nutrici|comida|macro/.test(t)
      ? 'nutricion'
      : /entren/.test(t)
        ? 'entrenamiento'
        : 'home';
    return { app: 'igym', screen };
  }
  if (/musa|poema/.test(t)) {
    return { app: 'musametrica', screen: 'home' };
  }
  if (/questly|tarea/.test(t)) {
    return { app: 'questly', screen: 'home' };
  }
  return null;
}

function splitProducts(raw) {
  return String(raw || '')
    .replace(/\by\b/g, ',')
    .split(/[,;]/)
    .map((p) => p.replace(/^(el|la|los|las|un|una|unos|unas)\s+/, '').trim())
    .filter((p) => p && !/^(de la lista|como comprad[oa]s?)$/.test(p))
    .slice(0, 8);
}

function inferWater(t) {
  if (isQuestion(t)) return null;
  if (!/\bagua\b/.test(t)) return null;
  if (!/(apunta|anota|bebe|bebi|bebido|vaso|botella|ml|litro)|^agua$/.test(t)) {
    return null;
  }
  let ml = 250;
  const named = t.match(/(\d+)\s*ml/);
  if (named) ml = Math.min(2000, Math.max(50, Number(named[1])));
  else if (/litro|\b1\s*l\b/.test(t)) ml = 1000;
  else if (/botella/.test(t)) ml = 500;
  else if (/dos vasos|2 vasos/.test(t)) ml = 500;
  return { tool: 'igym_register_water', args: { ml } };
}

function inferBought(t) {
  if (isQuestion(t)) return null;
  const m =
    t.match(/he comprado (.+)/) ||
    t.match(/marca(?:r)? (.+) (?:como )?comprad/) ||
    t.match(/quita(?:r)? (.+) de la lista/) ||
    t.match(/saca(?:r)? (.+) de la lista/);
  if (!m) return null;
  const products = splitProducts(m[1]);
  if (!products.length) return null;
  return {
    tool: 'quefalta_remove_from_list',
    args: { items: products.map((producto) => ({ producto })) },
  };
}

function inferEmotion(t, raw) {
  if (isQuestion(t) || isOpenCue(t)) return null;
  if (!/triste|ansios|estres|feliz|enojad|enfad|animo|agotad|cansad/.test(t)) return null;
  if (/\b(que|como|cuant)\b/.test(t)) return null;
  const emotion = t.includes('triste')
    ? 'tristeza'
    : t.includes('ansios')
      ? 'ansiedad'
      : t.includes('feliz')
        ? 'alegría'
        : t.includes('enojad') || t.includes('enfad')
          ? 'enfado'
          : t.includes('agotad') || t.includes('cansad')
            ? 'cansancio'
            : 'emoción';
  return {
    tool: 'mindra_create_emotion',
    args: { emotion, intensity: 5, notes: raw },
  };
}

/**
 * @param {string} text
 * @param {object} [mem]
 * @returns {{ tool: string, args: object } | null}
 */
export function inferQuickAction(text, mem) {
  const t = fold(text);
  if (!t) return null;

  if (isOpenCue(t)) {
    const launch = inferOpenTarget(t);
    if (launch) return { tool: 'open_app', args: launch };
  }

  const water = inferWater(t);
  if (water) return water;

  const bought = inferBought(t);
  if (bought) return bought;

  const emotion = inferEmotion(t, text);
  if (emotion) return emotion;

  return inferUsualIntent(text, mem);
}
