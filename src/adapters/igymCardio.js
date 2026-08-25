import { compactListMessage } from '../present/format.js';

function unwrap(payload) {
  if (payload?.data && !Array.isArray(payload.data) && payload.data.id) return payload.data;
  if (payload?.data) return payload.data;
  return payload;
}

function unwrapList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

const STYLES = ['crol', 'espalda', 'braza', 'mariposa', 'combinado', 'libre'];

export function inferSwimStyle(text) {
  const t = String(text || '').toLowerCase();
  return STYLES.find((s) => t.includes(s)) || 'crol';
}

export function parseMeters(text, fallback = 1000) {
  const raw = String(text || '');
  const km = raw.match(/(\d+(?:[.,]\d+)?)\s*km/i);
  if (km) return Math.round(Number(km[1].replace(',', '.')) * 1000);
  const m = raw.match(/(\d+)\s*m(?:etros?)?\b/i);
  if (m) return Number(m[1]);
  return fallback;
}

export async function registerSwim(args, { apiFetch, dryRun }) {
  const metros = Math.max(25, Number(args.distancia_m) || 1000);
  const estilo = STYLES.includes(args.estilo) ? args.estilo : 'crol';
  const notas = args.notas || null;
  if (dryRun) {
    return { dry_run: true, mensaje: `Registraría ${metros} m de ${estilo} en iGym.` };
  }
  const created = unwrap(
    await apiFetch('igym', '/natacion/sesiones', {
      method: 'POST',
      body: {
        nombre: args.nombre || 'Sesión de natación',
        notas,
        longitud_piscina_m: args.piscina_m === 50 ? 50 : 25,
        bloques: [
          {
            nombre: 'Serie',
            intervalos: [{ distancia_m: metros, estilo, repeticiones: 1, descanso_s: 0 }],
          },
        ],
      },
    }),
  );
  const id = created?.id;
  if (!id) {
    return { ...created, mensaje: 'He creado la sesión de natación en iGym.' };
  }
  const started = unwrap(await apiFetch('igym', `/natacion/sesiones/${id}/iniciar`, { method: 'POST' }));
  const intervalos = (started?.bloques || created?.bloques || []).flatMap((b) => b.intervalos || []);
  for (const intervalo of intervalos) {
    if (!intervalo?.id) continue;
    await apiFetch('igym', `/natacion/sesiones/${id}/intervalos/${intervalo.id}`, {
      method: 'POST',
      body: { repeticiones_completadas: Number(intervalo.repeticiones) || 1 },
    });
  }
  const done = unwrap(await apiFetch('igym', `/natacion/sesiones/${id}/finalizar`, { method: 'POST' }));
  return {
    ...done,
    mensaje: `He apuntado ${metros} m de ${estilo} en iGym (natación).`,
    _gara: { id, deporte: 'natacion', metros },
  };
}

export function summarizeSwim(payload) {
  const list = unwrapList(payload);
  if (!list.length) return { sesiones: [], mensaje: 'No hay sesiones de natación en iGym.' };
  const lines = list.map((s) => {
    const m = s.distancia_total_m || s.distancia_m || 0;
    return `${s.nombre || 'Natación'} · ${m} m · ${s.estado || ''}`.replace(/\s·\s*$/, '');
  });
  return {
    sesiones: list,
    mensaje: compactListMessage('Natación en iGym', lines, { max: 5 }),
  };
}

const DISTANCE_SPORTS = {
  running: 'running',
  correr: 'running',
  carrera: 'running',
  ciclismo: 'ciclismo',
  bici: 'ciclismo',
  bicicleta: 'ciclismo',
  caminata: 'caminata',
  caminar: 'caminata',
  remo: 'remo',
};

export function inferDistanceSport(text) {
  const t = String(text || '').toLowerCase();
  for (const [cue, id] of Object.entries(DISTANCE_SPORTS)) {
    if (t.includes(cue)) return id;
  }
  return null;
}

export async function registerDistance(args, { apiFetch, dryRun }) {
  const deporte = args.deporte || 'running';
  const metros = Math.max(100, Number(args.distancia_m) || 5000);
  if (dryRun) {
    return { dry_run: true, mensaje: `Registraría ${metros} m de ${deporte} en iGym.` };
  }
  const created = unwrap(
    await apiFetch('igym', `/distancia/${deporte}/sesiones`, {
      method: 'POST',
      body: { nombre: args.nombre || deporte, distancia_m: metros, notas: args.notas || null },
    }),
  );
  const id = created?.id;
  if (!id) return { ...created, mensaje: `He creado la sesión de ${deporte} en iGym.` };
  await apiFetch('igym', `/distancia/${deporte}/sesiones/${id}/iniciar`, { method: 'POST' });
  const done = unwrap(
    await apiFetch('igym', `/distancia/${deporte}/sesiones/${id}/finalizar`, {
      method: 'PUT',
      body: { distancia_m: metros, notas: args.notas || null },
    }),
  );
  return {
    ...done,
    mensaje: `He apuntado ${metros} m de ${deporte} en iGym.`,
    _gara: { id, deporte, metros },
  };
}

export function summarizeMetrics(payload) {
  const d = unwrap(payload) || {};
  if (!d.peso && !d.altura && !d.grasa_corporal) {
    return { ...payload, mensaje: 'No hay una métrica reciente en iGym.' };
  }
  const lines = [];
  if (d.peso != null) lines.push(`${d.peso} kg`);
  if (d.altura != null) lines.push(`${d.altura} cm`);
  if (d.grasa_corporal != null) lines.push(`${d.grasa_corporal}% grasa`);
  if (d.imc != null) lines.push(`IMC ${d.imc}`);
  return {
    ...payload,
    mensaje: lines.length === 1
      ? `Última métrica en iGym: ${lines[0]}.`
      : `Última métrica en iGym:\n${lines.join('\n')}`,
  };
}

export function summarizeChallenges(payload) {
  const list = unwrapList(payload);
  if (!list.length) return { retos: [], mensaje: 'No hay retos en iGym.' };
  const lines = list.map((r) => `${r.titulo || r.title} (${r.estado || 'pendiente'})`);
  return {
    retos: list,
    mensaje: compactListMessage('Retos en iGym', lines, { max: 5 }),
  };
}

export function summarizeWearables(payload) {
  const list = unwrapList(payload);
  if (!list.length) return { mensaje: 'No hay datos de wearables en iGym estos días.' };
  const last = list[0];
  const lines = [];
  if (last.pasos != null) lines.push(`${last.pasos} pasos`);
  if (last.distancia_km != null) lines.push(`${last.distancia_km} km`);
  if (last.minutos_sueno != null) lines.push(`${last.minutos_sueno} min de sueño`);
  return {
    datos: list,
    mensaje: lines.length
      ? `Wearables en iGym (${last.fecha || 'último día'}):\n${lines.join('\n')}`
      : 'He mirado los wearables en iGym.',
  };
}
