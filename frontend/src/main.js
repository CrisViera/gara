import { createApp } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import App from './App.vue'
import './style.css'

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
