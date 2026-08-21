import { ref } from 'vue'
import { COOKIE_KEY } from '../legal/texts.js'

const consent = ref(null)

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(COOKIE_KEY) || 'null')
    if (raw && raw.essential) return raw
  } catch {
    /* ignore */
  }
  return null
}

function persist(next) {
  consent.value = next
  try {
    localStorage.setItem(COOKIE_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
}

export function useConsent() {
  if (consent.value === null) consent.value = read()

  const needed = () => !consent.value?.essential

  function acceptAll() {
    persist({ essential: true, extras: true, at: Date.now() })
  }

  function essentialsOnly() {
    persist({ essential: true, extras: false, at: Date.now() })
  }

  function reset() {
    try {
      localStorage.removeItem(COOKIE_KEY)
    } catch {
      /* ignore */
    }
    consent.value = null
  }

  return { consent, needed, acceptAll, essentialsOnly, reset }
}
