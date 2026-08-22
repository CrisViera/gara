import { readEvents, saveDailyAggregate, readDailyAggregate, listDailyAggregates } from './store.js';
import { aggregateEvents } from './aggregateCore.js';

function dayKey(ts) {
  return new Date(ts).toISOString().slice(0, 10);
}

function yesterdayKey() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function aggregateDay(dateKey, { userCount = 0 } = {}) {
  const start = new Date(`${dateKey}T00:00:00.000Z`).getTime();
  const end = start + 24 * 60 * 60 * 1000 - 1;
  const events = readEvents({ sinceMs: start, untilMs: end });
  const payload = aggregateEvents(events, { userCount, rangeDays: 1, sinceMs: start });
  payload.date = dateKey;
  saveDailyAggregate(dateKey, payload);
  return payload;
}

export function ensureDailyAggregates({ days = 30, userCount = 0 } = {}) {
  const today = dayKey(Date.now());
  const keys = [];
  for (let i = 1; i <= days; i += 1) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    if (key >= today) continue;
    keys.push(key);
  }
  for (const key of keys) {
    if (!readDailyAggregate(key)) {
      aggregateDay(key, { userCount });
    }
  }
  return listDailyAggregates({
    sinceKey: keys[keys.length - 1] || yesterdayKey(),
    untilKey: yesterdayKey(),
  });
}
