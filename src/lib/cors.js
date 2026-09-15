const HOUSE_HOST = /(^|\.)cristianvieracruz\.es$/i

export function extrasFromEnv(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

export function isHouseOrigin(origin, extra = []) {
  if (!origin) return true
  const value = String(origin).trim()
  if (!value) return true
  if (extra.includes(value)) return true
  let url
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  const host = url.hostname
  if (host === 'localhost' || host === '127.0.0.1') return true
  if (HOUSE_HOST.test(host)) return url.protocol === 'https:'
  return false
}

export function corsOriginDelegate(rawExtra) {
  const extra = extrasFromEnv(rawExtra)
  return function originCheck(origin, cb) {
    cb(null, isHouseOrigin(origin, extra))
  }
}
