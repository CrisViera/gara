export const TOOL_LABELS = {
  mindra_create_emotion: 'registrar cómo te sientes',
  mindra_list_emotions: 'consultar tus emociones',
  mindra_get_weekly_report: 'ver tu resumen emocional',
  igym_get_nutricion_hoy: 'consultar tu nutrición de hoy',
  igym_register_water: 'apuntar agua',
  igym_register_consumo: 'registrar una comida',
  igym_start_workout: 'empezar un entrenamiento',
  igym_register_serie: 'apuntar una serie',
  igym_list_workout: 'consultar tu entrenamiento',
  quefalta_add_to_list: 'añadir a la lista de la compra',
  quefalta_query_stock: 'consultar la despensa',
  quefalta_query_shopping_list: 'ver la lista de la compra',
  quefalta_remove_from_list: 'quitar de la lista de la compra',
  quefalta_register_consumption: 'anotar un gasto de despensa',
  quefalta_clear_shopping_list: 'vaciar la lista de la compra',
  quefalta_clear_pantry: 'vaciar la despensa',
  musametrica_list_recent_poems: 'ver poemas recientes',
  musametrica_create_poem: 'crear un poema',
  questly_list_pending_tasks: 'ver tareas pendientes',
  questly_complete_task: 'completar una tarea',
  open_app: 'abrir una app',
  ask_clarification: 'pedir aclaración',
};

export const WRITE_TOOLS = new Set([
  'mindra_create_emotion',
  'igym_register_water',
  'igym_register_consumo',
  'igym_start_workout',
  'igym_register_serie',
  'quefalta_add_to_list',
  'quefalta_remove_from_list',
  'quefalta_register_consumption',
  'quefalta_clear_shopping_list',
  'quefalta_clear_pantry',
  'musametrica_create_poem',
  'questly_complete_task',
]);

export function humanToolLabel(name) {
  return TOOL_LABELS[name] || 'esa acción';
}

export function toolApp(name) {
  if (name === 'open_app') return 'Gara';
  if (String(name || '').startsWith('mindra_')) return 'Mindra';
  if (String(name || '').startsWith('igym_')) return 'iGym';
  if (String(name || '').startsWith('quefalta_')) return 'QueFalta';
  if (String(name || '').startsWith('musametrica_')) return 'MusaMetrica';
  if (String(name || '').startsWith('questly_')) return 'Questly';
  return 'Gara';
}

export function toolAppKey(name) {
  if (String(name || '').startsWith('mindra_')) return 'mindra';
  if (String(name || '').startsWith('igym_')) return 'igym';
  if (String(name || '').startsWith('quefalta_')) return 'quefalta';
  if (String(name || '').startsWith('musametrica_')) return 'musametrica';
  if (String(name || '').startsWith('questly_')) return 'questly';
  return 'gara';
}

export function phaseLabel(toolName) {
  if (!toolName) return 'Pensando…';
  if (toolName === 'open_app') return 'Preparando el enlace…';
  if (toolName === 'ask_clarification') return 'Pensando…';
  const app = toolApp(toolName);
  if (WRITE_TOOLS.has(toolName)) return `Anotando en ${app}…`;
  return `Consultando ${app}…`;
}

export function pickRemoteId(result) {
  if (!result || typeof result !== 'object') return null;
  return (
    result.id ||
    result.uuid ||
    result.data?.id ||
    result.data?.uuid ||
    result.data?.data?.id ||
    result._gara?.id ||
    null
  );
}
