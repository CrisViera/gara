import { foldText } from '../intent/phrases.js';

const WORD_NUMS = {
  cero: 0,
  uno: 1,
  un: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
};

const SCALE_ALIASES = {
  presencia: 'presence',
  presence: 'presence',
  deseo: 'desire_self',
  'deseo propio': 'desire_self',
  'deseo de la pareja': 'desire_partner_perceived',
  'deseo pareja': 'desire_partner_perceived',
  'deseo percibido': 'desire_partner_perceived',
  satisfaccion: 'satisfaction',
  satisfaction: 'satisfaction',
  compromiso: 'commitment_level',
};

function parseScaleToken(raw) {
  const t = String(raw || '').trim().toLowerCase();
  if (/^\d+$/.test(t)) {
    const n = Number(t);
    return n >= 0 && n <= 10 ? n : null;
  }
  return WORD_NUMS[t] ?? null;
}

/**
 * Extrae escalas 0-10 del texto («presencia 8», «deseo ocho»).
 * @param {string} text
 * @returns {Record<string, number>}
 */
export function parseMindraScales(text) {
  const t = foldText(text);
  const out = {};
  for (const [alias, field] of Object.entries(SCALE_ALIASES)) {
    const re = new RegExp(`\\b${alias.replace(/\s+/g, '\\s+')}\\s*(?:[:=]|de)?\\s*(\\d+|${Object.keys(WORD_NUMS).join('|')})\\b`, 'i');
    const m = t.match(re);
    if (m) {
      const n = parseScaleToken(m[1]);
      if (n != null) out[field] = n;
    }
  }
  return out;
}

/**
 * @param {string} text
 * @returns {'yes'|'ambiguous'|'none'|'pressured'|null}
 */
export function inferIntimacyConsent(text) {
  const t = foldText(text);
  if (
    /presionad|obligad|forzad|sin querer|no quise|me senti presionad|me oblig|coaccion|violencia|miedo a decir no/.test(
      t,
    )
  ) {
    return 'pressured';
  }
  if (/ambiguo|no estaba seguro|no estaba segura|dudaba|no quedo claro/.test(t)) {
    return 'ambiguous';
  }
  if (/\bno hubo\b|\bninguna\b|\bninguno\b/.test(t) && /sexo|acto|intim|sexual/.test(t)) {
    return 'none';
  }
  if (/consentimiento claro|consenti|quise|mutuo|de acuerdo/.test(t)) {
    return 'yes';
  }
  return null;
}

/**
 * @param {string} text
 * @returns {'emotional'|'physical'|'sexual'|'mixed'|null}
 */
export function inferIntimacyType(text) {
  const t = foldText(text);
  if (/mixt|emocional y fisic|emocional y sexual/.test(t)) return 'mixed';
  if (/sexual|sexo|coito/.test(t)) return 'sexual';
  if (/abrazo|fisic|caricia|beso|tacto/.test(t)) return 'physical';
  if (/emocional|charla intima|vulnerabilidad|conexion/.test(t)) return 'emotional';
  return null;
}

function titleNeedle(title, descripcion, prefixes) {
  let raw = String(title || '').trim();
  if (!raw && descripcion) {
    raw = String(descripcion).trim();
    for (const re of prefixes) raw = raw.replace(re, '').trim();
    raw = raw.replace(/^[:\-–—]\s*/, '').trim();
  }
  const folded = foldText(raw);
  const stop = new Set([
    'marca',
    'marcar',
    'hecho',
    'hecha',
    'completado',
    'completada',
    'revisa',
    'revision',
    'aplaza',
    'aplazar',
    'plan',
    'planes',
    'pareja',
    'de',
    'el',
    'la',
    'los',
    'las',
  ]);
  const tokens = folded.split(/\s+/).filter((w) => w.length > 2 && !stop.has(w));
  return tokens.join(' ');
}

/**
 * @param {object[]} list
 * @param {{ plan_id?: number, title?: string, descripcion?: string }} args
 * @returns {{ plan?: object, ambiguous?: object[], mensaje?: string }}
 */
export function resolveCouplePlan(list, args) {
  if (!list.length) {
    return { mensaje: 'No hay planes de pareja en Mindra.' };
  }

  if (args.plan_id != null) {
    const plan = list.find((p) => Number(p.id) === Number(args.plan_id));
    if (!plan) return { mensaje: `No encuentro el plan #${args.plan_id}.` };
    return { plan };
  }

  const needle = titleNeedle(args.title, args.descripcion, [
    /^plan de pareja\s*/i,
    /^planes de pareja\s*/i,
    /^marca\s+(hecho|completado)\s+(el\s+)?(plan(\s+de\s+pareja)?\s*)?/i,
    /^revisa(r)?\s+(el\s+)?(plan(\s+de\s+pareja)?\s*)?/i,
    /^aplaza(r)?\s+(el\s+)?(plan(\s+de\s+pareja)?\s*)?/i,
  ]);

  if (needle.length >= 3) {
    const needleTokens = needle.split(/\s+/).filter(Boolean);
    const matches = list.filter((p) => {
      const title = foldText(p.title || '');
      if (title.includes(needle) || needle.includes(title)) return true;
      return needleTokens.length > 0 && needleTokens.every((tok) => title.includes(tok));
    });
    if (matches.length === 1) return { plan: matches[0] };
    if (matches.length > 1) {
      return {
        ambiguous: matches,
        mensaje: `Hay varios planes que encajan («${needle}»). Dime cuál: ${matches.map((p) => p.title).join(', ')}.`,
      };
    }
  }

  const pending = list.filter((p) => ['proposed', 'accepted', 'postponed'].includes(p.status));
  if (pending.length === 1) return { plan: pending[0] };
  if (pending.length > 1) {
    return {
      ambiguous: pending,
      mensaje: `Tienes ${pending.length} planes pendientes. Dime cuál: ${pending.map((p) => p.title).join(', ')}.`,
    };
  }

  if (list.length === 1) return { plan: list[0] };

  return {
    mensaje: `Hay ${list.length} planes. Dime el título o el número del que quieres tocar.`,
  };
}

/**
 * @param {object[]} list
 * @param {{ entry_id?: number, title?: string, descripcion?: string }} args
 */
export function resolveIntimacyEntry(list, args) {
  if (!list.length) return { mensaje: 'No hay registros de intimidad en Mindra.' };
  if (args.entry_id != null) {
    const entry = list.find((e) => Number(e.id) === Number(args.entry_id));
    if (!entry) return { mensaje: `No encuentro el registro #${args.entry_id}.` };
    return { entry };
  }
  if (list.length === 1) return { entry: list[0] };
  return {
    mensaje: `Hay ${list.length} registros. Indica cuál quieres borrar o actualizar (por fecha o detalle).`,
  };
}
