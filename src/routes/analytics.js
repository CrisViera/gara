import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { requireGaraSession } from '../identity/session.js';
import { requireCapability } from '../identity/requireCapability.js';
import { CAPABILITIES } from '../identity/capabilities.js';
import { buildAnalyticsDashboard } from '../analytics/aggregate.js';

const router = Router();

router.use(requireGaraApiKey);
router.use(requireGaraSession);
router.use(requireCapability(CAPABILITIES.ANALYTICS));

router.get('/analytics/dashboard', (req, res) => {
  const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
  res.json(
    buildAnalyticsDashboard({
      days,
      user: req.garaFullUser || req.garaUser,
    }),
  );
});

export default router;
