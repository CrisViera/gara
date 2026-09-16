import { getIdentity } from './context.js';
import {
  markLinkStale,
  clearLinkStale,
  getLinkCredential,
  upsertLink,
  listStaleLinks,
} from './store.js';
import { linkAppAccount } from './linkers.js';
import { boolEnv } from '../reliability/util.js';

export function storeCredentialsEnabled() {
  return boolEnv('GARA_STORE_APP_CREDENTIALS', false);
}

/**
 * Intenta renovar el token de una app con credenciales guardadas (opt-in).
 * Si no hay vault o falla, marca el vínculo como needsRelink.
 */
export async function tryRefreshAppLink(appKey, { userId } = {}) {
  const uid = userId || getIdentity()?.user?.id;
  if (!uid || !appKey) return { ok: false, reason: 'no_user' };

  const cred = getLinkCredential(uid, appKey);
  if (!cred?.identifier || !cred?.password) {
    markLinkStale(uid, appKey, 'Token caducado o rechazado. Vuelve a vincular la app.');
    return { ok: false, reason: 'needs_relink', needsRelink: true };
  }

  try {
    const linked = await linkAppAccount(appKey, {
      identifier: cred.identifier,
      password: cred.password,
      email: cred.identifier,
      pin: cred.password,
    });
    upsertLink(uid, appKey, {
      ...linked,
      credential: storeCredentialsEnabled() ? cred : null,
    });
    clearLinkStale(uid, appKey);
    return { ok: true, refreshed: true };
  } catch (err) {
    markLinkStale(uid, appKey, err.message || 'No pude renovar el vínculo');
    return { ok: false, reason: 'refresh_failed', error: err.message, needsRelink: true };
  }
}

export function staleLinksForUser(userId) {
  return listStaleLinks(userId);
}
