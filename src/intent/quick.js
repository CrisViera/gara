import { inferUsualIntent } from '../memory/store.js';
import { inferReminderIntent } from '../reminders/parse.js';
import { inferDeviceIntent } from '../device/intent.js';
import {
  domainFlags,
  extractBoughtProducts,
  extractListRemoveProducts,
  extractPantryAddProducts,
  extractPantryProducts,
  extractShoppingProducts,
  foldText,
  isPureDomain,
  parseEmotionsFromText,
} from './phrases.js';
import { enrichConsumoFromUserText } from '../adapters/igymConsumo.js';
import { extractTaskQueries } from '../adapters/questlyTasks.js';
import { inferDistanceSport, inferSwimStyle, parseMeters } from '../adapters/igymCardio.js';
import { inferCreateWorkoutPlan } from '../adapters/igymRoutine.js';
import { inferBacklogQuick } from '../adapters/backlog.js';
import { inferMindraDeleteEmotions } from '../adapters/mindraEmotions.js';
import { inferYoutubeConversion } from './mediaConvert.js';

/**
 * Acciones frecuentes que no necesitan pasar por el LLM.
 * Solo si el mensaje es de UN dominio: no se comen un pedido mixto.
 */

function isQuestion(t) {
  if (/[?？]/.test(t)) return true;
  if (/^(dime|muestrame|ensename|consulta|resumen|lee)\b/.test(t)) return true;
  if (/^(que|como|cuant[oa]s?|cual(es)?|cuanta)\b/.test(t)) return true;
  // «hay que comprar X» es orden, no pregunta
  if (/\bhay que\b/.test(t)) return false;
  return false;
}

function isOpenCue(t) {
  return (
    /\b(abre|abrir|abreme|ll[eé]vame|llevame|ensename|muestrame)\b/.test(t) ||
    /\bquiero ver\b/.test(t)
  );
}

function inferFoodLog(text, opts = {}) {
  const t = foldText(text);
  if (isQuestion(t) || (!opts.allowMixed && !isPureDomain(text, 'food'))) return null;
  if (
    !/(?:me )?he comido|desayun|almorz|cen[eé]|anota|anade|apunta|registra|plato de|vaso de (?!agua)|bocadillo|sandwich|tostada/.test(
      t,
    )
  ) {
    return null;
  }
  // Agua sola va por igym_register_water
  if (/\bagua\b/.test(t) && !/(?:me )?he comido|desayun|almorz|cen[eé]|plato|fanta|refresco|cafe|leche/.test(t)) {
    return null;
  }
  const enriched = enrichConsumoFromUserText({ alimento: text }, text);
  if (!enriched.items.length) return null;
  return {
    tool: 'igym_register_consumo',
    args: {
      items: enriched.items,
      tipo_comida: enriched.tipo_comida,
      _userText: text,
    },
  };
}

export function inferOpenTarget(text) {
  const t = foldText(text);
  if (/emocion|mindra|bienestar|crisis|regulacion|notas|pareja|intimidad|plan(es)? de pareja/.test(t)) {
    const screen = /crisis|regulacion/.test(t)
      ? 'crisis'
      : /intimidad/.test(t)
        ? 'intimacy'
        : /plan(es)? de pareja/.test(t)
          ? 'plans'
          : /pareja|diario/.test(t)
            ? 'couple'
            : /notas/.test(t)
              ? 'notes'
              : 'emotions';
    return { app: 'mindra', screen };
  }
  if (/quefalta|despensa|compra/.test(t)) {
    return { app: 'quefalta', screen: 'home' };
  }
  if (/igym|\bgym\b|entren|nutrici/.test(t)) {
    const screen = /nutrici|comida|macro/.test(t)
      ? 'nutricion'
      : /entren/.test(t)
        ? 'entrenamiento'
        : 'home';
    return { app: 'igym', screen };
  }
  if (/musa|poema/.test(t)) {
    return { app: 'musametrica', screen: 'home' };
  }
  if (/questly|tarea/.test(t)) {
    return { app: 'questly', screen: 'home' };
  }
  if (/easyout|disponible|gastos?|dinero|cashflow|calendario de gastos/.test(t)) {
    return { app: 'easyout', screen: 'home' };
  }
  if (isCarmenAppOpen(t) && !isCarmenFileQuery(t)) {
    return { app: 'carmen', screen: 'home' };
  }
  if (/fck|examen|uned|asignatura/.test(t)) {
    return { app: 'fck', screen: 'home' };
  }
  return null;
}

function inferWater(text, opts = {}) {
  const t = foldText(text);
  if (isQuestion(t) || (!opts.allowMixed && !isPureDomain(text, 'water'))) return null;
  if (!/\bagua\b/.test(t)) return null;
  if (!/(apunta|anota|bebe|bebi|bebido|vaso|botella|ml|litro)|^agua$/.test(t)) {
    return null;
  }
  let ml = 250;
  const named = t.match(/(\d+)\s*ml/);
  if (named) ml = Math.min(2000, Math.max(50, Number(named[1])));
  else if (/litro|\b1\s*l\b/.test(t)) ml = 1000;
  else if (/botella/.test(t)) ml = 500;
  else if (/dos vasos|2 vasos/.test(t)) ml = 500;
  return { tool: 'igym_register_water', args: { ml } };
}

function inferCreatine(text) {
  const t = foldText(text);
  if (isQuestion(t) || !isPureDomain(text, 'creatine')) return null;
  let gramos = 5;
  const named = t.match(/(\d+(?:[.,]\d+)?)\s*g/);
  if (named) gramos = Math.min(20, Math.max(0.5, Number(named[1].replace(',', '.'))));
  return { tool: 'igym_register_creatine', args: { gramos } };
}

function inferFinishWorkout(text) {
  if (isQuestion(foldText(text)) || !isPureDomain(text, 'workoutEnd')) return null;
  return { tool: 'igym_finish_workout', args: {} };
}

function inferSwim(text) {
  if (isQuestion(foldText(text)) || !isPureDomain(text, 'swim')) return null;
  return {
    tool: 'igym_register_swim',
    args: { distancia_m: parseMeters(text, 1000), estilo: inferSwimStyle(text) },
  };
}

function inferDistance(text) {
  if (isQuestion(foldText(text)) || !isPureDomain(text, 'distance')) return null;
  const deporte = inferDistanceSport(text) || 'running';
  return {
    tool: 'igym_register_distance',
    args: { deporte, distancia_m: parseMeters(text, 5000) },
  };
}

function inferMetrics(text) {
  const t = foldText(text);
  if (isQuestion(t) || !isPureDomain(text, 'metrics')) return null;
  const peso = t.match(/(\d+(?:[.,]\d+)?)\s*kg/) || t.match(/peso\s+(\d+(?:[.,]\d+)?)/);
  if (!peso) return null;
  return {
    tool: 'igym_register_metrics',
    args: { peso: Number(peso[1].replace(',', '.')) },
  };
}

function inferBought(text) {
  const t = foldText(text);
  if (isQuestion(t) || !isPureDomain(text, 'bought')) return null;
  const products = extractBoughtProducts(text);
  if (!products.length) return null;
  return {
    tool: 'quefalta_register_purchase',
    args: { items: products.map((producto) => ({ producto, cantidad: 1 })) },
  };
}

function inferListRemove(text) {
  const t = foldText(text);
  if (isQuestion(t) || isOpenCue(t)) return null;
  const products = extractListRemoveProducts(text);
  if (!products.length) return null;
  return {
    tool: 'quefalta_remove_from_list',
    args: { items: products.map((producto) => ({ producto, cantidad: 1 })) },
  };
}

function inferPantryAdd(text) {
  const t = foldText(text);
  if (isQuestion(t) || isOpenCue(t)) return null;
  const flags = domainFlags(text);
  if (flags.food || flags.shopping || flags.bought || flags.listRemove) return null;
  const products = extractPantryAddProducts(text);
  if (!products.length) return null;
  return {
    tool: 'quefalta_add_to_pantry',
    args: { items: products.map((producto) => ({ producto, cantidad: 1 })) },
  };
}

function inferPantrySpend(text) {
  const t = foldText(text);
  if (isQuestion(t) || isOpenCue(t) || !isPureDomain(text, 'pantrySpend')) return null;
  const products = extractPantryProducts(text);
  if (!products.length) return null;
  return {
    tool: 'quefalta_register_consumption',
    args: { items: products.map((producto) => ({ producto, cantidad: 1 })) },
  };
}

function inferShoppingAdd(text) {
  const t = foldText(text);
  if (isQuestion(t) || isOpenCue(t) || !isPureDomain(text, 'shopping')) return null;
  if (/he comprado|como comprad/.test(t)) return null;
  const products = extractShoppingProducts(text);
  if (!products.length) return null;
  return {
    tool: 'quefalta_add_to_list',
    args: { items: products.map((producto) => ({ producto, cantidad: 1 })) },
  };
}

function inferQuestlyComplete(text) {
  const t = foldText(text);
  if (isQuestion(t) || isOpenCue(t) || !isPureDomain(text, 'tasks')) return null;
  const queries = extractTaskQueries(text);
  if (!queries.length && !/todas las tareas|completa(?:r)? todo/.test(t)) return null;
  return {
    tool: 'questly_complete_task',
    args: queries.length ? { queries } : { queries: ['todas'] },
  };
}

function inferEmotion(text, opts = {}) {
  const t = foldText(text);
  if (isQuestion(t) || isOpenCue(t) || (!opts.allowMixed && !isPureDomain(text, 'emotion'))) return null;
  // «borra tristeza» no es registrar
  if (/\b(elimin|borra|limpia|quita)\w*/.test(t)) return null;
  const emotions = parseEmotionsFromText(text);
  if (!emotions.length) return null;
  if (emotions.length === 1) {
    return {
      tool: 'mindra_create_emotion',
      args: { ...emotions[0], notes: text },
    };
  }
  return {
    tool: 'mindra_create_emotion',
    args: { emotions: emotions.map((e) => ({ ...e, notes: text })) },
  };
}

function inferMindraNote(text) {
  const t = foldText(text);
  if (isQuestion(t) || isOpenCue(t)) return null;
  // Si declara cómo se siente, es emoción (aunque diga «en Mindra»).
  if (
    parseEmotionsFromText(text).length &&
    /(me siento|estoy |hoy estoy|hoy me siento|apunta que (estoy|me siento)|registra que (estoy|me siento))/.test(t) &&
    !/\bnota\b/.test(t)
  ) {
    return null;
  }
  const noteCue =
    /\bnota\b.{0,24}mindra|mindra.{0,24}\bnota\b|anota en (mindra|notas)|nota de mindra|crea(r)? (una )?nota|guarda (una )?nota|apunta (una )?nota/.test(
      t,
    );
  if (!noteCue) return null;

  let content = String(text || '').trim();
  const m =
    content.match(/(?:nota de mindra|anota en mindra|apunta en mindra|guarda en mindra|nota en mindra)\s*[:\-]?\s*(.+)$/i) ||
    content.match(/(?:anota en notas|crea(?:r)? (?:una )?nota|apunta (?:una )?nota)\s*[:\-]?\s*(.+)$/i);
  if (m?.[1]) content = m[1].trim();
  if (content.length < 4) return null;

  const title = content.slice(0, 60).replace(/\s+/g, ' ').trim() || 'Nota';
  return {
    tool: 'mindra_create_note',
    args: { title, content },
  };
}

/**
 * @param {string} text
 * @param {object} [mem]
 * @returns {{ tool: string, args: object } | null}
 */
export function inferQuickAction(text, mem, opts = {}) {
  const t = foldText(text);
  if (!t) return null;

  if (isOpenCue(t)) {
    const launch = inferOpenTarget(t);
    if (launch) return { tool: 'open_app', args: launch };
  }

  const device = inferDeviceIntent(text);
  if (device) return device;

  const reminder = inferReminderIntent(text);
  if (reminder) return reminder;

  const water = inferWater(text);
  if (water) return water;

  const food = inferFoodLog(text);
  if (food) return food;

  const creatine = inferCreatine(text);
  if (creatine) return creatine;

  const plan = inferCreateWorkoutPlan(text);
  if (plan) return plan;

  const backlog = inferBacklogQuick(text);
  if (backlog) return backlog;

  const finish = inferFinishWorkout(text);
  if (finish) return finish;

  const swim = inferSwim(text);
  if (swim) return swim;

  const distance = inferDistance(text);
  if (distance) return distance;

  const metrics = inferMetrics(text);
  if (metrics) return metrics;

  const bought = inferBought(text);
  if (bought) return bought;

  const listRemove = inferListRemove(text);
  if (listRemove) return listRemove;

  const pantrySpend = inferPantrySpend(text);
  if (pantrySpend) return pantrySpend;

  const pantry = inferPantryAdd(text);
  if (pantry) return pantry;

  const shopping = inferShoppingAdd(text);
  if (shopping) return shopping;

  const note = inferMindraNote(text);
  if (note) return note;

  const deleteEmotions = inferMindraDeleteEmotions(text);
  if (deleteEmotions) {
    return { tool: 'mindra_delete_emotions', args: { ...deleteEmotions } };
  }

  const emotion = inferEmotion(text);
  if (emotion) return emotion;

  const tasks = inferQuestlyComplete(text);
  if (tasks) return tasks;

  if (!opts.hasLocation && inferLocationNeed(t)) {
    return { tool: 'request_location', args: {} };
  }

  const yt = inferYoutubeConversion(text);
  if (yt) return { tool: 'mediatools_convert_youtube', args: yt };

  const openai = inferOpenaiSpend(text);
  if (openai) return openai;

  const house = inferHouseReliability(text);
  if (house) return house;

  const crowdsec = inferCrowdsec(text);
  if (crowdsec) return crowdsec;

  const easyout = inferEasyout(text);
  if (easyout) return easyout;

  const carmen = inferCarmen(text);
  if (carmen) return carmen;

  return inferUsualIntent(text, mem);
}

function isCarmenAppOpen(t) {
  return /\bcarmen\b|archivos del pc|archivos del ordenador|mis archivos|\bel windows\b/.test(t);
}

function isCarmenScope(t) {
  return (
    /\b(en carmen|en el pc|del pc|en windows|en el ordenador)\b/.test(t) ||
    /\bcarmen\b/.test(t)
  );
}

function isCarmenFileQuery(t) {
  return (
    /(busca|buscame|encuentra|donde esta|trae)/.test(t) ||
    /(factura|contrato|\bpdf\b|fotos?|documento)/.test(t) ||
    (/\barchivo\b/.test(t) && !/mis archivos|archivos del/.test(t))
  );
}

function carmenSearchQuery(text) {
  return String(text || '')
    .replace(
      /\b(en carmen|en el pc|del pc|en windows|en el ordenador|buscame|busca|encuentra|donde esta|trae|ensename|muestrame|el archivo|abre(me)? ese)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function extractIp(text) {
  const m = String(text || '').match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
  return m ? m[1] : '';
}

function isCrowdsecTalk(t) {
  return /\bcrowd\s?sec\b|\bcrowsec\b|\bbaneos?\b|\bbans\b|\bips? bloquead|\bips? banead|seguridad del (vps|servidor)|alertas (de seguridad|crowd)/.test(
    t,
  );
}

function inferCrowdsec(text) {
  const t = foldText(text);
  if (!t) return null;
  const ip = extractIp(text);
  if (/(desbloquea|quita el ban|unban|quita(le)? el bloqueo)/.test(t) && (ip || isCrowdsecTalk(t))) {
    return { tool: 'crowdsec_unban', args: ip ? { ip } : {} };
  }
  if (/(bloquea|banea|banear)\b/.test(t) && (ip || isCrowdsecTalk(t)) && !/desbloquea/.test(t)) {
    let duration = '4h';
    if (/7\s*d|una semana/.test(t)) duration = '7d';
    else if (/24\s*h|un dia/.test(t)) duration = '24h';
    else if (/1\s*h|una hora/.test(t)) duration = '1h';
    return { tool: 'crowdsec_ban', args: ip ? { ip, duration } : { duration } };
  }
  if (ip && /(bloquead|banead|en crowd|esta esa ip|mir[ae] esa ip)/.test(t)) {
    return { tool: 'crowdsec_lookup', args: { ip } };
  }
  if (!isCrowdsecTalk(t)) return null;
  if (ip) return { tool: 'crowdsec_lookup', args: { ip } };
  return { tool: 'crowdsec_status', args: {} };
}

function inferOpenaiSpend(text) {
  const t = foldText(text);
  if (!t) return null;
  if (!/\bopenai\b|gasto de la api|coste[s]? de (openai|la api)|consumo de (la )?api/.test(t)) return null;
  if (/easyout/.test(t)) return null;
  let days = 30;
  if (/\b7\s*dias\b|esta semana/.test(t)) days = 7;
  if (/\b90\s*dias\b|tres meses/.test(t)) days = 90;
  return { tool: 'openai_costs', args: { days } };
}

function inferHouseReliability(text) {
  const t = foldText(text);
  if (!t) return null;
  if (/(como esta la casa|estado de la casa|que apps fallan|apps caidas|house health|\bhealth\b|salud de (las )?apps)/.test(t)) {
    return { tool: 'gara_house_health', args: {} };
  }
  if (/(pedidos en cola|que hay pendiente|cola de pedidos|acciones pendientes)/.test(t)) {
    return { tool: 'gara_list_pending', args: {} };
  }
  if (/(reintenta (lo )?pendiente|reintenta (los )?pedidos|reintentar cola)/.test(t)) {
    return { tool: 'gara_retry_pending', args: {} };
  }
  if (/(fiabilidad|modo solo lectura|solo lectura|read only)/.test(t)) {
    return { tool: 'gara_reliability_status', args: {} };
  }
  return null;
}

/** Extrae el nombre/fragmento tras verbos de pausa/quita/reanuda. */
function torrentActionQuery(rawText, folded) {
  let q = String(folded || '')
    .replace(/\b[a-f0-9]{40}\b/gi, ' ')
    .replace(
      /\b(pausa(r)?|para(r)?|reanud[ae]|sigue|contin[uú]a(r)?|despausa|quita(r)?|elimina(r)?|cancela(r)?|borra(r)?|bajando)\b/g,
      ' ',
    )
    .replace(
      /\b(el|la|los|las|ese|esa|este|esta|un|una|torrent|descarga|de|del|y|tambien|archivos|disco|cola|por favor|pf)\b/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
  if (!q) {
    const original = String(rawText || '').trim();
    const hash = original.match(/\b[a-fA-F0-9]{40}\b/)?.[0];
    if (hash) return null;
  }
  return q ? q.slice(0, 120) : null;
}

function inferCarmen(text) {
  const t = foldText(text);
  if (!t) return null;

  const magnetOrTorrent =
    /magnet:\?/i.test(text) || /\.torrent(\s|$|\?)/i.test(text) || /https?:\/\/\S+\.torrent/i.test(text);
  if (magnetOrTorrent || /(descarga(me)? este (magnet|torrent)|añade (este )?magnet|mete (este )?torrent)/.test(t)) {
    const urlMatch =
      String(text).match(/magnet:\?[^\s<>"']+/i) ||
      String(text).match(/https?:\/\/[^\s<>"']+\.torrent(?:\?[^\s<>"']*)?/i);
    return {
      tool: 'carmen_torrent_add',
      args: urlMatch ? { url: urlMatch[0].replace(/[),.;]+$/, '') } : {},
    };
  }
  if (/(web ?ui|utorrent|bittorrent|cliente torrent).{0,40}(lista|ready|activa|conectad)|tienes utorrent|esta (lista|activa) la web ?ui/.test(t)) {
    return { tool: 'carmen_torrent_detect', args: {} };
  }
  if (/(como van las descargas|que torrents|torrents hay|descargas torrent|cola de torrents|que se esta bajando)/.test(t)) {
    if (/lista|que torrents hay|cola/.test(t)) return { tool: 'carmen_torrent_list', args: {} };
    return { tool: 'carmen_torrent_status', args: {} };
  }

  const torrentHash = String(text).match(/\b[a-fA-F0-9]{40}\b/)?.[0]?.toUpperCase() || null;
  const deleteFiles = /(y (los |sus )?archivos|del disco|borra(r)? (tambien )?archivos|eliminar? (con|y) archivos)/.test(t);
  if (
    /(quita(r)?|elimina(r)?|cancela(r)?|borra(r)?).{0,40}(torrent|descarga)/.test(t) ||
    /(torrent|descarga).{0,20}(quita|elimina|cancela|borra)/.test(t)
  ) {
    const query = torrentActionQuery(text, t);
    return {
      tool: 'carmen_torrent_remove',
      args: {
        ...(torrentHash ? { hash: torrentHash } : {}),
        ...(query ? { query, title: query } : {}),
        delete_files: deleteFiles || null,
      },
    };
  }
  if (/(pausa(r)?|para(r)?).{0,40}(torrent|descarga)/.test(t) || /(torrent|descarga).{0,20}(pausa|para)/.test(t)) {
    const query = torrentActionQuery(text, t);
    return {
      tool: 'carmen_torrent_pause',
      args: {
        ...(torrentHash ? { hash: torrentHash } : {}),
        ...(query ? { query, title: query } : {}),
      },
    };
  }
  if (
    /(reanud[ae]|sigue|continua|continua bajando|despausa).{0,40}(torrent|descarga)/.test(t) ||
    /(torrent|descarga).{0,20}(reanud|sigue|continua)/.test(t)
  ) {
    const query = torrentActionQuery(text, t);
    return {
      tool: 'carmen_torrent_resume',
      args: {
        ...(torrentHash ? { hash: torrentHash } : {}),
        ...(query ? { query, title: query } : {}),
      },
    };
  }

  if (/(esta encendido|esta el pc|pc en linea|pc online|carmen.{0,24}conectad|el pc esta|conectad[oa].{0,12}(el )?pc)/.test(t)) {
    return { tool: 'carmen_pc_status', args: {} };
  }
  if (/(que carpetas|carpetas del pc|que ve carmen|que hay en carmen)/.test(t) && !/busca/.test(t)) {
    return { tool: 'carmen_list_folders', args: {} };
  }

  if (isOpenCue(t) && !isCarmenFileQuery(t)) return null;
  if (!isCarmenScope(t)) return null;
  if (!isCarmenFileQuery(t) && !/(ensename|muestrame|abre(me)? ese)/.test(t)) return null;

  const q = carmenSearchQuery(text);
  if (q.length >= 2) return { tool: 'carmen_search', args: { q } };
  return { tool: 'carmen_list_folders', args: {} };
}

function inferEasyout(text) {
  const t = foldText(text);
  if (!t) return null;
  if (isOpenCue(t)) return null;

  if (
    /(cuanto me queda|puedo gastar|como voy de dinero|que me queda|disponible hoy|margen personal)/.test(t) &&
    isQuestion(t)
  ) {
    return { tool: 'easyout_get_available', args: {} };
  }
  if (/(cuanto me queda|puedo gastar|como voy de dinero)/.test(t) && /easyout|dinero|gasto/.test(t)) {
    return { tool: 'easyout_get_available', args: {} };
  }

  const incomeCue = /(ingreso|me han pagado|me ingreso|n[oó]mina|cobr[eé])/.test(t);
  const expenseCue = /(he gastado|gast[eé]|apunta|anota).{0,40}(\d|[€e]uros?)|(\d+[.,]?\d*)\s*€?.{0,20}(de |en |café|cafe|gasolina|super)/.test(
    t,
  );
  const amountMatch =
    t.match(/(\d+[.,]\d{1,2}|\d+)\s*(€|euros?)?/) || t.match(/(?:gastado|gasto|ingreso|pagado)\s+(\d+[.,]?\d*)/);
  if (!amountMatch) {
    if (/(cuanto me queda|puedo gastar hoy)/.test(t)) {
      return { tool: 'easyout_get_available', args: {} };
    }
    return null;
  }
  if (!incomeCue && !expenseCue && !/easyout|disponible/.test(t)) return null;

  const amount = Number(String(amountMatch[1]).replace(',', '.'));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  let description = String(text || '')
    .replace(/(\d+[.,]?\d*)\s*(€|euros?)?/gi, ' ')
    .replace(/(he gastado|gast[eé]|apunta|anota|ingreso|me han pagado|en easyout|en disponible)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (description.length < 2) description = incomeCue ? 'Ingreso' : 'Gasto';

  if (incomeCue) {
    return { tool: 'easyout_add_income', args: { amount, description } };
  }
  return { tool: 'easyout_add_expense', args: { amount, description } };
}

/**
 * Varias acciones compatibles en un solo mensaje (p. ej. comida + emoción).
 * @returns {{ tool: string, args: object }[] | null}
 */
export function inferMixedQuickActions(text, mem, opts = {}) {
  const flags = domainFlags(text);
  const mixed =
    (flags.food && flags.emotion) ||
    (flags.food && flags.water) ||
    (flags.emotion && flags.water);
  if (!mixed) return null;

  const actions = [];
  const allow = { allowMixed: true };
  if (flags.food) {
    const food = inferFoodLog(text, allow);
    if (food) actions.push(food);
  }
  if (flags.emotion) {
    const emotion = inferEmotion(text, allow);
    if (emotion) actions.push(emotion);
  }
  if (flags.water) {
    const water = inferWater(text, allow);
    if (water) actions.push(water);
  }
  return actions.length >= 2 ? actions : null;
}

export function inferLocationNeed(text) {
  const t = typeof text === 'string' && text === foldText(text) ? text : foldText(text);
  return (
    /donde estoy|donde ando|mi ubicacion|activa(r)? (la )?ubicacion|comparte (mi |tu )?ubicacion/.test(t) ||
    /que tiempo hace|el tiempo (hace|hoy)|que clima|el clima|dime el clima|como esta el tiempo|temperatura (afuera|fuera|hoy)|hace (mucho )?calor|hace (mucho )?frio|esta lloviendo|llueve (hoy|ahora)|va a llover/.test(
      t,
    ) ||
    /sitios cerca|cerca de (aqui|mi|mio)|farmacia cerca|restaurantes cerca/.test(t)
  );
}
