<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth.js'

const props = defineProps({
  current: { type: String, required: true },
  crowdsecTone: { type: String, default: 'idle' },
  hostTone: { type: String, default: 'idle' },
  openaiTone: { type: String, default: 'idle' },
  houseTone: { type: String, default: 'idle' },
})

const emit = defineEmits(['go', 'close'])
const auth = useAuth()
const track = ref(null)
const thumbEl = ref(null)
const thumb = ref({ x: 0, y: 0, w: 0, h: 0 })
const ready = ref(false)
let ro
let anim

const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const items = computed(() => {
  const list = []
  if (auth.canViewAnalytics.value) list.push({ id: 'analytics', label: 'Analíticas' })
  if (auth.canViewCrowdsec.value) {
    list.push({ id: 'security', label: 'Seguridad', tone: props.crowdsecTone })
    list.push({ id: 'host', label: 'Servidor', tone: props.hostTone })
  }
  if (auth.canViewOpenaiSpend.value) {
    list.push({ id: 'openai', label: 'OpenAI', tone: props.openaiTone })
  }
  if (auth.canViewCrowdsec.value || auth.canViewOpenaiSpend.value || auth.canViewAnalytics.value) {
    list.push({ id: 'house', label: 'Casa', tone: props.houseTone })
  }
  return list
})

const show = computed(() => items.value.length > 1)

const thumbStyle = computed(() => ({
  width: `${thumb.value.w}px`,
  height: `${thumb.value.h}px`,
  transform: `translate(${thumb.value.x}px, ${thumb.value.y}px)`,
}))

function cell(i) {
  const btn = track.value?.querySelectorAll('.ops-nav-btn:not(.chat)')[i]
  if (!btn) return null
  return { x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight }
}

function currentCell() {
  return cell(items.value.findIndex((i) => i.id === props.current))
}

function apply(box) {
  if (!box) return
  thumb.value = box
}

function stopAnim() {
  if (!anim) return
  anim.cancel()
  anim = null
}

function layout() {
  stopAnim()
  apply(currentCell())
  ready.value = thumb.value.w > 8
}

function keyframe(box, radius, extra = {}) {
  return {
    transform: `translate(${box.x}px, ${box.y}px)`,
    width: `${box.w}px`,
    height: `${box.h}px`,
    borderRadius: radius,
    ...extra,
  }
}

function liveBox() {
  const el = thumbEl.value
  const parent = track.value
  if (!el || !parent) return currentCell()
  const a = el.getBoundingClientRect()
  const b = parent.getBoundingClientRect()
  return {
    x: a.left - b.left,
    y: a.top - b.top,
    w: a.width,
    h: a.height,
  }
}

function morph(fromIdx, toIdx) {
  const from = anim ? liveBox() : cell(fromIdx)
  const to = cell(toIdx)
  const el = thumbEl.value
  if (!from || !to) {
    layout()
    return
  }
  if (reduced() || !el?.animate) {
    stopAnim()
    apply(to)
    return
  }

  stopAnim()
  const left = Math.min(from.x, to.x)
  const right = Math.max(from.x + from.w, to.x + to.w)
  const squash = Math.max(Math.min(from.h, to.h) * 0.84, 22)
  const mid = {
    x: left,
    y: from.y + (from.h - squash) / 2,
    w: right - left,
    h: squash,
  }

  apply(to)
  anim = el.animate(
    [
      keyframe(from, '0.85rem'),
      keyframe(mid, '2.4rem 2.4rem 2.1rem 2.1rem', { offset: 0.45 }),
      keyframe(to, '0.85rem'),
    ],
    {
      duration: 560,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    },
  )
  anim.onfinish = () => {
    anim = null
  }
}

function pick(id) {
  if (id === props.current) return
  emit('go', id)
}

watch(
  () => props.current,
  (to, from) => {
    const a = items.value.findIndex((i) => i.id === from)
    const b = items.value.findIndex((i) => i.id === to)
    if (a >= 0 && b >= 0 && a !== b) morph(a, b)
    else nextTick(layout)
  },
)

watch(
  () => items.value.map((i) => i.id).join(','),
  () => nextTick(layout),
)

onMounted(async () => {
  await nextTick()
  layout()
  requestAnimationFrame(layout)
  if (typeof ResizeObserver === 'undefined') return
  ro = new ResizeObserver(() => {
    if (anim) return
    layout()
  })
  if (track.value) ro.observe(track.value)
})
onUnmounted(() => {
  stopAnim()
  ro?.disconnect()
})
</script>

<template>
  <nav v-if="show" class="ops-nav" aria-label="Paneles de administración">
    <div ref="track" class="ops-track" role="tablist">
      <span
        ref="thumbEl"
        class="ops-thumb"
        :class="{ ready }"
        :style="thumbStyle"
        aria-hidden="true"
      />
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        role="tab"
        class="ops-nav-btn"
        :class="{ on: current === item.id }"
        :data-tone="item.tone && item.tone !== 'idle' && item.tone !== 'ok' ? item.tone : undefined"
        :aria-selected="current === item.id"
        @click="pick(item.id)"
      >
        {{ item.label }}
      </button>
      <button type="button" class="ops-nav-btn chat" @click="emit('close')">Chat</button>
    </div>
  </nav>
</template>

<style scoped>
.ops-nav {
  min-width: 0;
  flex: 1;
}

.ops-track {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  isolation: isolate;
}

.ops-thumb {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: 0.85rem;
  background: var(--sea-soft);
  border: 1px solid var(--sea);
  box-shadow:
    0 8px 18px color-mix(in srgb, var(--sea) 28%, transparent),
    inset 0 1px 0 color-mix(in srgb, #fff 55%, transparent);
  pointer-events: none;
  opacity: 0;
  will-change: transform, width, height, border-radius;
}

.ops-thumb.ready {
  opacity: 1;
}

.ops-nav-btn {
  position: relative;
  z-index: 1;
  border: 1px solid var(--line);
  background: var(--surface);
  border-radius: 0.75rem;
  padding: 0.45rem 0.85rem;
  font-weight: 700;
  font-size: 0.9rem;
  color: var(--ink);
  cursor: pointer;
  font-family: inherit;
  transition:
    color 0.5s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    background 0.5s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 0.5s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.ops-nav-btn.on {
  background: transparent;
  border-color: transparent;
  cursor: default;
}

.ops-nav-btn.chat {
  margin-left: auto;
  font-weight: 650;
  color: var(--ink-soft);
}

.ops-nav-btn[data-tone='alert'] {
  border-color: color-mix(in srgb, var(--sea) 55%, var(--line));
}

.ops-nav-btn[data-tone='warning'] {
  border-color: color-mix(in srgb, #c48a2a 50%, var(--line));
  color: #8a5a12;
}

.ops-nav-btn[data-tone='critical'] {
  border-color: color-mix(in srgb, #c4554a 55%, var(--line));
  color: #9a3b33;
}

@media (hover: hover) and (pointer: fine) {
  .ops-nav-btn:not(.on):hover {
    background: var(--sea-soft);
  }
}

:global(html[data-theme='dark']) .ops-thumb {
  box-shadow:
    0 8px 18px color-mix(in srgb, var(--sea) 18%, transparent),
    inset 0 1px 0 color-mix(in srgb, #fff 12%, transparent);
}

@media (prefers-reduced-motion: reduce) {
  .ops-nav-btn {
    transition: none;
  }
}
</style>
