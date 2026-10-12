import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { requireGaraSession } from '../identity/session.js';
import { requireOpsOwner } from '../identity/requireCapability.js';
import { crowdsecDashboard } from '../crowdsec/client.js';
import { openaiCostsDashboard } from '../openai/costs.js';
import { crowdsecTone, openaiTone } from '../ops/tone.js';
import { getHostView } from '../ops/hostSample.js';

const router = Router();
router.use(requireGaraApiKey);
router.use(requireGaraSession);
router.use(requireOpsOwner);

router.get('/ops/status', async (_req, res) => {
  try {
    const [crowdsec, openai] = await Promise.all([
      crowdsecDashboard().catch((err) => ({
        configured: false,
        motor: { ok: false },
        error: err.message,
      })),
      openaiCostsDashboard({ days: 7 }).catch((err) => ({
        configured: false,
        error: err.message,
      })),
    ]);
    const host = getHostView();
    const { houseHealth } = await import('../reliability/health.js');
    const { listCircuits } = await import('../reliability/circuitBreaker.js');
    const { flags } = await import('../reliability/util.js');
    let house = null;
    try {
      house = await houseHealth();
    } catch (err) {
      house = { error: err.message };
    }
    res.json({
      crowdsec: {
        configured: Boolean(crowdsec.configured),
        motorOk: Boolean(crowdsec.motor?.ok),
        alertsToday: crowdsec.alertsToday || 0,
        bans: crowdsec.bans || { total: 0 },
        tone: crowdsecTone(crowdsec),
      },
      openai: {
        configured: Boolean(openai.configured),
        today: openai.today || 0,
        last7: openai.last7 || 0,
        tone: openaiTone(openai),
      },
      host: {
        tone: host.tone,
        cpu: host.current?.cpu ?? null,
        mem: host.current?.mem?.pct ?? null,
        disk: host.current?.disk?.pct ?? null,
      },
      house: {
        flags: flags(),
        circuits: listCircuits(),
        queueCount: house?.queueCount || 0,
        apps: house?.results || [],
        mensaje: house?.mensaje || null,
        error: house?.error || null,
      },
    });
  } catch (err) {
    res.status(502).json({ error: err.message || 'No pude leer el estado de ops.' });
  }
});

export default router;
