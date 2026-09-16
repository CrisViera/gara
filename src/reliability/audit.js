import { appendFileSync, mkdirSync } from 'node:fs';
import { flags, pathUnderData, ensureDataDir } from './util.js';

export function auditWrite({ userId, toolName, args, result, status = 'executed' } = {}) {
  if (!flags().audit) return;
  ensureDataDir('reliability', 'audit');
  const month = new Date().toISOString().slice(0, 7);
  const file = pathUnderData('reliability', 'audit', `${month}.jsonl`);
  const safeArgs = scrubArgs(args);
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    userId: userId ? String(userId).slice(0, 8) : null,
    tool: toolName,
    status,
    args: safeArgs,
    summary: String(result?.mensaje || result?.message || '').slice(0, 180),
  });
  try {
    appendFileSync(file, `${line}\n`);
  } catch {
    mkdirSync(pathUnderData('reliability', 'audit'), { recursive: true });
    appendFileSync(file, `${line}\n`);
  }
}

function scrubArgs(args = {}) {
  const out = { ...(args || {}) };
  for (const k of Object.keys(out)) {
    if (/pass|token|secret|authorization|password/i.test(k)) out[k] = '[redacted]';
    if (typeof out[k] === 'string' && out[k].length > 200) out[k] = `${out[k].slice(0, 200)}…`;
  }
  return out;
}
