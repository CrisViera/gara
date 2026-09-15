import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { requireGaraSession } from '../identity/session.js';
import { requireOpenaiSpend } from '../identity/requireCapability.js';
import { openaiCostsDashboard } from '../openai/costs.js';

const router = Router();
router.use(requireGaraApiKey);
router.use(requireGaraSession);
router.use(requireOpenaiSpend);

router.get('/openai/costs', async (req, res) => {
  try {
    const days = Number(req.query.days) || 30;
    res.json(await openaiCostsDashboard({ days, force: req.query.refresh === '1' }));
  } catch (err) {
    res.status(err.status === 401 || err.status === 403 ? err.status : 502).json({
      error: err.message || 'No pude leer el gasto de OpenAI.',
      code: err.code || 'OPENAI_COSTS',
    });
  }
});

export default router;
