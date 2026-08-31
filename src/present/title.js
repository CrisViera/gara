import { config } from '../config.js';
import { getOptionalChatClient } from '../llm/client.js';

function fallbackTitle(messages) {
  const firstUser = (messages || []).find((m) => m.role === 'user' || m.role === 'usuario');
  const text = String(firstUser?.content || firstUser?.text || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!text) return 'Nueva conversación';
  return text.length > 42 ? `${text.slice(0, 42)}…` : text;
}

function cleanTitle(raw) {
  const t = String(raw || '')
    .replace(/^["«”']+|["»”']+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  const words = t.split(' ');
  return words.slice(0, 6).join(' ').slice(0, 42);
}

/**
 * Título corto de la conversación (LLM barato o recorte del primer mensaje).
 */
export async function suggestTitle(messages = []) {
  const fallback = fallbackTitle(messages);
  const client = getOptionalChatClient({
    timeoutMs: Math.min(config.llmTimeoutMs || 20000, 8000),
  });
  if (!client) return fallback;

  const snippet = (messages || [])
    .slice(0, 4)
    .map((m) => `${m.role === 'assistant' || m.role === 'gara' ? 'Gara' : 'Tú'}: ${m.content || m.text || ''}`)
    .join('\n')
    .slice(0, 500);

  try {
    const completion = await client.chat.completions.create({
      model: config.llmModel,
      temperature: 0.2,
      max_tokens: 24,
      messages: [
        {
          role: 'system',
          content:
            'Devuelve solo un título de 2 a 5 palabras en español, sin comillas ni punto final. Resume el tema de la conversación.',
        },
        { role: 'user', content: snippet || fallback },
      ],
    });
    return cleanTitle(completion.choices[0]?.message?.content) || fallback;
  } catch {
    return fallback;
  }
}
