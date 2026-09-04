import { onBeforeUnmount, onMounted, ref } from 'vue'

const THEME_KEY = 'gara.theme'
const mode = ref(readStored())
const isDark = ref(resolved(mode.value) === 'dark')
let mq
let subscribers = 0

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

function resolved(current) {
  if (current === 'dark') return 'dark'
  if (current === 'light') return 'light'
  return systemDark() ? 'dark' : 'light'
}

function apply(current) {
  const theme = resolved(current)
  document.documentElement.dataset.theme = theme
  const ui = document.documentElement.dataset.ui || 'material'
  const color =
    ui === 'material'
      ? theme === 'dark'
        ? '#0c1217'
        : '#e8ecf2'
      : theme === 'dark'
        ? '#0a1218'
        : '#f2fbff'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', color)
}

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

export function useTheme() {
  onMounted(() => {
    subscribers += 1
    sync()
    if (subscribers === 1) {
      mq = window.matchMedia?.('(prefers-color-scheme: dark)')
      mq?.addEventListener?.('change', sync)
    }
  })

  onBeforeUnmount(() => {
    subscribers = Math.max(0, subscribers - 1)
    if (subscribers === 0) {
      mq?.removeEventListener?.('change', sync)
      mq = undefined
    }
  })

  return { mode, isDark, setMode, toggle }
}
