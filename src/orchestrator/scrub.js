/** Evita «lo he apuntado» si no hubo escritura real en una app. */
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

export function scrubFalseWriteClaims(reply, actions = []) {
  const text = String(reply || '').trim();
  if (!text) return text;
  const wrote = (actions || []).some((a) => {
    if (a.status !== 'executed' || a.result?.dry_run) return false;
    const tool = String(a.tool || a.toolName || '');
    if (isReadOnlyTool(tool)) return false;
    return Boolean(tool);
  });
  if (wrote) return text;
  const claimsWrite =
    /\b(lo he apuntado|lo apunt[eé]|ya est[aá] (en|apuntad)|registrad[oa]s?( en)?|he anotado|he registrado|he sumado|he apuntado)\b/i.test(
      text,
    );
  if (!claimsWrite) return text;
  const failed = (actions || []).find((a) => a.status === 'error');
  if (failed?.error) return String(failed.error);
  return 'Aún no lo he guardado en iGym. Dime otra vez qué comiste (o elige el alimento en iGym) y lo apunto de verdad.';
}
