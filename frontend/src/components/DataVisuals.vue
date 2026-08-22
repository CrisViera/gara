<script setup>
import { computed } from 'vue'

const props = defineProps({
  visuals: { type: Array, default: () => [] },
  compact: { type: Boolean, default: false },
})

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
</script>

<template>
  <div v-if="visuals?.length" class="data-visuals" :class="{ compact }">
    <section
      v-for="(viz, vi) in visuals.filter((v) => v.kind === 'progress')"
      :key="`p-${vi}`"
      class="viz-block"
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
                width: `${pct(item.value, item.max) ?? Math.min(100, item.value)}%`,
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
    >
      <h4 v-if="viz.title" class="viz-title">{{ viz.title }}</h4>
      <ul class="viz-bars">
        <li v-for="(item, ii) in viz.items" :key="ii">
          <span class="viz-bar-label">{{ item.label }}</span>
          <div class="viz-bar-track">
            <div
              class="viz-bar-fill"
              :style="{ width: `${barWidth(item.value, viz.items)}%`, background: color(item) }"
            />
          </div>
          <span class="viz-bar-val">
            {{ item.value }}<span v-if="item.unit" class="viz-unit">{{ item.unit }}</span>
          </span>
        </li>
      </ul>
    </section>

    <section v-for="(donut, di) in donuts" :key="`d-${di}`" class="viz-block viz-donut-wrap">
      <h4 v-if="donut.title" class="viz-title">{{ donut.title }}</h4>
      <div class="viz-donut-row">
        <div class="viz-donut-ring" :style="{ background: `conic-gradient(${donut.gradient})` }" />
        <ul class="viz-legend">
          <li v-for="(seg, si) in donut.segments" :key="si">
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
  gap: 0.65rem;
  margin: 0.45rem 0 0.35rem;
}
.data-visuals.compact {
  gap: 0.45rem;
  margin-top: 0.35rem;
}
.viz-block {
  padding: 0.55rem 0.6rem;
  border-radius: 0.75rem;
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  border: 1px solid var(--line);
}
.viz-title {
  margin: 0 0 0.45rem;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--mist);
}
.viz-progress-list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.viz-progress-head {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink-soft);
}
.viz-num {
  font-weight: 700;
  color: var(--ink);
  white-space: nowrap;
}
.viz-unit {
  margin-left: 0.15rem;
  font-weight: 600;
  color: var(--mist);
  font-size: 0.72rem;
}
.viz-track {
  height: 0.42rem;
  margin-top: 0.2rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--line) 70%, transparent);
  overflow: hidden;
}
.viz-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.5s ease;
}
.viz-pct {
  display: block;
  margin-top: 0.12rem;
  font-size: 0.68rem;
  color: var(--mist);
  text-align: right;
}
.viz-bars {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.38rem;
}
.viz-bars li {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.4fr) auto;
  gap: 0.35rem;
  align-items: center;
  font-size: 0.78rem;
}
.viz-bar-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-soft);
}
.viz-bar-track {
  height: 0.38rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--line) 70%, transparent);
  overflow: hidden;
}
.viz-bar-fill {
  height: 100%;
  border-radius: 999px;
}
.viz-bar-val {
  font-weight: 700;
  color: var(--ink);
  white-space: nowrap;
  font-size: 0.74rem;
}
.viz-donut-row {
  display: flex;
  gap: 0.65rem;
  align-items: center;
}
.viz-donut-ring {
  width: 4.6rem;
  height: 4.6rem;
  flex-shrink: 0;
  border-radius: 50%;
  position: relative;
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
  gap: 0.28rem;
  font-size: 0.76rem;
}
.viz-legend li {
  display: grid;
  grid-template-columns: auto 1fr auto auto;
  gap: 0.3rem;
  align-items: center;
  color: var(--ink-soft);
}
.viz-legend .dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
}
.viz-legend strong {
  color: var(--ink);
  font-size: 0.74rem;
}
.viz-share {
  font-size: 0.68rem;
  color: var(--mist);
  min-width: 2rem;
  text-align: right;
}
@media (max-width: 380px) {
  .viz-bars li {
    grid-template-columns: 1fr;
    gap: 0.15rem;
  }
  .viz-bar-val {
    text-align: left;
  }
}
</style>
