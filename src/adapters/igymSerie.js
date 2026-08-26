/**
 * Resuelve un ejercicio + sesión activa y registra una serie en iGym.
 * Si falta contexto (no hay entrenamiento, ejercicio ambiguo), lo devuelve
 * para que Gara pregunte al usuario.
 */

export function unwrapList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.data)) return payload.data.data;
  return [];
}

const STOPWORDS = new Set([
  'de',
  'del',
  'con',
  'para',
  'una',
  'uno',
  'el',
  'la',
  'los',
  'las',
  'en',
  'un',
]);

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

function tokenHits(queryTokens, nameTokens) {
  return queryTokens.filter((q) =>
    nameTokens.some((n) => n === q || n.startsWith(q) || q.startsWith(n)),
  ).length;
}

/**
 * Puntúa candidatos ignorando mayúsculas/acentos y sin exigir el nombre exacto.
 * Si varios ejercicios cubren TODOS los tokens de la consulta (p. ej. «remo» →
 * Remo / Remo con barra / Remo en máquina), marca ambiguous para que Gara pregunte.
 */
export function pickBestEjercicio(searchPayload, query) {
  const ejercicios = unwrapList(searchPayload);
  if (!ejercicios.length) return { best: null, close: [] };

  const qTokens = tokenize(query);
  const qNorm = qTokens.join(' ');
  if (!qTokens.length) return { best: null, close: [] };

  const scored = ejercicios.map((p, index) => {
    const nombre = String(p.nombre || p.name || '');
    const nTokens = tokenize(nombre);
    const nNorm = nTokens.join(' ');
    const hits = tokenHits(qTokens, nTokens);
    let score = hits * 22;
    if (nNorm === qNorm) score += 120;
    if (nNorm.startsWith(qNorm) || qNorm.startsWith(nNorm)) score += 45;
    if (nNorm.includes(qNorm) || qNorm.includes(nNorm)) score += 35;
    if (hits === qTokens.length) score += qTokens.length >= 2 ? 50 : 20;
    score -= Math.max(0, nTokens.length - hits) * 2;
    score -= index * 0.1;
    return { p, score, hits, nNorm };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  const extra = Math.max(0, tokenize(best.p?.nombre).length - (best.hits || 0));
  const missing = Math.max(0, qTokens.length - (best.hits || 0));
  const varietySwap = missing >= 1 && extra >= 1;
  if (varietySwap) best.score -= 40;
  const allTokens = best && best.hits === qTokens.length;

  // Varios ejercicios que “contienen” la consulta completa → preguntar siempre.
  // No basta con que uno sume más puntos (p. ej. nombre exacto «Remo» vs «Remo con barra»).
  const fullHits = scored.filter((s) => s.hits === qTokens.length && s.hits > 0);
  const ambiguous = fullHits.length >= 2;

  const closeSource = ambiguous
    ? fullHits.slice(0, 5)
    : scored.filter((s) => s.score >= 20 || s.hits >= Math.min(2, qTokens.length)).slice(0, 5);

  return {
    best: !ambiguous && !varietySwap && (allTokens || (best?.score ?? 0) >= 24) ? best.p : null,
    close: closeSource.map((s) => s.p),
    ambiguous,
    score: best?.score ?? 0,
  };
}

const CATALOG_TTL_MS = 60_000;
let catalogCache = { at: 0, items: null };

async function fetchEjercicioCandidates(_query, apiFetch) {
  const now = Date.now();
  if (!catalogCache.items || now - catalogCache.at > CATALOG_TTL_MS) {
    catalogCache = {
      at: now,
      items: unwrapList(await apiFetch('igym', '/ejercicios')),
    };
  }
  return catalogCache.items || [];
}

export function findActiveEntrenamiento(listPayload) {
  const list = unwrapList(listPayload);
  const activos = list
    .filter((e) => e && !e.fin)
    .sort((a, b) => new Date(b.inicio || 0).getTime() - new Date(a.inicio || 0).getTime());
  return activos[0] || null;
}

export function nextNumeroSerie(entrenamiento, ejercicioId) {
  const series = Array.isArray(entrenamiento?.series) ? entrenamiento.series : [];
  const same = series.filter((s) => Number(s.ejercicio_id) === Number(ejercicioId));
  if (!same.length) return 1;
  const max = Math.max(...same.map((s) => Number(s.numero_serie) || 0));
  return max + 1;
}

/**
 * Extrae ejercicio, reps y kilos de un mensaje tipo
 * «registra una serie de 8 repeticiones de press inclinado con 30 kilos».
 */
export function parseSetFromText(text) {
  const raw = String(text || '').trim();
  const lower = raw.toLowerCase();
  const looksLikeSet =
    /\b(serie|series|reps?|repeticiones|press|sentadilla|dominadas?|curl|peso\s+muerto|remo|fondos?|zancadas?|entrenamiento)\b/.test(
      lower,
    ) || /\d+\s*[x×]\s*\d+/.test(lower);
  if (!looksLikeSet) return null;

  // «repeticiones» antes que «reps?» para no dejar «eticiones».
  const repsMatch =
    lower.match(/(\d+)\s*(?:repeticiones|reps?)\b/) ||
    lower.match(/(\d+)\s*[x×]\s*\d+/) ||
    lower.match(/(\d+)\s+de\s+/);
  const pesoMatch =
    lower.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilos?)\b/) ||
    lower.match(/\d+\s*[x×]\s*(\d+(?:[.,]\d+)?)/);
  const serieMatch = lower.match(/serie\s*(?:n(?:u|ú)mero\s*)?(\d+)\b/);

  let ejercicio = raw
    .replace(/reg(?:i|í)stra(?:r|me)?/gi, '')
    .replace(/apunta(?:r|me)?/gi, '')
    .replace(/\d+\s*series?(?:\s+de)?/gi, '')
    .replace(/una?\s+serie(?:\s+de)?/gi, '')
    .replace(/\d+\s*(?:repeticiones|reps?)\b/gi, '')
    .replace(/con\s+\d+(?:[.,]\d+)?\s*(?:kg|kilos?)\b/gi, '')
    .replace(/\d+(?:[.,]\d+)?\s*(?:kg|kilos?)\b/gi, '')
    .replace(/serie\s*(?:n(?:u|ú)mero\s*)?\d+/gi, '')
    .replace(/\bseries?\b/gi, ' ')
    .replace(/\b(de|del|con|en|por|el|la|los|las|un|una|me)\b/gi, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!ejercicio) ejercicio = 'ejercicio';

  return {
    ejercicio,
    repeticiones: repsMatch ? Number(repsMatch[1]) : null,
    peso_kg: pesoMatch ? Number(String(pesoMatch[1]).replace(',', '.')) : null,
    numero_serie: serieMatch ? Number(serieMatch[1]) : null,
  };
}

function setishChunk(part) {
  return (
    /\d/.test(part) &&
    /(rep|kg|x|×|press|curl|sentad|remo|fondo|zancad|peso|dominad|ejercicio|serie|inclinad|banca)/i.test(
      part,
    )
  );
}

/**
 * Varias series en un mensaje: «press 8x30 y curl 10x12» o «3 series de 8 de press con 30 kg».
 */
export function parseSetsFromText(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const times = raw.match(/(\d+)\s*series?\b/i);
  const parts = raw.split(/\s+y\s+/i);
  const chunks = parts.filter(setishChunk).length >= 2 ? parts.filter(setishChunk) : [raw];
  const parsed = chunks.map(parseSetFromText).filter((s) => s?.repeticiones && s.ejercicio && s.ejercicio !== 'ejercicio');
  if (!parsed.length) return [];
  const copies = times && parsed.length === 1 ? Math.min(8, Math.max(1, Number(times[1]))) : 1;
  if (copies > 1) {
    return Array.from({ length: copies }, () => ({ ...parsed[0], numero_serie: null }));
  }
  return parsed;
}

function needContext(reason, question, options, extra = {}) {
  return {
    needs_context: true,
    reason,
    question,
    options: options.slice(0, 5),
    ...extra,
  };
}

async function ensureEntrenamiento(args, { apiFetch }) {
  const list = await apiFetch('igym', '/entrenamientos');
  const activo = findActiveEntrenamiento(list);
  if (activo) return { entrenamiento: activo, started: false };

  if (!args.start_if_needed) {
    return {
      entrenamiento: null,
      started: false,
      missing: needContext(
        'no_active_workout',
        'Eso es una serie de entrenamiento. No veo ninguna sesión en curso en iGym. ¿Empiezo un entrenamiento libre y apunto esta serie?',
        ['Sí, empieza y apunta la serie', 'Ahora no, cancélalo'],
      ),
    };
  }

  const objetivosPayload = await apiFetch('igym', '/objetivos');
  const objetivos = unwrapList(objetivosPayload);
  const hipertrofia =
    objetivos.find((o) => String(o.slug || '').toLowerCase() === 'hipertrofia') || objetivos[0];
  if (!hipertrofia?.id) {
    const err = new Error('No pude elegir un objetivo para iniciar el entrenamiento en iGym.');
    err.code = 'SIN_OBJETIVO';
    throw err;
  }

  const created = await apiFetch('igym', '/entrenamientos', {
    method: 'POST',
    body: {
      objetivo_id: hipertrofia.id,
      tipo: 'libre',
    },
  });
  const entrenamiento = created?.data || created;
  return { entrenamiento, started: true };
}

/**
 * @param {{
 *   ejercicio?: string,
 *   repeticiones?: number,
 *   peso_kg?: number,
 *   numero_serie?: number,
 *   ejercicio_id?: number,
 *   start_if_needed?: boolean,
 *   series?: object[],
 * }} args
 */
export async function resolveSerieAndRegister(args, deps) {
  const series = Array.isArray(args.series) && args.series.length
    ? args.series
    : [{ ...args }];
  const registered = [];
  let startIfNeeded = args.start_if_needed;
  for (const set of series) {
    const one = await registerOneSerie(
      { ...set, start_if_needed: startIfNeeded },
      deps,
    );
    if (one?.needs_context) {
      if (!registered.length) return one;
      break;
    }
    registered.push(one);
    startIfNeeded = false;
  }
  if (registered.length === 1) return registered[0];
  const parts = registered.map(
    (r) =>
      `${r._gara?.ejercicio || 'ejercicio'}: ${r._gara?.repeticiones} reps${
        r._gara?.peso_kg != null ? ` · ${r._gara.peso_kg} kg` : ''
      }`,
  );
  return {
    ...registered[registered.length - 1],
    mensaje:
      parts.length === 1
        ? `Registrado en iGym: ${parts[0]}.`
        : `Registrado en iGym:\n${parts.join('\n')}`,
    _gara: {
      ...(registered[0]._gara || {}),
      series: registered.map((r) => r._gara).filter(Boolean),
      items: registered.map((r) => ({
        producto: `${r._gara?.ejercicio}: ${r._gara?.repeticiones} reps`,
      })),
    },
  };
}

async function registerOneSerie(args, { apiFetch, dryRun }) {
  const query = String(args.ejercicio || '').trim();
  const repeticiones = Number(args.repeticiones);
  const peso = args.peso_kg == null || args.peso_kg === '' ? null : Number(args.peso_kg);

  if (query.length < 2 && !args.ejercicio_id) {
    return needContext('missing_exercise', '¿De qué ejercicio es la serie?', [
      'Press banca',
      'Sentadilla',
      'Peso muerto',
      'Dominadas',
    ], {
      draft: {
        repeticiones: Number.isFinite(repeticiones) ? repeticiones : args.repeticiones,
        peso_kg: peso,
        numero_serie: args.numero_serie ?? null,
      },
    });
  }
  if (!Number.isFinite(repeticiones) || repeticiones < 1 || repeticiones > 100) {
    return needContext(
      'missing_reps',
      `¿Cuántas repeticiones hiciste de ${query || 'ese ejercicio'}?`,
      ['6', '8', '10', '12'],
      {
        draft: {
          ejercicio: query,
          peso_kg: peso,
          numero_serie: args.numero_serie ?? null,
        },
      },
    );
  }

  if (dryRun) {
    if (!args.start_if_needed) {
      return {
        ...needContext(
          'no_active_workout',
          'Eso es una serie de entrenamiento. No veo ninguna sesión en curso en iGym. ¿Empiezo un entrenamiento libre y apunto esta serie?',
          ['Sí, empieza y apunta la serie', 'Ahora no, cancélalo'],
        ),
        dry_run: true,
        draft: {
          ejercicio: query,
          repeticiones,
          peso_kg: peso,
          numero_serie: args.numero_serie ?? null,
        },
      };
    }
    return {
      dry_run: true,
      app: 'igym',
      method: 'POST',
      path: '/entrenamientos/{id}/completar-serie',
      body: {
        _resolved: {
          query,
          repeticiones,
          peso_kg: peso,
          numero_serie: args.numero_serie ?? 'auto',
          start_if_needed: true,
        },
      },
      mensaje: `Resolvería la serie de ${query}: ${repeticiones} reps${peso != null ? ` × ${peso} kg` : ''} en iGym (sesión libre si hace falta).`,
    };
  }

  let ejercicio = null;
  if (args.ejercicio_id) {
    const shown = await apiFetch('igym', `/ejercicios/${args.ejercicio_id}`);
    ejercicio = shown?.data || shown;
  } else {
    const candidates = await fetchEjercicioCandidates(query, apiFetch);
    const picked = pickBestEjercicio({ data: candidates }, query);
    if (picked.ambiguous && picked.close.length >= 2) {
      return needContext(
        'ambiguous_exercise',
        `Estás entrenando. ¿Cuál de estos ejercicios de iGym es «${query}»?`,
        picked.close.map((e) => e.nombre).filter(Boolean),
        {
          candidates: picked.close,
          draft: {
            ejercicio: query,
            repeticiones,
            peso_kg: peso,
            numero_serie: args.numero_serie ?? null,
            start_if_needed: args.start_if_needed,
          },
        },
      );
    }
    if (!picked.best) {
      const options = picked.close.map((e) => e.nombre).filter(Boolean).slice(0, 4);
      return needContext(
        'exercise_not_found',
        `No encontré un ejercicio parecido a «${query}» en iGym. ¿Cuál es?`,
        options.length ? [...options, 'Cancelar'] : ['Press banca', 'Press inclinado', 'Aperturas', 'Cancelar'],
        {
          draft: {
            ejercicio: query,
            repeticiones,
            peso_kg: peso,
            numero_serie: args.numero_serie ?? null,
            start_if_needed: args.start_if_needed,
          },
        },
      );
    }
    ejercicio = picked.best;
  }

  const { entrenamiento, started, missing } = await ensureEntrenamiento(args, { apiFetch });
  if (missing) {
    return {
      ...missing,
      draft: {
        ejercicio: query,
        ejercicio_id: ejercicio?.id ?? null,
        repeticiones,
        peso_kg: peso,
        numero_serie: args.numero_serie ?? null,
      },
    };
  }

  const numero =
    Number(args.numero_serie) > 0
      ? Number(args.numero_serie)
      : nextNumeroSerie(entrenamiento, ejercicio.id);

  const created = await apiFetch('igym', `/entrenamientos/${entrenamiento.id}/completar-serie`, {
    method: 'POST',
    body: {
      ejercicio_id: ejercicio.id,
      numero_serie: numero,
      repeticiones_realizadas: repeticiones,
      peso_usado: peso,
      completada: true,
    },
  });

  const nombreEj = ejercicio.nombre || query;
  const kgTxt = peso != null ? ` con ${peso} kg` : '';
  const sesionTxt = started
    ? ' He abierto un entrenamiento libre para poder apuntarla.'
    : '';

  return {
    ...(created || {}),
    mensaje: `Serie ${numero} de ${nombreEj}: ${repeticiones} reps${kgTxt} en iGym.${sesionTxt}`,
    _gara: {
      ejercicio_id: ejercicio.id,
      ejercicio: nombreEj,
      repeticiones,
      peso_kg: peso,
      numero_serie: numero,
      entrenamiento_id: entrenamiento.id,
      started,
    },
  };
}
