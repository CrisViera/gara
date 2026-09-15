/** Capacidades de usuario Gara (persistidas en identity.json). */
export const CAPABILITIES = {
  ANALYTICS: 'analytics',
  ANALYTICS_PRODUCT: 'analytics:product',
  ANALYTICS_OPS: 'analytics:ops',
  ANALYTICS_USERS: 'analytics:users',
  CROWDSEC: 'crowdsec',
  OPENAI: 'openai',
};

export function normalizeCapabilities(raw) {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map((c) => String(c || '').trim()).filter(Boolean))];
}

export function userHasCapability(user, capability) {
  if (!user || !capability) return false;
  const caps = normalizeCapabilities(user.capabilities);
  if (caps.includes(CAPABILITIES.ANALYTICS)) return true;
  return caps.includes(String(capability));
}

export function userHasOpenaiSpend(user) {
  if (!user) return false;
  if (userHasCapability(user, CAPABILITIES.OPENAI)) return true;
  const caps = normalizeCapabilities(user.capabilities);
  return caps.includes(CAPABILITIES.ANALYTICS_OPS);
}

export function userHasCrowdsec(user) {
  if (!user) return false;
  if (userHasCapability(user, CAPABILITIES.CROWDSEC)) return true;
  const caps = normalizeCapabilities(user.capabilities);
  return caps.includes(CAPABILITIES.ANALYTICS_OPS);
}

export function userHasAnyAnalytics(user) {
  if (!user) return false;
  const caps = normalizeCapabilities(user.capabilities);
  if (caps.includes(CAPABILITIES.ANALYTICS)) return true;
  return caps.some((c) => c.startsWith('analytics:'));
}

const SECTION_CAPS = {
  overview: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_PRODUCT],
  apps: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_PRODUCT],
  media: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_PRODUCT],
  product: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_PRODUCT],
  ops: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_OPS],
  users: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_USERS],
};

export function canAccessAnalyticsSection(user, section) {
  if (!user) return false;
  const caps = normalizeCapabilities(user.capabilities);
  if (caps.includes(CAPABILITIES.ANALYTICS)) return true;
  const allowed = SECTION_CAPS[section] || [];
  return allowed.some((c) => caps.includes(c));
}
