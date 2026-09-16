import { flags, pathUnderData, readJson, atomicWriteJson } from './util.js';

const WINDOW_MS = 10 * 60 * 1000;
const THRESHOLD = Number(process.env.GARA_ANOMALY_WRITE_THRESHOLD || 12);

function file(userId) {
  return pathUnderData('reliability', 'anomaly', `${userId || 'anon'}.json`);
}

function currentWrites(userId) {
  const data = readJson(file(userId), { writes: [] });
  const now = Date.now();
  return (data.writes || []).filter((w) => now - w.at < WINDOW_MS);
}

export function noteWrite(userId, toolName) {
  if (!flags().anomaly || !userId) return { count: 0, suspicious: false };
  const now = Date.now();
  const writes = [...currentWrites(userId), { at: now, tool: toolName }];
  atomicWriteJson(file(userId), { writes });
  return { count: writes.length, suspicious: writes.length >= THRESHOLD, threshold: THRESHOLD };
}

export function shouldReconfirmAnomaly(userId, toolName, args = {}) {
  if (!flags().anomaly) return null;
  if (args.confirmed === true || args.anomaly_confirmed === true) return null;
  if (!userId) return null;
  const writes = currentWrites(userId);
  if (writes.length < THRESHOLD) return null;
  return {
    needs_confirmation: true,
    anomaly: true,
    mensaje: `Has hecho muchas escrituras seguidas (${writes.length} en 10 min). ¿Sigo con eso? Di «sí» o «no».`,
  };
}
