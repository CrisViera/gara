import cors from 'cors';
import express from 'express';
import { readFileSync } from 'node:fs';
import { createServer as createHttpsServer } from 'node:https';
import { config } from './config.js';
import { corsOriginDelegate } from './lib/cors.js';
import { authStatus } from './auth/index.js';
import { validateStartup } from './startup/validate.js';
import { startScheduler } from './scheduler/index.js';
import chatRouter from './routes/chat.js';
import identityRouter from './routes/identity.js';
import downloadsRouter from './routes/downloads.js';
import analyticsRouter from './routes/analytics.js';
import crowdsecRouter from './routes/crowdsec.js';
import openaiCostsRouter from './routes/openaiCosts.js';
import opsRouter from './routes/ops.js';
import hostRouter from './routes/host.js';
import mediaRouter from './routes/media.js';
import deviceRouter from './routes/device.js';
import { crowdsecConfigured } from './crowdsec/client.js';
import { openaiAdminConfigured } from './openai/costs.js';

const app = express();
app.use(cors({ origin: corsOriginDelegate(process.env.CORS_ORIGINS) }));
app.use(express.json({ limit: '22mb' }));
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (!req.path.startsWith('/api') && req.path !== '/health') return;
    const line = {
      ts: new Date().toISOString(),
      method: req.method,
      path: req.path,
      status: res.statusCode,
      ms: Date.now() - start,
    };
    if (res.statusCode >= 500) console.error(JSON.stringify(line));
    else console.log(JSON.stringify(line));
  });
  next();
});
app.use((err, _req, res, next) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return res.status(413).json({
      error: 'La foto es demasiado grande. Prueba otra o una resolución menor.',
      code: 'PAYLOAD_TOO_LARGE',
    });
  }
  return next(err);
});

app.get('/health', async (_req, res) => {
  const apps = {};
  for (const [key, appCfg] of Object.entries(config.apps)) {
    const base = String(appCfg.apiBase || appCfg.baseUrl || '');
    let reach = 'skip';
    if (base && !base.includes('localhost') && !base.includes('127.0.0.1')) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 2500);
        const r = await fetch(`${base.replace(/\/$/, '')}/`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: ctrl.signal,
        }).catch(() => null);
        clearTimeout(timer);
        reach = r ? `http_${r.status}` : 'unreachable';
      } catch {
        reach = 'unreachable';
      }
    } else if (base) {
      reach = 'loopback';
    }
    apps[key] = { baseUrl: base, reach, hasToken: Boolean(appCfg.token) };
  }
  res.json({
    ok: true,
    service: 'gara',
    dryRun: config.dryRun,
    hasLlmKey: Boolean(config.llmApiKey),
    llmProvider: config.llmProvider,
    hasGroqKey: Boolean(config.llmApiKey),
    auth: authStatus(),
    crowdsec: { configured: crowdsecConfigured() },
    openaiCosts: { configured: openaiAdminConfigured() },
    apps,
  });
});

// El Bridge del iPhone va primero: el atajo no usa X-Gara-Key ni la sesión JWT.
app.use('/api', deviceRouter);
app.use('/api', identityRouter);
app.use('/api', chatRouter);
app.use('/api', downloadsRouter);
app.use('/api', analyticsRouter);
app.use('/api', crowdsecRouter);
app.use('/api', openaiCostsRouter);
app.use('/api', opsRouter);
app.use('/api', hostRouter);
app.use('/api', mediaRouter);

function listen(server, proto) {
  try {
    validateStartup();
  } catch (err) {
    console.error(err.message || err);
    process.exit(1);
  }
  startScheduler();
  server.listen(config.port, '0.0.0.0', () => {
    console.log(
      `Gara en ${proto}://0.0.0.0:${config.port} (dryRun=${config.dryRun}, llm=${config.llmProvider}:${Boolean(config.llmApiKey)})`,
    );
  });
}

if (config.tlsCert && config.tlsKey) {
  listen(
    createHttpsServer(
      {
        cert: readFileSync(config.tlsCert),
        key: readFileSync(config.tlsKey),
      },
      app,
    ),
    'https',
  );
} else {
  listen(app, 'http');
}
