/**
 * Prompt inicial para Whisper: sesga vocabulario y estilo del ecosistema Gara.
 * Whisper usa sobre todo los últimos ~224 tokens como contexto léxico.
 */
export const DEFAULT_WHISPER_PROMPT =
  'Transcripción en español castellano. Usuario hablando con Gara, asistente personal. ' +
  'Apps: Gara, Mindra, iGym, QueFalta, Questly, Musametrica, MediaTools, FCK, Easyout, Carmen, CrowdSec, OpenAI. ' +
  'Ejemplos: añade leche a QueFalta, registra mi entrenamiento en iGym, anota cómo me siento en Mindra, cuánto me queda en Easyout, busca en Carmen, descarga este magnet, cómo van las descargas, cuántos bans hay en CrowdSec, cuánto he gastado en OpenAI. ' +
  'Conversación: charlar un rato, hablar contigo, cuéntame, qué tal, un momento, gracias, vale, perfecto, ' +
  'explícame, ayúdame, recuérdame, apunta, anota, busca, abre, cierra, para, cancela.';

/** Segundo intento cuando la primera pasada suena a homófono mal oído. */
export const CONVERSATIONAL_WHISPER_PROMPT =
  'Español de España. Usuario charlando con Gara. Frases habituales: charlar un rato, hablar un rato, ' +
  'hablar contigo, cuéntame algo, qué tal estás, un momento por favor, gracias Gara, vale perfecto, ' +
  'explícamelo, ayúdame con, recuérdame que, apunta en Mindra, registra en iGym, añade en QueFalta.';

const APP_LABELS = {
  mindra: 'Mindra',
  igym: 'iGym',
  quefalta: 'QueFalta',
  musametrica: 'MusaMetrica',
  questly: 'Questly',
  mediatools: 'Media Tools',
  fck: 'FCK',
  easyout: 'Easyout',
  carmen: 'Carmen',
  crowdsec: 'CrowdSec',
  openai: 'OpenAI',
};

export function buildWhisperPrompt(extra = '', linkedApps = [], { conversational = false } = {}) {
  const custom = String(extra || '').trim();
  if (custom) return custom.slice(0, 800);

  const apps = ['Gara'];
  for (const key of linkedApps || []) {
    const label = APP_LABELS[key];
    if (label && !apps.includes(label)) apps.push(label);
  }
  if (apps.length <= 1) apps.push(...Object.values(APP_LABELS));

  const base =
    `Transcripción en español castellano. Usuario hablando con Gara. Apps: ${apps.join(', ')}. ` +
    'Ejemplos: añade leche a QueFalta, registra mi entrenamiento en iGym, anota en Mindra, crea tarea en Questly.';

  const tail =
    ' charlar un rato, hablar contigo, cuéntame, qué tal, un momento, gracias, vale, perfecto, ' +
    'explícame, ayúdame, recuérdame, apunta, anota, busca, abre.';

  if (conversational) {
    return (CONVERSATIONAL_WHISPER_PROMPT + ' ' + tail).slice(0, 800);
  }
  return (base + tail).slice(0, 800);
}
