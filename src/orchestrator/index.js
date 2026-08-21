import { config } from '../config.js';
import { executeTool } from '../adapters/index.js';
import { refreshIdentityLinks } from '../identity/context.js';
import { parseSetFromText } from '../adapters/igymSerie.js';
import { POLICY_MESSAGES } from '../policy/autonomy.js';
import { chatAsPerson, planWithLlm, synthesizeReply } from './llm.js';
import { detectCrisisSignal, evaluateToolCall } from './policyGate.js';

/**
 * @typedef {object} PendingConfirmation
 * @property {string} toolName
 * @property {object} arguments
 */

/**
 * Procesa un turno de chat de Gara (tono humano + tools internas).
 */
export async function handleTurn({ text, history = [], pending = null }) {
  refreshIdentityLinks();
  const userText = String(text || '').trim();
  if (!userText) {
    return {
      reply: 'Cuéntame qué necesitas y lo vemos juntos.',
      pending: null,
      actions: [],
    };
  }

  if (detectCrisisSignal(userText)) {
    return {
      reply: POLICY_MESSAGES.crisis_redirect,
      pending: null,
      actions: [{ status: 'blocked', reason: 'crisis_signal' }],
    };
  }

  const messages = [...history, { role: 'user', content: userText }];

  if (pending && isShortAffirmative(userText)) {
    return finalizeConfirmedAction(pending, userText, history);
  }

  if (pending && isShortNegative(userText)) {
    const reply =
      (await chatAsPerson([
        ...history,
        {
          role: 'user',
          content: 'He cancelado la acción pendiente. Responde con naturalidad preguntando en qué más puedes ayudar.',
        },
      ])) || 'Vale, lo dejamos. ¿Qué más te apetece hacer?';
    return {
      reply,
      pending: null,
      actions: [{ status: 'cancelled', tool: pending.toolName }],
    };
  }

  let plan;
  try {
    plan = await planWithLlm(messages);
  } catch (err) {
    const conversational = await chatAsPerson(messages);
    if (conversational) {
      return {
        reply: conversational,
        pending: null,
        actions: [],
        recoveredFromLlmError: true,
      };
    }
    if (!config.groqApiKey || isLlmConnectivityError(err)) {
      const fallback = await offlineHeuristic(userText);
      return softenHeuristicReply(fallback, userText, history);
    }
    return {
      reply:
        'Ahora mismo me cuesta conectar con el modelo. ¿Lo intentamos otra vez en un momento?',
      pending: null,
      actions: [],
    };
  }

  // Solo charla (qué haces, saludos, etc.)
  if (!plan.toolCalls.length) {
    const reply =
      plan.content ||
      (await chatAsPerson(messages)) ||
      'Estoy aquí para echarte un cable con tus apps. ¿Qué te apetece?';
    return { reply, pending: null, actions: [], dryRun: config.dryRun };
  }

  const actions = [];
  const facts = [];
  let nextPending = null;

  for (const call of plan.toolCalls) {
    const decision = evaluateToolCall(call, { userText });

    if (decision.status === 'blocked') {
      actions.push({ ...decision, toolName: call.name });
      facts.push(`Bloqueada por seguridad: ${humanToolLabel(call.name)}.`);
      continue;
    }

    if (decision.status === 'pending_confirmation') {
      actions.push({ ...decision, toolName: call.name });
      facts.push(
        `Pendiente de confirmación: ${humanToolLabel(call.name)}. Detalle: ${summarizeArgs(call.arguments)}.`,
      );
      if (!nextPending) {
        nextPending = {
          toolName: call.name,
          arguments: decision.proposedArguments || call.arguments,
        };
      }
      continue;
    }

    if (call.name === 'ask_clarification') {
      const result = await executeTool(call.name, call.arguments);
      actions.push({ status: 'executed', tool: call.name, result });
      facts.push(
        `Pediste aclaración (sin tocar apps): «${result.question}». Opciones: ${(result.options || []).join(', ')}.`,
      );
      continue;
    }

    if (call.name === 'open_app') {
      try {
        const result = await executeTool(call.name, call.arguments);
        actions.push({ status: 'executed', tool: call.name, result });
        facts.push(
          `Vas a abrir ${result.label} ahora (no ${wrongOpenHint(result.app)}). Dile con naturalidad que abres ${result.label}. No inventes que registraste datos.`,
        );
      } catch (err) {
        actions.push({ status: 'error', tool: call.name, error: err.message, code: err.code });
        facts.push(`No pude abrir esa app. Discúlpate y ofrece el enlace si lo hay, o que la abra a mano.`);
      }
      continue;
    }

    try {
      const result = await runTool(call.name, call.arguments);
      if (result?.needs_context) {
        actions.push({ status: 'needs_context', tool: call.name, result });
        facts.push(factFromResult(call.name, result));
        if (result.reason === 'no_active_workout' && !nextPending) {
          nextPending = {
            toolName: 'igym_register_serie',
            arguments: {
              ...(result.draft || call.arguments),
              start_if_needed: true,
            },
          };
        }
        continue;
      }
      actions.push({ status: 'executed', tool: call.name, result });
      facts.push(factFromResult(call.name, result));
    } catch (err) {
      actions.push({ status: 'error', tool: call.name, error: err.message, code: err.code });
      if (err.code === 'APP_NOT_LINKED') {
        facts.push(
          `La app ${err.appLabel || toolApp(call.name)} no está vinculada a esta cuenta de Gara. Dile que la vincule desde el icono de cuenta (arriba a la derecha) con el email/usuario y la contraseña de ESA app; pueden ser distintos a los de Gara. No inventes que ya la usaste.`,
        );
      } else {
        facts.push(
          `Falló ${humanToolLabel(call.name)} en ${toolApp(call.name)} (interno). No muestres el error técnico; discúlpate, menciona ${toolApp(call.name)} y ofrece alternativa.`,
        );
      }
    }
  }

  const reply = await humanize({
    userText,
    history,
    facts,
    draft: plan.content,
    pending: nextPending,
  });

  return {
    reply,
    pending: nextPending,
    actions,
    opens: extractOpens(actions),
    dryRun: config.dryRun,
  };
}

async function finalizeConfirmedAction(pending, userText, history) {
  const decision = evaluateToolCall(
    { name: pending.toolName, arguments: { ...pending.arguments, confirmed: true } },
    { userText, confirmedTools: new Set([pending.toolName]) },
  );

  if (decision.status !== 'allowed') {
    return {
      reply:
        (await chatAsPerson([
          ...history,
          { role: 'user', content: 'No se pudo confirmar. Responde con calma ofreciendo otra opción.' },
        ])) || 'No pude confirmarlo. ¿Lo intentamos de otra forma?',
      pending,
      actions: [decision],
    };
  }

  const actions = [];
  const facts = [];
  try {
    const result = await runTool(pending.toolName, {
      ...pending.arguments,
      confirmed: true,
    });
    actions.push({ status: 'executed', tool: pending.toolName, result });
    facts.push(factFromResult(pending.toolName, result));
  } catch (err) {
    actions.push({ status: 'error', tool: pending.toolName, error: err.message, code: err.code });
    if (err.code === 'APP_NOT_LINKED') {
      facts.push(
        `La app ${err.appLabel} no está vinculada. Pide que la vincule desde la cuenta de Gara con las credenciales de esa app.`,
      );
    } else {
      facts.push(`Falló tras confirmar ${humanToolLabel(pending.toolName)}.`);
    }
  }

  const reply = await humanize({
    userText,
    history,
    facts,
    pending: null,
  });

  return {
    reply,
    pending: null,
    actions,
    dryRun: config.dryRun,
  };
}

async function humanize({ userText, history, facts, draft = null, pending = null }) {
  const touched = facts
    .map((f) => {
      const m = /App tocada:\s*([A-Za-z]+)/.exec(f);
      return m?.[1];
    })
    .filter((a) => a && a !== 'Gara');
  const uniqueApps = [...new Set(touched)];

  const actionsSummary = [
    ...facts,
    pending
      ? `Debes pedir confirmación amable (sí/no) antes de seguir, nombrando la app ${toolApp(pending.toolName)}.`
      : '',
    uniqueApps.length
      ? `IMPORTANTE: menciona explícitamente al usuario la(s) app(s): ${uniqueApps.join(', ')}.`
      : 'No se tocó ninguna app; no digas que usaste una.',
  ]
    .filter(Boolean)
    .join('\n');

  const synth = await synthesizeReply({
    userText,
    history,
    actionsSummary: actionsSummary || 'Sin acciones; conversación abierta.',
    draft,
  });
  if (synth) return synth;

  // Fallback local humano si no hay synth
  if (facts.some((f) => f.includes('aclaración') || f.includes('Pediste aclaración') || f.includes('Falta contexto'))) {
    const raw =
      facts.find((f) => f.includes('Pregunta humana:') || f.includes('Pediste')) || '';
    const quoted = /«([^»]+)»/.exec(raw)?.[1];
    if (quoted) {
      const app = uniqueApps[0];
      return app
        ? `${quoted} Lo gestiono en ${app}.`
        : quoted;
    }
    return '¿Me concreto un poco más a qué te refieres?';
  }

  if (pending) {
    return `Antes de seguir con ${humanToolLabel(pending.toolName).toLowerCase()} en ${toolApp(pending.toolName)}, ¿me confirmas con un «sí»? Si no, dime «no» y lo dejamos.`;
  }

  if (facts.some((f) => f.includes('emoción') || f.includes('Mindra') || f.includes('cómo se siente'))) {
    return 'Lo he apuntado en Mindra. Siento que estés así; aquí estoy si quieres desahogarte un poco más.';
  }
  if (facts.some((f) => f.startsWith('Falló') || f.includes('Falló'))) {
    const app = uniqueApps[0];
    return app
      ? `Se me ha atravesado algo al usarla en ${app}. ¿Lo reintentamos o preferías otra cosa?`
      : 'Se me ha atravesado algo al hacerlo. ¿Lo reintentamos o preferías otra cosa?';
  }
  if (uniqueApps.length === 1) {
    return `Listo, lo he hecho en ${uniqueApps[0]}. ¿Seguimos con algo más?`;
  }
  if (uniqueApps.length > 1) {
    return `Listo: lo he gestionado en ${uniqueApps.join(' y ')}. ¿Algo más?`;
  }
  return 'Hecho. ¿Seguimos con algo más?';
}

async function softenHeuristicReply(fallback, userText, history) {
  const facts = (fallback.actions || [])
    .map((a) => {
      if (a.status === 'executed' || a.status === 'needs_context') {
        return factFromResult(a.tool, a.result);
      }
      if (a.status === 'pending_confirmation') {
        return `Pendiente de confirmación: ${humanToolLabel(a.toolName || a.tool)}.`;
      }
      return null;
    })
    .filter(Boolean);

  const reply = await humanize({
    userText,
    history,
    facts: facts.length ? facts : [`Respuesta heurística: ${fallback.reply}`],
    pending: fallback.pending,
  });

  return { ...fallback, reply };
}

async function runTool(name, args) {
  refreshIdentityLinks();
  const result = await executeTool(name, args);
  if (config.dryRun && result?.dry_run) {
    return {
      ...result,
      message: `${POLICY_MESSAGES.dry_run_prefix}${name} planificado`,
    };
  }
  return result;
}

function factFromResult(toolName, result) {
  const app = toolApp(toolName);
  if (toolName === 'ask_clarification') {
    return 'No se tocó ninguna app; solo pediste aclaración.';
  }
  if (toolName === 'open_app' && result?.label) {
    return `App tocada: ${result.label}. Acción: la estás abriendo ahora. Debes decirle que abres ${result.label}. No registres datos.`;
  }
  if (result?.needs_context) {
    const options = (result.options || []).join(', ');
    return `App tocada: ${app}. Falta contexto para actuar (no has registrado nada aún). Pregunta humana: «${result.question}»${options ? `. Opciones: ${options}` : ''}. Da por hecho lo obvio (p. ej. que está entrenando).`;
  }
  if (toolName === 'mindra_create_emotion') {
    const emotion = result?.emotion || result?.data?.emotion || '';
    return `App tocada: Mindra. Acción: registraste cómo se siente${emotion ? ` (${emotion})` : ''}. Debes decirle que lo apuntaste en Mindra.`;
  }
  if (result?.mensaje) {
    return `App tocada: ${app}. Detalle: ${stripMarkdown(result.mensaje)}. Debes mencionar ${app} al usuario.`;
  }
  if (result?.message && result?.dry_run) {
    return `App tocada: ${app} (simulación). Acción: ${humanToolLabel(toolName)}. Menciona ${app}.`;
  }
  if (result?.dry_run) {
    return `App tocada: ${app} (simulación). Acción: ${humanToolLabel(toolName)}. Menciona ${app}.`;
  }
  return `App tocada: ${app}. Acción: ${humanToolLabel(toolName)}. Debes decirle al usuario que lo hiciste en ${app}.`;
}

function humanToolLabel(name) {
  const map = {
    mindra_create_emotion: 'registrar cómo te sientes',
    mindra_get_weekly_report: 'ver tu resumen emocional',
    igym_get_nutricion_hoy: 'consultar tu nutrición de hoy',
    igym_register_water: 'apuntar agua',
    igym_register_consumo: 'registrar una comida',
    igym_start_workout: 'empezar un entrenamiento',
    igym_register_serie: 'apuntar una serie',
    quefalta_add_to_list: 'añadir a la lista de la compra',
    quefalta_query_stock: 'consultar la despensa',
    quefalta_query_shopping_list: 'ver la lista de la compra',
    quefalta_register_consumption: 'anotar un gasto de despensa',
    quefalta_clear_shopping_list: 'vaciar la lista de la compra',
    quefalta_clear_pantry: 'vaciar la despensa',
    musametrica_list_recent_poems: 'ver poemas recientes',
    musametrica_create_poem: 'crear un poema',
    questly_list_pending_tasks: 'ver tareas pendientes',
    questly_complete_task: 'completar una tarea',
    open_app: 'abrir una app',
    ask_clarification: 'pedir aclaración',
  };
  return map[name] || 'esa acción';
}

function toolApp(name) {
  if (name === 'open_app') return 'Gara';
  if (name.startsWith('mindra_')) return 'Mindra';
  if (name.startsWith('igym_')) return 'iGym';
  if (name.startsWith('quefalta_')) return 'QueFalta';
  if (name.startsWith('musametrica_')) return 'MusaMetrica';
  if (name.startsWith('questly_')) return 'Questly';
  return 'Gara';
}

function extractOpens(actions) {
  return (actions || [])
    .filter((a) => a.status === 'executed' && a.result?.type === 'open_app' && a.result?.url)
    .map((a) => ({
      app: a.result.app,
      label: a.result.label,
      url: a.result.url,
    }));
}

function wrongOpenHint(appKey) {
  if (appKey === 'mindra') return 'QueFalta ni iGym';
  if (appKey === 'quefalta') return 'Mindra';
  return 'otra app distinta';
}

function summarizeArgs(args) {
  try {
    return JSON.stringify(args);
  } catch {
    return '';
  }
}

function stripMarkdown(text) {
  return String(text || '')
    .replace(/\*/g, '')
    .replace(/`/g, '')
    .trim();
}

function isShortAffirmative(text) {
  const t = text.trim().toLowerCase();
  return ['sí', 'si', 'ok', 'vale', 'confirmo', 'adelante', 'yes'].includes(t);
}

function isShortNegative(text) {
  const t = text.trim().toLowerCase();
  return ['no', 'nop', 'cancelar', 'cancela'].includes(t);
}

function isLlmConnectivityError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  const data = JSON.stringify(err?.error || err?.data || err || {}).toLowerCase();
  return (
    msg.includes('connection') ||
    msg.includes('fetch failed') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound') ||
    msg.includes('model_not_found') ||
    msg.includes('does not exist') ||
    msg.includes('tool_use_failed') ||
    msg.includes('tool call validation') ||
    data.includes('model_not_found') ||
    data.includes('tool_use_failed')
  );
}

async function offlineHeuristic(userText) {
  const t = userText.toLowerCase();

  const wantsOpen =
    /\b(abr[eé]|abrir|ábreme|abreme|quiero ver|ver mis|ll[eé]vame|enséñame|ensename|mostrar)\b/.test(
      t,
    );
  if (wantsOpen) {
    const launch = inferOpenTarget(t);
    if (launch) {
      return handleLocalAuto('open_app', launch);
    }
  }

  if (/triste|ansios|estres|feliz|enojad|enfad|ánimo|animo/.test(t)) {
    const emotion = t.includes('triste')
      ? 'tristeza'
      : t.includes('ansios')
        ? 'ansiedad'
        : t.includes('feliz')
          ? 'alegría'
          : 'emoción';
    return handleLocalAuto('mindra_create_emotion', {
      emotion,
      intensity: 5,
      notes: userText,
    });
  }

  if (/falta|comprar|lista/.test(t) && /leche|pan|huevo|arroz|café|cafe/.test(t)) {
    const items = [];
    for (const p of ['leche', 'pan', 'huevos', 'arroz', 'café']) {
      if (t.includes(p) || (p === 'café' && t.includes('cafe'))) {
        items.push({ producto: p, cantidad: 1 });
      }
    }
    const unique = [...new Map(items.map((i) => [i.producto, i])).values()];
    return handleLocalAuto('quefalta_add_to_list', {
      items: unique.length ? unique : [{ producto: 'producto', cantidad: 1 }],
    });
  }

  if (/vac[ií]a(r)? (la )?lista/.test(t)) {
    return {
      reply: POLICY_MESSAGES.needs_confirmation(
        'quefalta_clear_shopping_list',
        'Vaciar toda la lista de la compra',
      ),
      pending: {
        toolName: 'quefalta_clear_shopping_list',
        arguments: { confirmed: false },
      },
      actions: [{ status: 'pending_confirmation', toolName: 'quefalta_clear_shopping_list' }],
      dryRun: config.dryRun,
      mode: 'offline_heuristic',
    };
  }

  const parsedSet = parseSetFromText(userText);
  if (parsedSet?.repeticiones) {
    return handleLocalAuto('igym_register_serie', {
      ejercicio: parsedSet.ejercicio,
      repeticiones: parsedSet.repeticiones,
      peso_kg: parsedSet.peso_kg,
      numero_serie: parsedSet.numero_serie,
    });
  }

  if (/nutrici[oó]n|comido hoy|macros/.test(t)) {
    return handleLocalAuto('igym_get_nutricion_hoy', {});
  }

  if (/poema|musametrica|soneto|romance|eleg[ií]a/.test(t)) {
    return handleLocalAuto('musametrica_list_recent_poems', { limit: 5 });
  }

  if (/questly|tarea(s)? pendiente/.test(t)) {
    return handleLocalAuto('questly_list_pending_tasks', {});
  }

  return {
    reply: 'Dime con más detalle qué necesitas y lo vemos.',
    pending: null,
    actions: [],
    mode: 'offline_heuristic',
  };
}

async function handleLocalAuto(name, args) {
  const decision = evaluateToolCall({ name, arguments: args }, {});
  if (decision.status !== 'allowed') {
    return {
      reply: decision.message,
      pending:
        decision.status === 'pending_confirmation'
          ? { toolName: name, arguments: args }
          : null,
      actions: [decision],
      mode: 'offline_heuristic',
    };
  }
  const result = await runTool(name, args);
  if (result?.needs_context) {
    return {
      reply: factFromResult(name, result),
      pending:
        result.reason === 'no_active_workout'
          ? {
              toolName: name,
              arguments: { ...(result.draft || args), start_if_needed: true },
            }
          : null,
      actions: [{ status: 'needs_context', tool: name, result }],
      dryRun: config.dryRun,
      mode: 'offline_heuristic',
    };
  }
  return {
    reply: factFromResult(name, result),
    pending: null,
    actions: [{ status: 'executed', tool: name, result }],
    opens: extractOpens([{ status: 'executed', tool: name, result }]),
    dryRun: config.dryRun,
    mode: 'offline_heuristic',
  };
}

function inferOpenTarget(t) {
  if (/emocion|mindra|bienestar/.test(t)) {
    return { app: 'mindra', screen: 'emotions' };
  }
  if (/quefalta|despensa|compra/.test(t)) {
    return { app: 'quefalta', screen: 'home' };
  }
  if (/igym|\bgym\b|entren|nutrici/.test(t)) {
    const screen = /nutrici|comida|macro/.test(t)
      ? 'nutricion'
      : /entren/.test(t)
        ? 'entrenamiento'
        : 'home';
    return { app: 'igym', screen };
  }
  if (/musa|poema/.test(t)) {
    return { app: 'musametrica', screen: 'home' };
  }
  if (/questly|tarea/.test(t)) {
    return { app: 'questly', screen: 'home' };
  }
  return null;
}
