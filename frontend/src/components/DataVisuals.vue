<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  visuals: { type: Array, default: () => [] },
  compact: { type: Boolean, default: false },
})

const rootEl = ref(null)
let observer = null

const PALETTE = {
  prot: 'var(--viz-prot, #2a9d8f)',
  carbs: 'var(--viz-carbs, #e9c46a)',
  fat: 'var(--viz-fat, #f4a261)',
  kcal: 'var(--viz-kcal, #457b9d)',
  water: 'var(--viz-water, #48cae4)',
  emotion: 'var(--viz-emotion, #9b5de5)',
}

function color(item) {
  return PALETTE[item.color] || PALETTE.kcal
}

function pct(value, max) {
  if (max == null || max <= 0) return null
  return Math.min(100, Math.round((Number(value) / Number(max)) * 100))
}

function barWidth(value, items) {
  const max = Math.max(...items.map((i) => Number(i.value) || 0), 1)
  return Math.max(4, Math.round(((Number(value) || 0) / max) * 100))
}

function fold(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

function macroEnergy(item) {
  const v = Number(item.value) || 0
  const l = fold(item.label)
  if (/grasa|fat|lipid/.test(l) || item.color === 'fat') return v * 9
  if (/carb/.test(l) || item.color === 'carbs') return v * 4
  return v * 4
}

const donuts = computed(() =>
  (props.visuals || [])
    .filter((v) => v.kind === 'donut' && v.items?.length)
    .map((v) => {
      const items = v.items.map((i) => ({ ...i, energy: macroEnergy(i) }))
      const total = items.reduce((s, i) => s + i.energy, 0) || 1
      let acc = 0
      const segments = items.map((i) => {
        const share = i.energy / total
        const start = acc * 100
        acc += share
        return { ...i, share, startPct: start, endPct: acc * 100 }
      })
      const gradient = segments
        .map((s) => `${color(s)} ${s.startPct}% ${s.endPct}%`)
        .join(', ')
      return { ...v, segments, gradient }
    }),
)

function bindObserver() {
  observer?.disconnect()
  if (!rootEl.value || typeof IntersectionObserver === 'undefined') return

  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) entry.target.classList.add('is-inview')
      }
    },
    { threshold: 0.2, rootMargin: '0px 0px -4% 0px' },
  )

  rootEl.value.querySelectorAll('[data-viz-block]').forEach((el) => observer.observe(el))
}

onMounted(() => nextTick(bindObserver))
onBeforeUnmount(() => observer?.disconnect())

watch(
  () => props.visuals,
  () => nextTick(bindObserver),
  { deep: true },
)
</script>

<template>
  <div v-if="visuals?.length" ref="rootEl" class="data-visuals" :class="{ compact }">
    <section
      v-for="(viz, vi) in visuals.filter((v) => v.kind === 'progress')"
      :key="`p-${vi}`"
      class="viz-block"
      data-viz-block
      tabindex="0"
    >
      <h4 v-if="viz.title" class="viz-title">{{ viz.title }}</h4>
      <div class="viz-progress-list">
        <div v-for="(item, ii) in viz.items" :key="ii" class="viz-progress">
          <div class="viz-progress-head">
            <span>{{ item.label }}</span>
            <span class="viz-num">
              {{ item.value }}<template v-if="item.max != null"> / {{ item.max }}</template>
              <span v-if="item.unit" class="viz-unit">{{ item.unit }}</span>
            </span>
          </div>
          <div class="viz-track">
            <div
              class="viz-fill"
              :style="{
                '--viz-w': `${pct(item.value, item.max) ?? Math.min(100, item.value)}%`,
                '--viz-delay': `${ii * 90}ms`,
                background: color(item),
              }"
            />
          </div>
          <span v-if="pct(item.value, item.max) != null" class="viz-pct">{{ pct(item.value, item.max) }}%</span>
        </div>
      </div>
    </section>

    <section
      v-for="(viz, vi) in visuals.filter((v) => v.kind === 'bars')"
      :key="`b-${vi}`"
      class="viz-block"
      data-viz-block
      tabindex="0"
    >
      <h4 v-if="viz.title" class="viz-title">{{ viz.title }}</h4>
      <ul class="viz-bars">
        <li v-for="(item, ii) in viz.items" :key="ii">
          <span class="viz-bar-label">{{ item.label }}</span>
          <div class="viz-bar-track">
            <div
              class="viz-bar-fill"
              :style="{
                '--viz-w': `${barWidth(item.value, viz.items)}%`,
                '--viz-delay': `${ii * 80}ms`,
                background: color(item),
              }"
            />
          </div>
          <span class="viz-bar-val">
            {{ item.value }}<span v-if="item.unit" class="viz-unit">{{ item.unit }}</span>
          </span>
        </li>
      </ul>
    </section>

    <section
      v-for="(donut, di) in donuts"
      :key="`d-${di}`"
      class="viz-block viz-donut-wrap"
      data-viz-block
      tabindex="0"
    >
      <h4 v-if="donut.title" class="viz-title">{{ donut.title }}</h4>
      <div class="viz-donut-row">
        <div class="viz-donut-ring" :style="{ background: `conic-gradient(${donut.gradient})` }" />
        <ul class="viz-legend">
          <li v-for="(seg, si) in donut.segments" :key="si" :style="{ '--viz-delay': `${si * 70}ms` }">
            <span class="dot" :style="{ background: color(seg) }" />
            <span>{{ seg.label }}</span>
            <strong>{{ seg.value }} {{ seg.unit || 'g' }}</strong>
            <span class="viz-share">{{ Math.round(seg.share * 100) }}%</span>
          </li>
        </ul>
      </div>
    </section>
  </div>
</template>

<style scoped>
.data-visuals {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  margin: 0.55rem 0 0.45rem;
  width: 100%;
  min-width: min(100%, 18rem);
}

.data-visuals.compact {
  gap: 0.45rem;
  margin-top: 0.35rem;
  min-width: 0;
}

.viz-block {
  padding: 0.85rem 0.95rem;
  border-radius: 1rem;
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  border: 1px solid var(--line);
  outline: none;
  transition:
    transform 0.35s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.35s ease,
    border-color 0.25s ease;
}

.data-visuals.compact .viz-block {
  padding: 0.55rem 0.6rem;
  border-radius: 0.75rem;
}

.viz-block:focus-visible {
  border-color: color-mix(in srgb, var(--sea) 55%, var(--line));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--sea) 22%, transparent);
}

.viz-block.is-inview,
.viz-block:focus-within {
  transform: translateY(-2px);
  box-shadow: 0 10px 28px color-mix(in srgb, var(--sea) 14%, transparent);
}

.viz-title {
  margin: 0 0 0.65rem;
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--mist);
}

.data-visuals.compact .viz-title {
  margin-bottom: 0.45rem;
  font-size: 0.72rem;
  letter-spacing: 0.06em;
}

.viz-progress-list {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.data-visuals.compact .viz-progress-list {
  gap: 0.45rem;
}

.viz-progress-head {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--ink-soft);
}

.data-visuals.compact .viz-progress-head {
  font-size: 0.78rem;
}

.viz-num {
  font-weight: 700;
  color: var(--ink);
  white-space: nowrap;
  font-size: 1rem;
}

.data-visuals.compact .viz-num {
  font-size: inherit;
}

.viz-unit {
  margin-left: 0.15rem;
  font-weight: 600;
  color: var(--mist);
  font-size: 0.78rem;
}

.viz-track {
  height: 0.85rem;
  margin-top: 0.35rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--line) 70%, transparent);
  overflow: hidden;
}

.data-visuals.compact .viz-track {
  height: 0.42rem;
  margin-top: 0.2rem;
}

.viz-fill,
.viz-bar-fill {
  width: 0;
  height: 100%;
  border-radius: 999px;
  transition: width 0.85s cubic-bezier(0.22, 1, 0.36, 1);
  transition-delay: var(--viz-delay, 0ms);
}

.viz-block.is-inview .viz-fill,
.viz-block:focus-within .viz-fill,
.viz-block.is-inview .viz-bar-fill,
.viz-block:focus-within .viz-bar-fill {
  width: var(--viz-w);
}

.viz-pct {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.78rem;
  color: var(--mist);
  text-align: right;
  opacity: 0;
  transform: translateY(4px);
  transition:
    opacity 0.45s ease,
    transform 0.45s ease;
  transition-delay: calc(var(--viz-delay, 0ms) + 120ms);
}

.viz-block.is-inview .viz-pct,
.viz-block:focus-within .viz-pct {
  opacity: 1;
  transform: translateY(0);
}

.data-visuals.compact .viz-pct {
  margin-top: 0.12rem;
  font-size: 0.68rem;
}

.viz-bars {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.data-visuals.compact .viz-bars {
  gap: 0.38rem;
}

.viz-bars li {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.6fr) auto;
  gap: 0.55rem;
  align-items: center;
  font-size: 0.92rem;
}

.data-visuals.compact .viz-bars li {
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.4fr) auto;
  gap: 0.35rem;
  font-size: 0.78rem;
}

.viz-bar-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-soft);
}

.viz-bar-track {
  height: 0.75rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--line) 70%, transparent);
  overflow: hidden;
}

.data-visuals.compact .viz-bar-track {
  height: 0.38rem;
}

.viz-bar-val {
  font-weight: 700;
  color: var(--ink);
  white-space: nowrap;
  font-size: 0.88rem;
}

.data-visuals.compact .viz-bar-val {
  font-size: 0.74rem;
}

.viz-donut-row {
  display: flex;
  gap: 1rem;
  align-items: center;
}

.data-visuals.compact .viz-donut-row {
  gap: 0.65rem;
}

.viz-donut-ring {
  width: clamp(6.5rem, 22vw, 9rem);
  height: clamp(6.5rem, 22vw, 9rem);
  flex-shrink: 0;
  border-radius: 50%;
  position: relative;
  transform: scale(0.82) rotate(-18deg);
  opacity: 0.55;
  transition:
    transform 0.9s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.55s ease;
}

.data-visuals.compact .viz-donut-ring {
  width: 4.6rem;
  height: 4.6rem;
}

.viz-block.is-inview .viz-donut-ring,
.viz-block:focus-within .viz-donut-ring {
  transform: scale(1) rotate(0deg);
  opacity: 1;
}

.viz-donut-ring::after {
  content: '';
  position: absolute;
  inset: 18%;
  border-radius: 50%;
  background: var(--surface, #fff);
}

.viz-legend {
  list-style: none;
  margin: 0;
  padding: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
  font-size: 0.88rem;
}

.data-visuals.compact .viz-legend {
  gap: 0.28rem;
  font-size: 0.76rem;
}

.viz-legend li {
  display: grid;
  grid-template-columns: auto 1fr auto auto;
  gap: 0.4rem;
  align-items: center;
  color: var(--ink-soft);
  opacity: 0;
  transform: translateX(-8px);
  transition:
    opacity 0.45s ease,
    transform 0.45s ease;
  transition-delay: var(--viz-delay, 0ms);
}

.viz-block.is-inview .viz-legend li,
.viz-block:focus-within .viz-legend li {
  opacity: 1;
  transform: translateX(0);
}

.viz-legend .dot {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
}

.data-visuals.compact .viz-legend .dot {
  width: 0.45rem;
  height: 0.45rem;
}

.viz-legend strong {
  color: var(--ink);
  font-size: 0.86rem;
}

.data-visuals.compact .viz-legend strong {
  font-size: 0.74rem;
}

.viz-share {
  font-size: 0.76rem;
  color: var(--mist);
  min-width: 2.2rem;
  text-align: right;
}

.data-visuals.compact .viz-share {
  font-size: 0.68rem;
  min-width: 2rem;
}

@media (max-width: 380px) {
  .viz-bars li {
    grid-template-columns: 1fr;
    gap: 0.2rem;
  }

  .viz-bar-val {
    text-align: left;
  }

  .viz-donut-row {
    flex-direction: column;
    align-items: stretch;
  }
}

@media (prefers-reduced-motion: reduce) {
  .viz-fill,
  .viz-bar-fill,
  .viz-donut-ring,
  .viz-pct,
  .viz-legend li,
  .viz-block {
    transition: none !important;
    animation: none !important;
  }

  .viz-fill,
  .viz-bar-fill {
    width: var(--viz-w);
  }

  .viz-donut-ring {
    transform: none;
    opacity: 1;
  }

  .viz-pct,
  .viz-legend li {
    opacity: 1;
    transform: none;
  }

  .viz-block.is-inview,
  .viz-block:focus-within {
    transform: none;
  }
}
</style>
