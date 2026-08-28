/**
 * Corrige errores frecuentes de Whisper en español y nombres del ecosistema Gara.
 */
const APP_FIXES = [
  [/\b(?:i[\s-]?gym|i[\s-]?jim|ai[\s-]?gym|igim|i gim)\b/gi, 'iGym'],
  [/\b(?:mind[\s-]?ra|min[\s-]?dra|mintra|minder[\s-]?a)\b/gi, 'Mindra'],
  [/\b(?:quest[\s-]?ly|quest[\s-]?li|questli)\b/gi, 'Questly'],
  [/\b(?:musa[\s-]?metrica|musametrica|musa[\s-]?métrica)\b/gi, 'Musametrica'],
  [/\b(?:media[\s-]?tools|mediatools|media[\s-]?tool)\b/gi, 'MediaTools'],
  [/\bquefalta\b/gi, 'QueFalta'],
  [/\b(?:en|a|de|desde|para)\s+que\s+falta\b/gi, (m) => m.replace(/que\s+falta/i, 'QueFalta')],
];

/** Homófonos y confusiones fonéticas frecuentes en frases cortas al hablar con un asistente. */
const PHRASE_FIXES = [
  [/\bllamar\s+a\s+un\s+gato\b/gi, 'charlar un rato'],
  [/\bllama\s+a\s+un\s+gato\b/gi, 'charlar un rato'],
  [/\bllamar\s+un\s+rato\b/gi, 'charlar un rato'],
  [/\bsharlar\s+un\s+rato\b/gi, 'charlar un rato'],
  [/\bcharlar\s+con\s+gato\b/gi, 'charlar un rato'],
  [/\bhablar\s+con\s+gato\b/gi, 'hablar un rato'],
  [/\bhablar\s+a\s+un\s+gato\b/gi, 'hablar un rato'],
  [/\bpara\s+charlar\s+un\s+rato\b/gi, 'para charlar un rato'],
  [/\bquiero\s+llamar\s+a\s+un\s+gato\b/gi, 'quiero charlar un rato'],
  [/\bvamos\s+a\s+llamar\s+a\s+un\s+gato\b/gi, 'vamos a charlar un rato'],
  [/\bhablar\s+contigo\s+un\s+rato\b/gi, 'hablar contigo un rato'],
  [/\bcharla\s+un\s+rato\b/gi, 'charlar un rato'],
  [/\bun\s+momento\s+por\s+favor\b/gi, 'un momento por favor'],
  [/\bque\s+falta\b/gi, (m, offset, full) => {
    const before = full.slice(Math.max(0, offset - 12), offset).toLowerCase();
    if (/\b(en|a|de|desde|para)\s$/.test(before)) return 'QueFalta';
    return m;
  }],
];

function applyFixes(text, rules) {
  let out = text;
  for (const [pattern, replacement] of rules) {
    out = out.replace(pattern, typeof replacement === 'function' ? replacement : replacement);
  }
  return out;
}

export function normalizeTranscript(text) {
  let out = String(text || '').trim();
  if (!out) return out;
  out = applyFixes(out, PHRASE_FIXES);
  out = applyFixes(out, APP_FIXES);
  return out.replace(/\s+/g, ' ').trim();
}
