import { compactListMessage } from '../present/format.js';

function unwrapList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.data)) return payload.data.data;
  return [];
}

function todayStamp() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

const TIPO_LABEL = {
  desayuno: 'Desayuno',
  almuerzo: 'Almuerzo',
  merienda: 'Merienda',
  cena: 'Cena',
  snack: 'Snack',
  pre_entreno: 'Pre entreno',
  post_entreno: 'Post entreno',
};

function formatConsumoLine(c) {
  const nombre = String(c?.nombre || 'alimento').trim();
  const gramos = c?.gramos != null ? Number(c.gramos) : null;
  const kcal = c?.calorias != null ? Number(c.calorias) : null;
  const qty =
    gramos != null && Number.isFinite(gramos)
      ? `${gramos % 1 === 0 ? gramos : gramos.toFixed(1)} g`
      : c?.porcion_descripcion || '';
  const cal = kcal != null && Number.isFinite(kcal) ? `*${Math.round(kcal)} kcal*` : '';
  const bits = [`**${nombre}**`, qty, cal].filter(Boolean);
  return `· ${bits.join(' · ')}`;
}

function ratioLine(value, objective, unit) {
  if (value == null) return null;
  if (objective != null) return `**${value}** de ${objective} ${unit}`;
  return `**${value}** ${unit}`;
}

function mealBlocks(byTipo) {
  const mealOrder = ['desayuno', 'almuerzo', 'merienda', 'cena', 'snack', 'pre_entreno', 'post_entreno'];
  const blocks = [];
  const meals = [];
  const pushTipo = (tipo, list) => {
    if (!list?.length) return;
    const label = TIPO_LABEL[tipo] || tipo;
    blocks.push([`## ${label}`, ...list.map((item) => formatConsumoLine(item))].join('\n'));
    meals.push({
      tipo,
      label,
      items: list.map((item) => ({
        nombre: item.nombre,
        gramos: item.gramos,
        calorias: item.calorias,
        tipo_comida: item.tipo_comida,
      })),
    });
  };
  for (const tipo of mealOrder) pushTipo(tipo, byTipo.get(tipo));
  for (const [tipo, list] of byTipo) {
    if (!mealOrder.includes(tipo)) pushTipo(tipo, list);
  }
  return { blocks, meals };
}

/**
 * @param {object} payload resumen-hoy
 * @param {object} [consumosPayload] lista /alimentos/consumos
 * @param {{ focusTipo?: string|null }} [opts]
 */
export function summarizeNutricion(payload, consumosPayload = null, opts = {}) {
  const focusTipo = opts?.focusTipo ? String(opts.focusTipo).toLowerCase() : null;
  const d = payload?.data && !Array.isArray(payload.data) ? payload.data : payload || {};
  const c = d.consumido_hoy || d.consumido || {};
  const o = d.macros_objetivo || {};
  const agua = d.agua || {};
  const totales = consumosPayload?.totales || d.totales || {};
  const kcal = c.calorias ?? c.kcal ?? totales.calorias ?? null;
  const kcalObj = o.calorias ?? o.kcal;
  const prot = c.proteinas_g ?? c.proteinas ?? totales.proteinas_g ?? null;
  const protObj = o.proteinas_g ?? o.proteinas;
  const carbs = c.carbohidratos_g ?? c.carbohidratos ?? totales.carbohidratos_g ?? null;
  const carbsObj = o.carbohidratos_g ?? o.carbohidratos;
  const ml = agua.ml ?? agua.consumido_ml;
  const mlObj = agua.objetivo_ml ?? agua.meta_ml;

  const consumos = unwrapList(consumosPayload);
  const byTipo = new Map();
  for (const item of consumos) {
    const tipo = String(item?.tipo_comida || 'snack');
    if (focusTipo && tipo !== focusTipo) continue;
    if (!byTipo.has(tipo)) byTipo.set(tipo, []);
    byTipo.get(tipo).push(item);
  }

  if (kcal == null && prot == null && ml == null && !consumos.length) {
    return {
      ...payload,
      mensaje: 'He mirado iGym y no he podido leer el resumen de nutrición de hoy.',
      meals: [],
    };
  }

  const { blocks, meals } = mealBlocks(byTipo);

  if (focusTipo) {
    const label = TIPO_LABEL[focusTipo] || focusTipo;
    if (!blocks.length) {
      return {
        ...payload,
        mensaje: `En **iGym** no veo nada apuntado en *${label.toLowerCase()}* todavía.`,
        meals: [],
      };
    }
    return {
      ...payload,
      mensaje: `## En iGym, ${label.toLowerCase()}\n${blocks.map((b) => b.replace(/^## .+\n/, '')).join('\n\n')}`,
      meals,
    };
  }

  const macroLines = [
    ratioLine(kcal, kcalObj, 'kcal'),
    ratioLine(prot, protObj, 'g de proteína'),
    ratioLine(carbs, carbsObj, 'g de carbohidratos'),
    ratioLine(ml, mlObj, 'ml de agua'),
  ].filter(Boolean);

  const parts = [];
  if (macroLines.length) {
    parts.push(`**Hoy en iGym vas así:**\n${macroLines.join('\n')}`);
  } else {
    parts.push('**Hoy en iGym:**');
  }
  if (blocks.length) {
    parts.push(blocks.join('\n\n'));
  }

  return {
    ...payload,
    mensaje: parts.join('\n\n'),
    meals,
    macros: {
      kcal: kcal ?? null,
      kcalObj: kcalObj ?? null,
      prot: prot ?? null,
      protObj: protObj ?? null,
      carbs: carbs ?? null,
      carbsObj: carbsObj ?? null,
      ml: ml ?? null,
      mlObj: mlObj ?? null,
    },
  };
}

export function summarizeWorkouts(payload) {
  const list = unwrapList(payload).filter((e) => e && (e.inicio || e.created_at));
  if (!list.length) {
    return {
      entrenamientos: [],
      mensaje: 'En iGym no veo entrenamientos de hoy.',
    };
  }

  const lines = [];
  for (const ent of list) {
    const series = Array.isArray(ent.series) ? ent.series : [];
    if (!series.length) {
      lines.push('Sesión sin series apuntadas');
      continue;
    }
    for (const s of series) {
      const nombre = s.ejercicio?.nombre || s.nombre || 'ejercicio';
      const reps = s.repeticiones_realizadas ?? s.repeticiones ?? s.reps;
      const peso = s.peso_usado ?? s.peso_kg ?? s.peso;
      const kg = peso != null && peso !== '' ? ` · ${peso} kg` : '';
      const n = s.numero_serie != null ? `${s.numero_serie}. ` : '';
      lines.push(`${n}${nombre}${reps != null ? ` · ${reps} reps` : ''}${kg}`);
    }
  }

  return {
    entrenamientos: list,
    mensaje: lines.length
      ? compactListMessage('Hoy en iGym', lines, { max: 8 })
      : 'En iGym no veo series de hoy.',
  };
}

export { todayStamp };
