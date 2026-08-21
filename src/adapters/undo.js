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
      if (!id) return localOnly('Mindra', 'No trajo un id para borrar el registro.');
      await tryDelete('mindra', `/emotions/${id}`);
      return { undone: true, mensaje: 'He quitado ese registro de Mindra.' };
    }

    if (tool === 'igym_register_serie') {
      const entrenamientoId = result._gara?.entrenamiento_id || args.entrenamiento_id;
      const numero = result._gara?.numero_serie || args.numero_serie;
      if (!entrenamientoId || !numero) {
        return localOnly('iGym', 'No tengo el id de la serie para borrarla allí.');
      }
      await tryDelete('igym', `/entrenamientos/${entrenamientoId}/series/${numero}`);
      return { undone: true, mensaje: 'He quitado esa serie en iGym.' };
    }

    if (tool === 'igym_register_consumo') {
      if (!id) return localOnly('iGym', 'No tengo el id del consumo.');
      await tryDelete('igym', `/alimentos/consumos/${id}`);
      return { undone: true, mensaje: 'He quitado ese consumo en iGym.' };
    }

    if (tool === 'igym_register_water') {
      return localOnly('iGym', 'El agua no se puede restar a distancia; revísalo en iGym si hace falta.');
    }

    if (tool === 'igym_start_workout') {
      const workoutId = id || result._gara?.entrenamiento_id;
      if (!workoutId) return localOnly('iGym', 'No tengo el id del entrenamiento.');
      await tryDelete('igym', `/entrenamientos/${workoutId}`);
      return { undone: true, mensaje: 'He cerrado ese entrenamiento en iGym.' };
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

    if (tool === 'musametrica_create_poem') {
      if (!id) return localOnly('MusaMetrica');
      await tryDelete('musametrica', `/poems/${id}`);
      return { undone: true, mensaje: 'He retirado el poema en MusaMetrica.' };
    }

    if (tool === 'questly_complete_task') {
      const taskId = args.task_id || result._gara?.task_id || id;
      if (!taskId) return localOnly('Questly');
      await apiFetch('questly', `/child/tasks/${taskId}/reopen`, {
        method: 'PATCH',
        body: {},
      });
      return { undone: true, mensaje: 'He vuelto a dejar esa tarea pendiente en Questly.' };
    }

    return localOnly(app, `${app} no permite deshacer ${humanToolLabel(tool)} desde aquí.`);
  } catch {
    return localOnly(app);
  }
}
