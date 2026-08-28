import { Router } from 'express';
import { toLlmTools, TOOLS } from '../contracts/tools.js';
import { handleTurn } from '../orchestrator/index.js';
import { undoAction } from '../adapters/undo.js';
import { config } from '../config.js';
import { authStatus, requireGaraApiKey } from '../auth/index.js';
import { runWithIdentity } from '../identity/context.js';
import { requireGaraSession } from '../identity/session.js';
import { getDecryptedLinks } from '../identity/store.js';
import { buildGreeting } from '../present/greeting.js';
import { suggestTitle } from '../present/title.js';
import { transcribeAudioBuffer } from '../voice/transcribe.js';
import { listSpanishNeuralVoices, synthesizeSpeech } from '../voice/speak.js';

const router = Router();

router.use(requireGaraApiKey);
router.use(requireGaraSession);

function identityStore(req) {
  return {
    user: req.garaUser,
    links: getDecryptedLinks(req.garaUser.id),
  };
}

function turnInput(body) {
  const {
    message,
    text,
    history,
    pending,
    lastWrite,
    image,
    attachment,
    fileName,
    fileMime,
    location,
    attachIntent,
    targetFormat,
  } = body || {};
  let userText = message ?? text ?? '';
  if (targetFormat && !/\b(mp3|png|webp|pdf|docx|m4a|aac|ogg|flac|wav|jpg|jpeg|avif)\b/i.test(userText)) {
    userText = userText ? `${userText} a ${targetFormat}` : `a ${targetFormat}`;
  }
  return {
    text: userText,
    history: Array.isArray(history) ? history : [],
    pending: pending ?? null,
    lastWrite: lastWrite ?? null,
    image: image || attachment?.dataUrl || null,
    attachment: attachment || null,
    fileName: fileName || attachment?.name || null,
    fileMime: fileMime || attachment?.mime || null,
    location: location || null,
    attachIntent: attachIntent || null,
    targetFormat: targetFormat || null,
  };
}

function writeSse(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
  if (typeof res.flush === 'function') res.flush();
}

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

router.get('/greeting', async (req, res) => {
  try {
    const result = await runWithIdentity(identityStore(req), () => buildGreeting());
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Error interno' });
  }
});

router.post('/chat/title', async (req, res) => {
  try {
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const title = await suggestTitle(messages);
    res.json({ title });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Error interno' });
  }
});

router.post('/voice/transcribe', async (req, res) => {
  try {
    const audio = String(req.body?.audio || '');
    const mime = String(req.body?.mime || 'audio/webm');
    if (!audio) {
      return res.status(400).json({ error: 'Falta el audio.' });
    }
    const buffer = Buffer.from(audio, 'base64');
    if (!buffer.length) {
      return res.status(400).json({ error: 'Audio vacío.' });
    }
    const links = getDecryptedLinks(req.garaUser.id);
    const linkedApps = Object.keys(links || {}).filter((k) => links[k]);
    const context = Array.isArray(req.body?.context) ? req.body.context : [];
    const text = await transcribeAudioBuffer(buffer, mime, { linkedApps, context });
    res.json({ text });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'No pude transcribir.' });
  }
});

router.get('/voice/voices', async (_req, res) => {
  try {
    const voices = await listSpanishNeuralVoices();
    res.json({ voices });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'No pude listar voces.' });
  }
});

router.post('/voice/speak', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (!text) {
      return res.status(400).json({ error: 'Falta el texto.' });
    }
    const result = await synthesizeSpeech(text, {
      voice: req.body?.voice,
      rate: req.body?.rate,
      pitch: req.body?.pitch,
    });
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'No pude sintetizar voz.' });
  }
});

router.post('/undo', async (req, res) => {
  try {
    const hint = req.body?.action || req.body || {};
    const result = await runWithIdentity(identityStore(req), () => undoAction(hint));
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Error interno' });
  }
});

/**
 * POST /chat
 * body: { message: string, history?: [], pending?: { toolName, arguments }, lastWrite?: object }
 */
router.post('/chat', async (req, res) => {
  try {
    const result = await runWithIdentity(identityStore(req), () => handleTurn(turnInput(req.body)));
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Error interno' });
  }
});

router.post('/chat/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  req.socket?.setNoDelay?.(true);

  const emit = (event) => {
    const type = event.type || 'message';
    const { type: _t, ...rest } = event;
    writeSse(res, type, rest);
  };

  const heartbeat = setInterval(() => {
    if (res.writableEnded || res.destroyed) return;
    res.write(':\n\n');
    if (typeof res.flush === 'function') res.flush();
  }, 12000);

  try {
    await runWithIdentity(identityStore(req), () =>
      handleTurn({
        ...turnInput(req.body),
        onEvent: emit,
      }),
    );
  } catch (err) {
    console.error(err);
    writeSse(res, 'error', { message: err.message || 'Error interno' });
  } finally {
    clearInterval(heartbeat);
    if (!res.writableEnded) res.end();
  }
});

export default router;
