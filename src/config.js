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
const fckAppUrl = process.env.FCK_APP_URL || 'https://fckboringstudy.cristianvieracruz.es';
const easyoutAppUrl = process.env.EASYOUT_APP_URL || 'https://easyout.cristianvieracruz.es';
const carmenAppUrl = process.env.CARMEN_APP_URL || 'https://carmen.cristianvieracruz.es';
const miseAppUrl = process.env.MISE_APP_URL || 'https://mise.cristianvieracruz.es';
const mediaToolsAppUrl =
  process.env.MEDIA_TOOLS_APP_URL || 'https://mediatools.cristianvieracruz.es';
const mediaToolsApiFallback =
  process.env.NODE_ENV === 'production'
    ? 'https://mediatools.cristianvieracruz.es/api'
    : 'http://127.0.0.1:4321/api';

const llmProviderRaw = String(process.env.LLM_PROVIDER || '').trim().toLowerCase();
const llmProvider =
  llmProviderRaw === 'openai' || llmProviderRaw === 'groq'
    ? llmProviderRaw
    : process.env.OPENAI_API_KEY
      ? 'openai'
      : process.env.GROQ_API_KEY
        ? 'groq'
        : 'openai';

const openaiDefaults = {
  apiKey: process.env.OPENAI_API_KEY || '',
  model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  chatModel: process.env.OPENAI_CHAT_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini',
  visionModel: process.env.OPENAI_VISION_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini',
  whisperModel: process.env.OPENAI_WHISPER_MODEL || 'whisper-1',
  whisperRepairModel:
    process.env.OPENAI_WHISPER_REPAIR_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini',
};

const groqDefaults = {
  apiKey: process.env.GROQ_API_KEY || '',
  /** Plan/tools: 20B. llama-3.3-70b-versatile apagado en Groq (2026-08-16). */
  model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
  /** Voz/síntesis: 120B por defecto (mejor fidelidad en free tier). */
  chatModel: process.env.GROQ_CHAT_MODEL || 'openai/gpt-oss-120b',
  /** Scout apagado 2026-07-17; Qwen 3.6 es el reemplazo multimodal recomendado. */
  visionModel: process.env.GROQ_VISION_MODEL || 'qwen/qwen3.6-27b',
  /** whisper-large-v3 (no turbo) suele acertar más en nombres propios; turbo = más rápido. */
  whisperModel: process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3',
  whisperRepairModel: process.env.GROQ_WHISPER_REPAIR_MODEL || process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
};

const activeLlm = llmProvider === 'openai' ? openaiDefaults : groqDefaults;

export const config = {
  port: Number(process.env.PORT || 4050),
  /** openai | groq — por defecto openai si hay OPENAI_API_KEY. */
  llmProvider,
  llmApiKey: activeLlm.apiKey,
  llmModel: activeLlm.model,
  llmChatModel: activeLlm.chatModel,
  llmVisionModel: activeLlm.visionModel,
  llmWhisperModel: activeLlm.whisperModel,
  llmWhisperRepairModel: activeLlm.whisperRepairModel,
  llmTimeoutMs: Number(process.env.LLM_TIMEOUT_MS || process.env.GROQ_TIMEOUT_MS || 20000),
  llmWhisperLanguage: process.env.LLM_WHISPER_LANGUAGE || process.env.GROQ_WHISPER_LANGUAGE || 'es',
  llmWhisperPrompt: process.env.LLM_WHISPER_PROMPT || process.env.GROQ_WHISPER_PROMPT || '',
  llmWhisperRepair: boolEnv('LLM_WHISPER_REPAIR', boolEnv('GROQ_WHISPER_REPAIR', true)),
  groqReasoningEffort: process.env.GROQ_REASONING_EFFORT || 'low',
  /** Alias legacy (tests / health). */
  groqApiKey: activeLlm.apiKey,
  groqModel: activeLlm.model,
  groqChatModel: activeLlm.chatModel,
  groqTimeoutMs: Number(process.env.LLM_TIMEOUT_MS || process.env.GROQ_TIMEOUT_MS || 20000),
  groqVisionModel: activeLlm.visionModel,
  groqWhisperModel: activeLlm.whisperModel,
  groqWhisperLanguage: process.env.LLM_WHISPER_LANGUAGE || process.env.GROQ_WHISPER_LANGUAGE || 'es',
  groqWhisperPrompt: process.env.LLM_WHISPER_PROMPT || process.env.GROQ_WHISPER_PROMPT || '',
  groqWhisperRepair: boolEnv('LLM_WHISPER_REPAIR', boolEnv('GROQ_WHISPER_REPAIR', true)),
  groqWhisperRepairModel: activeLlm.whisperRepairModel,
  /** Voz neural TTS (Microsoft Edge). */
  garaTtsVoice: process.env.GARA_TTS_VOICE || 'es-ES-ElviraNeural',
  planHistoryLimit: Number(process.env.GARA_PLAN_HISTORY || 28),
  synthHistoryLimit: Number(process.env.GARA_SYNTH_HISTORY || 16),
  planMaxTokens: Number(process.env.GARA_PLAN_MAX_TOKENS_CTX || 7000),
  synthMaxTokensCtx: Number(process.env.GARA_SYNTH_MAX_TOKENS_CTX || 5500),
  synthMaxTokens: Number(process.env.GARA_SYNTH_MAX_TOKENS || 800),
  chatMaxTokens: Number(process.env.GARA_CHAT_MAX_TOKENS || 600),
  synthTemperature: Number(process.env.GARA_SYNTH_TEMPERATURE || 0.58),
  chatTemperature: Number(process.env.GARA_CHAT_TEMPERATURE || 0.65),
  dryRun: boolEnv('GARA_DRY_RUN', process.env.NODE_ENV !== 'production'),
  garaApiKey: process.env.GARA_API_KEY?.trim() || '',
  jwtSecret: process.env.GARA_JWT_SECRET?.trim() || process.env.GARA_API_KEY?.trim() || 'gara-dev-jwt-change-me',
  identityVaultKey: process.env.GARA_VAULT_KEY?.trim() || '',
  vapidPublicKey: process.env.GARA_VAPID_PUBLIC_KEY?.trim() || '',
  vapidPrivateKey: process.env.GARA_VAPID_PRIVATE_KEY?.trim() || '',
  vapidSubject: process.env.GARA_VAPID_SUBJECT?.trim() || 'mailto:gara@localhost',
  identityFile: process.env.GARA_IDENTITY_FILE || join(process.cwd(), 'data', 'identity.json'),
  conversionsDir: process.env.GARA_CONVERSIONS_DIR || join(process.cwd(), 'data', 'conversions'),
  maxAttachmentBytes: Number(process.env.GARA_MAX_ATTACHMENT_BYTES || 20 * 1024 * 1024),
  tlsCert: process.env.GARA_TLS_CERT || '',
  tlsKey: process.env.GARA_TLS_KEY || '',
  crowdsec: {
    lapiUrl: String(process.env.CROWDSEC_LAPI_URL || '').replace(/\/$/, ''),
    apiKey: process.env.CROWDSEC_LAPI_KEY || '',
    machineId: process.env.CROWDSEC_MACHINE_ID || '',
    password: process.env.CROWDSEC_MACHINE_PASSWORD || '',
  },
  openaiAdminKey: process.env.OPENAI_ADMIN_KEY?.trim() || '',
  openaiOrgId: process.env.OPENAI_ORG_ID?.trim() || '',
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
    fck: {
      baseUrl: resolveApiBase(process.env.FCK_API_BASE, fckAppUrl, 'http://localhost:3000/api'),
      token: process.env.FCK_TOKEN || '',
      appUrl: fckAppUrl,
    },
    easyout: {
      baseUrl: resolveApiBase(process.env.EASYOUT_API_BASE, easyoutAppUrl, 'http://localhost:8000/api'),
      token: process.env.EASYOUT_TOKEN || '',
      appUrl: easyoutAppUrl,
    },
    carmen: {
      baseUrl: resolveApiBase(process.env.CARMEN_API_BASE, carmenAppUrl, 'http://localhost:4055/api'),
      token: process.env.CARMEN_TOKEN || '',
      appUrl: carmenAppUrl,
    },
    mise: {
      baseUrl: resolveApiBase(process.env.MISE_API_BASE, miseAppUrl, 'http://localhost:4310/api'),
      token: process.env.MISE_TOKEN || '',
      apiKey: process.env.MISE_GARA_API_KEY || '',
      appUrl: miseAppUrl,
    },
    mediatools: {
      apiBase: resolveApiBase(process.env.MEDIA_TOOLS_API_BASE, mediaToolsAppUrl, mediaToolsApiFallback),
      appUrl: mediaToolsAppUrl.replace(/\/$/, ''),
    },
  },
};

export { resolveApiBase, isLoopbackUrl };
