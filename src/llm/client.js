import OpenAI, { toFile as openaiToFile } from 'openai';
import Groq, { toFile as groqToFile } from 'groq-sdk';
import { config } from '../config.js';

let client;
let whisperClient;

export function hasLlmKey() {
  return Boolean(config.llmApiKey);
}

export function isOpenAiProvider() {
  return config.llmProvider === 'openai';
}

/**
 * Cliente chat/completions (OpenAI o Groq; APIs compatibles).
 */
export function getChatClient({ timeoutMs } = {}) {
  if (!config.llmApiKey) {
    throw new Error(
      isOpenAiProvider()
        ? 'Falta OPENAI_API_KEY en el entorno'
        : 'Falta GROQ_API_KEY en el entorno',
    );
  }
  const timeout = timeoutMs ?? config.llmTimeoutMs;
  if (!client) {
    if (isOpenAiProvider()) {
      client = new OpenAI({
        apiKey: config.llmApiKey,
        timeout,
        maxRetries: 0,
      });
    } else {
      client = new Groq({
        apiKey: config.llmApiKey,
        timeout,
        maxRetries: 0,
      });
    }
  }
  return client;
}

export function getOptionalChatClient(opts) {
  if (!config.llmApiKey) return null;
  try {
    return getChatClient(opts);
  } catch {
    return null;
  }
}

/** Cliente audio (Whisper). Misma clave/proveedor. */
export function getWhisperClient() {
  if (!config.llmApiKey) return null;
  if (!whisperClient) {
    if (isOpenAiProvider()) {
      whisperClient = new OpenAI({
        apiKey: config.llmApiKey,
        timeout: config.llmTimeoutMs,
        maxRetries: 1,
      });
    } else {
      whisperClient = new Groq({
        apiKey: config.llmApiKey,
        timeout: config.llmTimeoutMs,
        maxRetries: 1,
      });
    }
  }
  return whisperClient;
}

export async function toAudioFile(buffer, filename, type) {
  if (isOpenAiProvider()) {
    return openaiToFile(buffer, filename, { type });
  }
  return groqToFile(buffer, filename, { type });
}

/** Params extra solo válidos en modelos Groq tipo gpt-oss / qwen3. */
export function withProviderParams(params = {}) {
  const model = params.model || config.llmModel;
  const out = { ...params, model };
  if (!isOpenAiProvider()) {
    const id = String(model || '');
    if (id.includes('gpt-oss') || id.includes('qwen3')) {
      out.reasoning_effort = config.groqReasoningEffort || 'low';
      out.include_reasoning = false;
    }
  }
  return out;
}
