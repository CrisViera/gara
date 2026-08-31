import { computed, readonly, ref } from 'vue'

function pathIsOlivito(pathname = window.location.pathname) {
  const path = String(pathname || '').replace(/\/$/, '') || '/'
  return path === '/olivito' || path.startsWith('/olivito/')
}

/** Normaliza texto para detectar intención de abrir Olivito */
function normalizeIntentText(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s/]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Comandos / frases que abren Olivito sin llamar a la API.
 * Ej: "/olivito", "abre olivito", "quiero olivito", "olivas de temisas"
 */
export function isOlivitoOpenIntent(raw) {
  const t = normalizeIntentText(raw)
  if (!t) return false
  if (/^\/?olivito\b/.test(t)) return true
  if (/\bolivas de temisas?\b/.test(t)) return true
  if (!/\bolivito\b/.test(t)) return false
  if (/^(el )?olivito$/.test(t)) return true
  return /\b(abre|abrir|abreme|quiero|open|pon|lanza|saca|vamos|ensena|muestra|activa|inicia|start)\b/.test(
    t,
  )
}

const view = ref(typeof window !== 'undefined' && pathIsOlivito() ? 'olivito' : 'gara')

function applyDocument(app) {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.app = app
  const meta = document.querySelector('meta[name="theme-color"]')
  if (!meta) return
  const ui = document.documentElement.dataset.ui || 'material'
  if (app === 'olivito') {
    meta.setAttribute('content', ui === 'glass' ? '#e8f4fb' : '#f6f8fb')
  } else {
    const mode = localStorage.getItem('gara.theme') || 'system'
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
    const dark = mode === 'dark' || (mode !== 'light' && prefersDark)
    if (dark) meta.setAttribute('content', ui === 'material' ? '#12181d' : '#0c1820')
    else meta.setAttribute('content', '#ffffff')
  }
}

export function useOlivitoNav() {
  const isOlivito = computed(() => view.value === 'olivito')

  function goOlivito({ push = true } = {}) {
    if (view.value === 'olivito') return
    view.value = 'olivito'
    applyDocument('olivito')
    if (push && typeof history !== 'undefined' && !pathIsOlivito()) {
      history.pushState({ app: 'olivito' }, '', '/olivito')
    }
  }

  function goGara({ push = true } = {}) {
    if (view.value === 'gara') return
    view.value = 'gara'
    applyDocument('gara')
    if (push && typeof history !== 'undefined' && pathIsOlivito()) {
      history.pushState({ app: 'gara' }, '', '/')
    }
  }

  function syncFromLocation() {
    if (pathIsOlivito()) {
      view.value = 'olivito'
      applyDocument('olivito')
    } else {
      view.value = 'gara'
      applyDocument('gara')
    }
  }

  return {
    view: readonly(view),
    isOlivito,
    goOlivito,
    goGara,
    syncFromLocation,
    pathIsOlivito,
    isOlivitoOpenIntent,
  }
}
