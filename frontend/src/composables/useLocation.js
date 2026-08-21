import { ref } from 'vue'

const KEY = 'gara.geo'
const MAX_AGE_MS = 20 * 60 * 1000

const status = ref('idle')
const place = ref(null)
const error = ref('')
let hydrated = false

function readCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
    const lat = Number(raw?.lat)
    const lon = Number(raw?.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
    return { lat, lon, accuracy: raw.accuracy, at: raw.at }
  } catch {
    return null
  }
}

function writeCache(next) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
}

function hydrate() {
  if (hydrated) return
  hydrated = true
  const cached = readCache()
  if (!cached) return
  if (cached.at && Date.now() - Number(cached.at) > MAX_AGE_MS) {
    place.value = cached
    status.value = 'granted'
    return
  }
  place.value = cached
  status.value = 'granted'
}

export function useLocation() {
  hydrate()

  function payload() {
    const p = place.value
    if (!p) return null
    return { lat: p.lat, lon: p.lon, accuracy: p.accuracy || null }
  }

  async function request() {
    error.value = ''
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      status.value = 'unsupported'
      error.value = 'Este dispositivo no puede compartir ubicación'
      throw new Error(error.value)
    }
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      status.value = 'insecure'
      error.value =
        'El teléfono solo comparte ubicación en una página segura (HTTPS o localhost).'
      throw new Error(error.value)
    }
    status.value = 'asking'
    try {
      const pos = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 14000,
          maximumAge: 120000,
        })
      })
      const next = {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        at: Date.now(),
      }
      place.value = next
      writeCache(next)
      status.value = 'granted'
      return next
    } catch (err) {
      const code = err?.code
      status.value = code === 1 ? 'denied' : 'error'
      error.value =
        code === 1
          ? 'Has denegado la ubicación. Puedes activarla en Ajustes del navegador.'
          : code === 3
            ? 'La ubicación tardó demasiado. Inténtalo otra vez.'
            : err?.message || 'No pude leer la ubicación'
      throw new Error(error.value)
    }
  }

  function clear() {
    place.value = null
    status.value = 'idle'
    error.value = ''
    try {
      localStorage.removeItem(KEY)
    } catch {
      /* ignore */
    }
  }

  return { status, place, error, request, clear, payload }
}
