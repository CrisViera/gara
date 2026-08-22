<script setup>
import { computed, onMounted, ref, watch } from 'vue'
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

async function load() {
  loading.value = true
  error.value = ''
  try {
    data.value = await fetchAnalyticsDashboard(days.value)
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

function fmtDate(ts) {
  return new Date(ts).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })
}

function fmtBytes(n) {
  if (!n) return '0 B'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}
</script>

<template>
  <div v-if="open" class="analytics-shell" role="dialog" aria-labelledby="analytics-title">
    <header class="head">
      <div>
        <h2 id="analytics-title">Analíticas Gara</h2>
        <p class="sub">Uso, conversiones, producto y operaciones</p>
      </div>
      <div class="head-actions">
        <select v-model.number="days" class="range" @change="load">
          <option :value="7">7 días</option>
          <option :value="30">30 días</option>
          <option :value="90">90 días</option>
        </select>
        <button type="button" class="close" aria-label="Cerrar" @click="emit('close')">✕</button>
      </div>
    </header>

    <nav v-if="tabs.length > 1" class="tabs">
      <button
        v-for="t in tabs"
        :key="t.id"
        type="button"
        class="tab"
        :class="{ active: tab === t.id }"
        @click="tab = t.id"
      >
        {{ t.label }}
      </button>
    </nav>

    <p v-if="loading" class="state">Cargando…</p>
    <p v-else-if="error" class="state error">{{ error }}</p>

    <div v-else-if="data" class="body">
      <!-- General -->
      <template v-if="tab === 'overview' && data.overview">
        <div class="kpis">
          <article class="kpi">
            <span class="k">Turnos chat</span>
            <strong>{{ data.overview.totals.chatTurns }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Conversiones OK</span>
            <strong>{{ data.overview.totals.conversionsOk }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Fallos conversión</span>
            <strong>{{ data.overview.totals.conversionsFail }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Éxito media</span>
            <strong>{{ data.overview.totals.conversionSuccessRate }}%</strong>
          </article>
          <article class="kpi">
            <span class="k">Tools OK</span>
            <strong>{{ data.overview.totals.toolOk }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Fast path</span>
            <strong>{{ data.overview.totals.fastPathHits }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Turnos LLM</span>
            <strong>{{ data.overview.totals.llmTurns }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Usuarios</span>
            <strong>{{ data.overview.totals.users }}</strong>
          </article>
        </div>

        <section class="panel">
          <h3>Actividad por día</h3>
          <div class="chart">
            <div v-for="row in data.overview.series.eventsByDay" :key="row.date" class="bar-wrap">
              <div class="bar" :style="{ height: barHeight(row.count) }" :title="`${row.date}: ${row.count}`" />
              <span class="bar-label">{{ row.date.slice(5) }}</span>
            </div>
          </div>
        </section>

        <section class="panel">
          <h3>Eventos por tipo</h3>
          <ul class="list">
            <li v-for="row in data.overview.breakdown.byType" :key="row.type">
              <span>{{ row.type }}</span><strong>{{ row.count }}</strong>
            </li>
          </ul>
        </section>
      </template>

      <!-- Apps -->
      <template v-if="tab === 'apps' && data.apps">
        <div class="cols">
          <section class="panel">
            <h3>Por app</h3>
            <ul class="list">
              <li v-for="row in data.apps.byApp" :key="row.app">
                <span>{{ row.app }}</span><strong>{{ row.count }}</strong>
              </li>
            </ul>
          </section>
          <section class="panel">
            <h3>Por tool</h3>
            <ul class="list">
              <li v-for="row in data.apps.byTool" :key="row.tool">
                <span>{{ row.tool }}</span><strong>{{ row.count }}</strong>
              </li>
            </ul>
          </section>
        </div>
        <section class="panel">
          <h3>Latencia tools (p50 / p95 ms)</h3>
          <ul class="list">
            <li v-for="row in data.apps.latency" :key="row.tool">
              <span>{{ row.tool }}</span>
              <strong>{{ row.p50 }} / {{ row.p95 }} ms</strong>
            </li>
          </ul>
        </section>
      </template>

      <!-- Media -->
      <template v-if="tab === 'media' && data.media">
        <div class="kpis">
          <article class="kpi">
            <span class="k">OK</span>
            <strong>{{ data.media.conversionsOk }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Fallos</span>
            <strong>{{ data.media.conversionsFail }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Éxito</span>
            <strong>{{ data.media.successRate }}%</strong>
          </article>
          <article class="kpi">
            <span class="k">YouTube</span>
            <strong>{{ data.media.youtubeOk }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Descargas</span>
            <strong>{{ data.media.downloads }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Latencia p50</span>
            <strong>{{ data.media.latencyMs.p50 }} ms</strong>
          </article>
          <article class="kpi">
            <span class="k">Latencia p95</span>
            <strong>{{ data.media.latencyMs.p95 }} ms</strong>
          </article>
        </div>
        <div class="cols">
          <section class="panel">
            <h3>Por formato</h3>
            <ul class="list">
              <li v-for="row in data.media.byFormat" :key="row.format">
                <span>{{ row.format }}</span><strong>{{ row.count }}</strong>
              </li>
            </ul>
          </section>
          <section class="panel">
            <h3>Bytes</h3>
            <ul class="list">
              <li><span>Entrada media</span><strong>{{ fmtBytes(data.media.bytes.inputAvg) }}</strong></li>
              <li><span>Salida media</span><strong>{{ fmtBytes(data.media.bytes.outputAvg) }}</strong></li>
              <li><span>Total entrada</span><strong>{{ fmtBytes(data.media.bytes.inputTotal) }}</strong></li>
              <li><span>Total salida</span><strong>{{ fmtBytes(data.media.bytes.outputTotal) }}</strong></li>
            </ul>
          </section>
        </div>
      </template>

      <!-- Producto -->
      <template v-if="tab === 'product' && data.product">
        <div class="kpis">
          <article class="kpi">
            <span class="k">Fast path</span>
            <strong>{{ data.product.fastPathHits }}</strong>
          </article>
          <article class="kpi">
            <span class="k">LLM</span>
            <strong>{{ data.product.llmTurns }}</strong>
          </article>
          <article class="kpi">
            <span class="k">% fast path</span>
            <strong>{{ data.product.fastPathShare }}%</strong>
          </article>
          <article class="kpi">
            <span class="k">Tools/turno LLM</span>
            <strong>{{ data.product.llmToolCallsAvg }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Cancelaciones</span>
            <strong>{{ data.product.confirmationsCancelled }}</strong>
          </article>
        </div>
        <section class="panel">
          <h3>Rutas rápidas</h3>
          <ul class="list">
            <li v-for="row in data.product.topPaths" :key="row.path">
              <span>{{ row.path }}</span><strong>{{ row.count }}</strong>
            </li>
          </ul>
        </section>
      </template>

      <!-- Ops -->
      <template v-if="tab === 'ops' && data.ops">
        <section v-if="data.ops.alerts?.length" class="panel alerts">
          <h3>Alertas</h3>
          <ul class="alert-list">
            <li v-for="(a, i) in data.ops.alerts" :key="i" :class="a.level">
              <code>{{ a.code }}</code>
              <span>{{ a.message }}</span>
            </li>
          </ul>
        </section>
        <div class="kpis">
          <article class="kpi">
            <span class="k">Error conversión</span>
            <strong>{{ data.ops.errorRate.conversion }}%</strong>
          </article>
          <article class="kpi">
            <span class="k">Error tools</span>
            <strong>{{ data.ops.errorRate.tools }}%</strong>
          </article>
        </div>
        <section v-if="data.ops.recentErrors?.length" class="panel">
          <h3>Errores recientes</h3>
          <ul class="errors">
            <li v-for="(err, i) in data.ops.recentErrors" :key="i">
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
          <article class="kpi">
            <span class="k">DAU</span>
            <strong>{{ data.users.dau }}</strong>
          </article>
          <article class="kpi">
            <span class="k">WAU</span>
            <strong>{{ data.users.wau }}</strong>
          </article>
          <article class="kpi">
            <span class="k">MAU</span>
            <strong>{{ data.users.mau }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Sesiones únicas</span>
            <strong>{{ data.users.uniqueSessions }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Altas</span>
            <strong>{{ data.users.signups }}</strong>
          </article>
        </div>
        <section class="panel">
          <h3>Activos por día</h3>
          <div class="chart">
            <div
              v-for="row in data.users.series.activeUsersByDay"
              :key="row.date"
              class="bar-wrap"
            >
              <div
                class="bar alt"
                :style="{ height: barHeight(row.count, Math.max(1, ...data.users.series.activeUsersByDay.map((d) => d.count))) }"
                :title="`${row.date}: ${row.count}`"
              />
              <span class="bar-label">{{ row.date.slice(5) }}</span>
            </div>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.analytics-shell {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: color-mix(in srgb, var(--surface) 96%, transparent);
  backdrop-filter: blur(8px);
  overflow: auto;
  padding: 1rem 1rem 2rem;
  animation: fade-in 0.25s ease both;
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
  cursor: pointer;
  font-size: 0.82rem;
}
.tab.active {
  background: var(--sea-soft);
  border-color: var(--sea);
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
}
.kpi .k {
  display: block;
  font-size: 0.72rem;
  color: var(--mist);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.kpi strong {
  font-size: 1.25rem;
}
.panel {
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
  padding: 0.75rem 0.85rem;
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
  background: linear-gradient(180deg, var(--sea-deep), color-mix(in srgb, var(--sea) 70%, white));
  border-radius: 0.35rem 0.35rem 0.1rem 0.1rem;
  min-height: 8px;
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
}
.state.error {
  color: color-mix(in srgb, #c4554a 80%, var(--ink));
}
@keyframes fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
</style>
