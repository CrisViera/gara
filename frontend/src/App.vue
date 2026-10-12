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
  clearPushSubscription,
  fetchOpsStatus,
} from './api/gara.js'
import AccountPanel from './components/AccountPanel.vue'
import AuthScreen from './components/AuthScreen.vue'
import BootSplash from './components/BootSplash.vue'
import CookieBanner from './components/CookieBanner.vue'
import LegalSheet from './components/LegalSheet.vue'
import Onboarding from './components/Onboarding.vue'
import ToastHost from './components/ToastHost.vue'
import VoiceListenOverlay from './components/VoiceListenOverlay.vue'
import OpsWorkspace from './components/OpsWorkspace.vue'
import AppSidebar from './components/app/AppSidebar.vue'
import ChatThread from './components/chat/ChatThread.vue'
import ChatComposer from './components/chat/ChatComposer.vue'
import { captureCarmenPin, clearCarmenPin, pendingCarmenPin } from './lib/carmenHandoff.js'
import { renderRichText } from './lib/richText.js'
import { useAuth } from './composables/useAuth.js'
import { useConsent } from './composables/useConsent.js'
import { useConversations } from './composables/useConversations.js'
import { useDevicePrefs } from './composables/useDevicePrefs.js'
import { useFeedback } from './composables/useFeedback.js'
import { useLocation } from './composables/useLocation.js'
import { isNetworkError, useOfflineQueue } from './composables/useOfflineQueue.js'
import {
  loadConversationSnapshot,
  saveConversationSnapshot,
  clearConversationSnapshot,
} from './composables/useConversationSnapshot.js'
import { useSchedule } from './composables/useSchedule.js'
import { consumeShareTarget } from './composables/useShareTarget.js'
import { ensurePushSubscription, unsubscribePush } from './composables/usePush.js'
import { useVoice, voiceCapabilities } from './composables/useVoice.js'
import { isOlivitoOpenIntent } from './composables/useOlivitoNav.js'
import { cookiesText, privacyText } from './legal/texts.js'

const auth = useAuth()
const { user, ready } = auth
const opsPanel = ref('')
const opsStatus = ref({ crowdsec: { tone: { level: 'idle' } }, openai: { tone: { level: 'idle' } } })
let opsTimer = null

function openOps(panel) {
  accountOpen.value = false
  opsPanel.value = panel
}

function closeOps() {
  opsPanel.value = ''
}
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
const sidebarRef = ref(null)
const sidebarRenaming = ref(false)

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
  if (accountOpen.value || showOnboarding.value || opsPanel.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return

  const t = e.target
  if (t?.closest?.('.account-panel, .voice-hud, .onboard, .overlay:not(.scrim), .analytics, .security-shell, .ops-shell, .ops-workspace')) return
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
    if (t?.closest?.('input, textarea, select, button, a, .attach-wrap, .msg-more, .composer, .thread')) return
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

/** @type {(() => void) | null} */
let onResize = null
/** @type {(() => void) | null} */
let onOnlineHandler = null
/** @type {(() => void) | null} */
let onOfflineHandler = null
const chatThreadRef = ref(null)
const composerRef = ref(null)
const readingOffline = ref(false)
const launchingId = ref(null)
const activeId = ref(null)
const copiedId = ref(null)
const input = ref('')
const sending = ref(false)
const composerFocused = ref(false)
const status = ref({ ok: false, label: 'Comprobando…' })

function getThreadEl() {
  return chatThreadRef.value?.threadEl ?? null
}
function getInputEl() {
  const exposed = composerRef.value?.inputEl
  if (!exposed) return null
  return exposed instanceof HTMLElement ? exposed : exposed?.value ?? null
}
function getSendBtnEl() {
  const exposed = composerRef.value?.sendBtnEl
  if (!exposed) return null
  return exposed instanceof HTMLElement ? exposed : exposed?.value ?? null
}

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
const pendingImage = ref(null)
const pendingFile = ref(null)
const dropActive = ref(false)
const attachIntent = ref('convert')
const targetFormat = ref('')
const attachOpen = ref(false)
const msgMenuId = ref(null)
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
    { key: 'fck', label: 'FCK BORING STUDY', linked: false },
    { key: 'easyout', label: 'Easyout', linked: false },
    { key: 'carmen', label: 'Carmen', linked: false },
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

const crowdsecToneLevel = computed(() => opsStatus.value?.crowdsec?.tone?.level || 'idle')
const hostToneLevel = computed(() => opsStatus.value?.host?.tone?.level || 'idle')
const openaiToneLevel = computed(() => opsStatus.value?.openai?.tone?.level || 'idle')
const houseToneLevel = computed(() => {
  const apps = opsStatus.value?.house?.apps || []
  if (!apps.length) return 'idle'
  const down = apps.filter((a) => !a.ok).length
  if (down >= 3) return 'critical'
  if (down >= 1 || (opsStatus.value?.house?.queueCount || 0) > 0) return 'warning'
  return 'ok'
})

function applyOpsQuery() {
  if (typeof location === 'undefined') return
  const q = new URLSearchParams(location.search)
  const ops = q.get('ops')
  if (ops === 'security' && auth.canViewCrowdsec.value) openOps('security')
  if (ops === 'host' && auth.canViewCrowdsec.value) openOps('host')
  if (ops === 'openai' && auth.canViewOpenaiSpend.value) openOps('openai')
  if (ops === 'analytics' && auth.canViewAnalytics.value) openOps('analytics')
  if (
    ops === 'house' &&
    (auth.canViewCrowdsec.value || auth.canViewOpenaiSpend.value || auth.canViewAnalytics.value)
  ) {
    openOps('house')
  }
  if (ops) history.replaceState({}, '', `${location.pathname}${location.hash}`)
}

async function refreshOpsStatus() {
  if (!auth.canViewCrowdsec.value && !auth.canViewOpenaiSpend.value && !auth.canViewAnalytics.value) return
  try {
    opsStatus.value = await fetchOpsStatus()
  } catch {
    /* sin permiso o sin red */
  }
}

function startOpsWatch() {
  stopOpsWatch()
  refreshOpsStatus()
  opsTimer = setInterval(refreshOpsStatus, 60_000)
}

function stopOpsWatch() {
  if (opsTimer) clearInterval(opsTimer)
  opsTimer = null
}

function onSwMessage(ev) {
  const url = String(ev.data?.url || '')
  if (ev.data?.type !== 'gara-open' || !url) return
  try {
    const ops = new URL(url, location.origin).searchParams.get('ops')
    if (ops === 'security' && auth.canViewCrowdsec.value) openOps('security')
    if (ops === 'host' && auth.canViewCrowdsec.value) openOps('host')
    if (ops === 'openai' && auth.canViewOpenaiSpend.value) openOps('openai')
    if (ops === 'house' && (auth.canViewCrowdsec.value || auth.canViewOpenaiSpend.value || auth.canViewAnalytics.value)) openOps('house')
    if (ops === 'analytics' && auth.canViewAnalytics.value) openOps('analytics')
  } catch {
    /* ignore */
  }
}

watch(user, (u) => {
  if (u) startOpsWatch()
  else stopOpsWatch()
})

onMounted(async () => {
  await auth.restore()
  await connectCarmenFromHandoff()
  applyOpsQuery()
  navigator.serviceWorker?.addEventListener('message', onSwMessage)
  if (user.value) {
    await hydrateRemoteData()
    const list = store.list()
    conversations.value = list
    activeId.value = list[0]?.id
    maybeShowOnboarding()
    hydrateGreeting()
    schedule.start(() => ({ memory: memory.value, name: displayName.value }))
    startOpsWatch()
    if (memory.value?.notifyOn !== false && Notification.permission === 'granted') {
      ensurePushSubscription().catch(() => {})
    }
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
    readingOffline.value = true
    feedback.warn('Sin red. Leo tus chats guardados.')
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
  return showOnboarding.value || accountOpen.value || sidebarRenaming.value || Boolean(opsPanel.value)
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
  if (e.currentTarget === getSendBtnEl() && document.activeElement === getInputEl()) {
    keepKeyboardAfterSend = true
  }
  if (e.pointerType === 'touch' || e.pointerType === 'pen') return
  if (shouldAvoidAutoFocus()) return
  e.preventDefault()
}

function focusInput(opts = {}) {
  if (composerHeld()) return
  if (!opts.force && shouldAvoidAutoFocus()) return
  const el = getInputEl()
  if (!el) return
  el.focus({ preventScroll: true })
}

function resizeInput() {
  const el = getInputEl()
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
    if (active && active !== document.body && active !== getInputEl()) return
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
  stopOpsWatch()
  navigator.serviceWorker?.removeEventListener('message', onSwMessage)
  voice.destroy()
})

function scrollThreadToBottom(behavior = 'smooth') {
  const thread = getThreadEl()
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
  const origin = getSendBtnEl()?.getBoundingClientRect()
  const thread = getThreadEl()
  launchingId.value = id
  if (thread) thread.dataset.flying = 'true'
  getSendBtnEl()?.classList.add('is-launching')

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
    getSendBtnEl()?.classList.remove('is-launching')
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
    getSendBtnEl()?.classList.remove('is-launching')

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
    const map = { mindra: 'mindra', igym: 'igym', quefalta: 'quefalta', musametrica: 'musametrica', questly: 'questly', fck: 'fck', easyout: 'easyout', carmen: 'carmen' }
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

let carmenHandoffBusy = false
async function connectCarmenFromHandoff() {
  if (carmenHandoffBusy) return
  const pin = captureCarmenPin()
  if (!pin) return
  if (!user.value) {
    feedback.soft('Entra en Gara y vinculo Carmen con la clave que trajiste.')
    return
  }
  if (auth.isLinked('carmen')) {
    clearCarmenPin()
    feedback.soft('Carmen ya está vinculada.')
    return
  }
  carmenHandoffBusy = true
  try {
    await auth.link('carmen', { identifier: pin, pin })
    clearCarmenPin()
    feedback.soft('Carmen vinculada. Ya puedo buscar en el PC.')
  } catch (err) {
    openAccount('carmen')
    feedback.warn(err.message || 'No pude vincular Carmen. Prueba la clave en Cuenta.')
  } finally {
    carmenHandoffBusy = false
  }
}

watch(user, (u) => {
  refreshList()
  activeId.value = store.list()[0]?.id
  if (u) {
    schedule.start(() => ({ memory: memory.value, name: displayName.value }))
    if (pendingCarmenPin()) void connectCarmenFromHandoff()
  } else schedule.stop()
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
    if (!prev) {
      map.set(c.id, c)
      continue
    }
    const newer = (c.updatedAt || 0) >= (prev.updatedAt || 0) ? c : prev
    const older = newer === c ? prev : c
    map.set(c.id, {
      ...newer,
      pending: newer.pending || older.pending || null,
    })
  }
  return [...map.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
}

function scheduleConvSync() {
  if (convSyncTimer) clearTimeout(convSyncTimer)
  convSyncTimer = setTimeout(() => {
    const list = store.list()
    saveConversationsRemote(list)
      .then(() => {
        if (user.value?.id) saveConversationSnapshot(user.value.id, list)
        readingOffline.value = false
      })
      .catch(() => {})
  }, 900)
}

async function hydrateRemoteData() {
  if (!getSessionToken() || !user.value) return
  const offline = typeof navigator !== 'undefined' && !navigator.onLine
  try {
    const [mem, remote] = await Promise.all([
      fetchMemory().catch(() => null),
      offline ? Promise.resolve(null) : fetchConversationsRemote().catch(() => null),
    ])
    if (mem?.memory) memory.value = mem.memory
    if (mem?.memory) devicePrefs.hydrateFromMemory(mem.memory)
    if (mem?.memory?.lastLocation) geo.restoreSnapshot(mem.memory.lastLocation)
    else if (devicePrefs.prefs.value.lastLocation) {
      geo.restoreSnapshot(devicePrefs.prefs.value.lastLocation)
    }
    if (remote?.conversations?.length) {
      const merged = mergeConversationLists(store.list(), remote.conversations)
      store.replaceAll(merged)
      saveConversationSnapshot(user.value.id, merged)
      readingOffline.value = false
    } else if (offline || !remote) {
      const snap = loadConversationSnapshot(user.value.id)
      if (snap?.length) {
        store.replaceAll(mergeConversationLists(store.list(), snap))
        readingOffline.value = true
      }
    }
  } catch {
    const snap = loadConversationSnapshot(user.value?.id)
    if (snap?.length) {
      store.replaceAll(mergeConversationLists(store.list(), snap))
      readingOffline.value = true
    }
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
  sidebarRef.value?.closeUi?.()
  msgMenuId.value = null
  attachOpen.value = false
}

function onSidebarRename({ id, title }) {
  store.rename(id, title)
  refreshList()
  scheduleConvSync()
}

function onDocPointerDown(e) {
  lastPointerTarget = e.target
  const t = e.target
  if (t?.closest?.('.msg-more, .attach-wrap, .chat-name')) return
  msgMenuId.value = null
  attachOpen.value = false
}

function onConvKeydown(e) {
  if (e.key !== 'Escape') return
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

  // Dado vive en su propio dominio; desde el chat solo orientamos.
  if (isOlivitoOpenIntent(content) && !pendingImage.value && !pendingFile.value) {
    input.value = ''
    liveTranscript.value = ''
    nextTick(resizeInput)
    feedback.soft('Dado está en Cuenta → Más → Abrir Dado.')
    accountFocus.value = ''
    accountOpen.value = true
    return
  }

  const fromVoiceUi = Boolean(opts.fromVoice || voiceMode.value || voiceHudOpen.value)
  if (fromVoiceUi) {
    voiceHold.value = true
    voiceTurn.value = 'thinking'
  }
  if (!keepKeyboardAfterSend) {
    keepKeyboardAfterSend = Boolean(
      !opts.fromVoice && !voiceMode.value && document.activeElement === getInputEl(),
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
      outbox.enqueue({ text: content, image, file: attachment, pending: active.value?.pending || null })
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

function toggleAttach(force) {
  attachOpen.value = typeof force === 'boolean' ? force : !attachOpen.value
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

function onTorrentAction({ action, hash, name } = {}) {
  const label = String(name || '').trim()
  const ref = label || hash
  if (!ref || !action) return
  // Preferir nombre legible; si solo hay hash, el intent lo resuelve por hash.
  const target = label || hash
  const phrases = {
    pause: `pausa la descarga ${target}`,
    resume: `reanuda la descarga ${target}`,
    remove: `quita el torrent ${target}`,
    remove_files: `borra el torrent ${target} y los archivos`,
  }
  const text = phrases[action]
  if (!text) return
  submit(text, { fromChip: true })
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
  if (job.file) pendingFile.value = job.file
  if (job.pending) persistActive({ pending: job.pending })
  await submit(job.text || '')
  queued.value = outbox.list().length
}

async function flushOutboxNow() {
  await flushOutbox()
  feedback.haptic('light')
}

async function requestNotify(on) {
  if (!on) {
    persistMemoryPatch({ notifyOn: false })
    await unsubscribePush().catch(() => {})
    await clearPushSubscription().catch(() => {})
    return
  }
  try {
    await schedule.request()
    await ensurePushSubscription()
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
  const uid = user.value?.id
  try {
    await deleteAccount()
    outbox.clear()
    queued.value = 0
    clearConversationSnapshot(uid)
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
  getInputEl()?.blur()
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

    <AppSidebar
      ref="sidebarRef"
      :is-compact="isCompact"
      :conversations="conversations"
      :active-id="activeId"
      :user="user"
      :can-view-analytics="auth.canViewAnalytics"
      :can-view-crowdsec="auth.canViewCrowdsec"
      :can-view-openai="auth.canViewOpenaiSpend"
      :crowdsec-tone="crowdsecToneLevel"
      :host-tone="hostToneLevel"
      :openai-tone="openaiToneLevel"
      :house-tone="houseToneLevel"
      :apps="apps"
      :voice-mode="voiceMode"
      :voice-supported="voiceCaps.supported"
      @close="sidebarOpen = false"
      @pick="selectChat"
      @delete="deleteChat"
      @rename="onSidebarRename"
      @new-chat="newChat"
      @open-account="openAccount"
      @show-analytics="openOps('analytics')"
      @show-security="openOps('security')"
      @show-host="openOps('host')"
      @show-openai="openOps('openai')"
      @show-house="openOps('house')"
      @toggle-voice="toggleVoiceMode()"
      @renaming-change="sidebarRenaming = $event"
    />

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
        <button
          v-if="auth.canViewCrowdsec"
          type="button"
          class="top-server"
          @click="openOps('host')"
        >
          Servidor
        </button>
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
        <p v-if="readingOffline && !online" class="offline-read-banner">
          Sin red — enseñando conversaciones guardadas en este dispositivo.
        </p>
        <ChatThread
          ref="chatThreadRef"
          :is-fresh-thread="isFreshThread"
          :display-name="displayName"
          :online="online"
          :links="auth.links"
          :thread-items="threadItems"
          :launching-id="launchingId"
          :sending="sending"
          :stream-phase="streamPhase"
          :phase-copy="phaseCopy"
          :undoing-key="undoingKey"
          :msg-menu-id="msgMenuId"
          :copied-id="copiedId"
          :rich-html="richHtml"
          :format-msg-clock="formatMsgClock"
          :is-pending-host="isPendingHost"
          :confirm-label="confirmLabel"
          :is-last-user="isLastUser"
          :is-last-gara="isLastGara"
          @example="submit($event)"
          @submit="submit"
          @stop="stopChat"
          @undo="undoFromCard"
          @card-option="onCardOption"
          @torrent-action="onTorrentAction"
          @location="onAllowLocation"
          @apply-bought="applyBought"
          @copy="copyMessage"
          @edit="editUserMessage"
          @regenerate="regenerateFromMessage"
          @retry="retryFromMessage"
          @toggle-menu="toggleMsgMenu"
          @keep-focus="keepComposerFocus"
        />
        <ChatComposer
          ref="composerRef"
          :drop-active="dropActive"
          :queued="queued"
          :voice-error="voiceError"
          :voice-hud-open="voiceHudOpen"
          :pending-file="pendingFile"
          :pending-image="pendingImage"
          :attach-intent="attachIntent"
          :target-format="targetFormat"
          :attach-open="attachOpen"
          :input="input"
          :listening="listening"
          :voice-mode="voiceMode"
          :sending="sending"
          :speaking="speaking"
          :chat-mood="chatMood"
          :can-send="canSend"
          :voice-caps="voiceCaps"
          @flush-outbox="flushOutboxNow"
          @clear-file="clearFile"
          @clear-photo="clearPhoto"
          @update:attach-intent="attachIntent = $event"
          @update:target-format="targetFormat = $event"
          @submit="submit()"
          @pick-photo="onPickPhoto"
          @pick-file="onPickFile"
          @toggle-attach="toggleAttach"
          @keep-focus="keepComposerFocus"
          @mic="onMicClick"
          @toggle-voice="toggleVoiceMode()"
          @update:input="input = $event"
          @focus="composerFocused = true"
          @blur="onComposerBlur"
          @resize="resizeInput"
          @keydown="onKeydown"
        />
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
      @show-analytics="openOps('analytics')"
      @show-security="openOps('security')"
      @show-host="openOps('host')"
      @show-openai="openOps('openai')"
      @show-house="openOps('house')"
    />
    <OpsWorkspace
      :panel="opsPanel"
      :crowdsec-tone="crowdsecToneLevel"
      :host-tone="hostToneLevel"
      :openai-tone="openaiToneLevel"
      :house-tone="houseToneLevel"
      @close="closeOps"
      @go="openOps"
    />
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

html[data-theme='dark'] .fx::after {
  background:
    radial-gradient(ellipse 90% 50% at 50% 100%, rgba(46, 140, 180, 0.18) 0%, transparent 58%),
    radial-gradient(ellipse 60% 36% at 18% 78%, rgba(30, 90, 120, 0.12) 0%, transparent 55%);
}

html[data-theme='dark'] .wash {
  opacity: 0.045;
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

.menu-btn:active {
  transform: scale(var(--press-scale));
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

.top-server {
  margin-left: auto;
  font-family: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  padding: 0.4rem 0.75rem;
  border-radius: var(--radius-btn);
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  cursor: pointer;
  touch-action: manipulation;
}

.top-server:active {
  background: var(--sea-soft);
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
  background: var(--surface);
  color: var(--ink);
  box-shadow: 0 1px 3px rgba(16, 42, 58, 0.06);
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
  min-width: 0;
  min-height: 0;
  overflow-x: clip;
  overflow-y: visible;
  touch-action: pan-y;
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

  .menu-btn,
  .topbar-icon,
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
  .menu-btn:hover {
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
