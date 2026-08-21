import 'dotenv/config';
import { join } from 'node:path';

function boolEnv(name, defaultValue = false) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return defaultValue;
  return String(raw).toLowerCase() !== 'false' && raw !== '0';
}

export const config = {
  port: Number(process.env.PORT || 4050),
  groqApiKey: process.env.GROQ_API_KEY || '',
  /** llama-3.3-70b-versatile está deprecado en Groq (ago 2026) */
  groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
  groqReasoningEffort: process.env.GROQ_REASONING_EFFORT || 'low',
  groqTimeoutMs: Number(process.env.GROQ_TIMEOUT_MS || 20000),
  groqVisionModel: process.env.GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct',
  groqWhisperModel: process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo',
  dryRun: boolEnv('GARA_DRY_RUN', true),
  garaApiKey: process.env.GARA_API_KEY?.trim() || '',
  jwtSecret: process.env.GARA_JWT_SECRET?.trim() || process.env.GARA_API_KEY?.trim() || 'gara-dev-jwt-change-me',
  identityVaultKey: process.env.GARA_VAULT_KEY?.trim() || '',
  identityFile: process.env.GARA_IDENTITY_FILE || join(process.cwd(), 'data', 'identity.json'),
  tlsCert: process.env.GARA_TLS_CERT || '',
  tlsKey: process.env.GARA_TLS_KEY || '',
  apps: {
    mindra: {
      baseUrl: process.env.MINDRA_API_BASE || 'http://localhost:8001/api',
      token: process.env.MINDRA_TOKEN || '',
      appUrl: process.env.MINDRA_APP_URL || 'https://mindra.cristianvieracruz.es',
    },
    igym: {
      baseUrl: process.env.IGYM_API_BASE || 'http://localhost:8000/api',
      token: process.env.IGYM_TOKEN || '',
      appUrl: process.env.IGYM_APP_URL || 'https://igym.cristianvieracruz.es',
    },
    quefalta: {
      baseUrl: process.env.QUEFALTA_API_BASE || 'http://localhost:5000/api',
      token: process.env.QUEFALTA_TOKEN || '',
      apiKey: process.env.QUEFALTA_API_KEY || '',
      familiaId: process.env.QUEFALTA_FAMILIA_ID || '',
      appUrl: process.env.QUEFALTA_APP_URL || 'https://quefalta.cristianvieracruz.es',
    },
    musametrica: {
      baseUrl: process.env.MUSAMETRICA_API_BASE || 'http://localhost:4000/api',
      token: process.env.MUSAMETRICA_TOKEN || '',
      appUrl: process.env.MUSAMETRICA_APP_URL || 'https://musametrica.cristianvieracruz.es',
    },
    questly: {
      baseUrl: process.env.QUESTLY_API_BASE || 'http://localhost:8002/api',
      token: process.env.QUESTLY_TOKEN || '',
      appUrl: process.env.QUESTLY_APP_URL || 'https://questly.cristianvieracruz.es',
    },
  },
};
