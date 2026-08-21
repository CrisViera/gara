const THEME_KEY = 'gara.theme'

function systemDark() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
}

function readStored() {
  try {
    return localStorage.getItem(THEME_KEY) || 'system'
  } catch {
    return 'system'
  }
}

function resolved(mode) {
  if (mode === 'dark') return 'dark'
  if (mode === 'light') return 'light'
  return systemDark() ? 'dark' : 'light'
}

function apply(mode) {
  const theme = resolved(mode)
  document.documentElement.dataset.theme = theme
  const color = theme === 'dark' ? '#12202a' : '#e8f3fa'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', color)
}

import { onMounted, onBeforeUnmount, ref } from 'vue'

export function useTheme() {
  const mode = ref(readStored())
  const isDark = ref(resolved(mode.value) === 'dark')
  let mq

  function sync() {
    isDark.value = resolved(mode.value) === 'dark'
    apply(mode.value)
  }

  function setMode(next) {
    mode.value = next
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {
      /* ignore */
    }
    sync()
  }

  function toggle() {
    setMode(isDark.value ? 'light' : 'dark')
  }

  onMounted(() => {
    sync()
    mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    mq?.addEventListener?.('change', sync)
  })

  onBeforeUnmount(() => {
    mq?.removeEventListener?.('change', sync)
  })

  return { mode, isDark, setMode, toggle }
}
