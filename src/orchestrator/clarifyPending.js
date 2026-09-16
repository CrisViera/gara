/**
 * Pending genérico para needs_context (iGym / Questly / QueFalta / etc.).
 * Mindra con await de campo sigue en mindraForms.mergeMindraPendingReply.
 */

function fold(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function isCancelClarify(text) {
  const t = fold(text);
  if (!t) return false;
  if (['no', 'nop', 'cancelar', 'cancela', 'cancel'].includes(t)) return true;
  if (/^(ahora )?no\b/.test(t) && t.length < 80) return true;
  if (/^cancel/.test(t) && t.length < 80) return true;
  return false;
}

/**
 * @param {string} toolName
 * @param {object} callArgs
 * @param {object} result needs_context payload
 */
export function pendingFromNeedsContext(toolName, callArgs = {}, result = {}) {
  const draft = result.draft && typeof result.draft === 'object' ? result.draft : callArgs;
  // Pedir permiso para abrir sesión: UI Sí/No (sin await)
  if (result.reason === 'no_active_workout') {
    return {
      toolName,
      arguments: { ...draft, start_if_needed: true },
      question: result.question,
      options: result.options,
    };
  }
  return {
    toolName,
    arguments: { ...draft },
    await: result.await || result.reason || 'clarify',
    reason: result.reason || null,
    question: result.question,
    options: result.options,
  };
}

/**
 * Pending tras needs_confirmation del adapter (p. ej. torrent add/remove).
 * Conserva url/title/hash enriquecidos para el «sí».
 */
export function pendingFromConfirmation(toolName, callArgs = {}, result = {}) {
  const args = { ...(callArgs || {}) };
  if (result?.url) args.url = result.url;
  if (result?.magnet) args.magnet = result.magnet;
  if (result?.title) args.title = result.title;
  if (result?.hash) args.hash = result.hash;
  if (result?.delete_files != null) args.delete_files = result.delete_files;
  if (result?.name) args.name = result.name;
  args.confirmed = false;
  return {
    toolName,
    arguments: args,
    question: result.mensaje || result.message || null,
  };
}

/**
 * Fusiona la respuesta del usuario (chip o texto) en los args del tool.
 * @returns {{ arguments: object, done: boolean, cancelled?: boolean, hint?: string }}
 */
export function applyClarifyReply(pending, userText) {
  const text = String(userText || '').trim();
  if (!text) {
    return { arguments: pending.arguments || {}, done: false, hint: pending.question || 'Elige una opción.' };
  }
  if (isCancelClarify(text)) {
    return { arguments: pending.arguments || {}, done: false, cancelled: true };
  }

  const args = { ...(pending.arguments || {}) };
  const reason = String(pending.await || pending.reason || '');

  if (
    reason === 'ambiguous_exercise' ||
    reason === 'exercise_not_found' ||
    reason === 'missing_exercise'
  ) {
    args.ejercicio = text;
    args.query = text;
    return { arguments: args, done: true };
  }

  if (reason === 'missing_reps') {
    const n = Number(String(text).replace(/[^\d]/g, ''));
    if (!Number.isFinite(n) || n < 1) {
      return { arguments: args, done: false, hint: 'Dime un número de repeticiones (p. ej. 8).' };
    }
    args.repeticiones = n;
    return { arguments: args, done: true };
  }

  if (reason === 'which_task' || reason === 'ambiguous_task' || reason === 'task_not_found') {
    args.queries = [text];
    args.query = text;
    args.title = text;
    return { arguments: args, done: true };
  }

  if (reason === 'ambiguous_product') {
    if (Array.isArray(args.items) && args.items.length) {
      args.items = args.items.map((it, i) => (i === 0 ? { ...it, producto: text } : it));
    } else {
      args.producto = text;
      args.items = [{ producto: text, cantidad: Number(args.cantidad) || 1 }];
    }
    // Proxy QueFalta guarda la orden en draft
    if (args.intencion && !args.items?.length) {
      args.items = [{ producto: text, cantidad: 1 }];
    }
    return { arguments: args, done: true };
  }

  if (
    reason === 'which_reward' ||
    reason === 'ambiguous_reward' ||
    reason === 'reward_not_found'
  ) {
    args.query = text;
    args.title = text;
    args.reward = text;
    return { arguments: args, done: true };
  }

  if (reason === 'which_child' || reason === 'ambiguous_child') {
    args.child = text;
    args.hijo = text;
    args.child_query = text;
    return { arguments: args, done: true };
  }

  if (reason === 'ambiguous_focus' || reason === 'which_focus' || reason === 'missing_focus') {
    args.foco = text;
    args.focus = text;
    return { arguments: args, done: true };
  }

  if (reason === 'which_poem' || reason === 'ambiguous_poem') {
    args.query = text;
    args.title = text;
    return { arguments: args, done: true };
  }

  if (reason === 'meal_batch_confirm') {
    const t = fold(text);
    if (/apuntar todos/.test(t) || ['si', 'sí', 'ok', 'vale', 'confirmo', 'adelante', 'yes'].includes(t)) {
      args.meal_batch_confirmed = true;
      return { arguments: args, done: true };
    }
    return {
      arguments: args,
      done: false,
      hint: 'Pulsa «Sí, apuntar todos» para continuar, o Cancelar.',
    };
  }

  if (reason === 'quefalta_batch_confirm') {
    const t = fold(text);
    if (/confirmar todos/.test(t) || ['si', 'sí', 'ok', 'vale', 'confirmo', 'adelante', 'yes'].includes(t)) {
      args.quefalta_batch_confirmed = true;
      return { arguments: args, done: true };
    }
    return {
      arguments: args,
      done: false,
      hint: 'Pulsa «Sí, confirmar todos» para continuar, o Cancelar.',
    };
  }

  if (reason === 'ambiguous_food' || reason === 'food_not_found') {
    const raw = text.trim();
    const aiOption = String(args.ai_option || '');
    const pickedAi =
      Boolean(args._ai_estimate) &&
      (/·\s*ia\b/i.test(raw) ||
        /estimar con ia/i.test(raw) ||
        (aiOption && fold(raw) === fold(aiOption)) ||
        (args._ai_estimate?.nombre &&
          fold(raw).startsWith(fold(args._ai_estimate.nombre)) &&
          /ia|kcal|estim/i.test(raw)));

    const idx = Number.isFinite(Number(args._meal_index)) ? Number(args._meal_index) : 0;

    if (pickedAi) {
      args.accept_ai = true;
      args.confirmed = true;
      args.alimento = String(args._ai_estimate?.nombre || args.alimento || raw)
        .replace(/\s*·.*$/, '')
        .trim();
      args.query = args.alimento;
    } else {
      const clean = raw.replace(/\s*·.*$/, '').trim();
      args.accept_ai = false;
      args.confirmed = true;
      args.alimento = clean;
      args.query = clean;
      args._ai_estimate = undefined;
      args.ai_option = undefined;
    }
    if (Array.isArray(args.items) && args.items.length) {
      args.items = args.items.map((it, i) =>
        i === idx
          ? {
              ...it,
              alimento: args.alimento,
              confirmed: true,
              accept_ai: Boolean(args.accept_ai),
              _ai_estimate: args.accept_ai ? args._ai_estimate : undefined,
            }
          : it,
      );
    } else {
      args.items = [
        {
          alimento: args.alimento,
          cantidad: args.cantidad,
          unidad: args.unidad,
          tipo_comida: args.tipo_comida,
          confirmed: true,
          accept_ai: Boolean(args.accept_ai),
          _ai_estimate: args.accept_ai ? args._ai_estimate : undefined,
        },
      ];
    }
    args._meal_index = idx;
    return { arguments: args, done: true };
  }

  if (reason === 'ambiguous_challenge' || reason === 'challenge_not_found') {
    args.query = text;
    args.title = text;
    return { arguments: args, done: true };
  }

  if (reason === 'ambiguous_review' || reason === 'review_not_found') {
    args.query = text;
    args.title = text;
    return { arguments: args, done: true };
  }

  // Fallback por tool
  const tool = String(pending.toolName || '');
  if (/serie|workout/.test(tool)) {
    args.ejercicio = text;
    return { arguments: args, done: true };
  }
  if (/task|questly/.test(tool)) {
    args.queries = [text];
    args.query = text;
    return { arguments: args, done: true };
  }
  if (/quefalta/.test(tool)) {
    args.producto = text;
    args.items = [{ producto: text, cantidad: 1 }];
    return { arguments: args, done: true };
  }

  args.descripcion = text;
  return { arguments: args, done: true };
}
