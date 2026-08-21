const apiKey = import.meta.env.VITE_GARA_API_KEY || ''
const SESSION_KEY = 'gara.session'

export function getSessionToken() {
  try {
    return localStorage.getItem(SESSION_KEY) || ''
  } catch {
    return ''
  }
}

export function setSessionToken(token) {
  if (!token) localStorage.removeItem(SESSION_KEY)
  else localStorage.setItem(SESSION_KEY, token)
}

function headers() {
  /** @type {Record<string, string>} */
  const h = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  }
  if (apiKey) {
    h['X-Gara-Key'] = apiKey
  }
  const session = getSessionToken()
  if (session) {
    h.Authorization = `Bearer ${session}`
  }
  return h
}

async function request(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || `Error ${res.status}`)
    err.status = res.status
    err.code = data.code
    throw err
  }
  return data
}

export async function registerAccount(payload) {
  const data = await request('/api/auth/register', { method: 'POST', body: payload })
  setSessionToken(data.token)
  return data
}

export async function loginAccount(payload) {
  const data = await request('/api/auth/login', { method: 'POST', body: payload })
  setSessionToken(data.token)
  return data
}

export async function fetchMe() {
  return request('/api/auth/me')
}

export async function logoutAccount() {
  try {
    await request('/api/auth/logout', { method: 'POST' })
  } catch {
    /* ignore */
  }
  setSessionToken('')
}

export async function fetchAuthApps() {
  return request('/api/auth/apps')
}

export async function linkApp(appKey, payload) {
  return request(`/api/auth/link/${appKey}`, { method: 'POST', body: payload })
}

export async function unlinkApp(appKey) {
  return request(`/api/auth/link/${appKey}`, { method: 'DELETE' })
}

/**
 * @param {{ message: string, history?: object[], pending?: object|null }} body
 */
export async function sendChat(body) {
  return request('/api/chat', { method: 'POST', body })
}

export function collectOpens(payload) {
  if (Array.isArray(payload?.opens) && payload.opens.length) return payload.opens
  return (payload?.actions || [])
    .filter((a) => a.status === 'executed' && a.result?.type === 'open_app' && a.result?.url)
    .map((a) => ({
      app: a.result.app,
      label: a.result.label,
      url: a.result.url,
    }))
}

export function tryOpenApps(opens) {
  const first = (opens || [])[0]
  if (!first?.url) return false
  try {
    const w = window.open(first.url, '_blank', 'noopener,noreferrer')
    return Boolean(w)
  } catch {
    return false
  }
}
