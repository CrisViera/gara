<script setup>
import { computed, defineComponent, h, onMounted, ref, watch } from 'vue'
import { fetchAnalyticsDashboard } from '../api/gara.js'

const props = defineProps({
  open: { type: Boolean, default: false },
})

const emit = defineEmits(['close'])

const loading = ref(false)
const error = ref('')
const data = ref(null)
const days = ref(30)
const tab = ref('overview')
const contentKey = ref(0)

const tabs = computed(() => {
  const access = data.value?.access || {}
  const list = []
  if (access.overview) list.push({ id: 'overview', label: 'General' })
  if (access.apps) list.push({ id: 'apps', label: 'Apps' })
  if (access.media) list.push({ id: 'media', label: 'Media' })
  if (access.product) list.push({ id: 'product', label: 'Producto' })
  if (access.ops) list.push({ id: 'ops', label: 'Ops' })
  if (access.users) list.push({ id: 'users', label: 'Usuarios' })
  return list
})

watch(tabs, (list) => {
  if (list.length && !list.some((t) => t.id === tab.value)) {
    tab.value = list[0].id
  }
})

watch(tab, () => {
  contentKey.value += 1
})

function animateCount(from, to, duration, onFrame) {
  const start = performance.now()
  const diff = to - from
  function frame(now) {
    const t = Math.min(1, (now - start) / duration)
    const eased = 1 - (1 - t) ** 3
    onFrame(from + diff * eased)
    if (t < 1) requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

const AnimatedNum = defineComponent({
  name: 'AnimatedNum',
  props: {
    value: { type: [Number, String], default: 0 },
    suffix: { type: String, default: '' },
    decimals: { type: Number, default: 0 },
  },
  setup(p) {
    const shown = ref(0)
    watch(
      () => p.value,
      (v) => {
        const target = Number(v) || 0
        const from = shown.value
        animateCount(from, target, 720, (n) => {
          shown.value = p.decimals ? Number(n.toFixed(p.decimals)) : Math.round(n)
        })
      },
      { immediate: true },
    )
    return () => h('strong', { class: 'anim-num' }, `${shown.value}${p.suffix}`)
  },
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    data.value = await fetchAnalyticsDashboard(days.value)
    contentKey.value += 1
    if (tabs.value.length && !tabs.value.some((t) => t.id === tab.value)) {
      tab.value = tabs.value[0].id
    }
  } catch (err) {
    error.value = err.message || 'No pude cargar analíticas'
    data.value = null
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (props.open) load()
})

watch(
  () => props.open,
  (open) => {
    if (open) load()
  },
)

const maxDay = computed(() => {
  const series = data.value?.overview?.series?.eventsByDay || []
  return Math.max(1, ...series.map((d) => d.count))
})

function barHeight(count, max = maxDay.value) {
  return `${Math.max(8, (count / max) * 100)}%`
}

function barStyle(count, i, max) {
  return {
    '--bar-h': barHeight(count, max),
    '--i': i,
  }
}

function fmtDate(ts) {
  return new Date(ts).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })
}

function fmtBytes(n) {
  if (!n) return '0 B'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function usersChartMax(rows = []) {
  return Math.max(1, ...rows.map((d) => d.count))
}
</script>

<template>
  <Transition name="analytics-shell">
    <div v-if="open" class="analytics-shell" role="dialog" aria-labelledby="analytics-title">
      <header class="head anim-head">
        <div class="head-copy">
          <h2 id="analytics-title">Analíticas Gara</h2>
          <p class="sub">Uso, conversiones, producto y operaciones</p>
        </div>
        <div class="head-actions">
          <select v-model.number="days" class="range anim-pop" @change="load">
            <option :value="7">7 días</option>
            <option :value="30">30 días</option>
            <option :value="90">90 días</option>
          </select>
          <button type="button" class="close anim-pop" aria-label="Cerrar" @click="emit('close')">
            ✕
          </button>
        </div>
      </header>

      <nav v-if="tabs.length > 1" class="tabs">
        <button
          v-for="(t, i) in tabs"
          :key="t.id"
          type="button"
          class="tab anim-tab"
          :class="{ active: tab === t.id }"
          :style="{ '--i': i }"
          @click="tab = t.id"
        >
          <span class="tab-label">{{ t.label }}</span>
          <span v-if="tab === t.id" class="tab-glow" aria-hidden="true" />
        </button>
      </nav>

      <div v-if="loading" class="state loading-state">
        <div class="loader" aria-hidden="true">
          <span /><span /><span />
        </div>
        <p>Cargando analíticas…</p>
        <div class="skeleton-grid">
          <div v-for="n in 8" :key="n" class="skeleton-kpi" :style="{ '--i': n }" />
        </div>
      </div>

      <p v-else-if="error" class="state error anim-shake">{{ error }}</p>

      <Transition v-else-if="data" name="tab-panel" mode="out-in">
        <div :key="`${tab}-${contentKey}`" class="body">
          <!-- General -->
          <template v-if="tab === 'overview' && data.overview">
            <div class="kpis">
              <article
                v-for="(kpi, i) in [
                  { k: 'Turnos chat', v: data.overview.totals.chatTurns },
                  { k: 'Conversiones OK', v: data.overview.totals.conversionsOk },
                  { k: 'Fallos conversión', v: data.overview.totals.conversionsFail },
                  { k: 'Éxito media', v: data.overview.totals.conversionSuccessRate, suffix: '%' },
                  { k: 'Tools OK', v: data.overview.totals.toolOk },
                  { k: 'Fast path', v: data.overview.totals.fastPathHits },
                  { k: 'Turnos LLM', v: data.overview.totals.llmTurns },
                  { k: 'Usuarios', v: data.overview.totals.users },
                ]"
                :key="kpi.k"
                class="kpi anim-kpi"
                :style="{ '--i': i }"
              >
                <span class="k">{{ kpi.k }}</span>
                <AnimatedNum :value="kpi.v" :suffix="kpi.suffix || ''" />
              </article>
            </div>

            <section class="panel anim-panel" style="--i: 0">
              <h3>Actividad por día</h3>
              <div class="chart">
                <div
                  v-for="(row, i) in data.overview.series.eventsByDay"
                  :key="row.date"
                  class="bar-wrap anim-bar-wrap"
                  :style="{ '--i': i }"
                >
                  <div
                    class="bar anim-bar"
                    :style="barStyle(row.count, i)"
                    :title="`${row.date}: ${row.count}`"
                  />
                  <span class="bar-label">{{ row.date.slice(5) }}</span>
                </div>
              </div>
            </section>

            <section class="panel anim-panel" style="--i: 1">
              <h3>Eventos por tipo</h3>
              <ul class="list">
                <li
                  v-for="(row, i) in data.overview.breakdown.byType"
                  :key="row.type"
                  class="anim-row"
                  :style="{ '--i': i }"
                >
                  <span>{{ row.type }}</span>
                  <AnimatedNum :value="row.count" />
                </li>
              </ul>
            </section>
          </template>

          <!-- Apps -->
          <template v-if="tab === 'apps' && data.apps">
            <div class="cols">
              <section class="panel anim-panel" style="--i: 0">
                <h3>Por app</h3>
                <ul class="list">
                  <li
                    v-for="(row, i) in data.apps.byApp"
                    :key="row.app"
                    class="anim-row"
                    :style="{ '--i': i }"
                  >
                    <span>{{ row.app }}</span>
                    <AnimatedNum :value="row.count" />
                  </li>
                </ul>
              </section>
              <section class="panel anim-panel" style="--i: 1">
                <h3>Por tool</h3>
                <ul class="list">
                  <li
                    v-for="(row, i) in data.apps.byTool"
                    :key="row.tool"
                    class="anim-row"
                    :style="{ '--i': i }"
                  >
                    <span>{{ row.tool }}</span>
                    <AnimatedNum :value="row.count" />
                  </li>
                </ul>
              </section>
            </div>
            <section class="panel anim-panel" style="--i: 2">
              <h3>Latencia tools (p50 / p95 ms)</h3>
              <ul class="list">
                <li
                  v-for="(row, i) in data.apps.latency"
                  :key="row.tool"
                  class="anim-row"
                  :style="{ '--i': i }"
                >
                  <span>{{ row.tool }}</span>
                  <strong>{{ row.p50 }} / {{ row.p95 }} ms</strong>
                </li>
              </ul>
            </section>
          </template>

          <!-- Media -->
          <template v-if="tab === 'media' && data.media">
            <div class="kpis">
              <article
                v-for="(kpi, i) in [
                  { k: 'OK', v: data.media.conversionsOk },
                  { k: 'Fallos', v: data.media.conversionsFail },
                  { k: 'Éxito', v: data.media.successRate, suffix: '%' },
                  { k: 'YouTube', v: data.media.youtubeOk },
                  { k: 'Descargas', v: data.media.downloads },
                  { k: 'Latencia p50', v: data.media.latencyMs.p50, suffix: ' ms' },
                  { k: 'Latencia p95', v: data.media.latencyMs.p95, suffix: ' ms' },
                ]"
                :key="kpi.k"
                class="kpi anim-kpi"
                :style="{ '--i': i }"
              >
                <span class="k">{{ kpi.k }}</span>
                <AnimatedNum :value="kpi.v" :suffix="kpi.suffix || ''" />
              </article>
            </div>
            <div class="cols">
              <section class="panel anim-panel" style="--i: 0">
                <h3>Por formato</h3>
                <ul class="list">
                  <li
                    v-for="(row, i) in data.media.byFormat"
                    :key="row.format"
                    class="anim-row"
                    :style="{ '--i': i }"
                  >
                    <span>{{ row.format }}</span>
                    <AnimatedNum :value="row.count" />
                  </li>
                </ul>
              </section>
              <section class="panel anim-panel" style="--i: 1">
                <h3>Bytes</h3>
                <ul class="list">
                  <li
                    v-for="(row, i) in [
                      { label: 'Entrada media', val: fmtBytes(data.media.bytes.inputAvg) },
                      { label: 'Salida media', val: fmtBytes(data.media.bytes.outputAvg) },
                      { label: 'Total entrada', val: fmtBytes(data.media.bytes.inputTotal) },
                      { label: 'Total salida', val: fmtBytes(data.media.bytes.outputTotal) },
                    ]"
                    :key="row.label"
                    class="anim-row"
                    :style="{ '--i': i }"
                  >
                    <span>{{ row.label }}</span>
                    <strong class="anim-fade-in" :style="{ '--i': i + 2 }">{{ row.val }}</strong>
                  </li>
                </ul>
              </section>
            </div>
          </template>

          <!-- Producto -->
          <template v-if="tab === 'product' && data.product">
            <div class="kpis">
              <article
                v-for="(kpi, i) in [
                  { k: 'Fast path', v: data.product.fastPathHits },
                  { k: 'LLM', v: data.product.llmTurns },
                  { k: '% fast path', v: data.product.fastPathShare, suffix: '%' },
                  { k: 'Tools/turno LLM', v: data.product.llmToolCallsAvg, decimals: 1 },
                  { k: 'Cancelaciones', v: data.product.confirmationsCancelled },
                ]"
                :key="kpi.k"
                class="kpi anim-kpi"
                :style="{ '--i': i }"
              >
                <span class="k">{{ kpi.k }}</span>
                <AnimatedNum
                  :value="kpi.v"
                  :suffix="kpi.suffix || ''"
                  :decimals="kpi.decimals || 0"
                />
              </article>
            </div>
            <section class="panel anim-panel" style="--i: 0">
              <h3>Rutas rápidas</h3>
              <ul class="list">
                <li
                  v-for="(row, i) in data.product.topPaths"
                  :key="row.path"
                  class="anim-row"
                  :style="{ '--i': i }"
                >
                  <span>{{ row.path }}</span>
                  <AnimatedNum :value="row.count" />
                </li>
              </ul>
            </section>
          </template>

          <!-- Ops -->
          <template v-if="tab === 'ops' && data.ops">
            <section v-if="data.ops.alerts?.length" class="panel alerts anim-panel" style="--i: 0">
              <h3>Alertas</h3>
              <ul class="alert-list">
                <li
                  v-for="(a, i) in data.ops.alerts"
                  :key="i"
                  class="anim-alert"
                  :class="a.level"
                  :style="{ '--i': i }"
                >
                  <code>{{ a.code }}</code>
                  <span>{{ a.message }}</span>
                </li>
              </ul>
            </section>
            <div class="kpis">
              <article class="kpi anim-kpi" style="--i: 0">
                <span class="k">Error conversión</span>
                <AnimatedNum :value="data.ops.errorRate.conversion" suffix="%" />
              </article>
              <article class="kpi anim-kpi" style="--i: 1">
                <span class="k">Error tools</span>
                <AnimatedNum :value="data.ops.errorRate.tools" suffix="%" />
              </article>
            </div>
            <section v-if="data.ops.recentErrors?.length" class="panel anim-panel" style="--i: 1">
              <h3>Errores recientes</h3>
              <ul class="errors">
                <li
                  v-for="(err, i) in data.ops.recentErrors"
                  :key="i"
                  class="anim-row"
                  :style="{ '--i': i }"
                >
                  <time>{{ fmtDate(err.ts) }}</time>
                  <span>{{ err.message }}</span>
                  <code v-if="err.code">{{ err.code }}</code>
                </li>
              </ul>
            </section>
          </template>

          <!-- Usuarios -->
          <template v-if="tab === 'users' && data.users">
            <div class="kpis">
              <article
                v-for="(kpi, i) in [
                  { k: 'DAU', v: data.users.dau },
                  { k: 'WAU', v: data.users.wau },
                  { k: 'MAU', v: data.users.mau },
                  { k: 'Sesiones únicas', v: data.users.uniqueSessions },
                  { k: 'Altas', v: data.users.signups },
                ]"
                :key="kpi.k"
                class="kpi anim-kpi"
                :style="{ '--i': i }"
              >
                <span class="k">{{ kpi.k }}</span>
                <AnimatedNum :value="kpi.v" />
              </article>
            </div>
            <section class="panel anim-panel" style="--i: 0">
              <h3>Activos por día</h3>
              <div class="chart">
                <div
                  v-for="(row, i) in data.users.series.activeUsersByDay"
                  :key="row.date"
                  class="bar-wrap anim-bar-wrap"
                  :style="{ '--i': i }"
                >
                  <div
                    class="bar alt anim-bar"
                    :style="barStyle(row.count, i, usersChartMax(data.users.series.activeUsersByDay))"
                    :title="`${row.date}: ${row.count}`"
                  />
                  <span class="bar-label">{{ row.date.slice(5) }}</span>
                </div>
              </div>
            </section>
          </template>
        </div>
      </Transition>
    </div>
  </Transition>
</template>

<style scoped>
.analytics-shell {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: color-mix(in srgb, var(--surface) 96%, transparent);
  backdrop-filter: blur(10px);
  overflow: auto;
  padding: 1rem 1rem 2rem;
}

.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
  max-width: 56rem;
  margin: 0 auto 1rem;
}

.head h2 {
  margin: 0;
  font-size: 1.35rem;
}

.sub {
  margin: 0.2rem 0 0;
  color: var(--ink-soft);
  font-size: 0.88rem;
}

.head-actions {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.range,
.close,
.tab {
  border: 1px solid var(--line);
  background: var(--surface);
  border-radius: 0.65rem;
  padding: 0.4rem 0.55rem;
  font-weight: 700;
}

.close {
  width: 2.2rem;
  height: 2.2rem;
  cursor: pointer;
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  max-width: 56rem;
  margin: 0 auto 0.75rem;
}

.tab {
  position: relative;
  cursor: pointer;
  font-size: 0.82rem;
  overflow: hidden;
  transition:
    transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    background 0.25s ease,
    border-color 0.25s ease,
    box-shadow 0.25s ease;
}

.tab-label {
  position: relative;
  z-index: 1;
}

.tab-glow {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 50% 120%, color-mix(in srgb, var(--sea) 35%, transparent), transparent 70%);
  animation: tab-glow 2.4s ease-in-out infinite alternate;
}

.tab.active {
  background: var(--sea-soft);
  border-color: var(--sea);
  box-shadow: 0 4px 14px color-mix(in srgb, var(--sea) 22%, transparent);
}

.body {
  max-width: 56rem;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
  gap: 0.55rem;
}

.kpi {
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--sea-soft);
  transition:
    transform 0.3s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.3s ease;
}

.kpi:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 20px color-mix(in srgb, var(--sea) 18%, transparent);
}

.kpi .k {
  display: block;
  font-size: 0.72rem;
  color: var(--mist);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.kpi :deep(.anim-num),
.kpi strong {
  display: block;
  font-size: 1.25rem;
  font-variant-numeric: tabular-nums;
}

.panel {
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
  padding: 0.75rem 0.85rem;
  transition: box-shadow 0.35s ease;
}

.panel:hover {
  box-shadow: 0 6px 22px color-mix(in srgb, var(--sea) 10%, transparent);
}

.panel h3 {
  margin: 0 0 0.55rem;
  font-size: 0.92rem;
}

.chart {
  display: flex;
  align-items: flex-end;
  gap: 0.35rem;
  min-height: 7rem;
}

.bar-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
}

.bar {
  width: 100%;
  max-width: 2rem;
  height: var(--bar-h, 8px);
  background: linear-gradient(180deg, var(--sea-deep), color-mix(in srgb, var(--sea) 70%, white));
  border-radius: 0.35rem 0.35rem 0.1rem 0.1rem;
  min-height: 8px;
  transform-origin: bottom center;
  transform: scaleY(0);
}

.bar.alt {
  background: linear-gradient(180deg, #5a8a6a, color-mix(in srgb, #7ab893 70%, white));
}

.bar-label {
  font-size: 0.62rem;
  color: var(--mist);
}

.cols {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.75rem;
}

.list,
.errors,
.alert-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.list li,
.errors li,
.alert-list li {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.35rem 0;
  border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
  font-size: 0.84rem;
  transition: background 0.2s ease, padding-left 0.25s ease;
}

.list li:hover,
.errors li:hover {
  padding-left: 0.25rem;
  background: color-mix(in srgb, var(--sea-soft) 55%, transparent);
}

.errors li,
.alert-list li {
  flex-wrap: wrap;
}

.errors time {
  color: var(--mist);
  font-size: 0.75rem;
}

.errors code,
.alert-list code {
  font-size: 0.72rem;
  color: var(--sea-deep);
}

.alert-list li.warning {
  color: color-mix(in srgb, #b8860b 85%, var(--ink));
}

.alert-list li.critical {
  color: color-mix(in srgb, #c4554a 85%, var(--ink));
}

.state {
  text-align: center;
  padding: 2rem;
  max-width: 56rem;
  margin: 0 auto;
}

.state.error {
  color: color-mix(in srgb, #c4554a 80%, var(--ink));
}

.loading-state p {
  margin: 0.75rem 0 1.25rem;
  color: var(--ink-soft);
}

.loader {
  display: inline-flex;
  gap: 0.35rem;
  align-items: center;
  justify-content: center;
}

.loader span {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: var(--sea);
  animation: loader-bounce 0.9s ease-in-out infinite;
}

.loader span:nth-child(2) {
  animation-delay: 0.12s;
}

.loader span:nth-child(3) {
  animation-delay: 0.24s;
}

.skeleton-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
  gap: 0.55rem;
}

.skeleton-kpi {
  height: 4.2rem;
  border-radius: var(--radius-card);
  background: linear-gradient(
    110deg,
    color-mix(in srgb, var(--sea-soft) 80%, transparent) 30%,
    color-mix(in srgb, var(--sea) 25%, white) 50%,
    color-mix(in srgb, var(--sea-soft) 80%, transparent) 70%
  );
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
  animation-delay: calc(var(--i, 0) * 80ms);
}

/* Shell enter/leave */
.analytics-shell-enter-active {
  transition:
    opacity 0.38s ease,
    transform 0.42s cubic-bezier(0.22, 1, 0.36, 1);
}

.analytics-shell-leave-active {
  transition:
    opacity 0.28s ease,
    transform 0.32s ease;
}

.analytics-shell-enter-from,
.analytics-shell-leave-to {
  opacity: 0;
  transform: translateY(1.25rem) scale(0.985);
}

/* Tab content */
.tab-panel-enter-active {
  transition:
    opacity 0.32s ease,
    transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
}

.tab-panel-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.22s ease;
}

.tab-panel-enter-from {
  opacity: 0;
  transform: translateY(12px);
}

.tab-panel-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

/* Staggered elements */
.anim-head {
  animation: slide-down 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.anim-pop {
  animation: pop-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
  animation-delay: 0.12s;
}

.anim-tab {
  animation: fade-up 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
  animation-delay: calc(var(--i, 0) * 55ms + 80ms);
}

.anim-kpi {
  animation: fade-up 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
  animation-delay: calc(var(--i, 0) * 55ms);
}

.anim-panel {
  animation: fade-up 0.6s cubic-bezier(0.22, 1, 0.36, 1) both;
  animation-delay: calc(var(--i, 0) * 90ms + 120ms);
}

.anim-bar-wrap {
  animation: fade-in 0.4s ease both;
  animation-delay: calc(var(--i, 0) * 35ms + 180ms);
}

.anim-bar {
  animation: bar-rise 0.75s cubic-bezier(0.22, 1, 0.36, 1) forwards;
  animation-delay: calc(var(--i, 0) * 45ms + 220ms);
}

.anim-row {
  animation: row-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
  animation-delay: calc(var(--i, 0) * 40ms + 100ms);
}

.anim-alert {
  animation: alert-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) both;
  animation-delay: calc(var(--i, 0) * 70ms);
}

.anim-alert.critical {
  animation-name: alert-in, alert-pulse;
  animation-duration: 0.5s, 2.2s;
  animation-delay: calc(var(--i, 0) * 70ms), 0.6s;
  animation-iteration-count: 1, infinite;
  animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1), ease-in-out;
}

.anim-shake {
  animation: shake 0.55s ease both;
}

.anim-fade-in {
  animation: fade-in 0.5s ease both;
  animation-delay: calc(var(--i, 0) * 50ms);
}

@keyframes slide-down {
  from {
    opacity: 0;
    transform: translateY(-14px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes fade-up {
  from {
    opacity: 0;
    transform: translateY(16px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes pop-in {
  from {
    opacity: 0;
    transform: scale(0.88);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes bar-rise {
  from {
    transform: scaleY(0);
  }
  to {
    transform: scaleY(1);
  }
}

@keyframes row-in {
  from {
    opacity: 0;
    transform: translateX(-10px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes alert-in {
  from {
    opacity: 0;
    transform: translateX(12px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes alert-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 color-mix(in srgb, #c4554a 0%, transparent);
  }
  50% {
    box-shadow: 0 0 0 4px color-mix(in srgb, #c4554a 18%, transparent);
  }
}

@keyframes tab-glow {
  from {
    opacity: 0.4;
  }
  to {
    opacity: 1;
  }
}

@keyframes loader-bounce {
  0%,
  80%,
  100% {
    transform: scale(0.65);
    opacity: 0.45;
  }
  40% {
    transform: scale(1);
    opacity: 1;
  }
}

@keyframes shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

@keyframes shake {
  0%,
  100% {
    transform: translateX(0);
  }
  20%,
  60% {
    transform: translateX(-6px);
  }
  40%,
  80% {
    transform: translateX(6px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .analytics-shell-enter-active,
  .analytics-shell-leave-active,
  .tab-panel-enter-active,
  .tab-panel-leave-active,
  .anim-head,
  .anim-pop,
  .anim-tab,
  .anim-kpi,
  .anim-panel,
  .anim-bar-wrap,
  .anim-bar,
  .anim-row,
  .anim-alert,
  .anim-shake,
  .anim-fade-in,
  .skeleton-kpi,
  .loader span,
  .tab-glow {
    animation: none !important;
    transition: none !important;
  }

  .bar {
    transform: scaleY(1);
  }

  .kpi:hover {
    transform: none;
  }
}
</style>
