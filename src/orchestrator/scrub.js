/** Evita «lo he apuntado» / «Listo.» si no hubo escritura real en una app. */
export function isReadOnlyTool(toolName) {
  const tool = String(toolName || '');
  if (!tool) return true;
  if (tool === 'ask_clarification' || tool === 'open_app' || tool === 'request_location' || tool === 'undo') {
    return true;
  }
  if (String(tool).startsWith('carmen_')) {
    if (/torrent_add|torrent_pause|torrent_resume|torrent_remove/.test(tool)) return false;
    return true;
  }
  if (tool === 'gara_house_health' || tool === 'gara_list_pending' || tool === 'gara_reliability_status') {
    return true;
  }
  if (tool === 'crowdsec_status' || tool === 'crowdsec_lookup' || tool === 'openai_costs') return true;
  if (tool === 'device_status' || tool === 'device_list_commands') return true;
  // Lecturas: get/query/list_* — no add_to_list / remove_from_list
  if (/(^|_)(get|query)_/.test(tool) || /_(get|query)_/.test(tool)) return true;
  if (/(^|_)list_/.test(tool)) return true;
  if (/_hoy$/.test(tool)) return true;
  return false;
}

function appLabelFromTool(tool = '') {
  const app = String(tool || '').split('_')[0];
  if (app === 'mindra') return 'Mindra';
  if (app === 'igym') return 'iGym';
  if (app === 'quefalta') return 'QueFalta';
  if (app === 'questly') return 'Questly';
  if (app === 'musametrica') return 'MusaMetrica';
  if (app === 'mediatools') return 'Media Tools';
  if (app === 'fck') return 'FCK';
  if (app === 'easyout') return 'Easyout';
  if (app === 'carmen') return 'Carmen';
  if (app === 'crowdsec') return 'CrowdSec';
  if (app === 'openai') return 'OpenAI';
  return 'la app';
}

function honestFailure(actions = [], { kind = 'write' } = {}) {
  const failed = (actions || []).find((a) => a.status === 'error');
  if (failed?.error) return String(failed.error);
  const touched = (actions || [])
    .map((a) => String(a.tool || a.toolName || ''))
    .find(Boolean);
  if (kind === 'delete') {
    return `No he podido borrarlo en ${appLabelFromTool(touched)}. Prefiero decírtelo claro antes que confirmarte un borrado que no ocurrió.`;
  }
  return `No he podido guardarlo en ${appLabelFromTool(touched)}. Prefiero decírtelo claro antes que confirmarte algo que no quedó registrado.`;
}

function successfulReadMessages(actions = []) {
  return (actions || [])
    .filter((a) => {
      if (a.status !== 'executed' || a.result?.dry_run) return false;
      const tool = String(a.tool || a.toolName || '');
      return isReadOnlyTool(tool) && a.result?.mensaje;
    })
    .map((a) => String(a.result.mensaje).trim())
    .filter(Boolean);
}

/** Afirmaciones de escritura en 1ª persona — no «emociones registradas» en una consulta. */
function claimsWrite(text) {
  return /\b(lo he apuntado|lo apunt[eé]|ya est[aá] (en|apuntad)|he anotado|he registrado|he sumado|he apuntado|he a[nñ]adido|he metido|he creado|he guardado|queda(n)? guardad|lo he guardado|nota creada|he eliminado|he borrado|he quitado|he limpiado|ya (est[aá]n?|quedan?) (eliminad|borrad|quitad)|lo (elimin[eé]|borr[eé])|he marcado|he completado|he canjeado|he cerrado|he aprobado|he terminado)\b/i.test(
    String(text || ''),
  );
}

/** Respuestas vacías o de cierre falso cuando no hubo ninguna acción. */
export function scrubEmptySuccess(reply, actions = []) {
  const text = String(reply || '').trim();
  const list = actions || [];
  const hasAction = list.some((a) => {
    const tool = String(a.tool || a.toolName || '');
    return Boolean(tool) && ['executed', 'pending_confirmation', 'needs_context', 'error', 'blocked'].includes(a.status);
  });
  if (hasAction) return text || null;

  const emptyOrFake =
    !text ||
    /^(listo\.?|hecho\.?|ok\.?|vale\.?|perfecto\.?|de acuerdo\.?|entendido\.?)$/i.test(text);
  if (!emptyOrFake) return text;
  return 'Dime qué quieres hacer y lo gestiono en tus apps. Si era guardar algo, dímelo otra vez y lo apunto de verdad.';
}

export function scrubFalseWriteClaims(reply, actions = []) {
  const text = String(reply || '').trim();
  if (!text) return scrubEmptySuccess(text, actions) || text;

  const pendingDevice = (actions || []).find((a) => a.status === 'executed' && a.result?.pending_device);
  if (pendingDevice) {
    const claimedDone =
      /\b(ya (est[aá]|qued[oó]) (creado|puesto|en el iphone)|he creado .{0,40}(iphone|m[oó]vil|tel[eé]fono)|listo,? (ya )?est[aá] en (tu |el )?(iphone|m[oó]vil))\b/i.test(
        text,
      );
    if (claimedDone) {
      return String(pendingDevice.result?.mensaje || '').trim() || text;
    }
  }

  const wrote = (actions || []).some((a) => {
    if (a.status !== 'executed' || a.result?.dry_run) return false;
    const tool = String(a.tool || a.toolName || '');
    if (isReadOnlyTool(tool)) return false;
    if (a.result?.pending_device) return false;
    return Boolean(tool);
  });
  if (wrote) return text;

  if (claimsWrite(text)) {
    const readMsgs = successfulReadMessages(actions);
    // Consulta OK: no digas «no he podido guardarlo»; usa el mensaje de la tool.
    if (readMsgs.length) return readMsgs.join('\n');
    const deleteClaim =
      /\b(he eliminado|he borrado|he quitado|he limpiado|ya (est[aá]n?|quedan?) (eliminad|borrad|quitad)|lo (elimin[eé]|borr[eé]))\b/i.test(
        text,
      );
    return honestFailure(actions, { kind: deleteClaim ? 'delete' : 'write' });
  }

  return scrubEmptySuccess(text, actions) || text;
}

function levenshtein(a, b) {
  const s = String(a || '');
  const t = String(b || '');
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  const rows = Array.from({ length: s.length + 1 }, (_, i) => {
    const row = new Array(t.length + 1);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= t.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= s.length; i += 1) {
    for (let j = 1; j <= t.length; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
    }
  }
  return rows[s.length][t.length];
}

function nameEditBudget(name) {
  const n = String(name || '').length;
  if (n >= 8) return 2;
  if (n >= 5) return 1;
  return 0;
}

/**
 * Corrige deformaciones del nombre del usuario (p. ej. Criscrian → Cristhian).
 * Solo toca tokens casi iguales al nombre real; no inventa otro.
 */
export function scrubUserName(reply, userName) {
  const name = String(userName || '').trim();
  const text = String(reply || '');
  if (!name || name.length < 3 || !text) return text;

  const lowerName = name.toLowerCase();
  const nameChars = new Set(lowerName);
  const budget = nameEditBudget(name);
  if (budget <= 0) return text;

  return text.replace(/\p{L}[\p{L}'’-]*/gu, (token) => {
    const raw = String(token);
    const lower = raw.toLowerCase();
    if (lower === lowerName) {
      if (raw === raw.toUpperCase() && raw.length > 1) return name.toUpperCase();
      if (raw[0] === raw[0].toUpperCase()) return name;
      return name.toLowerCase();
    }
    if (Math.abs(lower.length - lowerName.length) > budget) return raw;
    const dist = levenshtein(lower, lowerName);
    if (dist <= 0 || dist > budget) return raw;
    // Evita «Cristiano» → «Cristhian»: no admitir letras ajenas al nombre real.
    let foreign = 0;
    for (const ch of lower) {
      if (!nameChars.has(ch)) foreign += 1;
    }
    if (foreign > 0) return raw;
    if (raw[0] === raw[0].toUpperCase()) return name;
    return name.toLowerCase();
  });
}

/**
 * Si la tool de lectura ya trajo un listado en líneas, úsalo siempre:
 * el modelo suele meter «-», «=» o ** crudos y estropear la jerarquía.
 */
export function preferStructuredRead(reply, actions = []) {
  const reads = successfulReadMessages(actions).filter((m) => m.includes('\n'));
  if (!reads.length) return String(reply || '').trim();
  return reads.join('\n\n');
}

/** Pipeline final de respuesta hablada. */
export function scrubFinalReply(reply, actions = [], userName = '') {
  let text = scrubFalseWriteClaims(reply, actions);
  text = preferStructuredRead(text, actions);
  text = scrubUserName(text, userName);
  return text;
}
