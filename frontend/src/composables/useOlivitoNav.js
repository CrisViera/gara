import { computed, readonly, ref } from 'vue'
import {
  DADO_PUBLIC_ORIGIN,
  GARA_PUBLIC_ORIGIN,
  isDadoHost,
  pathIsOlivito,
  shouldLeaveGaraForDado,
} from '../lib/dadoHost.js'

export { isDadoHost, pathIsOlivito, DADO_PUBLIC_ORIGIN }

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
  if (/^\/?olivito\b/.test(t) || /^\/dado\b/.test(t) || t === 'dado' || t === 'el dado') return true
  if (/\bolivas de temisas?\b/.test(t)) return true
  if (/\bdado\b/.test(t) && /\b(abre|abrir|abreme|quiero|open|pon|lanza|saca|vamos|ensena|muestra|activa|inicia|start)\b/.test(t)) {
    return true
  }
  if (!/\bolivito\b/.test(t)) return false
  if (/^(el )?olivito$/.test(t)) return true
  return /\b(abre|abrir|abreme|quiero|open|pon|lanza|saca|vamos|ensena|muestra|activa|inicia|start)\b/.test(
    t,
  )
}

const view = ref(
  typeof window !== 'undefined' && (isDadoHost() || pathIsOlivito()) ? 'olivito' : 'gara',
)

function applyDocument(app) {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.app = app
  if (app === 'olivito') document.title = isDadoHost() ? 'Dado' : 'Olivito'
  else document.title = 'Gara'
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
    if (typeof window !== 'undefined' && shouldLeaveGaraForDado()) {
      window.location.assign(DADO_PUBLIC_ORIGIN)
      return
    }
    if (view.value === 'olivito') return
    view.value = 'olivito'
    applyDocument('olivito')
    if (push && typeof history !== 'undefined' && !pathIsOlivito() && !isDadoHost()) {
      history.pushState({ app: 'olivito' }, '', '/olivito')
    }
  }

  function goGara({ push = true } = {}) {
    if (isDadoHost()) {
      window.location.assign(GARA_PUBLIC_ORIGIN)
      return
    }
    if (view.value === 'gara') return
    view.value = 'gara'
    applyDocument('gara')
    if (push && typeof history !== 'undefined' && pathIsOlivito()) {
      history.pushState({ app: 'gara' }, '', '/')
    }
  }

  function syncFromLocation() {
    if (typeof window !== 'undefined' && pathIsOlivito() && shouldLeaveGaraForDado()) {
      window.location.replace(
        `${DADO_PUBLIC_ORIGIN}${window.location.search}${window.location.hash}`,
      )
      return
    }
    if (isDadoHost() || pathIsOlivito()) {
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
