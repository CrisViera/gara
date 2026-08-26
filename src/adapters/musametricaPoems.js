import { tokenize } from './igymSerie.js';
import { foldText } from '../intent/phrases.js';
import { compactListMessage } from '../present/format.js';

export const POEM_CATEGORIES = ['romance', 'soneto', 'oda', 'elegia', 'libre'];

export function inferPoemCategory(text) {
  const t = foldText(text);
  if (/soneto/.test(t)) return 'soneto';
  if (/romance/.test(t)) return 'romance';
  if (/\boda\b/.test(t)) return 'oda';
  if (/elegia/.test(t)) return 'elegia';
  if (/\blibre\b/.test(t)) return 'libre';
  return null;
}

export function unwrapPoems(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.poems)) return payload.poems;
  return [];
}

function poemTitle(poem) {
  return String(poem?.title || poem?.titulo || '').trim();
}

function tokenHits(queryTokens, nameTokens) {
  return queryTokens.filter((q) => nameTokens.some((n) => n === q || n.startsWith(q) || q.startsWith(n)))
    .length;
}

export function pickBestPoem(poems, query) {
  const list = unwrapPoems(poems);
  const qTokens = tokenize(query);
  const qNorm = qTokens.join(' ');
  if (!list.length || !qTokens.length) return { best: null, close: [], ambiguous: false };

  const scored = list.map((poem, index) => {
    const title = poemTitle(poem);
    const nTokens = tokenize(title);
    const nNorm = nTokens.join(' ');
    const hits = tokenHits(qTokens, nTokens);
    let score = hits * 24;
    if (nNorm === qNorm) score += 120;
    if (nNorm.includes(qNorm) || qNorm.includes(nNorm)) score += 40;
    if (hits === qTokens.length) score += qTokens.length >= 2 ? 50 : 22;
    score -= Math.max(0, nTokens.length - hits) * 2;
    score -= index * 0.05;
    return { poem, score, hits };
  });
  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  const allTokens = best && best.hits === qTokens.length;
  const fullHits = scored.filter((s) => s.hits === qTokens.length && s.hits > 0);
  const ambiguous = fullHits.length >= 2;
  const closeSource = ambiguous
    ? fullHits.slice(0, 5)
    : scored.filter((s) => s.score >= 18 || s.hits >= 1).slice(0, 5);

  return {
    best: !ambiguous && (allTokens || (best?.score ?? 0) >= 24) ? best.poem : null,
    close: closeSource.map((s) => s.poem),
    ambiguous,
  };
}

export function summarizePoems(list, category) {
  if (!list.length) {
    return category
      ? `No hay poemas de ${category} en MusaMetrica.`
      : 'No hay poemas recientes en MusaMetrica.';
  }
  const label = category ? `Poemas (${category}) en MusaMetrica` : 'Poemas recientes en MusaMetrica';
  return compactListMessage(
    label,
    list.map((p) => `${poemTitle(p) || 'Sin título'} (${p.category})`),
    { max: 5 },
  );
}

export function formatPoem(poem) {
  if (!poem) return 'No he encontrado ese poema en MusaMetrica.';
  const title = poemTitle(poem) || 'Sin título';
  const content = String(poem.content || '').trim();
  if (!content) {
    return `«${title}» está creado en MusaMetrica, pero aún no tiene texto.`;
  }
  return `«${title}» (${poem.category || 'libre'}):\n\n${content}`;
}

export async function loadPoems(apiFetch, { category, limit = 10 } = {}) {
  if (category && POEM_CATEGORIES.includes(category)) {
    return unwrapPoems(await apiFetch('musametrica', `/poems?category=${encodeURIComponent(category)}`));
  }
  return unwrapPoems(await apiFetch('musametrica', `/poems/recent?limit=${limit}`));
}

export async function loadAllPoems(apiFetch) {
  const recent = unwrapPoems(await apiFetch('musametrica', '/poems/recent?limit=10'));
  const map = new Map(recent.map((p) => [p.id, p]));
  for (const category of POEM_CATEGORIES) {
    const rows = unwrapPoems(await apiFetch('musametrica', `/poems?category=${category}`));
    for (const poem of rows) map.set(poem.id, poem);
  }
  return [...map.values()];
}

export async function resolvePoem(args, { apiFetch, dryRun }) {
  const query = String(args.query || args.title || '').trim();
  const category = args.category && POEM_CATEGORIES.includes(args.category) ? args.category : null;
  if (!query) {
    return { mensaje: 'Dime el título del poema que quieres leer.' };
  }
  if (dryRun) {
    return { dry_run: true, mensaje: `Leería «${query}» en MusaMetrica.` };
  }
  const list = category ? await loadPoems(apiFetch, { category }) : await loadAllPoems(apiFetch);
  const picked = pickBestPoem(list, query);
  if (picked.ambiguous || (!picked.best && picked.close.length > 1)) {
    return {
      needs_context: true,
      reason: 'ambiguous_poem',
      question: '¿Cuál de estos poemas quieres leer?',
      options: picked.close.slice(0, 5).map((p) => poemTitle(p) || `Poema #${p.id}`),
    };
  }
  if (!picked.best) {
    return { mensaje: `No he encontrado un poema que coincida con «${query}» en MusaMetrica.` };
  }
  const full =
    picked.best.content != null
      ? picked.best
      : await apiFetch('musametrica', `/poems/${picked.best.id}`);
  return {
    ...full,
    mensaje: formatPoem(full),
    poems: [full],
    _gara: { id: full.id, title: poemTitle(full) },
  };
}

const CATEGORY_HINT = {
  soneto: 'Escribe un soneto en español (14 versos, endecasílabos, rima clásica). Solo el poema, sin explicaciones.',
  romance: 'Escribe un romance en español (octosílabos, rima asonante en pares). Solo el poema.',
  oda: 'Escribe una oda breve en español. Solo el poema.',
  elegia: 'Escribe una elegía breve en español. Solo el poema.',
  libre: 'Escribe un poema de verso libre en español, 8-16 versos. Solo el poema.',
};

export async function createAndFillPoem(args, { apiFetch, dryRun, generateText }) {
  const category = POEM_CATEGORIES.includes(args.category) ? args.category : 'libre';
  const title = String(args.title || 'Sin título').trim() || 'Sin título';
  const topic = String(args.topic || args.tema || '').trim();
  let content = String(args.content || '').trim();
  if (dryRun) {
    return { dry_run: true, mensaje: `Crearía «${title}» (${category}) en MusaMetrica.` };
  }
  const created = await apiFetch('musametrica', '/poems', {
    method: 'POST',
    body: { category, title, oda_syllables: args.oda_syllables || undefined },
  });
  const id = created?.id || created?.data?.id;
  if (!content && typeof generateText === 'function') {
    content =
      (await generateText({
        system: CATEGORY_HINT[category] || CATEGORY_HINT.libre,
        user: topic
          ? `Título: ${title}. Tema: ${topic}.`
          : `Título: ${title}. Escribe el poema.`,
        maxTokens: 500,
      })) || '';
  }
  let saved = created;
  if (id && content) {
    saved = await apiFetch('musametrica', `/poems/${id}`, {
      method: 'PATCH',
      body: { title, content },
    });
  }
  const filled = Boolean(content);
  return {
    ...saved,
    mensaje: filled
      ? `He escrito «${title}» en MusaMetrica (${category}).`
      : `He creado «${title}» en MusaMetrica, pero no pude generar el texto. Ábrelo allí para escribirlo.`,
    poems: [saved],
    _gara: { id, title, filled },
  };
}
