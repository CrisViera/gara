/** Evita «lo he apuntado» si no hubo escritura real en una app. */
export function scrubFalseWriteClaims(reply, actions = []) {
  const text = String(reply || '').trim();
  if (!text) return text;
  const wrote = (actions || []).some(
    (a) =>
      a.status === 'executed' &&
      !a.result?.dry_run &&
      a.tool !== 'ask_clarification' &&
      a.tool !== 'request_location' &&
      a.tool !== 'open_app' &&
      a.tool !== 'igym_get_nutricion_hoy' &&
      a.tool !== 'igym_list_workout' &&
      a.tool !== 'mindra_list_emotions' &&
      !String(a.tool || '').includes('_list_') &&
      !String(a.tool || '').includes('_get_'),
  );
  if (wrote) return text;
  const claimsWrite =
    /\b(lo he apuntado|lo apunt[eé]|ya est[aá] (en|apuntad)|registrad[oa] en|he anotado|he registrado|he sumado)\b/i.test(
      text,
    );
  if (!claimsWrite) return text;
  const failed = (actions || []).find((a) => a.status === 'error');
  if (failed?.error) return String(failed.error);
  return 'Aún no lo he guardado en iGym. Dime otra vez qué comiste (o elige el alimento en iGym) y lo apunto de verdad.';
}
