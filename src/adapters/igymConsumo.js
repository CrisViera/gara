/**
 * Resuelve uno o varios alimentos contra iGym y registra cada consumo.
 * Un desayuno tipo «bocadillo de queso tierno y miel y un café» son varios ítems,
 * no un único producto del catálogo.
 */

import { orderedConfirm } from '../present/format.js';

const UNIDAD_A_GRAMOS = {
  g: (n) => n,
  ml: (n) => n,
  ud: (n) => n * 100,
  porcion: (n) => n * 150,
};

const STOPWORDS = new Set(['de', 'del', 'con', 'para', 'una', 'uno', 'el', 'la', 'los', 'las', 'en', 'un', 'y']);

const DRINK_RE =
  /^(cafe|café|te|té|zumo|jugo|infusion|infusión|cola|cerveza|vino|batido|smoothie|leche|cacao|chocolate|fanta|cocacola|coca.?cola|refresco|nestea|aquarius|sprite|seven.?up|7up)\b/i;

const SANDWICH_RE = /^(?:un |una )?(bocadillo|sandwich|s[aá]ndwich|tostada)s?\s+de\s+(.+)$/i;

const BREAD_WITH_RE = /^(pan(?:\s+de\s+[a-záéíóúñ0-9]+)?|tostada|bocadillo|s[aá]ndwich)\s+con\s+(.+)$/i;

/** Separa ítems cuando el usuario los lista explícitamente (no parte nombres compuestos). */
const EXPLICIT_ITEM_SEP = /(?:,\s*|\s+(?:y|o|u)\s+)/i;

export function toGramos(cantidad, unidad) {
  const n = Number(cantidad);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error('Cantidad inválida');
  }
  const fn = UNIDAD_A_GRAMOS[unidad];
  if (!fn) {
    throw new Error(`Unidad no soportada: ${unidad}`);
  }
  const gramos = Math.round(fn(n));
  if (gramos < 1 || gramos > 5000) {
    throw new Error(`Gramos fuera de rango: ${gramos}`);
  }
  return gramos;
}

export function tokenizeFood(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

function tokenHits(queryTokens, nameTokens) {
  return queryTokens.filter((q) => nameTokens.some((n) => n === q || n.startsWith(q) || q.startsWith(n))).length;
}

function listProductos(searchPayload) {
  const data = searchPayload?.data ?? searchPayload ?? {};
  if (Array.isArray(data.local) || Array.isArray(data.remoto)) {
    return [
      ...(Array.isArray(data.local) ? data.local : []),
      ...(Array.isArray(data.remoto) ? data.remoto : []),
      ...(Array.isArray(data.estimaciones) ? data.estimaciones : []),
    ];
  }
  if (Array.isArray(data.productos) || Array.isArray(data.estimaciones)) {
    return [
      ...(Array.isArray(data.productos) ? data.productos : []),
      ...(Array.isArray(data.estimaciones) ? data.estimaciones : []),
    ];
  }
  return [];
}

/**
 * Elige el mejor candidato. No sustituye una variedad (queso tierno)
 * por otra que el usuario no ha nombrado (queso majorero).
 */
/**
 * Elige un alimento del catálogo. Si varios cubren todos los tokens de la
 * consulta (p. ej. «pollo»), marca ambiguous para preguntar.
 * @returns {{ best: object|null, close: object[], ambiguous: boolean }}
 */
export function pickBestAlimento(searchPayload, query) {
  const productos = listProductos(searchPayload);
  if (!productos.length) return { best: null, close: [], ambiguous: false };

  const qTokens = tokenizeFood(query);
  const qNorm = qTokens.join(' ');
  if (!qTokens.length) return { best: null, close: [], ambiguous: false };

  const scored = productos.map((p, index) => {
    const nombre = String(p.nombre || p.name || '');
    const nTokens = tokenizeFood(nombre);
    const nNorm = nTokens.join(' ');
    const hits = tokenHits(qTokens, nTokens);
    const extra = Math.max(0, nTokens.length - hits);
    const missing = Math.max(0, qTokens.length - hits);
    const varietySwap = missing >= 1 && extra >= 1;
    let score = hits * 24;
    if (nNorm === qNorm) score += 120;
    if (nNorm.includes(qNorm) || qNorm.includes(nNorm)) score += 36;
    if (hits === qTokens.length) score += qTokens.length >= 2 ? 55 : 18;
    if (p.id != null || p.alimento_catalogo_id != null) score += 14;
    if (p.calorias != null || p.energia_kcal != null) score += 6;
    score -= extra * (varietySwap ? 18 : 4);
    score -= missing * 10;
    if (varietySwap) score -= 40;
    score -= index * 0.05;
    return { p, score, hits, varietySwap };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  const fullHits = scored.filter((s) => s.hits === qTokens.length && s.hits > 0 && s.score >= 20);
  const ambiguous = fullHits.length >= 2;
  const closeSource = ambiguous
    ? fullHits.slice(0, 5)
    : scored.filter((s) => s.score >= 20 || s.hits >= 1).slice(0, 5);

  if (!best || best.hits < 1) return { best: null, close: closeSource.map((s) => s.p), ambiguous: false };
  if (ambiguous) {
    return { best: null, close: closeSource.map((s) => s.p), ambiguous: true };
  }
  if (best.varietySwap && best.hits < qTokens.length) {
    return { best: null, close: closeSource.map((s) => s.p), ambiguous: false };
  }
  if (best.score < 20) return { best: null, close: closeSource.map((s) => s.p), ambiguous: false };
  return { best: best.p, close: closeSource.map((s) => s.p), ambiguous: false };
}

export function inferTipoComida(text) {
  const t = String(text || '').toLowerCase();
  if (/desayun/.test(t)) return 'desayuno';
  if (/almorz|\bcomida\b/.test(t)) return 'almuerzo';
  if (/meriend/.test(t)) return 'merienda';
  if (/\bcen[aeoó]/.test(t) || /\bcene\b|\bceno\b|\bcena\b/.test(t)) return 'cena';
  return null;
}

export function defaultCantidad(alimento) {
  const t = tokenizeFood(alimento).join(' ');
  if (
    /\b(cafe|te|zumo|jugo|infusion|leche|batido|smoothie|cacao|chocolate|fanta|cocacola|coca cola|refresco|nestea|aquarius|sprite)\b/.test(
      t,
    )
  ) {
    return { cantidad: 200, unidad: 'ml' };
  }
  if (/\bvaso\b/.test(t) && /\b(de|con)\b/.test(t)) {
    return { cantidad: 250, unidad: 'ml' };
  }
  if (/\b(pan|bocadillo|sandwich|tostada|molde)\b/.test(t)) {
    return { cantidad: 1, unidad: 'ud' };
  }
  if (/\bmiel\b/.test(t)) return { cantidad: 15, unidad: 'g' };
  if (/\b(mantequilla|margarina|mermelada|nocilla|crema de cacao)\b/.test(t)) {
    return { cantidad: 15, unidad: 'g' };
  }
  if (
    /\b(mortadela|chorizo|chistorra|salami|salchichon|fuet|lomo|bacon|beicon|jamon|york|pavo)\b/.test(
      t,
    )
  ) {
    return { cantidad: 40, unidad: 'g' };
  }
  if (/\bqueso\b/.test(t)) return { cantidad: 60, unidad: 'g' };
  if (/\b(huevo|huevos)\b/.test(t)) return { cantidad: 2, unidad: 'ud' };
  if (/\b(tomate|lechuga|pepino|cebolla)\b/.test(t)) return { cantidad: 40, unidad: 'g' };
  return { cantidad: 1, unidad: 'porcion' };
}

function stripArticle(text) {
  return String(text || '')
    .trim()
    .replace(/^(un|una|unos|unas)\s+/i, '')
    .trim();
}

function stripMealContext(text) {
  return String(text || '')
    .trim()
    .replace(
      /^(añade|agrega|apunta|anota|registra|pon|suma|mete|y\s+)?(un |una )?/i,
      '',
    )
    .replace(
      /^(he comido|me he comido|desayun[eéoó]?|com[ií]|cen[eé]|almorc[eé])\s+/i,
      '',
    )
    .replace(/\s+(al |en el |para (el |la )?|de )?(desayuno|almuerzo|comida|cena|merienda|snack)\.?$/i, '')
    .trim();
}

function splitExplicitItems(text) {
  return String(text || '')
    .split(EXPLICIT_ITEM_SEP)
    .map((part) => stripArticle(part))
    .filter((part) => tokenizeFood(part).length > 0);
}

function splitFillings(text) {
  // En rellenos de bocadillo, «con» también separa ingredientes (p. ej. queso con miel)
  return String(text || '')
    .split(/\s+con\s+|(?:,\s*|\s+(?:y|o|u)\s+)/i)
    .map((part) => stripArticle(part))
    .filter((part) => tokenizeFood(part).length > 0);
}

function expandFillings(text) {
  return splitExplicitItems(text);
}

function expandBreadWithFillings(text) {
  const m = String(text || '').trim().match(BREAD_WITH_RE);
  if (!m) return null;
  const bread = stripArticle(m[1]);
  const fillings = expandFillings(m[2]);
  if (!bread || !fillings.length) return null;
  return [{ alimento: bread }, ...fillings.map((alimento) => ({ alimento }))];
}

function expandSandwich(chunk) {
  const m = String(chunk || '').trim().match(SANDWICH_RE);
  if (!m) return null;
  const bread = /tostada/i.test(m[1]) ? 'tostada' : 'pan';
  return [{ alimento: bread }, ...splitFillings(m[2]).map((alimento) => ({ alimento }))];
}

/**
 * Parte una frase de comida en ítems (pan + relleno + bebida…).
 */
export function splitMealPhrase(text) {
  const cleaned = stripMealContext(text);
  if (tokenizeFood(cleaned).length < 1) return [];

  const drinks = [];
  let rest = cleaned;
  const drinkTail = /\s+y\s+(un|una|unos|unas)\s+(.+)$/i;
  let guard = 0;
  while (guard++ < 6) {
    const m = rest.match(drinkTail);
    if (!m) break;
    const extra = stripArticle(m[2]);
    if (DRINK_RE.test(extra) || tokenizeFood(extra).length <= 3) {
      drinks.unshift(extra);
      rest = rest.slice(0, m.index).trim();
      continue;
    }
    break;
  }

  const sandwich = expandSandwich(rest);
  /** @type {{ alimento: string }[]} */
  let foods = expandBreadWithFillings(rest) || sandwich;
  if (!foods) {
    const parts = splitFillings(rest);
    const simpleSplit = parts.length > 1 && parts.every((p) => tokenizeFood(p).length <= 4 && !/\bcon\b/i.test(p));
    foods = simpleSplit ? parts.map((alimento) => ({ alimento })) : [{ alimento: stripArticle(rest) }];
  }

  return [...foods, ...drinks.map((alimento) => ({ alimento }))].filter((i) => i.alimento);
}

function withDefaults(item, tipoComida) {
  const alimento = stripArticle(item.alimento || '');
  const fallback = defaultCantidad(alimento);
  const cantidad = Number(item.cantidad);
  const hasQty = Number.isFinite(cantidad) && cantidad > 0;
  const hasUnit = Boolean(item.unidad);
  return {
    alimento,
    cantidad: hasQty ? cantidad : fallback.cantidad,
    unidad: item.unidad || fallback.unidad,
    tipo_comida: item.tipo_comida || tipoComida,
    // Si no vino cantidad del usuario/modelo, la IA puede proponer gramos.
    quantity_from_user: item.quantity_from_user != null ? Boolean(item.quantity_from_user) : hasQty && hasUnit,
    confirmed: Boolean(item.confirmed),
    accept_ai: Boolean(item.accept_ai),
    _ai_estimate: item._ai_estimate && typeof item._ai_estimate === 'object' ? item._ai_estimate : undefined,
    alimento_catalogo_id: item.alimento_catalogo_id ?? null,
    _registered: Boolean(item._registered),
    _registered_nombre: item._registered_nombre || null,
    _registered_gramos: item._registered_gramos ?? null,
  };
}

function looksLikeMealRequest(text) {
  const raw = String(text || '').trim();
  if (raw.length < 8) return false;
  const t = raw.toLowerCase();
  if (/^(sí|si|ok|vale|confirmo|adelante|yes)\b/.test(t) && t.length < 48) return false;
  if (SANDWICH_RE.test(stripMealContext(raw))) return true;
  if (/\b(desayuno|almuerzo|cena|merienda|he comido|me he comido|añade|apunta|anota|registra|plato de|vaso de)\b/.test(t)) return true;
  return splitMealPhrase(raw).length >= 2;
}

/**
 * Si el modelo manda un solo alimento pero el usuario pidió un plato completo,
 * gana la descomposición del mensaje original.
 */
export function enrichConsumoFromUserText(args = {}, userText = '') {
  const tipo = args.tipo_comida || inferTipoComida(userText) || inferTipoComida(args.alimento) || 'snack';

  // Tras elegir chip: confirmar un ítem (en comidas de varios, conservar la cola)
  if (args.confirmed || args.accept_ai) {
    if (Array.isArray(args.items) && args.items.length > 1) {
      const idx = Number.isFinite(Number(args._meal_index))
        ? Number(args._meal_index)
        : args.items.findIndex((it) => !it._registered && !it.confirmed && !it.accept_ai);
      const at = idx >= 0 ? idx : 0;
      return {
        tipo_comida: tipo,
        _meal_index: at,
        meal_batch_confirmed: Boolean(args.meal_batch_confirmed),
        items: args.items
          .map((it, i) =>
            i === at
              ? withDefaults(
                  {
                    ...it,
                    alimento: args.alimento || it.alimento,
                    cantidad: args.cantidad ?? it.cantidad,
                    unidad: args.unidad ?? it.unidad,
                    confirmed: args.confirmed,
                    accept_ai: args.accept_ai,
                    _ai_estimate: args._ai_estimate ?? it._ai_estimate,
                    alimento_catalogo_id: args.alimento_catalogo_id ?? it.alimento_catalogo_id,
                    quantity_from_user: args.quantity_from_user ?? it.quantity_from_user,
                  },
                  tipo,
                )
              : withDefaults(it, tipo),
          )
          .filter((i) => i.alimento.length >= 2),
      };
    }
    return {
      tipo_comida: tipo,
      meal_batch_confirmed: Boolean(args.meal_batch_confirmed),
      items: [
        withDefaults(
          {
            alimento: args.alimento,
            cantidad: args.cantidad,
            unidad: args.unidad,
            confirmed: args.confirmed,
            accept_ai: args.accept_ai,
            _ai_estimate: args._ai_estimate,
            alimento_catalogo_id: args.alimento_catalogo_id,
            quantity_from_user: args.quantity_from_user,
          },
          tipo,
        ),
      ].filter((i) => i.alimento.length >= 2),
    };
  }

  const fromItems = Array.isArray(args.items)
    ? args.items.map((item) => withDefaults(item, tipo)).filter((i) => i.alimento.length >= 2)
    : [];
  const singleParts = args.alimento ? splitMealPhrase(args.alimento) : [];
  const fromSingle = singleParts.map((item) =>
    withDefaults(
      singleParts.length === 1
        ? { alimento: item.alimento, cantidad: args.cantidad, unidad: args.unidad }
        : item,
      tipo,
    ),
  );
  const fromUser = looksLikeMealRequest(userText)
    ? splitMealPhrase(userText).map((item) => withDefaults(item, tipo))
    : [];

  let items = fromItems;
  // Lo que dijo el usuario manda sobre lo que proponga el modelo
  if (looksLikeMealRequest(userText) && fromUser.length >= 1) {
    items = fromUser;
  } else {
    if (fromUser.length > items.length) items = fromUser;
    if (fromSingle.length > items.length) items = fromSingle;
  }
  if (!items.length && args.alimento) {
    items = [withDefaults({ alimento: args.alimento, cantidad: args.cantidad, unidad: args.unidad }, tipo)];
  }

  return {
    tipo_comida: tipo,
    items,
    meal_batch_confirmed: Boolean(args.meal_batch_confirmed),
  };
}

async function searchBest(apiFetch, query) {
  const search = await apiFetch('igym', `/alimentos/buscar?q=${encodeURIComponent(query)}`);
  return pickBestAlimento(search, query);
}

function roundMacro(n, digits = 1) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

/**
 * Estima macros con la IA de iGym y deja que el backend cree/reutilice
 * la entrada del catálogo al registrar el consumo.
 */
export async function estimateFoodViaAi(apiFetch, query) {
  try {
    const data = await apiFetch('igym', '/nutricion/estimar', {
      method: 'POST',
      body: { q: String(query || '').trim().slice(0, 100) },
    });
    const est = data?.data && typeof data.data === 'object' ? data.data : data;
    if (!est || !(Number(est.calorias) > 0)) return null;
    return {
      nombre: String(est.nombre || query).trim() || query,
      gramos_estimados: Math.max(1, Math.round(Number(est.gramos_estimados) || 100)),
      calorias: Number(est.calorias) || 0,
      proteinas_g: Number(est.proteinas_g) || 0,
      carbohidratos_g: Number(est.carbohidratos_g) || 0,
      grasas_g: Number(est.grasas_g) || 0,
      confianza: est.confianza || 'media',
      nota: est.nota || est.avisos?.[0] || '',
      origen: 'estimacion_ia',
    };
  } catch {
    return null;
  }
}

export function scaleMacrosToGrams(est, targetGrams) {
  const baseG = Math.max(1, Number(est?.gramos_estimados) || 100);
  const grams = Math.max(1, Math.round(Number(targetGrams) || baseG));
  const factor = grams / baseG;
  return {
    gramos: grams,
    calorias: Math.max(0, Math.round(Number(est.calorias || 0) * factor)),
    proteinas_g: Math.max(0, roundMacro(Number(est.proteinas_g || 0) * factor)),
    carbohidratos_g: Math.max(0, roundMacro(Number(est.carbohidratos_g || 0) * factor)),
    grasas_g: Math.max(0, roundMacro(Number(est.grasas_g || 0) * factor)),
  };
}

function foodLabel(p) {
  return String(p?.nombre || p?.name || '').trim();
}

function foldFood(text) {
  return tokenizeFood(text).join(' ');
}

function isAiCandidate(p) {
  return (
    p?.origen === 'estimacion_ia' ||
    p?.fuente === 'ia' ||
    p?.categoria === 'estimacion' ||
    p?.accept_ai === true
  );
}

function uniqueFoodOptions(labels) {
  const seen = new Set();
  const out = [];
  for (const raw of labels) {
    const label = String(raw || '').trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length >= 5) break;
  }
  return out;
}

function buildMealDraft({ items, index, tipo_comida, itemDraft, registeredResults = [] }) {
  const mergedItems = items.map((it, idx) => {
    if (idx < index) {
      const snap = registeredResults[idx];
      return {
        ...it,
        _registered: true,
        _registered_nombre: snap?.nombre || it.alimento,
        _registered_gramos: snap?.gramos,
      };
    }
    if (idx === index) return { ...it, ...(itemDraft || {}) };
    return it;
  });
  return {
    ...(itemDraft || {}),
    tipo_comida,
    items: mergedItems,
    _meal_index: index,
    meal_batch_confirmed: true,
  };
}

function mealSummaryParts(items, registered) {
  return items.map((it, idx) => {
    const live = registered.find((r) => foldFood(r.query || r.nombre) === foldFood(it.alimento));
    if (live) return `${live.nombre} (${live.gramos} g)`;
    if (it._registered) {
      const g = Number(it._registered_gramos);
      return g > 0 ? `${it._registered_nombre || it.alimento} (${g} g)` : it._registered_nombre || it.alimento;
    }
    return null;
  }).filter(Boolean);
}

function formatMealPreviewLabel(item) {
  const n = Number(item.cantidad);
  const unit = String(item.unidad || 'g');
  if (unit === 'ud') return `${item.alimento} (${n} ud)`;
  if (unit === 'ml') return `${item.alimento} (${n} ml)`;
  try {
    const g = toGramos(n, unit);
    return `${item.alimento} (${g} g)`;
  } catch {
    return `${item.alimento} (${n} ${unit})`;
  }
}

function mealBatchPreview(items) {
  return items.map((item) => ({
    nombre: item.alimento,
    producto: formatMealPreviewLabel(item),
  }));
}

function needFoodContext(reason, question, options, extra = {}) {
  return {
    needs_context: true,
    reason,
    question,
    options: options.slice(0, 5),
    ...extra,
  };
}

function draftFromItem(item, query, extra = {}) {
  return {
    alimento: query,
    cantidad: item.cantidad,
    unidad: item.unidad,
    tipo_comida: item.tipo_comida || 'snack',
    quantity_from_user: Boolean(item.quantity_from_user),
    ...extra,
  };
}

/**
 * Pregunta siempre antes de registrar si hay varias opciones de catálogo
 * o si hace falta estimar con IA (nunca registra la IA a ciegas).
 */
async function registerOne(item, { apiFetch, dryRun }) {
  let gramos = toGramos(item.cantidad, item.unidad);
  const query = item.alimento;
  const tipoComida = item.tipo_comida || 'snack';
  const confirmed = Boolean(item.confirmed || item.accept_ai || item.alimento_catalogo_id);

  if (dryRun) {
    return {
      dry_run: true,
      query,
      nombre: query,
      gramos,
      tipo_comida: tipoComida,
      mensaje: `[simulación] Apuntaría ${query} (${gramos} g) en iGym.`,
    };
  }

  // Usuario ya eligió estimación IA en el chip anterior
  if (item.accept_ai && item._ai_estimate && Number(item._ai_estimate.calorias) > 0) {
    const est = item._ai_estimate;
    if (!item.quantity_from_user) {
      gramos = Math.min(5000, Math.max(1, Number(est.gramos_estimados) || gramos));
    }
    const scaled = scaleMacrosToGrams(est, gramos);
    const body = {
      gramos: scaled.gramos,
      tipo_comida: tipoComida,
      nombre: est.nombre || query,
      calorias: scaled.calorias,
      proteinas_g: scaled.proteinas_g,
      carbohidratos_g: scaled.carbohidratos_g,
      grasas_g: scaled.grasas_g,
    };
    return postConsumo(apiFetch, body, {
      query,
      gramos: scaled.gramos,
      tipoComida,
      fromAi: true,
      localCatalogId: null,
    });
  }

  const picked = await searchBest(apiFetch, query);
  if (picked?.ambiguous && picked.close?.length >= 2 && !confirmed) {
    return needFoodContext(
      'ambiguous_food',
      `¿Cuál de estos alimentos de iGym registro para «${query}»?`,
      uniqueFoodOptions([
        query,
        ...picked.close.map(foodLabel),
        'Cancelar',
      ]),
      {
        candidates: picked.close,
        draft: draftFromItem(item, query),
      },
    );
  }

  let best = picked?.best || null;
  const qFold = foldFood(query);
  // Tras chip: solo catálogo si coincide exactamente con lo elegido
  if (confirmed && !item.accept_ai) {
    const exact =
      (picked?.close || []).find((p) => foldFood(foodLabel(p)) === qFold) ||
      (best && foldFood(foodLabel(best)) === qFold ? best : null);
    best = exact;
  }
  const catalogId = best?.id ?? best?.alimento_catalogo_id ?? null;
  const localCatalogId =
    catalogId != null && Number.isFinite(Number(catalogId)) && Number(catalogId) > 0
      ? Number(catalogId)
      : null;

  // Catálogo solo tras confirmación explícita (chip / sí)
  if (localCatalogId != null && confirmed && !item.accept_ai) {
    return postConsumo(
      apiFetch,
      {
        gramos,
        tipo_comida: tipoComida,
        nombre: best?.nombre || query,
        alimento_catalogo_id: localCatalogId,
      },
      { query, gramos, tipoComida, fromAi: false, localCatalogId },
    );
  }

  // Macros sin id (remoto/IA en búsqueda) o sin match: reunir opciones y preguntar
  let est = null;
  if (best && isAiCandidate(best) && Number(best.calorias ?? best.energia_kcal) > 0) {
    est = {
      nombre: foodLabel(best) || query,
      gramos_estimados: Number(best.gramos_estimados) || gramos,
      calorias: Number(best.calorias ?? best.energia_kcal) || 0,
      proteinas_g: Number(best.proteinas_g ?? best.proteins) || 0,
      carbohidratos_g: Number(best.carbohidratos_g ?? best.carbs) || 0,
      grasas_g: Number(best.grasas_g ?? best.fat) || 0,
      origen: 'estimacion_ia',
    };
  } else if (!localCatalogId) {
    est = await estimateFoodViaAi(apiFetch, query);
  }

  if (!confirmed) {
    const catalogOpts = (picked?.close || [])
      .filter((p) => !isAiCandidate(p) && foodLabel(p))
      .map(foodLabel);
    const aiOpt = est
      ? `${est.nombre} · IA (~${est.gramos_estimados || gramos} g, ~${Math.round(est.calorias)} kcal)`
      : null;
    const options = uniqueFoodOptions([query, ...catalogOpts, aiOpt, 'Cancelar']);
    if (options.filter((o) => o !== 'Cancelar').length >= 1) {
      return needFoodContext(
        'ambiguous_food',
        catalogOpts.length
          ? `¿Cuál registro para «${query}»? Puedes usar el catálogo o la estimación de la IA.`
          : `No está en el catálogo. ¿Registro «${est?.nombre || query}» con macros estimados por IA?`,
        options,
        {
          candidates: picked?.close || [],
          draft: draftFromItem(item, query, {
            ai_option: aiOpt,
            _ai_estimate: est || undefined,
          }),
        },
      );
    }
    const err = new Error(
      `No encontré «${query}» en iGym y la IA no pudo estimarlo. Prueba otro nombre o créalo en la app.`,
    );
    err.code = 'ALIMENTO_NO_ENCONTRADO';
    throw err;
  }

  // Confirmado: remoto con macros o segundo paso tras elegir catálogo
  if (best && Number(best.calorias ?? best.energia_kcal) > 0) {
    if (!item.quantity_from_user && Number(best.gramos_estimados) > 0) {
      gramos = Math.min(5000, Math.max(1, Math.round(Number(best.gramos_estimados))));
    }
    const scaled =
      Number(best.gramos_estimados) > 0
        ? scaleMacrosToGrams(
            {
              gramos_estimados: best.gramos_estimados,
              calorias: best.calorias ?? best.energia_kcal,
              proteinas_g: best.proteinas_g ?? best.proteins,
              carbohidratos_g: best.carbohidratos_g ?? best.carbs,
              grasas_g: best.grasas_g ?? best.fat,
            },
            gramos,
          )
        : null;
    return postConsumo(
      apiFetch,
      {
        gramos,
        tipo_comida: tipoComida,
        nombre: best.nombre || query,
        calorias: scaled?.calorias ?? Math.round(Number(best.calorias ?? best.energia_kcal ?? 0)),
        proteinas_g: scaled?.proteinas_g ?? Number(best.proteinas_g ?? best.proteins ?? 0),
        carbohidratos_g: scaled?.carbohidratos_g ?? Number(best.carbohidratos_g ?? best.carbs ?? 0),
        grasas_g: scaled?.grasas_g ?? Number(best.grasas_g ?? best.fat ?? 0),
      },
      {
        query,
        gramos,
        tipoComida,
        fromAi: isAiCandidate(best),
        localCatalogId: null,
      },
    );
  }

  // Confirmado con las palabras del usuario pero sin producto exacto en catálogo
  if (confirmed && est && Number(est.calorias) > 0) {
    if (!item.quantity_from_user && Number(est.gramos_estimados) > 0) {
      gramos = Math.min(5000, Math.max(1, Number(est.gramos_estimados) || gramos));
    }
    const scaled = scaleMacrosToGrams(est, gramos);
    return postConsumo(
      apiFetch,
      {
        gramos: scaled.gramos,
        tipo_comida: tipoComida,
        nombre: est.nombre || query,
        calorias: scaled.calorias,
        proteinas_g: scaled.proteinas_g,
        carbohidratos_g: scaled.carbohidratos_g,
        grasas_g: scaled.grasas_g,
      },
      { query, gramos: scaled.gramos, tipoComida, fromAi: true, localCatalogId: null },
    );
  }

  const err = new Error(`No encontré «${query}» en iGym.`);
  err.code = 'ALIMENTO_NO_ENCONTRADO';
  throw err;
}

async function postConsumo(apiFetch, body, meta) {
  const created = await apiFetch('igym', '/alimentos/consumos', { method: 'POST', body });
  const id =
    created?.id ||
    created?.data?.id ||
    created?.data?.data?.id ||
    created?.consumo?.id ||
    null;
  if (!id && !created?.dry_run) {
    const err = new Error('iGym no confirmó el registro. Prueba otra vez o ábrelo y anótalo ahí.');
    err.code = 'CONSUMO_SIN_ID';
    err.data = created;
    throw err;
  }
  return {
    ...created,
    id,
    query: meta.query,
    nombre: body.nombre,
    gramos: meta.gramos,
    tipo_comida: meta.tipoComida,
    catalogId: meta.localCatalogId || created?.alimento_catalogo_id || created?.data?.alimento_catalogo_id || null,
    from_ai: Boolean(meta.fromAi),
  };
}


/**
 * @param {{ alimento?: string, cantidad?: number, unidad?: string, tipo_comida?: string, items?: object[], _userText?: string }} args
 * @param {{ apiFetch: Function, dryRun: boolean, userText?: string }} deps
 */
export async function resolveAlimentoAndRegister(args, { apiFetch, dryRun, userText } = {}) {
  const normalized = enrichConsumoFromUserText(args, userText || args._userText || '');
  if (!normalized.items.length) {
    throw new Error('Nombre de alimento demasiado corto');
  }

  if (normalized.items.length >= 2 && !normalized.meal_batch_confirmed) {
    const tipo = normalized.tipo_comida || 'snack';
    return needFoodContext(
      'meal_batch_confirm',
      `¿Apunto esto en iGym (${tipo})? Después confirmarás cada alimento en el catálogo.`,
      ['Sí, apuntar todos', 'Cancelar'],
      {
        draft: {
          tipo_comida: tipo,
          items: normalized.items,
        },
        _gara: { items: mealBatchPreview(normalized.items) },
      },
    );
  }

  const registered = [];
  const failures = [];
  for (let i = 0; i < normalized.items.length; i++) {
    const item = normalized.items[i];
    if (item._registered) continue;
    try {
      const one = await registerOne(item, { apiFetch, dryRun });
      if (one?.needs_context) {
        return {
          ...one,
          draft: buildMealDraft({
            items: normalized.items,
            index: i,
            tipo_comida: normalized.tipo_comida,
            itemDraft: one.draft,
            registeredResults: registered.map((r) => ({ nombre: r.nombre, gramos: r.gramos })),
          }),
        };
      }
      registered.push(one);
    } catch (err) {
      failures.push({ alimento: item.alimento, error: err });
    }
  }

  if (!registered.length) {
    throw failures[0]?.error || new Error('No pude registrar la comida en iGym.');
  }

  const tipoComida = normalized.tipo_comida;
  const parts = mealSummaryParts(normalized.items, registered);
  const failNote = failures.length
    ? `\nNo pude apuntar:\n${failures.map((f) => f.alimento).join('\n')}`
    : '';
  const simulated = registered.every((r) => r.dry_run);
  const aiNote = registered.some((r) => r.from_ai)
    ? ' (macros estimados por IA; quedan en tu catálogo de iGym)'
    : '';
  const mensaje = simulated
    ? orderedConfirm(`[simulación] Apuntaría en iGym (${tipoComida})`, parts, failNote)
    : orderedConfirm(`Lo he apuntado de verdad en iGym (${tipoComida})${aiNote}`, parts, failNote);
  const ids = registered.map((r) => r.id).filter(Boolean);
  const items = registered.map((r) => ({
    producto: `${r.nombre} (${r.gramos} g)`,
    nombre: r.nombre,
    query: r.query,
    gramos: r.gramos,
  }));

  return {
    ...(registered.length === 1 ? registered[0] : {}),
    id: ids[0] || registered[0].id || null,
    dry_run: Boolean(dryRun),
    mensaje,
    _gara: {
      id: ids[0] || null,
      ids,
      query: registered[0].query,
      alimento: registered.map((r) => r.query).join(', '),
      gramos: registered.reduce((sum, r) => sum + r.gramos, 0),
      tipo_comida: tipoComida,
      items,
    },
  };
}
