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
    ];
  }
  if (Array.isArray(data.productos)) return data.productos;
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
  if (/desayuno/.test(t)) return 'desayuno';
  if (/almuerzo|\bcomida\b/.test(t)) return 'almuerzo';
  if (/merienda/.test(t)) return 'merienda';
  if (/cena/.test(t)) return 'cena';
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
  if (/\b(pan|bocadillo|sandwich|tostada)\b/.test(t)) {
    return { cantidad: 1, unidad: 'ud' };
  }
  if (/\bmiel\b/.test(t)) return { cantidad: 15, unidad: 'g' };
  if (/\bqueso\b/.test(t)) return { cantidad: 60, unidad: 'g' };
  if (/\b(huevo|huevos)\b/.test(t)) return { cantidad: 2, unidad: 'ud' };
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
      /^(he comido|me he comido|desayun[eé]|com[ií]|cen[eé]|almorc[eé])\s+/i,
      '',
    )
    .replace(/\s+(al |en el |para (el |la )?|de )?(desayuno|almuerzo|comida|cena|merienda|snack)\.?$/i, '')
    .trim();
}

function splitFillings(text) {
  return String(text || '')
    .split(/\s+y\s+|,\s*(?:y\s+)?/i)
    .map((part) => stripArticle(part))
    .filter((part) => tokenizeFood(part).length > 0);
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
  let foods = sandwich;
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
  const unidad = item.unidad || fallback.unidad;
  return {
    alimento,
    cantidad: Number.isFinite(cantidad) && cantidad > 0 ? cantidad : fallback.cantidad,
    unidad,
    tipo_comida: item.tipo_comida || tipoComida,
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
  if (fromUser.length > items.length) items = fromUser;
  if (fromSingle.length > items.length) items = fromSingle;
  if (!items.length && args.alimento) {
    items = [withDefaults({ alimento: args.alimento, cantidad: args.cantidad, unidad: args.unidad }, tipo)];
  }

  return { tipo_comida: tipo, items };
}

async function searchBest(apiFetch, query) {
  const search = await apiFetch('igym', `/alimentos/buscar?q=${encodeURIComponent(query)}`);
  let picked = pickBestAlimento(search, query);
  if (picked.ambiguous) return picked;
  if (picked.best) return picked;
  const tokens = tokenizeFood(query);
  if (tokens.length > 1) {
    const generic = tokens[0];
    const again = await apiFetch('igym', `/alimentos/buscar?q=${encodeURIComponent(generic)}`);
    picked = pickBestAlimento(again, generic);
  }
  return picked;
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

async function registerOne(item, { apiFetch, dryRun }) {
  const gramos = toGramos(item.cantidad, item.unidad);
  const query = item.alimento;
  const tipoComida = item.tipo_comida || 'snack';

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

  const picked = await searchBest(apiFetch, query);
  if (picked?.ambiguous && picked.close?.length >= 2) {
    return needFoodContext(
      'ambiguous_food',
      `¿Cuál de estos alimentos de iGym es «${query}»?`,
      picked.close.map((p) => p.nombre || p.name).filter(Boolean),
      {
        candidates: picked.close,
        draft: {
          alimento: query,
          cantidad: item.cantidad,
          unidad: item.unidad,
          tipo_comida: tipoComida,
        },
      },
    );
  }
  const best = picked?.best || null;
  /** @type {Record<string, unknown>} */
  const body = {
    gramos,
    tipo_comida: tipoComida,
    nombre: best?.nombre || query,
  };

  const catalogId = best?.id ?? best?.alimento_catalogo_id ?? null;
  const localCatalogId =
    catalogId != null && Number.isFinite(Number(catalogId)) && Number(catalogId) > 0
      ? Number(catalogId)
      : null;

  if (localCatalogId != null) {
    body.alimento_catalogo_id = localCatalogId;
  } else if (best) {
    body.calorias = Math.round(Number(best.calorias ?? best.energia_kcal ?? 0));
    body.proteinas_g = Number(best.proteinas_g ?? best.proteins ?? 0);
    body.carbohidratos_g = Number(best.carbohidratos_g ?? best.carbs ?? 0);
    body.grasas_g = Number(best.grasas_g ?? best.fat ?? 0);
    if (!body.calorias) {
      const err = new Error(
        `Encontré «${best.nombre || query}» pero sin macros ni id de catálogo. Elige el alimento en iGym.`,
      );
      err.code = 'ALIMENTO_SIN_MACROS';
      err.candidato = best;
      throw err;
    }
  } else {
    const options = (picked?.close || [])
      .map((p) => p.nombre || p.name)
      .filter(Boolean)
      .slice(0, 4);
    if (options.length >= 2) {
      return needFoodContext(
        'ambiguous_food',
        `No tengo un match claro para «${query}». ¿Cuál es?`,
        [...options, 'Cancelar'],
        {
          draft: {
            alimento: query,
            cantidad: item.cantidad,
            unidad: item.unidad,
            tipo_comida: tipoComida,
          },
        },
      );
    }
    const err = new Error(`No encontré «${query}» en el catálogo de iGym.`);
    err.code = 'ALIMENTO_NO_ENCONTRADO';
    throw err;
  }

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
    query,
    nombre: body.nombre,
    gramos,
    tipo_comida: tipoComida,
    catalogId: localCatalogId,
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

  const registered = [];
  const failures = [];
  for (const item of normalized.items) {
    try {
      const one = await registerOne(item, { apiFetch, dryRun });
      if (one?.needs_context) {
        if (!registered.length) return one;
        break;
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
  const parts = registered.map((r) => `${r.nombre} (${r.gramos} g)`);
  const failNote = failures.length
    ? `\nNo pude apuntar:\n${failures.map((f) => f.alimento).join('\n')}`
    : '';
  const simulated = registered.every((r) => r.dry_run);
  const mensaje = simulated
    ? orderedConfirm(`[simulación] Apuntaría en iGym (${tipoComida})`, parts, failNote)
    : orderedConfirm(`Lo he apuntado de verdad en iGym (${tipoComida})`, parts, failNote);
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
