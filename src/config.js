import 'dotenv/config';
import { join } from 'node:path';

function boolEnv(name, defaultValue = false) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return defaultValue;
  return String(raw).toLowerCase() !== 'false' && raw !== '0';
}

function isLoopbackUrl(url) {
  return /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:|\/|$)/i.test(String(url || ''));
}

/**
 * En Docker/producción, localhost apunta al propio contenedor (no a iGym/Mindra).
 * Si la base resulta loopback, usamos la URL pública de la app + /api.
 */
function resolveApiBase(envBase, appUrl, fallbackLocal) {
  const configured = String(envBase || '').trim() || fallbackLocal;
  const publicApp = String(appUrl || '').trim().replace(/\/$/, '');
  const forcePublic =
    boolEnv('GARA_FORCE_PUBLIC_APIS', false) ||
    (process.env.NODE_ENV === 'production' && process.env.GARA_ALLOW_LOOPBACK !== '1');
  if (forcePublic && isLoopbackUrl(configured) && publicApp) {
    return `${publicApp}/api`;
  }
  return configured.replace(/\/$/, '');
}

const mindraAppUrl = process.env.MINDRA_APP_URL || 'https://mindra.cristianvieracruz.es';
const igymAppUrl = process.env.IGYM_APP_URL || 'https://igym.cristianvieracruz.es';
const quefaltaAppUrl = process.env.QUEFALTA_APP_URL || 'https://quefalta.cristianvieracruz.es';
const musametricaAppUrl = process.env.MUSAMETRICA_APP_URL || 'https://musametrica.cristianvieracruz.es';
const questlyAppUrl = process.env.QUESTLY_APP_URL || 'https://questly.cristianvieracruz.es';

export const config = {
  port: Number(process.env.PORT || 4050),
  groqApiKey: process.env.GROQ_API_KEY || '',
  /** llama-3.3-70b-versatile está deprecado en Groq (ago 2026) */
  groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
  /** Voz/síntesis: por defecto el mismo; se puede separar con GROQ_CHAT_MODEL */
  groqChatModel: process.env.GROQ_CHAT_MODEL || process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
  groqReasoningEffort: process.env.GROQ_REASONING_EFFORT || 'low',
  groqTimeoutMs: Number(process.env.GROQ_TIMEOUT_MS || 20000),
  groqVisionModel: process.env.GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct',
  groqWhisperModel: process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo',
  planHistoryLimit: Number(process.env.GARA_PLAN_HISTORY || 28),
  synthHistoryLimit: Number(process.env.GARA_SYNTH_HISTORY || 16),
  planMaxTokens: Number(process.env.GARA_PLAN_MAX_TOKENS_CTX || 7000),
  synthMaxTokensCtx: Number(process.env.GARA_SYNTH_MAX_TOKENS_CTX || 5500),
  synthMaxTokens: Number(process.env.GARA_SYNTH_MAX_TOKENS || 800),
  chatMaxTokens: Number(process.env.GARA_CHAT_MAX_TOKENS || 600),
  synthTemperature: Number(process.env.GARA_SYNTH_TEMPERATURE || 0.58),
  chatTemperature: Number(process.env.GARA_CHAT_TEMPERATURE || 0.65),
  dryRun: boolEnv('GARA_DRY_RUN', true),
  garaApiKey: process.env.GARA_API_KEY?.trim() || '',
  jwtSecret: process.env.GARA_JWT_SECRET?.trim() || process.env.GARA_API_KEY?.trim() || 'gara-dev-jwt-change-me',
  identityVaultKey: process.env.GARA_VAULT_KEY?.trim() || '',
  identityFile: process.env.GARA_IDENTITY_FILE || join(process.cwd(), 'data', 'identity.json'),
  tlsCert: process.env.GARA_TLS_CERT || '',
  tlsKey: process.env.GARA_TLS_KEY || '',
  apps: {
    mindra: {
      baseUrl: resolveApiBase(process.env.MINDRA_API_BASE, mindraAppUrl, 'http://localhost:8001/api'),
      token: process.env.MINDRA_TOKEN || '',
      appUrl: mindraAppUrl,
    },
    igym: {
      baseUrl: resolveApiBase(process.env.IGYM_API_BASE, igymAppUrl, 'http://localhost:8000/api'),
      token: process.env.IGYM_TOKEN || '',
      appUrl: igymAppUrl,
    },
    quefalta: {
      baseUrl: resolveApiBase(process.env.QUEFALTA_API_BASE, quefaltaAppUrl, 'http://localhost:5001/api'),
      token: process.env.QUEFALTA_TOKEN || '',
      apiKey: process.env.QUEFALTA_API_KEY || '',
      familiaId: process.env.QUEFALTA_FAMILIA_ID || '',
      appUrl: quefaltaAppUrl,
    },
    musametrica: {
      baseUrl: resolveApiBase(process.env.MUSAMETRICA_API_BASE, musametricaAppUrl, 'http://localhost:4000/api'),
      token: process.env.MUSAMETRICA_TOKEN || '',
      appUrl: musametricaAppUrl,
    },
    questly: {
      baseUrl: resolveApiBase(process.env.QUESTLY_API_BASE, questlyAppUrl, 'http://localhost:8002/api'),
      token: process.env.QUESTLY_TOKEN || '',
      appUrl: questlyAppUrl,
    },
  },
};

export { resolveApiBase, isLoopbackUrl };
