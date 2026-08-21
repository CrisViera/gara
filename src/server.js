import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { authStatus } from './auth/index.js';
import chatRouter from './routes/chat.js';
import identityRouter from './routes/identity.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '8mb' }));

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

app.listen(config.port, '0.0.0.0', () => {
  console.log(
    `Gara en http://0.0.0.0:${config.port} (dryRun=${config.dryRun}, groq=${Boolean(config.groqApiKey)})`,
  );
});
