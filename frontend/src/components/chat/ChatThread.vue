<script setup>
import { ref } from 'vue'
import ActionCard from '../ActionCard.vue'
import DataVisuals from '../DataVisuals.vue'
import ThreadHero from '../ThreadHero.vue'

defineProps({
  isFreshThread: { type: Boolean, default: false },
  displayName: { type: String, default: '' },
  online: { type: Boolean, default: true },
  links: { type: Object, default: () => ({}) },
  threadItems: { type: Array, default: () => [] },
  launchingId: { type: String, default: '' },
  sending: { type: Boolean, default: false },
  streamPhase: { type: String, default: '' },
  phaseCopy: { type: String, default: '' },
  undoingKey: { type: String, default: '' },
  msgMenuId: { type: String, default: null },
  copiedId: { type: String, default: null },
  richHtml: { type: Function, required: true },
  formatMsgClock: { type: Function, required: true },
  isPendingHost: { type: Function, required: true },
  confirmLabel: { type: Function, required: true },
  isLastUser: { type: Function, required: true },
  isLastGara: { type: Function, required: true },
})

const emit = defineEmits([
  'example',
  'submit',
  'stop',
  'undo',
  'card-option',
  'torrent-action',
  'location',
  'apply-bought',
  'copy',
  'edit',
  'regenerate',
  'retry',
  'toggle-menu',
  'keep-focus',
])

const scrollEl = ref(null)
defineExpose({
  get threadEl() {
    return scrollEl.value
  },
})
</script>

<template>
  <div
    ref="scrollEl"
    class="thread"
    :data-fresh="isFreshThread ? 'true' : 'false'"
    role="log"
  >
    <ThreadHero
      v-if="isFreshThread"
      :name="displayName"
      :offline="!online"
      :links="links"
      @example="emit('example', $event)"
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
            <span class="bubble-file-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18">
                <path
                  fill="currentColor"
                  d="M16.5 6v11.5a4 4 0 1 1-8 0V5a2.5 2.5 0 0 1 5 0v10.5a1 1 0 1 1-2 0V6H10v9.5a2.5 2.5 0 0 0 5 0V5a4 4 0 0 0-8 0v12.5a6 6 0 0 0 12 0V6h-2.5z"
                />
              </svg>
            </span>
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
          >
            {{ item.msg.text }}
          </p>
          <p v-else-if="item.msg.streaming" class="bubble-text is-streaming">…</p>
          <time v-if="item.msg.at && !item.msg.streaming" class="msg-time">
            {{ formatMsgClock(item.msg.at) }}
          </time>
          <div v-if="item.msg.meta?.actions?.length" class="cards">
            <ActionCard
              v-for="(action, ai) in item.msg.meta.actions"
              :key="`${item.msg.id}-${ai}`"
              :style="{ '--in-delay': `${ai * 70}ms` }"
              :card="action.card"
              :undo="action.undo"
              :undone="Boolean(action.undone)"
              :undoing="undoingKey === `${item.msg.id}:${ai}`"
              @undo="emit('undo', item.msg.id, ai)"
              @option="emit('card-option', $event, item.msg, action)"
              @torrent-action="emit('torrent-action', $event)"
              @confirm="emit('submit', $event)"
              @location="emit('location')"
              @apply-checks="emit('apply-bought', $event)"
            />
          </div>
          <Transition name="pop">
            <div v-if="isPendingHost(item.msg)" class="thread-confirm">
              <p>{{ confirmLabel() }}</p>
              <div class="confirm-actions">
                <button type="button" class="btn primary" :disabled="sending" @click="emit('submit', 'sí')">
                  Sí
                </button>
                <button type="button" class="btn ghost" :disabled="sending" @click="emit('submit', 'no')">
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
              @pointerdown="emit('keep-focus')"
              @click="emit('toggle-menu', item.msg.id)"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <circle cx="5" cy="12" r="1.7" fill="currentColor" />
                <circle cx="12" cy="12" r="1.7" fill="currentColor" />
                <circle cx="19" cy="12" r="1.7" fill="currentColor" />
              </svg>
            </button>
            <Transition name="pop">
              <div v-if="msgMenuId === item.msg.id" class="msg-menu" role="menu">
                <button type="button" role="menuitem" @click="emit('copy', item.msg); emit('toggle-menu', null)">
                  {{ copiedId === item.msg.id ? 'Copiado' : 'Copiar' }}
                </button>
                <button
                  v-if="isLastUser(item.msg)"
                  type="button"
                  role="menuitem"
                  @click="emit('edit', item.msg); emit('toggle-menu', null)"
                >
                  Editar
                </button>
                <button
                  v-if="item.msg.role === 'gara' && (item.msg.meta?.regenerable || isLastGara(item.msg))"
                  type="button"
                  role="menuitem"
                  @click="emit('regenerate', item.msg)"
                >
                  Regenerar
                </button>
                <button
                  v-if="item.msg.meta?.retryable"
                  type="button"
                  role="menuitem"
                  @click="emit('retry', item.msg); emit('toggle-menu', null)"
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
        <button type="button" class="stop-link" @click="emit('stop')">Parar</button>
      </div>
    </Transition>
  </div>
</template>
