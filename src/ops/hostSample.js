import { readFileSync, statfsSync } from 'node:fs';
import {
  countCores,
  cpuPercent,
  diskOf,
  hostTone,
  parseCpuLine,
  parseLoad,
  parseMeminfo,
  resolveHostPaths,
} from './hostMetrics.js';

const MAX = 120;
const history = [];
let prevCpu = null;
let last = null;
let timer = null;

export function readHostSample(prev = null, paths = resolveHostPaths()) {
  const stat = readFileSync(`${paths.proc}/stat`, 'utf8');
  const cpuLine = stat.split('\n').find((line) => line.startsWith('cpu '));
  const cpuRaw = parseCpuLine(cpuLine);
  const mem = parseMeminfo(readFileSync(`${paths.proc}/meminfo`, 'utf8'));
  const load = parseLoad(readFileSync(`${paths.proc}/loadavg`, 'utf8'));
  const disk = diskOf(statfsSync(paths.root));
  return {
    at: Date.now(),
    cpu: cpuPercent(prev, cpuRaw),
    cpuRaw,
    cores: countCores(stat),
    mem,
    disk,
    load,
  };
}

function publish(sample) {
  const { cpuRaw, ...rest } = sample;
  return { ...rest, tone: hostTone(rest) };
}

export function recordSample(sample) {
  prevCpu = sample.cpuRaw;
  const view = publish(sample);
  last = view;
  history.push({
    at: view.at,
    cpu: view.cpu,
    mem: view.mem.pct,
    disk: view.disk.pct,
    swap: view.mem.swapPct,
  });
  if (history.length > MAX) history.shift();
  return view;
}

export function sampleOnce() {
  const raw = readHostSample(prevCpu);
  return recordSample(raw);
}

export function getHostView() {
  if (!last) return { current: null, history: [], tone: hostTone(null) };
  return { current: last, history: history.slice(), tone: last.tone };
}

export function resetHostSample() {
  history.length = 0;
  prevCpu = null;
  last = null;
}

export function startHostSampler() {
  if (timer || process.env.GARA_HOST_SAMPLER === '0') return;
  try {
    sampleOnce();
  } catch (err) {
    console.warn('[host]', err?.message || err);
  }
  timer = setInterval(() => {
    try {
      sampleOnce();
    } catch (err) {
      console.warn('[host]', err?.message || err);
    }
  }, 2000);
  if (typeof timer.unref === 'function') timer.unref();
}

export function stopHostSampler() {
  if (timer) clearInterval(timer);
  timer = null;
}
