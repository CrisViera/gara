import { ref } from 'vue'
import { useDevicePrefs, syncPermissionState } from './useDevicePrefs.js'

const KEY = 'gara.geo'
const MAX_AGE_MS = 45 * 60 * 1000

const status = ref('idle')
const place = ref(null)
const error = ref('')
let hydrated = false
let watchingPerm = false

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

function applyCached(cached, asGranted = true) {
  if (!cached) return
  place.value = cached
  if (asGranted) status.value = 'granted'
}

function hydrate() {
  if (hydrated) return
  hydrated = true
  const { prefs } = useDevicePrefs()
  const cached = readCache()
  if (cached) {
    applyCached(cached, prefs.value.locationOn || Boolean(cached.at))
  } else if (prefs.value.locationOn) {
    status.value = 'granted'
  }
  watchPermission()
}

function watchPermission() {
  if (watchingPerm) return
  watchingPerm = true
  syncPermissionState(
    'geolocation',
    () => {
      const { prefs, patch } = useDevicePrefs()
      if (!prefs.value.locationOn) patch({ locationOn: true })
      const cached = readCache()
      if (cached) applyCached(cached, true)
      else status.value = 'granted'
    },
    () => {
      status.value = 'denied'
    },
  )
}

export function useLocation() {
  hydrate()
  const { prefs, patch } = useDevicePrefs()

  function payload() {
    const p = place.value || readCache()
    if (!p) return null
    if (!prefs.value.locationOn && status.value !== 'granted') return null
    return { lat: p.lat, lon: p.lon, accuracy: p.accuracy || null }
  }

  /** Usa caché o refresca sin forzar diálogo si el SO ya dio permiso. */
  async function ensure({ force = false } = {}) {
    error.value = ''
    const cached = place.value || readCache()
    const freshEnough =
      cached?.at && Date.now() - Number(cached.at) < MAX_AGE_MS
    if (!force && cached && (freshEnough || prefs.value.locationOn)) {
      applyCached(cached, true)
      patch({ locationOn: true })
      if (!freshEnough) refreshQuiet().catch(() => {})
      return cached
    }
    return request()
  }

  async function refreshQuiet() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return null
    try {
      const pos = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 10000,
          maximumAge: MAX_AGE_MS,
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
      patch({ locationOn: true })
      return next
    } catch {
      return place.value
    }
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
    const cached = place.value || readCache()
    if (cached && prefs.value.locationOn) {
      applyCached(cached, true)
      refreshQuiet().catch(() => {})
      return cached
    }
    status.value = 'asking'
    try {
      const pos = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 14000,
          maximumAge: MAX_AGE_MS,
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
      patch({ locationOn: true })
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
    patch({ locationOn: false })
    try {
      localStorage.removeItem(KEY)
    } catch {
      /* ignore */
    }
  }

  return { status, place, error, request, ensure, clear, payload, refreshQuiet }
}
