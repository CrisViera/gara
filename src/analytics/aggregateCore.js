import { readEvents } from './store.js';
import { loadUsers } from '../identity/store.js';
import { buildOpsMetrics, percentile } from './ops.js';
import { ensureDailyAggregates } from './daily.js';
import { buildComparison } from './compare.js';
import { attachEventLabels, KPI_HELP } from './labels.js';
import { mergeEventsByDay } from './series.js';
import {
  canAccessAnalyticsSection,
  CAPABILITIES,
  normalizeCapabilities,
} from '../identity/capabilities.js';

function dayKey(ts) {
  return new Date(ts).toISOString().slice(0, 10);
}

function pct(n, d) {
  if (!d) return 0;
  return Math.round((n / d) * 1000) / 10;
}

function weekKey(ts) {
  const d = new Date(ts);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - day + 1);
  return d.toISOString().slice(0, 10);
}

function monthKey(ts) {
  return new Date(ts).toISOString().slice(0, 7);
}

function bump(map, key, n = 1) {
  map.set(key, (map.get(key) || 0) + n);
}

function bumpUser(set, userId) {
  if (userId) set.add(String(userId));
}

export function aggregateEvents(events, { userCount = 0, rangeDays = 30, sinceMs = 0 } = {}) {
  const byDay = new Map();
  const byType = new Map();
  const byFormat = new Map();
  const byTool = new Map();
  const byApp = new Map();
  const toolLatencies = new Map();
  const mediaLatencies = [];
  const mediaInputBytes = [];
  const mediaOutputBytes = [];
  const pathCounts = new Map();

  let conversionsOk = 0;
  let conversionsFail = 0;
  let chatTurns = 0;
  let youtubeOk = 0;
  let toolOk = 0;
  let toolFail = 0;
  let llmTurns = 0;
  let fastPathHits = 0;
  let undoCount = 0;
  let downloads = 0;
  let confirmationsPending = 0;
  let confirmationsCancelled = 0;
  let llmToolCalls = 0;

  const usersByDay = new Map();
  const usersByWeek = new Map();
  const usersByMonth = new Map();
  const sessionUsers = new Set();
  const signupsByDay = new Map();

  for (const ev of events) {
    const dk = dayKey(ev.ts);
    bump(byDay, dk);
    bump(byType, ev.type);

    const m = ev.meta || {};
    if (m.tool) bump(byTool, m.tool);
    if (m.format) bump(byFormat, m.format);
    if (m.app) bump(byApp, m.app);
    else if (m.tool) {
      const app = String(m.tool).split('_')[0];
      if (app) bump(byApp, app);
    }

    if (ev.userId) {
      bumpUser(sessionUsers, ev.userId);
      if (!usersByDay.has(dk)) usersByDay.set(dk, new Set());
      usersByDay.get(dk).add(String(ev.userId));
      const wk = weekKey(ev.ts);
      if (!usersByWeek.has(wk)) usersByWeek.set(wk, new Set());
      usersByWeek.get(wk).add(String(ev.userId));
      const mk = monthKey(ev.ts);
      if (!usersByMonth.has(mk)) usersByMonth.set(mk, new Set());
      usersByMonth.get(mk).add(String(ev.userId));
    }

    if (ev.type === 'chat_turn') {
      chatTurns += 1;
      if (m.pendingConfirmation) confirmationsPending += 1;
    }
    if (ev.type === 'conversion_ok') {
      conversionsOk += 1;
      if (m.source === 'youtube') youtubeOk += 1;
      if (m.durationMs) mediaLatencies.push(Number(m.durationMs));
      if (m.inputBytes) mediaInputBytes.push(Number(m.inputBytes));
      if (m.outputBytes) mediaOutputBytes.push(Number(m.outputBytes));
    }
    if (ev.type === 'conversion_fail') conversionsFail += 1;
    if (ev.type === 'tool_executed') {
      toolOk += 1;
      if (m.durationMs) {
        const arr = toolLatencies.get(m.tool) || [];
        arr.push(Number(m.durationMs));
        toolLatencies.set(m.tool, arr);
      }
    }
    if (ev.type === 'tool_failed') toolFail += 1;
    if (ev.type === 'llm_turn') {
      llmTurns += 1;
      llmToolCalls += Number(m.toolCalls || 0);
    }
    if (ev.type === 'fast_path_hit') {
      fastPathHits += 1;
      bump(pathCounts, m.path || 'unknown');
    }
    if (ev.type === 'undo') undoCount += 1;
    if (ev.type === 'download_clicked') downloads += 1;
    if (ev.type === 'session_start' && m.source === 'register') {
      bump(signupsByDay, dk);
    }
    if (ev.type === 'action_cancelled') confirmationsCancelled += 1;
  }

  const conversionTotal = conversionsOk + conversionsFail;
  const routingTotal = fastPathHits + llmTurns;
  const sortedDays = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  const toolLatencyStats = [...toolLatencies.entries()]
    .map(([tool, vals]) => ({
      tool,
      count: vals.length,
      p50: percentile(vals, 50),
      p95: percentile(vals, 95),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  const now = Date.now();
  const dau = usersByDay.get(dayKey(now))?.size || 0;
  const wau = usersByWeek.get(weekKey(now))?.size || 0;
  const mau = usersByMonth.get(monthKey(now))?.size || 0;

  const ops = buildOpsMetrics({
    events,
    conversionOk: conversionsOk,
    conversionFail: conversionsFail,
    toolOk,
    toolFail,
    llmTurns,
    chatTurns,
  });

  const funnel = {
    steps: [
      { id: 'chat', label: 'Turnos de chat', count: chatTurns },
      { id: 'attempt', label: 'Conversiones intentadas', count: conversionTotal },
      { id: 'ok', label: 'Conversiones correctas', count: conversionsOk },
      { id: 'download', label: 'Descargas', count: downloads },
    ],
    rates: {
      chatToAttempt: pct(conversionTotal, chatTurns),
      attemptToOk: pct(conversionsOk, conversionTotal),
      okToDownload: pct(downloads, conversionsOk),
    },
  };

  return {
    rangeDays,
    sinceMs,
    generatedAt: Date.now(),
    totals: {
      events: events.length,
      users: userCount,
      chatTurns,
      conversionsOk,
      conversionsFail,
      conversionSuccessRate: pct(conversionsOk, conversionTotal),
      youtubeOk,
      toolOk,
      toolFail,
      llmTurns,
      fastPathHits,
      undoCount,
      downloads,
    },
    series: {
      eventsByDay: sortedDays.map(([date, count]) => ({ date, count })),
      signupsByDay: [...signupsByDay.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, count]) => ({ date, count })),
      activeUsersByDay: [...usersByDay.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, set]) => ({ date, count: set.size })),
    },
    breakdown: {
      byType: attachEventLabels(
        [...byType.entries()]
          .map(([type, count]) => ({ type, count }))
          .sort((a, b) => b.count - a.count),
      ),
      byFormat: [...byFormat.entries()]
        .map(([format, count]) => ({ format, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 15),
      byTool: [...byTool.entries()]
        .map(([tool, count]) => ({ tool, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20),
      byApp: [...byApp.entries()]
        .map(([app, count]) => ({ app, count }))
        .sort((a, b) => b.count - a.count),
      byPath: [...pathCounts.entries()]
        .map(([path, count]) => ({ path, count }))
        .sort((a, b) => b.count - a.count),
    },
    media: {
      conversionsOk,
      conversionsFail,
      successRate: pct(conversionsOk, conversionTotal),
      youtubeOk,
      downloads,
      latencyMs: {
        p50: percentile(mediaLatencies, 50),
        p95: percentile(mediaLatencies, 95),
        samples: mediaLatencies.length,
      },
      bytes: {
        inputAvg: mediaInputBytes.length
          ? Math.round(mediaInputBytes.reduce((a, b) => a + b, 0) / mediaInputBytes.length)
          : 0,
        outputAvg: mediaOutputBytes.length
          ? Math.round(mediaOutputBytes.reduce((a, b) => a + b, 0) / mediaOutputBytes.length)
          : 0,
        inputTotal: mediaInputBytes.reduce((a, b) => a + b, 0),
        outputTotal: mediaOutputBytes.reduce((a, b) => a + b, 0),
      },
      byFormat: [...byFormat.entries()]
        .map(([format, count]) => ({ format, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 12),
    },
    product: {
      fastPathHits,
      llmTurns,
      fastPathShare: pct(fastPathHits, routingTotal),
      llmToolCallsAvg: llmTurns ? Math.round((llmToolCalls / llmTurns) * 10) / 10 : 0,
      confirmationsPending,
      confirmationsCancelled,
      topPaths: [...pathCounts.entries()]
        .map(([path, count]) => ({ path, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
    },
    ops,
    funnel,
    users: {
      dau,
      wau,
      mau,
      uniqueSessions: sessionUsers.size,
      signups: [...signupsByDay.values()].reduce((a, b) => a + b, 0),
    },
    tools: {
      latency: toolLatencyStats,
    },
  };
}

export function buildAnalyticsDashboard({ days = 30, user = null } = {}) {
  const msDay = 24 * 60 * 60 * 1000;
  const sinceMs = Date.now() - days * msDay;
  const prevSinceMs = sinceMs - days * msDay;
  const users = loadUsers();
  ensureDailyAggregates({ days, userCount: users.length });

  const events = readEvents({ sinceMs });
  const prevEvents = readEvents({ sinceMs: prevSinceMs, untilMs: sinceMs - 1 });
  const full = aggregateEvents(events, { userCount: users.length, rangeDays: days, sinceMs });
  const previous = aggregateEvents(prevEvents, {
    userCount: users.length,
    rangeDays: days,
    sinceMs: prevSinceMs,
  });

  const comparison = buildComparison(full.totals, previous.totals);
  const eventsByDay = mergeEventsByDay(full.series.eventsByDay, { days, userCount: users.length });
  const empty = full.totals.events === 0;

  const access = {
    overview: canAccessAnalyticsSection(user, 'overview'),
    apps: canAccessAnalyticsSection(user, 'apps'),
    media: canAccessAnalyticsSection(user, 'media'),
    product: canAccessAnalyticsSection(user, 'product'),
    ops: canAccessAnalyticsSection(user, 'ops'),
    users: canAccessAnalyticsSection(user, 'users'),
  };

  const out = {
    rangeDays: days,
    generatedAt: full.generatedAt,
    empty,
    comparison,
    funnel: full.funnel,
    kpiHelp: KPI_HELP,
    access,
    capabilities: normalizeCapabilities(user?.capabilities),
  };

  if (access.overview) {
    out.overview = {
      totals: full.totals,
      series: {
        ...full.series,
        eventsByDay,
      },
      breakdown: {
        byType: full.breakdown.byType,
      },
    };
  }
  if (access.apps) {
    out.apps = {
      byApp: full.breakdown.byApp,
      byTool: full.breakdown.byTool,
      latency: full.tools.latency,
    };
  }
  if (access.media) {
    out.media = full.media;
  }
  if (access.product) {
    out.product = full.product;
  }
  if (access.ops) {
    out.ops = full.ops;
  }
  if (access.users) {
    out.users = {
      ...full.users,
      series: {
        activeUsersByDay: full.series.activeUsersByDay,
        signupsByDay: full.series.signupsByDay,
      },
      admins: users
        .filter((u) =>
          normalizeCapabilities(u.capabilities).some(
            (c) =>
              c === CAPABILITIES.ANALYTICS ||
              c.startsWith('analytics:'),
          ),
        )
        .map((u) => ({ id: u.id, email: u.email, name: u.name, capabilities: u.capabilities })),
    };
  }

  return out;
}
