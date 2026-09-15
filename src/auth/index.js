import { config } from '../config.js';
import { getAppCatalogEntry } from '../identity/catalog.js';
import { getIdentity, refreshIdentityLinks } from '../identity/context.js';

function sessionLink(appKey) {
  const identity = refreshIdentityLinks() || getIdentity();
  return { identity, link: identity?.links?.[appKey] || null };
}

export class AppNotLinkedError extends Error {
  constructor(appKey) {
    const entry = getAppCatalogEntry(appKey);
    const label = entry?.label || appKey;
    super(`${label} no está vinculada a esta cuenta de Gara.`);
    this.code = 'APP_NOT_LINKED';
    this.appKey = appKey;
    this.appLabel = label;
  }
}

/**
 * Cabeceras de autenticación por app destino.
 * Con sesión de Gara: solo el token vinculado de ese usuario.
 * Sin sesión (tests/scripts): token global de .env.
 */
export function getAppAuthHeaders(appKey) {
  const app = config.apps[appKey];
  if (!app) {
    throw new Error(`App desconocida: ${appKey}`);
  }

  const { identity, link } = sessionLink(appKey);
  const token = identity?.user ? link?.token || '' : app.token;

  /** @type {Record<string, string>} */
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (appKey === 'quefalta') {
    if (app.apiKey) {
      headers['X-API-Key'] = app.apiKey;
    }
    const familiaId = identity?.user
      ? link?.familiaId || ''
      : app.familiaId;
    if (familiaId) {
      headers['X-Familia-Id'] = String(familiaId);
    }
  }

  return headers;
}

export function assertAppConfigured(appKey, { requireToken = true } = {}) {
  const app = config.apps[appKey];
  if (!app?.baseUrl) {
    throw new Error(`Falta base URL para ${appKey}`);
  }
  if (!requireToken || config.dryRun) return;

  const { identity, link } = sessionLink(appKey);

  if (identity?.user) {
    if (link?.token) return;
    throw new AppNotLinkedError(appKey);
  }

  if (app.token) return;
  throw new Error(`Falta token de autenticación para ${appKey} (vincula la app o configura *_TOKEN en .env)`);
}

/**
 * Middleware: protege la API de Gara si GARA_API_KEY está definida.
 */
export function requireGaraApiKey(req, res, next) {
  if (!config.garaApiKey) {
    return next();
  }

  const key = req.headers['x-gara-key'];
  if (key === config.garaApiKey) {
    return next();
  }

  return res.status(401).json({ error: 'No autorizado. Proporciona un X-Gara-Key válido.' });
}

export function authStatus() {
  const identity = getIdentity();
  const linked = identity?.links || {};
  return {
    garaApiKeyConfigured: Boolean(config.garaApiKey),
    user: identity?.user || null,
    mindra: Boolean(linked.mindra?.token || config.apps.mindra.token),
    igym: Boolean(linked.igym?.token || config.apps.igym.token),
    quefalta: Boolean(linked.quefalta?.token || config.apps.quefalta.token),
    quefaltaApiKey: Boolean(config.apps.quefalta.apiKey),
    quefaltaFamilia: Boolean(linked.quefalta?.familiaId || config.apps.quefalta.familiaId),
    musametrica: Boolean(linked.musametrica?.token || config.apps.musametrica.token),
    questly: Boolean(linked.questly?.token || config.apps.questly.token),
    fck: Boolean(linked.fck?.token || config.apps.fck.token),
    easyout: Boolean(linked.easyout?.token || config.apps.easyout.token),
    carmen: Boolean(linked.carmen?.token || config.apps.carmen.token),
    linked: {
      mindra: Boolean(linked.mindra?.token),
      igym: Boolean(linked.igym?.token),
      quefalta: Boolean(linked.quefalta?.token),
      musametrica: Boolean(linked.musametrica?.token),
      questly: Boolean(linked.questly?.token),
      fck: Boolean(linked.fck?.token),
      easyout: Boolean(linked.easyout?.token),
      carmen: Boolean(linked.carmen?.token),
    },
  };
}
