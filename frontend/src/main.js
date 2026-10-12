import { createApp } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import RootApp from './RootApp.vue'
import './style.css'
import './styles/chat.css'
import './os-ui.css'
import { applyPlatform } from './platform.js'
import {
  DADO_PUBLIC_ORIGIN,
  isDadoHost,
  isLocalDevHost,
  pathIsOlivito,
  shouldLeaveGaraForDado,
} from './lib/dadoHost.js'

const shellIsDado = document.documentElement.dataset.pwa === 'dado'
const leavingForDado =
  (pathIsOlivito() && shouldLeaveGaraForDado()) ||
  (shellIsDado && !isDadoHost() && !isLocalDevHost())

if (leavingForDado) {
  window.location.replace(`${DADO_PUBLIC_ORIGIN}${window.location.search}${window.location.hash}`)
} else {
  boot()
}

function boot() {
  try {
    const url = new URL(window.location.href)
    if (url.searchParams.has('sw')) {
      url.searchParams.delete('sw')
      history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
    }
  } catch {
    /* ignore */
  }

  applyPlatform()

  function pinVisualViewport() {
    const root = document.documentElement
    const apply = () => {
      const vv = window.visualViewport
      const top = Math.max(0, Math.round(vv?.offsetTop || 0))
      const height = Math.round(vv?.height || window.innerHeight || 0)
      root.style.setProperty('--vv-top', `${top}px`)
      root.style.setProperty('--vvh', `${height}px`)
    }
    apply()
    window.visualViewport?.addEventListener('resize', apply)
    window.visualViewport?.addEventListener('scroll', apply)
    window.addEventListener('resize', apply)
    window.addEventListener('orientationchange', apply)
  }

  pinVisualViewport()

  function themeColorFor(ui, dark) {
    if (dark) return ui === 'material' ? '#0c1217' : '#0a1218'
    return '#ffffff'
  }

  try {
    const onOlivito = isDadoHost() || pathIsOlivito()
    if (!onOlivito) {
      const mode = localStorage.getItem('gara.theme') || 'system'
      const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
      const dark = mode === 'dark' || (mode !== 'light' && prefersDark)
      const ui = document.documentElement.dataset.ui || 'material'
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      const meta = document.querySelector('meta[name="theme-color"]')
      if (meta) meta.setAttribute('content', themeColorFor(ui, dark))
    } else {
      document.documentElement.dataset.app = 'olivito'
    }
  } catch {
    /* ignore */
  }

  if (import.meta.env.PROD) {
    try {
      let refreshed = false
      navigator.serviceWorker?.addEventListener('controllerchange', () => {
        if (refreshed) return
        refreshed = true
        window.location.reload()
      })
      registerSW({
        immediate: true,
        onRegisteredSW(_url, registration) {
          if (!registration) return
          const refresh = () => registration.update().catch(() => {})
          refresh()
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') refresh()
          })
        },
      })
    } catch {
      /* ignore */
    }
  }

  createApp(RootApp).mount('#app')
}
