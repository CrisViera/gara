import { humanizeEventType } from './labels.js';

function esc(v) {
  const s = String(v ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function dashboardToCsv(dashboard) {
  const lines = ['seccion,metrica,valor'];
  const days = dashboard.rangeDays || 30;

  lines.push('meta,dias,' + esc(days));
  lines.push('meta,generado,' + esc(new Date(dashboard.generatedAt || Date.now()).toISOString()));

  const t = dashboard.overview?.totals;
  if (t) {
    for (const [k, v] of Object.entries(t)) {
      lines.push('general,' + esc(k) + ',' + esc(v));
    }
  }

  for (const row of dashboard.overview?.breakdown?.byType || []) {
    lines.push(
      'eventos,' + esc(row.label || humanizeEventType(row.type)) + ',' + esc(row.count),
    );
  }

  for (const step of dashboard.funnel?.steps || []) {
    lines.push('embudo,' + esc(step.label) + ',' + esc(step.count));
  }

  for (const [k, v] of Object.entries(dashboard.comparison || {})) {
    lines.push('comparativa_' + k + ',actual,' + esc(v.current));
    lines.push('comparativa_' + k + ',anterior,' + esc(v.previous));
    lines.push('comparativa_' + k + ',delta,' + esc(v.delta));
  }

  if (dashboard.media) {
    for (const [k, v] of Object.entries(dashboard.media)) {
      if (typeof v === 'object' && v !== null) continue;
      lines.push('medios,' + esc(k) + ',' + esc(v));
    }
  }

  return lines.join('\n');
}
