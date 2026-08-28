import { computed, ref } from 'vue'

const KEY = 'gara.prefs'

const defaults = () => ({
  locationOn: false,
  micOn: false,
  cameraOn: false,
  ttsOn: true,
  ttsEngine: 'neural',
  neuralVoice: 'es-ES-ElviraNeural',
  voiceURI: '',
  voiceName: '',
  rate: 0.95,
  pitch: 1,
  lang: 'es-ES',
  /** 'right' = diestro, 'left' = zurdo */
  handedness: 'right',
  /** Última ubicación conocida (también en servidor) para no repreguntar en iOS. */
  lastLocation: null,
})

function normalizeHandedness(v) {
  return v === 'left' ? 'left' : 'right'
}

function applyHandedness(hand) {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.hand = normalizeHandedness(hand)
}

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!raw || typeof raw !== 'object') return defaults()
    return {
      ...defaults(),
      ...raw,
      rate: clamp(Number(raw.rate) || 0.95, 0.7, 1.4),
      pitch: clamp(Number(raw.pitch) || 1, 0.7, 1.3),
      lang: String(raw.lang || 'es-ES').slice(0, 16),
      ttsEngine: raw.ttsEngine === 'browser' ? 'browser' : 'neural',
      neuralVoice: String(raw.neuralVoice || 'es-ES-ElviraNeural').slice(0, 80),
      voiceURI: String(raw.voiceURI || '').slice(0, 200),
      voiceName: String(raw.voiceName || '').slice(0, 120),
      locationOn: Boolean(raw.locationOn),
      micOn: Boolean(raw.micOn),
      cameraOn: Boolean(raw.cameraOn),
      ttsOn: raw.ttsOn !== false,
      handedness: normalizeHandedness(raw.handedness),
      lastLocation: sanitizeLocalLocation(raw.lastLocation),
    }
  } catch {
    return defaults()
  }
}

function sanitizeLocalLocation(raw) {
  if (!raw || typeof raw !== 'object') return null
  const lat = Number(raw.lat)
  const lon = Number(raw.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  return {
    lat,
    lon,
    accuracy: Number.isFinite(Number(raw.accuracy)) ? Number(raw.accuracy) : null,
    at: Number(raw.at) || Date.now(),
  }
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n))
}

function write(next) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
}

const prefs = ref(read())
applyHandedness(prefs.value.handedness)

export function useDevicePrefs() {
  function patch(partial) {
    const next = {
      ...prefs.value,
      ...partial,
      rate: clamp(Number(partial.rate ?? prefs.value.rate) || 1, 0.7, 1.4),
      pitch: clamp(Number(partial.pitch ?? prefs.value.pitch) || 1, 0.7, 1.3),
      handedness: normalizeHandedness(partial.handedness ?? prefs.value.handedness),
      lastLocation:
        partial.lastLocation !== undefined
          ? sanitizeLocalLocation(partial.lastLocation)
          : prefs.value.lastLocation,
    }
    prefs.value = next
    write(next)
    applyHandedness(next.handedness)
    return next
  }

  function hydrateFromMemory(mem) {
    if (!mem || typeof mem !== 'object') return
    const voice = mem.voicePrefs && typeof mem.voicePrefs === 'object' ? mem.voicePrefs : null
    if (
      !voice &&
      mem.locationOn == null &&
      mem.ttsOn == null &&
      mem.handedness == null &&
      mem.lastLocation == null &&
      mem.micOn == null &&
      mem.cameraOn == null
    ) {
      return
    }
    patch({
      locationOn: mem.locationOn ?? prefs.value.locationOn,
      micOn: mem.micOn ?? prefs.value.micOn,
      cameraOn: mem.cameraOn ?? prefs.value.cameraOn,
      ttsOn: mem.ttsOn ?? prefs.value.ttsOn,
      handedness: mem.handedness ?? prefs.value.handedness,
      lastLocation: mem.lastLocation ?? prefs.value.lastLocation ?? null,
      ...(voice
        ? {
            voiceURI: voice.voiceURI ?? prefs.value.voiceURI,
            voiceName: voice.voiceName ?? prefs.value.voiceName,
            rate: voice.rate ?? prefs.value.rate,
            pitch: voice.pitch ?? prefs.value.pitch,
            lang: voice.lang ?? prefs.value.lang,
            ttsEngine: voice.ttsEngine ?? prefs.value.ttsEngine,
            neuralVoice: voice.neuralVoice ?? prefs.value.neuralVoice,
          }
        : {}),
    })
  }

  function toMemoryPatch() {
    const p = prefs.value
    return {
      locationOn: p.locationOn,
      micOn: p.micOn,
      cameraOn: p.cameraOn,
      ttsOn: p.ttsOn,
      handedness: p.handedness,
      lastLocation: p.lastLocation || null,
      voicePrefs: {
        voiceURI: p.voiceURI,
        voiceName: p.voiceName,
        rate: p.rate,
        pitch: p.pitch,
        lang: p.lang,
        ttsEngine: p.ttsEngine,
        neuralVoice: p.neuralVoice,
      },
    }
  }

  const ttsOn = computed({
    get: () => prefs.value.ttsOn,
    set: (v) => patch({ ttsOn: Boolean(v) }),
  })

  const handedness = computed({
    get: () => prefs.value.handedness,
    set: (v) => patch({ handedness: normalizeHandedness(v) }),
  })

  return { prefs, patch, hydrateFromMemory, toMemoryPatch, ttsOn, handedness }
}

/** Lista de voces TTS en español (reactiva al cargar el motor). */
export function useSpeechVoices() {
  const voices = ref([])

  function refresh() {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      voices.value = []
      return
    }
    const all = window.speechSynthesis.getVoices?.() || []
    const es = all.filter((v) => /^es/i.test(v.lang) || /spanish|español/i.test(v.name))
    voices.value = (es.length ? es : all).map((v) => ({
      uri: v.voiceURI,
      name: v.name,
      lang: v.lang,
      local: Boolean(v.localService),
    }))
  }

  if (typeof window !== 'undefined' && window.speechSynthesis) {
    refresh()
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh)
    window.speechSynthesis.onvoiceschanged = refresh
  }

  return { voices, refresh }
}

export function syncPermissionState(name, onGranted, onDenied) {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return () => {}
  let status
  navigator.permissions
    .query({ name })
    .then((s) => {
      status = s
      if (s.state === 'granted') onGranted?.()
      if (s.state === 'denied') onDenied?.()
      s.onchange = () => {
        if (s.state === 'granted') onGranted?.()
        if (s.state === 'denied') onDenied?.()
      }
    })
    .catch(() => {})
  return () => {
    if (status) status.onchange = null
  }
}
