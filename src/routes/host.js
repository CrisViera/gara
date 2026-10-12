import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { requireGaraSession } from '../identity/session.js';
import { requireCrowdsec } from '../identity/requireCapability.js';
import { getHostView } from '../ops/hostSample.js';

const router = Router();

router.use(requireGaraApiKey);
router.use(requireGaraSession);
router.use(requireCrowdsec);

router.get('/host/metrics', (_req, res) => {
  const view = getHostView();
  res.json({
    current: view.current,
    history: view.history,
    tone: view.tone,
  });
});

export default router;
