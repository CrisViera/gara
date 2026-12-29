/**
 * Política de autonomía Gara.
 */

export const AUTONOMY = {
  AUTO: 'auto',
  CONFIRM: 'confirm',
  NEVER: 'never',
};

export const CRISIS_KEYWORDS = [
  'crisis',
  'ataque de pánico',
  'quiero desaparecer',
  'hacerme daño',
  'suicid',
  'no quiero vivir',
];

export const POLICY_MESSAGES = {
  needs_confirmation: (toolName, summary) =>
    `Antes de continuar necesito tu OK.\n\nAcción: *${toolName}*\n${summary}\n\nResponde *sí* para ejecutar o *no* para cancelar.`,
  blocked_never: (toolName) =>
    `No puedo ejecutar *${toolName}* automáticamente. Ábrelo en la app correspondiente o reformula con menos riesgo.`,
  crisis_redirect:
    'Parece un momento difícil. No voy a registrar una crisis por mi cuenta. Abre Mindra → Crisis / regulación, o escribe «registrar emoción: …» si solo quieres anotar cómo te sientes (sin crisis).',
  dry_run_prefix: '[dry-run] ',
};

export const ROUTING_ORDER = [
  'Si hay señal de crisis grave → no tools destructivas; mensaje crisis_redirect',
  'Infiere el dominio aunque no lo nombren (series/reps/kilos → iGym entrenamiento)',
  'Si dominio claro → tools de esa app; pregunta solo el hueco imprescindible',
  'Si 2 dominios → ejecuta solo las auto; confirma el resto',
  'Si pide ABRIR/VER una app («abre QueFalta», «quiero ver mis emociones») → open_app, no registres ni consultes datos',
  'Si PREGUNTA por datos ya guardados → tool de lectura de esa app. Nunca registres.',
  'Si AFIRMA u ORDENA anotar → tool de escritura. No uses las de consulta.',
  'Si ambiguo entre apps → ask_clarification',
  'Si pregunta dónde está, el tiempo o sitios cerca y no hay ubicación → request_location',
  'Recordatorio/alarma del iPhone o del móvil solo si lo nombra; si no, gara_set_reminder',
];
