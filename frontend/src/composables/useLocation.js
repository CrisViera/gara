import { ref } from 'vue'
import { useDevicePrefs, syncPermissionState } from './useDevicePrefs.js'

const KEY = 'gara.geo'
const MAX_AGE_MS = 45 * 60 * 1000
/** Edad máxima para reutilizar coords en chat sin volver a abrir el diálogo del SO. */
const SOFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

const status = ref('idle')
const place = ref(null)
const error = ref('')
let hydrated = false
let watchingPerm = false
let inFlight = null

function readCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
    const lat = Number(raw?.lat)
    const lon = Number(raw?.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
    return { lat, lon, accuracy: raw.accuracy, at: Number(raw.at) || Date.now() }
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

async function queryPermission() {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return 'unknown'
  try {
    const s = await navigator.permissions.query({ name: 'geolocation' })
    if (s.state === 'granted' || s.state === 'denied' || s.state === 'prompt') return s.state
    return 'unknown'
  } catch {
    /* Safari / iOS a menudo no soporta geolocation en Permissions API */
    return 'unknown'
  }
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

function getCurrentPosition(options) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options)
  })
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

  /** Restaura coords desde memoria remota sin tocar el GPS. */
  function restoreSnapshot(snap) {
    const lat = Number(snap?.lat)
    const lon = Number(snap?.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
    const next = {
      lat,
      lon,
      accuracy: snap.accuracy ?? null,
      at: Number(snap.at) || Date.now(),
    }
    place.value = next
    writeCache(next)
    status.value = 'granted'
    if (!prefs.value.locationOn) patch({ locationOn: true })
    return next
  }

  function snapshot() {
    const p = place.value || readCache()
    if (!p) return null
    return { lat: p.lat, lon: p.lon, accuracy: p.accuracy || null, at: p.at || Date.now() }
  }

  /**
   * Solo refresca GPS si el SO ya concedió permiso (nunca abre el diálogo).
   * En iOS usamos maximumAge: Infinity para devolver la última fijación conocida.
   */
  async function refreshIfGranted() {
    error.value = ''
    if (typeof navigator === 'undefined' || !navigator.geolocation) return place.value || readCache()
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      return place.value || readCache()
    }
    const perm = await queryPermission()
    if (perm === 'denied') {
      status.value = 'denied'
      return place.value || readCache()
    }
    if (perm === 'prompt') {
      /* No pedir: iOS volvería a mostrar el modal en cada entrada. */
      return place.value || readCache()
    }
    /* granted | unknown — unknown solo si el usuario ya activó locationOn antes */
    if (perm === 'unknown' && !prefs.value.locationOn && status.value !== 'granted') {
      return place.value || readCache()
    }
    try {
      const pos = await getCurrentPosition({
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: Infinity,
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
      patch({ locationOn: true, lastLocation: next })
      return next
    } catch {
      return place.value || readCache()
    }
  }

  /**
   * @param {{ interactive?: boolean, force?: boolean }} [opts]
   * interactive/force=false → nunca abre el diálogo del sistema (arranque / auto).
   * interactive=true → el usuario pulsó Permitir.
   */
  async function ensure({ interactive = false, force = false } = {}) {
    error.value = ''
    const cached = place.value || readCache()
    const softOk =
      cached?.at && Date.now() - Number(cached.at) < SOFT_MAX_AGE_MS

    if (!interactive && !force) {
      if (cached) {
        applyCached(cached, true)
        if (prefs.value.locationOn) patch({ locationOn: true })
        /* Refresco silencioso solo si el SO ya otorgó; no bloquea. */
        refreshIfGranted().catch(() => {})
        return cached
      }
      if (prefs.value.locationOn || status.value === 'granted') {
        return refreshIfGranted()
      }
      return null
    }

    if (!force && cached && softOk && prefs.value.locationOn) {
      applyCached(cached, true)
      refreshIfGranted().catch(() => {})
      return cached
    }

    return request()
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
    const perm = await queryPermission()
    if (perm === 'granted' || (perm === 'unknown' && prefs.value.locationOn && cached)) {
      const quiet = await refreshIfGranted()
      if (quiet) return quiet
    }

    if (inFlight) return inFlight
    status.value = 'asking'
    inFlight = (async () => {
      try {
        const pos = await getCurrentPosition({
          enableHighAccuracy: false,
          timeout: 16000,
          maximumAge: MAX_AGE_MS,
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
        patch({ locationOn: true, lastLocation: next })
        return next
      } catch (err) {
        const code = err?.code
        status.value = code === 1 ? 'denied' : 'error'
        error.value =
          code === 1
            ? 'Has denegado la ubicación. En iPhone: Ajustes → Safari (o Gara) → Ubicación → Permitir.'
            : code === 3
              ? 'La ubicación tardó demasiado. Inténtalo otra vez.'
              : err?.message || 'No pude leer la ubicación'
        throw new Error(error.value)
      } finally {
        inFlight = null
      }
    })()
    return inFlight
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

  return {
    status,
    place,
    error,
    request,
    ensure,
    clear,
    payload,
    refreshIfGranted,
    restoreSnapshot,
    snapshot,
  }
}
