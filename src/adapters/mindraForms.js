/**
 * Paridad con formularios Mindra (Store*Request + UI).
 * Required → Gara pregunta si falta. Optional → no bloquea; invite suave al guardar.
 */
import { parseIntensityFromText } from '../intent/phrases.js';
import { inferIntimacyConsent, inferIntimacyType, parseMindraScales } from './mindraRelationship.js';

/** Escala completa Mindra (1–10), no solo pares/impares. */
const INTENSITY_OPTIONS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];

function filled(v) {
  if (v == null) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  return true;
}

function firstMissing(draft, keys) {
  for (const key of keys) {
    if (!filled(draft[key])) return key;
  }
  return null;
}

/** Emoción: emotion + intensity obligatorios; trigger/notes opcionales. */
export function checkEmotionDraft(args = {}) {
  const entries = Array.isArray(args.emotions) && args.emotions.length
    ? args.emotions
    : [{ emotion: args.emotion, intensity: args.intensity, trigger: args.trigger, notes: args.notes }];

  const normalized = entries
    .map((entry) => {
      const emotion = String(entry.emotion || '').trim();
      if (!emotion) return null;
      let intensity =
        entry.intensity != null && entry.intensity !== '' ? Number(entry.intensity) : null;
      if (intensity == null) {
        intensity = parseIntensityFromText(
          [entry.notes, args.notes, args.descripcion].filter(Boolean).join(' '),
        );
      }
      if (intensity != null && (!Number.isFinite(intensity) || intensity < 1 || intensity > 10)) {
        intensity = null;
      }
      return {
        emotion,
        intensity,
        trigger: entry.trigger ?? args.trigger ?? null,
        notes: entry.notes ?? args.notes ?? null,
      };
    })
    .filter(Boolean);

  if (!normalized.length) {
    return ask('emotion', '¿Qué emoción quieres registrar?', ['tristeza', 'ansiedad', 'calma', 'alegría'], {
      emotions: [],
    });
  }
  if (normalized.some((e) => e.intensity == null)) {
    const names = normalized.map((e) => e.emotion);
    const question =
      names.length === 1
        ? `¿Qué intensidad le das a «${names[0]}» del 1 al 10?`
        : `¿Qué intensidad (1-10) para ${names.join(', ')}?`;
    return ask('intensity', question, INTENSITY_OPTIONS, { emotions: normalized });
  }
  return { ok: true, draft: { emotions: normalized }, optionalInvite: optionalInviteEmotion(normalized) };
}

function optionalInviteEmotion(entries) {
  const missing = [];
  if (entries.every((e) => !filled(e.trigger))) missing.push('desencadenante');
  if (entries.every((e) => !filled(e.notes))) missing.push('una nota');
  if (!missing.length) return null;
  return `Si quieres, dime también ${missing.join(' o ')}.`;
}

/** Nota: title + content obligatorios. */
export function checkNoteDraft(args = {}) {
  const draft = {
    title: String(args.title || '').trim(),
    content: String(args.content || args.descripcion || '').trim(),
    tag: args.tag ?? null,
  };
  // «nota: foo» → content; título corto desde primeras palabras
  if (!draft.title && draft.content) {
    draft.title = draft.content.slice(0, 60).trim();
  }
  if (!draft.title) {
    return ask('title', '¿Qué título le pongo a la nota en Mindra?', null, draft);
  }
  if (!draft.content) {
    return ask('content', '¿Qué contenido quieres guardar en la nota?', null, draft);
  }
  return { ok: true, draft };
}

/** Pensamiento: situation, automatic_thought, emotion, intensity obligatorios. */
export function checkThoughtDraft(args = {}) {
  const thought = String(args.automatic_thought || args.descripcion || '').trim();
  const draft = {
    situation: String(args.situation || '').trim() || null,
    automatic_thought: thought || null,
    emotion: String(args.emotion || '').trim() || null,
    intensity:
      args.intensity != null && args.intensity !== ''
        ? Number(args.intensity)
        : parseIntensityFromText([thought, args.descripcion, args.notes].filter(Boolean).join(' ')),
    evidence_for: args.evidence_for || null,
    evidence_against: args.evidence_against || null,
    alternative_thought: args.alternative_thought || null,
    outcome: args.outcome || null,
  };
  if (draft.intensity != null && (draft.intensity < 0 || draft.intensity > 10)) draft.intensity = null;

  if (!draft.automatic_thought) {
    return ask('automatic_thought', '¿Cuál es el pensamiento automático que quieres registrar?', null, draft);
  }
  if (!draft.situation) {
    return ask(
      'situation',
      '¿En qué situación apareció ese pensamiento?',
      null,
      draft,
    );
  }
  if (!draft.emotion) {
    return ask('emotion', '¿Qué emoción te genera? (tristeza, ansiedad, enfado…)', [
      'tristeza',
      'ansiedad',
      'enfado',
      'miedo',
    ], draft);
  }
  if (draft.intensity == null) {
    return ask('intensity', '¿Qué intensidad le das del 1 al 10?', INTENSITY_OPTIONS, draft);
  }
  return {
    ok: true,
    draft,
    optionalInvite:
      !draft.evidence_for && !draft.evidence_against && !draft.alternative_thought
        ? 'Si quieres, luego podemos añadir evidencia a favor/en contra o un pensamiento alternativo.'
        : null,
  };
}

/** Diario pareja: solo title obligatorio. */
export function checkCoupleTaskDraft(args = {}) {
  const title = String(
    args.title ||
      stripPrefix(args.descripcion, [
        /^momento de pareja\s*/i,
        /^diario de pareja\s*/i,
        /^tarea de pareja\s*/i,
      ]) ||
      '',
  ).trim();
  const draft = {
    title,
    what_i_did_for_partner: args.what_i_did_for_partner || null,
    what_partner_did_for_me: args.what_partner_did_for_me || null,
    what_i_need: args.what_i_need || null,
    my_emotions_after: args.my_emotions_after || null,
    partner_emotions_perceived: args.partner_emotions_perceived || null,
    connection_level: args.connection_level != null ? Number(args.connection_level) : null,
    satisfaction_level: args.satisfaction_level != null ? Number(args.satisfaction_level) : null,
  };
  if (!draft.title) {
    return ask('title', '¿Cómo titularías este momento de pareja?', null, draft);
  }
  const hasExtra =
    filled(draft.what_i_did_for_partner) ||
    filled(draft.what_partner_did_for_me) ||
    filled(draft.what_i_need) ||
    filled(draft.my_emotions_after) ||
    draft.connection_level != null;
  return {
    ok: true,
    draft,
    optionalInvite: hasExtra
      ? null
      : 'Si quieres, puedo añadir qué hiciste, qué necesitas o el nivel de conexión (0-10).',
  };
}

/** Plan pareja: title + behavior obligatorios. Resto con defaults UI Mindra. */
export function checkCouplePlanDraft(args = {}) {
  const title = String(
    args.title ||
      stripPrefix(args.descripcion, [/^plan(es)? de pareja\s*/i, /^nuevo plan\s*/i]) ||
      '',
  ).trim();
  const behavior = String(args.behavior || title || '').trim();
  const draft = {
    title,
    behavior,
    intention: args.intention || 'connect',
    need_covered: args.need_covered || 'closeness',
    ritual_type: args.ritual_type || 'one_time',
    status: args.status || 'proposed',
    proposed_by: args.proposed_by || 'me',
    success_criteria: args.success_criteria || null,
    risks: args.risks || null,
    plan_b: args.plan_b || null,
    love_language: args.love_language || null,
    scheduled_for: args.scheduled_for || null,
    commitment_level: args.commitment_level != null ? Number(args.commitment_level) : 7,
  };
  if (!draft.title) {
    return ask('title', '¿Qué título le damos al plan de pareja?', null, draft);
  }
  // Misma frase en chat → título y conducta (como rellenar ambos campos en Mindra)
  if (!draft.behavior) draft.behavior = draft.title;
  return {
    ok: true,
    draft,
    optionalInvite:
      !args.behavior && !draft.success_criteria && !draft.risks
        ? 'Si quieres, afina la conducta concreta o dime criterio de éxito / riesgos.'
        : null,
  };
}

/** Intimidad: intimacy_type + consent obligatorios. Escalas opcionales (UI default 5, API nullable). */
export function checkIntimacyDraft(args = {}) {
  const text = args.descripcion || args.notes || '';
  const scales = parseMindraScales(text);
  const draft = {
    intimacy_type: args.intimacy_type || inferIntimacyType(text) || null,
    consent: args.consent || inferIntimacyConsent(text) || null,
    initiative: args.initiative || 'mutual',
    limits_respected: args.limits_respected || null,
    desire_self: args.desire_self != null ? Number(args.desire_self) : scales.desire_self ?? null,
    desire_partner_perceived:
      args.desire_partner_perceived != null
        ? Number(args.desire_partner_perceived)
        : scales.desire_partner_perceived ?? null,
    presence: args.presence != null ? Number(args.presence) : scales.presence ?? null,
    satisfaction: args.satisfaction != null ? Number(args.satisfaction) : scales.satisfaction ?? null,
    what_helped: args.what_helped || null,
    what_hindered: args.what_hindered || null,
    aftercare_note: args.aftercare_note || null,
    emotion_after: args.emotion_after || null,
    notes: args.notes || text || null,
    is_private: args.is_private == null ? true : Boolean(args.is_private),
    occurred_at: args.occurred_at || null,
  };
  // No inventar consent=yes: si no hay señal, preguntar
  if (!draft.intimacy_type) {
    return ask('intimacy_type', '¿Qué tipo de intimidad? Emocional, física, sexual o mixta.', [
      'emocional',
      'física',
      'sexual',
      'mixta',
    ], draft);
  }
  if (!draft.consent) {
    return ask(
      'consent',
      '¿Hubo consentimiento claro? (sí / ambiguo / no hubo / me sentí presionado/a)',
      ['sí', 'ambiguo', 'no hubo', 'presionado/a'],
      draft,
    );
  }
  if (!draft.limits_respected) {
    draft.limits_respected = draft.consent === 'pressured' ? 'no' : 'yes';
  }
  return {
    ok: true,
    draft,
    optionalInvite:
      draft.presence == null && draft.satisfaction == null
        ? 'Si quieres, dime presencia o satisfacción del 0 al 10.'
        : null,
  };
}

function ask(awaitField, question, options, draft) {
  return {
    ok: false,
    needs_context: true,
    reason: `missing_${awaitField}`,
    await: awaitField,
    question,
    options: options || undefined,
    draft,
  };
}

function stripPrefix(text, patterns) {
  let t = String(text || '').trim();
  for (const re of patterns) t = t.replace(re, '').trim();
  return t.replace(/^[:\-–—]\s*/, '').trim();
}

/**
 * Fusiona la respuesta del usuario en el draft pendiente.
 * @returns {{ arguments: object, done: boolean } | null}
 */
export function mergeMindraPendingReply(pending, userText) {
  if (!pending?.await || !pending.arguments) return null;
  const field = pending.await;
  const text = String(userText || '').trim();
  if (!text) return null;

  const draft = { ...pending.arguments };

  if (field === 'intensity') {
    const n = parseIntensityFromText(text);
    if (n == null) return { arguments: draft, done: false, hint: 'Dime un número del 1 al 10.' };
    if (Array.isArray(draft.emotions)) {
      draft.emotions = draft.emotions.map((e) => ({ ...e, intensity: e.intensity ?? n }));
    } else {
      draft.intensity = n;
    }
    return { arguments: draft, done: true };
  }

  if (field === 'consent') {
    const t = text.toLowerCase().normalize('NFC');
    let consent = null;
    if (/presion|obligad|forzad/.test(t)) consent = 'pressured';
    else if (/ambigu/.test(t)) consent = 'ambiguous';
    else if (/^(no\b|ningun|no hubo)/.test(t) || /\bno hubo\b/.test(t)) consent = 'none';
    else if (/^(s[ií]|si)\b/.test(t) || /explicito|claro|mutuo|de acuerdo/.test(t)) consent = 'yes';
    // «sí» solo (í no es \w → \b falla): aceptar respuesta corta
    else if (/^s[ií]$/.test(t) || t === 'si') consent = 'yes';
    if (!consent) return { arguments: draft, done: false, hint: 'Elige: sí, ambiguo, no hubo o presionado/a.' };
    draft.consent = consent;
    return { arguments: draft, done: true };
  }

  if (field === 'intimacy_type') {
    const t = text.toLowerCase();
    let type = null;
    if (/mixt/.test(t)) type = 'mixed';
    else if (/sexual|sexo/.test(t)) type = 'sexual';
    else if (/fisic|física|abrazo|caricia/.test(t)) type = 'physical';
    else if (/emocional|charla|vulnerab/.test(t)) type = 'emotional';
    if (!type) return { arguments: draft, done: false, hint: 'Di: emocional, física, sexual o mixta.' };
    draft.intimacy_type = type;
    return { arguments: draft, done: true };
  }

  if (field === 'emotion' && Array.isArray(draft.emotions) && !draft.emotions.length) {
    draft.emotions = [{ emotion: text }];
    return { arguments: draft, done: true };
  }

  // Campos de texto libre
  if (
    /^(s[ií]|si|ok|vale|no|nop|cancelar|cancela)$/i.test(text) ||
    text.length < 2
  ) {
    return {
      arguments: draft,
      done: false,
      hint: 'Necesito el dato concreto (no solo un sí/no).',
    };
  }
  draft[field] = text;
  return { arguments: draft, done: true };
}

export function needsContextFromCheck(check, toolName) {
  if (check.ok) return null;
  return {
    needs_context: true,
    reason: check.reason,
    question: check.question,
    options: check.options,
    draft: check.draft,
    await: check.await,
    toolName,
  };
}

export function withOptionalInvite(mensaje, check) {
  if (!check?.optionalInvite) return mensaje;
  return `${mensaje} ${check.optionalInvite}`;
}

export { firstMissing };
