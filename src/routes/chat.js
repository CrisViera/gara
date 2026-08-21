import { Router } from 'express';
import { toLlmTools, TOOLS } from '../contracts/tools.js';
import { handleTurn } from '../orchestrator/index.js';
import { config } from '../config.js';
import { authStatus, requireGaraApiKey } from '../auth/index.js';
import { runWithIdentity } from '../identity/context.js';
import { requireGaraSession } from '../identity/session.js';
import { getDecryptedLinks } from '../identity/store.js';

const router = Router();

router.use(requireGaraApiKey);
router.use(requireGaraSession);

router.get('/tools', (_req, res) => {
  res.json({
    service: 'gara',
    tools: TOOLS,
    llm: toLlmTools(false),
    dryRun: config.dryRun,
    auth: authStatus(),
  });
});

router.get('/auth/status', (_req, res) => {
  res.json({ service: 'gara', auth: authStatus(), dryRun: config.dryRun });
});

/**
 * POST /chat
 * body: { message: string, history?: [], pending?: { toolName, arguments } }
 * header opcional: X-Gara-Key
 */
router.post('/chat', async (req, res) => {
  try {
    const { message, text, history, pending } = req.body || {};
    const store = {
      user: req.garaUser,
      links: getDecryptedLinks(req.garaUser.id),
    };
    const result = await runWithIdentity(store, () =>
      handleTurn({
        text: message ?? text ?? '',
        history: Array.isArray(history) ? history : [],
        pending: pending ?? null,
      }),
    );
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Error interno' });
  }
});

export default router;
