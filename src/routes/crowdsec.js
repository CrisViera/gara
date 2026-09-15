import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { requireGaraSession } from '../identity/session.js';
import { requireCrowdsec } from '../identity/requireCapability.js';
import {
  crowdsecBan,
  crowdsecDashboard,
  crowdsecLookup,
  crowdsecUnban,
  normalizeIp,
} from '../crowdsec/client.js';

const router = Router();

router.use(requireGaraApiKey);
router.use(requireGaraSession);
router.use(requireCrowdsec);

router.get('/crowdsec/dashboard', async (_req, res) => {
  try {
    res.json(await crowdsecDashboard({ force: true }));
  } catch (err) {
    res.status(err.status === 403 ? 403 : 502).json({
      error: err.message || 'No pude hablar con CrowdSec.',
      code: err.code || 'CROWDSEC_LAPI',
    });
  }
});

router.get('/crowdsec/ip', async (req, res) => {
  try {
    res.json(await crowdsecLookup(req.query.ip));
  } catch (err) {
    res.status(502).json({ error: err.message || 'No pude consultar esa IP.' });
  }
});

router.delete('/crowdsec/ip', async (req, res) => {
  const ip = normalizeIp(req.body?.ip || req.query.ip);
  if (!ip) return res.status(400).json({ error: 'Indica una IP.' });
  try {
    res.json(await crowdsecUnban(ip));
  } catch (err) {
    res.status(502).json({ error: err.message || 'No pude desbloquear esa IP.' });
  }
});

router.post('/crowdsec/ip', async (req, res) => {
  const ip = normalizeIp(req.body?.ip);
  if (!ip) return res.status(400).json({ error: 'Indica una IP.' });
  try {
    res.json(
      await crowdsecBan(ip, {
        duration: req.body?.duration,
        reason: req.body?.reason,
      }),
    );
  } catch (err) {
    res.status(502).json({ error: err.message || 'No pude bloquear esa IP.' });
  }
});

export default router;
