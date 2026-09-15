import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { requireGaraSession } from '../identity/session.js';
import { requireCrowdsec } from '../identity/requireCapability.js';
import {
  crowdsecAllowAdd,
  crowdsecAllowRemove,
  crowdsecAskAbout,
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

function crowdsecErrorStatus(err) {
  if (err?.code === 'BAD_IP') return 400;
  if (String(err?.message || '').includes('lista blanca')) return 409;
  if (String(err?.message || '').includes('cuenta máquina')) return 403;
  return err?.status === 403 ? 403 : 502;
}

router.get('/crowdsec/dashboard', async (_req, res) => {
  try {
    res.json(await crowdsecDashboard({ force: true }));
  } catch (err) {
    res.status(crowdsecErrorStatus(err)).json({
      error: err.message || 'No pude hablar con CrowdSec.',
      code: err.code || 'CROWDSEC_LAPI',
    });
  }
});

router.get('/crowdsec/ip', async (req, res) => {
  try {
    res.json(await crowdsecLookup(req.query.ip));
  } catch (err) {
    res.status(crowdsecErrorStatus(err)).json({ error: err.message || 'No pude consultar esa IP.' });
  }
});

router.delete('/crowdsec/ip', async (req, res) => {
  const ip = normalizeIp(req.body?.ip || req.query.ip);
  if (!ip) return res.status(400).json({ error: 'Indica una IP.' });
  try {
    res.json(await crowdsecUnban(ip));
  } catch (err) {
    res.status(crowdsecErrorStatus(err)).json({ error: err.message || 'No pude desbloquear esa IP.' });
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
    res.status(crowdsecErrorStatus(err)).json({ error: err.message || 'No pude bloquear esa IP.' });
  }
});

router.post('/crowdsec/allowlist', async (req, res) => {
  try {
    res.json(await crowdsecAllowAdd(req.body?.value || req.body?.ip, { note: req.body?.note }));
  } catch (err) {
    res.status(crowdsecErrorStatus(err)).json({ error: err.message || 'No pude fiar esa IP.' });
  }
});

router.delete('/crowdsec/allowlist', async (req, res) => {
  try {
    res.json(await crowdsecAllowRemove(req.body?.value || req.body?.ip || req.query.value || req.query.ip));
  } catch (err) {
    res.status(crowdsecErrorStatus(err)).json({ error: err.message || 'No pude quitar esa IP de la lista blanca.' });
  }
});

router.post('/crowdsec/ask', async (req, res) => {
  try {
    res.json(
      await crowdsecAskAbout({
        kind: req.body?.kind,
        value: req.body?.value || req.body?.ip || req.body?.scenario,
        question: req.body?.question,
      }),
    );
  } catch (err) {
    res.status(crowdsecErrorStatus(err)).json({ error: err.message || 'No pude responder.' });
  }
});

export default router;
