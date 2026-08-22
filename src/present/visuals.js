/** @typedef {{ label: string, value: number, max?: number|null, unit?: string, color?: string }} VizItem */
/** @typedef {{ kind: 'progress'|'donut'|'bars', title?: string, items: VizItem[] }} VisualSpec */

const MEAL_ORDER = ['desayuno', 'almuerzo', 'merienda', 'cena', 'snack'];

function num(raw) {
  if (raw == null) return null;
  const m = String(raw)
    .replace(/[^\d.,≈~+-]/g, ' ')
    .match(/(\d+(?:[.,]\d+)?)/);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function fold(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

/** @param {Record<string, unknown>|null|undefined} macros */
export function visualsFromMacros(macros, title = 'Resumen') {
  if (!macros || typeof macros !== 'object') return [];
  /** @type {VizItem[]} */
  const items = [];
  if (macros.kcal != null) {
    items.push({
      label: 'Calorías',
      value: Number(macros.kcal),
      max: macros.kcalObj != null ? Number(macros.kcalObj) : null,
      unit: 'kcal',
      color: 'kcal',
    });
  }
  if (macros.prot != null) {
    items.push({
      label: 'Proteína',
      value: Number(macros.prot),
      max: macros.protObj != null ? Number(macros.protObj) : null,
      unit: 'g',
      color: 'prot',
    });
  }
  if (macros.carbs != null) {
    items.push({
      label: 'Carbohidratos',
      value: Number(macros.carbs),
      max: macros.carbsObj != null ? Number(macros.carbsObj) : null,
      unit: 'g',
      color: 'carbs',
    });
  }
  if (macros.fat != null || macros.grasas != null) {
    const v = macros.fat ?? macros.grasas;
    items.push({
      label: 'Grasas',
      value: Number(v),
      max: macros.fatObj != null ? Number(macros.fatObj) : macros.grasasObj != null ? Number(macros.grasasObj) : null,
      unit: 'g',
      color: 'fat',
    });
  }
  if (macros.ml != null) {
    items.push({
      label: 'Agua',
      value: Number(macros.ml),
      max: macros.mlObj != null ? Number(macros.mlObj) : null,
      unit: 'ml',
      color: 'water',
    });
  }
  if (!items.length) return [];
  return [{ kind: 'progress', title, items }];
}

/** @param {Array<{ label?: string, tipo?: string, items?: Array<{ nombre?: string, calorias?: number, proteinas_g?: number, carbohidratos_g?: number, grasas_g?: number }> }>} meals */
export function visualsFromMeals(meals, title = 'Por comida') {
  if (!Array.isArray(meals) || !meals.length) return [];
  /** @type {VizItem[]} */
  const byMeal = [];
  for (const meal of meals) {
    const list = Array.isArray(meal.items) ? meal.items : [];
    const kcal = list.reduce((s, i) => s + (Number(i.calorias) || 0), 0);
    if (kcal > 0) {
      byMeal.push({ label: meal.label || meal.tipo || 'Comida', value: Math.round(kcal), unit: 'kcal', color: 'kcal' });
    }
  }
  const visuals = [];
  if (byMeal.length >= 2) {
    visuals.push({ kind: 'bars', title, items: byMeal });
  } else if (byMeal.length === 1 && meals[0]?.items?.length) {
    const items = meals[0].items
      .map((i) => ({
        label: String(i.nombre || 'Alimento').slice(0, 32),
        value: Math.round(Number(i.calorias) || 0),
        unit: 'kcal',
        color: 'kcal',
      }))
      .filter((i) => i.value > 0);
    if (items.length >= 2) {
      visuals.push({ kind: 'bars', title: meals[0].label || title, items });
    }
    const macroDonut = macroDonutFromItems(meals[0].items);
    if (macroDonut) visuals.push(macroDonut);
  }
  return visuals;
}

function macroDonutFromItems(items) {
  let prot = 0;
  let carbs = 0;
  let fat = 0;
  for (const i of items || []) {
    prot += Number(i.proteinas_g ?? i.proteina) || 0;
    carbs += Number(i.carbohidratos_g ?? i.carbs) || 0;
    fat += Number(i.grasas_g ?? i.grasas) || 0;
  }
  if (prot + carbs + fat < 1) return null;
  return {
    kind: 'donut',
    title: 'Macros',
    items: [
      { label: 'Proteína', value: Math.round(prot * 10) / 10, unit: 'g', color: 'prot' },
      { label: 'Carbohidratos', value: Math.round(carbs * 10) / 10, unit: 'g', color: 'carbs' },
      { label: 'Grasas', value: Math.round(fat * 10) / 10, unit: 'g', color: 'fat' },
    ],
  };
}

/** @param {Array<{ emotion?: string, intensity?: number|null }>} emotions */
export function visualsFromEmotions(emotions) {
  if (!Array.isArray(emotions) || !emotions.length) return [];
  const items = emotions
    .filter((e) => e.intensity != null && Number.isFinite(Number(e.intensity)))
    .map((e) => ({
      label: String(e.emotion || '').slice(0, 28),
      value: Number(e.intensity),
      max: 10,
      unit: '/10',
      color: 'emotion',
    }));
  if (!items.length) return [];
  return [{ kind: 'bars', title: 'Intensidad emocional', items }];
}

/**
 * Extrae gráficos de tablas Markdown (p. ej. balance nutricional del modelo).
 * @param {string} text
 * @returns {VisualSpec[]}
 */
export function visualsFromMarkdownTables(text) {
  if (!text || !text.includes('|')) return [];
  const lines = String(text).split('\n');
  /** @type {VisualSpec[]} */
  const out = [];
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].includes('|')) {
      i += 1;
      continue;
    }
    const block = [];
    while (i < lines.length && lines[i].includes('|')) {
      block.push(lines[i]);
      i += 1;
    }
    const spec = tableBlockToVisuals(block);
    if (spec.length) out.push(...spec);
  }
  return dedupeVisuals(out);
}

function splitRow(line) {
  return line
    .split('|')
    .map((c) => c.trim())
    .filter((c, idx, arr) => !(idx === 0 && c === '') && !(idx === arr.length - 1 && c === ''));
}

function isSeparatorRow(cells) {
  return cells.every((c) => /^:?-{2,}:?$/.test(c.replace(/\s/g, '')));
}

function colIndex(headers, patterns) {
  for (let i = 0; i < headers.length; i += 1) {
    const h = fold(headers[i]);
    if (patterns.some((p) => p.test(h))) return i;
  }
  return -1;
}

function tableBlockToVisuals(block) {
  if (block.length < 2) return [];
  const rows = block.map(splitRow).filter((r) => r.length);
  if (rows.length < 2) return [];
  let dataStart = 1;
  if (isSeparatorRow(rows[1])) dataStart = 2;
  const headers = rows[0];
  const dataRows = rows.slice(dataStart).filter((r) => !isSeparatorRow(r));
  if (!dataRows.length) return [];

  const idxName = colIndex(headers, [/alimento|producto|nombre|comida|item/]);
  const idxKcal = colIndex(headers, [/calor|kcal|energ/]);
  const idxProt = colIndex(headers, [/prote/]);
  const idxCarbs = colIndex(headers, [/carb/]);
  const idxFat = colIndex(headers, [/grasa|lipid/]);

  if (idxKcal < 0 && idxProt < 0 && idxCarbs < 0) return [];

  /** @type {VisualSpec[]} */
  const visuals = [];
  /** @type {VizItem[]} */
  const kcalBars = [];
  /** @type {VizItem[]} */
  const macroItems = [];

  for (const row of dataRows) {
    const name = idxName >= 0 ? row[idxName] : row[0];
    if (!name || /total|^—$|^-$|^–$/i.test(fold(name))) {
      const p = idxProt >= 0 ? num(row[idxProt]) : null;
      const c = idxCarbs >= 0 ? num(row[idxCarbs]) : null;
      const f = idxFat >= 0 ? num(row[idxFat]) : null;
      if (p != null) macroItems.push({ label: 'Proteína', value: p, unit: 'g', color: 'prot' });
      if (c != null) macroItems.push({ label: 'Carbohidratos', value: c, unit: 'g', color: 'carbs' });
      if (f != null) macroItems.push({ label: 'Grasas', value: f, unit: 'g', color: 'fat' });
      continue;
    }
    const k = idxKcal >= 0 ? num(row[idxKcal]) : null;
    if (k != null && k > 0) {
      kcalBars.push({
        label: String(name).replace(/\*\*/g, '').slice(0, 36),
        value: Math.round(k),
        unit: 'kcal',
        color: 'kcal',
      });
    }
  }

  if (!macroItems.length) {
    const totalRow = dataRows.find((r) => {
      const n = idxName >= 0 ? r[idxName] : r[0];
      return n && /total/i.test(fold(n));
    });
    if (totalRow) {
      const p = idxProt >= 0 ? num(totalRow[idxProt]) : null;
      const c = idxCarbs >= 0 ? num(totalRow[idxCarbs]) : null;
      const f = idxFat >= 0 ? num(totalRow[idxFat]) : null;
      if (p != null) macroItems.push({ label: 'Proteína', value: p, unit: 'g', color: 'prot' });
      if (c != null) macroItems.push({ label: 'Carbohidratos', value: c, unit: 'g', color: 'carbs' });
      if (f != null) macroItems.push({ label: 'Grasas', value: f, unit: 'g', color: 'fat' });
    }
  }

  const titleMatch = block[0]?.match(/\*\*([^*]+)\*\*/) || String(block[0] || '').match(/^([^|]+)/);
  const title = titleMatch ? String(titleMatch[1]).trim().slice(0, 48) : 'Datos';

  if (kcalBars.length >= 2) {
    visuals.push({ kind: 'bars', title, items: kcalBars });
  } else if (kcalBars.length === 1) {
    visuals.push({ kind: 'bars', title, items: kcalBars });
  }

  if (macroItems.length >= 2) {
    visuals.push({ kind: 'donut', title: macroItems.length === 3 ? 'Distribución de macros' : 'Macros', items: macroItems });
  }

  return visuals;
}

function dedupeVisuals(list) {
  const seen = new Set();
  return list.filter((v) => {
    const key = `${v.kind}:${v.title}:${v.items.map((i) => `${i.label}=${i.value}`).join('|')}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** @param {object} result */
export function visualsFromResult(result) {
  if (!result || typeof result !== 'object') return [];
  const parts = [];
  if (result.macros) parts.push(...visualsFromMacros(result.macros, 'Hoy'));
  if (result.meals?.length) parts.push(...visualsFromMeals(result.meals));
  const emotions = Array.isArray(result.emotions)
    ? result.emotions.map((e) => ({
        emotion: e.emotion || e.emocion,
        intensity: e.intensity ?? e.intensidad,
      }))
    : [];
  if (emotions.length) parts.push(...visualsFromEmotions(emotions));
  const msg = result.mensaje || result.message || '';
  if (msg) parts.push(...visualsFromMarkdownTables(msg));
  return dedupeVisuals(parts).slice(0, 4);
}

/** @param {Array<{ status?: string, result?: object }>} actions */
export function visualsFromActions(actions = []) {
  const parts = [];
  for (const a of actions) {
    if (a.status !== 'executed' && a.status !== 'needs_context') continue;
    parts.push(...visualsFromResult(a.result || {}));
  }
  return dedupeVisuals(parts).slice(0, 4);
}

/**
 * Combina datos de tools + texto del modelo.
 * @param {{ actions?: object[], reply?: string, dataBlock?: object|null }} input
 */
export function buildVisuals(input = {}) {
  const parts = [];
  parts.push(...visualsFromActions(input.actions || []));
  if (input.dataBlock) {
    if (input.dataBlock.macros) parts.push(...visualsFromMacros(input.dataBlock.macros, input.dataBlock.title || 'Datos'));
    if (input.dataBlock.meals?.length) parts.push(...visualsFromMeals(input.dataBlock.meals));
    if (input.dataBlock.mensaje) parts.push(...visualsFromMarkdownTables(input.dataBlock.mensaje));
  }
  if (input.reply) parts.push(...visualsFromMarkdownTables(input.reply));
  return dedupeVisuals(parts).slice(0, 4);
}
