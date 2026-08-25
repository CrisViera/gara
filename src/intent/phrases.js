/**
 * Fidelidad al mensaje: no dejar ítems fuera ni sustituir lo que el usuario dijo.
 */

export function foldText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_TAILS = /^(de la lista|como comprad[oa]s?|de la despensa|a la despensa|en la despensa|al desayuno|a la cena|al almuerzo|por favor)$/;

export function splitNamedList(raw) {
  return String(raw || '')
    .replace(/\s+y\s+/gi, ', ')
    .split(/[,;]/)
    .map((p) =>
      p
        .replace(/^(el|la|los|las|un|una|unos|unas|me|te)\s+/i, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((p) => p && p.length >= 2 && !STOP_TAILS.test(p))
    .slice(0, 12);
}

export function domainFlags(text) {
  const t = foldText(text);
  const workoutEnd =
    /cierra(?:me)? el entrenamiento|he terminado de entrenar|termin[eé] el entrenamiento|fin del entrenamiento/.test(
      t,
    );
  return {
    food:
      ((/(?:me )?he comido|desayun|almorz|cen[eé]|bocadillo|sandwich|tostada|\bal desayuno\b|\ba la cena\b|\bal almuerzo\b|\bplato de\b|\bvaso de (?!agua)\b/.test(
        t,
      ) ||
        (/anota|anade|apunta|registra/.test(t) &&
          /queso|yogur|avena|huevo|fruta|cafe\b|miel|pollo|arroz|pasta|ensalada|macarron|fanta|cocacola|coca cola|refresco/.test(
            t,
          ))) &&
        !/(despensa|nevera|inventario|lista)/.test(t)),
    water: /\bagua\b/.test(t) && /(vaso|botella|ml|litro|bebe|bebi|apunta|anota|^agua$)/.test(t),
    creatine: /\bcreatina\b/.test(t),
    workoutEnd,
    swim: /\b(nadado|nadar|nado|natacion|piscina)\b/.test(t),
    distance:
      /he corrido|he pedaleado|en bici|ciclismo|caminata|he caminado/.test(t) &&
      /(\d+\s*(km|m\b)|kilometros)/.test(t),
    metrics: /\bpeso\b/.test(t) && /\d+/.test(t) && !/press|muerto/.test(t),
    shopping:
      /\bfaltan?\b|\b(?:a|en) la lista\b|hay que comprar|compra(?:r)? /.test(t) &&
      !/he comprado/.test(t),
    bought: /he comprado|marca(?:r)? .+ comprad/.test(t),
    listRemove: /quita(?:r)? .+ de la lista|saca(?:r)? .+ de la lista/.test(t),
    pantry:
      /(?:despensa|nevera|inventario|stock)/.test(t) && /(?:anade|mete|pon|guarda)/.test(t),
    pantrySpend:
      /(?:me tome|me he tomado|gasta(?:mos)?|use|he usado)\b/.test(t) &&
      (/despensa|nevera|inventario|stock/.test(t) || /me tome|me he tomado/.test(t)),
    emotion:
      /triste|ansios|estres|feliz|alegre|alegria|enojad|enfad|agotad|cansad|content[oa]|aliviad|preocupad|motivad|ilusionad|frustrad|nervios|me siento|estoy (mal|bien|fatal|genial|horrible)/.test(
        t,
      ),
    workout:
      /\d+\s*(reps?|repeticiones)|\d+\s*[x×]\s*\d+|press|sentadilla|peso muerto|dominadas?|curl\b/.test(
        t,
      ) ||
      (/\d+\s*kg/.test(t) && /reps?|serie|press|sentadilla|curl|muerto|dominad/.test(t)),
    tasks:
      (!workoutEnd &&
        (/\b(tarea|tareas|questly|deberes)\b/.test(t) ||
          /(?:ya )?(?:he|hemos) (?:hecho|terminado|completado|acabado)\b/.test(t) ||
          /completa(?:r)? (la |las |el |los |todas)/.test(t) ||
          /marca(?:r)? (?:como )?hecha/.test(t))),
    open: /\b(abre|abrir|abreme|ll[eé]vame|llevame|quiero ver)\b/.test(t),
  };
}

export function isPureDomain(text, key) {
  const flags = domainFlags(text);
  if (!flags[key]) return false;
  return Object.entries(flags).every(([k, on]) => k === key || !on);
}

export function extractAfterCue(text, cue) {
  const t = foldText(text);
  const m = t.match(cue);
  return m?.[1] ? splitNamedList(m[1]) : [];
}

function firstNonEmpty(...lists) {
  return lists.find((list) => list.length) || [];
}

export function extractShoppingProducts(text) {
  return firstNonEmpty(
    extractAfterCue(text, /(?:me )?faltan?\s+(.+)/),
    extractAfterCue(text, /(?:anade|pon|apunta|mete)(?:r)?\s+(.+?)\s+(?:a(?:l)?(?: la)? lista|\ben la lista\b)/),
    extractAfterCue(text, /(?:hay que |acu[eé]rdate de )?compra(?:r)?\s+(.+)/),
  ).filter((p) => !/^(lo de siempre|eso|esto)$/.test(p));
}

export function extractBoughtProducts(text) {
  return firstNonEmpty(
    extractAfterCue(text, /he comprado\s+(.+)/),
    extractAfterCue(text, /marca(?:r)?\s+(.+)\s+(?:como )?comprad/),
  );
}

export function extractListRemoveProducts(text) {
  return firstNonEmpty(
    extractAfterCue(text, /quita(?:r)?\s+(.+)\s+de la lista/),
    extractAfterCue(text, /saca(?:r)?\s+(.+)\s+de la lista/),
  );
}

export function extractPantryAddProducts(text) {
  const t = foldText(text);
  const explicit = firstNonEmpty(
    extractAfterCue(
      text,
      /(?:anade|mete|pon|guarda)(?:r)?\s+(.+?)\s+(?:en|a) (?:la |el )?(?:despensa|nevera|inventario|stock)/,
    ),
    extractAfterCue(text, /(?:he llegado con|traigo|hemos comprado y guardo)\s+(.+)/),
  );
  if (explicit.length) return explicit;
  if (/lista|comprar|falta|desayuno|almuerzo|cena/.test(t)) return [];
  if (!/(?:anade|mete|pon)(?:r)?\s+/.test(t)) return [];
  return extractAfterCue(text, /(?:anade|mete|pon)(?:r)?\s+(.+)/);
}

export function extractStockQueryProducts(text) {
  const t = foldText(text);
  if (/^(que |cuanto |cuanta )?hay( de)?( en (la |el )?(despensa|casa|nevera|stock))?$/.test(t)) {
    return [];
  }
  if (/^(que )?queda(n)?( en (la |el )?(despensa|casa|nevera|stock))?$/.test(t)) {
    return [];
  }
  return firstNonEmpty(
    extractAfterCue(
      text,
      /(?:hay|queda(?:n)?|tengo|tenemos)(?: de)?\s+(.+?)(?:\s+en (?:la |el )?(?:despensa|casa|nevera|stock)|$)/,
    ),
  ).filter((p) => !/\b(despensa|nevera|inventario|stock|casa)\b/.test(p));
}

export function extractPantryProducts(text) {
  return extractAfterCue(
    text,
    /(?:me tome|me he tomado|gasta(?:mos)?|use|he usado)\s+(.+?)(?:\s+de la despensa|$)/,
  );
}

const EMOTION_PATTERNS = [
  [/trist/, 'tristeza'],
  [/ansios|nervios/, 'ansiedad'],
  [/estres/, 'estrés'],
  [/feliz|alegre|alegria|content[oa]|genial/, 'alegría'],
  [/enojad|enfad|frustrad/, 'enfado'],
  [/agotad|cansad/, 'cansancio'],
  [/aliviad/, 'alivio'],
  [/preocupad/, 'preocupación'],
  [/motivad|ilusionad/, 'motivación'],
];

export function parseIntensityFromText(text) {
  const t = foldText(text);
  const raw = String(text || '').trim();
  if (/^\d{1,2}$/.test(raw)) {
    const n = Number(raw);
    return n >= 1 && n <= 10 ? n : null;
  }
  const m =
    t.match(/\bintensidad\s*(?:de\s*|[=:]\s*)?(\d{1,2})\b/) ||
    t.match(/\bnivel\s*(?:de\s*|[=:]\s*)?(\d{1,2})\b/) ||
    t.match(/\b(\d{1,2})\s*\/\s*10\b/) ||
    t.match(/\bdel\s+1\s+al\s+10\s+(?:un\s+|una\s+)?(\d{1,2})\b/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 10 ? n : null;
}

export function parseEmotionsFromText(text) {
  const t = foldText(text);
  const intensity = parseIntensityFromText(text);
  const found = [];
  for (const [re, emotion] of EMOTION_PATTERNS) {
    if (re.test(t)) {
      found.push(intensity != null ? { emotion, intensity } : { emotion });
    }
  }
  return found;
}

function looksLikeConfirmation(text) {
  const t = String(text || '').trim().toLowerCase();
  return /^(sí|si|ok|vale|confirmo|adelante|yes)\b/.test(t) && t.length < 48;
}

/**
 * Si el modelo deja ítems fuera, completa con los del mensaje original.
 */
export function preferRicherList(fromArgs, fromText) {
  const args = (fromArgs || []).map((x) => String(x || '').trim()).filter(Boolean);
  const text = (fromText || []).map((x) => String(x || '').trim()).filter(Boolean);
  if (text.length > args.length) return text;
  return args.length ? args : text;
}

export function enrichNamedItems(args = {}, userText, extractFn, key = 'producto') {
  if (looksLikeConfirmation(userText)) {
    const existing = Array.isArray(args.items)
      ? args.items
      : args[key]
        ? [{ [key]: args[key] }]
        : [];
    return { ...args, items: existing };
  }
  const fromArgs = [
    ...(Array.isArray(args.items) ? args.items.map((i) => i?.[key] || i?.alimento || i?.emotion) : []),
    args[key],
    args.producto,
    args.alimento,
    args.emotion,
  ].filter(Boolean);
  const fromText = extractFn(userText);
  const names = preferRicherList(fromArgs, fromText);
  return {
    ...args,
    items: names.map((name) => ({ [key]: name })),
  };
}
