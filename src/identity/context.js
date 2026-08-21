import { AsyncLocalStorage } from 'node:async_hooks';
import { getDecryptedLinks } from './store.js';

/** Contexto de la sesión Gara en el request actual (usuario + vínculos descifrados). */
export const identityAls = new AsyncLocalStorage();

export function getIdentity() {
  return identityAls.getStore() || null;
}

export function enterIdentity(store) {
  identityAls.enterWith(store);
}

export function clearIdentity() {
  identityAls.enterWith(null);
}

/** Enlaza el store a toda la cadena de awaits (tools, Groq, fetch). */
export function runWithIdentity(store, fn) {
  return identityAls.run(store, fn);
}

/** Recarga tokens desde disco y los fusiona; no borra tokens ya presentes en memoria. */
export function refreshIdentityLinks() {
  const identity = identityAls.getStore();
  if (!identity?.user?.id) return identity || null;
  const fresh = getDecryptedLinks(identity.user.id);
  identity.links = { ...(identity.links || {}) };
  for (const [app, link] of Object.entries(fresh)) {
    if (link?.token) identity.links[app] = link;
  }
  return identity;
}
