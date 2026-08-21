/**
 * Resuelve un alimento semántico (nombre + cantidad + unidad) contra iGym
 * y registra el consumo con el payload real de AlimentoController.
 */

const UNIDAD_A_GRAMOS = {
  g: (n) => n,
  ml: (n) => n,
  ud: (n) => n * 100,
  porcion: (n) => n * 150,
};

export function toGramos(cantidad, unidad) {
  const n = Number(cantidad);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error('Cantidad inválida');
  }
  const fn = UNIDAD_A_GRAMOS[unidad];
  if (!fn) {
    throw new Error(`Unidad no soportada: ${unidad}`);
  }
  const gramos = Math.round(fn(n));
  if (gramos < 1 || gramos > 5000) {
    throw new Error(`Gramos fuera de rango: ${gramos}`);
  }
  return gramos;
}

/**
 * Elige el mejor candidato de /alimentos/buscar o /nutricion/buscar.
 * Preferencia: catálogo local (id) > remoto con macros.
 */
export function pickBestAlimento(searchPayload, query) {
  const data = searchPayload?.data ?? searchPayload ?? {};
  const productos = Array.isArray(data.productos)
    ? data.productos
    : [
        ...(Array.isArray(data.local) ? data.local : []),
        ...(Array.isArray(data.remoto) ? data.remoto : []),
      ];

  if (!productos.length) {
    return null;
  }

  const q = String(query || '').toLowerCase().trim();
  const scored = productos.map((p, index) => {
    const nombre = String(p.nombre || p.name || '').toLowerCase();
    let score = 0;
    if (nombre === q) score += 100;
    if (nombre.includes(q) || q.includes(nombre)) score += 40;
    if (p.id != null || p.alimento_catalogo_id != null) score += 30;
    if (p.calorias != null || p.energia_kcal != null) score += 10;
    score -= index;
    return { p, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.p ?? null;
}

/**
 * @param {{ alimento: string, cantidad: number, unidad: string, tipo_comida?: string }} args
 * @param {{ apiFetch: Function, dryRun: boolean }} deps
 */
export async function resolveAlimentoAndRegister(args, { apiFetch, dryRun }) {
  const gramos = toGramos(args.cantidad, args.unidad);
  const tipoComida = args.tipo_comida || 'snack';
  const query = String(args.alimento || '').trim();

  if (query.length < 2) {
    throw new Error('Nombre de alimento demasiado corto');
  }

  if (dryRun) {
    return {
      dry_run: true,
      app: 'igym',
      method: 'POST',
      path: '/alimentos/consumos',
      body: {
        _resolved: {
          query,
          gramos,
          tipo_comida: tipoComida,
          unidad_original: args.unidad,
          cantidad_original: args.cantidad,
        },
      },
      message: `Resolvería «${query}» → ${gramos} g (${tipoComida})`,
    };
  }

  const search = await apiFetch('igym', `/alimentos/buscar?q=${encodeURIComponent(query)}`);
  const best = pickBestAlimento(search, query);

  /** @type {Record<string, unknown>} */
  const body = {
    gramos,
    tipo_comida: tipoComida,
    nombre: best?.nombre || query,
  };

  const catalogId = best?.id ?? best?.alimento_catalogo_id ?? null;
  if (catalogId != null) {
    body.alimento_catalogo_id = catalogId;
  } else if (best) {
    // Remoto / OFF: enviar macros si vienen en el resultado
    body.calorias = Math.round(Number(best.calorias ?? best.energia_kcal ?? 0));
    body.proteinas_g = Number(best.proteinas_g ?? best.proteins ?? 0);
    body.carbohidratos_g = Number(best.carbohidratos_g ?? best.carbs ?? 0);
    body.grasas_g = Number(best.grasas_g ?? best.fat ?? 0);

    if (!body.calorias) {
      const err = new Error(
        `Encontré «${best.nombre || query}» pero sin macros ni id de catálogo. Elige el alimento en iGym.`,
      );
      err.code = 'ALIMENTO_SIN_MACROS';
      err.candidato = best;
      throw err;
    }
  } else {
    const err = new Error(`No encontré «${query}» en el catálogo de iGym.`);
    err.code = 'ALIMENTO_NO_ENCONTRADO';
    throw err;
  }

  const created = await apiFetch('igym', '/alimentos/consumos', {
    method: 'POST',
    body,
  });

  return {
    ...created,
    mensaje: `Registrado en iGym: ${body.nombre} (${gramos} g, ${tipoComida}).`,
    _gara: { query, gramos, catalogId, tipo_comida: tipoComida },
  };
}
