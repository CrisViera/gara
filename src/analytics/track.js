import { recordEvent } from './store.js';
import { toolApp } from '../present/labels.js';

export function trackSessionStart(userId, source = 'login') {
  return recordEvent({
    type: 'session_start',
    userId,
    meta: { source },
  });
}

export function trackToolResult({ name, userId = null, durationMs, ok, error = null, code = null }) {
  return recordEvent({
    type: ok ? 'tool_executed' : 'tool_failed',
    userId,
    meta: {
      tool: name,
      app: toolApp(name),
      durationMs: durationMs || 0,
      error: error || undefined,
      code: code || undefined,
    },
  });
}

export function trackFastPath(userId, path, extra = {}) {
  return recordEvent({
    type: 'fast_path_hit',
    userId,
    meta: { path, ...extra },
  });
}

export function trackLlmTurn(userId, meta = {}) {
  return recordEvent({
    type: 'llm_turn',
    userId,
    meta,
  });
}

export function trackUndo(userId, tool) {
  return recordEvent({
    type: 'undo',
    userId,
    meta: { tool: tool || null },
  });
}

export function trackDownload(userId, meta = {}) {
  return recordEvent({
    type: 'download_clicked',
    userId,
    meta,
  });
}
