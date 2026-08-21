import Groq from 'groq-sdk';
import { config } from '../config.js';
import { toLlmTools } from '../contracts/tools.js';
import { describeLinkStatus } from '../identity/catalog.js';
import { getIdentity } from '../identity/context.js';
import { buildSystemPrompt, buildSynthPrompt } from '../prompts/system.js';

let client;

function getClient() {
  if (!config.groqApiKey) {
    throw new Error('Falta GROQ_API_KEY en el entorno');
  }
  if (!client) {
    client = new Groq({ apiKey: config.groqApiKey });
  }
  return client;
}

/**
 * @param {{ role: string, content: string }[]} messages
 */
export async function planWithLlm(messages) {
  const { linkedLabels, unlinkedLabels } = describeLinkStatus(getIdentity()?.links || {});
  const system = buildSystemPrompt({ dryRun: config.dryRun, linkedLabels, unlinkedLabels });
  try {
    const completion = await getClient().chat.completions.create({
      model: config.groqModel,
      temperature: 0.3,
      max_tokens: 2048,
      tools: toLlmTools(false),
      tool_choice: 'auto',
      messages: [{ role: 'system', content: system }, ...messages],
    });

    const msg = completion.choices[0]?.message;
    const toolCalls = sanitizeToolCalls(
      (msg?.tool_calls || []).map((tc) => ({
        id: tc.id,
        name: tc.function?.name,
        arguments: safeJson(tc.function?.arguments),
      })),
    );

    return {
      content: msg?.content ?? null,
      toolCalls,
      raw: msg,
    };
  } catch (err) {
    const recovered = tryRecoverFailedToolGeneration(err);
    if (recovered) {
      return recovered;
    }
    const detail = err?.error?.message || err?.message || 'Error desconocido del modelo';
    const wrapped = new Error(detail);
    wrapped.cause = err;
    wrapped.data = err?.error || err;
    throw wrapped;
  }
}

/**
 * Respuesta humana final (sin tools).
 * @param {{ userText: string, history?: object[], actionsSummary: string, draft?: string|null }} input
 */
export async function synthesizeReply(input) {
  if (!config.groqApiKey) {
    return null;
  }

  const history = (input.history || []).slice(-8);
  const userBlock = [
    `Mensaje del usuario: ${input.userText}`,
    `Resumen interno de lo ocurrido (no lo copies literal):\n${input.actionsSummary}`,
    input.draft ? `Borrador opcional del planificador:\n${input.draft}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const completion = await getClient().chat.completions.create({
      model: config.groqModel,
      temperature: 0.55,
      max_tokens: 400,
      messages: [
        { role: 'system', content: buildSynthPrompt() },
        ...history,
        { role: 'user', content: userBlock },
      ],
    });
    const text = completion.choices[0]?.message?.content?.trim();
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Charla pura cuando falla el planificador o no hace falta tool.
 */
export async function chatAsPerson(messages) {
  if (!config.groqApiKey) return null;
  try {
    const completion = await getClient().chat.completions.create({
      model: config.groqModel,
      temperature: 0.6,
      max_tokens: 400,
      messages: [
        {
          role: 'system',
          content:
            'Eres Gara, una persona cercana. Español natural, breve, sin tools ni tecnicismos. Si preguntan qué haces, explica con calidez que le ayudas con sus apps del día a día.',
        },
        ...messages,
      ],
    });
    return completion.choices[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

/** Corrige args inválidos frecuentes antes de enviarlos al gate. */
export function sanitizeToolCalls(calls) {
  return (calls || []).map((call) => {
    if (call.name === 'ask_clarification') {
      const options = Array.isArray(call.arguments?.options)
        ? call.arguments.options.slice(0, 5).map((o) => String(o).slice(0, 80))
        : [];
      return {
        ...call,
        arguments: {
          question: String(call.arguments?.question || '¿A qué te refieres?').slice(0, 240),
          options: options.length >= 2 ? options : ['Mindra', 'iGym', 'QueFalta'],
        },
      };
    }
    return call;
  });
}

function tryRecoverFailedToolGeneration(err) {
  const payload = err?.error || err?.data || {};
  const failed = payload.failed_generation;
  if (!failed || typeof failed !== 'string') return null;

  try {
    const parsed = JSON.parse(failed);
    const name = parsed.name;
    const args = parsed.arguments || {};
    if (!name) return null;
    const [call] = sanitizeToolCalls([{ id: 'recovered', name, arguments: args }]);
    return { content: null, toolCalls: [call], recovered: true };
  } catch {
    return null;
  }
}

function safeJson(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return { _parse_error: true, raw: String(raw) };
  }
}
