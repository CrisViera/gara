export function normalizeCapabilities(raw) {
  if (!Array.isArray(raw)) return []
  return [...new Set(raw.map((c) => String(c || '').trim()).filter(Boolean))]
}

export const CAPABILITIES = {
  ANALYTICS: 'analytics',
  ANALYTICS_PRODUCT: 'analytics:product',
  ANALYTICS_OPS: 'analytics:ops',
  ANALYTICS_USERS: 'analytics:users',
  CROWDSEC: 'crowdsec',
  OPENAI: 'openai',
}

export const DEFAULT_OPS_EMAILS = ['cristianvieracruz@gmail.com']

function opsFlag(user, key) {
  const flag = user?.ops?.[key]
  if (typeof flag === 'boolean') return flag
  const email = String(user?.email || '').trim().toLowerCase()
  return DEFAULT_OPS_EMAILS.includes(email)
}

export function isOpsOwner(user) {
  return opsFlag(user, 'crowdsec') || opsFlag(user, 'openai')
}

export function userHasCapability(user, capability) {
  if (!user || !capability) return false
  const caps = normalizeCapabilities(user.capabilities)
  if (caps.includes(CAPABILITIES.ANALYTICS)) return true
  return caps.includes(String(capability))
}

export function userHasOpenaiSpend(user) {
  return opsFlag(user, 'openai')
}

export function userHasCrowdsec(user) {
  return opsFlag(user, 'crowdsec')
}

export function userHasAnyAnalytics(user) {
  if (!user) return false
  const caps = normalizeCapabilities(user.capabilities)
  if (caps.includes(CAPABILITIES.ANALYTICS)) return true
  return caps.some((c) => c.startsWith('analytics:'))
}

const SECTION_CAPS = {
  overview: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_PRODUCT],
  apps: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_PRODUCT],
  media: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_PRODUCT],
  product: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_PRODUCT],
  ops: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_OPS],
  users: [CAPABILITIES.ANALYTICS, CAPABILITIES.ANALYTICS_USERS],
}

export function canAccessAnalyticsSection(user, section) {
  if (!user) return false
  const caps = normalizeCapabilities(user.capabilities)
  if (caps.includes(CAPABILITIES.ANALYTICS)) return true
  const allowed = SECTION_CAPS[section] || []
  return allowed.some((c) => caps.includes(c))
}
