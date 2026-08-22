import { readDailyAggregate } from './store.js';
import { ensureDailyAggregates } from './daily.js';

function dayKey(offsetDays = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - offsetDays);
  return d.toISOString().slice(0, 10);
}

/** Combina snapshots diarios con la serie en vivo para días cerrados. */
export function mergeEventsByDay(liveSeries = [], { days = 30, userCount = 0 } = {}) {
  ensureDailyAggregates({ days, userCount });
  const liveMap = new Map(liveSeries.map((r) => [r.date, r.count]));
  const out = [];

  for (let i = days - 1; i >= 0; i -= 1) {
    const date = dayKey(i);
    const snap = readDailyAggregate(date);
    const fromSnap = snap?.totals?.events;
    const count = fromSnap != null ? fromSnap : liveMap.get(date) || 0;
    out.push({ date, count });
  }

  return out;
}
