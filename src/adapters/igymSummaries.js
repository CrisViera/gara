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

export function summarizeNutricion(payload) {
  const d = payload?.data && !Array.isArray(payload.data) ? payload.data : payload || {};
  const c = d.consumido_hoy || d.consumido || {};
  const o = d.macros_objetivo || {};
  const agua = d.agua || {};
  const kcal = c.calorias ?? c.kcal;
  const kcalObj = o.calorias ?? o.kcal;
  const prot = c.proteinas_g ?? c.proteinas;
  const protObj = o.proteinas_g ?? o.proteinas;
  const ml = agua.ml ?? agua.consumido_ml;
  const mlObj = agua.objetivo_ml ?? agua.meta_ml;

  if (kcal == null && prot == null && ml == null) {
    return {
      ...payload,
      mensaje: 'He mirado iGym y no he podido leer el resumen de nutrición de hoy.',
    };
  }

  const bits = [];
  if (kcal != null) {
    bits.push(kcalObj != null ? `${kcal} / ${kcalObj} kcal` : `${kcal} kcal`);
  }
  if (prot != null) {
    bits.push(protObj != null ? `${prot} / ${protObj} g de proteína` : `${prot} g de proteína`);
  }
  if (ml != null) {
    bits.push(mlObj != null ? `${ml} / ${mlObj} ml de agua` : `${ml} ml de agua`);
  }
  return {
    ...payload,
    mensaje: `Hoy en iGym vas ${bits.join(', ')}.`,
    macros: {
      kcal: kcal ?? null,
      kcalObj: kcalObj ?? null,
      prot: prot ?? null,
      protObj: protObj ?? null,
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
      lines.push('sesión sin series apuntadas');
      continue;
    }
    for (const s of series) {
      const nombre = s.ejercicio?.nombre || s.nombre || 'ejercicio';
      const reps = s.repeticiones_realizadas ?? s.repeticiones ?? s.reps;
      const peso = s.peso_usado ?? s.peso_kg ?? s.peso;
      const kg = peso != null && peso !== '' ? ` × ${peso} kg` : '';
      const n = s.numero_serie ? `s${s.numero_serie} ` : '';
      lines.push(`${n}${nombre}${reps != null ? `: ${reps} reps` : ''}${kg}`);
    }
  }

  return {
    entrenamientos: list,
    mensaje:
      lines.length === 1
        ? `Hoy en iGym: ${lines[0]}.`
        : `Hoy en iGym: ${lines.slice(0, 8).join('; ')}.`,
  };
}

export { todayStamp };
