<script setup>
import { computed, defineComponent, h, onMounted, ref, watch } from 'vue'
import { exportAnalyticsCsv, fetchAnalyticsDashboard } from '../api/gara.js'
import {
  humanizeAlertCode,
  humanizeApp,
  humanizeEventType,
  humanizeFormat,
  humanizePath,
  humanizeTool,
  KPI_HELP,
} from '../lib/analyticsLabels.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  embedded: { type: Boolean, default: false },
})

const emit = defineEmits(['close'])

const loading = ref(false)
const exporting = ref(false)
const error = ref('')
const data = ref(null)
const days = ref(30)
const tab = ref('overview')
const contentKey = ref(0)
const refreshedAt = ref(null)

const tabs = computed(() => {
  const access = data.value?.access || {}
  const list = []
  if (access.overview) list.push({ id: 'overview', label: 'General' })
  if (access.apps) list.push({ id: 'apps', label: 'Aplicaciones' })
  if (access.media) list.push({ id: 'media', label: 'Medios' })
  if (access.product) list.push({ id: 'product', label: 'Producto' })
  if (access.ops) list.push({ id: 'ops', label: 'Operaciones' })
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
    refreshedAt.value = Date.now()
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

const lastUpdatedLabel = computed(() => {
  const ts = refreshedAt.value || data.value?.generatedAt
  if (!ts) return ''
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000))
  if (mins < 1) return 'Actualizado hace un momento'
  if (mins === 1) return 'Actualizado hace 1 min'
  return `Actualizado hace ${mins} min`
})

function helpFor(key) {
  return data.value?.kpiHelp?.[key] || KPI_HELP[key] || ''
}

function compareFor(key) {
  return data.value?.comparison?.[key] || null
}

function formatDelta(key) {
  const c = compareFor(key)
  if (!c) return ''
  if (c.delta === 0) return '= periodo anterior'
  const sign = c.delta > 0 ? '+' : ''
  if (c.deltaPct != null) return `${sign}${c.delta} (${sign}${c.deltaPct}%)`
  return `${sign}${c.delta}`
}

function deltaClass(key) {
  const c = compareFor(key)
  if (!c || c.delta === 0) return 'flat'
  return c.delta > 0 ? 'up' : 'down'
}

async function exportCsv() {
  exporting.value = true
  try {
    await exportAnalyticsCsv(days.value)
  } catch (err) {
    error.value = err.message || 'No pude exportar'
  } finally {
    exporting.value = false
  }
}

function openAlertTab(alert) {
  if (alert?.actionTab) tab.value = alert.actionTab
}

const funnelMax = computed(() => {
  const steps = data.value?.funnel?.steps || []
  return Math.max(1, ...steps.map((s) => s.count))
})

function funnelWidth(count) {
  return `${Math.max(12, (count / funnelMax.value) * 100)}%`
}
</script>

<template>
  <div
    v-if="embedded || open"
    class="analytics-shell"
    :class="{ embedded }"
    :role="embedded ? 'region' : 'dialog'"
    aria-labelledby="analytics-title"
  >
      <header class="head anim-head">
        <div class="head-copy">
          <h2 id="analytics-title">Analíticas Gara</h2>
          <p class="sub">Uso, conversiones, producto y operaciones</p>
        </div>
        <div class="head-actions">
          <span v-if="lastUpdatedLabel && !loading" class="updated">{{ lastUpdatedLabel }}</span>
          <select v-model.number="days" class="range anim-pop" @change="load">
            <option :value="7">7 días</option>
            <option :value="30">30 días</option>
            <option :value="90">90 días</option>
          </select>
          <button type="button" class="ghost-btn anim-pop" :disabled="loading" title="Actualizar" @click="load">
            ↻
          </button>
          <button
            type="button"
            class="ghost-btn anim-pop"
            :disabled="exporting || loading"
            title="Exportar CSV"
            @click="exportCsv"
          >
            ⬇
          </button>
          <button
            v-if="!embedded"
            type="button"
            class="close anim-pop"
            aria-label="Cerrar"
            @click="emit('close')"
          >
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
            <p v-if="data.empty" class="empty-banner anim-panel">
              Sin actividad en estos {{ days }} días. Usa Gara o convierte un archivo para ver métricas aquí.
            </p>

            <div class="kpis">
              <article
                v-for="(kpi, i) in [
                  { k: 'Turnos de chat', v: data.overview.totals.chatTurns, cmp: 'chatTurns', help: 'chatTurns' },
                  { k: 'Conversiones correctas', v: data.overview.totals.conversionsOk, cmp: 'conversionsOk', help: 'conversionsOk' },
                  { k: 'Conversiones fallidas', v: data.overview.totals.conversionsFail, cmp: 'conversionsFail', help: 'conversionsFail' },
                  { k: 'Tasa de éxito en medios', v: data.overview.totals.conversionSuccessRate, suffix: '%', help: 'conversionSuccessRate' },
                  { k: 'Herramientas correctas', v: data.overview.totals.toolOk, cmp: 'toolOk', help: 'toolOk' },
                  { k: 'Respuestas rápidas', v: data.overview.totals.fastPathHits, cmp: 'fastPathHits', help: 'fastPathHits' },
                  { k: 'Turnos con modelo', v: data.overview.totals.llmTurns, cmp: 'llmTurns', help: 'llmTurns' },
                  { k: 'Usuarios registrados', v: data.overview.totals.users, help: 'users' },
                ]"
                :key="kpi.k"
                class="kpi anim-kpi"
                :style="{ '--i': i }"
              >
                <span class="k">
                  {{ kpi.k }}
                  <abbr v-if="helpFor(kpi.help)" class="hint" :title="helpFor(kpi.help)">?</abbr>
                </span>
                <div class="kpi-val">
                  <AnimatedNum :value="kpi.v" :suffix="kpi.suffix || ''" />
                  <span v-if="kpi.cmp && compareFor(kpi.cmp)" class="delta" :class="deltaClass(kpi.cmp)">
                    {{ formatDelta(kpi.cmp) }}
                  </span>
                </div>
              </article>
            </div>

            <section v-if="data.funnel?.steps?.length" class="panel anim-panel funnel-panel" style="--i: 0">
              <h3>Embudo de conversión</h3>
              <div class="funnel">
                <div v-for="(step, i) in data.funnel.steps" :key="step.id" class="funnel-step anim-row" :style="{ '--i': i }">
                  <span class="funnel-label">{{ step.label }}</span>
                  <div class="funnel-track">
                    <div class="funnel-bar" :style="{ width: funnelWidth(step.count) }" />
                  </div>
                  <strong>{{ step.count }}</strong>
                </div>
              </div>
              <p v-if="data.funnel.rates" class="funnel-rates">
                Chat → intento: {{ data.funnel.rates.chatToAttempt }}% ·
                Intento → OK: {{ data.funnel.rates.attemptToOk }}% ·
                OK → descarga: {{ data.funnel.rates.okToDownload }}%
              </p>
            </section>

            <div class="panel-grid">
            <section class="panel anim-panel" style="--i: 1">
              <h3>Actividad por día</h3>
              <div v-if="!data.overview.series.eventsByDay?.length" class="empty-inline">Sin datos diarios.</div>
              <div v-else class="chart chart-scroll">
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

            <section class="panel anim-panel" style="--i: 2">
              <h3>Eventos por tipo</h3>
              <p v-if="!data.overview.breakdown.byType?.length" class="empty-inline">Sin eventos registrados.</p>
              <ul v-else class="list">
                <li
                  v-for="(row, i) in data.overview.breakdown.byType"
                  :key="row.type"
                  class="anim-row"
                  :style="{ '--i': i }"
                >
                  <span>{{ row.label || humanizeEventType(row.type) }}</span>
                  <AnimatedNum :value="row.count" />
                </li>
              </ul>
            </section>
            </div>
          </template>

          <!-- Apps -->
          <template v-if="tab === 'apps' && data.apps">
            <p
              v-if="!data.apps.byApp?.length && !data.apps.byTool?.length"
              class="empty-banner anim-panel"
            >
              Sin actividad de aplicaciones en este periodo.
            </p>
            <div class="cols">
              <section class="panel anim-panel" style="--i: 0">
                <h3>Por aplicación</h3>
                <p v-if="!data.apps.byApp?.length" class="empty-inline">Sin datos.</p>
                <ul v-else class="list">
                  <li
                    v-for="(row, i) in data.apps.byApp"
                    :key="row.app"
                    class="anim-row"
                    :style="{ '--i': i }"
                  >
                    <span>{{ humanizeApp(row.app) }}</span>
                    <AnimatedNum :value="row.count" />
                  </li>
                </ul>
              </section>
              <section class="panel anim-panel" style="--i: 1">
                <h3>Por herramienta</h3>
                <p v-if="!data.apps.byTool?.length" class="empty-inline">Sin datos.</p>
                <ul v-else class="list">
                  <li
                    v-for="(row, i) in data.apps.byTool"
                    :key="row.tool"
                    class="anim-row"
                    :style="{ '--i': i }"
                  >
                    <span>{{ humanizeTool(row.tool) }}</span>
                    <AnimatedNum :value="row.count" />
                  </li>
                </ul>
              </section>
            </div>
            <section class="panel anim-panel" style="--i: 2">
              <h3>Latencia de herramientas (mediana / percentil 95)</h3>
              <p v-if="!data.apps.latency?.length" class="empty-inline">Sin muestras de latencia.</p>
              <ul v-else class="list">
                <li
                  v-for="(row, i) in data.apps.latency"
                  :key="row.tool"
                  class="anim-row"
                  :style="{ '--i': i }"
                >
                  <span>{{ humanizeTool(row.tool) }}</span>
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
                  { k: 'Conversiones correctas', v: data.media.conversionsOk, cmp: 'conversionsOk' },
                  { k: 'Conversiones fallidas', v: data.media.conversionsFail, cmp: 'conversionsFail' },
                  { k: 'Tasa de éxito', v: data.media.successRate, suffix: '%' },
                  { k: 'Extracciones de YouTube', v: data.media.youtubeOk },
                  { k: 'Descargas', v: data.media.downloads, cmp: 'downloads' },
                  { k: 'Latencia mediana', v: data.media.latencyMs.p50, suffix: ' ms' },
                  { k: 'Latencia percentil 95', v: data.media.latencyMs.p95, suffix: ' ms' },
                ]"
                :key="kpi.k"
                class="kpi anim-kpi"
                :style="{ '--i': i }"
              >
                <span class="k">{{ kpi.k }}</span>
                <div class="kpi-val">
                  <AnimatedNum :value="kpi.v" :suffix="kpi.suffix || ''" />
                  <span v-if="kpi.cmp && compareFor(kpi.cmp)" class="delta" :class="deltaClass(kpi.cmp)">
                    {{ formatDelta(kpi.cmp) }}
                  </span>
                </div>
              </article>
            </div>
            <div class="cols">
              <section class="panel anim-panel" style="--i: 0">
                <h3>Por formato</h3>
                <p v-if="!data.media.byFormat?.length" class="empty-inline">Sin conversiones por formato.</p>
                <ul v-else class="list">
                  <li
                    v-for="(row, i) in data.media.byFormat"
                    :key="row.format"
                    class="anim-row"
                    :style="{ '--i': i }"
                  >
                    <span>{{ humanizeFormat(row.format) }}</span>
                    <AnimatedNum :value="row.count" />
                  </li>
                </ul>
              </section>
              <section class="panel anim-panel" style="--i: 1">
                <h3>Tamaño de archivos</h3>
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
                  { k: 'Respuestas rápidas', v: data.product.fastPathHits },
                  { k: 'Turnos con modelo', v: data.product.llmTurns },
                  { k: 'Porcentaje de respuestas rápidas', v: data.product.fastPathShare, suffix: '%' },
                  { k: 'Herramientas por turno con modelo', v: data.product.llmToolCallsAvg, decimals: 1 },
                  { k: 'Confirmaciones canceladas', v: data.product.confirmationsCancelled },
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
                  <span>{{ humanizePath(row.path) }}</span>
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
                  <code>{{ humanizeAlertCode(a.code) }}</code>
                  <span>{{ a.message }}</span>
                  <button
                    v-if="a.actionTab"
                    type="button"
                    class="alert-action"
                    @click="openAlertTab(a)"
                  >
                    {{ a.actionLabel || 'Ver' }}
                  </button>
                </li>
              </ul>
            </section>
            <div class="kpis">
              <article class="kpi anim-kpi" style="--i: 0">
                <span class="k">Errores de conversión</span>
                <AnimatedNum :value="data.ops.errorRate.conversion" suffix="%" />
              </article>
              <article class="kpi anim-kpi" style="--i: 1">
                <span class="k">Errores de herramientas</span>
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
                  { k: 'Usuarios activos hoy', v: data.users.dau, help: 'dau' },
                  { k: 'Usuarios activos esta semana', v: data.users.wau, help: 'wau' },
                  { k: 'Usuarios activos este mes', v: data.users.mau, help: 'mau' },
                  { k: 'Sesiones únicas', v: data.users.uniqueSessions, help: 'uniqueSessions' },
                  { k: 'Registros nuevos', v: data.users.signups, help: 'signups' },
                ]"
                :key="kpi.k"
                class="kpi anim-kpi"
                :style="{ '--i': i }"
              >
                <span class="k">
                  {{ kpi.k }}
                  <abbr v-if="helpFor(kpi.help)" class="hint" :title="helpFor(kpi.help)">?</abbr>
                </span>
                <AnimatedNum :value="kpi.v" />
              </article>
            </div>
            <section class="panel anim-panel" style="--i: 0">
              <h3>Usuarios activos por día</h3>
              <p v-if="!data.users.series.activeUsersByDay?.length" class="empty-inline">Sin actividad de usuarios.</p>
              <div v-else class="chart chart-scroll">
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
</template>

<style scoped>
.analytics-shell {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: color-mix(in srgb, var(--surface) 96%, transparent);
  backdrop-filter: blur(10px);
  overflow-x: hidden;
  overflow-y: auto;
  width: 100%;
  max-width: 100%;
  padding: clamp(1rem, 2.5vw, 2rem) clamp(1rem, 3vw, 2.75rem) clamp(1.5rem, 3vw, 2.5rem);
  box-sizing: border-box;
}

.analytics-shell.embedded {
  position: relative;
  inset: auto;
  z-index: auto;
  background: transparent;
  backdrop-filter: none;
  overflow: visible;
  padding: 0;
}

.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1.25rem;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  margin: 0 0 1.25rem;
}

.head h2 {
  margin: 0;
  font-size: clamp(1.45rem, 2.2vw, 1.85rem);
}

.sub {
  margin: 0.35rem 0 0;
  color: var(--ink-soft);
  font-size: clamp(0.9rem, 1.2vw, 1rem);
}

.head-copy {
  min-width: 0;
  max-width: 100%;
}

.head-actions {
  display: flex;
  gap: 0.65rem;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  max-width: 100%;
  min-width: 0;
}

.range,
.close,
.tab,
.ghost-btn {
  border: 1px solid var(--line);
  background: var(--surface);
  border-radius: 0.75rem;
  padding: 0.5rem 0.75rem;
  font-weight: 700;
  font-size: 0.92rem;
}

.ghost-btn {
  min-width: 2.75rem;
  height: 2.75rem;
  cursor: pointer;
}

.ghost-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.updated {
  font-size: 0.78rem;
  color: var(--mist);
  white-space: nowrap;
}

.close {
  width: 2.75rem;
  height: 2.75rem;
  cursor: pointer;
  font-size: 1.1rem;
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  margin: 0 0 1.25rem;
}

.tab {
  position: relative;
  cursor: pointer;
  font-size: 0.92rem;
  padding: 0.55rem 0.95rem;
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
  width: 100%;
  max-width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: clamp(1rem, 2vw, 1.5rem);
}

.panel-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: clamp(1rem, 2vw, 1.5rem);
  min-width: 0;
  max-width: 100%;
}

.kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13.5rem), 1fr));
  gap: clamp(0.75rem, 1.5vw, 1.1rem);
  min-width: 0;
  max-width: 100%;
}

.kpi {
  padding: clamp(1rem, 1.8vw, 1.35rem) clamp(1rem, 2vw, 1.5rem);
  min-height: clamp(5.5rem, 10vw, 7rem);
  min-width: 0;
  max-width: 100%;
  border: 1px solid var(--line);
  border-radius: calc(var(--radius-card) + 2px);
  background: var(--sea-soft);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.65rem;
  transition:
    transform 0.3s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.3s ease;
}

.kpi:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 28px color-mix(in srgb, var(--sea) 20%, transparent);
}

.kpi .k {
  display: block;
  font-size: clamp(0.78rem, 1.1vw, 0.92rem);
  line-height: 1.35;
  color: var(--mist);
  letter-spacing: 0.01em;
  overflow-wrap: anywhere;
}

.kpi :deep(.anim-num),
.kpi strong {
  display: block;
  font-size: clamp(1.6rem, 3vw, 2.35rem);
  font-weight: 800;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.kpi-val {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.hint {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1rem;
  height: 1rem;
  margin-left: 0.25rem;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--mist) 60%, transparent);
  font-size: 0.65rem;
  font-weight: 800;
  text-decoration: none;
  cursor: help;
  vertical-align: middle;
}

.delta {
  font-size: clamp(0.72rem, 1vw, 0.82rem);
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.delta.up {
  color: color-mix(in srgb, #2d7a4f 90%, var(--ink));
}

.delta.down {
  color: color-mix(in srgb, #c4554a 90%, var(--ink));
}

.delta.flat {
  color: var(--mist);
}

.empty-banner {
  margin: 0;
  padding: clamp(0.85rem, 1.5vw, 1.1rem) clamp(1rem, 2vw, 1.35rem);
  border-radius: calc(var(--radius-card) + 2px);
  border: 1px dashed color-mix(in srgb, var(--sea) 45%, var(--line));
  background: color-mix(in srgb, var(--sea-soft) 65%, var(--surface));
  color: var(--ink-soft);
  font-size: clamp(0.88rem, 1.1vw, 0.98rem);
  line-height: 1.45;
}

.empty-inline {
  margin: 0;
  padding: 0.75rem 0;
  color: var(--mist);
  font-size: 0.92rem;
}

.funnel {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.funnel-step {
  display: grid;
  grid-template-columns: minmax(0, 11rem) minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}

.funnel-label {
  font-size: 0.88rem;
  color: var(--ink-soft);
  overflow-wrap: anywhere;
}

.funnel-track {
  height: 1.35rem;
  min-width: 0;
  border-radius: 0.5rem;
  background: color-mix(in srgb, var(--line) 55%, transparent);
  overflow: hidden;
}

.funnel-bar {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--sea-deep), var(--sea));
  transition: width 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}

.funnel-rates {
  margin: 0.85rem 0 0;
  font-size: 0.82rem;
  color: var(--mist);
  overflow-wrap: anywhere;
  line-height: 1.45;
}

.chart-scroll {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  padding-bottom: 0.35rem;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-x: contain;
}

.chart-scroll .bar-wrap {
  min-width: 1.75rem;
  flex: 0 0 auto;
}

.alert-action {
  margin-left: auto;
  border: 1px solid var(--line);
  background: var(--surface);
  border-radius: 0.5rem;
  padding: 0.25rem 0.55rem;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.alert-action:hover {
  background: var(--sea-soft);
  border-color: var(--sea);
}

.panel {
  border: 1px solid var(--line);
  border-radius: calc(var(--radius-card) + 2px);
  background: var(--surface);
  padding: clamp(1rem, 2vw, 1.5rem) clamp(1rem, 2.2vw, 1.65rem);
  transition: box-shadow 0.35s ease;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}

.panel:hover {
  box-shadow: 0 8px 28px color-mix(in srgb, var(--sea) 12%, transparent);
}

.panel h3 {
  margin: 0 0 clamp(0.75rem, 1.5vw, 1rem);
  font-size: clamp(1rem, 1.4vw, 1.15rem);
  font-weight: 800;
}

.chart {
  display: flex;
  align-items: flex-end;
  gap: clamp(0.35rem, 0.8vw, 0.65rem);
  min-height: clamp(10rem, 22vw, 16rem);
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.bar-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}

.bar {
  width: 100%;
  max-width: clamp(2rem, 3.5vw, 3.25rem);
  height: var(--bar-h, 8px);
  background: linear-gradient(180deg, var(--sea-deep), color-mix(in srgb, var(--sea) 70%, white));
  border-radius: 0.45rem 0.45rem 0.15rem 0.15rem;
  min-height: 10px;
  transform-origin: bottom center;
  transform: scaleY(0);
}

.bar.alt {
  background: linear-gradient(180deg, #5a8a6a, color-mix(in srgb, #7ab893 70%, white));
}

.bar-label {
  font-size: clamp(0.65rem, 1vw, 0.78rem);
  color: var(--mist);
}

.cols {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
  gap: clamp(1rem, 2vw, 1.5rem);
  min-width: 0;
  max-width: 100%;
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
  gap: 0.75rem;
  padding: clamp(0.45rem, 1vw, 0.65rem) 0;
  border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
  font-size: clamp(0.88rem, 1.1vw, 0.98rem);
  transition: background 0.2s ease, padding-left 0.25s ease;
  min-width: 0;
  overflow-wrap: anywhere;
}

.list li:hover,
.errors li:hover {
  padding-left: 0.35rem;
  background: color-mix(in srgb, var(--sea-soft) 55%, transparent);
}

.errors li,
.alert-list li {
  flex-wrap: wrap;
}

.errors time {
  color: var(--mist);
  font-size: 0.82rem;
}

.errors code,
.alert-list code {
  font-size: 0.8rem;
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
  padding: clamp(2rem, 5vw, 4rem) 1rem;
  width: 100%;
}

.state.error {
  color: color-mix(in srgb, #c4554a 80%, var(--ink));
}

.loading-state p {
  margin: 1rem 0 1.5rem;
  color: var(--ink-soft);
  font-size: 1rem;
}

.loader {
  display: inline-flex;
  gap: 0.45rem;
  align-items: center;
  justify-content: center;
}

.loader span {
  width: 0.65rem;
  height: 0.65rem;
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
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13.5rem), 1fr));
  gap: 1rem;
  width: 100%;
}

.skeleton-kpi {
  height: clamp(5.5rem, 10vw, 7rem);
  border-radius: calc(var(--radius-card) + 2px);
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

@media (min-width: 900px) {
  .panel-grid {
    grid-template-columns: 1.45fr 1fr;
    align-items: stretch;
  }
}

@media (min-width: 1200px) {
  .kpis {
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  }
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

@media (max-width: 640px) {
  .analytics-shell:not(.embedded) {
    padding-left: 0.75rem;
    padding-right: 0.75rem;
  }

  .head {
    flex-direction: column;
  }

  .head-actions {
    width: 100%;
    justify-content: flex-start;
  }

  .updated {
    white-space: normal;
    width: 100%;
  }

  .funnel-step {
    grid-template-columns: 1fr;
    gap: 0.35rem;
  }

  .funnel-step strong {
    justify-self: start;
  }

  .kpis {
    grid-template-columns: 1fr;
  }

  .chart-scroll .bar-wrap {
    min-width: 1.35rem;
  }

  .alert-action {
    white-space: normal;
    margin-left: 0;
    width: 100%;
  }
}

:global(html[data-theme='dark']) .analytics-shell {
  background: color-mix(in srgb, var(--surface) 94%, transparent);
}

:global(html[data-theme='dark']) .analytics-shell .kpi {
  background: color-mix(in srgb, var(--sea-soft) 35%, var(--surface));
}

:global(html[data-theme='dark']) .analytics-shell .panel {
  background: color-mix(in srgb, var(--surface) 96%, black);
}

:global(html[data-theme='dark']) .analytics-shell .empty-banner {
  background: color-mix(in srgb, var(--sea-soft) 25%, var(--surface));
  border-color: color-mix(in srgb, var(--sea) 30%, var(--line));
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
