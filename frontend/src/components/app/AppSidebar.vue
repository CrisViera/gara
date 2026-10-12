<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  isCompact: { type: Boolean, default: false },
  conversations: { type: Array, default: () => [] },
  activeId: { type: String, default: null },
  user: { type: Object, default: null },
  canViewAnalytics: { type: Boolean, default: false },
  canViewCrowdsec: { type: Boolean, default: false },
  canViewOpenai: { type: Boolean, default: false },
  crowdsecTone: { type: String, default: 'idle' },
  hostTone: { type: String, default: 'idle' },
  openaiTone: { type: String, default: 'idle' },
  houseTone: { type: String, default: 'idle' },
  apps: { type: Array, default: () => [] },
  voiceMode: { type: Boolean, default: false },
  voiceSupported: { type: Boolean, default: false },
})

const emit = defineEmits([
  'close',
  'pick',
  'delete',
  'rename',
  'new-chat',
  'open-account',
  'show-analytics',
  'show-security',
  'show-host',
  'show-openai',
  'show-house',
  'toggle-voice',
  'renaming-change',
])

const convQuery = ref('')
const menuOpenId = ref(null)
const swipeOpenId = ref(null)
const swipeDragId = ref(null)
const swipeX = ref(0)
const renamingId = ref(null)
const renameDraft = ref('')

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

const visibleConversations = computed(() => {
  const q = convQuery.value.trim().toLowerCase()
  if (!q) return props.conversations
  return props.conversations.filter((c) => {
    if (String(c.title || '').toLowerCase().includes(q)) return true
    return (c.messages || []).some((m) => String(m.text || '').toLowerCase().includes(q))
  })
})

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

function closeUi() {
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

function startRename(c) {
  if (!c?.id) return
  renamingId.value = c.id
  renameDraft.value = c.title || ''
  menuOpenId.value = null
  swipeOpenId.value = null
  emit('renaming-change', true)
  if (props.isCompact) emit('close')
  nextTick(() => document.querySelector('.sidebar .rename-input')?.focus())
}

function cancelRename() {
  if (!renamingId.value) return
  renamingId.value = null
  renameDraft.value = ''
  emit('renaming-change', false)
}

function commitRename() {
  if (!renamingId.value) return
  emit('rename', { id: renamingId.value, title: renameDraft.value })
  renamingId.value = null
  renameDraft.value = ''
  emit('renaming-change', false)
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
  emit('pick', id)
}

function onSwipeStart(e, id) {
  if (!props.isCompact) return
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
    const conv = props.conversations.find((row) => row.id === id)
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
  if (!props.isCompact) return undefined
  if (swipeDragId.value === id) return { transform: `translateX(${swipeX.value}px)` }
  if (swipeOpenId.value === id) return { transform: `translateX(${-SWIPE_MAX}px)` }
  return undefined
}

function onDocPointerDown(e) {
  const t = e.target
  if (t?.closest?.('.conv-more-wrap, .rename-input')) return
  menuOpenId.value = null
  if (props.isCompact && swipeOpenId.value && !t?.closest?.('.conv-row')) {
    swipeOpenId.value = null
    swipeX.value = 0
  }
}

function onDocKeydown(e) {
  if (e.key !== 'Escape' || !renamingId.value) return
  cancelRename()
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocPointerDown)
  window.addEventListener('keydown', onDocKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocPointerDown)
  window.removeEventListener('keydown', onDocKeydown)
  clearTimeout(holdTimer)
})

defineExpose({ closeUi })
</script>

<template>
  <aside class="sidebar">
    <div v-if="isCompact" class="side-top">
      <button
        type="button"
        class="icon-btn side-close"
        aria-label="Cerrar panel"
        @click="emit('close')"
      >
        ✕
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
          aria-label="Eliminar conversación"
          @click.stop="emit('delete', c.id)"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              fill="currentColor"
              d="M9 3h6l1 2h4v2H4V5h4l1-2zm1 6h2v9h-2V9zm4 0h2v9h-2V9zM7 9h2v9H7V9z"
            />
          </svg>
          <span class="conv-swipe-del-label">Eliminar</span>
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
                <button type="button" role="menuitem" class="danger" @click.stop="emit('delete', c.id)">
                  Eliminar
                </button>
              </div>
            </Transition>
          </div>
        </div>
      </li>
    </ul>

    <div v-if="!isCompact || canViewCrowdsec || canViewAnalytics || canViewOpenai" class="side-apps">
      <button
        v-if="canViewAnalytics"
        type="button"
        class="app-pill"
        title="Analíticas"
        @click="emit('show-analytics')"
      >
        Analíticas
      </button>
      <button
        v-if="canViewCrowdsec"
        type="button"
        class="app-pill"
        title="Seguridad CrowdSec"
        :data-tone="crowdsecTone"
        @click="emit('show-security')"
      >
        Seguridad
      </button>
      <button
        v-if="canViewCrowdsec"
        type="button"
        class="app-pill"
        title="Consumo del servidor"
        :data-tone="hostTone"
        @click="emit('show-host')"
      >
        Servidor
      </button>
      <button
        v-if="canViewOpenai"
        type="button"
        class="app-pill"
        title="Gasto OpenAI"
        :data-tone="openaiTone"
        @click="emit('show-openai')"
      >
        OpenAI
      </button>
      <button
        v-if="canViewCrowdsec || canViewOpenai || canViewAnalytics"
        type="button"
        class="app-pill"
        title="Estado de la casa"
        :data-tone="houseTone"
        @click="emit('show-house')"
      >
        Casa
      </button>
      <button
        v-for="a in isCompact ? [] : apps"
        :key="a.key"
        type="button"
        class="app-pill"
        :data-linked="a.linked"
        :title="a.linked ? `${a.label} vinculada` : `Vincular ${a.label}`"
        @click="emit('open-account', a.key)"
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
        @click="emit('open-account')"
      >
        {{ user?.name?.[0]?.toUpperCase() || '•' }}
      </button>
      <button
        type="button"
        class="ghost-save"
        :data-on="voiceMode"
        :aria-pressed="voiceMode"
        :disabled="!voiceSupported"
        :title="voiceMode ? 'Salir del modo voz' : 'Modo voz manos libres'"
        :aria-label="voiceMode ? 'Salir del modo voz' : 'Modo voz manos libres'"
        @click="emit('toggle-voice')"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 3a4 4 0 0 1 4 4v1.5a4 4 0 1 1-8 0V7a4 4 0 0 1 4-4zm7 8.5a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.93V21h2v-2.57A7 7 0 0 0 19 11.5z"
          />
        </svg>
      </button>
      <button type="button" class="new-btn" @click="emit('new-chat')">+ Nueva</button>
    </div>
  </aside>
</template>

<style scoped>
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
.ghost-save:active {
  transform: scale(var(--press-scale));
  background: var(--sea-soft);
}

.icon-btn {
  width: var(--tap);
  height: var(--tap);
  flex-shrink: 0;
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
  contain: layout style;
}
.conv-row:has(.conv-swipe-del) {
  overflow: hidden;
  box-shadow: 0 1px 0 color-mix(in srgb, var(--line) 55%, transparent);
}
.conv-row:has(.conv-menu),
.conv-row:has(.rename-input) {
  overflow: visible;
  z-index: 5;
}

.conv-swipe-del {
  position: absolute;
  inset: 0 0 0 auto;
  width: var(--conv-swipe-width, 92px);
  border: 0;
  border-radius: 0;
  background: var(--conv-del-bg, #d94841);
  color: #fff;
  font-weight: 600;
  font-size: 0.68rem;
  letter-spacing: 0.01em;
  cursor: pointer;
  z-index: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.2rem;
  padding: 0 0.35rem;
  -webkit-tap-highlight-color: transparent;
  transition: background var(--dur-fast) ease, filter var(--dur-fast) ease;
}
.conv-swipe-del:active {
  filter: brightness(0.92);
}
.conv-swipe-del svg {
  flex-shrink: 0;
  opacity: 0.96;
}
.conv-swipe-del-label {
  line-height: 1;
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
  box-shadow: 0 1px 0 color-mix(in srgb, var(--line) 40%, transparent);
  transition:
    transform var(--dur-med) var(--ease-spring),
    border-radius var(--dur-fast) ease,
    box-shadow var(--dur-fast) ease;
  touch-action: pan-y;
}
.conv-row[data-revealed='true'] .conv-front,
.conv-row[data-dragging='true'] .conv-front {
  border-radius: var(--radius-card) 0 0 var(--radius-card);
  box-shadow:
    -6px 0 12px rgba(16, 42, 58, 0.08),
    0 1px 0 color-mix(in srgb, var(--line) 40%, transparent);
}
.conv-row[data-revealed='true'] .conv-item,
.conv-row[data-dragging='true'] .conv-item,
.conv-row[data-revealed='true'] .rename-input,
.conv-row[data-dragging='true'] .rename-input {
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
.app-pill[data-tone='alert'] {
  border-color: color-mix(in srgb, var(--sea) 55%, var(--line));
  background: var(--sea-soft);
  color: var(--sea-deep);
}
.app-pill[data-tone='warning'] {
  border-color: color-mix(in srgb, #c48a2a 45%, var(--line));
  background: color-mix(in srgb, #c48a2a 12%, var(--surface));
  color: #8a5a12;
}
.app-pill[data-tone='critical'] {
  border-color: color-mix(in srgb, #c4554a 50%, var(--line));
  background: color-mix(in srgb, #c4554a 12%, var(--surface));
  color: #9a3b33;
  animation: ops-pill-pulse 1.8s ease-in-out infinite;
}
@keyframes ops-pill-pulse {
  0%, 100% { box-shadow: none; }
  50% { box-shadow: 0 0 0 4px color-mix(in srgb, #c4554a 18%, transparent); }
}
@media (prefers-reduced-motion: reduce) {
  .app-pill[data-tone='critical'] { animation: none; }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 959px) {
  .new-btn,
  .icon-btn,
  .ghost-save {
    min-height: var(--tap);
    min-width: var(--tap);
  }
}

@media (max-width: 640px) {
  .side-foot .ghost-save {
    width: 2.35rem;
    height: 2.35rem;
  }
}

@media (min-width: 960px) {
  .side-top {
    gap: 0.4rem;
    justify-content: space-between;
  }

  .side-foot .ghost-save {
    width: 2.35rem;
    height: 2.35rem;
  }
}

@media (hover: hover) and (pointer: fine) {
  .new-btn:hover {
    transform: translateY(-1px);
    background: var(--sea);
  }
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
}

@media (prefers-reduced-motion: reduce) {
  .conv-front {
    transition: none;
  }
}
</style>
