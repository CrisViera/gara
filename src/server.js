import cors from 'cors';
import express from 'express';
import { readFileSync } from 'node:fs';
import { createServer as createHttpsServer } from 'node:https';
import { config } from './config.js';
import { authStatus } from './auth/index.js';
import chatRouter from './routes/chat.js';
import identityRouter from './routes/identity.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '12mb' }));
app.use((err, _req, res, next) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return res.status(413).json({
      error: 'La foto es demasiado grande. Prueba otra o una resolución menor.',
      code: 'PAYLOAD_TOO_LARGE',
    });
  }
  return next(err);
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'gara',
    dryRun: config.dryRun,
    hasGroqKey: Boolean(config.groqApiKey),
    auth: authStatus(),
  });
});

app.use('/api', identityRouter);
app.use('/api', chatRouter);

function listen(server, proto) {
  server.listen(config.port, '0.0.0.0', () => {
    console.log(
      `Gara en ${proto}://0.0.0.0:${config.port} (dryRun=${config.dryRun}, groq=${Boolean(config.groqApiKey)})`,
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
