import { config } from '../config.js';
import { getAppCatalogEntry, normalizeScreen } from './catalog.js';

export function resolveLaunch(appKey, screen, extra = {}) {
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

  let path = entry.screens?.home || '/';
  if (appKey === 'fck') {
    const subjectId = extra.subject_id || extra.subjectId;
    const examId = extra.exam_id || extra.examId;
    if (subjectId && examId) {
      path = `/dashboard/subjects/${subjectId}/exams/${examId}`;
    } else if (subjectId) {
      path = `/dashboard/subjects/${subjectId}`;
    } else {
      const screenKey = normalizeScreen(appKey, screen);
      path = entry.screens?.[screenKey] || entry.screens?.home || '/dashboard';
    }
  } else {
    const screenKey = normalizeScreen(appKey, screen);
    path = entry.screens?.[screenKey] || entry.screens?.home || '/';
  }

  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;

  return {
    type: 'open_app',
    app: appKey,
    label: entry.label,
    screen: normalizeScreen(appKey, screen),
    url,
    mensaje: `Abriendo ${entry.label}.`,
  };
}
