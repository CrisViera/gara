/** Etiquetas legibles para el dashboard de analíticas (español). */

const EVENT_LABELS = {
  chat_turn: 'Turno de chat',
  tool_executed: 'Herramienta ejecutada',
  tool_failed: 'Herramienta fallida',
  conversion_ok: 'Conversión correcta',
  conversion_fail: 'Conversión fallida',
  session_start: 'Inicio de sesión',
  download_clicked: 'Descarga',
  fast_path_hit: 'Ruta rápida',
  llm_turn: 'Turno con modelo de lenguaje',
  undo: 'Deshacer acción',
  action_cancelled: 'Acción cancelada',
}

const APP_LABELS = {
  mindra: 'Mindra',
  igym: 'iGym',
  quefalta: 'QueFalta',
  musametrica: 'MusaMetrica',
  questly: 'Questly',
  fck: 'FCK BORING STUDY',
  mediatools: 'Media Tools',
  easyout: 'Easyout',
  carmen: 'Carmen',
  crowdsec: 'CrowdSec',
  openai: 'OpenAI',
  gara: 'Gara',
}

const PATH_LABELS = {
  media_conversion: 'Conversión de media',
  local_auto: 'Heurística local',
  workout_parse: 'Series detectadas',
  consult: 'Consulta directa',
  quick: 'Acción rápida',
  unknown: 'Otra ruta',
}

const ALERT_LABELS = {
  LOW_CONVERSION_RATE: 'Conversión baja',
  HIGH_TOOL_FAILURE: 'Fallos de herramientas',
  ERROR_SPIKE: 'Pico de errores',
  NO_LLM_USAGE: 'Sin uso del modelo de lenguaje',
}

const TOOL_LABELS = {
  mindra_create_emotion: 'Registrar emoción',
  mindra_list_emotions: 'Consultar emociones',
  mindra_delete_emotions: 'Borrar emociones',
  mindra_get_weekly_report: 'Resumen emocional',
  mindra_list_notes: 'Consultar notas',
  mindra_create_note: 'Crear nota',
  mindra_thought_record: 'Registro de pensamiento',
  mindra_couple_task: 'Diario de pareja',
  mindra_couple_plan: 'Plan de pareja',
  mindra_intimacy: 'Intimidad',
  igym_get_nutricion_hoy: 'Nutrición de hoy',
  igym_register_water: 'Apuntar agua',
  igym_register_creatine: 'Apuntar creatina',
  igym_register_consumo: 'Registrar comida',
  igym_start_workout: 'Empezar entrenamiento',
  igym_create_workout_plan: 'Armar tabla iGym',
  igym_register_serie: 'Apuntar serie',
  igym_list_workout: 'Consultar entrenamiento',
  igym_finish_workout: 'Cerrar entrenamiento',
  igym_register_swim: 'Apuntar natación',
  igym_list_swim: 'Consultar natación',
  igym_register_distance: 'Apuntar carrera/bici',
  igym_register_metrics: 'Apuntar medidas',
  igym_get_metrics: 'Consultar métricas',
  igym_list_challenges: 'Ver retos',
  igym_accept_challenge: 'Aceptar reto',
  igym_get_wearables: 'Consultar wearables',
  quefalta_add_to_list: 'Añadir a la compra',
  quefalta_add_to_pantry: 'Meter en despensa',
  quefalta_register_purchase: 'Anotar compra',
  quefalta_query_stock: 'Consultar despensa',
  quefalta_query_shopping_list: 'Ver lista de compra',
  quefalta_remove_from_list: 'Quitar de la lista',
  quefalta_register_consumption: 'Gasto de despensa',
  quefalta_clear_shopping_list: 'Vaciar lista',
  quefalta_clear_pantry: 'Vaciar despensa',
  quefalta_query_menu: 'Sugerir menú',
  quefalta_query_price: 'Consultar precio',
  musametrica_list_recent_poems: 'Ver poemas',
  musametrica_get_poem: 'Leer poema',
  musametrica_create_poem: 'Crear poema',
  questly_list_pending_tasks: 'Tareas pendientes',
  questly_complete_task: 'Completar tareas',
  questly_list_rewards: 'Ver recompensas',
  questly_redeem_reward: 'Canjear recompensa',
  questly_list_history: 'Historial de tareas',
  questly_create_task: 'Crear tarea',
  questly_list_reviews: 'Revisiones pendientes',
  questly_review_item: 'Revisar ítem',
  fck_list_subjects: 'Listar asignaturas',
  fck_create_subject: 'Crear asignatura',
  fck_upload_document: 'Subir apuntes/modelo',
  fck_generate_exam: 'Generar examen',
  fck_from_failures: 'Repaso de fallos',
  fck_list_exams: 'Listar exámenes',
  fck_get_exam: 'Ver examen',
  fck_submit_exam: 'Entregar examen',
  fck_last_result: 'Última nota',
  easyout_get_available: 'Consultar Easyout',
  easyout_add_expense: 'Apuntar gasto',
  easyout_add_income: 'Apuntar ingreso',
  carmen_pc_status: 'Estado del PC',
  carmen_list_folders: 'Carpetas de Carmen',
  carmen_search: 'Buscar en el PC',
  carmen_open_file: 'Abrir archivo de Carmen',
  crowdsec_status: 'Estado de CrowdSec',
  crowdsec_lookup: 'Buscar IP en CrowdSec',
  crowdsec_unban: 'Desbloquear IP',
  crowdsec_ban: 'Bloquear IP',
  openai_costs: 'Gasto OpenAI',
  ask_clarification: 'Pedir aclaración',
  request_location: 'Pedir ubicación',
  gara_set_reminder: 'Crear aviso',
  gara_list_reminders: 'Ver avisos',
  gara_cancel_reminder: 'Cancelar aviso',
  open_app: 'Abrir app',
  mediatools_get_capabilities: 'Formatos Media Tools',
  mediatools_convert_youtube: 'Audio de YouTube',
  mediatools_convert_file: 'Convertir archivo',
  undo: 'Deshacer',
}

function humanizeSnake(raw) {
  return String(raw || '')
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function humanizeEventType(type) {
  return EVENT_LABELS[type] || humanizeSnake(type)
}

export function humanizeApp(app) {
  const key = String(app || '').toLowerCase()
  return APP_LABELS[key] || humanizeSnake(key)
}

export function humanizePath(path) {
  return PATH_LABELS[path] || humanizeSnake(path)
}

export function humanizeTool(tool) {
  return TOOL_LABELS[tool] || humanizeSnake(tool)
}

export function humanizeAlertCode(code) {
  return ALERT_LABELS[code] || humanizeSnake(code)
}

export function humanizeFormat(format) {
  const f = String(format || '').toLowerCase()
  if (!f) return '—'
  if (f.includes('to')) return f.replace(/-/g, ' → ').toUpperCase()
  return f.toUpperCase()
}

export const KPI_HELP = {
  chatTurns: 'Mensajes procesados en el chat durante el periodo.',
  conversionsOk: 'Conversiones de archivos completadas con éxito.',
  conversionsFail: 'Intentos de conversión que terminaron en error.',
  conversionSuccessRate: 'Porcentaje de conversiones exitosas sobre el total intentado.',
  toolOk: 'Herramientas ejecutadas correctamente (iGym, QueFalta, etc.).',
  fastPathHits: 'Respuestas resueltas sin pasar por el modelo de lenguaje.',
  llmTurns: 'Turnos en los que intervino el planner del modelo.',
  downloads: 'Veces que se descargó un archivo convertido.',
  users: 'Usuarios registrados en Gara.',
  dau: 'Usuarios distintos con actividad hoy.',
  wau: 'Usuarios distintos con actividad esta semana.',
  mau: 'Usuarios distintos con actividad este mes.',
  uniqueSessions: 'Usuarios distintos con al menos un evento en el periodo.',
  signups: 'Cuentas nuevas registradas en el periodo.',
}
