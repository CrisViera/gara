import Groq from 'groq-sdk';
import { config } from '../config.js';
import { toLlmTools } from '../contracts/tools.js';
import { describeLinkStatus } from '../identity/catalog.js';
import { getIdentity } from '../identity/context.js';
import { firstName } from '../identity/name.js';
import { getMemory, memoryPromptLines } from '../memory/store.js';
import { buildSystemPrompt, buildSynthPrompt, identityInstructions } from '../prompts/system.js';
import { buildModelHistory, sliceByTokens, sliceForSynth, sliceHistory } from './context.js';

let client;

function getClient() {
  if (!config.groqApiKey) {
    throw new Error('Falta GROQ_API_KEY en el entorno');
  }
  if (!client) {
    client = new Groq({
      apiKey: config.groqApiKey,
      timeout: config.groqTimeoutMs,
      maxRetries: 0,
    });
  }
  return client;
}

function usesReasoning(model) {
  const id = String(model || '');
  return id.includes('gpt-oss') || id.includes('qwen3');
}

function completionParams(extra = {}) {
  const model = extra.model || config.groqModel;
  const params = {
    ...extra,
    model,
  };
  if (usesReasoning(model)) {
    params.reasoning_effort = config.groqReasoningEffort || 'low';
    params.include_reasoning = false;
  }
  return params;
}

/**
 * @param {{ role: string, content: string }[]} messages
 * @param {{ threadSummary?: string }} [opts]
 */
export async function planWithLlm(messages, opts = {}) {
  const identity = getIdentity();
  const { linkedLabels, unlinkedLabels } = describeLinkStatus(identity?.links || {});
  const mem = getMemory(identity?.user?.id);
  const memoryLines = memoryPromptLines(mem);
  const userName = firstName(identity?.user);
  const loc = identity?.location;
  const placeSummary = loc?.summary || loc?.label || '';
  const threadSummary = opts.threadSummary || mem?.threadSummary || '';
  const system = buildSystemPrompt({
    dryRun: config.dryRun,
    linkedLabels,
    unlinkedLabels,
    memoryLines,
    userName,
    placeSummary,
    threadSummary,
  });
  try {
    const completion = await getClient().chat.completions.create(
      completionParams({
        model: config.groqModel,
        temperature: 0.3,
        max_tokens: 700,
        tools: toLlmTools(false),
        tool_choice: 'auto',
        messages: [
          { role: 'system', content: system },
          ...sliceByTokens(
            sliceHistory(messages, config.planHistoryLimit + 10),
            config.planMaxTokens,
          ),
        ],
      }),
    );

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

async function collectText({ temperature, max_tokens, messages, onToken, model }) {
  const stream = typeof onToken === 'function';
  const completion = await getClient().chat.completions.create(
    completionParams({
      model: model || config.groqChatModel,
      temperature,
      max_tokens,
      messages,
      stream,
    }),
  );
  if (!stream) {
    return completion.choices[0]?.message?.content?.trim() || null;
  }
  let acc = '';
  for await (const chunk of completion) {
    const delta = chunk.choices[0]?.delta?.content || '';
    if (!delta) continue;
    acc += delta;
    onToken(delta);
  }
  return acc.trim() || null;
}

export async function generateCreativeText({ system, user, maxTokens = 500 } = {}) {
  if (!config.groqApiKey) return null;
  try {
    return await collectText({
      temperature: 0.8,
      max_tokens: maxTokens,
      model: config.groqChatModel,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    });
  } catch {
    return null;
  }
}

/**
 * Respuesta humana final (sin tools).
 * @param {{ userText: string, history?: object[], actionsSummary: string, draft?: string|null, verifiedBlocks?: string[], threadSummary?: string, onToken?: function }} input
 */
export async function synthesizeReply(input) {
  if (!config.groqApiKey) {
    return null;
  }

  const history = buildModelHistory(input.history || [], input.userText || '', {
    maxTokens: config.synthMaxTokensCtx,
    synthLimit: config.synthHistoryLimit,
  });
  const verified = (input.verifiedBlocks || []).filter(Boolean).join('\n\n');
  const mem = getMemory(getIdentity()?.user?.id);
  const personBits = [
    mem?.styleNotes ? `Estilo: ${mem.styleNotes}` : '',
    mem?.chatAgreements?.length ? `Acuerdos: ${mem.chatAgreements.slice(0, 4).join('; ')}` : '',
    mem?.durableFacts?.length ? `Hechos: ${mem.durableFacts.slice(0, 4).join('; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const userBlock = [
    `Mensaje del usuario: ${input.userText}`,
    personBits ? `Memoria de persona:\n${personBits}` : '',
    input.threadSummary ? `Contexto del hilo:\n${input.threadSummary}` : '',
    `Resumen interno de lo ocurrido (no lo copies literal; úsalo como verdad):\n${input.actionsSummary}`,
    verified
      ? `Datos ya verificados (conserva el orden y los saltos de línea; puedes suavizar el tono pero no inventes ni omitas ítems):\n${verified}`
      : '',
    input.draft ? `Borrador opcional del planificador:\n${input.draft}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    return await collectText({
      temperature: config.synthTemperature,
      max_tokens: config.synthMaxTokens,
      model: config.groqChatModel,
      messages: [
        { role: 'system', content: buildSynthPrompt({ userName: firstName(getIdentity()?.user) }) },
        ...history,
        { role: 'user', content: userBlock },
      ],
      onToken: input.onToken,
    });
  } catch {
    return null;
  }
}

/**
 * Charla pura cuando falla el planificador o no hace falta tool.
 */
export async function chatAsPerson(messages, extra = {}) {
  if (!config.groqApiKey) return null;
  const userName = firstName(getIdentity()?.user);
  const who = identityInstructions(userName);
  const mem = getMemory(getIdentity()?.user?.id);
  const threadBit = mem?.threadSummary
    ? ` Contexto reciente del hilo: ${mem.threadSummary}`
    : mem?.lastThreadTopic
      ? ` Tema reciente: ${mem.lastThreadTopic}.`
      : '';
  const styleBit = mem?.styleNotes ? ` Estilo preferido: ${mem.styleNotes}.` : '';
  const agreeBit = mem?.chatAgreements?.length
    ? ` Acuerdos: ${mem.chatAgreements.slice(0, 3).join('; ')}.`
    : '';
  try {
    return await collectText({
      temperature: config.chatTemperature,
      max_tokens: config.chatMaxTokens,
      model: config.groqChatModel,
      messages: [
        {
          role: 'system',
          content: `Eres Gara, una asistente cercana. Español natural, clara, sin tools ni tecnicismos. ${who}${threadBit}${styleBit}${agreeBit} Si preguntan qué haces, explica con calidez que le ayudas con sus apps del día a día. Si hay varios datos, ordénalos en líneas.`,
        },
        ...buildModelHistory(messages, messages.at(-1)?.content || '', {
          maxTokens: config.planMaxTokens,
          synthLimit: config.planHistoryLimit,
        }),
      ],
      onToken: extra?.onToken,
    });
  } catch {
    return null;
  }
}

/** Resumen corto del hilo (1 párrafo) con el modelo de voz. */
export async function summarizeThreadWithLlm(history = [], { topic = '' } = {}) {
  if (!config.groqApiKey) return null;
  const recent = sliceForSynth(history, 12);
  if (recent.length < 2) return null;
  const transcript = recent
    .map((m) => `${m.role === 'user' ? 'Usuario' : 'Gara'}: ${m.content}`)
    .join('\n')
    .slice(0, 2800);
  try {
    const text = await collectText({
      temperature: 0.3,
      max_tokens: 120,
      model: config.groqChatModel,
      messages: [
        {
          role: 'system',
          content:
            'Resume en 1 párrafo corto (máx. 60 palabras) el hilo de chat en español. Solo hechos y tema. Sin consejos ni tools.',
        },
        {
          role: 'user',
          content: `${topic ? `Tema sugerido: ${topic}\n\n` : ''}${transcript}`,
        },
      ],
    });
    return text ? String(text).replace(/\s+/g, ' ').trim().slice(0, 400) : null;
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
