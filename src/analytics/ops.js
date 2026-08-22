function pct(n, d) {
  if (!d) return 0;
  return Math.round((n / d) * 1000) / 10;
}

export function percentile(values, p) {
  if (!values?.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

export function buildOpsMetrics({
  events,
  conversionOk = 0,
  conversionFail = 0,
  toolOk = 0,
  toolFail = 0,
  llmTurns = 0,
  chatTurns = 0,
}) {
  const errors = [];
  for (const ev of events) {
    if (ev.type === 'conversion_fail' || ev.type === 'tool_failed') {
      const m = ev.meta || {};
      errors.push({
        ts: ev.ts,
        type: ev.type,
        message: m.error || 'Error',
        code: m.code || null,
        tool: m.tool || null,
        app: m.app || null,
      });
    }
  }

  const conversionTotal = conversionOk + conversionFail;
  const toolTotal = toolOk + toolFail;
  const alerts = [];

  const convRate = pct(conversionOk, conversionTotal);
  if (conversionTotal >= 5 && convRate < 70) {
    alerts.push({
      level: 'warning',
      code: 'LOW_CONVERSION_RATE',
      message: `Tasa de conversión baja (${convRate}%) en el periodo.`,
      actionTab: 'media',
      actionLabel: 'Ver conversiones',
    });
  }

  const toolRate = pct(toolOk, toolTotal);
  if (toolTotal >= 10 && toolRate < 85) {
    alerts.push({
      level: 'warning',
      code: 'HIGH_TOOL_FAILURE',
      message: `Muchos fallos de herramientas (${100 - toolRate}% error).`,
      actionTab: 'apps',
      actionLabel: 'Ver herramientas',
    });
  }

  const recentHour = Date.now() - 60 * 60 * 1000;
  const recentFails = errors.filter((e) => e.ts >= recentHour).length;
  if (recentFails >= 5) {
    alerts.push({
      level: 'critical',
      code: 'ERROR_SPIKE',
      message: `${recentFails} errores en la última hora.`,
      actionTab: 'ops',
      actionLabel: 'Ver errores',
    });
  }

  if (chatTurns >= 20 && llmTurns === 0) {
    alerts.push({
      level: 'info',
      code: 'NO_LLM_USAGE',
      message: 'Hay actividad de chat pero ningún turno con modelo registrado.',
      actionTab: 'product',
      actionLabel: 'Ver producto',
    });
  }

  return {
    alerts,
    errorRate: {
      conversion: pct(conversionFail, conversionTotal),
      tools: pct(toolFail, toolTotal),
    },
    recentErrors: errors.slice(-30).reverse(),
  };
}
