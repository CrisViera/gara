import { config } from '../config.js';
import { getAppCatalogEntry } from './catalog.js';

export class LinkError extends Error {
  constructor(message, { code = 'LINK_FAILED', status = 400 } = {}) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function extractToken(data, depth = 0) {
  if (!data || typeof data !== 'object' || depth > 4) return null;
  const candidates = [
    data.token,
    data.access_token,
    data.accessToken,
    data.plainTextToken,
    data.api_token,
  ];
  for (const value of candidates) {
    if (typeof value === 'string' && value.trim().length >= 8) return value.trim();
    if (value && typeof value === 'object') {
      const nested = value.plainTextToken || value.token || value.access_token;
      if (typeof nested === 'string' && nested.trim().length >= 8) return nested.trim();
    }
  }
  for (const key of ['data', 'result', 'payload', 'auth']) {
    const found = extractToken(data[key], depth + 1);
    if (found) return found;
  }
  return null;
}

function extractRemoteUser(data) {
  const raw = data?.user || data?.usuario || data?.data?.user || null;
  if (raw?.data && (raw.data.id != null || raw.data.email)) return raw.data;
  return raw;
}

async function postLogin(appKey, path, body) {
  const app = config.apps[appKey];
  const entry = getAppCatalogEntry(appKey);
  const label = entry?.label || appKey;
  if (!app?.baseUrl) {
    throw new LinkError(`No hay URL configurada para ${appKey}.`, {
      code: 'APP_UNCONFIGURED',
      status: 503,
    });
  }

  const url = `${app.baseUrl.replace(/\/$/, '')}${path}`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Gara-Link': '1',
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    const label = entry?.label || appKey;
    const cause = String(err?.cause?.code || err?.code || err?.message || '');
    if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|fetch failed|AbortError/i.test(cause) || /fetch failed/i.test(String(err?.message || ''))) {
      throw new LinkError(
        `No pude contactar con ${label} (${app.baseUrl}). En el servidor, ${appKey.toUpperCase()}_API_BASE debe ser la URL pública, no localhost.`,
        { code: 'APP_UNREACHABLE', status: 502 },
      );
    }
    throw new LinkError(`No pude contactar con ${label}: comprueba la red o que la app esté en marcha.`, {
      code: 'APP_UNREACHABLE',
      status: 502,
    });
  }

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (typeof data?.raw === 'string' && /<html/i.test(data.raw)) {
    throw new LinkError(`${label} no devolvió JSON. ¿Está arrancada la API de ${label}?`, {
      code: 'APP_BAD_RESPONSE',
      status: 502,
    });
  }

  if (!res.ok) {
    const label = entry?.label || appKey;
    if (res.status === 401 || res.status === 403 || res.status === 422) {
      throw new LinkError(`Usuario o contraseña de ${label} incorrectos.`, {
        code: 'APP_AUTH_FAILED',
        status: 401,
      });
    }
    if (res.status >= 500) {
      throw new LinkError(`${label} no responde ahora. Prueba en un momento.`, {
        code: 'APP_DOWN',
        status: 502,
      });
    }
    const msg =
      data?.message ||
      data?.error ||
      (Array.isArray(data?.errors?.email) ? data.errors.email[0] : null) ||
      `${label} rechazó el acceso.`;
    throw new LinkError(String(msg), { code: 'APP_AUTH_FAILED', status: 401 });
  }

  let token = extractToken(data);
  if (!token) {
    const headerTok = String(res.headers?.get?.('authorization') || '')
      .replace(/^Bearer\s+/i, '')
      .trim();
    if (headerTok.length >= 8 && headerTok !== 'cookie-auth') token = headerTok;
  }

  const remote = extractRemoteUser(data);
  if (!token) {
    token = await reuseEnvTokenIfSameUser(appKey, remote, body);
  }
  if (!token) {
    throw new LinkError(
      `${label} inició sesión con cookie y no emitió token de API. Hay que actualizar el backend de ${label} en el servidor.`,
      { code: 'NO_TOKEN', status: 502 },
    );
  }

  return { data, token, remote };
}

async function reuseEnvTokenIfSameUser(appKey, remote, loginBody) {
  const app = config.apps[appKey];
  const envToken = app?.token;
  if (!envToken || !app?.baseUrl) return null;

  const email = String(remote?.email || loginBody?.email || '')
    .trim()
    .toLowerCase();
  if (!email.includes('@')) return null;

  try {
    const res = await fetch(`${app.baseUrl.replace(/\/$/, '')}/user`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${envToken}`,
      },
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    const got = String(data?.email || data?.data?.email || data?.user?.email || '')
      .trim()
      .toLowerCase();
    if (got && got === email) return envToken;
  } catch {
    return null;
  }
  return null;
}

async function linkCarmenAccount(credentials) {
  const app = config.apps.carmen;
  if (!app?.baseUrl) {
    throw new LinkError('No hay URL configurada para Carmen.', {
      code: 'APP_UNCONFIGURED',
      status: 503,
    });
  }

  const pin = String(credentials?.identifier || credentials?.pin || credentials?.password || '')
    .replace(/\D/g, '')
    .slice(0, 6);
  if (!/^\d{6}$/.test(pin)) {
    throw new LinkError('Carmen se vincula con el código de 6 dígitos del PC.', {
      code: 'MISSING_CREDENTIALS',
      status: 400,
    });
  }

  const url = `${app.baseUrl.replace(/\/$/, '')}/pair`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Gara-Link': '1',
      },
      body: JSON.stringify({ pin, name: 'Gara' }),
    });
  } catch (err) {
    const cause = String(err?.cause?.code || err?.code || err?.message || '');
    if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|fetch failed|AbortError/i.test(cause)) {
      throw new LinkError(
        `No pude contactar con Carmen (${app.baseUrl}). En el servidor, CARMEN_API_BASE debe ser la URL pública, no localhost.`,
        { code: 'APP_UNREACHABLE', status: 502 },
      );
    }
    throw new LinkError('No pude contactar con Carmen: comprueba la red o que el hub esté en marcha.', {
      code: 'APP_UNREACHABLE',
      status: 502,
    });
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new LinkError(String(data?.error || 'Ese código no vale o ya caducó.'), {
      code: 'APP_AUTH_FAILED',
      status: 401,
    });
  }

  const token = extractToken(data);
  if (!token) {
    throw new LinkError('Carmen no devolvió un token de sesión.', {
      code: 'NO_TOKEN',
      status: 502,
    });
  }

  return {
    token,
    remoteUserId: null,
    remoteEmail: null,
    remoteLabel: 'PC',
    familiaId: null,
    role: null,
  };
}

export async function linkAppAccount(appKey, credentials) {
  const entry = getAppCatalogEntry(appKey);
  if (!entry) {
    throw new LinkError('App desconocida.', { code: 'UNKNOWN_APP', status: 404 });
  }

  if (appKey === 'carmen' || entry.identifierField === 'pin') {
    return linkCarmenAccount(credentials);
  }

  const identifier = String(credentials?.identifier || credentials?.email || credentials?.usuario || '').trim();
  const password = String(credentials?.password || '');
  if (!identifier || !password) {
    throw new LinkError('Faltan usuario/email o contraseña de esa app.', {
      code: 'MISSING_CREDENTIALS',
      status: 400,
    });
  }

  const body =
    entry.identifierField === 'usuario'
      ? { usuario: identifier, password }
      : { email: identifier, password };

  const { data, token, remote } = await postLogin(appKey, entry.loginPath, body);

  let role = remote?.role || data?.user?.role || data?.role || null;
  if (appKey === 'questly' && token) {
    const app = config.apps[appKey];
    try {
      const meRes = await fetch(`${app.baseUrl.replace(/\/$/, '')}/auth/me`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      });
      if (meRes.ok) {
        const me = await meRes.json().catch(() => ({}));
        role = me?.role || me?.user?.role || me?.data?.role || role;
      }
    } catch {
      /* role opcional */
    }
  }

  const remoteEmail =
    remote?.email || (entry.identifierField === 'email' ? identifier : null);
  const remoteLabel =
    remote?.name || remote?.nombre || remote?.usuario || identifier;
  const familiaId =
    credentials?.familiaId ||
    data?.familia_activa_id ||
    data?.familiaId ||
    data?.familias?.[0]?.id ||
    null;

  return {
    token,
    remoteUserId: remote?.id ?? null,
    remoteEmail,
    remoteLabel,
    familiaId,
    role,
  };
}
