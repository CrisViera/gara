import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';
import { foldText, splitNamedList } from '../intent/phrases.js';

function fileFor(userId) {
  return join(dirname(config.identityFile), 'memory', `${userId}.json`);
}

function blank() {
  return {
    usualProducts: [],
    usualExercises: [],
    lastSerie: null,
    typicalBreakfast: '',
    routineName: '',
    skipGymDays: [],
    tone: 'tu',
    notes: '',
    customs: [],
    lastThreadTopic: '',
    threadSummary: '',
    styleNotes: '',
    durableFacts: [],
    chatAgreements: [],
    pendingConflict: null,
    briefingHour: 8,
    briefingOn: true,
    notifyOn: true,
    locationOn: false,
    micOn: false,
    cameraOn: false,
    ttsOn: true,
    lastLocation: null,
    voicePrefs: {
      voiceURI: '',
      voiceName: '',
      rate: 1,
      pitch: 1,
      lang: 'es-ES',
    },
    updatedAt: Date.now(),
  };
}

function load(userId) {
  if (!userId) return blank();
  try {
    const raw = readFileSync(fileFor(userId), 'utf8');
    const parsed = JSON.parse(raw);
    return sanitizeMemory({ ...blank(), ...parsed });
  } catch (err) {
    if (err.code === 'ENOENT') return blank();
    throw err;
  }
}

function save(userId, data) {
  if (!userId) return data;
  const file = fileFor(userId);
  mkdirSync(dirname(file), { recursive: true });
  const next = sanitizeMemory({ ...data, updatedAt: Date.now() });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2));
  renameSync(tmp, file);
  return next;
}

function asList(value) {
  return Array.isArray(value) ? value : [];
}

export function sanitizeMemory(parsed = {}) {
  const days = asList(parsed.skipGymDays)
    .map((d) => String(d).toLowerCase())
    .filter((d) => ['lunes', 'martes', 'miercoles', 'miércoles', 'jueves', 'viernes', 'sabado', 'sábado', 'domingo'].includes(d))
    .slice(0, 7);
  return {
    ...blank(),
    ...parsed,
    usualProducts: asList(parsed.usualProducts).slice(0, 12),
    usualExercises: asList(parsed.usualExercises).slice(0, 8),
    lastSerie: parsed.lastSerie && typeof parsed.lastSerie === 'object' ? parsed.lastSerie : null,
    typicalBreakfast: String(parsed.typicalBreakfast || '').slice(0, 80),
    routineName: String(parsed.routineName || '').slice(0, 80),
    skipGymDays: days,
    tone: ['tu', 'usted', 'cercano', 'directo'].includes(parsed.tone) ? parsed.tone : 'tu',
    notes: String(parsed.notes || '').slice(0, 400),
    customs: asList(parsed.customs)
      .map((c) => String(c || '').replace(/\s+/g, ' ').trim())
      .filter((c) => c.length >= 6)
      .slice(0, 12),
    lastThreadTopic: String(parsed.lastThreadTopic || '').slice(0, 40),
    threadSummary: String(parsed.threadSummary || '').slice(0, 400),
    styleNotes: String(parsed.styleNotes || '').slice(0, 200),
    durableFacts: asList(parsed.durableFacts)
      .map((c) => String(c || '').replace(/\s+/g, ' ').trim())
      .filter((c) => c.length >= 6)
      .slice(0, 16),
    chatAgreements: asList(parsed.chatAgreements)
      .map((c) => String(c || '').replace(/\s+/g, ' ').trim())
      .filter((c) => c.length >= 6)
      .slice(0, 12),
    pendingConflict:
      parsed.pendingConflict && typeof parsed.pendingConflict === 'object'
        ? {
            previous: String(parsed.pendingConflict.previous || '').slice(0, 160),
            next: String(parsed.pendingConflict.next || '').slice(0, 160),
            at: Number(parsed.pendingConflict.at) || 0,
          }
        : null,
    briefingHour: Math.min(23, Math.max(0, Number(parsed.briefingHour ?? 8) || 8)),
    briefingOn: parsed.briefingOn !== false,
    notifyOn: parsed.notifyOn !== false,
    locationOn: Boolean(parsed.locationOn),
    micOn: Boolean(parsed.micOn),
    cameraOn: Boolean(parsed.cameraOn),
    ttsOn: parsed.ttsOn !== false,
    lastLocation: sanitizeLastLocation(parsed.lastLocation),
    voicePrefs: sanitizeVoicePrefs(parsed.voicePrefs),
  };
}

function sanitizeLastLocation(raw) {
  if (!raw || typeof raw !== 'object') return null
  const lat = Number(raw.lat)
  const lon = Number(raw.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  return {
    lat,
    lon,
    accuracy: Number.isFinite(Number(raw.accuracy)) ? Number(raw.accuracy) : null,
    at: Number(raw.at) || Date.now(),
  }
}

function sanitizeVoicePrefs(raw) {
  const v = raw && typeof raw === 'object' ? raw : {}
  const rate = Number(v.rate)
  const pitch = Number(v.pitch)
  return {
    voiceURI: String(v.voiceURI || '').slice(0, 200),
    voiceName: String(v.voiceName || '').slice(0, 120),
    rate: Number.isFinite(rate) ? Math.min(1.4, Math.max(0.7, rate)) : 0.95,
    pitch: Number.isFinite(pitch) ? Math.min(1.3, Math.max(0.7, pitch)) : 1,
    lang: String(v.lang || 'es-ES').slice(0, 16) || 'es-ES',
    ttsEngine: v.ttsEngine === 'browser' ? 'browser' : 'neural',
    neuralVoice: String(v.neuralVoice || 'es-ES-ElviraNeural').slice(0, 80),
  }
}

function bumpProduct(list, item) {
  const name = String(item?.producto || '').trim().toLowerCase();
  if (!name) return list;
  const qty = Number(item.cantidad) > 0 ? Number(item.cantidad) : 1;
  const rest = (list || []).filter((p) => String(p.producto || '').toLowerCase() !== name);
  return [{ producto: String(item.producto).trim(), cantidad: qty }, ...rest].slice(0, 12);
}

function bumpExercise(list, item) {
  const name = String(item?.ejercicio || '').trim();
  if (!name || name === 'ejercicio') return list;
  const rest = (list || []).filter((e) => String(e.ejercicio || '').toLowerCase() !== name.toLowerCase());
  return [
    {
      ejercicio: name,
      repeticiones: item.repeticiones ?? null,
      peso_kg: item.peso_kg ?? null,
    },
    ...rest,
  ].slice(0, 8);
}

function pushCustom(list, fact) {
  const f = String(fact || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,;:]+$/, '')
    .slice(0, 120);
  if (f.length < 8) return list;
  if (/^(hola )?soy |me llamo |mi nombre es /.test(f.toLowerCase())) return list;
  const rest = (list || []).filter((x) => String(x).toLowerCase() !== f.toLowerCase());
  return [f, ...rest].slice(0, 12);
}

function findAgreementConflict(existing = [], incoming = '') {
  const next = foldText(incoming);
  if (!next) return null;
  const neg = /no me |no (voy|entreno|recuerdes|avises)|fuera|de viaje|ocupad/.test(next);
  const pos = /si me |recuerda|avisa|entreno|voy al gym|acordamos que si/.test(next);
  for (const prev of existing) {
    const p = foldText(prev);
    if (!p) continue;
    const prevNeg = /no me |no (voy|entreno|recuerdes|avises)|fuera|de viaje|ocupad/.test(p);
    const prevPos = /si me |recuerda|avisa|entreno|voy al gym/.test(p);
    const sameTopic =
      (/(gym|gimnasio|entren)/.test(p) && /(gym|gimnasio|entren)/.test(next)) ||
      (/(viaje|fuera)/.test(p) && /(viaje|fuera)/.test(next)) ||
      (/(recuerd|avis)/.test(p) && /(recuerd|avis)/.test(next));
    if (sameTopic && ((neg && prevPos) || (pos && prevNeg))) return prev;
  }
  return null;
}

export function clearPendingConflict(userId) {
  if (!userId) return getMemory(userId);
  const mem = load(userId);
  if (!mem.pendingConflict) return mem;
  return save(userId, { ...mem, pendingConflict: null });
}

const WEEKDAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];

/** Aprende costumbres dichas en conversación. */
export function learnFromUtterance(userId, text) {
  if (!userId) return getMemory(userId);
  const raw = String(text || '').trim();
  const t = foldText(raw);
  if (t.length < 12) return getMemory(userId);
  if (/ya tienes (acceso a )?mi ubicacion/.test(t)) return getMemory(userId);

  const mem = load(userId);
  const next = { ...mem };
  let changed = false;

  const breakfast = t.match(
    /(?:siempre )?desayuno(?: siempre| habitual)?(?: es| como)? (?!hoy|ayer)(.{4,70})$/,
  );
  if (breakfast?.[1] && !/que |hoy |ayer /.test(breakfast[1])) {
    next.typicalBreakfast = breakfast[1].trim().slice(0, 80);
    changed = true;
  }

  const skipped = WEEKDAYS.filter(
    (d) =>
      new RegExp(`no (voy|entreno).{0,24}(gym|gimnasio).{0,12}${d}`).test(t) ||
      new RegExp(`${d}.{0,16}no (voy|entreno)`).test(t),
  );
  if (skipped.length) {
    next.skipGymDays = [...new Set([...(mem.skipGymDays || []), ...skipped])].slice(0, 7);
    changed = true;
  }

  const buy = t.match(/siempre compro (.+)/);
  if (buy?.[1]) {
    let products = mem.usualProducts;
    for (const name of splitNamedList(buy[1]).slice(0, 6)) {
      products = bumpProduct(products, { producto: name, cantidad: 1 });
    }
    next.usualProducts = products;
    changed = true;
  }

  const routine = t.match(/rutina(?: de gym| de gimnasio)?(?: se llama| es| se nombra)? (.+)/);
  if (routine?.[1] && routine[1].length < 60) {
    next.routineName = routine[1].trim().slice(0, 80);
    changed = true;
  }

  const pref =
    t.match(/prefiero (?:que )?(.{8,80})/) ||
    t.match(/me gusta(?:ria)? que (.{8,80})/) ||
    t.match(/acostumbro (?:a )?(.{8,80})/) ||
    t.match(/siempre (?:hago|tomo|bebo) (.{6,70})/);
  if (pref?.[1] && !/hoy |ayer |por favor/.test(pref[1])) {
    next.customs = pushCustom(mem.customs, pref[1]);
    changed = true;
  }

  const style =
    t.match(/s[eé] m[aá]s (directa|breve|cercana|formal|relajada)/) ||
    t.match(/h[aá]blame (de t[uú]|de usted|sin rodeos|claro)/) ||
    t.match(/no (me )?preguntes si seguimos/) ||
    t.match(/respuestas? (m[aá]s )?(cortas|largas|ordenadas)/);
  if (style) {
    const note = String(style[0] || '').slice(0, 120);
    next.styleNotes = note;
    next.customs = pushCustom(next.customs || mem.customs, `Estilo: ${note}`);
    changed = true;
  }

  const agreement =
    t.match(/esta semana (estoy|voy) (de viaje|fuera|ocupad[oa])/) ||
    t.match(/no me (recuerdes|avisés|avises) (el )?gym/) ||
    t.match(/acordamos que (.{8,80})/) ||
    t.match(/a partir de ahora (.{8,80})/);
  if (agreement) {
    const line = String(agreement[0] || '').slice(0, 120);
    const conflict = findAgreementConflict(mem.chatAgreements || [], line);
    next.chatAgreements = pushCustom(mem.chatAgreements, line);
    if (conflict) {
      next.pendingConflict = {
        previous: conflict,
        next: line,
        at: Date.now(),
      };
    }
    changed = true;
  }

  const fact =
    t.match(/peso (\d+(?:[.,]\d+)?)\s*kg/) ||
    t.match(/mido (\d+)\s*cm/) ||
    t.match(/soy (vegetariano|vegano|cel[ií]aco)/) ||
    t.match(/alergi[ao] (?:a |al |a la )?(.{4,40})/);
  if (fact) {
    next.durableFacts = pushCustom(mem.durableFacts, fact[0]);
    changed = true;
  }

  if (!changed) return mem;
  return save(userId, next);
}

export function getMemory(userId) {
  return load(userId);
}

export function replaceMemory(userId, patch = {}) {
  const mem = load(userId);
  if (patch.wipe === true) return save(userId, blank());
  return save(userId, { ...mem, ...patch });
}

export function rememberFromAction(userId, tool, result, args = {}) {
  if (!userId || !tool) return getMemory(userId);
  const mem = load(userId);
  const gara = result?._gara || {};

  if (tool === 'quefalta_add_to_list') {
    const items = gara.items || args.items || [];
    let products = mem.usualProducts;
    for (const item of items) products = bumpProduct(products, item);
    return save(userId, { ...mem, usualProducts: products });
  }

  if (tool === 'quefalta_register_purchase' || tool === 'quefalta_add_to_pantry') {
    const items = gara.items || args.items || [];
    let products = mem.usualProducts;
    for (const item of items) products = bumpProduct(products, item);
    return save(userId, { ...mem, usualProducts: products });
  }

  if (tool === 'igym_register_serie') {
    const serie = {
      ejercicio: gara.ejercicio || args.ejercicio,
      repeticiones: gara.repeticiones ?? args.repeticiones,
      peso_kg: gara.peso_kg ?? args.peso_kg,
    };
    return save(userId, {
      ...mem,
      lastSerie: serie,
      usualExercises: bumpExercise(mem.usualExercises, serie),
    });
  }

  if (tool === 'igym_register_consumo' && (args.tipo_comida === 'desayuno' || gara.tipo_comida === 'desayuno')) {
    const fromItems = (gara.items || args.items || [])
      .map((i) => i.query || i.alimento || i.nombre || i.producto)
      .filter(Boolean);
    const food = fromItems.join(', ') || gara.alimento || args.alimento;
    if (food) return save(userId, { ...mem, typicalBreakfast: String(food).slice(0, 80) });
  }

  return mem;
}

export function memoryPromptLines(mem) {
  if (!mem) return [];
  const lines = [];
  if (mem.tone && mem.tone !== 'tu') {
    lines.push(`Trato preferido: ${mem.tone}.`);
  }
  if (mem.typicalBreakfast) {
    lines.push(`Desayuno habitual: ${mem.typicalBreakfast}. Si dice «el desayuno de siempre», registra eso.`);
  }
  if (mem.routineName) {
    lines.push(`Rutina de gym que usa: ${mem.routineName}.`);
  }
  if (mem.skipGymDays?.length) {
    lines.push(`Suele saltarse el gym: ${mem.skipGymDays.join(', ')}. No insistas esos días.`);
  }
  if (mem.notes) {
    lines.push(`Notas suyas: ${mem.notes}`);
  }
  if (mem.customs?.length) {
    lines.push(`Costumbres que ha contado: ${mem.customs.slice(0, 8).join('; ')}.`);
  }
  if (mem.styleNotes) {
    lines.push(`Estilo de respuesta preferido: ${mem.styleNotes}.`);
  }
  if (mem.durableFacts?.length) {
    lines.push(`Hechos que ha contado de sí: ${mem.durableFacts.slice(0, 8).join('; ')}.`);
  }
  if (mem.chatAgreements?.length) {
    lines.push(`Acuerdos del chat: ${mem.chatAgreements.slice(0, 6).join('; ')}. Respétalos.`);
  }
  if (mem.pendingConflict?.previous && mem.pendingConflict?.next) {
    lines.push(
      `Conflicto de acuerdo pendiente: antes «${mem.pendingConflict.previous}», ahora «${mem.pendingConflict.next}». Pregunta cuál prevalece antes de asumir.`,
    );
  }
  if (mem.lastThreadTopic) {
    lines.push(`Tema reciente del chat: ${mem.lastThreadTopic}.`);
  }
  if (mem.threadSummary) {
    lines.push(`Resumen del hilo: ${mem.threadSummary}`);
  }
  if (mem.usualProducts?.length) {
    lines.push(
      `Compra habitual: ${mem.usualProducts
        .slice(0, 6)
        .map((p) => `${p.producto}${p.cantidad ? ` ×${p.cantidad}` : ''}`)
        .join(', ')}. Si dice «lo de siempre» / «lo de siempre a la lista», añade esos productos.`,
    );
  }
  if (mem.usualExercises?.length || mem.lastSerie) {
    const last = mem.lastSerie;
    const usual = (mem.usualExercises || [])
      .slice(0, 4)
      .map((e) => `${e.ejercicio}${e.repeticiones ? ` ${e.repeticiones} reps` : ''}${e.peso_kg != null ? ` ${e.peso_kg} kg` : ''}`)
      .join('; ');
    lines.push(
      `Entrenamiento habitual: ${usual || '—'}.${
        last?.ejercicio
          ? ` Última serie: ${last.ejercicio}${last.repeticiones ? ` ${last.repeticiones} reps` : ''}${last.peso_kg != null ? ` ${last.peso_kg} kg` : ''}.`
          : ''
      } Si dice «la de siempre» o «apunta lo de ayer», usa esa serie.`,
    );
  }
  return lines;
}

export function inferUsualIntent(text, mem) {
  const t = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!mem) return null;

  if (
    mem.usualProducts?.length &&
    /lo de siempre|lo de siempre a la (lista|compra)|anade lo (de siempre|habitual)/.test(t) &&
    /lista|compra|falta|quefalta|anad/.test(t)
  ) {
    return { tool: 'quefalta_add_to_list', args: { items: mem.usualProducts.slice(0, 8) } };
  }

  if (
    (mem.lastSerie?.ejercicio || mem.usualExercises?.[0]) &&
    /(serie|press|ejercicio|reps?).*(siempre|ayer|habitual)|apunta lo de (siempre|ayer)|la de siempre/.test(
      t,
    )
  ) {
    const s = mem.lastSerie?.ejercicio ? mem.lastSerie : mem.usualExercises[0];
    if (s?.ejercicio && s.repeticiones) {
      return {
        tool: 'igym_register_serie',
        args: {
          ejercicio: s.ejercicio,
          repeticiones: s.repeticiones,
          peso_kg: s.peso_kg,
        },
      };
    }
  }

  if (mem.typicalBreakfast && /desayuno (de siempre|habitual)|el de siempre/.test(t)) {
    return {
      tool: 'igym_register_consumo',
      args: {
        alimento: mem.typicalBreakfast,
        cantidad: 1,
        unidad: 'porcion',
        tipo_comida: 'desayuno',
      },
    };
  }
  return null;
}

/** Actualiza tema/resumen del hilo tras un turno (continuidad tipo chat). */
export function rememberThreadContext(userId, { topic = '', summary = '' } = {}) {
  if (!userId) return load(userId);
  const mem = load(userId);
  const nextTopic = String(topic || mem.lastThreadTopic || '').slice(0, 40);
  const nextSummary = String(summary || mem.threadSummary || '').slice(0, 400);
  if (nextTopic === mem.lastThreadTopic && nextSummary === mem.threadSummary) return mem;
  return save(userId, {
    ...mem,
    lastThreadTopic: nextTopic,
    threadSummary: nextSummary,
  });
}
