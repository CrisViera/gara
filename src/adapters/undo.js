import { config } from '../config.js';
import { apiFetch } from './index.js';
import { humanToolLabel, pickRemoteId, toolApp } from '../present/labels.js';

function localOnly(app, detail) {
  return {
    undone: true,
    localOnly: true,
    mensaje: `Lo quito de Gara. ${detail || `${app} puede seguir teniéndolo.`}`,
  };
}

async function tryDelete(appKey, path) {
  await apiFetch(appKey, path, { method: 'DELETE' });
}

/**
 * Best-effort undo of a write action. If the remote API has no reverse,
 * we still mark it undone locally and say so honestly.
 */
export async function undoAction(hint) {
  const tool = hint?.tool;
  const result = hint?.result || {};
  const args = hint?.arguments || {};
  const app = toolApp(tool);
  const id = result.id || args.id || pickRemoteId(result);

  if (!tool) {
    return { undone: false, mensaje: 'No hay ninguna acción que deshacer.' };
  }

  if (config.dryRun || result.dry_run) {
    return {
      undone: true,
      localOnly: false,
      dryRun: true,
      mensaje: `Simulación: desharía ${humanToolLabel(tool)} en ${app}.`,
    };
  }

  try {
    if (tool === 'mindra_create_emotion') {
      const ids = [
        ...(Array.isArray(result._gara?.ids) ? result._gara.ids : []),
        id,
      ].filter((value, index, all) => value && all.indexOf(value) === index);
      if (!ids.length) return localOnly('Mindra', 'No trajo un id para borrar el registro.');
      for (const emotionId of ids) {
        await tryDelete('mindra', `/emotions/${emotionId}`);
      }
      return { undone: true, mensaje: ids.length > 1 ? 'He quitado esos registros de Mindra.' : 'He quitado ese registro de Mindra.' };
    }

    if (tool === 'igym_register_serie') {
      const series = Array.isArray(result._gara?.series) && result._gara.series.length
        ? result._gara.series
        : [
            {
              entrenamiento_id: result._gara?.entrenamiento_id || args.entrenamiento_id,
              numero_serie: result._gara?.numero_serie || args.numero_serie,
            },
          ];
      const valid = series.filter((s) => s?.entrenamiento_id && s?.numero_serie);
      if (!valid.length) return localOnly('iGym', 'No tengo el id de la serie para borrarla allí.');
      for (const s of valid) {
        await tryDelete('igym', `/entrenamientos/${s.entrenamiento_id}/series/${s.numero_serie}`);
      }
      return { undone: true, mensaje: valid.length > 1 ? 'He quitado esas series en iGym.' : 'He quitado esa serie en iGym.' };
    }

    if (tool === 'igym_register_consumo') {
      const ids = [
        ...(Array.isArray(result._gara?.ids) ? result._gara.ids : []),
        id,
      ].filter((value, index, all) => value && all.indexOf(value) === index);
      if (!ids.length) return localOnly('iGym', 'No tengo el id del consumo.');
      for (const consumoId of ids) {
        await tryDelete('igym', `/alimentos/consumos/${consumoId}`);
      }
      return { undone: true, mensaje: ids.length > 1 ? 'He quitado esos consumos en iGym.' : 'He quitado ese consumo en iGym.' };
    }

    if (tool === 'igym_register_water' || tool === 'igym_register_creatine') {
      const isWater = tool === 'igym_register_water';
      const remoteId = result._gara?.id || id;
      const amount = isWater
        ? Number(result._gara?.ml || args.ml || 250)
        : Number(result._gara?.gramos || args.gramos || 5);
      const path = isWater ? '/nutricion/agua' : '/nutricion/creatina';
      const body = isWater ? { ml: -Math.abs(amount) } : { gramos: -Math.abs(amount) };
      if (remoteId) {
        await tryDelete('igym', `${path}/${remoteId}`).catch(async () => {
          await apiFetch('igym', path, { method: 'POST', body });
        });
      } else {
        await apiFetch('igym', path, { method: 'POST', body });
      }
      return {
        undone: true,
        mensaje: isWater ? 'He restado ese agua en iGym.' : 'He restado esa creatina en iGym.',
      };
    }

    if (tool === 'igym_finish_workout') {
      const workoutId = result._gara?.entrenamiento_id || id;
      if (workoutId) {
        await apiFetch('igym', `/entrenamientos/${workoutId}/reabrir`, { method: 'PUT' }).catch(() =>
          apiFetch('igym', `/entrenamientos/${workoutId}`, { method: 'DELETE' }),
        );
        return { undone: true, mensaje: 'He reabierto ese entrenamiento en iGym.' };
      }
      return localOnly('iGym', 'El entrenamiento ya está cerrado; ábrelo de nuevo en iGym si hace falta.');
    }

    if (tool === 'igym_start_workout' || tool === 'igym_create_workout_plan') {
      const workoutId = result._gara?.entrenamiento_id || (tool === 'igym_start_workout' ? id : null);
      const rutinaId = result._gara?.rutina_id;
      if (workoutId) {
        await tryDelete('igym', `/entrenamientos/${workoutId}`);
      }
      if (tool === 'igym_create_workout_plan' && rutinaId) {
        await tryDelete('igym', `/rutinas/${rutinaId}`);
        return { undone: true, mensaje: 'He quitado esa tabla de iGym.' };
      }
      if (workoutId) {
        return { undone: true, mensaje: 'He cerrado ese entrenamiento en iGym.' };
      }
      return localOnly('iGym', 'No tengo el id de la tabla o del entrenamiento.');
    }

    if (tool === 'quefalta_add_to_list') {
      const items = result.items || args.items || result._gara?.items || [];
      if (!items.length) return localOnly('QueFalta');
      await apiFetch('quefalta', '/gara/proxy', {
        method: 'POST',
        body: { intencion: 'QUITAR_DE_LISTA', items },
      });
      return { undone: true, mensaje: 'He quitado eso de la lista de QueFalta.' };
    }

    if (tool === 'quefalta_add_to_pantry' || tool === 'quefalta_register_purchase') {
      const items = result.items || args.items || result._gara?.items || [];
      if (!items.length) return localOnly('QueFalta');
      await apiFetch('quefalta', '/gara/proxy', {
        method: 'POST',
        body: { intencion: 'GASTO_DIRECTO', items, motivo: 'consumido' },
      });
      if (tool === 'quefalta_register_purchase') {
        await apiFetch('quefalta', '/gara/proxy', {
          method: 'POST',
          body: { intencion: 'DESEO_COMPRA', items },
        });
      }
      return { undone: true, mensaje: 'He deshecho esa compra en QueFalta.' };
    }

    if (tool === 'mindra_create_note') {
      if (!id) return localOnly('Mindra');
      await tryDelete('mindra', `/notes/${id}`);
      return { undone: true, mensaje: 'He quitado esa nota de Mindra.' };
    }

    if (tool === 'mindra_thought_record') {
      const thoughtId = result._gara?.id || id;
      if (!thoughtId) return localOnly('Mindra', 'No tengo el id del registro de pensamiento.');
      await tryDelete('mindra', `/thought-records/${thoughtId}`);
      return { undone: true, mensaje: 'He quitado ese registro de pensamiento en Mindra.' };
    }

    if (tool === 'mindra_couple_task') {
      const taskId = result._gara?.id || id;
      if (!taskId || String(args.action || 'create') !== 'create') {
        return localOnly('Mindra', 'Solo puedo deshacer entradas nuevas del diario de pareja.');
      }
      await tryDelete('mindra', `/couple-tasks/${taskId}`);
      return { undone: true, mensaje: 'He quitado esa entrada del diario de pareja en Mindra.' };
    }

    if (tool === 'mindra_couple_plan') {
      const planId = result._gara?.plan_id || result._gara?.id || id;
      const action = String(args.action || 'create');
      if (!planId || !['create', 'complete', 'postpone', 'review', 'update'].includes(action)) {
        return localOnly('Mindra', 'No tengo el plan de pareja para revertir.');
      }
      if (action === 'create') {
        await tryDelete('mindra', `/couple-plans/${planId}`);
        return { undone: true, mensaje: 'He quitado ese plan de pareja en Mindra.' };
      }
      await apiFetch('mindra', `/couple-plans/${planId}`, {
        method: 'PUT',
        body: { status: 'proposed', review_done: false },
      });
      return { undone: true, mensaje: 'He dejado el plan de pareja otra vez como propuesto en Mindra.' };
    }

    if (tool === 'mindra_intimacy') {
      const entryId = result._gara?.id || id;
      if (!entryId || String(args.action || 'create') !== 'create') {
        return localOnly('Mindra', 'Solo puedo deshacer registros nuevos de intimidad.');
      }
      await tryDelete('mindra', `/intimacy-entries/${entryId}`);
      return { undone: true, mensaje: 'He quitado ese registro de intimidad en Mindra.' };
    }

    if (tool === 'quefalta_remove_from_list') {
      const items = result.items || args.items || result._gara?.items || [];
      if (!items.length) return localOnly('QueFalta');
      await apiFetch('quefalta', '/gara/proxy', {
        method: 'POST',
        body: { intencion: 'DESEO_COMPRA', items },
      });
      return { undone: true, mensaje: 'He vuelto a poner eso en la lista de QueFalta.' };
    }

    if (tool === 'quefalta_register_consumption') {
      const items = result.items || args.items || result._gara?.items || [];
      if (!items.length) return localOnly('QueFalta');
      await apiFetch('quefalta', '/gara/proxy', {
        method: 'POST',
        body: { intencion: 'ENTRADA_DESPENSA', items },
      });
      return { undone: true, mensaje: 'He devuelto eso a la despensa en QueFalta.' };
    }

    if (tool === 'musametrica_create_poem') {
      if (!id) return localOnly('MusaMetrica');
      await tryDelete('musametrica', `/poems/${id}`);
      return { undone: true, mensaje: 'He retirado el poema en MusaMetrica.' };
    }

    if (tool === 'questly_complete_task') {
      const ids = [
        ...(Array.isArray(result._gara?.task_ids) ? result._gara.task_ids : []),
        args.task_id || result._gara?.task_id || id,
      ].filter((value, index, all) => value && all.indexOf(value) === index);
      if (!ids.length) return localOnly('Questly');
      for (const taskId of ids) {
        try {
          await apiFetch('questly', `/child/tasks/${taskId}/reopen`, {
            method: 'PATCH',
            body: {},
          });
        } catch {
          /* Questly hijo no siempre expone reopen */
        }
      }
      return { undone: true, mensaje: 'He deshecho eso en Gara. En Questly puede seguir pendiente de revisión.' };
    }

    return localOnly(app, `${app} no permite deshacer ${humanToolLabel(tool)} desde aquí.`);
  } catch {
    return localOnly(app);
  }
}
