/** Etiquetas legibles (español) para respuestas de analíticas. */

export const EVENT_LABELS = {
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
};

export const KPI_HELP = {
  chatTurns: 'Mensajes procesados en el chat durante el periodo.',
  conversionsOk: 'Conversiones de archivos completadas con éxito.',
  conversionsFail: 'Intentos de conversión que terminaron en error.',
  conversionSuccessRate: 'Porcentaje de conversiones exitosas sobre el total intentado.',
  toolOk: 'Herramientas ejecutadas correctamente (iGym, QueFalta, etc.).',
  fastPathHits: 'Respuestas resueltas sin pasar por el modelo de lenguaje.',
  llmTurns: 'Turnos en los que intervino el planner del modelo.',
  downloads: 'Veces que se descargó un archivo convertido.',
  dau: 'Usuarios distintos con actividad hoy.',
  wau: 'Usuarios distintos con actividad esta semana.',
  mau: 'Usuarios distintos con actividad este mes.',
};

function humanizeSnake(raw) {
  return String(raw || '')
    .split(/[_-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

export function humanizeEventType(type) {
  return EVENT_LABELS[type] || humanizeSnake(type);
}

export function attachEventLabels(rows = []) {
  return rows.map((row) => ({
    ...row,
    label: humanizeEventType(row.type),
  }));
}
