import { ref } from 'vue'

const toasts = ref([])
let toastSeq = 0

/**
 * Feedback premium: háptica suave + toasts no intrusivos.
 */
export function useFeedback() {
  function haptic(kind = 'light') {
    try {
      if (typeof navigator === 'undefined' || !navigator.vibrate) return
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const map = {
        light: 10,
        medium: [12, 30, 12],
        success: [8, 40, 18],
        warn: [20, 40, 20],
        error: [30, 50, 30, 50, 30],
      }
      navigator.vibrate(map[kind] || map.light)
    } catch {
      /* ignore */
    }
  }

  function toast(message, { tone = 'neutral', ms = 2600 } = {}) {
    const text = String(message || '').trim()
    if (!text) return
    const id = ++toastSeq
    toasts.value = [...toasts.value.filter((t) => t.text !== text), { id, text, tone }].slice(-3)
    window.setTimeout(() => {
      toasts.value = toasts.value.filter((t) => t.id !== id)
    }, ms)
  }

  function dismiss(id) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  function success(message) {
    haptic('success')
    toast(message, { tone: 'ok' })
  }

  function warn(message) {
    haptic('warn')
    toast(message, { tone: 'warn' })
  }

  function soft(message) {
    haptic('light')
    toast(message, { tone: 'neutral', ms: 2200 })
  }

  return { toasts, haptic, toast, dismiss, success, warn, soft }
}
