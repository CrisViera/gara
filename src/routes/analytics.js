import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { requireGaraSession } from '../identity/session.js';
import { requireCapability } from '../identity/requireCapability.js';
import { CAPABILITIES } from '../identity/capabilities.js';
import { buildAnalyticsDashboard } from '../analytics/aggregate.js';
import { dashboardToCsv } from '../analytics/export.js';

const router = Router();

router.use(requireGaraApiKey);
router.use(requireGaraSession);
router.use(requireCapability(CAPABILITIES.ANALYTICS));

function parseDays(raw) {
  return Math.min(90, Math.max(7, Number(raw) || 30));
}

router.get('/analytics/dashboard', (req, res) => {
  const days = parseDays(req.query.days);
  res.json(
    buildAnalyticsDashboard({
      days,
      user: req.garaFullUser || req.garaUser,
    }),
  );
});

router.get('/analytics/export', (req, res) => {
  const days = parseDays(req.query.days);
  const dashboard = buildAnalyticsDashboard({
    days,
    user: req.garaFullUser || req.garaUser,
  });
  const csv = dashboardToCsv(dashboard);
  const filename = `gara-analiticas-${days}d-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(`\uFEFF${csv}`);
});

export default router;
