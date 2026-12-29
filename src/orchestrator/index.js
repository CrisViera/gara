import { config } from '../config.js';
import { hasLlmKey } from '../llm/client.js';
import { executeTool } from '../adapters/index.js';
import { undoAction } from '../adapters/undo.js';
import { refreshIdentityLinks, getIdentity } from '../identity/context.js';
import { firstName } from '../identity/name.js';
import { parseSetsFromText } from '../adapters/igymSerie.js';
import { enrichConsumoFromUserText } from '../adapters/igymConsumo.js';
import {
  enrichNamedItems,
  extractBoughtProducts,
  extractPantryAddProducts,
  extractPantryProducts,
  extractShoppingProducts,
  foldText,
  isPureDomain,
  parseEmotionsFromText,
  parseIntensityFromText,
} from '../intent/phrases.js';
import { extractTaskQueries } from '../adapters/questlyTasks.js';
import { inferConsult } from '../intent/consult.js';
import { inferQuickAction, inferLocationNeed, inferMixedQuickActions } from '../intent/quick.js';
import { enrichLocation, formatPlaceReply, sanitizeCoords } from '../location/place.js';
import { inferUndo } from '../intent/undo.js';
import { POLICY_MESSAGES } from '../policy/autonomy.js';
import { decorateAction, emitReplyChunks, enrichPending } from '../present/cards.js';
import { buildVisuals } from '../present/visuals.js';
import { humanToolLabel, phaseLabel, toolApp } from '../present/labels.js';
import { getMemory, learnFromUtterance, rememberFromAction, rememberThreadContext } from '../memory/store.js';
import { describeFoodImage } from './vision.js';
import { chatAsPerson, planWithLlm, synthesizeReply, summarizeThreadWithLlm } from './llm.js';
import { detectCrisisSignal, evaluateToolCall } from './policyGate.js';
import { isReadOnlyTool, scrubFinalReply } from './scrub.js';
import {
  buildThreadSummary,
  dataBlockFromActions,
  inferThreadTopic,
  isAmbiguousForQuick,
  sliceHistory,
  verifiedBlocksFromActions,
} from './context.js';
import {
  attachmentFromTurn,
  isFoodPhotoIntent,
} from '../intent/mediaConvert.js';
import { clearTurnContext, setTurnContext } from './turnContext.js';
import { executeMediaConversionTurn, inferMediaQuick } from '../media/conversionTurn.js';
import { recordEvent } from '../analytics/store.js';
import { trackFastPath, trackLlmTurn, trackUndo } from '../analytics/track.js';
import { mergeMindraPendingReply } from '../adapters/mindraForms.js';
import {
  applyClarifyReply,
  isCancelClarify,
  pendingFromConfirmation,
  pendingFromNeedsContext,
} from './clarifyPending.js';

const MINDRA_CONTEXT_TOOLS = new Set([
  'mindra_create_emotion',
  'mindra_create_note',
  'mindra_thought_record',
  'mindra_couple_task',
  'mindra_couple_plan',
  'mindra_intimacy',
]);

/**
 * @typedef {object} PendingConfirmation
 * @property {string} toolName
 * @property {object} arguments
 */

/**
 * Procesa un turno de chat de Gara (tono humano + tools internas).
 */
export async function handleTurn(input = {}) {
  clearTurnContext();
  const attachment = attachmentFromTurn(input);
  setTurnContext({
    attachment,
    fileName: input.fileName || null,
    fileMime: input.fileMime || null,
  });
  const streamState = { streamed: false };
  const onToken =
    typeof input.onEvent === 'function'
      ? (delta) => {
          streamState.streamed = true;
          input.onEvent({ type: 'token', delta });
        }
      : undefined;
  input.onEvent?.({ type: 'phase', phase: 'Interpretando…' });
  try {
    const result = await runTurn({ ...input, attachment, onToken, onEvent: input.onEvent });
    const identity = getIdentity();
    recordEvent({
      type: 'chat_turn',
      userId: identity?.user?.id || null,
      meta: {
        hasAttachment: Boolean(attachment),
        attachIntent: input.attachIntent || null,
        tools: (result.actions || []).map((a) => a.tool || a.toolName).filter(Boolean),
      },
    });
    return deliverTurn(result, input.onEvent, streamState);
  } finally {
    clearTurnContext();
  }
}

async function deliverTurn(result, onEvent, streamState) {
  const actions = (result.actions || []).map(decorateAction);
  const pending = enrichPending(result.pending);
  const dataBlock = enrichDataBlock({ ...result, actions });
  const out = { ...result, actions, pending, dataBlock };
  delete out._streamedReply;
  if (typeof onEvent === 'function') {
    for (const action of actions) {
      onEvent({ type: 'action', action });
    }
    if (!streamState?.streamed && out.reply) {
      onEvent({ type: 'phase', phase: 'Escribiendo…' });
      emitReplyChunks(out.reply, onEvent);
    } else if (streamState?.streamed) {
      onEvent({ type: 'phase', phase: 'Escribiendo…' });
    }
    onEvent({ type: 'done', result: out });
  }
  return out;
}

function enrichDataBlock(result) {
  const base = result.dataBlock || dataBlockFromActions(result.actions || []);
  const visuals = buildVisuals({
    actions: result.actions || [],
    reply: result.reply || '',
    dataBlock: base,
  });
  if (!visuals.length && !base) return null;
  return {
    ...(base || { title: 'Datos', mensaje: '' }),
    visuals,
  };
}

async function runTurn({
  text,
  history = [],
  pending = null,
  lastWrite = null,
  onToken,
  onEvent,
  image = null,
  attachment = null,
  fileName = null,
  fileMime = null,
  location = null,
  attachIntent = null,
  targetFormat = null,
}) {
  refreshIdentityLinks();
  const identity = getIdentity();
  const userId = identity?.user?.id || null;
  const coords = sanitizeCoords(location);
  if (identity && coords) {
    identity.location = (await enrichLocation(coords)) || coords;
  }
  let userText = String(text || '').trim();
  const file = attachment || attachmentFromTurn({ image, fileName, fileMime });

  const mediaTurn = await executeMediaConversionTurn({
    userText,
    file,
    userId,
    onEvent,
    attachIntent,
  });
  if (mediaTurn) {
    trackFastPath(userId, 'media_conversion');
    return mediaTurn;
  }

  const mediaHint = inferMediaQuick(userText, file, { attachIntent });
  if (mediaHint?.kind === 'needs_format') {
    return {
      reply: 'He recibido el archivo. Elige un formato (mp3, png, webp, pdf…) o dímelo en el mensaje.',
      pending: null,
      actions: [],
    };
  }

  if (image && isFoodPhotoIntent(userText, file)) {
    onEvent?.({ type: 'phase', phase: 'Mirando la foto…' });
    const food = await describeFoodImage(image);
    if (food?.items?.length || food?.alimento) {
      const meal =
        food.tipo_comida === 'comida' || food.tipo_comida === 'almuerzo'
          ? 'almuerzo'
          : food.tipo_comida;
      const items = food.items?.length
        ? food.items
        : [{ alimento: food.alimento, cantidad: food.cantidad, unidad: food.unidad }];
      const args = { items, tipo_comida: meal };
      const summary = items
        .map((i) => `${i.alimento} (${i.cantidad} ${i.unidad})`)
        .join(', ');
      const mealTxt = meal ? `, ${meal}` : '';
      return {
        reply: `Parece ${summary}${mealTxt}. ¿Lo apunto en iGym?`,
        pending: { toolName: 'igym_register_consumo', arguments: args },
        actions: [
          {
            status: 'pending_confirmation',
            toolName: 'igym_register_consumo',
            tool: 'igym_register_consumo',
            proposedArguments: args,
            result: {
              mensaje: `He leído: ${summary}${mealTxt}. Confirma si lo registro.`,
              options: ['Sí, apúntalo', 'No'],
            },
          },
        ],
      };
    }
    if (!userText) {
      return {
        reply: 'No he distinguido bien la comida. Dime qué era y la cantidad, o prueba otra foto.',
        pending: null,
        actions: [],
      };
    }
    userText = `${userText} (adjuntó una foto de comida)`;
  }

  if (userId && userText) learnFromUtterance(userId, userText);

  if (!userText) {
    return {
      reply: 'Cuéntame qué necesitas y lo vemos juntos.',
      pending: null,
      actions: [],
    };
  }

  if (detectCrisisSignal(userText)) {
    let launch = null;
    try {
      onEvent?.({ type: 'phase', phase: 'Abriendo Mindra…' });
      launch = await executeTool('open_app', { app: 'mindra', screen: 'crisis' });
    } catch {
      launch = null;
    }
    return {
      reply:
        'Parece un momento difícil. Te dejo el acceso a regulación en Mindra; no voy a registrar una crisis por mi cuenta. Si solo quieres anotar cómo te sientes, dímelo con calma.',
      pending: null,
      actions: [
        { status: 'blocked', reason: 'crisis_signal' },
        ...(launch ? [{ status: 'executed', tool: 'open_app', result: launch }] : []),
      ],
      opens: launch?.url ? [{ app: 'mindra', label: launch.label, url: launch.url }] : [],
    };
  }

  const messages = [...history, { role: 'user', content: userText }];

  if (pending?.await && MINDRA_CONTEXT_TOOLS.has(pending.toolName)) {
    const merged = mergeMindraPendingReply(pending, userText);
    if (merged?.done) {
      return finalizeConfirmedAction(
        { toolName: pending.toolName, arguments: { ...merged.arguments, confirmed: true } },
        userText,
        history,
        onToken,
        onEvent,
      );
    }
    return {
      reply: merged?.hint || pending.question || 'Necesito ese dato para continuar en Mindra.',
      pending,
      actions: [
        {
          status: 'needs_context',
          tool: pending.toolName,
          result: {
            needs_context: true,
            reason: `missing_${pending.await}`,
            question: merged?.hint || pending.question,
            options: pending.options,
            draft: pending.arguments,
            await: pending.await,
          },
        },
      ],
    };
  }

  // iGym / Questly / QueFalta: chip o texto con pending.await (ambiguous_exercise, which_task…)
  if (pending?.await && !MINDRA_CONTEXT_TOOLS.has(pending.toolName)) {
    const merged = applyClarifyReply(pending, userText);
    if (merged.cancelled || isCancelClarify(userText)) {
      recordEvent({
        type: 'action_cancelled',
        userId,
        meta: { tool: pending.toolName },
      });
      return {
        reply: 'Vale, lo dejamos. ¿Qué más te apetece hacer?',
        pending: null,
        actions: [{ status: 'cancelled', tool: pending.toolName }],
      };
    }
    if (merged.done) {
      return finalizeConfirmedAction(
        { toolName: pending.toolName, arguments: { ...merged.arguments, confirmed: true } },
        userText,
        history,
        onToken,
        onEvent,
      );
    }
    return {
      reply: merged.hint || pending.question || 'Elige una de las opciones.',
      pending,
      actions: [
        {
          status: 'needs_context',
          tool: pending.toolName,
          result: {
            needs_context: true,
            reason: pending.await,
            question: merged.hint || pending.question,
            options: pending.options,
            draft: pending.arguments,
          },
        },
      ],
    };
  }

  if (pending && isShortAffirmative(userText)) {
    return finalizeConfirmedAction(pending, userText, history, onToken, onEvent);
  }

  if (pending && isShortNegative(userText)) {
    recordEvent({
      type: 'action_cancelled',
      userId,
      meta: { tool: pending.toolName },
    });
    return {
      reply: 'Vale, lo dejamos. ¿Qué más te apetece hacer?',
      pending: null,
      actions: [{ status: 'cancelled', tool: pending.toolName }],
    };
  }

  if (!pending && inferUndo(userText)) {
    if (!lastWrite?.tool) {
      return {
        reply: 'No veo nada reciente que pueda deshacer. Si quieres, dime qué cancelamos.',
        pending: null,
        actions: [],
      };
    }
    const undone = await undoAction(lastWrite);
    trackUndo(userId, lastWrite.tool);
    return {
      reply: undone.mensaje || 'Listo, deshecho.',
      pending: null,
      actions: [{ status: 'executed', tool: 'undo', result: undone }],
    };
  }

  if (!pending) {
    const parsedSets = isPureDomain(userText, 'workout') ? parseSetsFromText(userText) : [];
    if (parsedSets.length) {
      const local = await handleLocalAuto(
        'igym_register_serie',
        parsedSets.length === 1 ? parsedSets[0] : { series: parsedSets },
        onEvent,
      );
      return finalizeLocalTurn(local, { userText, history, onToken, onEvent });
    }
    const consult = inferConsult(userText);
    if (consult) {
      const local = await handleLocalAuto(consult.tool, consult.args, onEvent);
      return finalizeLocalTurn(local, { userText, history, onToken, onEvent });
    }

    const clearList = /vac[ií]a(r)? (la )?lista/.test(foldText(userText));
    const clearPantry = /vac[ií]a(r)? (la )?(despensa|nevera|inventario)/.test(foldText(userText));
    if (clearList || clearPantry) {
      const toolName = clearList ? 'quefalta_clear_shopping_list' : 'quefalta_clear_pantry';
      const summary = clearList ? 'Vaciar toda la lista de la compra' : 'Vaciar toda la despensa';
      return {
        reply: POLICY_MESSAGES.needs_confirmation(toolName, summary),
        pending: { toolName, arguments: { confirmed: false } },
        actions: [{ status: 'pending_confirmation', toolName, tool: toolName }],
        dryRun: config.dryRun,
      };
    }

    // Clima / dónde estoy: respuesta directa si hay zona; si no, pedir permiso.
    // No dejamos que el LLM diga «no tengo acceso a tiempo real».
    if (inferLocationNeed(userText)) {
      let place = getIdentity()?.location;
      if (place?.lat != null && place?.lon != null) {
        const fresh = await enrichLocation(place);
        if (fresh) {
          place = fresh;
          if (identity) identity.location = fresh;
        }
      }
      if (place?.summary || place?.weather || place?.label) {
        const reply = formatPlaceReply(userText, place, firstName(identity?.user));
        return {
          reply,
          pending: null,
          actions: [
            {
              status: 'executed',
              tool: 'request_location',
              toolName: 'request_location',
              result: {
                type: 'location',
                mensaje: reply,
                label: place.label || place.summary,
                weather: place.weather || '',
              },
            },
          ],
        };
      }
      if (place?.lat != null && place?.lon != null) {
        const reply = `${firstName(identity?.user) ? `${firstName(identity.user)}, ` : ''}tengo tu zona, pero ahora no he podido leer el tiempo. Prueba otra vez en un momento.`;
        return {
          reply,
          pending: null,
          actions: [
            {
              status: 'executed',
              tool: 'request_location',
              toolName: 'request_location',
              result: { type: 'location', mensaje: reply },
            },
          ],
        };
      }
      const local = await handleLocalAuto('request_location', {}, onEvent);
      return finalizeLocalTurn(local, { userText, history, onToken, onEvent });
    }

    const mixed = inferMixedQuickActions(userText, getMemory(userId), {
      hasLocation: Boolean(getIdentity()?.location?.lat),
    });
    if (mixed && !isAmbiguousForQuick(userText)) {
      const local = await runMixedQuickActions(mixed, onEvent);
      return finalizeLocalTurn(local, { userText, history, onToken, onEvent, fastPath: 'mixed_quick' });
    }

    const quick = inferQuickAction(userText, getMemory(userId), {
      hasLocation: Boolean(getIdentity()?.location?.lat),
    });
    if (quick && !isAmbiguousForQuick(userText)) {
      const local = await handleLocalAuto(quick.tool, quick.args, onEvent);
      return finalizeLocalTurn(local, { userText, history, onToken, onEvent });
    }
  }

  const mem = getMemory(userId);
  const threadSummary =
    mem?.threadSummary ||
    buildThreadSummary(history, { topic: mem?.lastThreadTopic || '' });

  let plan;
  try {
    onEvent?.({ type: 'phase', phase: 'Interpretando…' });
    plan = await planWithLlm(sliceHistory(messages, config.planHistoryLimit), { threadSummary });
    trackLlmTurn(userId, { toolCalls: plan?.toolCalls?.length || 0 });
  } catch (err) {
    const conversational = await chatAsPerson(messages, { onToken });
    if (conversational) {
      return {
        reply: conversational,
        pending: null,
        actions: [],
        recoveredFromLlmError: true,
      };
    }
    if (!hasLlmKey() || isLlmConnectivityError(err)) {
      const fallback = await offlineHeuristic(userText);
      return softenHeuristicReply(fallback, userText, history, onToken, onEvent);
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
    // El modelo a veces dice «lo he apuntado» sin tool: fuerza la acción real.
    if (!pending) {
      const forced = inferQuickAction(userText, getMemory(userId), {
        hasLocation: Boolean(getIdentity()?.location?.lat),
      });
      if (forced?.tool) {
        const local = await handleLocalAuto(forced.tool, forced.args, onEvent);
        return finalizeLocalTurn(local, { userText, history, onToken, onEvent });
      }
    }
    let reply =
      plan.content ||
      (await chatAsPerson(messages, { onToken })) ||
      'Estoy aquí para echarte un cable con tus apps. ¿Qué te apetece?';
    reply = scrubFinalReply(reply, [], firstName(getIdentity()?.user));
    await touchThreadMemory(userId, [], userText, history);
    // Conservar pending de confirmación si el modelo no lanzó tools (no lo tires a ciegas).
    return { reply, pending: pending || null, actions: [], dryRun: config.dryRun };
  }

  const actions = [];
  const facts = [];
  let nextPending = null;

  for (const call of plan.toolCalls) {
    if (call.name === 'igym_register_consumo') {
      call.arguments = enrichConsumoFromUserText(call.arguments, userText);
    } else if (call.name === 'igym_register_serie') {
      call.arguments = enrichSerieArgs(call.arguments, userText);
    } else if (call.name === 'mindra_create_emotion') {
      call.arguments = enrichEmotionArgs(call.arguments, userText);
    } else if (call.name === 'quefalta_add_to_list') {
      call.arguments = enrichNamedItems(call.arguments, userText, extractShoppingProducts);
    } else if (call.name === 'quefalta_add_to_pantry') {
      call.arguments = enrichNamedItems(call.arguments, userText, extractPantryAddProducts);
    } else if (call.name === 'quefalta_register_purchase') {
      call.arguments = enrichNamedItems(call.arguments, userText, extractBoughtProducts);
    } else if (call.name === 'quefalta_remove_from_list') {
      call.arguments = enrichNamedItems(call.arguments, userText, extractBoughtProducts);
    } else if (call.name === 'quefalta_register_consumption') {
      call.arguments = enrichNamedItems(call.arguments, userText, extractPantryProducts);
    } else if (call.name === 'questly_complete_task') {
      call.arguments = enrichTaskArgs(call.arguments, userText);
    }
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

    if (call.name === 'request_location') {
      const result = await executeTool(call.name, call.arguments);
      actions.push({ status: 'executed', tool: call.name, result });
      facts.push(
        result.type === 'location_request'
          ? 'Pediste permiso de ubicación del teléfono. No inventes una ciudad. Dile que pulse Permitir.'
          : `Ya hay ubicación: ${result.label}. Úsala; no vuelvas a pedir permiso.`,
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
        actions.push({
          status: 'error',
          tool: call.name,
          error: err.message,
          code: err.code,
          options: ['Reintentar', `Abrir ${toolApp(call.name)}`],
        });
        facts.push(`No pude abrir esa app. Discúlpate y ofrece el enlace si lo hay, o que la abra a mano.`);
      }
      continue;
    }

    try {
      const result = await runTool(call.name, call.arguments, onEvent);
      if (result?.needs_context) {
        actions.push({ status: 'needs_context', tool: call.name, result });
        facts.push(factFromResult(call.name, result));
        if (!nextPending) {
          nextPending = pendingFromNeedsContext(call.name, call.arguments, result);
        }
        continue;
      }
      if (result?.needs_confirmation) {
        actions.push({
          status: 'pending_confirmation',
          toolName: call.name,
          message: result.mensaje || result.message,
        });
        facts.push(result.mensaje || result.message || `Confirma ${humanToolLabel(call.name)}.`);
        if (!nextPending) {
          nextPending = pendingFromConfirmation(call.name, call.arguments, result);
        }
        continue;
      }
      actions.push({ status: 'executed', tool: call.name, result });
      facts.push(factFromResult(call.name, result));
    } catch (err) {
      actions.push({
        status: 'error',
        tool: call.name,
        error: err.message,
        code: err.code,
        options:
          err.code === 'APP_NOT_LINKED'
            ? ['Vincular']
            : ['Reintentar', `Abrir ${toolApp(call.name)}`],
      });
      if (err.code === 'APP_NOT_LINKED') {
        facts.push(
          `La app ${err.appLabel || toolApp(call.name)} no está vinculada a esta cuenta de Gara. Dile que la vincule desde el icono de cuenta (arriba a la derecha) con el email/usuario y la contraseña de ESA app; pueden ser distintos a los de Gara. No inventes que ya la usaste.`,
        );
      } else {
        facts.push(
          err.code === 'PRODUCTO_NO_RECONOCIDO' || err.code === 'PRODUCTO_AMBIGUO'
            ? `Falló en QueFalta: ${err.message}. Explica eso en humano; no muestres rutas ni códigos HTTP.`
            : `Falló ${humanToolLabel(call.name)} en ${toolApp(call.name)} (interno). No muestres el error técnico; discúlpate, menciona ${toolApp(call.name)} y ofrece alternativa.`,
        );
      }
    }
  }

  const reply = await composeReply({
    userText,
    history,
    facts,
    actions,
    draft: plan.content,
    pending: nextPending,
    onToken,
    onEvent,
  });
  await touchThreadMemory(userId, actions, userText, history);

  return {
    reply,
    pending: nextPending,
    actions,
    opens: extractOpens(actions),
    dataBlock: dataBlockFromActions(actions),
    dryRun: config.dryRun,
  };
}

async function finalizeConfirmedAction(pending, userText, history, onToken, onEvent) {
  const args =
    pending.toolName === 'igym_register_consumo'
      ? enrichConsumoFromUserText({ ...pending.arguments, confirmed: true }, userText)
      : { ...pending.arguments, confirmed: true };
  const decision = evaluateToolCall(
    { name: pending.toolName, arguments: args },
    { userText, confirmedTools: new Set([pending.toolName]) },
  );

  if (decision.status !== 'allowed') {
    return {
      reply:
        (await composeReply({
          userText,
          history,
          facts: [`Pendiente de confirmación en ${toolApp(pending.toolName)}.`],
          actions: [decision],
          pending,
          onToken,
          onEvent,
          preferLocal: true,
        })) || 'No pude confirmarlo. ¿Lo intentamos de otra forma?',
      pending,
      actions: [decision],
    };
  }

  const actions = [];
  const facts = [];
  let nextPending = null;
  try {
    const result = await runTool(pending.toolName, args, onEvent);
    if (result?.needs_context) {
      actions.push({ status: 'needs_context', tool: pending.toolName, result });
      facts.push(factFromResult(pending.toolName, result));
      nextPending = pendingFromNeedsContext(pending.toolName, args, result);
    } else if (result?.needs_confirmation) {
      actions.push({
        status: 'pending_confirmation',
        toolName: pending.toolName,
        message: result.mensaje || result.message,
      });
      facts.push(result.mensaje || result.message || `Confirma ${humanToolLabel(pending.toolName)}.`);
      nextPending = pendingFromConfirmation(pending.toolName, args, result);
    } else {
      actions.push({ status: 'executed', tool: pending.toolName, result });
      facts.push(factFromResult(pending.toolName, result));
    }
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

  const reply = await composeReply({
    userText,
    history,
    facts,
    actions,
    pending: nextPending,
    onToken,
    onEvent,
  });
  await touchThreadMemory(getIdentity()?.user?.id, actions, userText, history);

  return {
    reply,
    pending: nextPending,
    actions,
    dataBlock: dataBlockFromActions(actions),
    dryRun: config.dryRun,
  };
}

/**
 * Voz = modelo; verdad = facts + bloques verificados.
 * Solo cae a plantilla si no hay Groq o falla la síntesis.
 */
function hasStructuredReadReply(actions = [], local = '') {
  if (!local || !String(local).includes('\n')) return false;
  return (actions || []).some((a) => {
    if (a.status !== 'executed' || a.result?.dry_run) return false;
    const tool = String(a.tool || a.toolName || '');
    if (!isReadOnlyTool(tool)) return false;
    return String(a.result?.mensaje || '').includes('\n');
  });
}

async function composeReply({
  userText,
  history,
  facts = [],
  actions = [],
  draft = null,
  pending = null,
  onToken,
  onEvent,
  preferLocal = false,
} = {}) {
  const userName = firstName(getIdentity()?.user);
  const local = userFacingReply({ actions, facts, pending });
  // Consultas con listado ya formateado (nutrición, tareas…): no dejes que el LLM las deforme.
  if ((preferLocal || hasStructuredReadReply(actions, local)) && local) {
    return scrubFinalReply(local, actions, userName);
  }
  const fallback =
    local ||
    'Dime qué quieres hacer y lo gestiono en tus apps. Si era guardar algo, dímelo otra vez y lo apunto de verdad.';
  if (!hasLlmKey()) {
    return scrubFinalReply(fallback, actions, userName);
  }

  onEvent?.({ type: 'phase', phase: 'Escribiendo…' });
  const spoken = await humanize({
    userText,
    history,
    facts,
    draft,
    pending,
    actions,
    onToken,
  });
  if (spoken) return scrubFinalReply(spoken, actions, userName);
  return scrubFinalReply(fallback, actions, userName);
}

async function runMixedQuickActions(plan, onEvent) {
  const actions = [];
  let pending = null;
  for (const { tool, args } of plan) {
    if (pending) break;
    const decision = evaluateToolCall({ name: tool, arguments: args }, {});
    if (decision.status !== 'allowed') {
      actions.push({ ...decision, toolName: tool });
      continue;
    }
    try {
      const result = await runTool(tool, args, onEvent);
      if (result?.needs_context) {
        actions.push({ status: 'needs_context', tool, result });
        pending = pendingFromNeedsContext(tool, args, result);
        break;
      }
      if (result?.needs_confirmation) {
        actions.push({
          status: 'pending_confirmation',
          toolName: tool,
          message: result.mensaje || result.message,
        });
        pending = pendingFromConfirmation(tool, args, result);
        break;
      }
      actions.push({ status: 'executed', tool, result });
    } catch (err) {
      actions.push({
        status: 'error',
        tool,
        error: err.message,
        code: err.code,
      });
    }
  }
  return { pending, actions, mode: 'mixed_quick' };
}

async function finalizeLocalTurn(local, { userText, history, onToken, onEvent, fastPath = 'local_auto' } = {}) {
  const userId = getIdentity()?.user?.id || null;
  trackFastPath(userId, fastPath, {
    tool: local.actions?.[0]?.tool || local.actions?.[0]?.toolName || null,
  });
  const actions = local.actions || [];
  const facts = factsFromActions(actions, local.pending);
  const reply = await composeReply({
    userText,
    history,
    facts,
    actions,
    pending: local.pending,
    onToken,
    onEvent,
  });
  await touchThreadMemory(getIdentity()?.user?.id, actions, userText, history);
  return {
    ...local,
    reply,
    opens: local.opens || extractOpens(actions),
    dataBlock: dataBlockFromActions(actions),
  };
}

function factsFromActions(actions = [], pending = null) {
  const facts = [];
  for (const a of actions) {
    if (a.status === 'executed' || a.status === 'needs_context') {
      facts.push(factFromResult(a.tool || a.toolName, a.result));
    } else if (a.status === 'pending_confirmation') {
      facts.push(
        `Pendiente de confirmación: ${humanToolLabel(a.toolName || a.tool)} en ${toolApp(a.toolName || a.tool)}. Detalle: ${summarizeArgs(a.proposedArguments || a.arguments || {})}.`,
      );
    } else if (a.status === 'error') {
      facts.push(
        a.code === 'APP_NOT_LINKED'
          ? `La app ${toolApp(a.tool || a.toolName)} no está vinculada.`
          : `Falló ${humanToolLabel(a.tool || a.toolName)} en ${toolApp(a.tool || a.toolName)}.`,
      );
    }
  }
  if (pending && !pending.await && !facts.some((f) => /Pendiente de confirmación/.test(f))) {
    facts.push(
      `Debes pedir confirmación amable (sí/no) antes de seguir, nombrando la app ${toolApp(pending.toolName)}.`,
    );
  }
  return facts.filter(Boolean);
}

async function touchThreadMemory(userId, actions, userText, history) {
  if (!userId) return;
  const topic = inferThreadTopic(actions, userText);
  let summary = buildThreadSummary(history, {
    topic: topic || getMemory(userId)?.lastThreadTopic || '',
  });
  // Resumen LLM cuando el hilo ya tiene cuerpo (continuidad tipo chat)
  if ((history || []).length >= 4) {
    const llmSummary = await summarizeThreadWithLlm(history, { topic });
    if (llmSummary) summary = llmSummary;
  }
  rememberThreadContext(userId, { topic, summary });
}

async function runTool(name, args, onEvent) {
  refreshIdentityLinks();
  const phase = phaseLabel(name);
  onEvent?.({ type: 'phase', phase });
  // Narración multi-paso visible (como tool-use de ChatGPT)
  if (typeof onEvent === 'function' && phase && !/Pensando/.test(phase)) {
    onEvent({ type: 'status', text: phase });
  }
  const result = await executeTool(name, args);
  rememberFromAction(getIdentity()?.user?.id, name, result, args);
  if (config.dryRun && result?.dry_run) {
    return {
      ...result,
      message: `${POLICY_MESSAGES.dry_run_prefix}${name} planificado`,
    };
  }
  return result;
}

async function humanize({ userText, history, facts, draft = null, pending = null, actions = [], onToken }) {
  const mem = getMemory(getIdentity()?.user?.id);
  const threadSummary =
    mem?.threadSummary ||
    buildThreadSummary(history, { topic: mem?.lastThreadTopic || '' });
  const verifiedBlocks = verifiedBlocksFromActions(actions);

  const touched = facts
    .map((f) => {
      const m = /App tocada:\s*([A-Za-z]+)/.exec(f);
      return m?.[1];
    })
    .filter((a) => a && a !== 'Gara');
  const uniqueApps = [...new Set(touched)];

  const actionsSummary = [
    ...facts,
    pending?.await
      ? `Falta un dato concreto (${pending.await}). Pregunta solo eso; NO pidas confirmación sí/no.`
      : pending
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
    verifiedBlocks,
    threadSummary,
    onToken,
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

  if (facts.some((f) => f.includes('Falló') || f.startsWith('Falló'))) {
    const app = uniqueApps[0];
    return app
      ? `Se me ha atravesado algo al usarla en ${app}. ¿Lo reintentamos o preferías otra cosa?`
      : 'Se me ha atravesado algo al hacerlo. ¿Lo reintentamos o preferías otra cosa?';
  }
  if (verifiedBlocks[0]) return verifiedBlocks[0];
  if (uniqueApps.length === 1) {
    return `Listo, lo he hecho en ${uniqueApps[0]}.`;
  }
  if (uniqueApps.length > 1) {
    return `Listo: lo he gestionado en ${uniqueApps.join(' y ')}.`;
  }
  return null;
}

async function softenHeuristicReply(fallback, userText, history, onToken, onEvent) {
  const facts = factsFromActions(fallback.actions || [], fallback.pending);
  const reply = await composeReply({
    userText,
    history,
    facts: facts.length ? facts : [`Respuesta heurística: ${fallback.reply}`],
    actions: fallback.actions || [],
    pending: fallback.pending,
    onToken,
    onEvent,
    preferLocal: !hasLlmKey(),
  });

  return { ...fallback, reply };
}

function factFromResult(toolName, result) {
  const app = toolApp(toolName);
  if (toolName === 'ask_clarification') {
    return 'No se tocó ninguna app; solo pediste aclaración.';
  }
  if (toolName === 'request_location') {
    return result?.type === 'location_request'
      ? 'Pediste permiso de ubicación. El usuario debe pulsar Permitir en el teléfono.'
      : `Ya hay ubicación: ${result?.label || 'zona conocida'}.`;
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
  if (result?.pending_device) {
    return `App tocada: iPhone. La orden quedó PENDIENTE. Detalle: ${stripMarkdown(result.mensaje)}. NO digas que ya está creado en el iPhone. Pide ejecutar el atajo Gara Bridge.`;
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

function extractOpens(actions) {
  return (actions || [])
    .filter((a) => a.status === 'executed' && a.result?.type === 'open_app' && a.result?.url)
    .map((a) => ({
      app: a.result.app,
      label: a.result.label,
      url: a.result.url,
    }));
}

/** Evita «lo he apuntado» si no hubo escritura real en una app. */
export { scrubFalseWriteClaims, scrubFinalReply, scrubUserName } from './scrub.js';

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

function enrichSerieArgs(args = {}, userText = '') {
  const fromArgs =
    Array.isArray(args.series) && args.series.length
      ? args.series
      : args.ejercicio
        ? [args]
        : [];
  const fromText = parseSetsFromText(userText);
  if (fromText.length > fromArgs.length) {
    return { ...args, series: fromText };
  }
  return args;
}

function enrichTaskArgs(args = {}, userText = '') {
  const fromText = extractTaskQueries(userText);
  const fromArgs = [
    ...(Array.isArray(args.queries) ? args.queries : []),
    ...(Array.isArray(args.items) ? args.items.map((i) => i?.query || i?.title) : []),
    args.query,
    args.title,
  ].filter(Boolean);
  if (fromText.length > fromArgs.length) {
    return { ...args, queries: fromText };
  }
  return args;
}

function enrichEmotionArgs(args = {}, userText = '') {
  const intensityFromText = parseIntensityFromText(userText);
  const fromArgs =
    Array.isArray(args.emotions) && args.emotions.length
      ? args.emotions
      : args.emotion
        ? [
            {
              emotion: args.emotion,
              intensity: args.intensity ?? intensityFromText ?? null,
              trigger: args.trigger,
              notes: args.notes,
            },
          ]
        : [];
  const fromText = parseEmotionsFromText(userText);
  if (fromText.length > fromArgs.length) {
    return {
      emotions: fromText.map((e) => ({
        ...e,
        intensity: e.intensity ?? intensityFromText ?? null,
        notes: userText,
      })),
    };
  }
  if (intensityFromText != null && fromArgs.length) {
    return {
      ...args,
      intensity: args.intensity ?? intensityFromText,
      emotions: fromArgs.map((e) => ({
        ...e,
        intensity: e.intensity ?? intensityFromText,
      })),
    };
  }
  return args;
}

function stripMarkdown(text) {
  return String(text || '')
    .replace(/\*/g, '')
    .replace(/`/g, '')
    .trim();
}

function formatOptions(options) {
  const list = (options || []).filter(Boolean);
  if (!list.length) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]}, o ${list[1]}`;
  return `${list.slice(0, -1).join(', ')}, o ${list[list.length - 1]}`;
}

/** Respuesta lista para el usuario sin una segunda llamada al modelo. */
export function userFacingReply({ actions = [], facts = [], pending = null } = {}) {
  const list = Array.isArray(actions) ? actions : [];
  const factText = (facts || []).join('\n');
  const name = firstName(getIdentity()?.user);

  if (factText.includes('no está vinculada')) {
    const app = /(?:La app |app )([^.\n]+) no está vinculada/.exec(factText)?.[1]?.trim() || 'esa app';
    return name
      ? `${app} no está vinculada a tu cuenta de Gara, ${name}. Ábrela en cuenta con el usuario y la contraseña de esa app.`
      : `${app} no está vinculada a tu cuenta de Gara. Ábrela en el icono de cuenta (arriba a la derecha) con el usuario y la contraseña de esa app.`;
  }

  const clarify = list.find(
    (a) => a.tool === 'ask_clarification' || a.toolName === 'ask_clarification' || a.result?.type === 'clarification',
  );
  if (clarify?.result?.question) {
    const opts = formatOptions(clarify.result.options);
    const q = name && !clarify.result.question.includes(name)
      ? `${name}, ${clarify.result.question.charAt(0).toLowerCase()}${clarify.result.question.slice(1)}`
      : clarify.result.question;
    return opts ? `${q} ${opts}` : q;
  }

  const ctx = list.find((a) => a.status === 'needs_context');
  if (ctx?.result?.question) {
    const opts = formatOptions(ctx.result.options);
    const q = name && !ctx.result.question.includes(name)
      ? `${name}, ${ctx.result.question.charAt(0).toLowerCase()}${ctx.result.question.slice(1)}`
      : ctx.result.question;
    return opts ? `${q} ${opts}` : q;
  }

  const open = list.find((a) => a.status === 'executed' && a.result?.type === 'open_app');
  if (open?.result?.label) {
    return name ? `Claro, ${name}, te abro ${open.result.label}.` : `Claro, te abro ${open.result.label}.`;
  }

  const locAsk = list.find((a) => a.status === 'executed' && a.result?.type === 'location_request');
  if (locAsk?.result?.mensaje) {
    return locAsk.result.mensaje;
  }

  const done = list.find(
    (a) =>
      a.status === 'executed' &&
      !a.result?.dry_run &&
      (a.result?.mensaje || a.result?.message),
  );
  if (done) {
    const msg = String(done.result.mensaje || done.result.message || '').trim();
    if (msg) return msg;
  }

  const simulated = list.find((a) => a.status === 'executed' && a.result?.dry_run);
  if (simulated) {
    const msg = String(simulated.result.mensaje || simulated.result.message || '').trim();
    return msg
      ? `${msg} (modo simulación: no se ha guardado en la app).`
      : 'Lo he planificado en simulación; no se ha guardado en la app.';
  }

  if (pending) {
    const act = `Antes de ${humanToolLabel(pending.toolName)} en ${toolApp(pending.toolName)}, ¿me confirmas con un «sí»? Si no, dime «no».`;
    return name ? `${name}, ${act.charAt(0).toLowerCase()}${act.slice(1)}` : act;
  }

  const failed = list.find((a) => a.status === 'error');
  if (failed) {
    const app = toolApp(failed.tool || failed.toolName || '');
    const human = String(failed.error || '').trim();
    const technical = /\b(GET|POST|PUT|PATCH|DELETE) \//.test(human) || /→\s*\d{3}$/.test(human);
    if (failed.code === 'APP_NOT_LINKED') {
      return name
        ? `${app} no está vinculada, ${name}. Ábrela en cuenta con el usuario y la contraseña de esa app, o pulsa Vincular.`
        : `${app} no está vinculada. Ábrela en cuenta con el usuario y la contraseña de esa app, o pulsa Vincular.`;
    }
    if (human && !technical) {
      return human;
    }
    if (app && app !== 'Gara') {
      return name
        ? `Se me ha atravesado algo en ${app}, ${name}. Puedes reintentar o abrir ${app}.`
        : `Se me ha atravesado algo en ${app}. Puedes reintentar o abrir ${app}.`;
    }
    return name
      ? `Se me ha atravesado algo al hacerlo, ${name}. ¿Lo reintentamos?`
      : 'Se me ha atravesado algo al hacerlo. ¿Lo reintentamos?';
  }

  return null;
}

function isShortAffirmative(text) {
  const t = text.trim().toLowerCase();
  if (['sí', 'si', 'ok', 'vale', 'confirmo', 'adelante', 'yes'].includes(t)) return true;
  return /^(sí|si)\b/.test(t) && t.length < 48;
}

function isShortNegative(text) {
  const t = text.trim().toLowerCase();
  if (['no', 'nop', 'cancelar', 'cancela'].includes(t)) return true;
  if (/^(ahora )?no\b/.test(t) && t.length < 80) return true;
  if (/^cancel/.test(t) && t.length < 80) return true;
  return false;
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
  const consult = inferConsult(userText);
  if (consult) {
    return handleLocalAuto(consult.tool, consult.args);
  }

  const quick = inferQuickAction(userText, undefined, {
    hasLocation: Boolean(getIdentity()?.location?.lat),
  });
  if (quick) {
    return handleLocalAuto(quick.tool, quick.args);
  }

  const t = userText.toLowerCase();

  if (/falta|comprar|lista/.test(t) && /leche|pan|huevo|arroz|café|cafe/.test(t) && !/^qu[eé]\s+falta/.test(t) && !/qu[eé] (tengo que |debo )?comprar/.test(t)) {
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

  const parsedSets = isPureDomain(userText, 'workout') ? parseSetsFromText(userText) : [];
  if (parsedSets.length) {
    return handleLocalAuto(
      'igym_register_serie',
      parsedSets.length === 1 ? parsedSets[0] : { series: parsedSets },
    );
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

  if (/media tools|mediatools|convertir|conversi[oó]n de (audio|v[ií]deo|imagen|pdf)/.test(t)) {
    return handleLocalAuto('mediatools_get_capabilities', {});
  }

  return {
    reply: 'Dime con más detalle qué necesitas y lo vemos.',
    pending: null,
    actions: [],
    mode: 'offline_heuristic',
  };
}

async function handleLocalAuto(name, args, onEvent) {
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
  try {
    const result = await runTool(name, args, onEvent);
    if (result?.needs_context) {
      const nextPending = pendingFromNeedsContext(name, args, result);
      return {
        reply: result.question || factFromResult(name, result),
        pending: nextPending,
        actions: [{ status: 'needs_context', tool: name, result }],
        dryRun: config.dryRun,
        mode: 'offline_heuristic',
      };
    }
    if (result?.needs_confirmation) {
      return {
        reply: result.mensaje || result.message || '¿Lo confirmo?',
        pending: pendingFromConfirmation(name, args, result),
        actions: [
          {
            status: 'pending_confirmation',
            toolName: name,
            message: result.mensaje || result.message,
          },
        ],
        dryRun: config.dryRun,
        mode: 'offline_heuristic',
      };
    }
    return {
      reply: result?.mensaje || result?.message || factFromResult(name, result),
      pending: null,
      actions: [{ status: 'executed', tool: name, result }],
      opens: extractOpens([{ status: 'executed', tool: name, result }]),
      dryRun: config.dryRun,
      mode: 'offline_heuristic',
    };
  } catch (err) {
    const actions = [
      {
        status: 'error',
        tool: name,
        error: err.message,
        code: err.code,
        options:
          err.code === 'APP_NOT_LINKED' ? ['Vincular'] : ['Reintentar', `Abrir ${toolApp(name)}`],
      },
    ];
    return {
      reply: err.message,
      pending: null,
      actions,
      mode: 'offline_heuristic',
    };
  }
}
