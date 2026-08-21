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

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9áéíóúñ\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !['de', 'del', 'con', 'para', 'una', 'uno'].includes(t));
}

/**
 * Puntúa candidatos de /ejercicios?buscar=…
 */
export function pickBestEjercicio(searchPayload, query) {
  const ejercicios = unwrapList(searchPayload);
  if (!ejercicios.length) return { best: null, close: [] };

  const q = String(query || '').toLowerCase().trim();
  const qTokens = tokenize(q);

  const scored = ejercicios.map((p, index) => {
    const nombre = String(p.nombre || p.name || '').toLowerCase();
    const nombreNorm = tokenize(nombre).join(' ');
    let score = 0;
    if (nombre === q) score += 100;
    if (nombre.startsWith(q) || q.startsWith(nombre)) score += 50;
    if (nombre.includes(q) || q.includes(nombre)) score += 40;
    const hits = qTokens.filter((t) => nombreNorm.includes(t) || nombre.includes(t)).length;
    score += hits * 18;
    if (hits === qTokens.length && qTokens.length >= 2) score += 25;
    score -= index;
    return { p, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  const second = scored[1];
  const close = scored.filter((s) => s.score >= 30).slice(0, 5);

  const ambiguous =
    Boolean(second) && second.score >= 30 && best.score - second.score < 12;

  return {
    best: best?.score >= 25 ? best.p : null,
    close: close.map((s) => s.p),
    ambiguous,
    score: best?.score ?? 0,
  };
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

  const repsMatch =
    lower.match(/(\d+)\s*(?:reps?|repeticiones)/) || lower.match(/(\d+)\s*[x×]\s*\d+/);
  const pesoMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilos?)/);
  const serieMatch = lower.match(/serie\s*(?:n(?:u|ú)mero\s*)?(\d+)\b/);

  let ejercicio = raw
    .replace(/registra(r)?/gi, '')
    .replace(/apunta(r)?/gi, '')
    .replace(/una?\s+serie(\s+de)?/gi, '')
    .replace(/\d+\s*(reps?|repeticiones)/gi, '')
    .replace(/con\s+\d+(?:[.,]\d+)?\s*(kg|kilos?)/gi, '')
    .replace(/\d+(?:[.,]\d+)?\s*(kg|kilos?)/gi, '')
    .replace(/serie\s*(n(?:u|ú)mero\s*)?\d+/gi, '')
    .replace(/\b(de|del|con|en|por|el|la|los|las|un|una)\b/gi, ' ')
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
 *   ejercicio: string,
 *   repeticiones: number,
 *   peso_kg?: number,
 *   numero_serie?: number,
 *   ejercicio_id?: number,
 *   start_if_needed?: boolean,
 * }} args
 */
export async function resolveSerieAndRegister(args, { apiFetch, dryRun }) {
  const query = String(args.ejercicio || '').trim();
  const repeticiones = Number(args.repeticiones);
  const peso = args.peso_kg == null || args.peso_kg === '' ? null : Number(args.peso_kg);

  if (query.length < 2 && !args.ejercicio_id) {
    return needContext('missing_exercise', '¿De qué ejercicio es la serie?', [
      'Press banca',
      'Sentadilla',
      'Peso muerto',
      'Dominadas',
    ]);
  }
  if (!Number.isFinite(repeticiones) || repeticiones < 1 || repeticiones > 100) {
    return needContext(
      'missing_reps',
      `¿Cuántas repeticiones hiciste de ${query || 'ese ejercicio'}?`,
      ['6', '8', '10', '12'],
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
    const search = await apiFetch('igym', `/ejercicios?buscar=${encodeURIComponent(query)}`);
    const picked = pickBestEjercicio(search, query);
    if (picked.ambiguous && picked.close.length >= 2) {
      return needContext(
        'ambiguous_exercise',
        `Estás entrenando. ¿Cuál de estos ejercicios de iGym es «${query}»?`,
        picked.close.map((e) => e.nombre).filter(Boolean),
        { candidates: picked.close, draft: { query, repeticiones, peso_kg: peso } },
      );
    }
    if (!picked.best) {
      return needContext(
        'exercise_not_found',
        `No encontré «${query}» en iGym. ¿Cómo se llama el ejercicio en el catálogo?`,
        ['Press banca', 'Press inclinado', 'Aperturas', 'Cancelar'],
        { draft: { query, repeticiones, peso_kg: peso } },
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
