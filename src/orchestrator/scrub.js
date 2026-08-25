/** Evita «lo he apuntado» / «Listo.» si no hubo escritura real en una app. */
export function isReadOnlyTool(toolName) {
  const tool = String(toolName || '');
  if (!tool) return true;
  if (tool === 'ask_clarification' || tool === 'request_location' || tool === 'open_app' || tool === 'undo') {
    return true;
  }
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

  const wrote = (actions || []).some((a) => {
    if (a.status !== 'executed' || a.result?.dry_run) return false;
    const tool = String(a.tool || a.toolName || '');
    if (isReadOnlyTool(tool)) return false;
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
