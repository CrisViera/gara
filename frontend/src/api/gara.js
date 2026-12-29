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

async function request(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch(path, {
    method,
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
    signal,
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
 * @param {{ message: string, history?: object[], pending?: object|null, lastWrite?: object|null }} body
 */
export async function sendChat(body) {
  return request('/api/chat', { method: 'POST', body })
}

export async function fetchGreeting() {
  return request('/api/greeting')
}

export async function fetchChatTitle(messages) {
  return request('/api/chat/title', { method: 'POST', body: { messages } })
}

export async function undoRemoteAction(action) {
  return request('/api/undo', { method: 'POST', body: { action } })
}

export async function fetchMemory() {
  return request('/api/memory')
}

export async function saveMemory(memory) {
  return request('/api/memory', { method: 'PUT', body: { memory } })
}

export async function transcribeAudio(blob, { context = [] } = {}) {
  const audio = await blobToBase64(blob)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 28000)
  try {
    return await request('/api/voice/transcribe', {
      method: 'POST',
      body: { audio, mime: blob.type || 'audio/webm', context },
      signal: ctrl.signal,
    })
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('La transcripción tardó demasiado')
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchNeuralVoices() {
  const data = await request('/api/voice/voices')
  return Array.isArray(data?.voices) ? data.voices : []
}

export async function synthesizeSpeech(text, { voice, rate, pitch } = {}) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15000)
  try {
    return await request('/api/voice/speak', {
      method: 'POST',
      body: { text, voice, rate, pitch },
      signal: ctrl.signal,
    })
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('La síntesis de voz tardó demasiado')
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result || '')
      const i = dataUrl.indexOf(',')
      resolve(i >= 0 ? dataUrl.slice(i + 1) : dataUrl)
    }
    reader.onerror = () => reject(new Error('No pude leer el audio'))
    reader.readAsDataURL(blob)
  })
}

export async function fetchConversationsRemote() {
  return request('/api/conversations')
}

export async function saveConversationsRemote(conversations) {
  return request('/api/conversations', { method: 'PUT', body: { conversations } })
}

export async function fetchReminders() {
  return request('/api/reminders')
}

export async function markReminderFired(id) {
  return request(`/api/reminders/${id}/fired`, { method: 'POST' })
}

export async function fetchBriefingToday() {
  return request('/api/briefing/today')
}

export async function fetchPendingNotifications() {
  return request('/api/notifications/pending')
}

export async function ackNotification(id) {
  return request(`/api/notifications/${id}/ack`, { method: 'POST' })
}

export async function fetchPushPublicKey() {
  return request('/api/push/vapid-public-key')
}

export async function savePushSubscription(subscription) {
  return request('/api/push/subscribe', { method: 'POST', body: { subscription } })
}

export async function clearPushSubscription() {
  return request('/api/push/subscribe', { method: 'DELETE' })
}

export async function fetchDevices() {
  return request('/api/devices')
}

export async function createDevicePairCode(payload = {}) {
  return request('/api/devices/pair-code', { method: 'POST', body: payload })
}

export async function revokeDevice(id) {
  return request(`/api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function exportAccount() {
  return request('/api/me/export')
}

export async function deleteAccount() {
  const data = await request('/api/auth/account', { method: 'DELETE' })
  setSessionToken('')
  return data
}

function parseSseBlock(block) {
  let type = 'message'
  const dataLines = []
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith(':')) continue
    if (line.startsWith('event:')) type = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart())
  }
  if (!dataLines.length) return null
  try {
    return { type, ...JSON.parse(dataLines.join('\n')) }
  } catch {
    return { type, raw: dataLines.join('\n') }
  }
}

function consumeSse(buf, onEvent) {
  const parts = buf.split(/\r?\n\r?\n/)
  const rest = parts.pop() || ''
  let donePayload = null
  for (const block of parts) {
    const event = parseSseBlock(block.trim())
    if (!event) continue
    onEvent?.(event)
    if (event.type === 'done') donePayload = event.result || event
    if (event.type === 'error') {
      throw new Error(event.message || 'Error en el stream')
    }
  }
  return { rest, donePayload }
}

/**
 * POST /api/chat/stream — callbacks: phase, token, action, done, error
 */
export async function sendChatStream(body, { onEvent, signal } = {}) {
  const timeoutMs = 70000
  const ctrl = new AbortController()
  const onAbort = () => ctrl.abort()
  signal?.addEventListener?.('abort', onAbort, { once: true })
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)

  try {
    const res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: { ...headers(), Accept: 'text/event-stream' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      const status = res.status
      let message = data.error || `Error ${status}`
      if (status === 413 || status === 403) {
        message =
          data.error ||
          'La foto es demasiado grande para el servidor. Adjúntala de nuevo (la comprimimos al elegirla).'
      }
      const err = new Error(message)
      err.status = status
      throw err
    }
    if (!res.body) {
      throw new Error('Este navegador no puede leer la respuesta en streaming')
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    let donePayload = null

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const consumed = consumeSse(buf, onEvent)
      buf = consumed.rest
      if (consumed.donePayload) donePayload = consumed.donePayload
    }
    buf += decoder.decode()
    if (buf.trim()) {
      const consumed = consumeSse(`${buf}\n\n`, onEvent)
      if (consumed.donePayload) donePayload = consumed.donePayload
    }
    return donePayload
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', onAbort)
  }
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

export async function fetchMediaCapabilities() {
  return request('/api/media/capabilities')
}

export async function fetchAnalyticsDashboard(days = 30) {
  return request(`/api/analytics/dashboard?days=${days}`)
}

export async function fetchOpsStatus() {
  return request('/api/ops/status')
}

export async function fetchCrowdsecDashboard() {
  return request('/api/crowdsec/dashboard')
}

export async function fetchHostMetrics() {
  return request('/api/host/metrics')
}

export async function fetchOpenaiCosts(days = 30, refresh = false) {
  const q = new URLSearchParams({ days: String(days) })
  if (refresh) q.set('refresh', '1')
  return request(`/api/openai/costs?${q}`)
}

export async function lookupCrowdsecIp(ip) {
  return request(`/api/crowdsec/ip?ip=${encodeURIComponent(ip)}`)
}

export async function unbanCrowdsecIp(ip) {
  return request('/api/crowdsec/ip', { method: 'DELETE', body: { ip } })
}

export async function banCrowdsecIp(ip, { duration = '4h', reason = '' } = {}) {
  return request('/api/crowdsec/ip', { method: 'POST', body: { ip, duration, reason } })
}

export async function addCrowdsecAllow(value, note = '') {
  return request('/api/crowdsec/allowlist', { method: 'POST', body: { value, note } })
}

export async function removeCrowdsecAllow(value) {
  return request('/api/crowdsec/allowlist', { method: 'DELETE', body: { value } })
}

export async function askCrowdsec({ kind = '', value = '', question = '' } = {}) {
  return request('/api/crowdsec/ask', { method: 'POST', body: { kind, value, question } })
}

export async function exportAnalyticsCsv(days = 30) {
  const res = await fetch(`/api/analytics/export?days=${days}`, {
    headers: headers(),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || `Error ${res.status}`)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `gara-analiticas-${days}d.csv`
  a.click()
  URL.revokeObjectURL(url)
}
