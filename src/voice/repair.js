import Groq from 'groq-sdk';
import { config } from '../config.js';

let client;

function getClient() {
  if (!config.groqApiKey) return null;
  if (!client) {
    client = new Groq({
      apiKey: config.groqApiKey,
      timeout: Math.min(config.groqTimeoutMs || 20000, 12000),
      maxRetries: 0,
    });
  }
  return client;
}

/** Patrones típicos de alucinación fonética de Whisper en español conversacional. */
export const SUSPICIOUS_TRANSCRIPT =
  /\b(llamar\s+a\s+un\s+gato|llama\s+a\s+un\s+gato|sharlar|charlar\s+con\s+gato|hablar\s+con\s+gato|ai[\s-]?jim|i[\s-]?jim|que[\s-]?falta|min[\s-]?dra|quest[\s-]?li)\b/i;

function formatContext(context = []) {
  return (context || [])
    .slice(-5)
    .map((m) => {
      const role = m.role === 'assistant' || m.role === 'gara' ? 'Gara' : 'Usuario';
      const text = String(m.content || m.text || '').trim();
      return text ? `${role}: ${text}` : '';
    })
    .filter(Boolean)
    .join('\n')
    .slice(0, 900);
}

function cleanRepairOutput(raw, original) {
  let out = String(raw || '')
    .replace(/^["'«""]+|["'»""]+$/g, '')
    .replace(/^(transcripción|texto|corrección)\s*:\s*/i, '')
    .trim();
  if (!out) return original;
  if (out.length > Math.max(original.length * 2.5, original.length + 120)) return original;
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Corrige errores fonéticos obvios de Whisper usando un LLM rápido.
 * Si falla la red o no hay clave, devuelve el texto original.
 */
export async function repairTranscript(raw, { context = [] } = {}) {
  const original = String(raw || '').trim();
  if (!original || !config.groqWhisperRepair) return original;

  const groq = getClient();
  if (!groq) return original;

  const ctx = formatContext(context);
  const userBlock = ctx
    ? `Contexto reciente de la conversación:\n${ctx}\n\nTranscripción de voz (puede tener errores):\n${original}`
    : `Transcripción de voz (puede tener errores):\n${original}`;

  try {
    const completion = await groq.chat.completions.create({
      model: config.groqWhisperRepairModel,
      temperature: 0,
      max_tokens: Math.min(320, Math.max(48, original.length + 40)),
      messages: [
        {
          role: 'system',
          content:
            'Corriges transcripciones de voz en español de España. El usuario habla con Gara, asistente personal. ' +
            'Arregla solo errores fonéticos u homófonos obvios (Whisper). No inventes intenciones ni añadas frases. ' +
            'Conserva nombres de apps: Gara, Mindra, iGym, QueFalta, Questly, Musametrica, MediaTools. ' +
            'Ejemplos: "llamar a un gato" → "charlar un rato"; "ai jim" → "iGym"; "ponlo en que falta" → "ponlo en QueFalta". ' +
            'Si el texto ya tiene sentido, devuélvelo igual. Responde solo con el texto final, sin comillas ni explicación.',
        },
        { role: 'user', content: userBlock },
      ],
    });
    return cleanRepairOutput(completion.choices[0]?.message?.content, original);
  } catch {
    return original;
  }
}

export function shouldRetryWhisper(text) {
  return SUSPICIOUS_TRANSCRIPT.test(String(text || ''));
}
