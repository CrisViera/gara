export const TOOL_LABELS = {
  mindra_create_emotion: 'registrar cómo te sientes',
  mindra_list_emotions: 'consultar tus emociones',
  mindra_delete_emotions: 'borrar emociones',
  mindra_get_weekly_report: 'ver tu resumen emocional',
  mindra_list_notes: 'consultar tus notas',
  mindra_create_note: 'crear una nota',
  igym_get_nutricion_hoy: 'consultar tu nutrición de hoy',
  igym_register_water: 'apuntar agua',
  igym_register_creatine: 'apuntar creatina',
  igym_register_consumo: 'registrar una comida',
  igym_start_workout: 'empezar un entrenamiento',
  igym_create_workout_plan: 'armar una tabla en iGym',
  igym_register_serie: 'apuntar una serie',
  igym_list_workout: 'consultar tu entrenamiento',
  igym_finish_workout: 'cerrar el entrenamiento',
  igym_register_swim: 'apuntar natación',
  igym_list_swim: 'consultar natación',
  igym_register_distance: 'apuntar carrera o bici',
  igym_register_metrics: 'apuntar peso o medidas',
  igym_get_metrics: 'consultar tus métricas',
  igym_list_challenges: 'ver retos',
  igym_accept_challenge: 'aceptar un reto',
  igym_get_wearables: 'consultar wearables',
  quefalta_add_to_list: 'añadir a la lista de la compra',
  quefalta_add_to_pantry: 'meter en la despensa',
  quefalta_register_purchase: 'anotar una compra',
  quefalta_query_stock: 'consultar la despensa',
  quefalta_query_shopping_list: 'ver la lista de la compra',
  quefalta_remove_from_list: 'quitar de la lista de la compra',
  quefalta_register_consumption: 'anotar un gasto de despensa',
  quefalta_clear_shopping_list: 'vaciar la lista de la compra',
  quefalta_clear_pantry: 'vaciar la despensa',
  quefalta_query_menu: 'sugerir un menú',
  quefalta_query_price: 'consultar un precio',
  musametrica_list_recent_poems: 'ver poemas',
  musametrica_get_poem: 'leer un poema',
  musametrica_create_poem: 'crear un poema',
  questly_list_pending_tasks: 'ver tareas pendientes',
  questly_complete_task: 'completar tareas',
  questly_list_rewards: 'ver recompensas',
  questly_redeem_reward: 'canjear una recompensa',
  questly_list_history: 'ver el historial de tareas',
  questly_create_task: 'crear una tarea',
  questly_list_reviews: 'ver revisiones pendientes',
  questly_review_item: 'aprobar o rechazar una revisión',
  fck_list_subjects: 'ver asignaturas',
  fck_create_subject: 'crear una asignatura',
  fck_upload_document: 'subir apuntes o un modelo UNED',
  fck_generate_exam: 'generar un examen',
  fck_from_failures: 'generar repaso de fallos',
  fck_list_exams: 'listar exámenes',
  fck_get_exam: 'mostrar un examen',
  fck_submit_exam: 'entregar un examen',
  fck_last_result: 'ver la última nota',
  easyout_get_available: 'consultar Easyout',
  easyout_add_expense: 'apuntar un gasto',
  easyout_add_income: 'apuntar un ingreso',
  carmen_pc_status: 'consultar el PC de Carmen',
  carmen_list_folders: 'ver carpetas de Carmen',
  carmen_search: 'buscar en el PC',
  carmen_open_file: 'abrir un archivo de Carmen',
  carmen_torrent_detect: 'comprobar el cliente torrent',
  carmen_torrent_status: 'ver descargas torrent',
  carmen_torrent_list: 'listar torrents',
  carmen_torrent_add: 'añadir un torrent',
  carmen_torrent_pause: 'pausar un torrent',
  carmen_torrent_resume: 'reanudar un torrent',
  carmen_torrent_remove: 'quitar un torrent',
  crowdsec_status: 'consultar CrowdSec',
  crowdsec_lookup: 'buscar una IP en CrowdSec',
  crowdsec_unban: 'desbloquear una IP',
  crowdsec_ban: 'bloquear una IP',
  openai_costs: 'consultar el gasto de OpenAI',
  gara_house_health: 'revisar el estado de la casa',
  gara_list_pending: 'ver pedidos pendientes',
  gara_retry_pending: 'reintentar pedidos',
  gara_cancel_pending: 'cancelar un pedido',
  gara_reliability_status: 'ver fiabilidad de Gara',
  ask_clarification: 'pedir aclaración',
  request_location: 'pedir tu ubicación',
  gara_set_reminder: 'crear un aviso',
  gara_list_reminders: 'ver tus avisos',
  gara_cancel_reminder: 'cancelar un aviso',
  device_create_reminder: 'crear un recordatorio',
  device_create_alarm: 'crear una alarma',
  device_start_timer: 'poner un temporizador',
  device_create_calendar_event: 'crear un evento',
  device_show_notification: 'mostrar una notificación',
  device_get_battery: 'consultar la batería',
  device_status: 'ver el dispositivo vinculado',
  device_list_commands: 'ver las órdenes pendientes',
  igym_adjust_workout: 'ajustar la tabla',
  igym_manage_plan: 'gestionar un plan',
  igym_create_cardio_session: 'dejar una sesión de cardio',
  igym_nutrition_action: 'ajustar la nutrición',
  igym_progress_action: 'mirar el progreso',
  quefalta_kitchen_action: 'cocina y despensa',
  mindra_thought_record: 'guardar un pensamiento',
  mindra_couple_task: 'diario de pareja',
  mindra_couple_plan: 'plan de pareja',
  mindra_intimacy: 'registrar intimidad',
  questly_parent_plan: 'planificar tareas',
  musametrica_revise_poem: 'revisar un poema',
  gara_prepare_day: 'preparar el día',
  gara_set_habit: 'guardar un hábito',
  open_app: 'abrir una app',
  mediatools_get_capabilities: 'consultar formatos de Media Tools',
  mediatools_convert_youtube: 'extraer audio de YouTube',
  mediatools_convert_file: 'convertir un archivo',
};

export const WRITE_TOOLS = new Set([
  'mindra_create_emotion',
  'mindra_delete_emotions',
  'mindra_create_note',
  'igym_register_water',
  'igym_register_creatine',
  'igym_register_consumo',
  'igym_start_workout',
  'igym_create_workout_plan',
  'igym_register_serie',
  'igym_finish_workout',
  'igym_register_swim',
  'igym_register_distance',
  'igym_register_metrics',
  'igym_accept_challenge',
  'quefalta_add_to_list',
  'quefalta_add_to_pantry',
  'quefalta_register_purchase',
  'quefalta_remove_from_list',
  'quefalta_register_consumption',
  'quefalta_clear_shopping_list',
  'quefalta_clear_pantry',
  'musametrica_create_poem',
  'questly_complete_task',
  'questly_redeem_reward',
  'questly_create_task',
  'questly_review_item',
  'gara_set_reminder',
  'gara_cancel_reminder',
  'device_create_reminder',
  'device_create_alarm',
  'device_start_timer',
  'device_create_calendar_event',
  'device_show_notification',
  'device_get_battery',
  'igym_adjust_workout',
  'igym_manage_plan',
  'igym_create_cardio_session',
  'igym_nutrition_action',
  'igym_progress_action',
  'quefalta_kitchen_action',
  'mindra_thought_record',
  'mindra_couple_task',
  'mindra_couple_plan',
  'mindra_intimacy',
  'questly_parent_plan',
  'fck_create_subject',
  'fck_upload_document',
  'fck_generate_exam',
  'fck_from_failures',
  'fck_submit_exam',
  'easyout_add_expense',
  'easyout_add_income',
  'carmen_torrent_add',
  'carmen_torrent_pause',
  'carmen_torrent_resume',
  'carmen_torrent_remove',
  'crowdsec_unban',
  'crowdsec_ban',
  'gara_retry_pending',
  'gara_cancel_pending',
  'musametrica_revise_poem',
  'gara_set_habit',
]);

export function humanToolLabel(name) {
  return TOOL_LABELS[name] || 'esa acción';
}

export function toolApp(name) {
  if (name === 'open_app' || name === 'request_location' || name === 'ask_clarification') return 'Gara';
  if (String(name || '').startsWith('mindra_')) return 'Mindra';
  if (String(name || '').startsWith('igym_')) return 'iGym';
  if (String(name || '').startsWith('quefalta_')) return 'QueFalta';
  if (String(name || '').startsWith('musametrica_')) return 'MusaMetrica';
  if (String(name || '').startsWith('questly_')) return 'Questly';
  if (String(name || '').startsWith('fck_')) return 'FCK BORING STUDY';
  if (String(name || '').startsWith('easyout_')) return 'Easyout';
  if (String(name || '').startsWith('carmen_')) return 'Carmen';
  if (String(name || '').startsWith('crowdsec_')) return 'CrowdSec';
  if (String(name || '').startsWith('openai_')) return 'OpenAI';
  if (String(name || '').startsWith('mediatools_')) return 'Media Tools';
  if (String(name || '').startsWith('device_')) return 'iPhone';
  return 'Gara';
}

export function toolAppKey(name) {
  if (String(name || '').startsWith('mindra_')) return 'mindra';
  if (String(name || '').startsWith('igym_')) return 'igym';
  if (String(name || '').startsWith('quefalta_')) return 'quefalta';
  if (String(name || '').startsWith('musametrica_')) return 'musametrica';
  if (String(name || '').startsWith('questly_')) return 'questly';
  if (String(name || '').startsWith('fck_')) return 'fck';
  if (String(name || '').startsWith('easyout_')) return 'easyout';
  if (String(name || '').startsWith('carmen_')) return 'carmen';
  if (String(name || '').startsWith('crowdsec_')) return 'crowdsec';
  if (String(name || '').startsWith('openai_')) return 'openai';
  if (String(name || '').startsWith('mediatools_')) return 'mediatools';
  if (String(name || '').startsWith('device_')) return 'iphone';
  return 'gara';
}

export function phaseLabel(toolName) {
  if (!toolName) return 'Pensando…';
  if (toolName === 'open_app') return 'Preparando el enlace…';
  if (toolName === 'carmen_open_file') return 'Preparando el archivo…';
  if (toolName === 'carmen_torrent_add') return 'Preparando la descarga…';
  if (toolName === 'carmen_torrent_status' || toolName === 'carmen_torrent_list' || toolName === 'carmen_torrent_detect') {
    return 'Mirando torrents en el PC…';
  }
  if (String(toolName || '').startsWith('mediatools_convert')) return 'Convirtiendo en Media Tools…';
  if (toolName === 'ask_clarification') return 'Pensando…';
  if (toolName === 'request_location') return 'Pidiendo ubicación…';
  if (String(toolName || '').startsWith('device_')) return 'Hablando con el iPhone…';
  const app = toolApp(toolName);
  if (WRITE_TOOLS.has(toolName)) {
    if (toolName === 'igym_create_workout_plan') return 'Armando la tabla en iGym…';
    return `Anotando en ${app}…`;
  }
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
