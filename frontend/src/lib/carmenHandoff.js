const STORAGE = 'gara.pendingCarmenPin'

export function captureCarmenPin() {
  if (typeof window === 'undefined') return ''
  const params = new URLSearchParams(window.location.search)
  const handoff = params.has('carmen_pin') || params.get('link') === 'carmen'
  const fromUrl = String(params.get('carmen_pin') || (handoff ? params.get('pin') : '') || '')
    .replace(/\D/g, '')
    .slice(0, 6)
  if (handoff) {
    history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`)
  }
  if (/^\d{6}$/.test(fromUrl)) {
    try {
      sessionStorage.setItem(STORAGE, fromUrl)
    } catch {
      /* ignore */
    }
    return fromUrl
  }
  try {
    const stored = sessionStorage.getItem(STORAGE) || ''
    return /^\d{6}$/.test(stored) ? stored : ''
  } catch {
    return ''
  }
}

export function pendingCarmenPin() {
  try {
    const stored = sessionStorage.getItem(STORAGE) || ''
    return /^\d{6}$/.test(stored) ? stored : ''
  } catch {
    return ''
  }
}

export function clearCarmenPin() {
  try {
    sessionStorage.removeItem(STORAGE)
  } catch {
    /* ignore */
  }
}
