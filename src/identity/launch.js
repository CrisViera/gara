import { config } from '../config.js';
import { getAppCatalogEntry, normalizeScreen } from './catalog.js';

export function resolveLaunch(appKey, screen) {
  const entry = getAppCatalogEntry(appKey);
  if (!entry) {
    const err = new Error('App desconocida.');
    err.code = 'UNKNOWN_APP';
    throw err;
  }

  const base = String(config.apps[appKey]?.appUrl || entry.defaultAppUrl || '').replace(/\/$/, '');
  if (!base) {
    const err = new Error(`No hay URL para abrir ${entry.label}.`);
    err.code = 'NO_APP_URL';
    throw err;
  }

  const screenKey = normalizeScreen(appKey, screen);
  const path = entry.screens?.[screenKey] || entry.screens?.home || '/';
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;

  return {
    type: 'open_app',
    app: appKey,
    label: entry.label,
    screen: screenKey,
    url,
    mensaje: `Abriendo ${entry.label}.`,
  };
}
