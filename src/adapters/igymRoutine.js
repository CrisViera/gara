import { findActiveEntrenamiento } from './igymSerie.js';
import { todayStamp } from './igymSummaries.js';
import { foldText } from '../intent/phrases.js';

function isQuestion(t) {
  return (
    /^(dime|muestrame|ensename|consulta|resumen)\b/.test(t) ||
    /\b(que|como|cuant[oa]s?|cual(es)?|cuanta)\b/.test(t)
  );
}

function isOpenCue(t) {
  return (
    /\b(abre|abrir|abreme|ll[eé]vame|llevame|ensename|muestrame)\b/.test(t) ||
    /\bquiero ver\b/.test(t)
  );
}

export function weekdayIGym(date = new Date()) {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

export function unwrapProposal(payload) {
  const raw = payload?.data?.data && !Array.isArray(payload.data.data) ? payload.data.data : payload?.data || payload;
  const ejercicios = Array.isArray(raw?.ejercicios) ? raw.ejercicios : [];
  const objetivo = raw?.objetivo && typeof raw.objetivo === 'object' ? raw.objetivo : {};
  return {
    nombre: String(raw?.nombre_tabla || raw?.nombre || '').trim(),
    objetivoId: Number(objetivo.id || raw?.objetivo_id || 0) || null,
    ejercicios,
    razonamiento: String(raw?.metadata?.razonamiento_corto || raw?.razonamiento_corto || '').trim(),
  };
}

export function toRutinaPayload(proposal, nombre) {
  const ejercicios = (proposal.ejercicios || []).map((item, index) => {
    const series = Math.min(6, Math.max(2, Number(item.series) || 3));
    const reps = Math.min(20, Math.max(4, Number(item.repeticiones) || 10));
    return {
      ejercicio_id: Number(item.id || item.ejercicio_id),
      orden: index + 1,
      series_hipertrofia: series,
      repeticiones_hipertrofia: reps,
      series_fuerza: series,
      repeticiones_fuerza: Math.max(4, reps - 2),
      series_definicion: series,
      repeticiones_definicion: Math.min(20, reps + 2),
      descanso_segundos: Math.min(180, Math.max(30, Number(item.descanso_segundos) || 75)),
    };
  });
  return {
    nombre: String(nombre || proposal.nombre || 'Tabla de hoy').slice(0, 255),
    objetivo_id: proposal.objetivoId,
    tipo: 'personalizada',
    dia_semana: weekdayIGym(),
    ejercicios,
  };
}

export function inferCreateWorkoutPlan(text) {
  const t = foldText(text);
  if (!t) return null;
  if (isOpenCue(t)) return null;
  if (isQuestion(t) && !/\b(hazme|armame|genera|crea|montame|ponme)\b/.test(t)) return null;
  if (/\b(serie|reps?|repeticiones|kilos?|\bkg\b)\b/.test(t) && !/\b(tabla|rutina)\b/.test(t)) return null;

  const createVerb =
    /\b(hazme|armame|preparame|genera(me)?|crea(me)?|inventa(me)?|montame|disena(me)?|ponme)\b/.test(t);
  const wantsPlan = /\b(tabla|rutina)\b/.test(t) || (createVerb && /\b(entreno|entrenamiento)\b/.test(t));
  const todayOrGroup =
    /\b(hoy|espalda|pecho|pierna|triceps|biceps|hombro|hombros|push|pull|full ?body|gluteos|core|brazos)\b/.test(
      t,
    );
  if (!wantsPlan) return null;
  if (!createVerb && !todayOrGroup) return null;
  if (!createVerb && !/\b(para hoy|de hoy|hoy)\b/.test(t) && !todayOrGroup) return null;

  return {
    tool: 'igym_create_workout_plan',
    args: { descripcion: String(text).trim() },
  };
}

function ensureDescripcion(raw) {
  const text = String(raw || '').trim();
  if (text.length >= 8) return text;
  if (!text) return '';
  return `Tabla de entrenamiento para hoy: ${text}`;
}

function summarizeEjercicios(ejercicios) {
  return ejercicios
    .map((item) => {
      const series = item.series || item.series_hipertrofia;
      const reps = item.repeticiones || item.repeticiones_hipertrofia;
      const name = item.nombre || item.name;
      if (!name) return null;
      return series && reps ? `${name} · ${series}×${reps}` : name;
    })
    .filter(Boolean);
}

export async function createWorkoutPlan(args, { apiFetch, dryRun }) {
  const descripcion = ensureDescripcion(args?.descripcion || args?.foco);
  if (descripcion.length < 8) {
    return {
      needs_context: true,
      reason: 'missing_focus',
      question: '¿De qué grupos quieres la tabla de hoy?',
      options: ['Espalda y tríceps', 'Pecho y bíceps', 'Pierna', 'Full body'],
    };
  }

  if (dryRun) {
    return {
      dry_run: true,
      mensaje: `Generaría una tabla en iGym a partir de «${descripcion}».`,
      _gara: { ejercicios: [] },
    };
  }

  const generated = await apiFetch('igym', '/rutinas/generar-desde-texto', {
    method: 'POST',
    body: { descripcion },
  });
  const proposal = unwrapProposal(generated);
  if (!proposal.ejercicios.length || !proposal.objetivoId) {
    return {
      mensaje: 'iGym no pudo armar esa tabla. Prueba a decir los grupos, por ejemplo espalda y tríceps.',
    };
  }

  const nombre = String(args?.nombre || proposal.nombre || 'Tabla de hoy').slice(0, 255);
  const payload = toRutinaPayload(proposal, nombre);
  if (!payload.ejercicios.length || payload.ejercicios.some((row) => !row.ejercicio_id)) {
    return { mensaje: 'iGym devolvió ejercicios que no pude guardar. Prueba otra vez con los grupos.' };
  }

  const saved = await apiFetch('igym', '/rutinas', { method: 'POST', body: payload });
  const rutina = saved?.data || saved;
  const rutinaId = rutina?.id ?? null;

  let entrenamientoId = null;
  let started = false;
  const list = await apiFetch('igym', `/entrenamientos?fecha=${todayStamp()}`);
  const activo = findActiveEntrenamiento(list);
  if (!activo && rutinaId) {
    const session = await apiFetch('igym', '/entrenamientos', {
      method: 'POST',
      body: {
        objetivo_id: proposal.objetivoId,
        tipo: 'tabla',
        rutina_id: rutinaId,
      },
    });
    entrenamientoId = session?.data?.id || session?.id || null;
    started = Boolean(entrenamientoId);
  }

  const ejercicios = proposal.ejercicios.map((item) => ({
    nombre: item.nombre,
    series: item.series,
    repeticiones: item.repeticiones,
    descanso_segundos: item.descanso_segundos,
    grupo: item.grupo_muscular,
  }));
  const listado = summarizeEjercicios(ejercicios);
  const extra = started
    ? 'Te la he dejado como entrenamiento de hoy en iGym.'
    : activo
      ? 'Está guardada en iGym; no he abierto otra sesión porque ya tenías un entrenamiento en curso.'
      : 'La rutina está en iGym.';

  return {
    ...saved,
    mensaje: listado.length
      ? `He armado «${nombre}» en iGym:\n${listado.join('\n')}\n\n${extra}`
      : `He armado «${nombre}» en iGym. ${extra}`,
    _gara: {
      rutina_id: rutinaId,
      entrenamiento_id: entrenamientoId,
      ejercicios,
      nombre,
    },
  };
}
