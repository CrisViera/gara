function unwrapList(data) {
  if (Array.isArray(data)) return data;
  for (const value of [data?.recipes, data?.items, data?.results, data?.data]) {
    if (Array.isArray(value)) return value;
  }
  if (Array.isArray(data?.data?.recipes)) return data.data.recipes;
  return [];
}

function recipeLabel(recipe) {
  return recipe?.title || recipe?.name || recipe?.nombre || `Receta ${recipe?.id || ''}`.trim();
}

function sessionFrom(data) {
  return data?.session || data?.data?.session || data?.data || data || null;
}

function sessionId(data) {
  const session = sessionFrom(data);
  return session?.id || session?.session_id || session?.sessionId || null;
}

export async function miseSearchRecipes(args, { apiFetch, dryRun = false }) {
  const q = String(args?.q || args?.query || '').trim();
  if (!q) {
    return {
      needs_context: true,
      question: '¿Qué receta quieres buscar en Mise?',
      options: ['Pasta', 'Pollo', 'Arroz', 'Postres'],
    };
  }
  if (dryRun) {
    return {
      dry_run: true,
      app: 'mise',
      method: 'GET',
      path: `/gara/recipes/search?q=${encodeURIComponent(q)}`,
      mensaje: `Buscaría «${q}» en las recetas de Mise.`,
    };
  }

  const data = await apiFetch('mise', `/gara/recipes/search?q=${encodeURIComponent(q)}`);
  const recipes = unwrapList(data).slice(0, 10);
  return {
    ...data,
    recipes,
    items: recipes,
    mensaje: recipes.length
      ? `Recetas en Mise:\n${recipes.map((recipe) => `· ${recipeLabel(recipe)}`).join('\n')}`
      : `No encontré recetas para «${q}» en Mise.`,
  };
}

export async function miseStartSession(args, { apiFetch, dryRun = false }) {
  const recipeId = args?.recipe_id || args?.recipeId || args?.id;
  if (!recipeId) {
    return {
      needs_context: true,
      question: '¿Qué receta de Mise quieres empezar?',
      options: ['Buscar recetas', 'Abrir guardadas'],
    };
  }
  const body = { recipe_id: recipeId };
  if (args?.servings != null) body.servings = Number(args.servings);

  if (dryRun) {
    return {
      dry_run: true,
      app: 'mise',
      method: 'POST',
      path: '/gara/sessions',
      body,
      mensaje: `Empezaría la sesión de cocina en Mise para la receta ${recipeId}.`,
    };
  }

  const data = await apiFetch('mise', '/gara/sessions', { method: 'POST', body });
  const id = sessionId(data);
  return {
    ...data,
    mensaje: data?.mensaje || data?.message || 'He iniciado la sesión de cocina en Mise.',
    _gara: { id, session_id: id, recipe_id: recipeId },
  };
}

export async function miseGetActiveSession(_args, { apiFetch, dryRun = false }) {
  if (dryRun) {
    return {
      dry_run: true,
      app: 'mise',
      method: 'GET',
      path: '/gara/sessions/active',
      mensaje: 'Consultaría la sesión de cocina activa en Mise.',
    };
  }

  const data = await apiFetch('mise', '/gara/sessions/active');
  const session = sessionFrom(data);
  const id = sessionId(data);
  if (!session || data?.active === false || data?.session === null) {
    return { ...data, session: null, mensaje: 'No hay ninguna sesión de cocina activa en Mise.' };
  }
  const step = session.current_step ?? session.step ?? session.step_index;
  const title = recipeLabel(session.recipe || session);
  return {
    ...data,
    session,
    mensaje:
      data?.mensaje ||
      data?.message ||
      `Sesión activa en Mise: ${title}${step != null ? `, paso ${Number(step) + 1}` : ''}.`,
    _gara: { id, session_id: id },
  };
}

export async function miseControlSession(args, { apiFetch, dryRun = false }) {
  const action = String(args?.action || '').trim();
  const allowed = new Set(['next', 'previous', 'pause', 'resume', 'complete']);
  if (!allowed.has(action)) {
    return {
      needs_context: true,
      question: '¿Qué quieres hacer con la sesión de Mise?',
      options: ['Siguiente paso', 'Paso anterior', 'Pausar', 'Reanudar', 'Completar'],
    };
  }

  let id = args?.session_id || args?.sessionId || args?.id || null;
  if (!id && dryRun) id = ':id';
  if (!id) {
    const active = await apiFetch('mise', '/gara/sessions/active');
    id = sessionId(active);
    if (!id) {
      return { mensaje: 'No hay ninguna sesión de cocina activa en Mise.' };
    }
  }

  const path = `/gara/sessions/${encodeURIComponent(id)}`;
  const body = { action };
  if (dryRun) {
    return {
      dry_run: true,
      app: 'mise',
      method: 'PATCH',
      path,
      body,
      mensaje: `Aplicaría «${action}» a la sesión de cocina en Mise.`,
    };
  }

  const data = await apiFetch('mise', path, { method: 'PATCH', body });
  const messages = {
    next: 'He avanzado al siguiente paso en Mise.',
    previous: 'He vuelto al paso anterior en Mise.',
    pause: 'He pausado la sesión de cocina en Mise.',
    resume: 'He reanudado la sesión de cocina en Mise.',
    complete: 'He completado la sesión de cocina en Mise.',
  };
  return {
    ...data,
    mensaje: data?.mensaje || data?.message || messages[action],
    _gara: { id, session_id: id, action },
  };
}
