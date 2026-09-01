<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  collectOpens,
  fetchChatTitle,
  fetchConversationsRemote,
  fetchGreeting,
  fetchMemory,
  getSessionToken,
  saveConversationsRemote,
  saveMemory,
  sendChat,
  sendChatStream,
  transcribeAudio,
  synthesizeSpeech,
  undoRemoteAction,
  exportAccount,
  deleteAccount,
} from './api/gara.js'
import AccountPanel from './components/AccountPanel.vue'
import ActionCard from './components/ActionCard.vue'
import DataVisuals from './components/DataVisuals.vue'
import AuthScreen from './components/AuthScreen.vue'
import BootSplash from './components/BootSplash.vue'
import CookieBanner from './components/CookieBanner.vue'
import LegalSheet from './components/LegalSheet.vue'
import Onboarding from './components/Onboarding.vue'
import ThreadHero from './components/ThreadHero.vue'
import ToastHost from './components/ToastHost.vue'
import VoiceListenOverlay from './components/VoiceListenOverlay.vue'
import MediaAttachBar from './components/MediaAttachBar.vue'
import AnalyticsDashboard from './components/AnalyticsDashboard.vue'
import { compressImageForChat } from './lib/compressImage.js'
import { renderRichText } from './lib/richText.js'
import { useAuth } from './composables/useAuth.js'
import { useConsent } from './composables/useConsent.js'
import { useConversations } from './composables/useConversations.js'
import { useDevicePrefs } from './composables/useDevicePrefs.js'
import { useFeedback } from './composables/useFeedback.js'
import { useLocation } from './composables/useLocation.js'
import { isNetworkError, useOfflineQueue } from './composables/useOfflineQueue.js'
import { useSchedule } from './composables/useSchedule.js'
import { consumeShareTarget } from './composables/useShareTarget.js'
import { useVoice, voiceCapabilities } from './composables/useVoice.js'
import { useOlivitoNav, isOlivitoOpenIntent } from './composables/useOlivitoNav.js'
import { cookiesText, privacyText } from './legal/texts.js'

const auth = useAuth()
const { user, ready } = auth
const { goOlivito } = useOlivitoNav()
const showAnalytics = ref(false)
const geo = useLocation()
const devicePrefs = useDevicePrefs()
const feedback = useFeedback()
const cookies = useConsent()
const schedule = useSchedule()
const outbox = useOfflineQueue()
const queued = ref(0)
const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
const legalKind = ref('')
const legalDoc = computed(() => (legalKind.value === 'cookies' ? cookiesText : privacyText))
const accountOpen = ref(false)
const accountFocus = ref('')
const store = useConversations()
const sidebarOpen = ref(typeof window !== 'undefined' ? window.innerWidth >= 960 : true)
const isCompact = ref(typeof window !== 'undefined' ? window.innerWidth < 960 : false)
const appRoot = ref(null)
const menuBtn = ref(null)

function isGlassUi() {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-ui') === 'glass'
}

/** Origen de la burbuja de agua: centro del botón de las 3 líneas (relativo al sidebar). */
function syncBubbleOrigin() {
  const root = appRoot.value
  const btn = menuBtn.value
  if (!root || !btn || !isCompact.value || !isGlassUi()) return
  const panel = root.querySelector?.('.sidebar')
  const br = btn.getBoundingClientRect()
  const pr = panel?.getBoundingClientRect?.()
  if (pr) {
    root.style.setProperty('--bubble-x', `${Math.round(br.left + br.width / 2 - pr.left)}px`)
    root.style.setProperty('--bubble-y', `${Math.round(br.top + br.height / 2 - pr.top)}px`)
    return
  }
  const insetX = 8
  const insetY = Math.max(8, Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('env(safe-area-inset-top)')) || 0)
  const x = Math.max(16, br.left + br.width / 2 - insetX)
  const y = Math.max(16, br.top + br.height / 2 - insetY)
  root.style.setProperty('--bubble-x', `${Math.round(x)}px`)
  root.style.setProperty('--bubble-y', `${Math.round(y)}px`)
}

async function toggleSidebar() {
  if (!sidebarOpen.value) {
    await nextTick()
    syncBubbleOrigin()
  }
  sidebarOpen.value = !sidebarOpen.value
  if (sidebarOpen.value) {
    await nextTick()
    syncBubbleOrigin()
  }
}

const SIDEBAR_EDGE = 28
const SIDEBAR_OPEN_RATIO = 0.28
const SIDEBAR_CLOSE_RATIO = 0.52
const sidebarDragging = ref(false)
const sidebarDragOffset = ref(0)
let sidebarDragPointerId = null
let sidebarDragStartX = 0
let sidebarDragStartY = 0
let sidebarDragBase = 0
let sidebarDragWidth = 300
let sidebarDidDrag = false
/** @type {'x' | 'y' | null} */
let sidebarDragAxis = null
/** @type {{ pointerId: number, x: number, y: number } | null} */
let sidebarPendingClose = null
let sidebarDragListeners = false

function getSidebarWidth() {
  if (typeof window === 'undefined') return 300
  return Math.min(Math.round(window.innerWidth * 0.86), 340)
}

function syncSidebarDragCss(offset) {
  if (!appRoot.value) return
  const w = sidebarDragWidth || getSidebarWidth()
  appRoot.value.style.setProperty('--sidebar-drag-x', `${offset}px`)
  appRoot.value.style.setProperty('--sidebar-progress', String(w ? offset / w : 0))
}

function attachSidebarDragListeners() {
  if (sidebarDragListeners || typeof window === 'undefined') return
  sidebarDragListeners = true
  window.addEventListener('pointermove', onSidebarGestureMove, { passive: false })
  window.addEventListener('pointerup', onSidebarGestureEnd)
  window.addEventListener('pointercancel', onSidebarGestureEnd)
}

function detachSidebarDragListeners() {
  if (!sidebarDragListeners || typeof window === 'undefined') return
  sidebarDragListeners = false
  window.removeEventListener('pointermove', onSidebarGestureMove)
  window.removeEventListener('pointerup', onSidebarGestureEnd)
  window.removeEventListener('pointercancel', onSidebarGestureEnd)
}

function resetSidebarDrag() {
  sidebarDragging.value = false
  sidebarDragOffset.value = 0
  sidebarDragPointerId = null
  sidebarDragAxis = null
  sidebarPendingClose = null
  detachSidebarDragListeners()
  appRoot.value?.style.removeProperty('--sidebar-drag-x')
  appRoot.value?.style.removeProperty('--sidebar-progress')
}

function beginSidebarDrag(e, base) {
  sidebarDragPointerId = e.pointerId
  sidebarDragStartX = e.clientX
  sidebarDragStartY = e.clientY
  sidebarDragAxis = null
  sidebarDragBase = base
  sidebarDragWidth = getSidebarWidth()
  sidebarDragging.value = true
  sidebarDragOffset.value = base
  sidebarDidDrag = false
  sidebarPendingClose = null
  syncSidebarDragCss(base)
  attachSidebarDragListeners()
  try {
    appRoot.value?.setPointerCapture?.(e.pointerId)
  } catch {
    /* Safari a veces falla; usamos listeners en window */
  }
}

function onScrimClick() {
  if (sidebarDidDrag) {
    sidebarDidDrag = false
    return
  }
  sidebarOpen.value = false
}

function onSidebarGestureStart(e) {
  if (!isCompact.value) return
  if (accountOpen.value || showOnboarding.value || showAnalytics.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return

  const t = e.target
  if (t?.closest?.('.account-panel, .voice-hud, .onboard, .overlay:not(.scrim), .analytics')) return
  if (t?.closest?.('.conv-row')) return

  const inEdge = e.clientX <= SIDEBAR_EDGE

  if (!sidebarOpen.value && inEdge) {
    beginSidebarDrag(e, 0)
    return
  }

  if (!sidebarOpen.value) return

  if (t?.closest?.('.scrim')) {
    beginSidebarDrag(e, getSidebarWidth())
    return
  }

  if (t?.closest?.('.sidebar') && !t?.closest?.('.conv-row, .conv-search input, button, a, select')) {
    beginSidebarDrag(e, getSidebarWidth())
    return
  }

  if (t?.closest?.('.main')) {
    if (t?.closest?.('input, textarea, select, button, a, .attach-wrap, .msg-more, .composer')) return
    sidebarPendingClose = { pointerId: e.pointerId, x: e.clientX, y: e.clientY }
    attachSidebarDragListeners()
  }
}

function onSidebarGestureMove(e) {
  if (sidebarPendingClose && e.pointerId === sidebarPendingClose.pointerId && !sidebarDragging.value) {
    const dx = e.clientX - sidebarPendingClose.x
    const dy = e.clientY - sidebarPendingClose.y
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
    if (Math.abs(dx) <= Math.abs(dy) * 1.1) {
      sidebarPendingClose = null
      return
    }
    const closing = dx < 0
    if (!closing) {
      sidebarPendingClose = null
      return
    }
    beginSidebarDrag(e, getSidebarWidth())
  }

  if (!sidebarDragging.value || e.pointerId !== sidebarDragPointerId) return

  const dx = e.clientX - sidebarDragStartX
  const dy = e.clientY - sidebarDragStartY
  if (!sidebarDragAxis) {
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
    sidebarDragAxis = Math.abs(dx) > Math.abs(dy) * 1.1 ? 'x' : 'y'
  }
  if (sidebarDragAxis !== 'x') return

  sidebarDidDrag = true
  const offset = Math.max(0, Math.min(sidebarDragWidth, sidebarDragBase + dx))
  sidebarDragOffset.value = offset
  syncSidebarDragCss(offset)
}

function onSidebarGestureEnd(e) {
  if (sidebarPendingClose?.pointerId === e.pointerId && !sidebarDragging.value) {
    const dx = e.clientX - sidebarPendingClose.x
    const dy = e.clientY - sidebarPendingClose.y
    const closing = dx < -50
    if (Math.abs(dx) > Math.abs(dy) * 1.1 && closing) {
      sidebarOpen.value = false
    }
    sidebarPendingClose = null
    detachSidebarDragListeners()
    return
  }

  if (!sidebarDragging.value) return
  if (e.pointerId !== sidebarDragPointerId && e.type !== 'pointercancel') return

  try {
    appRoot.value?.releasePointerCapture?.(sidebarDragPointerId)
  } catch {
    /* ignore */
  }

  const wasOpen = sidebarDragBase >= sidebarDragWidth * 0.5
  const threshold = sidebarDragWidth * (wasOpen ? SIDEBAR_CLOSE_RATIO : SIDEBAR_OPEN_RATIO)
  sidebarOpen.value = sidebarDragOffset.value >= threshold
  if (sidebarOpen.value) {
    void nextTick(syncBubbleOrigin)
  }
  resetSidebarDrag()
}

const menuOpenId = ref(null)
const swipeOpenId = ref(null)
const swipeDragId = ref(null)
const swipeX = ref(0)
const SWIPE_MAX = 92
const SWIPE_THRESHOLD = 40
let swipeStartX = 0
let swipeStartY = 0
let swipeBase = 0
let swipeMoved = false
let holdTimer = null
let swipePointerId = null
/** @type {'x' | 'y' | null} */
let swipeAxis = null
/** @type {(() => void) | null} */
let onResize = null
/** @type {(() => void) | null} */
let onOnlineHandler = null
/** @type {(() => void) | null} */
let onOfflineHandler = null
const input = ref('')
const inputEl = ref(null)
const sending = ref(false)
const composerFocused = ref(false)
const status = ref({ ok: false, label: 'Comprobando…' })
const threadEl = ref(null)
const sendBtnEl = ref(null)
const launchingId = ref(null)
const activeId = ref(null)
const copiedId = ref(null)

const voiceCaps = voiceCapabilities()
const voiceMode = ref(false)
const listening = ref(false)
const speaking = ref(false)
const voiceTurn = ref('idle')
const voiceHold = ref(false)
const liveTranscript = ref('')
const voiceError = ref('')
const ttsEnabled = computed({
  get: () => devicePrefs.prefs.value.ttsOn,
  set: (v) => devicePrefs.patch({ ttsOn: Boolean(v) }),
})
const showOnboarding = ref(false)
const undoingKey = ref('')
const streamPhase = ref('')
const convQuery = ref('')
const renamingId = ref(null)
const renameDraft = ref('')
const pendingImage = ref(null)
const pendingFile = ref(null)
const dropActive = ref(false)
const attachIntent = ref('convert')
const targetFormat = ref('')
const photoInputEl = ref(null)
const cameraInputEl = ref(null)
const fileInputEl = ref(null)
const attachOpen = ref(false)
const msgMenuId = ref(null)
const expandedData = ref(null)
const memory = ref({
  usualProducts: [],
  usualExercises: [],
  lastSerie: null,
  typicalBreakfast: '',
  routineName: '',
  skipGymDays: [],
  tone: 'tu',
  notes: '',
  briefingHour: 8,
  briefingOn: true,
  notifyOn: true,
})
let chatAbort = null
let convSyncTimer = null

const conversations = ref(store.list())
const active = computed(() => conversations.value.find((c) => c.id === activeId.value) || null)
const messages = computed(() => active.value?.messages || [])
const pending = computed(() => active.value?.pending || null)
const canSend = computed(
  () => (input.value.trim().length > 0 || pendingImage.value || pendingFile.value) && !sending.value,
)
const displayName = computed(() => {
  const raw = String(user.value?.name || '').trim()
  const first = raw.split(/\s+/)[0] || ''
  if (first.length < 2) return ''
  return first.charAt(0).toUpperCase() + first.slice(1)
})
const voiceHudOpen = computed(() => voiceMode.value || voiceHold.value)

/** Ambiente del chat: tú escribes → ella piensa → ella responde */
const chatMood = computed(() => {
  if (sending.value) {
    const phase = String(streamPhase.value || '')
    if (phase === 'writing' || /escribiendo/i.test(phase)) return 'responding'
    const streaming = messages.value.some((m) => m.streaming && String(m.text || '').length > 0)
    if (streaming) return 'responding'
    return 'thinking'
  }
  if (composerFocused.value || input.value.trim().length > 0 || pendingImage.value) {
    return 'composing'
  }
  return 'idle'
})

const phaseCopy = computed(() => {
  const p = streamPhase.value
  if (!p || p === 'writing' || p === 'thinking') return 'Pensando…'
  if (/escribiendo/i.test(p)) return 'Escribiendo…'
  if (/interpretando/i.test(p)) return 'Interpretando…'
  return p
})

const visibleConversations = computed(() => {
  const q = convQuery.value.trim().toLowerCase()
  if (!q) return conversations.value
  return conversations.value.filter((c) => {
    if (String(c.title || '').toLowerCase().includes(q)) return true
    return (c.messages || []).some((m) => String(m.text || '').toLowerCase().includes(q))
  })
})

const apps = computed(() => {
  const catalog = auth.catalog.value || []
  if (catalog.length) {
    return catalog.map((a) => ({
      key: a.key,
      label: a.label,
      linked: Boolean(auth.links.value?.[a.key]),
    }))
  }
  return [
    { key: 'mindra', label: 'Mindra', linked: false },
    { key: 'igym', label: 'iGym', linked: false },
    { key: 'quefalta', label: 'QueFalta', linked: false },
    { key: 'musametrica', label: 'MusaMetrica', linked: false },
    { key: 'questly', label: 'Questly', linked: false },
  ]
})
const linkedCount = computed(() => apps.value.filter((a) => a.linked).length)
const isFreshThread = computed(() => {
  const list = messages.value
  if (!list.length) return true
  if (list.length > 2) return false
  const onlyGara = list.every((m) => m.role === 'gara' || m.role === 'system')
  const hasUser = list.some((m) => m.role === 'user')
  return onlyGara && !hasUser
})

function formatDayLabel(ts) {
  const d = new Date(ts)
  const today = new Date()
  const yday = new Date()
  yday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Hoy'
  if (d.toDateString() === yday.toDateString()) return 'Ayer'
  try {
    return new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'short' }).format(d)
  } catch {
    return ''
  }
}

function formatMsgClock(ts) {
  try {
    return new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' }).format(ts)
  } catch {
    return ''
  }
}

function richHtml(text) {
  try {
    return renderRichText(text)
  } catch {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br>')
  }
}

const threadItems = computed(() => {
  if (isFreshThread.value) return []
  const items = []
  let lastDay = ''
  for (const m of messages.value) {
    if (m.at) {
      const key = new Date(m.at).toDateString()
      if (key !== lastDay) {
        items.push({ kind: 'day', id: `day-${key}`, label: formatDayLabel(m.at) })
        lastDay = key
      }
    }
    items.push({ kind: 'msg', id: m.id, msg: m })
  }
  return items
})

function pullSentences(buf) {
  const out = []
  let rest = String(buf || '')
  const re = /[.!?…]+["»”')\]]*(?:\s+|$)/
  while (rest.length > 18) {
    const m = rest.match(re)
    if (!m || m.index == null) break
    const end = m.index + m[0].length
    if (end < 8) break
    const sentence = rest.slice(0, end).trim()
    if (sentence) out.push(sentence)
    rest = rest.slice(end)
  }
  return { sentences: out, rest }
}

const voice = useVoice({
  lang: 'es-ES',
  transcribe: transcribeAudio,
  synthesize: synthesizeSpeech,
  getTranscribeContext: () =>
    messages.value
      .filter((m) => m.role === 'user' || m.role === 'gara')
      .slice(-6)
      .map((m) => ({
        role: m.role === 'gara' ? 'assistant' : 'user',
        content: m.text || '',
      })),
  getTtsOptions: () => ({
    ttsEngine: devicePrefs.prefs.value.ttsEngine,
    neuralVoice: devicePrefs.prefs.value.neuralVoice,
    voiceURI: devicePrefs.prefs.value.voiceURI,
    voiceName: devicePrefs.prefs.value.voiceName,
    rate: devicePrefs.prefs.value.rate,
    pitch: devicePrefs.prefs.value.pitch,
    lang: devicePrefs.prefs.value.lang || 'es-ES',
  }),
  onPartial: (t) => {
    if (sending.value && !speaking.value) return
    liveTranscript.value = t
  },
  onFinal: async (t) => {
    if (sending.value && !speaking.value) return
    liveTranscript.value = t
    input.value = t
    if (voiceMode.value) {
      voice.stopSpeaking()
      await submit(t, { fromVoice: true })
    }
  },
  onError: (code) => {
    voiceError.value =
      code === 'not-allowed'
        ? 'Necesito permiso de micrófono'
        : code === 'network'
          ? 'El reconocimiento de voz necesita red'
          : code === 'no-stt'
            ? 'Este navegador no puede transcribir audio'
            : `Voz: ${code}`
    if (code === 'not-allowed') devicePrefs.patch({ micOn: false })
    else if (code !== 'network' && code !== 'no-stt') devicePrefs.patch({ micOn: true })
  },
  onListeningChange: (v) => {
    listening.value = v
    if (v) devicePrefs.patch({ micOn: true })
    if (!v && !voiceMode.value) liveTranscript.value = ''
  },
  onSpeakingChange: (v) => {
    speaking.value = v
    if (v) voiceHold.value = false
  },
  onStateChange: (s) => {
    voiceTurn.value = s
  },
})

onMounted(async () => {
  await auth.restore()
  if (user.value) {
    await hydrateRemoteData()
    const list = store.list()
    conversations.value = list
    activeId.value = list[0]?.id
    maybeShowOnboarding()
    hydrateGreeting()
    schedule.start(() => ({ memory: memory.value, name: displayName.value }))
  }
  /* Restaurar ubicación sin abrir el diálogo de iOS/Android. */
  restoreDeviceLocation()
  queued.value = outbox.list().length
  const shared = await consumeShareTarget()
  if (shared?.text) input.value = shared.text
  if (shared?.image) {
    try {
      pendingImage.value = await compressImageForChat(shared.image, 'compartida.jpg')
    } catch {
      pendingImage.value = { dataUrl: shared.image, name: 'compartida' }
    }
  }
  const onOnline = () => {
    online.value = true
    if (outbox.list().length) {
      feedback.soft('De nuevo con red. Reintento los pendientes…')
      flushOutbox()
    }
  }
  const onOffline = () => {
    online.value = false
    feedback.warn('Sin red. Guardaré lo que escribas.')
  }
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  onOnlineHandler = onOnline
  onOfflineHandler = onOffline

  onResize = () => {
    isCompact.value = window.innerWidth < 960
    if (!isCompact.value) sidebarOpen.value = true
    if (!isCompact.value) closeConvUi()
    nextTick(syncBubbleOrigin)
  }
  onResize()
  window.addEventListener('resize', onResize)
  document.addEventListener('pointerdown', onDocPointerDown)
  window.addEventListener('keydown', onConvKeydown)

  // Precargar voces TTS
  if (voiceCaps.tts) {
    window.speechSynthesis.getVoices()
    window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices()
  }

  try {
    const health = await fetch('/health').then((r) => r.json())
    status.value = {
      ok: Boolean(health.ok),
      label: health.dryRun ? 'Conectada · dry-run' : 'Conectada',
    }
  } catch {
    status.value = { ok: false, label: 'Sin backend' }
  }

  await nextTick()
  focusInput()
  resizeInput()
})

watch(sending, async (busy) => {
  if (busy) {
    liveTranscript.value = ''
    voice.pauseListening()
    scheduleScrollThread('auto')
    return
  }
  await nextTick()
  scheduleScrollThread('smooth')
  focusInput({ force: keepKeyboardAfterSend })
  keepKeyboardAfterSend = false
  resizeInput()
  if (!voiceMode.value) return
  if (!ttsEnabled.value) {
    voice.resumeListening()
    return
  }
  window.setTimeout(() => {
    if (voiceMode.value && voice.state === 'thinking') voice.resumeListening()
  }, 1200)
})

watch(input, () => nextTick(resizeInput))

watch(activeId, async () => {
  await nextTick()
  focusInput()
})

/** @type {EventTarget | null} */
let lastPointerTarget = null
let keepKeyboardAfterSend = false

function shouldAvoidAutoFocus() {
  if (typeof window === 'undefined') return false
  return isCompact.value || window.matchMedia('(pointer: coarse)').matches
}

function overlayBlocksComposer() {
  return showOnboarding.value || accountOpen.value || Boolean(renamingId.value)
}

function composerHeld() {
  if (overlayBlocksComposer()) return true
  const a = document.activeElement
  return Boolean(a?.closest?.('.sidebar, .overlay, .onboard, .msg-menu, .attach-wrap, .conv-search, .rename-input, .chat-name'))
}

function isInteractiveTarget(el) {
  return Boolean(
    el?.closest?.(
      'button, a, input, select, label, [role="button"], [role="menuitem"], [role="menu"], .sidebar, .overlay, .onboard, .msg-more, .attach-wrap, .topbar, .scrim, .thread-confirm, .confirm, .voice-hud, .account-panel',
    ),
  )
}

/** En ratón evita que el textarea pierda el foco; en táctil preventDefault se come el clic. */
function keepComposerFocus(e) {
  if (e.currentTarget === sendBtnEl.value && document.activeElement === inputEl.value) {
    keepKeyboardAfterSend = true
  }
  if (e.pointerType === 'touch' || e.pointerType === 'pen') return
  if (shouldAvoidAutoFocus()) return
  e.preventDefault()
}

function focusInput(opts = {}) {
  if (composerHeld()) return
  if (!opts.force && shouldAvoidAutoFocus()) return
  const el = inputEl.value
  if (!el) return
  el.focus({ preventScroll: true })
}

function resizeInput() {
  const el = inputEl.value
  if (!el) return
  const maxPx = Math.round(Math.min(window.innerHeight * 0.5, 420))
  const from = el.getBoundingClientRect().height
  el.style.transition = 'none'
  el.style.height = 'auto'
  const to = Math.max(40, Math.min(el.scrollHeight, maxPx))
  el.style.height = `${from}px`
  void el.offsetHeight
  el.style.transition = prefersReducedMotion()
    ? 'none'
    : 'height 0.28s cubic-bezier(0.22, 1, 0.36, 1)'
  el.style.height = `${to}px`
}

function onComposerBlur(e) {
  composerFocused.value = false
  if (overlayBlocksComposer() || shouldAvoidAutoFocus()) return
  const next = e.relatedTarget || lastPointerTarget
  if (isInteractiveTarget(next)) return
  setTimeout(() => {
    if (overlayBlocksComposer() || shouldAvoidAutoFocus()) return
    if (isInteractiveTarget(lastPointerTarget)) return
    const active = document.activeElement
    if (active && active !== document.body && active !== inputEl.value) return
    focusInput()
  }, 0)
}

onBeforeUnmount(() => {
  if (onResize) window.removeEventListener('resize', onResize)
  if (onOnlineHandler) window.removeEventListener('online', onOnlineHandler)
  if (onOfflineHandler) window.removeEventListener('offline', onOfflineHandler)
  document.removeEventListener('pointerdown', onDocPointerDown)
  window.removeEventListener('keydown', onConvKeydown)
  detachSidebarDragListeners()
  chatAbort?.abort()
  if (convSyncTimer) clearTimeout(convSyncTimer)
  schedule.stop()
  voice.destroy()
})

function scrollThreadToBottom(behavior = 'smooth') {
  const thread = threadEl.value
  if (!thread) return
  const b = prefersReducedMotion() ? 'auto' : behavior
  thread.scrollTo({ top: thread.scrollHeight, behavior: b })
}

function scheduleScrollThread(behavior = 'smooth') {
  nextTick(() => {
    requestAnimationFrame(() => scrollThreadToBottom(behavior))
  })
}

watch(streamPhase, (phase) => {
  if (phase && sending.value) scheduleScrollThread('auto')
})

watch(
  messages,
  async () => {
    if (launchingId.value) return
    scheduleScrollThread('smooth')
  },
  { deep: true },
)

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

async function flyBubbleFromSend(id) {
  if (prefersReducedMotion()) return
  const origin = sendBtnEl.value?.getBoundingClientRect()
  const thread = threadEl.value
  launchingId.value = id
  if (thread) thread.dataset.flying = 'true'
  sendBtnEl.value?.classList.add('is-launching')

  const waitFrames = (n = 2) =>
    new Promise((resolve) => {
      let left = n
      const step = () => {
        left -= 1
        if (left <= 0) resolve()
        else requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
  const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const cleanup = () => {
    launchingId.value = null
    sendBtnEl.value?.classList.remove('is-launching')
    if (thread) {
      delete thread.dataset.flying
    }
  }

  try {
    await nextTick()
    await waitFrames(2)

    const bubble = thread?.querySelector(`[data-mid="${CSS.escape(id)}"]`)
    if (!origin || !bubble) {
      cleanup()
      return
    }

    thread.scrollTop = thread.scrollHeight
    await waitFrames(2)

    const dest = bubble.getBoundingClientRect()
    if (!dest.width || !dest.height) {
      cleanup()
      return
    }

    const startX = origin.left + origin.width / 2 - (dest.left + dest.width / 2)
    const startY = origin.top + origin.height / 2 - (dest.top + dest.height * 0.5)
    const ui = document.documentElement.dataset.ui || 'material'
    const styles = getComputedStyle(document.documentElement)
    const duration = Number.parseFloat(styles.getPropertyValue('--fly-duration')) || (ui === 'glass' ? 680 : 360)
    const easing = styles.getPropertyValue('--fly-easing').trim() || (ui === 'glass'
      ? 'cubic-bezier(0.22, 1.2, 0.32, 1)'
      : 'cubic-bezier(0.05, 0.7, 0.1, 1)')

    const clone = bubble.cloneNode(true)
    clone.classList.remove('arriving')
    clone.classList.add('bubble-fly')
    clone.dataset.ui = ui
    clone.style.position = 'fixed'
    clone.style.left = `${dest.left}px`
    clone.style.top = `${dest.top}px`
    clone.style.width = `${Math.max(dest.width, 48)}px`
    clone.style.margin = '0'
    clone.style.zIndex = '80'
    clone.style.pointerEvents = 'none'
    clone.style.opacity = '1'
    clone.style.willChange = 'transform, opacity'
    clone.style.transformOrigin = ui === 'glass' ? '92% 100%' : '50% 100%'
    const host = document.getElementById('app') || document.body
    host.appendChild(clone)

    const keyframes =
      ui === 'glass'
        ? [
            { transform: `translate(${startX}px, ${startY}px) scale(0.18)`, opacity: 0.4 },
            {
              transform: `translate(${startX * 0.2}px, ${startY * 0.26}px) scale(1.03)`,
              opacity: 1,
              offset: 0.7,
            },
            { transform: 'translate(0, 0) scale(1)', opacity: 1 },
          ]
        : [
            { transform: `translate(${startX}px, ${startY}px) scale(0.62)`, opacity: 0.55 },
            { transform: 'translate(0, 0) scale(1)', opacity: 1 },
          ]

    try {
      const anim = clone.animate(keyframes, {
        duration,
        easing,
        fill: 'forwards',
      })
      await anim.finished
    } catch {
      /* Animation interrupted */
    }

    bubble.classList.add('settling')
    launchingId.value = null
    await nextTick()
    clone.style.transition = 'opacity 140ms var(--ease-out, ease)'
    clone.style.opacity = '0'
    await waitMs(150)
    clone.remove()
    bubble.classList.remove('settling')
    sendBtnEl.value?.classList.remove('is-launching')

    if (thread) {
      thread.dataset.flying = 'settle'
      thread.scrollTop = thread.scrollHeight
      await waitMs(280)
      delete thread.dataset.flying
    }
  } catch {
    cleanup()
  }
}

function onAuthed() {
  refreshList()
  hydrateRemoteData().then(() => {
    refreshList()
    activeId.value = store.list()[0]?.id
    hydrateGreeting()
  })
  maybeShowOnboarding()
  nextTick(() => focusInput())
}

function onboardKey() {
  return user.value?.id ? `gara.onboarded.${user.value.id}` : ''
}

function maybeShowOnboarding() {
  const key = onboardKey()
  if (!key) return
  try {
    showOnboarding.value = !localStorage.getItem(key)
  } catch {
    showOnboarding.value = true
  }
}

function finishOnboarding(payload) {
  const key = onboardKey()
  if (key) {
    try {
      localStorage.setItem(key, '1')
    } catch {
      /* ignore */
    }
  }
  showOnboarding.value = false
  persistLocationSnapshot()
  saveDevicePrefs()
  feedback.haptic('success')
  if (payload?.openAccount) {
    const map = { mindra: 'mindra', igym: 'igym', quefalta: 'quefalta', musametrica: 'musametrica', questly: 'questly' }
    const raw = String(payload.app || '').toLowerCase()
    openAccount(map[raw] || '')
    feedback.soft('Vincula una app y vuelve al chat')
    return
  }
  if (payload?.example) {
    feedback.soft('Vamos con tu primera acción')
    submit(payload.example)
  }
}

function onHeroAction(kind) {
  feedback.haptic('light')
  if (kind === 'account') openAccount()
  else if (kind === 'voice') toggleVoiceMode()
  else if (kind === 'retry') flushOutbox()
}

async function hydrateGreeting() {
  if (!getSessionToken() || !user.value) return
  const conv = active.value
  if (!conv) return
  const first = conv.messages[0]
  if (!first || first.role !== 'gara') return
  if (conv.messages.some((m) => m.role === 'user')) return
  try {
    const g = await fetchGreeting()
    if (!g?.reply) return
    persistActive({
      messages: [
        {
          ...first,
          text: g.reply,
          at: first.at || Date.now(),
          meta: { greeting: true, actions: g.actions || [], chips: g.chips || [] },
        },
        ...conv.messages.slice(1),
      ],
    })
  } catch {
    /* keep welcome estático */
  }
}

function openAccount(appKey = '') {
  accountFocus.value = appKey
  accountOpen.value = true
}

watch(user, (u) => {
  refreshList()
  activeId.value = store.list()[0]?.id
  if (u) schedule.start(() => ({ memory: memory.value, name: displayName.value }))
  else schedule.stop()
})

function refreshList() {
  conversations.value = store.list()
}

function persistActive(patch = {}) {
  if (!active.value) return
  const saved = store.save({ ...active.value, ...patch })
  refreshList()
  activeId.value = saved.id
  scheduleConvSync()
}

function mergeConversationLists(local, remote) {
  const map = new Map()
  for (const c of [...(remote || []), ...(local || [])]) {
    if (!c?.id) continue
    const prev = map.get(c.id)
    if (!prev || (c.updatedAt || 0) >= (prev.updatedAt || 0)) map.set(c.id, c)
  }
  return [...map.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
}

function scheduleConvSync() {
  if (convSyncTimer) clearTimeout(convSyncTimer)
  convSyncTimer = setTimeout(() => {
    saveConversationsRemote(store.list()).catch(() => {})
  }, 900)
}

async function hydrateRemoteData() {
  if (!getSessionToken() || !user.value) return
  try {
    const [mem, remote] = await Promise.all([
      fetchMemory().catch(() => null),
      fetchConversationsRemote().catch(() => null),
    ])
    if (mem?.memory) memory.value = mem.memory
    if (mem?.memory) devicePrefs.hydrateFromMemory(mem.memory)
    if (mem?.memory?.lastLocation) geo.restoreSnapshot(mem.memory.lastLocation)
    else if (devicePrefs.prefs.value.lastLocation) {
      geo.restoreSnapshot(devicePrefs.prefs.value.lastLocation)
    }
    if (remote?.conversations?.length) {
      store.replaceAll(mergeConversationLists(store.list(), remote.conversations))
    }
  } catch {
    /* local cache */
  }
}

function newChat() {
  closeConvUi()
  voice.stopListening()
  voice.stopSpeaking()
  const c = store.create()
  refreshList()
  activeId.value = c.id
  input.value = ''
  liveTranscript.value = ''
  feedback.haptic('light')
  if (typeof window !== 'undefined' && window.innerWidth < 960) {
    sidebarOpen.value = false
  }
  nextTick(() => {
    focusInput()
    hydrateGreeting()
  })
}

function selectChat(id) {
  closeConvUi()
  voice.stopSpeaking()
  activeId.value = id
  input.value = ''
  if (typeof window !== 'undefined' && window.innerWidth < 960) {
    sidebarOpen.value = false
  }
  nextTick(() => focusInput())
}

function deleteChat(id) {
  closeConvUi()
  const next = store.remove(id)
  refreshList()
  activeId.value = next.id
  feedback.soft('Conversación eliminada')
}

function closeConvUi() {
  menuOpenId.value = null
  msgMenuId.value = null
  attachOpen.value = false
  swipeOpenId.value = null
  swipeDragId.value = null
  swipeX.value = 0
  swipeMoved = false
  swipeAxis = null
  swipePointerId = null
}

function toggleConvMenu(id) {
  menuOpenId.value = menuOpenId.value === id ? null : id
}

function startRename(c) {
  if (!c?.id) return
  renamingId.value = c.id
  renameDraft.value = c.title || ''
  menuOpenId.value = null
  swipeOpenId.value = null
  if (isCompact.value) sidebarOpen.value = false
  nextTick(() => document.querySelector('.rename-input')?.focus())
}

function cancelRename() {
  renamingId.value = null
  renameDraft.value = ''
}

function commitRename() {
  if (!renamingId.value) return
  store.rename(renamingId.value, renameDraft.value)
  renamingId.value = null
  refreshList()
  scheduleConvSync()
}

function onConvPick(id) {
  if (swipeMoved) {
    swipeMoved = false
    return
  }
  if (swipeOpenId.value) {
    swipeOpenId.value = null
    swipeX.value = 0
    return
  }
  selectChat(id)
}

function onSwipeStart(e, id) {
  if (!isCompact.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  swipePointerId = e.pointerId
  swipeStartX = e.clientX
  swipeStartY = e.clientY
  swipeMoved = false
  swipeAxis = null
  swipeDragId.value = id
  swipeBase = swipeOpenId.value === id ? -SWIPE_MAX : 0
  if (swipeOpenId.value && swipeOpenId.value !== id) {
    swipeOpenId.value = null
  }
  clearTimeout(holdTimer)
  holdTimer = setTimeout(() => {
    if (swipeMoved || swipeDragId.value !== id) return
    const conv = conversations.value.find((row) => row.id === id)
    swipeMoved = true
    swipeDragId.value = null
    swipeX.value = 0
    startRename(conv)
  }, 500)
}

function onSwipeMove(e, id) {
  if (swipeDragId.value !== id || e.pointerId !== swipePointerId) return
  const dx = e.clientX - swipeStartX
  const dy = e.clientY - swipeStartY
  if (!swipeAxis) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
    swipeAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y'
  }
  if (swipeAxis !== 'x') return
  clearTimeout(holdTimer)
  if (e.currentTarget?.setPointerCapture && !e.currentTarget.hasPointerCapture?.(e.pointerId)) {
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  e.preventDefault()
  swipeMoved = true
  menuOpenId.value = null
  swipeX.value = Math.min(0, Math.max(-SWIPE_MAX, swipeBase + dx))
}

function onSwipeEnd(e, id) {
  clearTimeout(holdTimer)
  if (swipeDragId.value !== id) return
  if (swipeAxis === 'x') {
    const open = swipeX.value <= -SWIPE_THRESHOLD
    swipeOpenId.value = open ? id : null
    swipeX.value = open ? -SWIPE_MAX : 0
  } else if (swipeOpenId.value === id) {
    swipeX.value = -SWIPE_MAX
  } else {
    swipeX.value = 0
  }
  swipeDragId.value = null
  swipePointerId = null
  swipeAxis = null
}

function convFrontStyle(id) {
  if (!isCompact.value) return undefined
  if (swipeDragId.value === id) return { transform: `translateX(${swipeX.value}px)` }
  if (swipeOpenId.value === id) return { transform: `translateX(${-SWIPE_MAX}px)` }
  return undefined
}

function onDocPointerDown(e) {
  lastPointerTarget = e.target
  const t = e.target
  if (t?.closest?.('.conv-more-wrap, .msg-more, .attach-wrap, .rename-input, .chat-name')) return
  menuOpenId.value = null
  msgMenuId.value = null
  attachOpen.value = false
  if (isCompact.value && swipeOpenId.value && !t?.closest?.('.conv-row')) {
    swipeOpenId.value = null
    swipeX.value = 0
  }
}

function onConvKeydown(e) {
  if (e.key !== 'Escape') return
  if (renamingId.value) {
    cancelRename()
    return
  }
  if (voiceHudOpen.value) {
    stopVoiceHud()
    return
  }
  closeConvUi()
}

function stopVoiceHud() {
  voiceError.value = ''
  voiceHold.value = false
  voiceMode.value = false
  voice.stopListening()
  voice.stopSpeaking()
  liveTranscript.value = ''
}

function onVoiceHudReady() {
  if (voiceTurn.value === 'thinking') {
    voice.resumeListening()
    return
  }
  voice.commitNow()
}

function onVoiceHudBarge() {
  if (voiceTurn.value === 'thinking') {
    voice.resumeListening()
    return
  }
  if (!speaking.value) return
  voice.stopSpeaking()
  liveTranscript.value = ''
  if (voiceMode.value) voice.resumeListening()
}

async function onAllowLocation() {
  try {
    await geo.ensure({ interactive: true })
    persistLocationSnapshot()
    const lastAsk = [...messages.value]
      .reverse()
      .find((m) => m.role === 'user' && /tiempo|clima|dónde|donde|ubicaci|cerca|temperatura|llueve|calor|frío|frio/i.test(m.text || ''))
    await submit(lastAsk?.text || 'qué tiempo hace y dónde estoy')
  } catch (err) {
    voiceError.value = err.message || 'No pude usar la ubicación'
  }
}

function restoreDeviceLocation() {
  const fromPrefs = devicePrefs.prefs.value.lastLocation
  if (fromPrefs) geo.restoreSnapshot(fromPrefs)
  /* Silencioso: caché / permiso ya concedido. Nunca dispara el modal del SO. */
  geo.ensure({ interactive: false }).catch(() => {})
}

function persistLocationSnapshot() {
  const snap = geo.snapshot()
  if (!snap) return
  devicePrefs.patch({ locationOn: true, lastLocation: snap })
  persistMemoryPatch({
    ...devicePrefs.toMemoryPatch(),
    lastLocation: snap,
    locationOn: true,
  })
}

function saveDevicePrefs() {
  const snap = geo.snapshot()
  if (snap) devicePrefs.patch({ lastLocation: snap })
  persistMemoryPatch(devicePrefs.toMemoryPatch())
}

function previewVoice() {
  if (!ttsEnabled.value) ttsEnabled.value = true
  void voice.preparePlayback?.().then(() => {
    voice.speak('Hola, soy Gara. Así sueno con tu configuración.', { resumeListen: false })
  })
}

function toggleTts() {
  ttsEnabled.value = !ttsEnabled.value
  saveDevicePrefs()
  if (!ttsEnabled.value) voice.stopSpeaking()
  focusInput()
}

/**
 * @param {string} [text]
 * @param {{ fromVoice?: boolean }} [opts]
 */
async function submit(text, opts = {}) {
  if (!active.value) return
  const content = String(text ?? input.value).trim()
  if ((!content && !pendingImage.value && !pendingFile.value) || sending.value) return
  const fromChip = Boolean(opts.fromChip)

  // Abrir Olivito por comando o frase natural (sin API)
  if (isOlivitoOpenIntent(content) && !pendingImage.value && !pendingFile.value) {
    input.value = ''
    liveTranscript.value = ''
    nextTick(resizeInput)
    feedback.haptic('light')
    goOlivito()
    return
  }

  const fromVoiceUi = Boolean(opts.fromVoice || voiceMode.value || voiceHudOpen.value)
  if (fromVoiceUi) {
    voiceHold.value = true
    voiceTurn.value = 'thinking'
  }
  if (!keepKeyboardAfterSend) {
    keepKeyboardAfterSend = Boolean(
      !opts.fromVoice && !voiceMode.value && document.activeElement === inputEl.value,
    )
  }

  const previewUrl =
    pendingImage.value?.dataUrl ||
    (pendingFile.value?.mime?.startsWith('image/') ? pendingFile.value.dataUrl : null)
  const previewName = pendingImage.value?.name || pendingFile.value?.name || null
  const previewMime = pendingFile.value?.mime || (pendingImage.value ? 'image/jpeg' : null)
  const userMeta =
    previewUrl || previewName
      ? {
          photo: Boolean(pendingImage.value),
          attachment: Boolean(pendingFile.value),
          previewUrl: previewUrl || undefined,
          previewName: previewName || undefined,
          previewMime: previewMime || undefined,
        }
      : undefined

  const msgId = crypto.randomUUID()
  const garaId = crypto.randomUUID()
  const nextMessages = [
    ...active.value.messages,
    {
      id: msgId,
      role: 'user',
      text: content || (pendingFile.value ? pendingFile.value.name : 'Foto de comida'),
      at: Date.now(),
      meta: userMeta,
    },
  ]
  persistActive({
    messages: [
      ...nextMessages,
      { id: garaId, role: 'gara', text: '', streaming: true, at: Date.now(), meta: { actions: [] } },
    ],
    pending: active.value.pending,
  })
  input.value = ''
  liveTranscript.value = ''
  attachOpen.value = false
  nextTick(resizeInput)
  const sentAttachIntent = attachIntent.value
  const sentTargetFormat = targetFormat.value || null
  let image = null
  let attachment = null
  if (pendingFile.value) {
    attachment = { ...pendingFile.value }
    pendingFile.value = null
    if (attachment.mime?.startsWith('image/')) {
      image = attachment.dataUrl
    }
  } else if (pendingImage.value) {
    image = pendingImage.value.dataUrl
    attachment = {
      dataUrl: pendingImage.value.dataUrl,
      name: pendingImage.value.name || 'foto.jpg',
      mime: 'image/jpeg',
    }
    pendingImage.value = null
  }
  if (image && image.length > 900_000) {
    try {
      const compressed = await compressImageForChat(image, attachment?.name || 'foto.jpg')
      image = compressed.dataUrl
      if (attachment) attachment = { ...attachment, dataUrl: compressed.dataUrl, name: compressed.name }
    } catch {
      /* keep original */
    }
  }
  voice.stopSpeaking()
  if (ttsEnabled.value) {
    void voice.preparePlayback()
  }
  if (!fromVoiceUi && !fromChip) {
    feedback.haptic('medium')
    flyBubbleFromSend(msgId)
  } else {
    feedback.haptic('light')
    scheduleScrollThread('smooth')
  }
  sending.value = true
  streamPhase.value = attachment && !image ? 'Preparando conversión…' : image ? 'Mirando la foto…' : 'Pensando…'

  const history = nextMessages
    .filter((m) => m.role === 'user' || m.role === 'gara')
    .slice(0, -1)
    .slice(-28)
    .map((m) => ({
      role: m.role === 'gara' ? 'assistant' : 'user',
      content: m.text,
    }))

  const body = {
    message: content,
    history,
    pending: active.value.pending,
    lastWrite: findLastWrite(nextMessages),
    image,
    attachment,
    fileName: attachment?.name || null,
    fileMime: attachment?.mime || null,
    attachIntent: attachment || image ? sentAttachIntent : null,
    targetFormat: sentTargetFormat,
    location: geo.payload(),
  }

  chatAbort = new AbortController()
  let speakBuf = ''
  let streamedSpeech = false
  try {
    let result = null
    let aborted = false
    try {
      result = await sendChatStream(body, {
        signal: chatAbort.signal,
        onEvent(ev) {
          if (ev.type === 'phase') streamPhase.value = ev.phase || ''
          if (ev.type === 'status' && ev.text) {
            streamPhase.value = ev.text
          }
          if (ev.type === 'token' && ev.delta) {
            streamPhase.value = 'Escribiendo…'
            patchMessage(garaId, (m) => ({ ...m, text: `${m.text || ''}${ev.delta}` }))
            scheduleScrollThread('auto')
            if (ttsEnabled.value) {
              speakBuf += ev.delta
              const { sentences, rest } = pullSentences(speakBuf)
              speakBuf = rest
              for (const s of sentences) {
                streamedSpeech = true
                voice.enqueueSpeak(s)
              }
            }
          }
          if (ev.type === 'action' && ev.action) {
            patchMessage(garaId, (m) => ({
              ...m,
              meta: { ...m.meta, actions: [...(m.meta?.actions || []), ev.action] },
            }))
            scheduleScrollThread('smooth')
          }
          if (ev.type === 'done' && ev.result) {
            applyChatResult(garaId, ev.result)
            result = ev.result
          }
        },
      })
    } catch (err) {
      if (chatAbort?.signal.aborted) {
        aborted = true
        patchMessage(garaId, (m) => ({
          ...m,
          streaming: false,
          text: m.text?.trim()
            ? `${m.text.trim()}\n\n(He parado aquí.)`
            : 'He parado. Puedes regenerar o escribir otra cosa.',
          meta: { ...m.meta, stopped: true, regenerable: true },
        }))
        persistActive({})
      } else {
        result = await sendChat(body)
        applyChatResult(garaId, result)
      }
    }

    if (aborted) return

    if (!result) {
      const current = active.value?.messages.find((m) => m.id === garaId)
      if (!current?.text) throw new Error('No hubo respuesta')
      result = { reply: current.text, pending: null, actions: current.meta?.actions || [] }
    }

    const reply = result?.reply || active.value?.messages.find((m) => m.id === garaId)?.text || 'Listo.'
    await maybeLockTitle()
    fetchMemory()
      .then((m) => {
        if (m?.memory) {
          memory.value = m.memory
          devicePrefs.hydrateFromMemory(m.memory)
        }
      })
      .catch(() => {})
    sending.value = false
    streamPhase.value = ''
    if (outbox.list().length) nextTick(() => flushOutbox())
    if (ttsEnabled.value) {
      if (streamedSpeech || speakBuf.trim()) {
        voice.flushSpeak(speakBuf, { resumeListen: Boolean(voiceMode.value) })
      } else {
        voice.speak(reply, { resumeListen: Boolean(voiceMode.value) })
      }
    } else if (voiceMode.value) {
      voice.resumeListening()
    }
  } catch (err) {
    if (isNetworkError(err)) {
      outbox.enqueue({ text: content, image })
      queued.value = outbox.list().length
      feedback.warn('Sin red. Lo envío cuando vuelva la conexión.')
      patchMessage(garaId, () => ({
        id: garaId,
        role: 'system',
        text: 'Sin red. Lo he guardado y lo enviaré al recuperar la conexión.',
        meta: { queued: true },
      }))
      persistActive({})
    } else {
      const status = Number(err.status) || 0
      const msg =
        status === 413 || status === 403
          ? 'La foto es demasiado grande para el servidor. Prueba otra vez: la comprimo al adjuntarla.'
          : err.message || 'Error al hablar con Gara'
      feedback.warn(msg)
      patchMessage(garaId, () => ({
        id: garaId,
        role: 'system',
        text: msg,
        meta: { retryable: true, retryText: content, retryImage: image },
      }))
      persistActive({})
    }
    if (ttsEnabled.value) {
      voice.speak('Perdona, algo ha fallado. ¿Lo intentamos otra vez?', {
        resumeListen: Boolean(voiceMode.value),
      })
    } else if (voiceMode.value) {
      voice.resumeListening()
    }
  } finally {
    sending.value = false
    streamPhase.value = ''
    chatAbort = null
    if (!speaking.value && voiceTurn.value !== 'speaking') {
      voiceHold.value = false
    }
  }
}

function stopChat() {
  chatAbort?.abort()
}

function retryFromMessage(m) {
  const text = m.meta?.retryText
  if (m.meta?.retryImage) pendingImage.value = { dataUrl: m.meta.retryImage }
  const idx = messages.value.findIndex((x) => x.id === m.id)
  if (idx >= 0) {
    persistActive({ messages: messages.value.slice(0, idx), pending: null })
  }
  nextTick(() => submit(text || ''))
}

function editUserMessage(m) {
  if (sending.value) return
  const idx = messages.value.findIndex((x) => x.id === m.id)
  if (idx < 0) return
  input.value = m.text || ''
  persistActive({ messages: messages.value.slice(0, idx), pending: null })
  nextTick(() => focusInput({ force: true }))
}

function isLastUser(m) {
  const last = [...messages.value].reverse().find((x) => x.role === 'user')
  return last?.id === m.id && !sending.value
}

const MAX_ATTACH_BYTES = 20 * 1024 * 1024

function isImageAttachment(file) {
  if (!file) return false
  if (String(file.type || '').startsWith('image/')) return true
  return /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i.test(String(file.name || ''))
}

async function attachChatFile(file, { forConversion = false } = {}) {
  if (!file) return
  if (file.size > MAX_ATTACH_BYTES) {
    feedback.warn('Máximo 20 MB por chat. Usa Media Tools para archivos más grandes.')
    return
  }
  attachOpen.value = false
  const wantsConvert =
    forConversion ||
    inferLocalConversionIntent(input.value) ||
    (!isImageAttachment(file) && inferLocalConversionIntent(''))
  if (isImageAttachment(file) && !wantsConvert) {
    try {
      pendingImage.value = await compressImageForChat(file, file.name)
      pendingFile.value = null
      attachIntent.value = 'food'
      targetFormat.value = ''
      feedback.soft('Foto lista')
    } catch {
      feedback.warn('No pude preparar la foto. Prueba con otra.')
    }
    return
  }
  try {
    const dataUrl = await readFileAsDataUrl(file)
    pendingFile.value = {
      dataUrl,
      name: file.name,
      mime: file.type || 'application/octet-stream',
    }
    pendingImage.value = null
    if (attachIntent.value !== 'food') attachIntent.value = 'convert'
    feedback.soft(wantsConvert && isImageAttachment(file) ? 'Imagen lista para convertir' : 'Archivo listo')
  } catch {
    feedback.warn('No pude leer el archivo.')
  }
}

function inferLocalConversionIntent(text = '') {
  const t = String(text || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
  return /convert|conviert|pasar a|pasa a|a mp3|a pdf|a png|a webp|a docx|formato|extrae.*audio/.test(t)
}

function hasFileDrag(e) {
  return [...(e.dataTransfer?.types || [])].some((t) => t === 'Files' || t === 'application/x-moz-file')
}

function onChatDragEnter(e) {
  if (!hasFileDrag(e) || sending.value) return
  e.preventDefault()
  dropActive.value = true
}

function onChatDragOver(e) {
  if (!hasFileDrag(e) || sending.value) return
  e.preventDefault()
  e.dataTransfer.dropEffect = 'copy'
}

function onChatDragLeave(e) {
  const root = e.currentTarget
  if (root?.contains?.(e.relatedTarget)) return
  dropActive.value = false
}

async function onChatDrop(e) {
  e.preventDefault()
  dropActive.value = false
  if (sending.value) return
  const file = e.dataTransfer?.files?.[0]
  if (!file) return
  await attachChatFile(file, { forConversion: inferLocalConversionIntent(input.value) })
  nextTick(() => focusInput({ force: true }))
}

async function onPickPhoto(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file || !file.type.startsWith('image/')) return
  await attachChatFile(file)
}

function clearPhoto() {
  pendingImage.value = null
}

function clearFile() {
  pendingFile.value = null
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('No pude leer el archivo'))
    reader.readAsDataURL(file)
  })
}

async function onPickFile(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  await attachChatFile(file)
}

function toggleMsgMenu(id) {
  msgMenuId.value = msgMenuId.value === id ? null : id
  attachOpen.value = false
}

function toggleAttach() {
  attachOpen.value = !attachOpen.value
  msgMenuId.value = null
}

function applyBought(products) {
  const list = (products || []).filter(Boolean)
  if (!list.length) return
  submit(list.length === 1 ? `He comprado ${list[0]}` : `He comprado ${list.join(', ')}`)
}

function onCardOption(opt, msg, action) {
  const label = String(opt || '')
  if (label === 'Reintentar') {
    const idx = messages.value.findIndex((x) => x.id === msg.id)
    const prev = idx > 0 ? messages.value[idx - 1] : null
    if (prev?.role === 'user') {
      retryFromMessage({
        ...msg,
        meta: { retryable: true, retryText: prev.text },
      })
      return
    }
    return
  }
  if (label === 'Vincular') {
    feedback.soft('Abre cuenta y vincula la app')
    accountFocus.value = action?.card?.appKey || ''
    accountOpen.value = true
    return
  }
  if (label.startsWith('Abrir ')) {
    const url =
      action?.card?.openUrl ||
      (label.includes('Media Tools') ? 'https://mediatools.cristianvieracruz.es' : null)
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
    else {
      accountFocus.value = action?.card?.appKey || ''
      accountOpen.value = true
    }
    return
  }
  submit(label, { fromChip: true })
}

async function persistMemoryPatch(patch) {
  try {
    const data = await saveMemory(patch)
    if (data?.memory) memory.value = data.memory
  } catch {
    /* ignore */
  }
}

async function flushOutbox() {
  if (sending.value) return
  const job = outbox.shift()
  queued.value = outbox.list().length
  if (!job) return
  if (job.image) pendingImage.value = { dataUrl: job.image, name: 'cola' }
  await submit(job.text || '')
  queued.value = outbox.list().length
}

async function requestNotify(on) {
  if (!on) {
    persistMemoryPatch({ notifyOn: false })
    return
  }
  try {
    await schedule.request()
    persistMemoryPatch({ notifyOn: true })
  } catch (err) {
    persistMemoryPatch({ notifyOn: false })
    status.value = { ...status.value, label: err.message || 'Sin avisos' }
  }
}

async function downloadMyData() {
  try {
    const data = await exportAccount()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'gara-datos.json'
    a.click()
    URL.revokeObjectURL(url)
  } catch {
    /* ignore */
  }
}

async function deleteMyAccount() {
  try {
    await deleteAccount()
    outbox.clear()
    queued.value = 0
    try {
      localStorage.clear()
    } catch {
      /* ignore */
    }
    await auth.logout()
  } catch {
    /* ignore */
  }
}

async function wipeChats() {
  try {
    if (convSyncTimer) {
      clearTimeout(convSyncTimer)
      convSyncTimer = null
    }
    const next = store.replaceAll([])
    conversations.value = next
    activeId.value = next[0]?.id || null
    await saveConversationsRemote([]).catch(() => {})
  } catch {
    /* ignore */
  }
}

function patchMessage(id, fn) {
  const conv = active.value
  if (!conv) return
  const messages = conv.messages.map((m) => (m.id === id ? fn(m) : m))
  const idx = conversations.value.findIndex((c) => c.id === conv.id)
  if (idx >= 0) conversations.value[idx] = { ...conv, messages }
}

function applyChatResult(garaId, result) {
  const opens = collectOpens(result)
  const conv = active.value
  if (!conv) return
  const messages = conv.messages.map((m) =>
    m.id === garaId
      ? {
          ...m,
          streaming: false,
          text: result.reply || m.text || 'Listo.',
          meta: {
            actions: result.actions || m.meta?.actions || [],
            dryRun: result.dryRun,
            opens,
            dataBlock: result.dataBlock || m.meta?.dataBlock || null,
            regenerable: true,
          },
        }
      : m,
  )
  persistActive({ messages, pending: result.pending ?? null })

  const asksLoc = (result.actions || []).some(
    (a) => a.result?.askLocation || a.result?.type === 'location_request',
  )
  if (asksLoc) {
    nextTick(async () => {
      try {
        /* Si ya hay coords o permiso previo, reutiliza sin modal. */
        await geo.ensure({ interactive: false })
        if (geo.payload()) {
          persistLocationSnapshot()
          const lastAsk = [...messages.value]
            .reverse()
            .find((m) => m.role === 'user' && /tiempo|clima|dónde|donde|ubicaci|cerca|temperatura|llueve|calor|frío|frio/i.test(m.text || ''))
          if (lastAsk?.text) await submit(lastAsk.text)
        }
      } catch {
        /* Deja el botón «Permitir ubicación» de la card. */
      }
    })
  }
}

function regenerateFromMessage(m) {
  if (sending.value || m.role !== 'gara') return
  const idx = messages.value.findIndex((x) => x.id === m.id)
  if (idx < 0) return
  let userIdx = -1
  for (let i = idx - 1; i >= 0; i -= 1) {
    if (messages.value[i].role === 'user') {
      userIdx = i
      break
    }
  }
  if (userIdx < 0) return
  const userText = messages.value[userIdx].text || ''
  persistActive({ messages: messages.value.slice(0, userIdx), pending: null })
  msgMenuId.value = null
  nextTick(() => submit(userText))
}

function isLastGara(m) {
  const last = [...messages.value].reverse().find((x) => x.role === 'gara' && !x.streaming)
  return last?.id === m.id && !sending.value
}


function findLastWrite(msgs) {
  const list = msgs || messages.value
  for (let i = list.length - 1; i >= 0; i--) {
    const actions = list[i].meta?.actions || []
    for (let j = actions.length - 1; j >= 0; j--) {
      if (actions[j].undo && !actions[j].undone) return actions[j].undo
    }
  }
  return null
}

function isPendingHost(m) {
  // Solo confirmación real (sí/no). Si falta un campo (intensidad, título…), no mostrar Sí/No.
  return (
    Boolean(pending.value) &&
    !pending.value.await &&
    m.role === 'gara' &&
    messages.value.at(-1)?.id === m.id
  )
}

function confirmLabel() {
  const p = pending.value
  if (!p) return '¿La ejecuto?'
  if (p.label && p.app) return `¿${p.label} en ${p.app}?`
  return '¿La ejecuto?'
}

async function undoFromCard(messageId, index) {
  const msg = messages.value.find((m) => m.id === messageId)
  const action = msg?.meta?.actions?.[index]
  if (!action?.undo || sending.value) return
  undoingKey.value = `${messageId}:${index}`
  try {
    const result = await undoRemoteAction(action.undo)
    const nextMessages = messages.value.map((m) => {
      if (m.id !== messageId) return m
      const actions = (m.meta?.actions || []).map((a, i) =>
        i === index ? { ...a, undone: true, undo: { ...a.undo, done: true } } : a,
      )
      return { ...m, meta: { ...m.meta, actions } }
    })
    persistActive({
      messages: [
        ...nextMessages,
        {
          id: crypto.randomUUID(),
          role: 'gara',
          text: result.mensaje || 'Listo, deshecho.',
          meta: { undoNote: true },
        },
      ],
    })
    feedback.success('Deshecho')
  } catch (err) {
    feedback.warn(err.message || 'No pude deshacer')
    persistActive({
      messages: [
        ...messages.value,
        {
          id: crypto.randomUUID(),
          role: 'system',
          text: err.message || 'No pude deshacerlo',
        },
      ],
    })
  } finally {
    undoingKey.value = ''
  }
}

async function maybeLockTitle() {
  const conv = active.value
  if (!conv || conv.titleLocked) return
  const userMsgs = (conv.messages || []).filter((m) => m.role === 'user')
  if (userMsgs.length !== 1) return
  try {
    const payload = conv.messages
      .filter((m) => m.role === 'user' || m.role === 'gara')
      .slice(0, 4)
      .map((m) => ({
        role: m.role === 'gara' ? 'assistant' : 'user',
        content: m.text,
      }))
    const { title } = await fetchChatTitle(payload)
    if (title) persistActive({ title, titleLocked: true })
  } catch {
    /* keep derived title */
  }
}

function onKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    if (!sending.value) submit()
  }
}

function onMicClick() {
  inputEl.value?.blur()
  if (speaking.value) {
    voice.stopSpeaking()
    if (voiceMode.value) voice.resumeListening()
    return
  }
  toggleDictation()
}

function toggleDictation() {
  voiceError.value = ''
  if (!voiceCaps.stt) {
    voiceError.value = 'Dictado no disponible aquí. Prueba Chrome, Edge o Safari reciente.'
    return
  }
  if (listening.value) {
    voice.stopListening()
    return
  }
  if (!voiceMode.value) {
    voice.startListening({ conversation: false })
  } else {
    voice.startListening({ conversation: true })
  }
}

function toggleVoiceMode() {
  voiceError.value = ''
  if (!voiceCaps.supported) {
    voiceError.value = 'Conversación por voz no disponible aquí. Prueba Chrome, Edge o Safari reciente.'
    return
  }
  voiceMode.value = !voiceMode.value
  if (voiceMode.value) {
    ttsEnabled.value = true
    saveDevicePrefs()
    voice.startListening({ conversation: true })
  } else {
    voice.stopListening()
    voice.stopSpeaking()
  }
}

async function copyMessage(m) {
  try {
    await navigator.clipboard.writeText(m.text || '')
    copiedId.value = m.id
    feedback.soft('Copiado')
    setTimeout(() => {
      if (copiedId.value === m.id) copiedId.value = null
    }, 1400)
  } catch {
    feedback.warn('No pude copiar')
  }
  focusInput()
}

function formatTime(ts) {
  try {
    return new Intl.DateTimeFormat('es', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: 'short',
    }).format(ts)
  } catch {
    return ''
  }
}
</script>

<template>
  <AuthScreen v-if="ready && !user" @done="onAuthed" @open-legal="legalKind = $event" />
  <BootSplash v-else-if="!ready" />
  <div
    v-else
    ref="appRoot"
    class="app"
    :data-sidebar="sidebarOpen ? 'open' : 'closed'"
    :data-sidebar-dragging="sidebarDragging ? 'true' : 'false'"
    :data-voice="voiceMode"
    :data-voice-active="voiceHudOpen ? 'true' : 'false'"
    :data-mood="chatMood"
    @pointerdown="onSidebarGestureStart"
    @pointermove="onSidebarGestureMove"
    @pointerup="onSidebarGestureEnd"
    @pointercancel="onSidebarGestureEnd"
  >
    <Transition name="onboard">
      <Onboarding v-if="showOnboarding" @done="finishOnboarding" />
    </Transition>
    <div class="fx" aria-hidden="true">
      <div class="fx-orbs">
        <div class="wash wash-a" />
        <div class="wash wash-b" />
        <div class="wash wash-c" />
        <div class="wash wash-d" />
      </div>
      <div class="mood-layer" data-mood="composing">
        <span class="mood-blob mb1" />
        <span class="mood-blob mb2" />
      </div>
      <div class="mood-layer" data-mood="thinking">
        <span class="mood-blob mb1" />
        <span class="mood-blob mb2" />
      </div>
      <div class="mood-layer" data-mood="responding">
        <span class="mood-blob mb1" />
        <span class="mood-blob mb2" />
      </div>
    </div>

    <Transition name="scrim">
      <div
        v-if="sidebarOpen"
        class="scrim"
        aria-hidden="true"
        @click="onScrimClick"
      />
    </Transition>

    <aside class="sidebar">
      <div v-if="isCompact" class="side-top">
        <button
          type="button"
          class="icon-btn side-close"
          aria-label="Cerrar panel"
          @click="sidebarOpen = false"
        >
          ✕
        </button>
        <button
          v-if="auth.canViewAnalytics"
          type="button"
          class="ghost-save"
          title="Analíticas"
          aria-label="Analíticas"
          @click="showAnalytics = true"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              fill="currentColor"
              d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 8h2v-6H7v6zm0-4h2V7H7v2zm4 8h2v-8h-2v8zm0-6h2V7h-2v2zm4 6h2v-4h-2v4zm0-2h2V7h-2v2z"
            />
          </svg>
        </button>
      </div>

      <p class="side-label">Conversaciones</p>
      <label class="conv-search">
        <span class="sr-only">Buscar conversaciones</span>
        <input v-model="convQuery" type="search" placeholder="Buscar…" />
      </label>
      <p v-if="convQuery.trim() && !visibleConversations.length" class="conv-empty">
        Nada con «{{ convQuery.trim() }}»
      </p>
      <ul class="conv-list">
        <li
          v-for="c in visibleConversations"
          :key="c.id"
          class="conv-row"
          :data-dragging="swipeDragId === c.id"
          :data-revealed="swipeOpenId === c.id"
        >
          <button
            v-if="isCompact"
            type="button"
            class="conv-swipe-del"
            tabindex="-1"
            @click.stop="deleteChat(c.id)"
          >
            Eliminar
          </button>
          <div
            class="conv-front"
            :style="convFrontStyle(c.id)"
            @pointerdown="onSwipeStart($event, c.id)"
            @pointermove="onSwipeMove($event, c.id)"
            @pointerup="onSwipeEnd($event, c.id)"
            @pointercancel="onSwipeEnd($event, c.id)"
          >
            <input
              v-if="renamingId === c.id"
              v-model="renameDraft"
              class="rename-input"
              @keydown.enter.prevent="commitRename"
              @keydown.esc.prevent="cancelRename"
              @blur="commitRename"
            />
            <button
              v-else
              type="button"
              class="conv-item"
              :data-active="c.id === activeId"
              @click="onConvPick(c.id)"
              @dblclick.stop="startRename(c)"
            >
              <span class="conv-title">{{ c.title }}</span>
              <span class="conv-time">{{ formatTime(c.updatedAt) }}</span>
            </button>
            <div class="conv-more-wrap">
              <button
                type="button"
                class="conv-more"
                :data-open="menuOpenId === c.id"
                :aria-expanded="menuOpenId === c.id"
                aria-haspopup="menu"
                aria-label="Opciones de la conversación"
                @click.stop="toggleConvMenu(c.id)"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <circle cx="12" cy="5" r="1.7" fill="currentColor" />
                  <circle cx="12" cy="12" r="1.7" fill="currentColor" />
                  <circle cx="12" cy="19" r="1.7" fill="currentColor" />
                </svg>
              </button>
              <Transition name="pop">
                <div
                  v-if="menuOpenId === c.id"
                  class="conv-menu"
                  role="menu"
                >
                  <button type="button" role="menuitem" @click.stop="startRename(c)">
                    Renombrar
                  </button>
                  <button type="button" role="menuitem" class="danger" @click.stop="deleteChat(c.id)">
                    Eliminar
                  </button>
                </div>
              </Transition>
            </div>
          </div>
        </li>
      </ul>

      <div v-if="!isCompact" class="side-apps">
        <button
          v-if="auth.canViewAnalytics"
          type="button"
          class="app-pill"
          title="Analíticas"
          @click="showAnalytics = true"
        >
          Analíticas
        </button>
        <button
          v-for="a in apps"
          :key="a.key"
          type="button"
          class="app-pill"
          :data-linked="a.linked"
          :title="a.linked ? `${a.label} vinculada` : `Vincular ${a.label}`"
          @click="openAccount(a.key)"
        >
          {{ a.label }}
        </button>
      </div>

      <div class="side-foot">
        <button
          type="button"
          class="ghost-save account-btn"
          title="Cuenta y apps vinculadas"
          aria-label="Cuenta"
          @click="openAccount()"
        >
          {{ user?.name?.[0]?.toUpperCase() || '•' }}
        </button>
        <button
          type="button"
          class="ghost-save"
          :data-on="voiceMode"
          :aria-pressed="voiceMode"
          :disabled="!voiceCaps.supported"
          :title="voiceMode ? 'Salir del modo voz' : 'Modo voz manos libres'"
          :aria-label="voiceMode ? 'Salir del modo voz' : 'Modo voz manos libres'"
          @click="toggleVoiceMode()"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 3a4 4 0 0 1 4 4v1.5a4 4 0 1 1-8 0V7a4 4 0 0 1 4-4zm7 8.5a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.93V21h2v-2.57A7 7 0 0 0 19 11.5z"
            />
          </svg>
        </button>
        <button type="button" class="new-btn" @click="newChat">+ Nueva</button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <button
          ref="menuBtn"
          type="button"
          class="menu-btn"
          :aria-expanded="sidebarOpen"
          :aria-label="sidebarOpen ? 'Cerrar conversaciones' : 'Abrir conversaciones'"
          @click="toggleSidebar"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              fill="currentColor"
              d="M4 6h16v2H4V6zm0 5h16v2H4v-2zm0 5h16v2H4v-2z"
            />
          </svg>
        </button>
        <div class="topbar-actions">
          <button
            type="button"
            class="topbar-icon"
            aria-label="Nueva conversación"
            title="Nueva conversación"
            @click="newChat"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path
                fill="currentColor"
                d="M12 2.2 13.9 7l4.9 1.9-4.9 1.9L12 15.6l-1.9-4.8L5.2 8.9 10.1 7 12 2.2zm7.1 10.5 1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5z"
              />
            </svg>
          </button>
          <button
            type="button"
            class="topbar-icon account-top"
            aria-label="Cuenta"
            title="Cuenta"
            @click="openAccount()"
          >
            {{ user?.name?.[0]?.toUpperCase() || '•' }}
          </button>
        </div>
      </header>

      <section
        class="stage"
        :data-drop-active="dropActive"
        @dragenter.prevent="onChatDragEnter"
        @dragover.prevent="onChatDragOver"
        @dragleave="onChatDragLeave"
        @drop.prevent="onChatDrop"
      >
        <Transition name="drop">
          <div v-if="dropActive && !sending" class="drop-overlay" aria-hidden="true">
            <div class="drop-overlay-card">
              <span class="drop-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="40" height="40">
                  <path
                    fill="currentColor"
                    d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z"
                  />
                </svg>
              </span>
              <p class="drop-title">Suelta para adjuntar</p>
              <span class="drop-sub">Imagen, vídeo o documento</span>
            </div>
          </div>
        </Transition>
        <div
          ref="threadEl"
          class="thread"
          :data-fresh="isFreshThread ? 'true' : 'false'"
          role="log"
        >
          <ThreadHero
            v-if="isFreshThread"
            :name="displayName"
            :offline="!online"
          />
          <TransitionGroup name="msg">
            <div
              v-for="item in threadItems"
              :key="item.id"
              class="thread-block"
              :data-kind="item.kind"
            >
            <p v-if="item.kind === 'day'" class="day-mark">{{ item.label }}</p>
            <article
              v-else
              class="bubble"
              :data-role="item.msg.role"
              :data-mid="item.msg.id"
              :class="{ arriving: launchingId === item.msg.id }"
              v-show="!(item.msg.streaming && !item.msg.text && !(item.msg.meta?.actions || []).length)"
            >
              <DataVisuals
                v-if="item.msg.meta?.dataBlock?.visuals?.length && item.msg.role === 'gara'"
                :visuals="item.msg.meta.dataBlock.visuals"
              />
              <div
                v-if="item.msg.role === 'user' && item.msg.meta?.previewUrl"
                class="bubble-attachment"
              >
                <img
                  :src="item.msg.meta.previewUrl"
                  :alt="item.msg.meta.previewName || 'Adjunto'"
                  loading="lazy"
                />
              </div>
              <div
                v-else-if="item.msg.role === 'user' && item.msg.meta?.previewName && item.msg.meta?.attachment"
                class="bubble-attachment file"
              >
                <span class="bubble-file-icon" aria-hidden="true">📎</span>
                <span class="bubble-file-name">{{ item.msg.meta.previewName }}</span>
              </div>
              <div
                v-if="item.msg.text && item.msg.role !== 'user'"
                class="bubble-text bubble-rich"
                :data-stream="Boolean(item.msg.streaming)"
                v-html="richHtml(item.msg.text)"
              />
              <p
                v-else-if="item.msg.text"
                class="bubble-text"
                :data-stream="Boolean(item.msg.streaming)"
              >{{ item.msg.text }}</p>
              <p v-else-if="item.msg.streaming" class="bubble-text is-streaming">…</p>
              <details
                v-if="item.msg.meta?.dataBlock?.mensaje && item.msg.role === 'gara'"
                class="data-block"
                :open="expandedData === `db-${item.msg.id}`"
                @toggle="expandedData = $event.target.open ? `db-${item.msg.id}` : null"
              >
                <summary>Ver datos</summary>
                <div class="data-block-body bubble-rich" v-html="richHtml(item.msg.meta.dataBlock.mensaje)" />
              </details>
              <time v-if="item.msg.at && !item.msg.streaming" class="msg-time">{{ formatMsgClock(item.msg.at) }}</time>
              <div v-if="item.msg.meta?.actions?.length" class="cards">
                <ActionCard
                  v-for="(action, ai) in item.msg.meta.actions"
                  :key="`${item.msg.id}-${ai}`"
                  :style="{ '--in-delay': `${ai * 70}ms` }"
                  :card="action.card"
                  :undo="action.undo"
                  :undone="Boolean(action.undone)"
                  :undoing="undoingKey === `${item.msg.id}:${ai}`"
                  @undo="undoFromCard(item.msg.id, ai)"
                  @option="onCardOption($event, item.msg, action)"
                  @confirm="submit($event)"
                  @location="onAllowLocation"
                  @apply-checks="applyBought"
                />
              </div>
              <Transition name="pop">
                <div v-if="isPendingHost(item.msg)" class="thread-confirm">
                  <p>{{ confirmLabel() }}</p>
                  <div class="confirm-actions">
                    <button type="button" class="btn primary" :disabled="sending" @click="submit('sí')">
                      Sí
                    </button>
                    <button type="button" class="btn ghost" :disabled="sending" @click="submit('no')">
                      No
                    </button>
                  </div>
                </div>
              </Transition>
              <a
                v-if="item.msg.meta?.opens?.[0] && !(item.msg.meta?.actions || []).some((a) => a.card?.openUrl)"
                class="open-app"
                :href="item.msg.meta.opens[0].url"
                target="_blank"
                rel="noopener noreferrer"
              >
                Abrir {{ item.msg.meta.opens[0].label }}
              </a>
              <div class="msg-more">
                <button
                  type="button"
                  class="msg-more-btn"
                  :data-open="msgMenuId === item.msg.id"
                  :aria-label="copiedId === item.msg.id ? 'Copiado' : 'Opciones del mensaje'"
                  title="Opciones"
                  @pointerdown="keepComposerFocus"
                  @click="toggleMsgMenu(item.msg.id)"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <circle cx="5" cy="12" r="1.7" fill="currentColor" />
                    <circle cx="12" cy="12" r="1.7" fill="currentColor" />
                    <circle cx="19" cy="12" r="1.7" fill="currentColor" />
                  </svg>
                </button>
                <Transition name="pop">
                  <div v-if="msgMenuId === item.msg.id" class="msg-menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      @click="copyMessage(item.msg); msgMenuId = null"
                    >
                      {{ copiedId === item.msg.id ? 'Copiado' : 'Copiar' }}
                    </button>
                    <button
                      v-if="isLastUser(item.msg)"
                      type="button"
                      role="menuitem"
                      @click="editUserMessage(item.msg); msgMenuId = null"
                    >
                      Editar
                    </button>
                    <button
                      v-if="item.msg.role === 'gara' && (item.msg.meta?.regenerable || isLastGara(item.msg))"
                      type="button"
                      role="menuitem"
                      @click="regenerateFromMessage(item.msg)"
                    >
                      Regenerar
                    </button>
                    <button
                      v-if="item.msg.meta?.retryable"
                      type="button"
                      role="menuitem"
                      @click="retryFromMessage(item.msg); msgMenuId = null"
                    >
                      Reintentar
                    </button>
                  </div>
                </Transition>
              </div>
            </article>
            </div>
          </TransitionGroup>

          <Transition name="fade">
            <div
              v-if="sending"
              class="typing-wrap"
              :data-mood="/escribiendo|writing/i.test(streamPhase || '') ? 'responding' : 'thinking'"
              aria-live="polite"
            >
              <div class="typing" aria-hidden="true">
                <span /><span /><span />
              </div>
              <p class="phase-copy">{{ phaseCopy }}</p>
              <button type="button" class="stop-link" @click="stopChat">Parar</button>
            </div>
          </Transition>

        </div>

        <div class="composer-dock" :data-drop-active="dropActive">
          <p v-if="queued" class="queue-banner">
            {{
              queued === 1
                ? '1 mensaje guardado sin red.'
                : `${queued} mensajes guardados sin red.`
            }}
            <button type="button" class="stop-link" @click="flushOutbox(); feedback.haptic('light')">
              Enviar ahora
            </button>
          </p>
          <p v-if="voiceError && !voiceHudOpen" class="voice-error">{{ voiceError }}</p>
          <Transition name="attach">
            <div v-if="pendingFile" key="file" class="photo-preview file-preview">
              <div class="file-icon" aria-hidden="true">📎</div>
              <div class="photo-meta">
                <p>{{ pendingFile.name }}</p>
                <button type="button" class="photo-clear" @click="clearFile">Quitar</button>
              </div>
            </div>
            <div v-else-if="pendingImage" key="photo" class="photo-preview">
              <img :src="pendingImage.dataUrl" alt="Foto para iGym" />
              <div class="photo-meta">
                <p>Foto para iGym</p>
                <button type="button" class="photo-clear" @click="clearPhoto">Quitar</button>
              </div>
            </div>
          </Transition>
          <MediaAttachBar
            v-if="pendingFile || pendingImage"
            :file-name="pendingFile?.name || pendingImage?.name || 'Archivo'"
            :is-image="Boolean(pendingImage || pendingFile?.mime?.startsWith('image/'))"
            v-model:attachIntent="attachIntent"
            v-model:targetFormat="targetFormat"
          />
          <form
            class="composer"
            :data-speaking="speaking"
            :data-mood="chatMood"
            @submit.prevent="submit()"
          >
            <input
              ref="photoInputEl"
              class="sr-only"
              type="file"
              accept="image/*"
              @change="onPickPhoto"
            />
            <input
              ref="cameraInputEl"
              class="sr-only"
              type="file"
              accept="image/*"
              capture="environment"
              @change="onPickPhoto"
            />
            <input
              ref="fileInputEl"
              class="sr-only"
              type="file"
              accept="audio/*,video/*,image/*,.pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.mp3,.mp4,.mov,.mkv,.wav,.flac"
              @change="onPickFile"
            />
            <div class="attach-wrap">
              <Transition name="fan">
                <div v-if="attachOpen" class="attach-fan" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    class="action-btn attach-opt"
                    style="--i: 2"
                    aria-label="Archivo para convertir"
                    title="Convertir archivo"
                    @pointerdown="keepComposerFocus"
                    @click="fileInputEl?.click(); attachOpen = false"
                  >
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm-1 2 5 5h-5V4zM8 13h8v2H8v-2zm0 4h5v2H8v-2z"
                      />
                    </svg>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    class="action-btn attach-opt"
                    style="--i: 1"
                    aria-label="Cámara"
                    title="Cámara"
                    @pointerdown="keepComposerFocus"
                    @click="cameraInputEl?.click(); attachOpen = false"
                  >
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M9 3 7.17 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.17L15 3H9zm3 15a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-2a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"
                      />
                    </svg>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    class="action-btn attach-opt gallery"
                    style="--i: 0"
                    aria-label="Galería"
                    title="Galería"
                    @pointerdown="keepComposerFocus"
                    @click="photoInputEl?.click(); attachOpen = false"
                  >
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1 16 4.2-5.4 2.6 3.2 3.5-4.6L19 19H6zm2.5-9.5A1.75 1.75 0 1 0 8.5 6a1.75 1.75 0 0 0 0 3.5z"
                      />
                    </svg>
                  </button>
                </div>
              </Transition>
              <button
                type="button"
                class="action-btn attach"
                :disabled="sending"
                aria-label="Añadir adjunto"
                title="Añadir adjunto"
                :data-on="attachOpen"
                :aria-expanded="attachOpen"
                @pointerdown="keepComposerFocus"
                @click="toggleAttach"
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path fill="currentColor" d="M11 11V5h2v6h6v2h-6v6h-2v-6H5v-2z" />
                </svg>
              </button>
            </div>
            <label class="sr-only" for="gara-input">Mensaje</label>
            <textarea
              id="gara-input"
              ref="inputEl"
              v-model="input"
              rows="1"
              :placeholder="listening ? 'Te escucho…' : voiceMode ? 'Habla o escribe…' : pendingFile ? 'Di el formato (mp3, pdf, webp…)…' : pendingImage ? 'Añade un detalle o envía la foto…' : 'Pregunta a Gara…'"
              @keydown="onKeydown"
              @focus="composerFocused = true"
              @blur="onComposerBlur"
              @input="resizeInput"
            />
            <div class="composer-actions">
              <button
                type="button"
                class="action-btn mic"
                :data-on="listening || voiceMode"
                :disabled="!voiceCaps.stt || sending"
                :aria-label="speaking ? 'Callar' : listening ? 'Parar micrófono' : 'Dictar'"
                @pointerdown="keepComposerFocus"
                @click="onMicClick"
              >
                <span class="mic-pulse" aria-hidden="true" />
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2z"
                  />
                </svg>
              </button>
              <button
                v-if="canSend"
                ref="sendBtnEl"
                class="action-btn send"
                type="submit"
                aria-label="Enviar"
                @pointerdown="keepComposerFocus"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path fill="currentColor" d="M3.4 20.6 21 12 3.4 3.4l.1 6.8L14 12 3.5 13.8z" />
                </svg>
              </button>
              <button
                v-else
                type="button"
                class="action-btn live"
                :data-on="voiceMode"
                :disabled="!voiceCaps.supported || sending"
                :aria-pressed="voiceMode"
                :aria-label="voiceMode ? 'Salir del modo voz' : 'Modo voz manos libres'"
                :title="voiceMode ? 'Salir del modo voz' : 'Modo voz manos libres'"
                @pointerdown="keepComposerFocus"
                @click="toggleVoiceMode()"
              >
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path fill="currentColor" d="M7 16v-2h2v2H7zm4 0v-4h2v4h-2zm4 0V8h2v8h-2z" />
                </svg>
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
    <Transition name="voice-sheet">
      <VoiceListenOverlay
        v-if="voiceHudOpen"
        :turn="voiceTurn"
        :transcript="liveTranscript"
        :error="voiceError"
        :name="displayName"
        @stop="stopVoiceHud"
        @ready="onVoiceHudReady"
        @barge="onVoiceHudBarge"
      />
    </Transition>
    <AccountPanel
      :open="accountOpen"
      :focus-app="accountFocus"
      :status="status"
      :tts-enabled="ttsEnabled"
      :memory="memory"
      @close="accountOpen = false; accountFocus = ''"
      @toggle-tts="toggleTts"
      @save-memory="persistMemoryPatch"
      @save-device-prefs="saveDevicePrefs"
      @preview-voice="previewVoice"
      @wipe-chats="wipeChats"
      @open-legal="legalKind = $event"
      @reset-consent="cookies.reset()"
      @request-notify="requestNotify"
      @export-data="downloadMyData"
      @delete-account="deleteMyAccount"
    />
    <AnalyticsDashboard :open="showAnalytics" @close="showAnalytics = false" />
    <ToastHost />
  </div>
  <Transition name="lift">
    <CookieBanner
      v-if="cookies.needed()"
      @accept="cookies.acceptAll(); feedback.soft('Preferencias guardadas')"
      @essentials="cookies.essentialsOnly(); feedback.soft('Solo esenciales')"
      @open="legalKind = $event"
    />
  </Transition>
  <Transition name="sheet">
    <LegalSheet
      v-if="legalKind"
      :kind="legalKind"
      :doc="legalDoc"
      @close="legalKind = ''"
      @switch="legalKind = $event"
    />
  </Transition>
</template>

<style scoped>
.app {
  --pad: clamp(0.75rem, 2.2vw, 1.35rem);
  --sidebar-w: 300px;
  position: relative;
  height: 100%;
  max-height: 100%;
  min-height: 0;
  display: grid;
  grid-template-columns: var(--sidebar-w) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  overflow: hidden;
  color: var(--ink);
}

.app[data-sidebar='closed'] {
  grid-template-columns: minmax(0, 1fr);
}

.app[data-voice-active='true'] .main {
  transform: scale(0.978) translateY(2px);
  filter: saturate(0.9) blur(2px);
  opacity: 0.7;
  pointer-events: none;
  transition:
    transform 0.72s var(--ease-spring),
    filter 0.62s var(--ease-out),
    opacity 0.62s var(--ease-out);
}

.app[data-voice-active='true'] .sidebar {
  filter: blur(2px);
  opacity: 0.55;
  pointer-events: none;
  transition: filter 0.55s ease, opacity 0.55s ease;
}

.app .main,
.app .sidebar {
  transition:
    transform 0.62s var(--ease-spring),
    filter 0.55s var(--ease-out),
    opacity 0.55s var(--ease-out);
}

.fx {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: var(--app-wash, linear-gradient(180deg, #ffffff 0%, #ffffff 52%, #f4fbfe 78%, #eaf6fc 100%));
  overflow: hidden;
}

.fx::after {
  content: '';
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse 95% 55% at 50% 88%, rgba(186, 224, 245, 0.28) 0%, transparent 62%),
    radial-gradient(ellipse 70% 40% at 18% 72%, rgba(200, 230, 252, 0.16) 0%, transparent 58%);
  pointer-events: none;
}

/* Orbes: solo zona baja; el tope queda blanco limpio tipo Gemini */
.fx-orbs {
  position: absolute;
  inset: 0;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    transparent 30%,
    rgba(0, 0, 0, 0.12) 44%,
    #000 62%
  );
  mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    transparent 30%,
    rgba(0, 0, 0, 0.12) 44%,
    #000 62%
  );
}

.wash {
  position: absolute;
  border-radius: 50%;
  filter: blur(110px);
  opacity: 0.07;
  animation: drift 26s ease-in-out infinite alternate;
  transition: opacity 1.1s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}
.wash-a {
  width: 42vmax;
  height: 42vmax;
  left: -16%;
  top: 38%;
  background: color-mix(in srgb, #7dd3f0 42%, transparent);
}
.wash-b {
  width: 34vmax;
  height: 34vmax;
  right: -14%;
  top: 48%;
  background: color-mix(in srgb, #b8a8f0 28%, transparent);
  animation-delay: -9s;
}
.wash-c {
  width: 30vmax;
  height: 30vmax;
  left: 28%;
  bottom: -18%;
  top: auto;
  background: color-mix(in srgb, #9adcf5 36%, transparent);
  animation-delay: -4s;
}
.wash-d {
  width: 26vmax;
  height: 26vmax;
  right: 18%;
  bottom: 8%;
  top: auto;
  background: color-mix(in srgb, #f0c4d8 22%, transparent);
  animation-delay: -14s;
  opacity: 0.06;
}

/* Capas de ambiente: crossfade real (opacity/transform sí interpolan) */
.mood-layer {
  position: absolute;
  inset: 0;
  opacity: 0;
  transform: scale(1.04);
  filter: saturate(0.7);
  transition:
    opacity 1.05s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 1.2s var(--ease-spring, cubic-bezier(0.28, 1.15, 0.42, 1)),
    filter 1.05s ease;
  will-change: opacity, transform;
  pointer-events: none;
  -webkit-mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    transparent 18%,
    rgba(0, 0, 0, 0.35) 32%,
    #000 52%
  );
  mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    transparent 18%,
    rgba(0, 0, 0, 0.35) 32%,
    #000 52%
  );
}
.mood-layer::before {
  content: '';
  position: absolute;
  inset: 28% 8% 4%;
  border-radius: 45%;
  filter: blur(56px);
  opacity: 0.45;
}
.mood-blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(64px);
  opacity: 0.22;
  transform: translate3d(0, 0, 0) scale(0.92);
  transition: transform 1.25s var(--ease-spring, cubic-bezier(0.28, 1.15, 0.42, 1));
}
.mood-layer .mb1 {
  width: min(62vw, 24rem);
  height: min(62vw, 24rem);
  left: -6%;
  top: 42%;
}
.mood-layer .mb2 {
  width: min(70vw, 28rem);
  height: min(70vw, 28rem);
  right: -12%;
  bottom: -4%;
  top: auto;
}

.mood-layer[data-mood='composing']::before {
  background: radial-gradient(
    ellipse 70% 45% at 50% 88%,
    color-mix(in srgb, #4ecaf5 22%, transparent),
    transparent 72%
  );
}
.mood-layer[data-mood='composing'] .mb1 {
  background: color-mix(in srgb, #4ecaf5 38%, transparent);
}
.mood-layer[data-mood='composing'] .mb2 {
  background: color-mix(in srgb, #1aade6 28%, transparent);
  top: auto;
}

.mood-layer[data-mood='thinking']::before {
  background: radial-gradient(
    ellipse 65% 50% at 48% 72%,
    color-mix(in srgb, var(--sea) 14%, transparent),
    transparent 70%
  );
}
.mood-layer[data-mood='thinking'] .mb1 {
  background: color-mix(in srgb, var(--sea) 26%, transparent);
  left: 10%;
  top: 48%;
}
.mood-layer[data-mood='thinking'] .mb2 {
  background: color-mix(in srgb, #7dd3f0 20%, transparent);
  right: 2%;
  bottom: 12%;
}

.mood-layer[data-mood='responding']::before {
  background: radial-gradient(
    ellipse 70% 48% at 42% 78%,
    color-mix(in srgb, var(--sea) 16%, transparent),
    transparent 68%
  );
}
.mood-layer[data-mood='responding'] .mb1 {
  background: color-mix(in srgb, var(--sea) 28%, transparent);
  left: 6%;
  top: 46%;
}
.mood-layer[data-mood='responding'] .mb2 {
  background: color-mix(in srgb, #9adcf5 22%, transparent);
  right: -6%;
  bottom: 6%;
}

.app[data-mood='composing'] .mood-layer[data-mood='composing'],
.app[data-mood='thinking'] .mood-layer[data-mood='thinking'],
.app[data-mood='responding'] .mood-layer[data-mood='responding'] {
  opacity: 1;
  transform: scale(1);
  filter: saturate(0.85);
}
.app[data-mood='composing'] .mood-layer[data-mood='composing'] .mood-blob,
.app[data-mood='thinking'] .mood-layer[data-mood='thinking'] .mood-blob,
.app[data-mood='responding'] .mood-layer[data-mood='responding'] .mood-blob {
  transform: translate3d(0, 0, 0) scale(1);
  animation: mood-breathe 5.5s ease-in-out infinite alternate;
}
.app[data-mood='thinking'] .mood-layer[data-mood='thinking'] .mood-blob {
  animation-duration: 8s;
}
.app[data-mood='responding'] .mood-layer[data-mood='responding'] .mood-blob {
  animation-duration: 3.8s;
}

.app[data-mood='composing'] .wash {
  opacity: 0.12;
  transition-duration: 1s;
}
.app[data-mood='thinking'] .wash {
  opacity: 0.09;
  transition-duration: 1.1s;
}
.app[data-mood='responding'] .wash {
  opacity: 0.11;
  transition-duration: 0.9s;
}

html[data-theme='dark'] .mood-layer[data-mood='composing']::before {
  background: radial-gradient(
    ellipse 70% 45% at 50% 92%,
    color-mix(in srgb, #4ecaf5 48%, transparent),
    transparent 70%
  );
}
html[data-theme='dark'] .mood-layer[data-mood='thinking']::before {
  background: radial-gradient(
    ellipse 65% 50% at 48% 42%,
    color-mix(in srgb, var(--sea) 34%, transparent),
    transparent 68%
  );
}
html[data-theme='dark'] .mood-layer[data-mood='responding']::before {
  background: radial-gradient(
    ellipse 70% 48% at 38% 32%,
    color-mix(in srgb, var(--sea) 38%, transparent),
    transparent 66%
  );
}

.scrim {
  display: none;
}

.sidebar,
.main {
  position: relative;
  z-index: 1;
}

.sidebar {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: calc(var(--pad) + env(safe-area-inset-top, 0px)) var(--pad) calc(var(--pad) + env(safe-area-inset-bottom, 0px));
  border-right: 1px solid var(--bar-border);
  background: var(--bar-bg);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
}

.side-top {
  display: flex;
  gap: 0.45rem;
  align-items: center;
  min-width: 0;
}

.side-foot {
  display: flex;
  gap: 0.35rem;
  align-items: center;
  min-width: 0;
  margin-top: auto;
  padding-top: 0.55rem;
  flex-shrink: 0;
}

.side-foot .new-btn {
  flex: 1 1 auto;
  margin-left: 0.1rem;
}

.side-foot .ghost-save {
  flex-shrink: 0;
}

.new-btn {
  flex: 1 1 auto;
  min-width: 0;
  max-width: 100%;
  border: 0;
  border-radius: var(--radius-btn);
  padding: 0.65rem 0.75rem;
  font-weight: 700;
  font-size: 0.9rem;
  line-height: 1.1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  color: #fff;
  background: var(--sea-deep);
  box-shadow: 0 8px 18px color-mix(in srgb, var(--sea-deep) 28%, transparent);
  touch-action: manipulation;
  transition: transform var(--dur-med) var(--ease-spring), background var(--dur-fast) ease, box-shadow var(--dur-med) var(--ease-out);
}
.new-btn:active {
  transform: scale(var(--press-scale));
  background: var(--sea);
}

.icon-btn,
.ghost-save {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: var(--radius-btn);
  cursor: pointer;
  touch-action: manipulation;
  transition: transform var(--dur-fast) var(--ease-spring), background var(--dur-fast) ease, opacity var(--dur-fast) ease;
}
.icon-btn:active,
.ghost-save:active,
.menu-btn:active {
  transform: scale(var(--press-scale));
  background: var(--sea-soft);
}

.icon-btn {
  width: var(--tap);
  height: var(--tap);
  flex-shrink: 0;
}

.menu-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--tap);
  min-width: var(--tap);
  height: var(--tap);
  padding: 0;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--sea-deep);
  border-radius: var(--radius-btn);
  cursor: pointer;
  flex-shrink: 0;
  box-shadow: 0 4px 12px rgba(74, 150, 192, 0.1);
  touch-action: manipulation;
  transition: transform var(--dur-fast) var(--ease-press), background var(--dur-fast) ease;
}

.ghost-save {
  width: var(--tap);
  height: var(--tap);
  display: grid;
  place-items: center;
  font-size: 0.95rem;
  opacity: 0.8;
  flex-shrink: 0;
}
.ghost-save[data-on='true'] {
  border-color: rgba(107, 176, 214, 0.45);
  background: var(--sea-soft);
  opacity: 1;
}
.ghost-save:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.account-btn {
  font-weight: 700;
  font-size: 0.85rem;
  color: var(--sea-deep);
  opacity: 1;
  background: var(--sea-soft);
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  margin-bottom: 0.15rem;
  padding: 0.15rem 0 0;
  z-index: 2;
  width: 100%;
  min-height: var(--tap);
  gap: 0.5rem;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
  margin-left: auto;
}

.topbar-icon {
  display: inline-grid;
  place-items: center;
  width: var(--tap);
  min-width: var(--tap);
  height: var(--tap);
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink);
  cursor: pointer;
  flex-shrink: 0;
  touch-action: manipulation;
  transition: background var(--dur-fast) ease, transform var(--dur-fast) var(--ease-press);
}

.topbar-icon:active {
  transform: scale(var(--press-scale));
  background: color-mix(in srgb, var(--sea-soft) 55%, transparent);
}

.topbar-icon.account-top {
  font-weight: 700;
  font-size: 0.85rem;
  color: var(--sea-deep);
  background: var(--sea-soft);
}

.topbar .menu-btn {
  border: 1px solid color-mix(in srgb, var(--line) 55%, transparent);
  background: #ffffff;
  color: var(--ink);
  box-shadow: 0 1px 3px rgba(16, 42, 58, 0.06);
}

.side-label {
  margin: 0.35rem 0 0;
  font-size: 0.68rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--mist);
}
.conv-search input {
  width: 100%;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: var(--radius-card);
  padding: 0.5rem 0.7rem;
  font-size: 0.85rem;
}
.conv-search input:focus {
  outline: none;
  border-color: var(--sea);
}
.conv-empty {
  margin: 0.15rem 0 0;
  font-size: 0.82rem;
  color: var(--mist);
}
.rename-input {
  width: 100%;
  min-width: 0;
  align-self: center;
  margin: 0.35rem 0.4rem;
  border: 1px solid var(--sea);
  border-radius: 0.5rem;
  padding: 0.35rem 0.45rem;
  font: inherit;
  font-size: 0.9rem;
  background: var(--surface);
  color: var(--ink);
}

.conv-list {
  list-style: none;
  margin: 0;
  padding: 0;
  overflow: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.conv-list::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

.conv-row {
  position: relative;
  border-radius: var(--radius-card);
}
.conv-row:has(.conv-swipe-del) {
  overflow: hidden;
}
.conv-row:has(.conv-menu),
.conv-row:has(.rename-input) {
  overflow: visible;
  z-index: 5;
}

.conv-swipe-del {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 92px;
  border: 0;
  border-radius: 0 var(--radius-card) var(--radius-card) 0;
  background: #c4554a;
  color: #fff;
  font-weight: 700;
  font-size: 0.78rem;
  cursor: pointer;
  z-index: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 0.35rem;
  -webkit-tap-highlight-color: transparent;
}

.conv-front {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: stretch;
  background: color-mix(in srgb, var(--surface) 92%, var(--foam));
  isolation: isolate;
  border-radius: var(--radius-card);
  transition: transform var(--dur-med) var(--ease-spring), border-radius var(--dur-fast) ease;
  touch-action: pan-y;
}
.conv-row[data-revealed='true'] .conv-front,
.conv-row[data-dragging='true'] .conv-front,
.conv-row[data-revealed='true'] .conv-item,
.conv-row[data-dragging='true'] .conv-item {
  border-radius: var(--radius-card) 0 0 var(--radius-card);
}
.conv-row[data-dragging='true'] .conv-front {
  transition: none;
}
.conv-row[data-dragging='true'] .conv-item:active {
  transform: none;
}

.conv-item {
  text-align: left;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  border-radius: var(--radius-card);
  padding: 0.7rem 0.75rem;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  transition: background var(--dur-fast), border-color var(--dur-fast), transform var(--dur-fast) var(--ease-press);
}
.conv-item:active {
  transform: scale(var(--press-scale));
  background: var(--sea-soft);
}
.conv-item[data-active='true'] {
  border-color: color-mix(in srgb, var(--sea) 45%, var(--line));
  background: var(--sea-soft);
}
.conv-title {
  font-size: 0.9rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.conv-time {
  font-size: 0.7rem;
  color: var(--mist);
}

.conv-more-wrap {
  position: relative;
  display: grid;
  place-items: center;
  padding-right: 0.2rem;
}
.conv-more {
  width: 2.15rem;
  height: 2.15rem;
  border: 0;
  border-radius: var(--radius-btn);
  background: transparent;
  color: var(--mist);
  cursor: pointer;
  display: grid;
  place-items: center;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-press), opacity var(--dur-fast) ease;
}
.conv-more[data-open='true'],
.conv-more:focus-visible {
  background: var(--sea-soft);
  color: var(--ink);
}
.conv-more:active {
  transform: scale(var(--press-scale));
}

.conv-menu {
  position: absolute;
  top: calc(100% - 0.2rem);
  right: 0.15rem;
  z-index: 8;
  min-width: 9.2rem;
  padding: 0.28rem;
  border-radius: var(--radius-card);
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
}
.conv-menu button {
  width: 100%;
  text-align: left;
  border: 0;
  background: none;
  color: var(--ink);
  font-weight: 700;
  font-size: 0.86rem;
  padding: 0.55rem 0.7rem;
  border-radius: var(--radius-chip);
  cursor: pointer;
  transition: background 0.18s ease;
}
.conv-menu button.danger {
  color: #c4554a;
}
.conv-menu button:active {
  background: var(--sea-soft);
}
.conv-menu button.danger:active {
  background: color-mix(in srgb, #c4554a 12%, transparent);
}

.side-apps {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding-top: 0.4rem;
  flex-shrink: 0;
}
.app-pill {
  font-size: 0.68rem;
  padding: 0.28rem 0.55rem;
  border-radius: var(--radius-btn);
  border: 1px solid var(--line);
  color: var(--ink-soft);
  background: var(--surface);
  cursor: pointer;
  touch-action: manipulation;
  transition: transform var(--dur-fast) var(--ease-press), background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}
.app-pill:active {
  transform: scale(var(--press-scale));
  background: var(--sea-soft);
}
.app-pill[data-linked='true'] {
  border-color: rgba(47, 125, 87, 0.35);
  color: #2f7d57;
  background: rgba(47, 125, 87, 0.08);
}

.main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  height: 100%;
  max-height: 100%;
  overflow: hidden;
  padding: var(--pad) var(--pad) 1.15rem;
  touch-action: pan-y;
}

.brand-block {
  text-align: center;
  min-width: 0;
}

.wordmark {
  margin: 0;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: clamp(1.45rem, 3vw, 1.85rem);
  line-height: 1;
  letter-spacing: -0.03em;
  color: var(--sea-deep);
}

.chat-name {
  display: block;
  width: 100%;
  margin: 0.28rem 0 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink-soft);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}
.chat-name:focus-visible {
  outline: none;
  color: var(--sea-deep);
}
.chat-rename {
  width: min(100%, 16rem);
  margin: 0.25rem auto 0;
  text-align: center;
}

.tagline {
  margin: 0.4rem 0 0;
  color: var(--ink-soft);
  font-size: clamp(0.85rem, 2.4vw, 0.98rem);
}

.stage {
  width: 100%;
  max-width: var(--chat-col);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0;
  flex: 1 1 auto;
  min-height: 0;
  overflow: visible;
  position: relative;
}
.stage[data-drop-active='true'] .thread {
  transform: scale(0.992);
  filter: saturate(0.92);
}
.stage[data-drop-active='true'] .composer {
  border-color: color-mix(in srgb, var(--sea) 55%, var(--line));
  background: color-mix(in srgb, var(--sea-soft) 72%, var(--surface));
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--sea) 28%, transparent),
    0 8px 24px color-mix(in srgb, var(--sea) 18%, transparent);
  animation: drop-composer-pulse 1.6s ease-in-out infinite;
}
.drop-overlay {
  position: absolute;
  inset: 0;
  z-index: 6;
  display: grid;
  place-items: center;
  padding: 1rem;
  pointer-events: none;
  background: color-mix(in srgb, var(--sea-soft) 42%, transparent);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  border: 2px dashed color-mix(in srgb, var(--sea) 38%, var(--line));
  border-radius: var(--radius-card);
  animation: drop-overlay-in 0.28s var(--ease-spring) both;
}
.drop-overlay-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  padding: 1.1rem 1.35rem;
  border-radius: calc(var(--radius-card) + 4px);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  border: 1px solid color-mix(in srgb, var(--sea) 35%, var(--line));
  box-shadow:
    0 10px 28px color-mix(in srgb, var(--sea-deep) 14%, transparent),
    var(--glass-shine);
  animation: drop-card-float 2.2s ease-in-out infinite;
}
.drop-icon {
  display: grid;
  place-items: center;
  width: 3.4rem;
  height: 3.4rem;
  border-radius: 999px;
  color: var(--sea-deep);
  background: color-mix(in srgb, var(--sea-soft) 90%, transparent);
  animation: drop-icon-pop 0.45s var(--ease-spring) both;
}
.drop-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 800;
  color: var(--ink);
}
.drop-sub {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink-soft);
}
.drop-enter-active,
.drop-leave-active {
  transition: opacity 0.28s var(--ease-out);
}
.drop-enter-from,
.drop-leave-to {
  opacity: 0;
}
.drop-enter-active .drop-overlay-card,
.drop-leave-active .drop-overlay-card {
  transition:
    transform 0.58s cubic-bezier(0.22, 1.25, 0.36, 1),
    clip-path 0.58s cubic-bezier(0.22, 1.25, 0.36, 1),
    opacity 0.34s ease,
    filter 0.34s ease,
    border-radius 0.48s cubic-bezier(0.28, 1.2, 0.42, 1);
}
.drop-enter-from .drop-overlay-card,
.drop-leave-to .drop-overlay-card {
  opacity: 0;
  transform: scale(0.12);
  clip-path: circle(0% at 50% 50%);
  border-radius: 999px;
  filter: blur(8px);
}
.attach-enter-active {
  transition:
    opacity 0.3s var(--ease-out),
    transform 0.55s cubic-bezier(0.22, 1.25, 0.36, 1),
    clip-path 0.55s cubic-bezier(0.22, 1.25, 0.36, 1),
    filter 0.3s ease;
}
.attach-leave-active {
  transition:
    opacity 0.22s ease,
    transform 0.4s cubic-bezier(0.22, 1.25, 0.36, 1),
    clip-path 0.4s cubic-bezier(0.22, 1.25, 0.36, 1),
    filter 0.22s ease;
}
.attach-enter-from {
  opacity: 0;
  transform: scale(0.14);
  clip-path: circle(0% at 50% 100%);
  filter: blur(5px);
  border-radius: 999px;
}
.attach-leave-to {
  opacity: 0;
  transform: scale(0.2);
  clip-path: circle(0% at 50% 0%);
  filter: blur(4px);
}
.attach-move {
  transition: transform 0.28s var(--ease-spring);
}
@keyframes drop-overlay-in {
  from {
    opacity: 0;
    backdrop-filter: blur(0);
  }
  to {
    opacity: 1;
    backdrop-filter: blur(3px);
  }
}
@keyframes drop-card-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-5px);
  }
}
@keyframes drop-icon-pop {
  from {
    opacity: 0;
    transform: scale(0.72);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
@keyframes drop-composer-pulse {
  0%,
  100% {
    box-shadow:
      0 0 0 2px color-mix(in srgb, var(--sea) 28%, transparent),
      0 8px 24px color-mix(in srgb, var(--sea) 18%, transparent);
  }
  50% {
    box-shadow:
      0 0 0 4px color-mix(in srgb, var(--sea) 22%, transparent),
      0 12px 28px color-mix(in srgb, var(--sea) 24%, transparent);
  }
}

.thread[data-fresh='true'] {
  justify-content: flex-start;
  align-items: center;
  padding-top: clamp(4.75rem, 24vh, 8.5rem);
  padding-bottom: 0;
  -webkit-mask-image: none;
  mask-image: none;
}

.thread {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 1.05rem 0.05rem 1.25rem;
  scroll-behavior: smooth;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  -ms-overflow-style: none;
  transition:
    padding-bottom 0.32s var(--ease-out),
    transform 0.32s var(--ease-spring),
    filter 0.32s var(--ease-out);
  -webkit-mask-image: linear-gradient(
    to bottom,
    transparent 0,
    #000 1.2rem,
    #000 calc(100% - 1.45rem),
    transparent 100%
  );
  mask-image: linear-gradient(
    to bottom,
    transparent 0,
    #000 1.2rem,
    #000 calc(100% - 1.45rem),
    transparent 100%
  );
}
.thread[data-flying='true'] {
  padding-bottom: 4.25rem;
  scroll-behavior: auto;
  transition: none;
}
.thread[data-flying='settle'] {
  padding-bottom: 1.25rem;
  scroll-behavior: auto;
  transition: padding-bottom 0.28s var(--ease-out);
}
.thread::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

.composer-dock {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.35rem 0 max(0.35rem, var(--safe-bottom));
  overflow: visible;
  background: transparent;
  z-index: 3;
}
.composer-dock[data-drop-active='true'] .composer {
  border-color: color-mix(in srgb, var(--sea) 55%, var(--line));
}

.photo-preview {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0 0.15rem 0.4rem;
}
.photo-preview img {
  width: 5.2rem;
  height: 5.2rem;
  object-fit: cover;
  border-radius: var(--radius-card);
  border: 1px solid var(--line);
  animation: attach-thumb-in 0.38s var(--ease-spring) both;
}
.file-preview .file-icon {
  width: 3.2rem;
  height: 3.2rem;
  display: grid;
  place-items: center;
  font-size: 1.6rem;
  border-radius: var(--radius-card);
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--mist) 12%, transparent);
  animation: attach-thumb-in 0.38s var(--ease-spring) both;
}
@keyframes attach-thumb-in {
  from {
    opacity: 0;
    transform: scale(0.88) rotate(-4deg);
  }
  to {
    opacity: 1;
    transform: scale(1) rotate(0deg);
  }
}
.queue-banner {
  margin: 0;
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--ink);
  background: var(--sea-soft);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  padding: 0.55rem 0.75rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.bubble {
  position: relative;
  width: fit-content;
  max-width: var(--bubble-max);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.4rem;
}
.bubble[data-role='gara']:has(.data-visuals),
.bubble[data-role='gara']:has(.rt-table-wrap) {
  width: 100%;
  max-width: 100%;
  min-width: min(100%, 20rem);
}
.bubble[data-role='user'] {
  align-self: flex-end;
}
.bubble[data-role='gara'],
.bubble[data-role='system'] {
  align-self: flex-start;
}

.bubble-text {
  margin: 0;
  white-space: pre-wrap;
  line-height: 1.55;
  padding: 0.85rem 2.15rem 0.85rem 1rem;
  border-radius: var(--radius-bubble);
  font-size: 0.98rem;
}

.bubble-rich {
  white-space: normal;
  word-break: break-word;
}
.bubble-rich .rt-p,
.bubble-rich .rt-li,
.bubble-rich .rt-h1,
.bubble-rich .rt-h2,
.bubble-rich .rt-h3 {
  margin: 0;
}
.bubble-rich .rt-gap {
  height: 0.55rem;
}
.bubble-rich .rt-h1 {
  font-size: 1.18em;
  font-weight: 780;
  letter-spacing: -0.01em;
  line-height: 1.3;
  margin-bottom: 0.2rem;
}
.bubble-rich .rt-h2 {
  font-size: 1.06em;
  font-weight: 750;
  line-height: 1.35;
  margin: 0.15rem 0 0.1rem;
}
.bubble-rich .rt-h3 {
  font-size: 0.98em;
  font-weight: 700;
  color: color-mix(in srgb, var(--ink) 88%, var(--ink-soft));
  margin: 0.1rem 0;
}
.bubble-rich .rt-li {
  font-size: 0.94em;
  line-height: 1.5;
  padding-left: 0.1rem;
  color: color-mix(in srgb, var(--ink) 92%, var(--ink-soft));
}
.bubble-rich .rt-p + .rt-h2,
.bubble-rich .rt-li + .rt-h2,
.bubble-rich .rt-gap + .rt-h2 {
  margin-top: 0.35rem;
}
.bubble-rich strong {
  font-weight: 750;
  color: inherit;
}
.bubble-rich em {
  font-style: italic;
  color: color-mix(in srgb, var(--ink) 82%, var(--ink-soft));
}
.bubble-rich code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.9em;
  padding: 0.05em 0.28em;
  border-radius: 0.3em;
  background: color-mix(in srgb, var(--sea-soft) 55%, transparent);
}

.bubble-rich .rt-table-wrap {
  margin: 0.55rem 0 0.2rem;
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  border-radius: 0.85rem;
  border: 0.5px solid color-mix(in srgb, var(--line) 85%, var(--sea));
  background: color-mix(in srgb, var(--surface) 88%, var(--sea-soft));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.55);
}
.bubble-rich .rt-table {
  width: 100%;
  min-width: 0;
  border-collapse: collapse;
  font-size: 0.86em;
  line-height: 1.35;
}
.bubble-rich .rt-table th,
.bubble-rich .rt-table td {
  padding: 0.48rem 0.62rem;
  text-align: left;
  vertical-align: top;
  border-bottom: 0.5px solid color-mix(in srgb, var(--line) 80%, transparent);
}
.bubble-rich .rt-table th {
  font-weight: 720;
  font-size: 0.78em;
  letter-spacing: 0.01em;
  text-transform: none;
  color: var(--ink-soft);
  background: color-mix(in srgb, var(--sea-soft) 55%, transparent);
  white-space: nowrap;
}
.bubble-rich .rt-table td {
  color: var(--ink);
  word-break: break-word;
}
.bubble-rich .rt-table tbody tr:last-child td {
  border-bottom: 0;
}
.bubble-rich .rt-table tbody tr:nth-child(even) td {
  background: color-mix(in srgb, var(--sea-soft) 28%, transparent);
}
.bubble[data-role='user'] .bubble-rich .rt-table-wrap {
  border-color: rgba(255, 255, 255, 0.28);
  background: rgba(255, 255, 255, 0.12);
  box-shadow: none;
}
.bubble[data-role='user'] .bubble-rich .rt-table th {
  color: rgba(255, 255, 255, 0.78);
  background: rgba(255, 255, 255, 0.1);
}
.bubble[data-role='user'] .bubble-rich .rt-table td {
  color: #fff;
  border-bottom-color: rgba(255, 255, 255, 0.16);
}
.bubble[data-role='user'] .bubble-rich .rt-table tbody tr:nth-child(even) td {
  background: rgba(255, 255, 255, 0.06);
}

@media (max-width: 560px) {
  .bubble-rich .rt-table-wrap {
    overflow: visible;
    border: 0;
    background: transparent;
    box-shadow: none;
    border-radius: 0;
  }
  .bubble-rich .rt-table,
  .bubble-rich .rt-table thead,
  .bubble-rich .rt-table tbody,
  .bubble-rich .rt-table th,
  .bubble-rich .rt-table td,
  .bubble-rich .rt-table tr {
    display: block;
    width: 100%;
  }
  .bubble-rich .rt-table thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
  }
  .bubble-rich .rt-table tr {
    margin: 0 0 0.45rem;
    padding: 0.35rem 0.55rem 0.45rem;
    border-radius: 0.85rem;
    border: 0.5px solid color-mix(in srgb, var(--line) 85%, var(--sea));
    background: color-mix(in srgb, var(--surface) 88%, var(--sea-soft));
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5);
  }
  .bubble-rich .rt-table tbody tr:nth-child(even) td {
    background: transparent;
  }
  .bubble-rich .rt-table td {
    display: grid;
    grid-template-columns: minmax(5.5rem, 38%) 1fr;
    gap: 0.35rem 0.55rem;
    align-items: baseline;
    padding: 0.32rem 0;
    border-bottom: 0.5px solid color-mix(in srgb, var(--line) 55%, transparent);
  }
  .bubble-rich .rt-table td:last-child {
    border-bottom: 0;
  }
  .bubble-rich .rt-table td::before {
    content: attr(data-label);
    font-weight: 700;
    font-size: 0.78em;
    color: var(--ink-soft);
    line-height: 1.3;
  }
  .bubble[data-role='user'] .bubble-rich .rt-table tr {
    border-color: rgba(255, 255, 255, 0.28);
    background: rgba(255, 255, 255, 0.1);
    box-shadow: none;
  }
  .bubble[data-role='user'] .bubble-rich .rt-table td {
    border-bottom-color: rgba(255, 255, 255, 0.14);
  }
  .bubble[data-role='user'] .bubble-rich .rt-table td::before {
    color: rgba(255, 255, 255, 0.72);
  }
}

.data-block {
  margin: 0.35rem 0 0;
  font-size: 0.78rem;
  color: var(--ink-soft);
  align-self: stretch;
  max-width: min(100%, 28rem);
}
.data-block summary {
  cursor: pointer;
  font-weight: 700;
  list-style: none;
}
.data-block summary::-webkit-details-marker {
  display: none;
}
.data-block-body {
  margin: 0.35rem 0 0;
  padding: 0.55rem 0.65rem;
  white-space: normal;
  word-break: break-word;
  font-family: inherit;
  font-size: 0.8rem;
  line-height: 1.4;
  background: color-mix(in srgb, var(--sea-soft) 70%, transparent);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  max-height: 14rem;
  overflow: auto;
}
.data-block-body.bubble-rich .rt-h1 {
  font-size: 1.08em;
}
.data-block-body.bubble-rich .rt-h2 {
  font-size: 1em;
}

.bubble[data-role='user'] .bubble-text {
  background: var(--sea-deep);
  color: #fff;
  border-bottom-right-radius: 0.35rem;
}
.bubble-attachment {
  margin: 0 0 0.35rem;
  animation: attach-thumb-in 0.38s var(--ease-spring) both;
}
.bubble-attachment img {
  display: block;
  width: min(14rem, 100%);
  max-height: 14rem;
  object-fit: cover;
  border-radius: var(--radius-card);
  border: 1px solid color-mix(in srgb, #fff 22%, transparent);
  box-shadow: 0 6px 18px color-mix(in srgb, var(--sea-deep) 28%, transparent);
}
.bubble-attachment.file {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.5rem 0.7rem;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, #fff 14%, var(--sea-deep));
  border: 1px solid color-mix(in srgb, #fff 18%, transparent);
  color: #fff;
  font-size: 0.82rem;
  font-weight: 700;
}
.bubble-file-icon {
  font-size: 1.1rem;
  line-height: 1;
}
.bubble-file-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 12rem;
}
.bubble[data-role='gara'] .bubble-text {
  background: var(--surface);
  border: 1px solid var(--line);
  color: var(--ink);
  box-shadow: var(--shadow);
  border-bottom-left-radius: 0.35rem;
}
.bubble-text.is-streaming {
  opacity: 0.7;
}
.bubble-text[data-stream='true'] {
  border-color: color-mix(in srgb, var(--sea) 38%, var(--line));
  box-shadow:
    var(--shadow),
    0 0 0 1px color-mix(in srgb, var(--sea) 14%, transparent),
    0 10px 28px color-mix(in srgb, var(--sea) 10%, transparent);
  animation: respond-glow 2.2s ease-in-out infinite;
}
.bubble-text[data-stream='true']::after {
  content: '▍';
  display: inline-block;
  margin-left: 0.12em;
  color: var(--sea);
  animation: caret 0.85s steps(1) infinite;
}
.cards {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.bubble[data-role='system'] .bubble-text {
  background: color-mix(in srgb, #c4554a 14%, var(--surface));
  border: 1px solid color-mix(in srgb, #c4554a 32%, var(--line));
  color: color-mix(in srgb, #c4554a 55%, var(--ink));
  font-size: 0.92rem;
}

.thread-block {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.35rem;
}
.thread-block[data-kind='msg'] .bubble {
  width: fit-content;
  max-width: var(--bubble-max);
}
.thread-block[data-kind='msg'] .bubble:has(.data-visuals),
.thread-block[data-kind='msg'] .bubble:has(.rt-table-wrap) {
  width: 100%;
  max-width: 100%;
}
.day-mark {
  margin: 0.35rem 0 0.1rem;
  text-align: center;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--mist);
}
.msg-time {
  font-size: 0.68rem;
  color: var(--mist);
  padding: 0 0.15rem;
}
.bubble[data-role='user'] .msg-time {
  align-self: flex-end;
}

.msg-more {
  position: absolute;
  top: 0.3rem;
  right: 0.3rem;
  z-index: 4;
}
.msg-more-btn {
  width: 1.7rem;
  height: 1.7rem;
  border: 0;
  border-radius: var(--radius-btn);
  display: grid;
  place-items: center;
  cursor: pointer;
  background: color-mix(in srgb, var(--surface) 70%, transparent);
  color: var(--mist);
}
.msg-more-btn[data-open='true'] {
  color: var(--sea-deep);
  background: color-mix(in srgb, var(--sea-soft) 80%, var(--surface));
}
.bubble[data-role='user'] .msg-more-btn {
  background: rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.85);
}
.bubble[data-role='user'] .msg-more-btn[data-open='true'] {
  background: rgba(255, 255, 255, 0.28);
  color: #fff;
}
.msg-menu {
  position: absolute;
  /* Arriba del ⋮: en el último mensaje no lo corta el fade/composer */
  bottom: calc(100% + 0.2rem);
  top: auto;
  right: 0;
  z-index: 12;
  min-width: 8.4rem;
  padding: 0.28rem;
  border-radius: var(--radius-card);
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
}
.msg-menu button {
  width: 100%;
  text-align: left;
  border: 0;
  background: none;
  color: var(--ink);
  font-weight: 700;
  font-size: 0.82rem;
  padding: 0.5rem 0.65rem;
  border-radius: 0.5rem;
  cursor: pointer;
}

.open-app {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0 0 0 0.15rem;
  padding: 0.48rem 0.9rem;
  border-radius: var(--radius-btn);
  border: 1px solid rgba(74, 150, 192, 0.35);
  background: var(--surface);
  color: var(--sea-deep);
  font-weight: 700;
  font-size: 0.86rem;
  text-decoration: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: transform var(--dur-fast) var(--ease-press), background var(--dur-fast) ease;
}
.open-app:active {
  transform: scale(var(--press-scale));
  background: var(--sea-soft);
}

.typing-wrap {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.45rem 0.75rem 0.45rem 0.65rem;
  border-radius: var(--radius-bubble, 1.15rem);
  background: var(--bar-bg);
  border: 0.5px solid var(--bar-border);
  box-shadow: var(--shadow), var(--glass-shine);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  align-self: flex-start;
  max-width: min(86%, 22rem);
  animation: think-wrap 3.6s ease-in-out infinite;
}
.stop-link {
  border: 0;
  background: none;
  color: color-mix(in srgb, var(--mist) 70%, #c4554a);
  font-weight: 600;
  font-size: 0.78rem;
  cursor: pointer;
  padding: 0.15rem 0.2rem;
  letter-spacing: 0.01em;
}
.phase-copy {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-soft);
  letter-spacing: 0.01em;
}
.typing {
  display: flex;
  gap: 0.28rem;
  padding: 0.2rem 0.1rem;
}
.typing span {
  width: 0.34rem;
  height: 0.34rem;
  border-radius: 50%;
  background: var(--sea);
  animation: think-dot 1.4s infinite ease-in-out;
}
.typing span:nth-child(2) {
  animation-delay: 0.18s;
}
.typing span:nth-child(3) {
  animation-delay: 0.36s;
}

.thread-confirm {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.6rem;
  align-items: center;
  padding: 0.7rem 0.85rem;
  border-radius: var(--radius-card);
  border: 1px solid color-mix(in srgb, var(--sea) 35%, var(--line));
  background: color-mix(in srgb, var(--sea-soft) 80%, var(--surface));
  animation: bubble-confirm-in 0.52s cubic-bezier(0.22, 1.25, 0.36, 1) both;
  overflow: hidden;
}
.thread-confirm p {
  margin: 0;
  font-weight: 700;
  font-size: 0.9rem;
}
.confirm-actions {
  display: flex;
  gap: 0.45rem;
}
.btn {
  border: 0;
  border-radius: var(--radius-btn);
  padding: 0.55rem 1rem;
  font-weight: 700;
  cursor: pointer;
  touch-action: manipulation;
  transition: transform var(--dur-fast) var(--ease-press), background var(--dur-fast) ease;
}
.btn:active {
  transform: scale(var(--press-scale));
}
.btn.primary {
  background: var(--sea-deep);
  color: #fff;
}
.btn.ghost {
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--line);
}

.voice-error {
  margin: 0 0 0.35rem;
  color: color-mix(in srgb, #c4554a 70%, var(--ink));
  font-size: 0.82rem;
  text-align: center;
}
.photo-meta p {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 700;
}
.photo-clear {
  border: 0;
  background: none;
  color: var(--mist);
  font-weight: 700;
  cursor: pointer;
  padding: 0.2rem 0;
}

/* Composer: píldora tipo Gemini con identidad Gara */
.composer {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  padding: 0.4rem 0.55rem 0.4rem 0.6rem;
  min-height: var(--composer-h);
  border-radius: var(--radius-composer);
  border: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
  background: #ffffff;
  box-shadow:
    0 1px 2px rgba(16, 42, 58, 0.03),
    0 6px 20px rgba(16, 42, 58, 0.06);
  transition: border-color 0.55s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    box-shadow 0.55s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    background 0.55s ease;
}
.composer:focus-within {
  border-color: color-mix(in srgb, var(--sea) 35%, var(--line));
  box-shadow:
    0 1px 2px rgba(16, 42, 58, 0.04),
    0 10px 28px rgba(26, 173, 230, 0.12);
  animation: none;
}
.composer[data-mood='composing']:focus-within {
  animation-name: composer-border-compose;
}
.composer[data-mood='thinking'] {
  border-color: color-mix(in srgb, var(--sea) 45%, var(--line));
  box-shadow:
    0 4px 14px color-mix(in srgb, var(--sea) 10%, transparent),
    0 0 0 2px color-mix(in srgb, var(--sea-soft) 55%, transparent),
    var(--glass-shine);
  animation: none;
}
.composer[data-mood='responding'] {
  border-color: color-mix(in srgb, var(--sea) 55%, var(--line));
  box-shadow:
    0 4px 16px color-mix(in srgb, var(--sea) 14%, transparent),
    0 0 0 2px color-mix(in srgb, var(--sea) 12%, transparent),
    var(--glass-shine);
  animation: composer-border-respond 2.2s ease-in-out infinite;
}
.composer textarea {
  position: relative;
  z-index: 0;
  flex: 1 1 auto;
  min-width: 0;
  resize: none;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--ink);
  padding: 0.5rem 0.15rem;
  line-height: 1.4;
  min-height: calc(var(--composer-h) - 0.8rem);
  height: calc(var(--composer-h) - 0.8rem);
  overflow: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
  font-size: 1rem;
}
.composer textarea::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}
.composer textarea::placeholder {
  color: rgba(122, 145, 152, 0.85);
}

.composer-actions {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: center;
  gap: 0.15rem;
  flex: 0 0 auto;
}

.composer-actions .action-btn + .action-btn {
  position: relative;
  margin-left: 0.12rem;
  padding-left: 0.12rem;
}

.composer-actions .action-btn + .action-btn::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 1px;
  height: 1.35rem;
  background: color-mix(in srgb, var(--line) 80%, transparent);
}

.action-btn {
  position: relative;
  z-index: 1;
  width: var(--tap);
  height: var(--tap);
  flex: 0 0 var(--tap);
  border: 0;
  border-radius: var(--radius-btn);
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  -webkit-user-select: none;
  user-select: none;
  transition: transform var(--dur-fast) var(--ease-press), opacity var(--dur-fast), background var(--dur-fast);
  touch-action: manipulation;
}
.action-btn:active:not(:disabled) {
  transform: scale(var(--press-scale));
}
.action-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.action-btn.attach {
  color: var(--ink-soft);
  background: transparent;
}
.action-btn.attach svg {
  transition: transform 0.45s cubic-bezier(0.22, 1.2, 0.36, 1);
}
.action-btn.attach[data-on='true'] {
  background: transparent;
  color: var(--sea-deep);
  box-shadow: none;
}
.action-btn.attach[data-on='true'] svg {
  transform: rotate(45deg);
}
.attach-wrap {
  position: relative;
  z-index: 4;
}
.attach-fan {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 0.45rem);
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
  z-index: 9;
  transform: translateX(-50%);
}
.action-btn.attach-opt {
  color: #fff;
  background: var(--sea-deep);
  box-shadow: 0 8px 18px color-mix(in srgb, var(--sea-deep) 32%, transparent);
}
.action-btn.attach-opt.gallery {
  background: var(--sea);
  box-shadow: 0 8px 18px color-mix(in srgb, var(--sea) 32%, transparent);
}

.fan-enter-active,
.fan-leave-active {
  pointer-events: none;
  animation: fan-hold 0.56s linear;
}
@keyframes fan-hold {
  0%,
  100% {
    opacity: 1;
  }
}
.fan-enter-active .attach-opt,
.fan-leave-active .attach-opt {
  animation-duration: 0.48s;
  animation-timing-function: cubic-bezier(0.22, 1.28, 0.36, 1);
  animation-fill-mode: both;
}
.fan-enter-active .attach-opt {
  animation-name: fan-in;
  animation-delay: calc(var(--i, 0) * 75ms);
}
.fan-leave-active .attach-opt {
  animation-name: fan-out;
  animation-delay: calc((1 - var(--i, 0)) * 55ms);
}
@keyframes fan-in {
  from {
    opacity: 0;
    transform: translateY(16px) scale(0.32);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes fan-out {
  from {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
  to {
    opacity: 0;
    transform: translateY(12px) scale(0.32);
  }
}

.action-btn.mic {
  color: var(--ink-soft);
  background: transparent;
  box-shadow: none;
}
.action-btn.mic[data-on='true'] {
  background: transparent;
  color: var(--sea-deep);
  box-shadow: none;
}
.action-btn.live {
  color: var(--ink-soft);
  background: transparent;
  box-shadow: none;
}
.action-btn.live[data-on='true'] {
  color: var(--sea-deep);
  background: color-mix(in srgb, var(--sea-soft) 65%, transparent);
}
.action-btn.send {
  color: #fff;
  background: var(--sea-deep);
}
.action-btn.send:disabled {
  display: none;
}

.mic-pulse {
  position: absolute;
  inset: -5px;
  border-radius: 50%;
  border: 2px solid rgba(107, 176, 214, 0.45);
  opacity: 0;
  pointer-events: none;
}
.action-btn.mic[data-on='true'] .mic-pulse {
  animation: pulse-ring 1.4s ease-out infinite;
  border-color: rgba(90, 158, 200, 0.55);
}
.composer[data-speaking='true'] .action-btn.mic {
  animation: soft-glow 1.2s ease-in-out infinite;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  pointer-events: none;
}

.msg-enter-active,
.msg-leave-active {
  transition:
    opacity var(--dur-enter) var(--ease-spring),
    transform var(--dur-enter) var(--ease-spring);
}
.msg-enter-from {
  opacity: 0;
  transform: translateY(var(--enter-y)) scale(var(--enter-scale));
}
.msg-leave-to {
  opacity: 0;
  transform: translateY(calc(var(--enter-y) * -0.5)) scale(0.98);
}
.bubble.arriving.msg-enter-from,
.bubble.arriving.msg-enter-active,
.bubble.arriving.msg-enter-to {
  opacity: 0;
  transform: none;
  transition: none;
}
.bubble.arriving {
  opacity: 0;
}
.bubble.settling {
  opacity: 1;
  transition: opacity 0.16s var(--ease-out);
}
.bubble-fly,
.bubble-fly.arriving {
  opacity: 1 !important;
  transform: none;
}
.bubble-fly .msg-more,
.bubble-fly .open-app {
  display: none;
}
.action-btn.send.is-launching {
  animation: send-pop var(--dur-med) var(--ease-spring);
}
@keyframes send-pop {
  0% {
    transform: scale(1);
  }
  35% {
    transform: scale(var(--press-scale));
  }
  100% {
    transform: scale(1);
  }
}
.fade-enter-active,
.fade-leave-active {
  transition:
    opacity 0.34s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 0.55s cubic-bezier(0.22, 1.25, 0.36, 1),
    clip-path 0.55s cubic-bezier(0.22, 1.25, 0.36, 1),
    filter 0.34s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: scale(0.2);
  clip-path: circle(0% at 8% 50%);
  filter: blur(5px);
}

.voice-sheet-enter-active,
.voice-sheet-leave-active {
  transition: none;
}

.voice-sheet-enter-active :deep(.voice-backdrop),
.voice-sheet-leave-active :deep(.voice-backdrop) {
  transition:
    opacity 0.58s var(--ease-out),
    backdrop-filter 0.58s var(--ease-out);
}

.voice-sheet-enter-active :deep(.voice-panel),
.voice-sheet-leave-active :deep(.voice-panel) {
  transition:
    transform 0.78s cubic-bezier(0.22, 1.22, 0.36, 1),
    opacity 0.52s var(--ease-out),
    filter 0.48s var(--ease-out);
}

.voice-sheet-enter-from :deep(.voice-backdrop),
.voice-sheet-leave-to :deep(.voice-backdrop) {
  opacity: 0;
  backdrop-filter: blur(0);
  -webkit-backdrop-filter: blur(0);
}

.voice-sheet-enter-from :deep(.voice-panel),
.voice-sheet-leave-to :deep(.voice-panel) {
  opacity: 0;
  transform: translateY(calc(100% + 2rem)) scale(0.9);
  filter: blur(4px);
}

.voice-sheet-enter-to :deep(.voice-panel) {
  animation: sheet-settle 0.55s cubic-bezier(0.22, 1.22, 0.36, 1) 0.35s both;
}

@keyframes sheet-settle {
  0% { transform: translateY(0) scale(1); }
  55% { transform: translateY(-5px) scale(1.012); }
  100% { transform: translateY(0) scale(1); }
}

.hud-enter-active,
.hud-leave-active {
  transition: opacity var(--dur-med) var(--ease-out);
}
.hud-enter-from,
.hud-leave-to {
  opacity: 0;
}

.pop-enter-active,
.pop-leave-active {
  transition: opacity var(--dur-med) var(--ease-out), transform var(--dur-enter) var(--ease-spring);
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translateY(calc(var(--enter-y) * 0.5)) scale(var(--enter-scale));
}

.lift-enter-active,
.lift-leave-active {
  transition: opacity var(--dur-med) var(--ease-out), transform var(--dur-slow) var(--ease-spring);
}
.lift-enter-from,
.lift-leave-to {
  opacity: 0;
  transform: translateY(calc(var(--enter-y) * 1.6)) scale(var(--enter-scale));
}
.sheet-enter-active,
.sheet-leave-active {
  transition: opacity var(--dur-med) var(--ease-out);
}
.sheet-enter-active :deep(.sheet),
.sheet-leave-active :deep(.sheet) {
  transition: transform var(--dur-slow) var(--ease-spring);
}
.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}
.sheet-enter-from :deep(.sheet),
.sheet-leave-to :deep(.sheet) {
  transform: translateY(100%);
}

.onboard-enter-active,
.onboard-leave-active {
  transition: opacity var(--dur-med) var(--ease-out);
}
.onboard-enter-active :deep(.sheet),
.onboard-leave-active :deep(.sheet) {
  transition: transform var(--dur-slow) var(--ease-spring), opacity var(--dur-med) var(--ease-out);
}
.onboard-enter-from,
.onboard-leave-to {
  opacity: 0;
}
.onboard-enter-from :deep(.sheet),
.onboard-leave-to :deep(.sheet) {
  opacity: 0;
  transform: translateY(18px) scale(0.97);
}

@keyframes caret {
  0%,
  45% {
    opacity: 1;
  }
  50%,
  100% {
    opacity: 0;
  }
}
@keyframes pop-in {
  from {
    opacity: 0;
    transform: scale(0.2);
    filter: blur(4px);
  }
  to {
    opacity: 1;
    transform: scale(1);
    filter: none;
  }
}
@keyframes bubble-confirm-in {
  from {
    opacity: 0;
    transform: scale(0.16);
    clip-path: circle(0% at 50% 50%);
    filter: blur(7px);
    border-radius: 999px;
  }
  to {
    opacity: 1;
    transform: scale(1);
    clip-path: circle(160% at 50% 50%);
    filter: none;
    border-radius: var(--radius-card);
  }
}

@keyframes drift {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(3%, -3%, 0) scale(1.05);
  }
}
@keyframes mood-breathe {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(3%, -2%, 0) scale(1.08);
  }
}
@keyframes pulse-ring {
  0% {
    transform: scale(0.92);
    opacity: 0.7;
  }
  100% {
    transform: scale(1.25);
    opacity: 0;
  }
}
@keyframes soft-glow {
  0%,
  100% {
    filter: brightness(1);
  }
  50% {
    filter: brightness(1.1);
  }
}
@keyframes composer-border {
  0%,
  100% {
    border-color: color-mix(in srgb, var(--sea) 72%, var(--line));
    box-shadow:
      0 3px 8px color-mix(in srgb, var(--sea) 12%, transparent),
      0 8px 22px color-mix(in srgb, var(--sea) 16%, transparent),
      0 0 0 3px color-mix(in srgb, var(--sea) 14%, transparent);
  }
  50% {
    border-color: var(--sea);
    box-shadow:
      0 4px 10px color-mix(in srgb, var(--sea) 16%, transparent),
      0 10px 24px color-mix(in srgb, var(--sea) 20%, transparent),
      0 0 0 5px color-mix(in srgb, var(--sea) 22%, transparent);
  }
}
@keyframes bounce {
  0%,
  80%,
  100% {
    transform: translateY(0);
    opacity: 0.4;
  }
  40% {
    transform: translateY(-5px);
    opacity: 1;
  }
}
@keyframes think-dot {
  0%,
  100% {
    transform: translateY(0) scale(0.85);
    opacity: 0.3;
  }
  50% {
    transform: translateY(-0.16rem) scale(1);
    opacity: 0.9;
  }
}
@keyframes think-wrap {
  0%,
  100% {
    transform: scale(1);
    box-shadow: var(--shadow), var(--glass-shine);
  }
  50% {
    transform: scale(1.015);
    box-shadow:
      0 6px 18px color-mix(in srgb, var(--sea) 12%, transparent),
      var(--glass-shine);
  }
}
@keyframes respond-glow {
  0%,
  100% {
    box-shadow:
      var(--shadow),
      0 0 0 1px color-mix(in srgb, var(--sea) 12%, transparent),
      0 8px 24px color-mix(in srgb, var(--sea) 8%, transparent);
  }
  50% {
    box-shadow:
      var(--shadow),
      0 0 0 2px color-mix(in srgb, var(--sea) 22%, transparent),
      0 12px 32px color-mix(in srgb, var(--sea) 14%, transparent);
  }
}
@keyframes composer-border-compose {
  0%,
  100% {
    border-color: color-mix(in srgb, #4ecaf5 75%, var(--line));
    box-shadow:
      0 3px 8px color-mix(in srgb, #4ecaf5 14%, transparent),
      0 8px 22px color-mix(in srgb, #1aade6 16%, transparent),
      0 0 0 3px color-mix(in srgb, #4ecaf5 16%, transparent);
  }
  50% {
    border-color: #1aade6;
    box-shadow:
      0 4px 12px color-mix(in srgb, #4ecaf5 20%, transparent),
      0 12px 28px color-mix(in srgb, #1aade6 22%, transparent),
      0 0 0 5px color-mix(in srgb, #4ecaf5 24%, transparent);
  }
}
@keyframes composer-border-respond {
  0%,
  100% {
    border-color: color-mix(in srgb, var(--sea) 55%, var(--line));
    box-shadow:
      0 3px 10px color-mix(in srgb, var(--sea) 12%, transparent),
      0 0 0 2px color-mix(in srgb, var(--sea) 10%, transparent),
      var(--glass-shine);
  }
  50% {
    border-color: var(--sea);
    box-shadow:
      0 5px 16px color-mix(in srgb, var(--sea) 18%, transparent),
      0 0 0 3px color-mix(in srgb, var(--sea) 16%, transparent),
      var(--glass-shine);
  }
}

/* Tablet */
@media (max-width: 959px) {
  .app {
    grid-template-columns: minmax(0, 1fr);
  }

  .main {
    padding: 0 var(--pad) 0;
  }

  .topbar {
    padding-top: max(0.25rem, var(--safe-top));
  }

  .composer-dock {
    padding-bottom: max(0.3rem, var(--safe-bottom));
  }

  .scrim {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 20;
    background: rgba(45, 63, 77, 0.28);
    backdrop-filter: blur(2px);
    touch-action: none;
  }

  .app[data-sidebar-dragging='true'] .sidebar {
    transition: none !important;
    visibility: visible !important;
    pointer-events: auto !important;
    transform: translateX(calc(-100% - 18px + var(--sidebar-drag-x, 0px))) !important;
  }

  .app[data-sidebar-dragging='true'] .scrim {
    display: block;
    transition: none !important;
    opacity: calc(0.12 + var(--sidebar-progress, 0) * 0.28);
  }

  .app[data-sidebar-dragging='true'][data-sidebar='closed'] .sidebar {
    visibility: visible;
    pointer-events: none;
  }

  .sidebar {
    position: fixed;
    inset: 0 auto 0 0;
    width: min(86vw, 340px);
    max-width: 100%;
    z-index: 25;
    box-shadow: 16px 0 40px rgba(74, 150, 192, 0.18);
    transform: translateX(0);
    visibility: visible;
    pointer-events: auto;
    transition:
      transform var(--dur-slow) var(--ease-spring),
      visibility var(--dur-slow);
  }

  .app[data-sidebar='closed'] .sidebar {
    display: flex;
    transform: translateX(calc(-100% - 18px));
    visibility: hidden;
    pointer-events: none;
  }

  .app[data-sidebar='closed'] .scrim {
    display: none;
  }

  .wordmark {
    font-size: 1.5rem;
  }

  .tagline {
    font-size: 0.85rem;
  }

  .stage {
    width: 100%;
  }

  .menu-btn {
    background: transparent;
    border-color: transparent;
    box-shadow: none;
  }

  .new-btn,
  .menu-btn,
  .topbar-icon,
  .icon-btn,
  .ghost-save,
  .action-btn,
  .btn {
    min-height: var(--tap);
    min-width: var(--tap);
  }
}

.scrim-enter-active,
.scrim-leave-active {
  transition: opacity 0.32s ease;
}
.scrim-enter-from,
.scrim-leave-to {
  opacity: 0;
}

@media (hover: hover) and (pointer: fine) {
  .new-btn:hover {
    transform: translateY(-1px);
    background: var(--sea);
  }
  .menu-btn:hover,
  .icon-btn:hover,
  .ghost-save:hover {
    background: var(--sea-soft);
  }
  .conv-item:hover {
    background: var(--sea-soft);
  }
  .conv-more:hover {
    background: var(--sea-soft);
    color: var(--ink);
  }
  .conv-menu button:hover {
    background: var(--sea-soft);
  }
  .conv-menu button.danger:hover {
    background: color-mix(in srgb, #c4554a 12%, transparent);
  }
  .app-pill:hover {
    background: var(--sea-soft);
  }
  .open-app:hover {
    background: var(--sea-soft);
  }
  .action-btn:hover:not(:disabled) {
    transform: scale(1.04);
  }
  .btn.primary:hover:not(:disabled) {
    transform: translateY(-1px);
    filter: brightness(1.06);
  }
  .btn.ghost:hover:not(:disabled) {
    background: var(--sea-soft);
  }
  .msg-more-btn:hover,
  .msg-menu button:hover {
    background: var(--sea-soft);
  }
  .action-btn.attach-opt:hover:not(:disabled) {
    transform: scale(1.08);
  }
}

@media (max-width: 959px) and (prefers-reduced-motion: reduce) {
  .sidebar,
  .scrim-enter-active,
  .scrim-leave-active,
  .action-btn.send.is-launching {
    transition: none;
    animation: none;
  }
}

/* Móvil */
@media (max-width: 640px) {
  .app {
    --pad: 0.65rem;
  }

  .topbar {
    align-items: center;
    margin-bottom: 0.35rem;
    padding-bottom: 0;
  }

  .tagline {
    display: none;
  }

  .menu-btn {
    width: var(--tap);
    min-width: var(--tap);
    height: var(--tap);
  }

  .side-foot .ghost-save {
    width: 2.35rem;
    height: 2.35rem;
  }

  .stage {
    gap: 0;
    width: 100%;
  }

  .composer-dock {
    gap: 0.4rem;
    padding-top: 0.25rem;
    padding-bottom: max(0.3rem, var(--safe-bottom));
  }

  .bubble {
    max-width: 96%;
  }

  .bubble-text {
    font-size: 0.95rem;
    padding: 0.75rem 2rem 0.75rem 0.9rem;
  }

  .composer {
    border-radius: var(--radius-composer);
    padding: 0.4rem 0.4rem 0.4rem 0.75rem;
    gap: 0.4rem;
    align-items: flex-end;
  }

  .action-btn {
    width: 2.55rem;
    height: 2.55rem;
    flex-basis: 2.55rem;
  }
}

/* Móvil muy estrecho: composer sigue en fila */
@media (max-width: 380px) {
  .composer textarea {
    font-size: 0.95rem;
  }
  .action-btn {
    width: 2.4rem;
    height: 2.4rem;
    flex-basis: 2.4rem;
  }
}

@media (min-width: 960px) {
  .scrim {
    display: none !important;
  }

  .app[data-sidebar='closed'] .sidebar {
    display: none;
  }

  .sidebar {
    width: var(--sidebar-w);
    min-width: 0;
  }

  .side-top {
    gap: 0.4rem;
    justify-content: space-between;
  }

  .side-foot .ghost-save {
    width: 2.35rem;
    height: 2.35rem;
  }

  .stage {
    width: 100%;
    max-width: 100%;
    margin-inline: 0;
  }

  .bubble[data-role='gara']:has(.cards),
  .bubble[data-role='gara']:has(.typing-wrap) {
    width: 100%;
    max-width: 100%;
  }

  .thread-block[data-kind='msg'] .bubble:has(.cards) {
    width: 100%;
    max-width: 100%;
  }

  .bubble {
    max-width: min(88%, 44rem);
  }

  .bubble[data-role='user'] {
    max-width: min(72%, 34rem);
  }

  .bubble[data-role='gara']:has(.data-visuals),
  .bubble[data-role='gara']:has(.rt-table-wrap) {
    max-width: 100%;
  }

  .bubble[data-role='gara'] .bubble-text,
  .bubble[data-role='system'] .bubble-text {
    box-shadow: 0 1px 3px rgba(16, 42, 58, 0.05);
  }

  .bubble[data-role='user'] .bubble-text {
    box-shadow: none;
  }

  .composer {
    box-shadow: 0 2px 10px rgba(16, 42, 58, 0.06);
  }
}

@media (prefers-reduced-motion: reduce) {
  .thread-confirm,
  .bubble-text[data-stream='true']::after,
  .action-btn.send.is-launching,
  .composer:focus-within,
  .composer[data-mood='responding'],
  .stage[data-drop-active='true'] .composer,
  .drop-overlay-card,
  .drop-icon,
  .drop-overlay,
  .photo-preview img,
  .file-preview .file-icon,
  .typing-wrap,
  .typing span,
  .bubble-text[data-stream='true'],
  .mood-layer .mood-blob {
    animation: none;
  }
  .voice-sheet-enter-to :deep(.voice-panel) {
    animation: none !important;
  }
  .mood-layer {
    transition: opacity 0.2s ease;
    transform: none !important;
    filter: none !important;
  }
  .stage[data-drop-active='true'] .thread {
    transform: none;
    filter: none;
  }
  .composer textarea {
    transition: none !important;
  }
  .composer:focus-within {
    box-shadow:
      0 4px 10px color-mix(in srgb, var(--sea) 14%, transparent),
      0 8px 22px color-mix(in srgb, var(--sea) 16%, transparent),
      0 0 0 3px color-mix(in srgb, var(--sea) 18%, transparent);
  }
  .conv-front {
    transition: none;
  }
  .onboard-enter-active,
  .onboard-leave-active,
  .onboard-enter-active :deep(.sheet),
  .onboard-leave-active :deep(.sheet),
  .pop-enter-active,
  .pop-leave-active,
  .fade-enter-active,
  .fade-leave-active,
  .lift-enter-active,
  .lift-leave-active,
  .sheet-enter-active,
  .sheet-leave-active,
  .sheet-enter-active :deep(.sheet),
  .sheet-leave-active :deep(.sheet),
  .msg-enter-active,
  .msg-leave-active {
    transition: opacity 0.15s ease;
  }
  .fan-enter-active .attach-opt,
  .fan-leave-active .attach-opt {
    animation: none;
  }
  .action-btn.attach svg {
    transition: none;
  }
  .onboard-enter-from :deep(.sheet),
  .onboard-leave-to :deep(.sheet),
  .pop-enter-from,
  .pop-leave-to,
  .lift-enter-from,
  .lift-leave-to,
  .sheet-enter-from :deep(.sheet),
  .sheet-leave-to :deep(.sheet) {
    transform: none;
  }
}
</style>
