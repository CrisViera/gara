import { config } from '../config.js';
import { apiFetch } from './index.js';
import { humanToolLabel, pickRemoteId, toolApp } from '../present/labels.js';
import { cancelReminder } from '../reminders/store.js';
import { undoDeviceCommand } from './device.js';
import { getIdentity } from '../identity/context.js';
import { crowdsecRemoveBan } from './crowdsec.js';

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

    if (tool === 'mindra_delete_emotions') {
      return localOnly('Mindra', 'Esas emociones ya se borraron; no puedo recuperarlas desde aquí.');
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

    if (tool === 'igym_register_swim' || tool === 'igym_register_distance') {
      const remoteId = result._gara?.id || id;
      if (!remoteId) return localOnly('iGym', 'No tengo el id de esa sesión.');
      const base = tool === 'igym_register_swim' ? '/natacion/sesiones' : '/distancias';
      await tryDelete('igym', `${base}/${remoteId}`);
      return {
        undone: true,
        mensaje: tool === 'igym_register_swim' ? 'He quitado esa natación en iGym.' : 'He quitado esa distancia en iGym.',
      };
    }

    if (tool === 'igym_register_metrics') {
      const remoteId = result._gara?.id || id;
      if (remoteId) {
        await tryDelete('igym', `/metricas/${remoteId}`);
        return { undone: true, mensaje: 'He quitado esa métrica en iGym.' };
      }
      return localOnly('iGym', 'No tengo el id de la métrica para borrarla allí.');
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

    if (tool === 'quefalta_clear_shopping_list' || tool === 'quefalta_clear_pantry') {
      return localOnly(
        'QueFalta',
        tool === 'quefalta_clear_shopping_list'
          ? 'La lista ya se vació; vuelve a añadir lo que falte si hace falta.'
          : 'La despensa ya se vació; no puedo restaurar el inventario desde aquí.',
      );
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

    if (tool === 'musametrica_revise_poem') {
      return localOnly('MusaMetrica', 'La revisión ya está guardada; edítala a mano si hace falta.');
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

    if (tool === 'questly_create_task') {
      const taskId = result._gara?.id || id;
      if (!taskId) return localOnly('Questly', 'No tengo el id de la tarea.');
      await tryDelete('questly', `/parent/tasks/${taskId}`).catch(() =>
        tryDelete('questly', `/child/tasks/${taskId}`),
      );
      return { undone: true, mensaje: 'He quitado esa tarea en Questly.' };
    }

    if (tool === 'questly_redeem_reward') {
      return localOnly('Questly', 'El canje ya se pidió; revísalo en Questly si hace falta.');
    }

    if (String(tool || '').startsWith('device_') && tool !== 'device_status' && tool !== 'device_list_commands') {
      const commandId = result._gara?.id || result.command?.id || id;
      if (!commandId) return localOnly('iPhone', 'No tengo el id de la orden.');
      return undoDeviceCommand(commandId);
    }

    if (tool === 'gara_set_reminder') {
      const reminderId = result._gara?.id || result.reminder?.id || id;
      if (!reminderId) return localOnly('Gara', 'No tengo el id del aviso.');
      const hit = cancelReminder(getIdentity()?.user?.id, reminderId);
      if (!hit) return localOnly('Gara', 'Ese aviso ya no estaba.');
      return { undone: true, mensaje: 'He cancelado ese aviso.' };
    }

    if (tool === 'gara_cancel_reminder') {
      return localOnly('Gara', 'Ese aviso ya se canceló; créalo otra vez si lo quieres.');
    }

    if (tool === 'easyout_add_expense' || tool === 'easyout_add_income') {
      const txId = result._gara?.id || result.id || id;
      if (!txId) return localOnly('Easyout', 'No tengo el id del movimiento.');
      await tryDelete('easyout', `/v1/transactions/${txId}`);
      return {
        undone: true,
        mensaje: tool === 'easyout_add_expense' ? 'He quitado ese gasto en Easyout.' : 'He quitado ese ingreso en Easyout.',
      };
    }

    if (tool === 'carmen_torrent_add') {
      const hash = result._gara?.hash || args.hash || result.hash;
      if (!hash) return localOnly('Carmen', 'No tengo el hash para quitarlo de la cola.');
      const { carmenTorrentRemove } = await import('./carmen.js');
      await carmenTorrentRemove({ hash, confirmed: true, delete_files: false }, { apiFetch, dryRun: false });
      return { undone: true, mensaje: 'He quitado esa descarga de la cola del PC.' };
    }

    if (tool === 'carmen_torrent_pause') {
      const hash = result._gara?.hash || args.hash || result.hash;
      if (!hash) return localOnly('Carmen');
      const { carmenTorrentResume } = await import('./carmen.js');
      await carmenTorrentResume({ hash }, { apiFetch, dryRun: false });
      return { undone: true, mensaje: 'He reanudado esa descarga en el PC.' };
    }

    if (tool === 'carmen_torrent_resume') {
      const hash = result._gara?.hash || args.hash || result.hash;
      if (!hash) return localOnly('Carmen');
      const { carmenTorrentPause } = await import('./carmen.js');
      await carmenTorrentPause({ hash }, { apiFetch, dryRun: false });
      return { undone: true, mensaje: 'He vuelto a pausar esa descarga en el PC.' };
    }

    if (tool === 'carmen_torrent_remove') {
      return localOnly('Carmen', 'Ya salió de la cola; vuelve a añadir el magnet si lo quieres.');
    }

    if (tool === 'crowdsec_ban') {
      const ip = args.ip || result.ip || result._gara?.ip;
      if (!ip) return localOnly('CrowdSec');
      await crowdsecRemoveBan({ ip, confirmed: true });
      return { undone: true, mensaje: `He quitado el ban de ${ip}.` };
    }

    if (tool === 'crowdsec_unban') {
      return localOnly('CrowdSec', 'Esa IP ya está libre; vuelve a banearla si hace falta.');
    }

    return localOnly(app, `${app} no permite deshacer ${humanToolLabel(tool)} desde aquí.`);
  } catch {
    return localOnly(app);
  }
}
