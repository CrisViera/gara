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
  out = applyFixes(out, APP_FIXES);
  return out.replace(/\s+/g, ' ').trim();
}
