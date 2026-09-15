import { config } from '../config.js';
import { getOptionalChatClient, withProviderParams } from '../llm/client.js';
import { kindLabel, scenarioKind } from './stats.js';

const SCENARIOS = {
  'crowdsecurity/ssh-bf': 'Alguien prueba muchas contraseñas SSH. CrowdSec corta la IP para que no entre al servidor.',
  'crowdsecurity/ssh-slow-bf': 'Fuerza bruta SSH más lenta, para no saltar límites. Sigue siendo un ataque de acceso.',
  'crowdsecurity/http-probing': 'Escanean rutas web buscando paneles, wordpress o agujeros. No es un usuario normal.',
  'crowdsecurity/http-bad-user-agent': 'El cliente se presenta con un User-Agent típico de ataque o de bot basura.',
  'crowdsecurity/nginx-req-limit-exceeded': 'Demasiadas peticiones seguidas al nginx. Puede ser un flood o un scraper.',
  'manual/gara': 'Ban puesto a mano desde Gara, no lo decidió el motor.',
};

function fallbackExplain({ kind, value, question, lookup, alerts }) {
  const target = String(value || '').trim();
  const q = String(question || '').trim().toLowerCase();
  if (kind === 'scenario' || SCENARIOS[target]) {
    const known = SCENARIOS[target];
    if (known) return known;
    const type = kindLabel(scenarioKind(target));
    return `Es un escenario ${type} de CrowdSec (${target || 'sin nombre'}). Si se repite, suele merecer el ban.`;
  }
  if (kind === 'ip' || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(target)) {
    if (lookup?.allowlisted) {
      return `${target} está en tu lista blanca. No la bloquees: es de casa, el Mini o algo que tú has fiado.`;
    }
    if (lookup?.banned) {
      return `${target} está bloqueada ahora. Si no es tuya, déjala. Si acabas de cortarte tú mismo, desbloquéala y métela en la lista blanca.`;
    }
    const hits = (alerts || []).filter((a) => a.ip === target).length;
    if (hits) return `${target} ha saltado ${hits} vez${hits === 1 ? '' : 'es'} hoy. Yo no la desbloquearía salvo que la reconozcas.`;
    return `${target} no está en los bans activos.`;
  }
  if (/desbloque/.test(q)) {
    return 'Solo desbloquea si es tu IP, Carmen o el Mini. Si no la reconoces, déjala cortada.';
  }
  return 'Mira la IP, el escenario y si está en la lista blanca. Si es tuya, bláncala; si no, el ban está bien.';
}

export async function crowdsecAsk({
  kind = 'general',
  value = '',
  question = '',
  lookup = null,
  alerts = [],
} = {}) {
  const fallback = fallbackExplain({ kind, value, question, lookup, alerts });
  const client = getOptionalChatClient({ timeoutMs: Math.min(config.llmTimeoutMs || 20000, 9000) });
  if (!client) return { answer: fallback, source: 'local' };

  const context = JSON.stringify(
    {
      kind,
      value,
      question,
      lookup: lookup
        ? { ip: lookup.ip, banned: lookup.banned, allowlisted: lookup.allowlisted, mensaje: lookup.mensaje }
        : null,
      recent: (alerts || []).slice(0, 8).map((a) => ({
        ip: a.ip,
        scenario: a.scenario,
        country: a.country,
        at: a.at,
      })),
    },
    null,
    0,
  );

  try {
    const completion = await client.chat.completions.create(
      withProviderParams({
        model: config.llmChatModel || config.llmModel,
        temperature: 0.3,
        max_tokens: 180,
        messages: [
          {
            role: 'system',
            content:
              'Eres Gara. Explica en español, de 2 a 4 frases, qué está pasando en CrowdSec y qué harías tú. Sin markdown, sin listas, sin rodeos. Tutea.',
          },
          { role: 'user', content: context.slice(0, 1800) },
        ],
      }),
    );
    const answer = String(completion.choices[0]?.message?.content || '')
      .replace(/\s+/g, ' ')
      .trim();
    return { answer: answer || fallback, source: answer ? 'gara' : 'local' };
  } catch {
    return { answer: fallback, source: 'local' };
  }
}
