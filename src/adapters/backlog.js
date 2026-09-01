import { getIdentity } from '../identity/context.js';
import { replaceMemory, getMemory } from '../memory/store.js';
import { generateCreativeText } from '../orchestrator/llm.js';
import { addReminder } from '../reminders/store.js';
import { pickBestEjercicio, findActiveEntrenamiento, unwrapList } from './igymSerie.js';
import { createWorkoutPlan } from './igymRoutine.js';
import { inferDistanceSport, parseMeters, inferSwimStyle } from './igymCardio.js';
import { summarizeNutricion, summarizeWorkouts, todayStamp } from './igymSummaries.js';
import { foldText, splitNamedList } from '../intent/phrases.js';
import { createParentTask, listQuestlyPending, listQuestlyReviews, resolveQuestlyReview, detectQuestlyRole } from './questlyParent.js';
import { loadPoems, pickBestPoem, createAndFillPoem } from './musametricaPoems.js';
import { compactListMessage, joinSections, orderedConfirm } from '../present/format.js';
import {
  parseMindraScales,
  resolveCouplePlan,
  resolveIntimacyEntry,
} from './mindraRelationship.js';
import {
  checkThoughtDraft,
  checkCoupleTaskDraft,
  checkCouplePlanDraft,
  checkIntimacyDraft,
  withOptionalInvite,
} from './mindraForms.js';

function identityUserId() {
  return getIdentity()?.user?.id || null;
}

function unwrap(payload) {
  if (payload?.data && !Array.isArray(payload.data)) return payload.data;
  return payload;
}

function dry(mensaje) {
  return { dry_run: true, mensaje };
}

async function firstObjetivoId(apiFetch) {
  const list = unwrapList(await apiFetch('igym', '/objetivos'));
  const hiper = list.find((o) => /hipertrofia|slug/i.test(String(o.slug || o.nombre || '')));
  return Number((hiper || list[0])?.id) || null;
}

async function latestRutina(apiFetch) {
  const list = unwrapList(await apiFetch('igym', '/rutinas'));
  return list[0] || null;
}

async function resolveEjercicio(apiFetch, name) {
  const catalog = unwrapList(await apiFetch('igym', '/ejercicios'));
  return pickBestEjercicio({ data: catalog }, name);
}

export async function igymAdjustWorkout(args, { apiFetch, dryRun }) {
  const action = String(args.action || '').trim();
  const descripcion = String(args.descripcion || args.ejercicio || '').trim();
  if (dryRun) return dry(`Ajustaría la tabla de iGym (${action || descripcion}).`);

  if (action === 'repeat_yesterday') {
    const list = unwrapList(await apiFetch('igym', '/entrenamientos'));
    const last = list.find((e) => e?.fin) || list[0];
    if (!last?.id) return { mensaje: 'No veo un entrenamiento anterior en iGym para repetir.' };
    const copied = await apiFetch('igym', `/entrenamientos/${last.id}/copiar-amigo`, { method: 'POST' }).catch(
      async () => {
        const objetivoId = last.objetivo_id || (await firstObjetivoId(apiFetch));
        return apiFetch('igym', '/entrenamientos', {
          method: 'POST',
          body: { objetivo_id: objetivoId, tipo: last.tipo || 'tabla', rutina_id: last.rutina_id || null },
        });
      },
    );
    return { ...copied, mensaje: 'He dejado en iGym una sesión basada en la anterior.' };
  }

  if (action === 'from_plan') {
    const planes = unwrapList(await apiFetch('igym', '/planes'));
    const activo = planes.find((p) => p.activo) || planes[0];
    if (!activo?.id) return { mensaje: 'No hay un plan activo en iGym.' };
    const dias = unwrapList(await apiFetch('igym', `/planes/${activo.id}/dias-resumen`));
    const hoy = dias[0] || dias.find((d) => d.es_hoy);
    if (!hoy?.id) return { mensaje: `El plan «${activo.nombre}» está en iGym, pero no veo el día de hoy.` };
    const objetivoId = activo.objetivo_id || (await firstObjetivoId(apiFetch));
    const started = await apiFetch('igym', '/entrenamientos', {
      method: 'POST',
      body: { objetivo_id: objetivoId, tipo: 'plan', plan_dia_id: hoy.id },
    });
    return { ...started, mensaje: `He abierto el día del plan «${activo.nombre}» en iGym.` };
  }

  if (action === 'favorite' && args.ejercicio) {
    const pick = await resolveEjercicio(apiFetch, args.ejercicio);
    if (pick.ambiguous && pick.close?.length >= 2) {
      return {
        needs_context: true,
        reason: 'ambiguous_exercise',
        question: `¿Cuál de estos ejercicios de iGym es «${args.ejercicio}»?`,
        options: pick.close.map((e) => e.nombre).filter(Boolean).slice(0, 5),
        draft: { ...args, ejercicio: args.ejercicio },
      };
    }
    if (!pick.best?.id) return { mensaje: `No encuentro «${args.ejercicio}» en el catálogo de iGym.` };
    await apiFetch('igym', `/ejercicios/${pick.best.id}/toggle-favorite`, { method: 'POST' });
    return { mensaje: `He marcado ${pick.best.nombre} como favorito en iGym.` };
  }

  if (action === 'explain' && args.ejercicio) {
    const pick = await resolveEjercicio(apiFetch, args.ejercicio);
    if (pick.ambiguous && pick.close?.length >= 2) {
      return {
        needs_context: true,
        reason: 'ambiguous_exercise',
        question: `¿Cuál de estos ejercicios de iGym es «${args.ejercicio}»?`,
        options: pick.close.map((e) => e.nombre).filter(Boolean).slice(0, 5),
        draft: { ...args, ejercicio: args.ejercicio },
      };
    }
    const explained = await apiFetch('igym', '/ejercicios/explicar-recomendacion', {
      method: 'POST',
      body: { ejercicio_id: pick.best?.id, descripcion: args.ejercicio },
    }).catch(() => null);
    return {
      mensaje:
        explained?.data?.explicacion ||
        explained?.mensaje ||
        `Lo he pedido porque encaja con ${args.ejercicio}. Ábrelo en iGym si quieres el detalle.`,
    };
  }

  const rutina = await latestRutina(apiFetch);
  if (!rutina?.id) {
    return createWorkoutPlan(
      { descripcion: descripcion || 'tabla de hoy más suave' },
      { apiFetch, dryRun },
    );
  }

  if (action === 'remove' && args.ejercicio) {
    const row = (rutina.ejerciciosRutina || rutina.ejercicios || []).find((item) =>
      foldText(item.ejercicio?.nombre || item.nombre || '').includes(foldText(args.ejercicio)),
    );
    if (!row?.id && !row?.pivot?.id) {
      return { mensaje: `No veo «${args.ejercicio}» en la tabla de iGym.` };
    }
    const rowId = row.id || row.pivot?.id;
    await apiFetch('igym', `/rutinas/${rutina.id}/ejercicios/${rowId}`, { method: 'DELETE' });
    return { mensaje: `He quitado ${args.ejercicio} de la tabla en iGym.` };
  }

  if ((action === 'replace' || action === 'add') && (args.reemplazo || args.ejercicio)) {
    const name = args.reemplazo || args.ejercicio;
    const pick = await resolveEjercicio(apiFetch, name);
    if (pick.ambiguous && pick.close?.length >= 2) {
      return {
        needs_context: true,
        reason: 'ambiguous_exercise',
        question: `¿Cuál de estos ejercicios de iGym es «${name}»?`,
        options: pick.close.map((e) => e.nombre).filter(Boolean).slice(0, 5),
        draft: { ...args, ejercicio: name, reemplazo: name },
      };
    }
    if (!pick.best?.id) return { mensaje: `No encuentro «${name}» en iGym.` };
    await apiFetch('igym', `/rutinas/${rutina.id}/ejercicios`, {
      method: 'POST',
      body: {
        ejercicio_id: pick.best.id,
        series_hipertrofia: Number(args.series) || 3,
        repeticiones_hipertrofia: Number(args.repeticiones) || 10,
        series_fuerza: Number(args.series) || 3,
        repeticiones_fuerza: Number(args.repeticiones) || 8,
        series_definicion: Number(args.series) || 3,
        repeticiones_definicion: Number(args.repeticiones) || 12,
        descanso_segundos: 75,
      },
    });
    return { mensaje: `He añadido ${pick.best.nombre} a la tabla de iGym.` };
  }

  const extra = [args.minutos && `${args.minutos} minutos`, args.material, action === 'deload' && 'más suave']
    .filter(Boolean)
    .join(', ');
  return createWorkoutPlan(
    { descripcion: `${descripcion || rutina.nombre || 'tabla de hoy'} ${extra}`.trim() },
    { apiFetch, dryRun },
  );
}

export async function igymManagePlan(args, { apiFetch, dryRun }) {
  const action = String(args.action || 'week_split');
  if (dryRun) return dry(`Gestionaría el plan de iGym (${action}).`);
  const objetivoId = (await firstObjetivoId(apiFetch)) || 1;
  if (action === 'week_split' || action === 'generate_meals') {
    const nombre = args.nombre || (action === 'generate_meals' ? 'Plan de comidas' : 'Semana PPL');
    const created = await apiFetch('igym', '/planes/generar-ia', {
      method: 'POST',
      body: {
        nombre,
        descripcion: args.descripcion || nombre,
        objetivo_id: objetivoId,
        duracion_dias: Number(args.dias) || 7,
      },
    });
    const plan = unwrap(created);
    if (plan?.id) {
      await apiFetch('igym', `/planes/${plan.id}/activar`, { method: 'POST', body: { modo: 'ahora' } }).catch(
        () => null,
      );
    }
    return {
      ...created,
      mensaje: `He generado «${plan?.nombre || nombre}» en iGym y he intentado activarlo.`,
      _gara: { plan_id: plan?.id },
    };
  }
  const planes = unwrapList(await apiFetch('igym', '/planes'));
  const plan = planes.find((p) => p.activo) || planes[0];
  if (!plan?.id) return { mensaje: 'No hay planes en iGym. Dime «hazme un plan de la semana» para crear uno.' };
  if (action === 'activate') {
    const data = await apiFetch('igym', `/planes/${plan.id}/activar`, { method: 'POST', body: { modo: 'ahora' } });
    return { ...data, mensaje: `He activado «${plan.nombre}» en iGym.` };
  }
  if (action === 'duplicate') {
    const data = await apiFetch('igym', `/planes/${plan.id}/duplicar`, { method: 'POST' });
    return { ...data, mensaje: `He duplicado «${plan.nombre}» en iGym.` };
  }
  if (action === 'rest_day') {
    const dias = unwrapList(await apiFetch('igym', `/planes/${plan.id}/dias-resumen`));
    const dia = dias[0];
    if (!dia?.id) return { mensaje: 'No veo el día de hoy en el plan.' };
    await apiFetch('igym', `/planes/${plan.id}/dias/${dia.id}`, {
      method: 'PUT',
      body: { es_descanso: true, titulo: 'Descanso' },
    });
    return { mensaje: 'He marcado hoy como descanso en el plan de iGym.' };
  }
  if (action === 'shopping_from_plan') {
    const lista = unwrap(await apiFetch('igym', `/planes/${plan.id}/lista-compra`));
    const items = (lista?.items || lista?.productos || [])
      .map((row) => ({ producto: row.nombre || row.producto || row, cantidad: row.cantidad || 1 }))
      .filter((row) => row.producto);
    if (!items.length) return { mensaje: 'El plan no trajo lista de la compra.' };
    const added = await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: { intencion: 'DESEO_COMPRA', items },
    });
    return {
      ...added,
      mensaje: `He pasado la lista del plan «${plan.nombre}» a QueFalta (${items.length} productos).`,
      items,
    };
  }
  return { mensaje: `Plan «${plan.nombre}» en iGym.` };
}

export async function igymCreateCardioSession(args, { apiFetch, dryRun }) {
  const deporte = String(args.deporte || inferDistanceSport(args.descripcion || '') || 'natacion');
  if (dryRun) return dry(`Dejaría una sesión de ${deporte} en iGym.`);
  const minutos = Number(args.minutos) || 30;
  const metros = Number(args.distancia_m) || parseMeters(args.descripcion || '', 1000);
  const estilo = args.estilo || inferSwimStyle(args.descripcion || '');

  if (deporte === 'natacion' || deporte === 'swim') {
    const reps = Number(args.repeticiones) || 1;
    const dist = Number(args.intervalo_m) || (reps > 1 ? 50 : metros);
    const created = unwrap(
      await apiFetch('igym', '/natacion/sesiones', {
        method: 'POST',
        body: {
          nombre: args.nombre || `Natación ${estilo}`,
          longitud_piscina_m: 25,
          bloques: [
            {
              nombre: 'Serie',
              intervalos: [
                { distancia_m: dist, estilo, repeticiones: Math.max(1, reps), descanso_s: 20 },
              ],
            },
          ],
        },
      }),
    );
    if (created?.id) {
      await apiFetch('igym', `/natacion/sesiones/${created.id}/iniciar`, { method: 'POST' }).catch(() => null);
    }
    return {
      mensaje: `He dejado la sesión de pileta en iGym: ${reps > 1 ? `${reps}x${dist} m` : `${metros} m`} de ${estilo}.`,
      _gara: { id: created?.id, deporte: 'natacion' },
    };
  }

  if (deporte === 'yoga' || deporte === 'padel' || deporte === 'pilates' || deporte === 'boxeo') {
    const data = await apiFetch('igym', `/deportes/${deporte}/sesion-rapida`, {
      method: 'POST',
      body: { duracion_minutos: minutos, notas: args.descripcion || null },
    });
    return { ...data, mensaje: `He apuntado ${minutos} min de ${deporte} en iGym.` };
  }

  const sport = deporte === 'bici' || deporte === 'ciclismo' ? 'ciclismo' : 'running';
  const created = unwrap(
    await apiFetch('igym', `/distancia/${sport}/sesiones`, {
      method: 'POST',
      body: {
        nombre: args.nombre || `${sport} ${metros} m`,
        notas: args.descripcion || null,
      },
    }),
  );
  if (created?.id) {
    await apiFetch('igym', `/distancia/${sport}/sesiones/${created.id}/iniciar`, { method: 'POST' }).catch(
      () => null,
    );
  }
  return {
    mensaje: `He dejado la sesión de ${sport} en iGym (${Math.round(metros / 100) / 10} km).`,
    _gara: { id: created?.id, deporte: sport },
  };
}

export async function igymNutritionAction(args, { apiFetch, dryRun }) {
  const action = String(args.action || 'snack_gap');
  if (dryRun) return dry(`Ajustaría la nutrición en iGym (${action}).`);
  const resumen = await apiFetch('igym', '/nutricion/resumen-hoy');
  const d = unwrap(resumen) || {};
  const c = d.consumido_hoy || d.consumido || {};
  const o = d.macros_objetivo || {};
  const protGap = Math.max(0, (o.proteinas_g ?? o.proteinas ?? 0) - (c.proteinas_g ?? c.proteinas ?? 0));
  const kcalGap = Math.max(0, (o.calorias ?? o.kcal ?? 0) - (c.calorias ?? c.kcal ?? 0));

  if (action === 'snack_gap' || action === 'dinner_budget') {
    const q = action === 'snack_gap' ? `snack ${Math.round(protGap) || 25} g proteina` : `cena ${Math.round(kcalGap) || 500} kcal`;
    const estim = unwrap(await apiFetch('igym', '/nutricion/estimar', { method: 'POST', body: { q } }).catch(() => null));
    const nombre = estim?.nombre || estim?.alimento || (action === 'snack_gap' ? 'yogur natural' : 'pollo a la plancha');
    await apiFetch('igym', '/alimentos/consumos', {
      method: 'POST',
      body: {
        nombre,
        tipo_comida: action === 'snack_gap' ? 'snack' : 'cena',
        cantidad: 1,
      },
    }).catch(async () =>
      apiFetch('igym', '/alimentos/consumos', {
        method: 'POST',
        body: { q: nombre, tipo_comida: action === 'snack_gap' ? 'snack' : 'cena' },
      }),
    );
    return {
      mensaje: `En iGym he apuntado ${nombre} para cubrir ${action === 'snack_gap' ? `${Math.round(protGap)} g de proteína` : `${Math.round(kcalGap)} kcal`}.`,
    };
  }

  if (action === 'generate_recipe') {
    const data = await apiFetch('igym', '/comidas/generar-ia', {
      method: 'POST',
      body: { descripcion: args.descripcion || 'plato alto en proteína' },
    });
    const comida = unwrap(data);
    return { ...data, mensaje: `He guardado la receta «${comida?.nombre || 'plato'}» en iGym.` };
  }

  if (action === 'affinity') {
    const food = String(args.alimento || args.descripcion || args.nombre || args.q || '').trim();
    if (!food) {
      return {
        needs_context: true,
        question: '¿Qué alimento marco como favorito?',
        await: 'alimento',
        options: [],
      };
    }
    await apiFetch('igym', '/alimentos/afinidad', {
      method: 'POST',
      body: { nombre: food, favorito: true },
    }).catch(() =>
      apiFetch('igym', '/nutricion/afinidad', { method: 'POST', body: { q: food, favorito: true } }),
    );
    const userId = identityUserId();
    const mem = getMemory(userId);
    const products = [...new Set([...(mem.usualProducts || []), food])].slice(0, 24);
    replaceMemory(userId, { usualProducts: products });
    return { mensaje: `He marcado «${food}» como favorito en iGym.` };
  }

  if (action === 'eating_out') {
    const q = args.descripcion || 'comida fuera';
    const estim = unwrap(await apiFetch('igym', '/nutricion/estimar', { method: 'POST', body: { q } }));
    await apiFetch('igym', '/alimentos/consumos', {
      method: 'POST',
      body: { nombre: estim?.nombre || q, tipo_comida: args.tipo_comida || 'almuerzo', cantidad: 1 },
    }).catch(() => null);
    return { mensaje: `He estimado y apuntado «${q}» en iGym.` };
  }

  if (action === 'usual_breakfast') {
    const mem = getMemory(identityUserId());
    const desayuno = args.descripcion || mem.typicalBreakfast || 'avena';
    return igymNutritionAction(
      { action: 'eating_out', descripcion: desayuno, tipo_comida: 'desayuno' },
      { apiFetch, dryRun },
    );
  }

  if (action === 'delete_last') {
    const list = unwrapList(await apiFetch('igym', '/alimentos/consumos'));
    const last = list[0];
    if (!last?.id) return { mensaje: 'No veo un consumo reciente para quitar.' };
    await apiFetch('igym', `/alimentos/consumos/${last.id}`, { method: 'DELETE' });
    return { mensaje: 'He quitado el último consumo en iGym.' };
  }

  return summarizeNutricion(resumen);
}

export async function igymProgressAction(args, { apiFetch, dryRun }) {
  const action = String(args.action || 'weekly_report');
  if (dryRun) return dry(`Consultaría el progreso de iGym (${action}).`);
  if (action === 'weekly_report') {
    const data = await apiFetch('igym', '/informe-semanal');
    const d = unwrap(data);
    return { ...data, mensaje: d?.resumen || d?.mensaje || 'He leído tu informe semanal en iGym.' };
  }
  if (action === 'ranks') {
    const data = await apiFetch('igym', '/ranks');
    return { ...data, mensaje: 'He mirado tus ranks en iGym.' };
  }
  if (action === 'wearables_sync') {
    await apiFetch('igym', '/wearables/sincronizar', { method: 'POST' }).catch(() => null);
    const data = await apiFetch('igym', '/wearables/resumen');
    const d = unwrap(data);
    return { ...data, mensaje: `Pasos en iGym: ${d?.pasos ?? d?.steps ?? 'sin dato'}.` };
  }
  if (action === 'challenge') {
    const sug = unwrapList(await apiFetch('igym', '/retos-automaticos/sugeridos'));
    const first = sug[0];
    if (!first) return { mensaje: 'iGym no me sugiere un reto ahora.' };
    await apiFetch('igym', '/retos-automaticos/aceptar', {
      method: 'POST',
      body: { reto_id: first.id, tipo: first.tipo },
    }).catch(() =>
      apiFetch('igym', '/retos-automaticos/aceptar', { method: 'POST', body: first }),
    );
    return { mensaje: `He aceptado el reto «${first.nombre || first.titulo || 'de la semana'}» en iGym.` };
  }
  if (action === 'finish_summary') {
    const list = await apiFetch('igym', `/entrenamientos?fecha=${todayStamp()}`);
    const activo = findActiveEntrenamiento(list);
    if (!activo?.id) return summarizeWorkouts(list);
    await apiFetch('igym', `/entrenamientos/${activo.id}/finalizar`, { method: 'PUT' });
    const resumen = await apiFetch('igym', `/entrenamientos/${activo.id}/resumen-ia`).catch(() => null);
    const texto = unwrap(resumen)?.resumen || unwrap(resumen)?.texto || 'Sesión cerrada.';
    return { mensaje: `He cerrado el entreno en iGym. ${texto}` };
  }
  if (action === 'cheer') {
    const list = await apiFetch('igym', `/entrenamientos?fecha=${todayStamp()}`);
    const activo = findActiveEntrenamiento(list);
    if (!activo?.id) return { mensaje: 'No hay un entreno en curso para el ánimo.' };
    const data = await apiFetch('igym', `/entrenamientos/${activo.id}/mensajes-animo`);
    const msg = unwrap(data)?.mensaje || unwrapList(data)[0] || 'Vamos, que esto sale.';
    return { mensaje: String(msg.texto || msg) };
  }
  if (action === 'clean_empty') {
    await apiFetch('igym', '/entrenamientos/limpiar-sin-pesos', { method: 'DELETE' });
    return { mensaje: 'He limpiado los entrenos vacíos en iGym.' };
  }
  if (action === 'copy_friend') {
    const friend = String(args.friend || args.amigo || args.friend_name || args.descripcion || '').trim();
    if (!friend) {
      return {
        needs_context: true,
        question: '¿De qué amigo copio el entreno?',
        await: 'friend_name',
        options: [],
      };
    }
    const copied = await apiFetch('igym', '/entrenamientos/copiar-amigo', {
      method: 'POST',
      body: { amigo: friend, nombre: friend },
    }).catch(async () => {
      const list = unwrapList(await apiFetch('igym', '/entrenamientos'));
      const needle = foldText(friend);
      const hit = list.find((e) =>
        foldText(String(e.usuario_nombre || e.user_name || e.amigo || e.nombre_usuario || '')).includes(needle),
      );
      if (!hit?.id) throw new Error(`No encuentro entreno de «${friend}» en iGym.`);
      return apiFetch('igym', `/entrenamientos/${hit.id}/copiar-amigo`, { method: 'POST' });
    });
    return { ...copied, mensaje: copied?.mensaje || `He copiado el entreno de ${friend} en iGym.` };
  }
  return { mensaje: 'He mirado el progreso en iGym.' };
}

export async function quefaltaKitchenAction(args, { apiFetch, dryRun }) {
  const action = String(args.action || 'cook_and_list');
  if (dryRun) return dry(`Haría ${action} en QueFalta.`);

  if (action === 'cook_and_list') {
    const menu = await apiFetch('quefalta', '/gara/proxy', { method: 'POST', body: { intencion: 'CONSULTA_MENU' } });
    const bajo = await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: { intencion: 'CONSULTA_STOCK_BAJO' },
    }).catch(() => null);
    return {
      ...menu,
      mensaje: `${menu?.mensaje || 'Ideas de menú en QueFalta.'} Si falta algo habitual, está en el stock bajo.`,
      _gara: { stock_bajo: bajo?.mensaje },
    };
  }

  if (action === 'recipe_gaps') {
    const receta = String(args.descripcion || args.receta || '').trim();
    const items = splitNamedList(receta.replace(/^voy a hacer |^para /i, '')).map((producto) => ({
      producto,
      cantidad: 1,
    }));
    if (!items.length) return { mensaje: 'Dime la receta o los ingredientes.' };
    const added = await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: { intencion: 'DESEO_COMPRA', items },
    });
    return { ...added, items, mensaje: added?.mensaje || `He pasado a la lista lo de ${receta}.` };
  }

  if (action === 'ticket') {
    const data = await apiFetch('quefalta', '/ia/procesar-ticket', {
      method: 'POST',
      body: { texto_crudo: args.descripcion || args.texto, supermercado: args.supermercado || null },
    });
    return { ...data, mensaje: `He metido el ticket en la despensa de QueFalta (${data?.total_productos ?? ''} productos).` };
  }

  if (action === 'expiry') {
    const data = await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: {
        intencion: 'CONFIGURAR_CADUCIDAD',
        producto: args.producto,
        fecha: args.fecha,
      },
    });
    return { ...data, mensaje: data?.mensaje || `Caducidad de ${args.producto} apuntada en QueFalta.` };
  }

  if (action === 'threshold') {
    const data = await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: { intencion: 'CONFIGURAR_UMBRAL', producto: args.producto, cantidad: args.cantidad || 2 },
    });
    return { ...data, mensaje: data?.mensaje || `Umbral de ${args.producto} actualizado.` };
  }

  if (action === 'usual_list') {
    const mem = getMemory(identityUserId());
    const items = (mem.usualProducts || []).slice(0, 12);
    if (!items.length) return { mensaje: 'Aún no tengo una lista de siempre. Dime qué sueles comprar.' };
    const data = await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: { intencion: 'DESEO_COMPRA', items },
    });
    return { ...data, items, mensaje: 'He puesto en QueFalta lo de siempre.' };
  }

  if (action === 'read_list') {
    const data = await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: { intencion: 'CONSULTA_LISTA_COMPRA' },
    });
    return { ...data, mensaje: data?.mensaje || 'Lista de QueFalta.' };
  }

  if (action === 'check_off') {
    const items = (args.items || splitNamedList(args.descripcion).map((producto) => ({ producto }))).filter(
      (i) => i.producto,
    );
    const data = await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: { intencion: 'GASTO_DIRECTO', items, motivo: 'comprado' },
    });
    await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: { intencion: 'QUITAR_DE_LISTA', items },
    }).catch(() => null);
    return { ...data, items, mensaje: data?.mensaje || 'Tachado en QueFalta.' };
  }

  if (action === 'thrown') {
    const items = splitNamedList(args.descripcion || args.producto).map((producto) => ({ producto, cantidad: 1 }));
    const data = await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: { intencion: 'GASTO_DIRECTO', items, motivo: 'tirado' },
    });
    return { ...data, mensaje: data?.mensaje || 'Lo he dado de baja en la despensa.' };
  }

  if (action === 'bbq' || action === 'set_qty') {
    const items = splitNamedList(args.descripcion || 'carbón, chorizo, pan, lechuga').map((producto) => ({
      producto,
      cantidad: Number(args.cantidad) || 1,
    }));
    const data = await apiFetch('quefalta', '/gara/proxy', {
      method: 'POST',
      body: { intencion: action === 'set_qty' ? 'ENTRADA_DESPENSA' : 'DESEO_COMPRA', items },
    });
    return { ...data, items, mensaje: data?.mensaje || 'Listo en QueFalta.' };
  }

  return { mensaje: 'He tocado QueFalta.' };
}

export async function mindraThoughtRecord(args, { apiFetch, dryRun }) {
  if (dryRun) return dry('Guardaría un registro de pensamiento en Mindra.');
  const check = checkThoughtDraft(args);
  if (!check.ok) {
    return {
      needs_context: true,
      reason: check.reason,
      question: check.question,
      options: check.options,
      draft: check.draft,
      await: check.await,
    };
  }
  const draft = check.draft;
  let alt = draft.alternative_thought;
  if (!alt) {
    alt =
      (await generateCreativeText({
        system: 'Reformula en una frase más equilibrada, en español, sin moraleja. Solo la frase.',
        user: draft.automatic_thought,
        maxTokens: 80,
      })) || null;
  }
  const data = await apiFetch('mindra', '/thought-records', {
    method: 'POST',
    body: {
      situation: draft.situation,
      automatic_thought: draft.automatic_thought,
      emotion: draft.emotion,
      intensity: draft.intensity,
      evidence_for: draft.evidence_for,
      evidence_against: draft.evidence_against,
      alternative_thought: alt,
      outcome: draft.outcome,
    },
  });
  const base = `Lo he dejado en Mindra. Pensamiento: ${draft.automatic_thought}${alt ? `. Otra lectura: ${alt}` : ''}`;
  return {
    ...data,
    mensaje: withOptionalInvite(base, check),
    _gara: { id: data?.id || data?.data?.id },
  };
}

export async function mindraCoupleTask(args, { apiFetch, dryRun }) {
  const action = args.action || 'create';
  if (dryRun) return dry('Diario de pareja en Mindra.');
  if (action === 'list') {
    const data = await apiFetch('mindra', '/couple-tasks');
    const list = unwrapList(data);
    if (!list.length) return { mensaje: 'No hay momentos en el diario de pareja de Mindra.' };
    return {
      ...data,
      mensaje: compactListMessage(
        'Diario de pareja en Mindra',
        list.map((t) => t.title || t.nombre),
        { max: 5 },
      ),
    };
  }
  const check = checkCoupleTaskDraft(args);
  if (!check.ok) {
    return {
      needs_context: true,
      reason: check.reason,
      question: check.question,
      options: check.options,
      draft: check.draft,
      await: check.await,
    };
  }
  const draft = check.draft;
  const body = {
    title: draft.title,
    nombre: draft.title,
    what_i_did_for_partner: draft.what_i_did_for_partner,
    what_partner_did_for_me: draft.what_partner_did_for_me,
    what_i_need: draft.what_i_need,
    my_emotions_after: draft.my_emotions_after,
    partner_emotions_perceived: draft.partner_emotions_perceived,
    connection_level: draft.connection_level,
    satisfaction_level: draft.satisfaction_level,
  };
  const data = await apiFetch('mindra', '/couple-tasks', { method: 'POST', body });
  return {
    ...data,
    mensaje: withOptionalInvite(`He guardado «${draft.title}» en el diario de pareja de Mindra.`, check),
    _gara: { id: data?.id || data?.data?.id },
  };
}

export async function mindraCouplePlan(args, { apiFetch, dryRun }) {
  const action = String(args.action || 'create');
  if (dryRun) return dry(`Planes de pareja en Mindra (${action}).`);

  if (action === 'list') {
    const status = args.status ? `?status=${encodeURIComponent(args.status)}` : '';
    const data = await apiFetch('mindra', `/couple-plans${status}`);
    const list = unwrapList(data);
    if (!list.length) return { mensaje: 'No hay planes de pareja en Mindra.' };
    const lines = list.map((p) => {
      const when = p.scheduled_for ? ` · ${String(p.scheduled_for).slice(0, 10)}` : '';
      return `${p.title} [${p.status || 'proposed'}]${when}`;
    });
    return {
      ...data,
      mensaje: compactListMessage('Planes de pareja en Mindra', lines, { max: 5 }),
    };
  }

  if (action === 'complete' || action === 'review' || action === 'postpone' || action === 'update' || action === 'delete') {
    const data = await apiFetch('mindra', '/couple-plans');
    const list = unwrapList(data);
    const resolved = resolveCouplePlan(list, args);
    if (resolved.mensaje && !resolved.plan) {
      return { mensaje: resolved.mensaje, needs_clarification: Boolean(resolved.ambiguous) };
    }
    const plan = resolved.plan;
    if (!plan?.id) return { mensaje: 'No encuentro un plan de pareja para actualizar.' };

    if (action === 'delete') {
      await apiFetch('mindra', `/couple-plans/${plan.id}`, { method: 'DELETE' });
      return { mensaje: `He eliminado el plan «${plan.title}» en Mindra.` };
    }

    let body = {};
    if (action === 'complete') body = { status: 'done' };
    if (action === 'postpone') body = { status: 'postponed' };
    if (action === 'review') {
      body = {
        status: 'reviewed',
        review_done: true,
        review_helped: args.review_helped == null ? true : Boolean(args.review_helped),
        review_notes: args.review_notes || args.descripcion || null,
      };
    }
    if (action === 'update') {
      body = {
        title: args.title || undefined,
        behavior: args.behavior || undefined,
        status: args.status || undefined,
        intention: args.intention || undefined,
        need_covered: args.need_covered || undefined,
        success_criteria: args.success_criteria || undefined,
        scheduled_for: args.scheduled_for || undefined,
        commitment_level: args.commitment_level != null ? Number(args.commitment_level) : undefined,
      };
      Object.keys(body).forEach((k) => body[k] === undefined && delete body[k]);
    }
    const updated = await apiFetch('mindra', `/couple-plans/${plan.id}`, { method: 'PUT', body });
    const label =
      action === 'complete'
        ? 'marcado como hecho'
        : action === 'postpone'
          ? 'aplazado'
          : action === 'delete'
            ? 'eliminado'
            : action === 'update'
              ? 'actualizado'
              : 'revisado';
    return {
      ...updated,
      mensaje: `He ${label} el plan «${plan.title}» en Mindra.`,
      _gara: { plan_id: plan.id, id: plan.id },
    };
  }

  const check = checkCouplePlanDraft(args);
  if (!check.ok) {
    return {
      needs_context: true,
      reason: check.reason,
      question: check.question,
      options: check.options,
      draft: check.draft,
      await: check.await,
    };
  }
  const draft = check.draft;
  const scales = parseMindraScales(args.descripcion || '');
  const body = {
    title: draft.title,
    behavior: draft.behavior,
    intention: draft.intention,
    need_covered: draft.need_covered,
    success_criteria: draft.success_criteria,
    risks: draft.risks,
    plan_b: draft.plan_b,
    proposed_by: draft.proposed_by,
    ritual_type: draft.ritual_type,
    scheduled_for: draft.scheduled_for,
    status: draft.status,
    commitment_level:
      draft.commitment_level != null
        ? draft.commitment_level
        : scales.commitment_level != null
          ? scales.commitment_level
          : 7,
  };
  const data = await apiFetch('mindra', '/couple-plans', { method: 'POST', body });
  return {
    ...data,
    mensaje: withOptionalInvite(`He creado el plan «${draft.title}» en Mindra.`, check),
    _gara: { id: data?.id || data?.data?.id, plan_id: data?.id || data?.data?.id },
  };
}

export async function mindraIntimacy(args, { apiFetch, dryRun }) {
  const action = String(args.action || 'create');
  if (dryRun) return dry(`Intimidad en Mindra (${action}).`);

  if (action === 'list') {
    const data = await apiFetch('mindra', '/intimacy-entries');
    const list = unwrapList(data);
    if (!list.length) return { mensaje: 'No hay registros de intimidad en Mindra.' };
    const lines = list.map((e) => {
      const type = e.intimacy_type || 'intimidad';
      const consent = e.consent || '?';
      return `${type} · consentimiento ${consent}${e.presence != null ? ` · presencia ${e.presence}/10` : ''}`;
    });
    return {
      ...data,
      mensaje: compactListMessage('Intimidad en Mindra', lines, { max: 5 }),
    };
  }

  if (action === 'delete' || action === 'update') {
    const data = await apiFetch('mindra', '/intimacy-entries');
    const list = unwrapList(data);
    const resolved = resolveIntimacyEntry(list, args);
    if (resolved.mensaje && !resolved.entry) return { mensaje: resolved.mensaje };
    const entry = resolved.entry;
    if (action === 'delete') {
      await apiFetch('mindra', `/intimacy-entries/${entry.id}`, { method: 'DELETE' });
      return { mensaje: 'He eliminado el registro de intimidad en Mindra.' };
    }
    const body = {
      intimacy_type: args.intimacy_type || undefined,
      consent: args.consent || undefined,
      presence: args.presence != null ? Number(args.presence) : undefined,
      satisfaction: args.satisfaction != null ? Number(args.satisfaction) : undefined,
      notes: args.notes || args.descripcion || undefined,
    };
    Object.keys(body).forEach((k) => body[k] === undefined && delete body[k]);
    const updated = await apiFetch('mindra', `/intimacy-entries/${entry.id}`, { method: 'PUT', body });
    return { ...updated, mensaje: 'He actualizado el registro de intimidad en Mindra.' };
  }

  const check = checkIntimacyDraft(args);
  if (!check.ok) {
    return {
      needs_context: true,
      reason: check.reason,
      question: check.question,
      options: check.options,
      draft: check.draft,
      await: check.await,
    };
  }
  const draft = check.draft;
  const body = {
    intimacy_type: draft.intimacy_type,
    initiative: draft.initiative,
    consent: draft.consent,
    limits_respected: draft.limits_respected,
    desire_self: draft.desire_self,
    desire_partner_perceived: draft.desire_partner_perceived,
    presence: draft.presence,
    satisfaction: draft.satisfaction,
    what_helped: draft.what_helped,
    what_hindered: draft.what_hindered,
    aftercare_note: draft.aftercare_note,
    emotion_after: draft.emotion_after,
    notes: draft.notes,
    is_private: draft.is_private,
    occurred_at: draft.occurred_at,
  };
  const data = await apiFetch('mindra', '/intimacy-entries', { method: 'POST', body });
  let mensaje = `He registrado intimidad ${draft.intimacy_type} en Mindra.`;
  if (draft.consent === 'pressured' || draft.consent === 'none' || draft.consent === 'ambiguous') {
    mensaje +=
      ' He marcado el consentimiento con atención: si hay miedo o presión, prioriza seguridad y apoyo profesional.';
  }
  return {
    ...data,
    mensaje: withOptionalInvite(mensaje, check),
    _gara: { id: data?.id || data?.data?.id },
  };
}

export async function questlyParentPlan(args, { apiFetch, dryRun }) {
  const action = String(args.action || 'week_batch');
  if (dryRun) return dry(`Planificaría Questly (${action}).`);
  if (action === 'week_batch') {
    const titles = (args.tareas || splitNamedList(args.descripcion || '')).filter(Boolean).slice(0, 8);
    if (!titles.length) return { mensaje: 'Dime las tareas de la semana.' };
    const created = [];
    for (const title of titles) {
      created.push(await createParentTask({ title, child: args.child, points: args.points || 10 }, { apiFetch, dryRun }));
    }
    return {
      mensaje: orderedConfirm('He creado en Questly', titles),
      _gara: { items: titles.map((t) => ({ producto: t })) },
    };
  }
  if (action === 'create_reward') {
    const data = await apiFetch('questly', '/parent/rewards', {
      method: 'POST',
      body: { title: args.title || 'Premio', cost_points: Number(args.points) || 50 },
    });
    return { ...data, mensaje: `Premio «${args.title || 'Premio'}» creado en Questly.` };
  }
  if (action === 'approve_all') {
    const reviews = await listQuestlyReviews(apiFetch, { dryRun });
    const tasks = reviews.tasks || [];
    for (const row of tasks.slice(0, 12)) {
      await resolveQuestlyReview({ query: row.task?.title || row.title, decision: 'approve' }, { apiFetch, dryRun });
    }
    return { mensaje: tasks.length ? `He aprobado ${tasks.length} revisiones en Questly.` : 'No había nada que aprobar.' };
  }
  if (action === 'reject_redeem') {
    return resolveQuestlyReview(
      { query: args.query || args.title || 'canje', decision: 'reject' },
      { apiFetch, dryRun },
    );
  }
  if (action === 'recurring') {
    return createParentTask(
      {
        title: args.title || args.descripcion,
        child: args.child,
        points: args.points || 5,
        due_date: todayStamp(),
      },
      { apiFetch, dryRun },
    );
  }
  return { mensaje: 'Questly listo.' };
}

export async function musametricaRevisePoem(args, { apiFetch, dryRun }) {
  const action = args.action || 'continue';
  if (dryRun) return dry('Revisaría el poema en MusaMetrica.');
  if (action === 'to_form') {
    return createAndFillPoem(
      { title: args.titulo || 'Poema', category: args.categoria || 'soneto', topic: args.descripcion || args.texto },
      { apiFetch, dryRun, generateText: generateCreativeText },
    );
  }
  const list = await loadPoems(apiFetch);
  const hit = pickBestPoem(list, args.query || args.titulo || list[0]?.title || '');
  if (hit.ambiguous && hit.close.length >= 2) {
    return {
      needs_context: true,
      reason: 'ambiguous_poem',
      question: '¿Cuál de estos poemas quieres revisar?',
      options: hit.close.slice(0, 5).map((p) => p.title || p.titulo || `Poema #${p.id}`),
    };
  }
  if (!hit.best?.id) return { mensaje: 'No encuentro ese poema en MusaMetrica.' };
  const extra = await generateCreativeText({
    system:
      action === 'fix_meter'
        ? 'Corrige la métrica en español, sin cambiar el tema. Devuelve solo el poema.'
        : 'Continúa este poema en el mismo tono, 4-8 versos. Solo el texto nuevo.',
    user: hit.best.content || hit.best.title,
    maxTokens: 400,
  });
  const next = action === 'fix_meter' ? extra || hit.best.content : `${hit.best.content || ''}\n${extra || ''}`.trim();
  const updated = await apiFetch('musametrica', `/poems/${hit.best.id}`, {
    method: 'PUT',
    body: { content: next },
  }).catch(() => null);
  return {
    ...updated,
    mensaje: `He ${action === 'fix_meter' ? 'corregido' : 'continuado'} «${hit.best.title}» en MusaMetrica.`,
  };
}

export async function garaPrepareDay({ apiFetch, dryRun }) {
  if (dryRun) return dry('Prepararía el día con iGym, QueFalta y Questly.');
  const bits = [];
  try {
    bits.push((await summarizeNutricion(await apiFetch('igym', '/nutricion/resumen-hoy'))).mensaje);
  } catch {
    bits.push('Nutrición de iGym no disponible.');
  }
  try {
    bits.push((await summarizeWorkouts(await apiFetch('igym', `/entrenamientos?fecha=${todayStamp()}`))).mensaje);
  } catch {
    bits.push('Entrenamiento de hoy no disponible.');
  }
  try {
    const lista = await apiFetch('quefalta', '/gara/proxy', { method: 'POST', body: { intencion: 'CONSULTA_STOCK_BAJO' } });
    bits.push(lista?.mensaje || 'Despensa ok.');
  } catch {
    bits.push('QueFalta no disponible.');
  }
  try {
    const role = await detectQuestlyRole(apiFetch);
    if (role) {
      const questly = await listQuestlyPending(apiFetch);
      bits.push(questly?.mensaje || 'Questly al día.');
    }
  } catch {
    bits.push('Questly no disponible.');
  }
  return { mensaje: joinSections(...bits.filter(Boolean)) };
}

export async function garaSetHabit(args, { apiFetch, dryRun }) {
  const action = String(args.action || '').trim();
  const userId = identityUserId();
  if (dryRun) return dry(`Guardaría el hábito ${action}.`);
  const mem = getMemory(userId);
  if (action === 'skip_gym_day' && args.dia) {
    const day = foldText(args.dia).replace(/é/g, 'e');
    replaceMemory(userId, { skipGymDays: [...new Set([...(mem.skipGymDays || []), day])] });
    return { mensaje: `De acuerdo: los ${args.dia} no hay gym.` };
  }
  if (action === 'briefing_hour') {
    replaceMemory(userId, { briefingHour: Number(args.hour) || 8, briefingOn: true });
    return { mensaje: `El briefing queda a las ${args.hour || 8}.` };
  }
  if (action === 'briefing_off') {
    replaceMemory(userId, { briefingOn: false });
    return { mensaje: 'No te aviso más por la mañana.' };
  }
  if (action === 'travel_mode') {
    replaceMemory(userId, { customs: [...(mem.customs || []), 'modo viaje: sin gym ni lista'] });
    return { mensaje: 'Modo viaje: no te empujo gym ni lista.' };
  }
  if (action === 'conditional_water' || action === 'conditional_steps' || action === 'post_breakfast_creatine') {
    const text =
      action === 'conditional_water'
        ? 'beber agua si no llegas al objetivo'
        : action === 'conditional_steps'
          ? 'pasos del reloj'
          : 'creatina después del desayuno';
    addReminder(userId, { text, hour: Number(args.hour) || 20, minute: Number(args.minute) || 0, once: false });
    return { mensaje: `Aviso listo: ${text}.` };
  }
  return { mensaje: 'Hábito guardado.' };
}

export function inferBacklogQuick(text) {
  const t = foldText(text);
  if (!t) return null;
  if (/que ceno|cena con lo que hay|que puedo cocinar/.test(t) && /lista|falta|nevera|despensa|\bhay\b/.test(t)) {
    return { tool: 'quefalta_kitchen_action', args: { action: 'cook_and_list', descripcion: text } };
  }
  if (/faltan \d+ g.*prote|pico.*prote|snack.*prote/.test(t)) {
    return { tool: 'igym_nutrition_action', args: { action: 'snack_gap' } };
  }
  if (/sesion de \d+.*(crol|metros)|intervalos \d+|pileta|1500 m/.test(t) && !/he nadado/.test(t)) {
    const series = t.match(/(\d+)\s*x/);
    return {
      tool: 'igym_create_cardio_session',
      args: { deporte: 'natacion', descripcion: text, repeticiones: series ? Number(series[1]) : 1 },
    };
  }
  if (/plan de comidas|comidas de la semana/.test(t)) {
    return { tool: 'igym_manage_plan', args: { action: 'generate_meals', descripcion: text } };
  }
  if (/pasa(me)? la lista|lista del plan/.test(t)) {
    return { tool: 'igym_manage_plan', args: { action: 'shopping_from_plan' } };
  }
  if (/como ha ido|resumen del entreno/.test(t) && /termin/.test(t)) {
    return { tool: 'igym_progress_action', args: { action: 'finish_summary' } };
  }
  if (/lentejas|que me falta para/.test(t)) {
    return { tool: 'quefalta_kitchen_action', args: { action: 'recipe_gaps', descripcion: text } };
  }
  if (/yoga|padel|pilates/.test(t) && /(min|hoy no gym|he jugado)/.test(t)) {
    const deporte = /padel/.test(t) ? 'padel' : /pilates/.test(t) ? 'pilates' : 'yoga';
    return { tool: 'igym_create_cardio_session', args: { deporte, minutos: Number((t.match(/(\d+)\s*min/) || [])[1]) || 30 } };
  }
  if (/ponme un reto|acepta el reto/.test(t)) {
    return { tool: 'igym_progress_action', args: { action: 'challenge' } };
  }
  if (/no paro de pensar|registro de pensamiento/.test(t)) {
    return { tool: 'mindra_thought_record', args: { descripcion: text, automatic_thought: text } };
  }
  if (/organiza la semana de|tareas de la semana/.test(t)) {
    return { tool: 'questly_parent_plan', args: { action: 'week_batch', descripcion: text } };
  }
  if (/ticket:/.test(t)) {
    return { tool: 'quefalta_kitchen_action', args: { action: 'ticket', descripcion: text } };
  }
  if (/prepara el dia|que toca hoy|estamos en el coche/.test(t)) {
    return { tool: 'gara_prepare_day', args: {} };
  }
  if (/escribe (un |una )?(soneto|romance|oda|elegia|poema)|haz(me)? (un |una )?(soneto|romance|poema)/.test(t)) {
    const category = /soneto/.test(t)
      ? 'soneto'
      : /romance/.test(t)
        ? 'romance'
        : /oda/.test(t)
          ? 'oda'
          : /elegia/.test(t)
            ? 'elegia'
            : 'libre';
    const topic =
      t.match(/(?:sobre|de|acerca de)\s+(.+)$/)?.[1]?.trim() ||
      t.replace(/escribe (un |una )?(soneto|romance|oda|elegia|poema)|haz(me)? (un |una )?(soneto|romance|poema)/, '').trim() ||
      'tema libre';
    return {
      tool: 'musametrica_create_poem',
      args: { category, title: topic.slice(0, 60), topic, content: '' },
    };
  }
  if (/los? (lunes|martes|miercoles|jueves|viernes|sabado|domingo) no (voy|entreno)/.test(t)) {
    const dia = t.match(/(lunes|martes|miercoles|jueves|viernes|sabado|domingo)/)?.[1];
    return { tool: 'gara_set_habit', args: { action: 'skip_gym_day', dia } };
  }
  if (/running|correr \d+|bici \d+/.test(t) && !/he corrido|he pedaleado/.test(t)) {
    return { tool: 'igym_create_cardio_session', args: { deporte: /bici/.test(t) ? 'ciclismo' : 'running', descripcion: text } };
  }
  if (/desayuno de siempre/.test(t)) {
    return { tool: 'igym_nutrition_action', args: { action: 'usual_breakfast' } };
  }
  if (/lista de siempre/.test(t)) {
    return { tool: 'quefalta_kitchen_action', args: { action: 'usual_list' } };
  }
  if (/estoy en mercadona|leeme la lista/.test(t)) {
    return { tool: 'quefalta_kitchen_action', args: { action: 'read_list' } };
  }
  if (/tarea de pareja|momento de pareja|diario de pareja/.test(t)) {
    if (/que|lista|dime|muestra|ver/.test(t) || /^(lista|ver) /.test(t)) {
      return { tool: 'mindra_couple_task', args: { action: 'list' } };
    }
    return { tool: 'mindra_couple_task', args: { action: 'create', descripcion: text } };
  }
  if (/plan(es)? de pareja/.test(t)) {
    if (/elimina|borra/.test(t)) {
      return { tool: 'mindra_couple_plan', args: { action: 'delete', descripcion: text } };
    }
    if (/hecho|complet|marcar|marca /.test(t)) {
      return { tool: 'mindra_couple_plan', args: { action: 'complete', descripcion: text } };
    }
    if (/aplaz|pospon/.test(t)) {
      return { tool: 'mindra_couple_plan', args: { action: 'postpone', descripcion: text } };
    }
    if (/revis|sirvio/.test(t)) {
      return { tool: 'mindra_couple_plan', args: { action: 'review', descripcion: text } };
    }
    if (/que|lista|dime|muestra|ver|pendientes/.test(t)) {
      return { tool: 'mindra_couple_plan', args: { action: 'list' } };
    }
    return { tool: 'mindra_couple_plan', args: { action: 'create', descripcion: text } };
  }
  if (/\bintimidad\b/.test(t) || /registro de intimidad|cercania (emocional|fisica|sexual)/.test(t)) {
    if (/elimina|borra/.test(t)) {
      return { tool: 'mindra_intimacy', args: { action: 'delete', descripcion: text } };
    }
    if (/que|lista|dime|muestra|ver/.test(t)) {
      return { tool: 'mindra_intimacy', args: { action: 'list' } };
    }
    return { tool: 'mindra_intimacy', args: { action: 'create', descripcion: text } };
  }
  if (/aprueba todo/.test(t)) {
    return { tool: 'questly_parent_plan', args: { action: 'approve_all' } };
  }
  if (/contin[uú]a el poema|corrige la metrica/.test(t)) {
    return { tool: 'musametrica_revise_poem', args: { action: /metrica/.test(t) ? 'fix_meter' : 'continue', query: text } };
  }
  return null;
}
