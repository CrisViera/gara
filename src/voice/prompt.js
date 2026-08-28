/**
 * Prompt inicial para Whisper: sesga vocabulario y estilo del ecosistema Gara.
 * Whisper usa las últimas ~224 tokens como contexto léxico, no instrucciones.
 */
export const DEFAULT_WHISPER_PROMPT =
  'Transcripción en español castellano. Usuario hablando con Gara, asistente personal. ' +
  'Apps: Gara, Mindra, iGym, QueFalta, Questly, Musametrica, MediaTools. ' +
  'Ejemplos: añade leche a QueFalta, registra mi entrenamiento en iGym, ' +
  'anota cómo me siento en Mindra, crea una tarea en Questly.';

const APP_LABELS = {
  mindra: 'Mindra',
  igym: 'iGym',
  quefalta: 'QueFalta',
  questly: 'Questly',
  musametrica: 'Musametrica',
  mediatools: 'MediaTools',
};

export function buildWhisperPrompt(extra = '', linkedApps = []) {
  const custom = String(extra || '').trim();
  if (custom) return custom.slice(0, 800);

  const apps = ['Gara'];
  for (const key of linkedApps || []) {
    const label = APP_LABELS[key];
    if (label && !apps.includes(label)) apps.push(label);
  }
  if (apps.length <= 1) apps.push(...Object.values(APP_LABELS));

  return (
    `Transcripción en español castellano. Usuario hablando con Gara. Apps: ${apps.join(', ')}. ` +
    'Ejemplos: añade leche a QueFalta, registra mi entrenamiento en iGym, anota en Mindra.'
  ).slice(0, 800);
}
