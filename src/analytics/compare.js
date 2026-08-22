function pctDelta(cur, prev) {
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

const COMPARE_KEYS = [
  'events',
  'chatTurns',
  'conversionsOk',
  'conversionsFail',
  'downloads',
  'toolOk',
  'toolFail',
  'fastPathHits',
  'llmTurns',
];

export function buildComparison(currentTotals = {}, previousTotals = {}) {
  const out = {};
  for (const key of COMPARE_KEYS) {
    const current = Number(currentTotals[key] ?? 0);
    const previous = Number(previousTotals[key] ?? 0);
    out[key] = {
      current,
      previous,
      delta: current - previous,
      deltaPct: pctDelta(current, previous),
    };
  }
  return out;
}
