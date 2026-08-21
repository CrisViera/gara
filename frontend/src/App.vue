<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  collectOpens,
  fetchChatTitle,
  fetchGreeting,
  sendChat,
  sendChatStream,
  tryOpenApps,
  undoRemoteAction,
} from './api/gara.js'
import AccountPanel from './components/AccountPanel.vue'
import ActionCard from './components/ActionCard.vue'
import AuthScreen from './components/AuthScreen.vue'
import Onboarding from './components/Onboarding.vue'
import { useAuth } from './composables/useAuth.js'
import { useConversations } from './composables/useConversations.js'
import { useTheme } from './composables/useTheme.js'
import { useVoice, voiceCapabilities } from './composables/useVoice.js'

const auth = useAuth()
const { user, ready } = auth
const accountOpen = ref(false)
const accountFocus = ref('')
const store = useConversations()
const sidebarOpen = ref(typeof window !== 'undefined' ? window.innerWidth >= 960 : true)
const isCompact = ref(typeof window !== 'undefined' ? window.innerWidth < 960 : false)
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
let swipePointerId = null
/** @type {'x' | 'y' | null} */
let swipeAxis = null
/** @type {(() => void) | null} */
let onResize = null
const input = ref('')
const inputEl = ref(null)
const sending = ref(false)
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
const liveTranscript = ref('')
const voiceError = ref('')
const ttsEnabled = ref(true)
const { isDark, toggle: toggleTheme } = useTheme()
const showOnboarding = ref(false)
const undoingKey = ref('')
const streamPhase = ref('')

const conversations = ref(store.list())
const active = computed(() => conversations.value.find((c) => c.id === activeId.value) || null)
const messages = computed(() => active.value?.messages || [])
const pending = computed(() => active.value?.pending || null)
const canSend = computed(() => input.value.trim().length > 0 && !sending.value)

const suggestions = [
  'Hoy me encuentro triste',
  'Quiero ver mis emociones',
  'Abre QueFalta',
  'Falta leche y pan',
  '¿Qué he comido hoy?',
  'Tareas pendientes en Questly',
]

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

const voice = useVoice({
  lang: 'es-ES',
  onPartial: (t) => {
    liveTranscript.value = t
  },
  onFinal: async (t) => {
    liveTranscript.value = t
    input.value = t
    if (voiceMode.value) {
      await submit(t, { fromVoice: true })
    }
  },
  onError: (code) => {
    voiceError.value =
      code === 'not-allowed'
        ? 'Necesito permiso de micrófono'
        : code === 'network'
          ? 'El reconocimiento de voz necesita red'
          : `Voz: ${code}`
  },
  onListeningChange: (v) => {
    listening.value = v
    if (!v && !voiceMode.value) liveTranscript.value = ''
  },
  onSpeakingChange: (v) => {
    speaking.value = v
  },
})

onMounted(async () => {
  await auth.restore()
  const list = store.list()
  conversations.value = list
  activeId.value = list[0]?.id
  maybeShowOnboarding()
  hydrateGreeting()

  onResize = () => {
    isCompact.value = window.innerWidth < 960
    if (!isCompact.value) sidebarOpen.value = true
    if (!isCompact.value) closeConvUi()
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
})

watch(sending, async (busy) => {
  if (!busy) {
    await nextTick()
    focusInput()
  }
})

watch(activeId, async () => {
  await nextTick()
  focusInput()
})

function overlayBlocksComposer() {
  return showOnboarding.value || accountOpen.value
}

function focusInput() {
  if (overlayBlocksComposer()) return
  const el = inputEl.value
  if (!el || el.disabled) return
  el.focus({ preventScroll: true })
}

function onInputBlur(e) {
  if (overlayBlocksComposer()) return
  const next = e.relatedTarget
  if (next?.closest?.('.sidebar, .confirm, .suggestions, .top-actions, .thread-confirm, .onboard, .overlay')) return
  setTimeout(() => {
    if (overlayBlocksComposer()) return
    const active = document.activeElement
    if (active && active !== document.body && active !== inputEl.value) return
    focusInput()
  }, 0)
}

onBeforeUnmount(() => {
  if (onResize) window.removeEventListener('resize', onResize)
  document.removeEventListener('pointerdown', onDocPointerDown)
  window.removeEventListener('keydown', onConvKeydown)
  voice.destroy()
})

watch(
  messages,
  async () => {
    await nextTick()
    if (threadEl.value) threadEl.value.scrollTop = threadEl.value.scrollHeight
  },
  { deep: true },
)

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

async function flyBubbleFromSend(id) {
  if (prefersReducedMotion()) return
  launchingId.value = id
  sendBtnEl.value?.classList.add('is-launching')
  await nextTick()
  await nextTick()
  const origin = sendBtnEl.value?.getBoundingClientRect()
  const bubble = threadEl.value?.querySelector(`[data-mid="${CSS.escape(id)}"]`)
  if (!origin || !bubble) {
    launchingId.value = null
    sendBtnEl.value?.classList.remove('is-launching')
    return
  }

  const dest = bubble.getBoundingClientRect()
  const dx = origin.left + origin.width / 2 - (dest.left + dest.width * 0.82)
  const dy = origin.top + origin.height / 2 - (dest.top + dest.height * 0.72)

  const clone = bubble.cloneNode(true)
  clone.classList.add('bubble-fly')
  clone.style.position = 'fixed'
  clone.style.left = `${dest.left}px`
  clone.style.top = `${dest.top}px`
  clone.style.width = `${Math.max(dest.width, 48)}px`
  clone.style.margin = '0'
  clone.style.zIndex = '80'
  clone.style.pointerEvents = 'none'
  clone.style.transformOrigin = '92% 100%'
  document.body.appendChild(clone)

  try {
    await clone.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(0.18)`, opacity: 0.4 },
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      ],
      { duration: 560, easing: 'cubic-bezier(0.2, 0.82, 0.22, 1)', fill: 'forwards' },
    ).finished
  } catch {
    /* Animation interrupted */
  }
  clone.remove()
  launchingId.value = null
  sendBtnEl.value?.classList.remove('is-launching')
}

function onAuthed() {
  refreshList()
  activeId.value = store.list()[0]?.id
  maybeShowOnboarding()
  hydrateGreeting()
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
  if (payload?.example) submit(payload.example)
}

async function hydrateGreeting() {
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
          meta: { greeting: true, actions: g.actions || [] },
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

watch(user, () => {
  refreshList()
  activeId.value = store.list()[0]?.id
})

function refreshList() {
  conversations.value = store.list()
}

function persistActive(patch = {}) {
  if (!active.value) return
  const saved = store.save({ ...active.value, ...patch })
  refreshList()
  activeId.value = saved.id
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
}

function closeConvUi() {
  menuOpenId.value = null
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
  if (e.currentTarget?.setPointerCapture && !e.currentTarget.hasPointerCapture?.(e.pointerId)) {
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  e.preventDefault()
  swipeMoved = true
  menuOpenId.value = null
  swipeX.value = Math.min(0, Math.max(-SWIPE_MAX, swipeBase + dx))
}

function onSwipeEnd(e, id) {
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
  const t = e.target
  if (t?.closest?.('.conv-more-wrap')) return
  menuOpenId.value = null
  if (isCompact.value && swipeOpenId.value && !t?.closest?.('.conv-row')) {
    swipeOpenId.value = null
    swipeX.value = 0
  }
}

function onConvKeydown(e) {
  if (e.key !== 'Escape') return
  closeConvUi()
}

/**
 * @param {string} [text]
 * @param {{ fromVoice?: boolean }} [opts]
 */
async function submit(text, opts = {}) {
  if (!active.value) return
  const content = String(text ?? input.value).trim()
  if (!content || sending.value) return

  const msgId = crypto.randomUUID()
  const garaId = crypto.randomUUID()
  const nextMessages = [
    ...active.value.messages,
    { id: msgId, role: 'user', text: content },
  ]
  persistActive({
    messages: [
      ...nextMessages,
      { id: garaId, role: 'gara', text: '', streaming: true, meta: { actions: [] } },
    ],
    pending: active.value.pending,
  })
  input.value = ''
  liveTranscript.value = ''
  sending.value = true
  streamPhase.value = 'thinking'
  voice.stopSpeaking()
  flyBubbleFromSend(msgId)

  const history = nextMessages
    .filter((m) => m.role === 'user' || m.role === 'gara')
    .slice(0, -1)
    .slice(-16)
    .map((m) => ({
      role: m.role === 'gara' ? 'assistant' : 'user',
      content: m.text,
    }))

  const body = {
    message: content,
    history,
    pending: active.value.pending,
    lastWrite: findLastWrite(nextMessages),
  }

  try {
    let result = null
    try {
      result = await sendChatStream(body, {
        onEvent(ev) {
          if (ev.type === 'phase') streamPhase.value = ev.phase || ''
          if (ev.type === 'token' && ev.delta) {
            streamPhase.value = 'writing'
            patchMessage(garaId, (m) => ({ ...m, text: `${m.text || ''}${ev.delta}` }))
          }
          if (ev.type === 'action' && ev.action) {
            patchMessage(garaId, (m) => ({
              ...m,
              meta: { ...m.meta, actions: [...(m.meta?.actions || []), ev.action] },
            }))
          }
          if (ev.type === 'done' && ev.result) {
            applyChatResult(garaId, ev.result)
            result = ev.result
          }
        },
      })
    } catch {
      result = await sendChat(body)
      applyChatResult(garaId, result)
    }

    if (!result) {
      const current = active.value?.messages.find((m) => m.id === garaId)
      if (!current?.text) throw new Error('No hubo respuesta')
      result = { reply: current.text, pending: null, actions: current.meta?.actions || [] }
    }

    const reply = result?.reply || active.value?.messages.find((m) => m.id === garaId)?.text || 'Listo.'
    await maybeLockTitle()
    if (ttsEnabled.value && (opts.fromVoice || voiceMode.value)) {
      await voice.speak(reply, { resumeListen: voiceMode.value })
    }
  } catch (err) {
    const msg = err.message || 'Error al hablar con Gara'
    patchMessage(garaId, () => ({
      id: garaId,
      role: 'system',
      text: msg,
    }))
    persistActive({})
    if (ttsEnabled.value && (opts.fromVoice || voiceMode.value)) {
      await voice.speak('Perdona, algo ha fallado. ¿Lo intentamos otra vez?', {
        resumeListen: voiceMode.value,
      })
    }
  } finally {
    sending.value = false
    streamPhase.value = ''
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
  tryOpenApps(opens)
  const conv = active.value
  if (!conv) return
  const messages = conv.messages.map((m) =>
    m.id === garaId
      ? {
          ...m,
          streaming: false,
          text: result.reply || m.text || 'Listo.',
          meta: { actions: result.actions || m.meta?.actions || [], dryRun: result.dryRun, opens },
        }
      : m,
  )
  persistActive({ messages, pending: result.pending ?? null })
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
  return Boolean(pending.value) && m.role === 'gara' && messages.value.at(-1)?.id === m.id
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
  } catch (err) {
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
    submit()
  }
}

function onMicClick() {
  if (speaking.value) {
    voice.stopSpeaking()
    return
  }
  toggleDictation()
}

function toggleDictation() {
  voiceError.value = ''
  if (!voiceCaps.stt) {
    voiceError.value = 'Dictado no disponible en este navegador (prueba Chrome o Edge).'
    return
  }
  if (listening.value) {
    voice.stopListening()
    return
  }
  // Dictado puntual (no modo conversación continuo)
  if (!voiceMode.value) {
    voice.startListening({ conversation: false })
  } else {
    voice.startListening({ conversation: true })
  }
}

function toggleVoiceMode() {
  voiceError.value = ''
  if (!voiceCaps.supported) {
    voiceError.value = 'Conversación por voz no disponible aquí. Prueba Chrome/Edge o Safari reciente.'
    return
  }
  voiceMode.value = !voiceMode.value
  if (voiceMode.value) {
    ttsEnabled.value = true
    voice.startListening({ conversation: true })
  } else {
    voice.stopListening()
    voice.stopSpeaking()
  }
}

function toggleTts() {
  ttsEnabled.value = !ttsEnabled.value
  if (!ttsEnabled.value) voice.stopSpeaking()
  focusInput()
}

async function copyMessage(m) {
  try {
    await navigator.clipboard.writeText(m.text || '')
    copiedId.value = m.id
    setTimeout(() => {
      if (copiedId.value === m.id) copiedId.value = null
    }, 1400)
  } catch {
    /* ignore */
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
  <AuthScreen v-if="ready && !user" @done="onAuthed" />
  <div v-else-if="!ready" class="boot">Cargando Gara…</div>
  <div v-else class="app" :data-sidebar="sidebarOpen ? 'open' : 'closed'" :data-voice="voiceMode">
    <Transition name="onboard">
      <Onboarding v-if="showOnboarding" @done="finishOnboarding" />
    </Transition>
    <div class="fx" aria-hidden="true">
      <div class="wash wash-a" />
      <div class="wash wash-b" />
      <div class="wash wash-c" />
    </div>

    <Transition name="scrim">
      <div
        v-if="sidebarOpen"
        class="scrim"
        aria-hidden="true"
        @click="sidebarOpen = false"
      />
    </Transition>

    <aside class="sidebar">
      <div class="side-top">
        <button type="button" class="icon-btn" aria-label="Cerrar panel" @click="sidebarOpen = false">
          ✕
        </button>
        <button type="button" class="new-btn" @click="newChat">+ Nueva</button>
      </div>

      <p class="side-label">Conversaciones</p>
      <ul class="conv-list">
        <li
          v-for="c in conversations"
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
            <button
              type="button"
              class="conv-item"
              :data-active="c.id === activeId"
              @click="onConvPick(c.id)"
            >
              <span class="conv-title">{{ c.title }}</span>
              <span class="conv-time">{{ formatTime(c.updatedAt) }}</span>
            </button>
            <div v-if="!isCompact" class="conv-more-wrap">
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
                  <button type="button" role="menuitem" @click.stop="deleteChat(c.id)">
                    Eliminar
                  </button>
                </div>
              </Transition>
            </div>
          </div>
        </li>
      </ul>

      <div class="side-apps">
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
    </aside>

    <div class="main">
      <header class="topbar">
        <button
          v-if="isCompact || !sidebarOpen"
          type="button"
          class="menu-btn"
          :aria-expanded="sidebarOpen"
          :aria-label="sidebarOpen ? 'Cerrar conversaciones' : 'Abrir conversaciones'"
          @click="sidebarOpen = !sidebarOpen"
        >
          <svg v-if="!sidebarOpen" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              fill="currentColor"
              d="M4 6h16v2H4V6zm0 5h16v2H4v-2zm0 5h16v2H4v-2z"
            />
          </svg>
          <span v-else aria-hidden="true">✕</span>
          <span class="menu-label">{{ sidebarOpen ? 'Cerrar' : 'Chats' }}</span>
        </button>

        <div class="brand-block">
          <h1 class="wordmark">Gara</h1>
        </div>

        <div class="top-actions">
          <button
            type="button"
            class="ghost-save"
            :data-on="isDark"
            :aria-pressed="isDark"
            :title="isDark ? 'Modo claro' : 'Modo oscuro'"
            @click="toggleTheme()"
          >
            {{ isDark ? '☾' : '☀' }}
          </button>
          <button
            type="button"
            class="ghost-save"
            :data-on="ttsEnabled"
            :aria-pressed="ttsEnabled"
            title="Gara habla las respuestas"
            @click="toggleTts"
          >
            {{ ttsEnabled ? '🔊' : '🔇' }}
          </button>
          <button
            type="button"
            class="ghost-save account-btn"
            title="Cuenta y apps vinculadas"
            aria-label="Cuenta"
            @click="openAccount()"
          >
            {{ user?.name?.[0]?.toUpperCase() || '•' }}
          </button>
        </div>
      </header>

      <section class="stage">
        <div ref="threadEl" class="thread" role="log" aria-live="polite">
          <TransitionGroup name="msg">
            <article
              v-for="m in messages"
              :key="m.id"
              class="bubble"
              :data-role="m.role"
              :data-mid="m.id"
              :class="{ arriving: launchingId === m.id }"
              v-show="!(m.streaming && !m.text && !(m.meta?.actions || []).length)"
            >
              <p
                v-if="m.text"
                class="bubble-text"
                :data-stream="Boolean(m.streaming)"
              >{{ m.text }}</p>
              <p v-else-if="m.streaming" class="bubble-text is-streaming">…</p>
              <div v-if="m.meta?.actions?.length" class="cards">
                <ActionCard
                  v-for="(action, ai) in m.meta.actions"
                  :key="`${m.id}-${ai}`"
                  :style="{ '--in-delay': `${ai * 70}ms` }"
                  :card="action.card"
                  :undo="action.undo"
                  :undone="Boolean(action.undone)"
                  :undoing="undoingKey === `${m.id}:${ai}`"
                  @undo="undoFromCard(m.id, ai)"
                  @option="submit($event)"
                  @confirm="submit($event)"
                />
              </div>
              <Transition name="pop">
                <div v-if="isPendingHost(m)" class="thread-confirm">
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
                v-if="m.meta?.opens?.[0] && !(m.meta?.actions || []).some((a) => a.card?.openUrl)"
                class="open-app"
                :href="m.meta.opens[0].url"
                target="_blank"
                rel="noopener noreferrer"
              >
                Abrir {{ m.meta.opens[0].label }}
              </a>
              <button
                type="button"
                class="copy-btn"
                :data-copied="copiedId === m.id"
                :aria-label="copiedId === m.id ? 'Copiado' : 'Copiar mensaje'"
                title="Copiar"
                @mousedown.prevent
                @click="copyMessage(m)"
              >
                <svg v-if="copiedId !== m.id" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"
                  />
                </svg>
                <svg v-else viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"
                  />
                </svg>
              </button>
            </article>
          </TransitionGroup>

          <Transition name="fade">
            <div v-if="sending && streamPhase !== 'writing'" class="typing" aria-hidden="true">
              <span /><span /><span />
            </div>
          </Transition>

          <Transition name="fade">
            <div v-if="messages.length <= 2 && !voiceMode" class="suggestions">
              <button
                v-for="s in suggestions"
                :key="s"
                type="button"
                class="chip"
                :disabled="sending"
                @click="submit(s)"
              >
                {{ s }}
              </button>
            </div>
          </Transition>
        </div>

        <div class="composer-dock">
          <Transition name="fade">
            <div v-if="voiceMode" class="voice-stage" :data-listening="listening" :data-speaking="speaking">
              <div class="voice-bars" aria-hidden="true">
                <i /><i /><i /><i /><i />
              </div>
              <p class="voice-copy">
                {{ speaking ? 'Gara habla… tócala para callar' : listening ? 'Te escucho' : 'Modo voz' }}
              </p>
              <p v-if="liveTranscript" class="live-transcript">{{ liveTranscript }}</p>
              <button type="button" class="voice-exit" @click="toggleVoiceMode">Salir de voz</button>
            </div>
          </Transition>

          <p v-if="voiceError" class="voice-error">{{ voiceError }}</p>

          <form class="composer" :data-speaking="speaking" @submit.prevent="submit()">
            <label class="sr-only" for="gara-input">Mensaje</label>
            <textarea
              id="gara-input"
              ref="inputEl"
              v-model="input"
              rows="1"
              :placeholder="listening ? 'Te escucho…' : voiceMode ? 'Habla o escribe…' : 'Escríbeme o dicta…'"
              :disabled="sending"
              @keydown="onKeydown"
              @blur="onInputBlur"
            />
            <div class="composer-actions">
              <button
                type="button"
                class="action-btn voice-mode"
                :data-on="voiceMode"
                :disabled="!voiceCaps.supported || sending"
                :aria-label="voiceMode ? 'Salir del modo voz' : 'Modo voz manos libres'"
                title="Modo voz"
                @mousedown.prevent
                @click="toggleVoiceMode(); focusInput()"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M12 3a4 4 0 0 1 4 4v1.5a4 4 0 1 1-8 0V7a4 4 0 0 1 4-4zm7 8.5a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.93V21h2v-2.57A7 7 0 0 0 19 11.5z"
                  />
                </svg>
              </button>
              <button
                type="button"
                class="action-btn mic"
                :data-on="listening || voiceMode"
                :disabled="!voiceCaps.stt || sending"
                :aria-label="speaking ? 'Callar' : listening ? 'Parar micrófono' : 'Dictar'"
                @mousedown.prevent
                @click="onMicClick(); focusInput()"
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
                ref="sendBtnEl"
                class="action-btn send"
                type="submit"
                :disabled="!canSend"
                aria-label="Enviar"
                @mousedown.prevent
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path fill="currentColor" d="M3.4 20.6 21 12 3.4 3.4l.1 6.8L14 12 3.5 13.8z" />
                </svg>
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
    <AccountPanel :open="accountOpen" :focus-app="accountFocus" @close="accountOpen = false" />
  </div>
</template>

<style scoped>
.app {
  --pad: clamp(0.75rem, 2.2vw, 1.35rem);
  position: relative;
  height: 100dvh;
  max-height: 100dvh;
  min-height: 100dvh;
  display: grid;
  grid-template-columns: 272px minmax(0, 1fr);
  overflow: hidden;
  color: var(--ink);
}

.app[data-sidebar='closed'] {
  grid-template-columns: minmax(0, 1fr);
}

.fx {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: var(--app-wash);
}

.wash {
  position: absolute;
  border-radius: 50%;
  filter: blur(72px);
  opacity: 0.55;
  animation: drift 18s ease-in-out infinite alternate;
}
.wash-a {
  width: 48vmax;
  height: 48vmax;
  left: -18%;
  top: -10%;
  background: rgba(107, 176, 214, 0.32);
}
.wash-b {
  width: 36vmax;
  height: 36vmax;
  right: -12%;
  top: 18%;
  background: rgba(150, 200, 230, 0.36);
  animation-delay: -7s;
}
.wash-c {
  width: 28vmax;
  height: 28vmax;
  left: 35%;
  bottom: -12%;
  background: rgba(190, 220, 240, 0.45);
  animation-delay: -3s;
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
  border-right: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 78%, transparent);
  backdrop-filter: blur(18px);
}

.side-top {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.new-btn {
  flex: 1;
  border: 0;
  border-radius: 999px;
  padding: 0.7rem 0.95rem;
  font-weight: 700;
  cursor: pointer;
  color: #fff;
  background: var(--sea-deep);
  box-shadow: 0 8px 18px rgba(74, 150, 192, 0.24);
  touch-action: manipulation;
  transition: transform 0.18s ease, background 0.18s ease;
}
.new-btn:active {
  transform: scale(0.97);
  background: var(--sea);
}

.icon-btn,
.ghost-save {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: 999px;
  cursor: pointer;
  touch-action: manipulation;
  transition: transform 0.18s ease, background 0.18s ease, opacity 0.18s ease;
}
.icon-btn:active,
.ghost-save:active,
.menu-btn:active {
  transform: scale(0.94);
  background: var(--sea-soft);
}

.icon-btn {
  width: 2.5rem;
  height: 2.5rem;
  flex-shrink: 0;
}

.menu-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-width: 2.5rem;
  height: 2.5rem;
  padding: 0 0.75rem;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--sea-deep);
  border-radius: 999px;
  cursor: pointer;
  font-weight: 700;
  font-size: 0.82rem;
  flex-shrink: 0;
  box-shadow: 0 4px 12px rgba(74, 150, 192, 0.1);
  touch-action: manipulation;
  transition: transform 0.18s ease, background 0.18s ease;
}

.ghost-save {
  width: 2.5rem;
  height: 2.5rem;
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
.account-btn {
  font-weight: 700;
  font-size: 0.85rem;
  color: var(--sea-deep);
  opacity: 1;
  background: var(--sea-soft);
}

.top-actions {
  display: flex;
  gap: 0.35rem;
  align-items: center;
  flex-shrink: 0;
}

.topbar {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
  margin-bottom: 0.45rem;
  padding-bottom: 0.35rem;
  z-index: 2;
}

.topbar .menu-btn {
  grid-column: 1;
  justify-self: start;
}

.topbar .brand-block {
  grid-column: 2;
}

.topbar .top-actions {
  grid-column: 3;
  justify-self: end;
}

.side-label {
  margin: 0.35rem 0 0;
  font-size: 0.68rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--mist);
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
  overflow: hidden;
  border-radius: 0.95rem;
}

.conv-swipe-del {
  position: absolute;
  inset: 0 0 0 auto;
  width: 92px;
  border: 0;
  border-radius: 0 0.95rem 0.95rem 0;
  background: #c4554a;
  color: #fff;
  font-weight: 700;
  font-size: 0.78rem;
  cursor: pointer;
  z-index: 0;
}

.conv-front {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: stretch;
  background: color-mix(in srgb, var(--surface) 88%, var(--foam));
  border-radius: 0.95rem;
  transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
  touch-action: pan-y;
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
  border-radius: 0.95rem;
  padding: 0.7rem 0.75rem;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  transition: background 0.2s, border-color 0.2s, transform 0.18s ease;
}
.conv-item:active {
  transform: scale(0.98);
  background: var(--sea-soft);
}
.conv-item[data-active='true'] {
  border-color: rgba(107, 176, 214, 0.4);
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
  border-radius: 999px;
  background: transparent;
  color: var(--mist);
  cursor: pointer;
  display: grid;
  place-items: center;
  transition: background 0.18s ease, color 0.18s ease, transform 0.18s ease, opacity 0.18s ease;
}
.conv-more[data-open='true'],
.conv-more:focus-visible {
  background: var(--sea-soft);
  color: var(--ink);
}
.conv-more:active {
  transform: scale(0.92);
}

.conv-menu {
  position: absolute;
  top: calc(100% - 0.2rem);
  right: 0.15rem;
  z-index: 8;
  min-width: 9.2rem;
  padding: 0.28rem;
  border-radius: 0.8rem;
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
}
.conv-menu button {
  width: 100%;
  text-align: left;
  border: 0;
  background: none;
  color: #c4554a;
  font-weight: 700;
  font-size: 0.86rem;
  padding: 0.55rem 0.7rem;
  border-radius: 0.55rem;
  cursor: pointer;
  transition: background 0.18s ease;
}
.conv-menu button:active {
  background: color-mix(in srgb, #c4554a 12%, transparent);
}

.side-apps {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding-top: 0.4rem;
}
.app-pill {
  font-size: 0.68rem;
  padding: 0.28rem 0.55rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  color: var(--ink-soft);
  background: rgba(255, 255, 255, 0.9);
  cursor: pointer;
  touch-action: manipulation;
  transition: transform 0.18s ease, background 0.18s ease, border-color 0.18s ease;
}
.app-pill:active {
  transform: scale(0.95);
  background: var(--sea-soft);
}
.app-pill[data-linked='true'] {
  border-color: rgba(47, 125, 87, 0.35);
  color: #2f7d57;
  background: rgba(47, 125, 87, 0.08);
}

.boot {
  min-height: 100dvh;
  display: grid;
  place-items: center;
  color: var(--ink-soft);
  font-weight: 700;
  background: var(--app-wash);
}

.main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  height: 100%;
  max-height: 100%;
  overflow: hidden;
  padding:
    calc(var(--pad) + env(safe-area-inset-top, 0px))
    var(--pad)
    0;
}

.brand-block {
  flex: 1;
  text-align: center;
  min-width: 0;
}

.wordmark {
  margin: 0;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: clamp(2.1rem, 7vw, 3.6rem);
  line-height: 1;
  letter-spacing: -0.03em;
  color: var(--sea-deep);
}

.tagline {
  margin: 0.4rem 0 0;
  color: var(--ink-soft);
  font-size: clamp(0.85rem, 2.4vw, 0.98rem);
}

.stage {
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

.thread {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.15rem 0.05rem 0.75rem;
  scroll-behavior: smooth;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  -ms-overflow-style: none;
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
  padding: 0.45rem 0 max(0.4rem, env(safe-area-inset-bottom, 0px));
  background: transparent;
  z-index: 3;
}

.bubble {
  position: relative;
  max-width: min(86%, 52rem);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.4rem;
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
  padding: 0.85rem 2.35rem 0.85rem 1rem;
  border-radius: 1.15rem;
  font-size: 0.98rem;
}

.bubble[data-role='user'] .bubble-text {
  background: var(--sea-deep);
  color: #fff;
  border-bottom-right-radius: 0.35rem;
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
.bubble-text[data-stream='true']::after {
  content: '▍';
  display: inline-block;
  margin-left: 0.12em;
  color: var(--sea-deep);
  animation: caret 0.85s steps(1) infinite;
}
.cards {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.bubble[data-role='system'] .bubble-text {
  background: #fff6ef;
  border: 1px solid rgba(196, 140, 100, 0.35);
  color: #8a5a3a;
  font-size: 0.92rem;
}

.copy-btn {
  position: absolute;
  top: 0.4rem;
  right: 0.4rem;
  width: 1.7rem;
  height: 1.7rem;
  border: 0;
  border-radius: 0.45rem;
  display: grid;
  place-items: center;
  cursor: pointer;
  background: transparent;
  color: var(--mist);
  opacity: 0;
  transition: opacity 0.15s, background 0.15s, color 0.15s, transform 0.18s ease;
}
.bubble:hover .copy-btn,
.copy-btn:focus-visible,
.copy-btn[data-copied='true'],
.copy-btn:active {
  opacity: 1;
}
.bubble[data-role='user'] .copy-btn {
  color: rgba(255, 255, 255, 0.75);
}
.copy-btn:hover {
  background: rgba(47, 63, 69, 0.06);
  color: var(--ink);
}
.bubble[data-role='user'] .copy-btn:hover {
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
}
.copy-btn:active {
  transform: scale(0.9);
  opacity: 1;
}
.copy-btn[data-copied='true'] {
  color: var(--sea-deep);
}

.open-app {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0 0 0 0.15rem;
  padding: 0.48rem 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(74, 150, 192, 0.35);
  background: var(--surface);
  color: var(--sea-deep);
  font-weight: 700;
  font-size: 0.86rem;
  text-decoration: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: transform 0.18s ease, background 0.18s ease;
}
.open-app:active {
  transform: scale(0.97);
  background: var(--sea-soft);
}

.typing {
  display: flex;
  gap: 0.35rem;
  padding: 0.35rem;
}
.typing span {
  width: 0.4rem;
  height: 0.4rem;
  border-radius: 50%;
  background: var(--sea);
  animation: bounce 1.05s infinite ease-in-out;
}
.typing span:nth-child(2) {
  animation-delay: 0.12s;
}
.typing span:nth-child(3) {
  animation-delay: 0.24s;
}

.suggestions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
  padding-top: 0.35rem;
}
.chip {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink-soft);
  border-radius: 999px;
  padding: 0.55rem 0.9rem;
  font-size: 0.88rem;
  font-weight: 500;
  cursor: pointer;
  transition: transform 0.18s ease, border-color 0.15s, background 0.15s, color 0.15s;
  box-shadow: 0 4px 14px rgba(74, 150, 192, 0.06);
  touch-action: manipulation;
}
.chip:active:not(:disabled) {
  transform: scale(0.96);
  border-color: rgba(107, 176, 214, 0.5);
  background: var(--sea-soft);
  color: var(--ink);
}
.chip:disabled {
  opacity: 0.5;
}

.thread-confirm {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.6rem;
  align-items: center;
  padding: 0.7rem 0.85rem;
  border-radius: 1rem;
  border: 1px solid color-mix(in srgb, var(--sea) 35%, var(--line));
  background: color-mix(in srgb, var(--sea-soft) 80%, var(--surface));
  animation: pop-in 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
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
  border-radius: 999px;
  padding: 0.55rem 1rem;
  font-weight: 700;
  cursor: pointer;
  touch-action: manipulation;
  transition: transform 0.18s ease, background 0.18s ease;
}
.btn:active {
  transform: scale(0.96);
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

.voice-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  padding: 0.65rem 0.8rem 0.45rem;
  border-radius: 1.1rem;
  background: color-mix(in srgb, var(--sea-soft) 75%, var(--surface));
  border: 1px solid var(--line);
}
.voice-bars {
  display: flex;
  gap: 0.28rem;
  height: 1.4rem;
  align-items: flex-end;
}
.voice-bars i {
  width: 0.28rem;
  border-radius: 99px;
  background: var(--sea-deep);
  animation: voice-eq 0.9s ease-in-out infinite;
}
.voice-bars i:nth-child(2) { animation-delay: 0.1s; height: 60%; }
.voice-bars i:nth-child(3) { animation-delay: 0.2s; height: 100%; }
.voice-bars i:nth-child(4) { animation-delay: 0.15s; height: 70%; }
.voice-bars i:nth-child(1),
.voice-bars i:nth-child(5) { height: 40%; }
.voice-stage[data-listening='true'] .voice-bars i,
.voice-stage[data-speaking='true'] .voice-bars i {
  animation-play-state: running;
}
.voice-copy {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--sea-deep);
}
.live-transcript {
  margin: 0;
  font-size: 0.88rem;
  color: var(--ink);
  text-align: center;
}
.voice-exit {
  border: 0;
  background: none;
  color: var(--mist);
  font-weight: 700;
  font-size: 0.78rem;
  cursor: pointer;
  padding: 0.2rem;
}
@keyframes voice-eq {
  0%, 100% { transform: scaleY(0.45); }
  50% { transform: scaleY(1); }
}

.voice-error {
  margin: 0 0 0.35rem;
  color: #8a5a3a;
  font-size: 0.82rem;
  text-align: center;
}

/* Composer: textarea + actions en una sola fila; mic y enviar en línea */
.composer {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 0.55rem;
  padding: 0.45rem 0.5rem 0.45rem 0.85rem;
  border-radius: 1.35rem;
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow);
  transition: border-color 0.2s, box-shadow 0.2s;
}
.composer:focus-within {
  border-color: rgba(107, 176, 214, 0.55);
  box-shadow: var(--shadow), 0 0 0 3px rgba(107, 176, 214, 0.14);
}
.composer textarea {
  flex: 1 1 auto;
  min-width: 0;
  resize: none;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--ink);
  padding: 0.55rem 0.15rem;
  line-height: 1.4;
  max-height: 7.5rem;
  font-size: 1rem;
}
.composer textarea::placeholder {
  color: rgba(122, 145, 152, 0.85);
}

.composer-actions {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  flex: 0 0 auto;
}

.action-btn {
  position: relative;
  width: 2.75rem;
  height: 2.75rem;
  flex: 0 0 2.75rem;
  border: 0;
  border-radius: 999px;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  transition: transform 0.18s ease, opacity 0.15s, background 0.15s;
  touch-action: manipulation;
}
.action-btn:active:not(:disabled) {
  transform: scale(0.92);
}
.action-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.action-btn.mic {
  color: #fff;
  background: var(--sea);
  box-shadow: 0 6px 16px rgba(107, 176, 214, 0.3);
}
.action-btn.voice-mode {
  color: var(--sea-deep);
  background: color-mix(in srgb, var(--sea-soft) 70%, var(--surface));
}
.action-btn.voice-mode[data-on='true'],
.action-btn.mic[data-on='true'] {
  background: #5a9ec8;
  color: #fff;
  box-shadow: 0 6px 16px rgba(90, 158, 200, 0.35);
}
.action-btn.send {
  color: #fff;
  background: var(--sea-deep);
}
.action-btn.send:disabled {
  background: #b5c9d6;
  opacity: 1;
  color: #fff;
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
}

.msg-enter-active,
.msg-leave-active {
  transition: all 0.28s ease;
}
.msg-enter-from {
  opacity: 0;
  transform: translateY(10px) scale(0.98);
}
.msg-leave-to {
  opacity: 0;
  transform: translateY(-6px);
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
.bubble-fly .copy-btn,
.bubble-fly .open-app {
  display: none;
}
.action-btn.send.is-launching {
  animation: send-pop 0.4s cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes send-pop {
  0% {
    transform: scale(1);
  }
  32% {
    transform: scale(0.84);
  }
  100% {
    transform: scale(1);
  }
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

.pop-enter-active,
.pop-leave-active {
  transition: opacity 0.32s ease, transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.96);
}

.onboard-enter-active,
.onboard-leave-active {
  transition: opacity 0.4s ease;
}
.onboard-enter-active :deep(.sheet),
.onboard-leave-active :deep(.sheet) {
  transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.4s ease;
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
    transform: translateY(8px) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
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

/* Tablet */
@media (max-width: 959px) {
  .app {
    grid-template-columns: minmax(0, 1fr);
  }

  .scrim {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 20;
    background: rgba(45, 63, 77, 0.28);
    backdrop-filter: blur(2px);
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
      transform 0.4s cubic-bezier(0.22, 1, 0.36, 1),
      visibility 0.4s;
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
    font-size: clamp(1.55rem, 4.5vw, 2.2rem);
  }

  .tagline {
    font-size: 0.85rem;
  }

  .stage {
    width: 100%;
  }

  .menu-btn {
    background: var(--sea-soft);
    border-color: rgba(107, 176, 214, 0.45);
  }

  .new-btn,
  .menu-btn,
  .icon-btn,
  .ghost-save,
  .chip,
  .action-btn,
  .btn {
    min-height: 2.6rem;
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
    background: color-mix(in srgb, #c4554a 12%, transparent);
  }
  .app-pill:hover {
    background: var(--sea-soft);
  }
  .chip:hover:not(:disabled) {
    transform: translateY(-1px);
    border-color: rgba(107, 176, 214, 0.5);
    background: var(--sea-soft);
    color: var(--ink);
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
  .voice-exit:hover {
    color: var(--ink);
  }
  .copy-btn:hover {
    background: rgba(47, 63, 69, 0.06);
    color: var(--ink);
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
    margin-bottom: 0.25rem;
    padding-bottom: 0.25rem;
  }

  .tagline {
    display: none;
  }

  .wordmark {
    font-size: 1.35rem;
  }

  .brand-block {
    text-align: center;
  }

  .menu-btn {
    padding: 0 0.7rem;
    height: 2.6rem;
  }

  .menu-label {
    display: inline;
  }

  .stage {
    gap: 0;
    width: 100%;
  }

  .composer-dock {
    gap: 0.4rem;
    padding-top: 0.25rem;
  }

  .suggestions {
    gap: 0.35rem;
  }

  .chip {
    font-size: 0.8rem;
    padding: 0.48rem 0.75rem;
  }

  .bubble {
    max-width: 96%;
  }

  .bubble-text {
    font-size: 0.95rem;
    padding: 0.75rem 2.1rem 0.75rem 0.9rem;
  }

  .composer {
    border-radius: 1.15rem;
    padding: 0.4rem 0.4rem 0.4rem 0.75rem;
    gap: 0.4rem;
    align-items: center;
  }

  .action-btn {
    width: 2.55rem;
    height: 2.55rem;
    flex-basis: 2.55rem;
  }

  .copy-btn {
    opacity: 0.65;
  }
}

/* Móvil muy estrecho: composer sigue en fila */
@media (max-width: 380px) {
  .menu-label {
    display: none;
  }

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

  .menu-label {
    display: inline;
  }
}

@media (prefers-reduced-motion: reduce) {
  .thread-confirm,
  .bubble-text[data-stream='true']::after,
  .voice-bars i,
  .action-btn.send.is-launching {
    animation: none;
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
  .fade-leave-active {
    transition: opacity 0.15s ease;
  }
  .onboard-enter-from :deep(.sheet),
  .onboard-leave-to :deep(.sheet),
  .pop-enter-from,
  .pop-leave-to {
    transform: none;
  }
}
</style>
