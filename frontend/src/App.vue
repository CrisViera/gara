<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { collectOpens, sendChat, tryOpenApps } from './api/gara.js'
import AccountPanel from './components/AccountPanel.vue'
import AuthScreen from './components/AuthScreen.vue'
import { useAuth } from './composables/useAuth.js'
import { useConversations } from './composables/useConversations.js'
import { useVoice, voiceCapabilities } from './composables/useVoice.js'

const auth = useAuth()
const { user, ready } = auth
const accountOpen = ref(false)
const accountFocus = ref('')
const store = useConversations()
const sidebarOpen = ref(typeof window !== 'undefined' ? window.innerWidth >= 960 : true)
const isCompact = ref(typeof window !== 'undefined' ? window.innerWidth < 960 : false)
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

  onResize = () => {
    isCompact.value = window.innerWidth < 960
    if (!isCompact.value) sidebarOpen.value = true
  }
  onResize()
  window.addEventListener('resize', onResize)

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

function focusInput() {
  const el = inputEl.value
  if (!el || el.disabled) return
  el.focus({ preventScroll: true })
}

function onInputBlur(e) {
  const next = e.relatedTarget
  if (next?.closest?.('.sidebar, .confirm, .suggestions, .top-actions')) return
  setTimeout(() => focusInput(), 0)
}

onBeforeUnmount(() => {
  if (onResize) window.removeEventListener('resize', onResize)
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
  nextTick(() => focusInput())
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
  nextTick(() => focusInput())
}

function selectChat(id) {
  voice.stopSpeaking()
  activeId.value = id
  input.value = ''
  if (typeof window !== 'undefined' && window.innerWidth < 960) {
    sidebarOpen.value = false
  }
  nextTick(() => focusInput())
}

function deleteChat(id) {
  const next = store.remove(id)
  refreshList()
  activeId.value = next.id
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
  const nextMessages = [
    ...active.value.messages,
    { id: msgId, role: 'user', text: content },
  ]
  persistActive({ messages: nextMessages, pending: active.value.pending })
  input.value = ''
  liveTranscript.value = ''
  sending.value = true
  voice.stopSpeaking()
  flyBubbleFromSend(msgId)

  try {
    const history = nextMessages
      .filter((m) => m.role === 'user' || m.role === 'gara')
      .slice(0, -1)
      .slice(-16)
      .map((m) => ({
        role: m.role === 'gara' ? 'assistant' : 'user',
        content: m.text,
      }))

    const result = await sendChat({
      message: content,
      history,
      pending: active.value.pending,
    })

    const opens = collectOpens(result)
    tryOpenApps(opens)

    const reply = result.reply || 'Listo.'
    persistActive({
      messages: [
        ...nextMessages,
        {
          id: crypto.randomUUID(),
          role: 'gara',
          text: reply,
          meta: { actions: result.actions, dryRun: result.dryRun, opens },
        },
      ],
      pending: result.pending ?? null,
    })

    if (ttsEnabled.value && (opts.fromVoice || voiceMode.value)) {
      await voice.speak(reply, { resumeListen: voiceMode.value })
    }
  } catch (err) {
    const msg = err.message || 'Error al hablar con Gara'
    persistActive({
      messages: [
        ...nextMessages,
        {
          id: crypto.randomUUID(),
          role: 'system',
          text: msg,
        },
      ],
    })
    if (ttsEnabled.value && (opts.fromVoice || voiceMode.value)) {
      await voice.speak('Perdona, algo ha fallado. ¿Lo intentamos otra vez?', {
        resumeListen: voiceMode.value,
      })
    }
  } finally {
    sending.value = false
  }
}

function onKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    submit()
  }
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
  <div v-else class="app" :data-sidebar="sidebarOpen ? 'open' : 'closed'">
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
        <li v-for="c in conversations" :key="c.id">
          <button
            type="button"
            class="conv-item"
            :data-active="c.id === activeId"
            @click="selectChat(c.id)"
          >
            <span class="conv-title">{{ c.title }}</span>
            <span class="conv-time">{{ formatTime(c.updatedAt) }}</span>
          </button>
          <button
            type="button"
            class="conv-del"
            aria-label="Eliminar conversación"
            @click.stop="deleteChat(c.id)"
          >
            ⌫
          </button>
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
          <p class="status" :data-ok="status.ok">{{ status.label }}</p>
          <h1 class="wordmark">Gara</h1>
          <p class="tagline">Habla con ella · texto o voz</p>
        </div>

        <div class="top-actions">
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
            >
              <p class="bubble-text">{{ m.text }}</p>
              <a
                v-if="m.meta?.opens?.[0]"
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

          <div v-if="sending" class="typing" aria-hidden="true">
            <span /><span /><span />
          </div>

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
            <div v-if="pending" class="confirm">
              <div>
                <p class="confirm-kicker">Confirmación</p>
                <p>Hay una acción pendiente. ¿La ejecuto?</p>
              </div>
              <div class="confirm-actions">
                <button type="button" class="btn primary" @click="submit('sí')">Sí</button>
                <button type="button" class="btn ghost" @click="submit('no')">No</button>
              </div>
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
              :placeholder="listening ? 'Te escucho…' : 'Escríbeme o dicta…'"
              :disabled="sending"
              @keydown="onKeydown"
              @blur="onInputBlur"
            />
            <div class="composer-actions">
              <button
                type="button"
                class="action-btn mic"
                :data-on="listening"
                :disabled="!voiceCaps.stt || sending || speaking"
                :aria-label="listening ? 'Parar micrófono' : 'Dictar'"
                @mousedown.prevent
                @click="toggleDictation(); focusInput()"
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
  --sea: #6bb0d6;
  --sea-deep: #4a96c0;
  --sea-soft: #e5f3fb;
  --ink: #2d3f4d;
  --ink-soft: #5a7080;
  --mist: #7a93a3;
  --line: rgba(74, 150, 192, 0.16);
  --surface: rgba(255, 255, 255, 0.86);
  --shadow: 0 12px 32px rgba(74, 150, 192, 0.1);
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
  background:
    linear-gradient(165deg, #f2f8fc 0%, #e8f3fa 45%, #f5f9fc 100%);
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
  background: rgba(255, 255, 255, 0.78);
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
.ghost-save,
.conv-del {
  border: 1px solid var(--line);
  background: #fff;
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
  background: #fff;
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
}

.conv-list li {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.25rem;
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
}
.conv-time {
  font-size: 0.7rem;
  color: var(--mist);
}
.conv-del {
  width: 2rem;
  opacity: 0.5;
}
.conv-del:active {
  opacity: 1;
  transform: scale(0.92);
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
  color: #5a7080;
  font-weight: 700;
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

.status {
  margin: 0 0 0.2rem;
  font-size: 0.7rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--mist);
}
.status[data-ok='true'] {
  color: var(--sea-deep);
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
  width: min(720px, 100%);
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
}

.composer-dock {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding:
    0.35rem 0
    calc(0.65rem + env(safe-area-inset-bottom, 0px));
  background: linear-gradient(
    180deg,
    rgba(242, 248, 252, 0) 0%,
    rgba(232, 243, 250, 0.92) 28%,
    rgba(232, 243, 250, 0.98) 100%
  );
  z-index: 3;
}

.bubble {
  position: relative;
  max-width: min(92%, 34rem);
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
  background: #fff;
  border: 1px solid var(--line);
  color: var(--ink);
  box-shadow: var(--shadow);
  border-bottom-left-radius: 0.35rem;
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
  background: #fff;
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
  background: #fff;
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

.confirm {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.9rem 1rem;
  border-radius: 1rem;
  border: 1px solid rgba(196, 140, 100, 0.28);
  background: #fff9f4;
}
.confirm p {
  margin: 0;
}
.confirm-kicker {
  font-size: 0.68rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #8a5a3a;
  margin-bottom: 0.2rem !important;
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
  background: #fff;
  color: var(--ink);
  border: 1px solid var(--line);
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
  background: #fff;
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
.action-btn.mic[data-on='true'] {
  background: #5a9ec8;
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
  .conv-del:hover {
    opacity: 1;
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

  .status,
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
</style>
