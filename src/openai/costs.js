import { config } from '../config.js';
import { openaiTone } from '../ops/tone.js';

const DAY = 24 * 60 * 60;
let cache = { at: 0, buckets: null };

export function openaiAdminConfigured() {
  return Boolean(String(config.openaiAdminKey || '').trim());
}

export function utcDayStart(date = new Date()) {
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 1000);
}

export function bucketTotal(bucket) {
  return (bucket?.results || []).reduce((sum, row) => sum + Number(row?.amount?.value || 0), 0);
}

export function buildCostsView(buckets = [], { days = 30, now = new Date() } = {}) {
  const range = Math.min(90, Math.max(7, Number(days) || 30));
  const today = utcDayStart(now);
  const monthStart = Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000);
  const from = today - (range - 1) * DAY;
  const last7 = today - 6 * DAY;
  const last30 = today - 29 * DAY;

  let todaySum = 0;
  let weekSum = 0;
  let monthSum = 0;
  let month30 = 0;
  let rangeSum = 0;
  const byDay = [];
  const byLine = new Map();

  for (const bucket of Array.isArray(buckets) ? buckets : []) {
    const start = Number(bucket.start_time || 0);
    const total = bucketTotal(bucket);
    if (start >= today) todaySum += total;
    if (start >= last7) weekSum += total;
    if (start >= monthStart) monthSum += total;
    if (start >= last30) month30 += total;
    if (start < from) continue;
    rangeSum += total;
    byDay.push({
      start,
      label: formatDay(start),
      amount: total,
    });
    for (const row of bucket.results || []) {
      const name = String(row.line_item || 'otros').trim() || 'otros';
      byLine.set(name, (byLine.get(name) || 0) + Number(row.amount?.value || 0));
    }
  }

  byDay.sort((a, b) => b.start - a.start);
  const lines = [...byLine.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => ({ name, amount }));

  return {
    days: range,
    currency: 'usd',
    today: todaySum,
    last7: weekSum,
    month: monthSum,
    last30: month30,
    rangeTotal: rangeSum,
    byDay,
    lines,
  };
}

function formatDay(unix) {
  const d = new Date(unix * 1000);
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

export function moneyUsd(n) {
  const v = Number(n) || 0;
  return `$${v.toFixed(2).replace('.', ',')}`;
}

async function fetchCostsPage(startTime, page) {
  const params = new URLSearchParams();
  params.set('start_time', String(startTime));
  params.set('bucket_width', '1d');
  params.set('limit', '180');
  params.append('group_by', 'line_item');
  if (page) params.set('page', page);
  const headers = {
    Authorization: `Bearer ${config.openaiAdminKey}`,
    Accept: 'application/json',
  };
  if (config.openaiOrgId) headers['OpenAI-Organization'] = config.openaiOrgId;
  const res = await fetch(`https://api.openai.com/v1/organization/costs?${params}`, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `OpenAI Costs ${res.status}`);
    err.status = res.status;
    err.code = 'OPENAI_COSTS';
    throw err;
  }
  return data;
}

export async function loadCostBuckets({ force = false } = {}) {
  if (!openaiAdminConfigured()) return [];
  if (!force && cache.buckets && Date.now() - cache.at < 5 * 60 * 1000) return cache.buckets;
  const startTime = utcDayStart() - 89 * DAY;
  const buckets = [];
  let page = '';
  for (let i = 0; i < 4; i += 1) {
    const data = await fetchCostsPage(startTime, page);
    buckets.push(...(Array.isArray(data?.data) ? data.data : []));
    if (!data?.has_more || !data?.next_page) break;
    page = data.next_page;
  }
  cache = { at: Date.now(), buckets };
  return buckets;
}

export async function openaiCostsDashboard({ days = 30, force = false } = {}) {
  if (!openaiAdminConfigured()) {
    const data = {
      configured: false,
      mensaje:
        'Falta una clave de administración de OpenAI (OPENAI_ADMIN_KEY). La del chat no vale para ver el gasto.',
      ...buildCostsView([], { days }),
    };
    data.tone = openaiTone(data);
    return data;
  }
  const buckets = await loadCostBuckets({ force });
  const view = buildCostsView(buckets, { days });
  const data = {
    configured: true,
    mensaje: `Hoy ${moneyUsd(view.today)}. Últimos ${view.days} días ${moneyUsd(view.rangeTotal)}. No incluye saldo de créditos.`,
    ...view,
  };
  data.tone = openaiTone(data);
  return data;
}
