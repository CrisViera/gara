import { existsSync } from 'node:fs';

export function resolveHostPaths(env = process.env, exists = existsSync) {
  const proc = env.HOST_PROC || (exists('/host/proc/meminfo') ? '/host/proc' : '/proc');
  const root = env.HOST_ROOT || (exists('/hostfs/etc/os-release') ? '/hostfs' : '/');
  return { proc, root };
}

export function parseCpuLine(line) {
  const parts = String(line || '').trim().split(/\s+/);
  if (parts[0] !== 'cpu') return null;
  const nums = parts.slice(1).map((n) => Number(n) || 0);
  const idle = (nums[3] || 0) + (nums[4] || 0);
  const total = nums.reduce((sum, n) => sum + n, 0);
  return { idle, total };
}

export function cpuPercent(prev, next) {
  if (!prev || !next) return null;
  const total = next.total - prev.total;
  const idle = next.idle - prev.idle;
  if (total <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((1 - idle / total) * 1000) / 10));
}

export function countCores(statText) {
  return String(statText || '').split('\n').filter((line) => /^cpu\d+/.test(line)).length || 1;
}

export function parseMeminfo(text) {
  const map = {};
  for (const line of String(text || '').split('\n')) {
    const match = line.match(/^(\w+):\s+(\d+)/);
    if (match) map[match[1]] = Number(match[2]) * 1024;
  }
  const total = map.MemTotal || 0;
  const available = map.MemAvailable ?? map.MemFree ?? 0;
  const swapTotal = map.SwapTotal || 0;
  const swapFree = map.SwapFree ?? 0;
  const used = Math.max(0, total - available);
  const swapUsed = Math.max(0, swapTotal - swapFree);
  return {
    total,
    available,
    used,
    pct: total ? Math.round((used / total) * 1000) / 10 : 0,
    swapTotal,
    swapUsed,
    swapPct: swapTotal ? Math.round((swapUsed / swapTotal) * 1000) / 10 : 0,
  };
}

export function parseLoad(text) {
  const [one, five, fifteen] = String(text || '').trim().split(/\s+/);
  return { m1: Number(one) || 0, m5: Number(five) || 0, m15: Number(fifteen) || 0 };
}

export function diskOf(stat) {
  const total = Number(stat.blocks) * Number(stat.bsize);
  const free = Number(stat.bavail) * Number(stat.bsize);
  const used = Math.max(0, total - free);
  return {
    total,
    free,
    used,
    pct: total ? Math.round((used / total) * 1000) / 10 : 0,
  };
}

const RANK = { ok: 0, alert: 1, warning: 2, critical: 3 };

export function hostTone(sample) {
  if (!sample?.mem || !sample?.disk) {
    return { level: 'idle', title: 'Sin lectura', detail: 'Aún no hay una muestra del servidor.' };
  }
  const bits = [];
  let level = 'ok';
  const bump = (next, text) => {
    bits.push(text);
    if (RANK[next] > RANK[level]) level = next;
  };
  const mem = Number(sample.mem.pct) || 0;
  const disk = Number(sample.disk.pct) || 0;
  const cpu = sample.cpu == null ? null : Number(sample.cpu);
  const swap = Number(sample.mem.swapPct) || 0;
  const hasSwap = Number(sample.mem.swapTotal) > 0;

  if (mem >= 93) bump('critical', `RAM al ${mem}%`);
  else if (mem >= 85) bump('warning', `RAM al ${mem}%`);
  else if (mem >= 75) bump('alert', `RAM al ${mem}%`);

  if (disk >= 90) bump('critical', `disco al ${disk}%`);
  else if (disk >= 80) bump('warning', `disco al ${disk}%`);
  else if (disk >= 70) bump('alert', `disco al ${disk}%`);

  if (cpu != null && cpu >= 95) bump('warning', `CPU al ${cpu}%`);

  if (hasSwap && swap >= 70) bump('critical', `swap al ${swap}%`);
  else if (hasSwap && swap >= 40) bump('warning', `swap al ${swap}%`);

  if (level === 'ok') {
    return { level: 'ok', title: 'Consumo tranquilo', detail: 'CPU, RAM y disco van holgados.' };
  }
  const title = level === 'critical'
    ? 'Urgencia: el servidor va justo'
    : level === 'warning'
      ? 'El servidor se está llenando'
      : 'El servidor sube de consumo';
  return { level, title, detail: `${bits.join('. ')}.` };
}

export function hostHotKey(sample) {
  if (!sample?.mem) return 'calm';
  const parts = [];
  if (sample.mem.pct >= 75) parts.push('ram');
  if (sample.disk?.pct >= 70) parts.push('disk');
  if ((sample.cpu ?? 0) >= 95) parts.push('cpu');
  if (sample.mem.swapTotal > 0 && sample.mem.swapPct >= 40) parts.push('swap');
  return parts.join(',') || 'calm';
}
