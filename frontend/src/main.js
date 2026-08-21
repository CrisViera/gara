import { createApp } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import App from './App.vue'
import './style.css'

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

try {
  const mode = localStorage.getItem('gara.theme') || 'system'
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
  const dark = mode === 'dark' || (mode !== 'light' && prefersDark)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', dark ? '#0c1820' : '#f2fbff')
} catch {
  /* ignore */
}

if (import.meta.env.PROD) {
  try {
    registerSW({ immediate: true })
  } catch {
    /* ignore */
  }
}

createApp(App).mount('#app')
