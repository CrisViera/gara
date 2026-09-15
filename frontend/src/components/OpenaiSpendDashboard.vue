<script setup>
import { computed, onActivated, onDeactivated, onUnmounted, ref, watch } from 'vue'
import { fetchOpenaiCosts } from '../api/gara.js'
import '../styles/ops-shell.css'

const props = defineProps({
  open: { type: Boolean, default: false },
  embedded: { type: Boolean, default: false },
})
const emit = defineEmits(['close'])

const loading = ref(false)
const error = ref('')
const data = ref(null)
const days = ref(30)
const page = ref(0)
const PAGE = 10
const refreshedAt = ref(null)
const nowTick = ref(Date.now())

watch(days, () => {
  page.value = 0
  if (props.open) load()
})

let tickTimer

function stopTick() {
  clearInterval(tickTimer)
}

function startTick() {
  stopTick()
  tickTimer = setInterval(() => { nowTick.value = Date.now() }, 30000)
}

watch(
  () => props.open,
  (open) => {
    stopTick()
    if (open) {
      if (!data.value) load()
      startTick()
    }
  },
  { immediate: true },
)

onActivated(() => {
  if (!props.open) return
  startTick()
})
onDeactivated(stopTick)
onUnmounted(stopTick)

async function load(refresh = false) {
  loading.value = true
  error.value = ''
  try {
    data.value = await fetchOpenaiCosts(days.value, refresh)
    refreshedAt.value = Date.now()
  } catch (err) {
    error.value = err.message || 'No pude cargar el gasto de OpenAI'
    data.value = null
  } finally {
    loading.value = false
  }
}

function money(n) {
  return `$${(Number(n) || 0).toFixed(2).replace('.', ',')}`
}

const lastUpdatedLabel = computed(() => {
  nowTick.value
  if (!refreshedAt.value) return ''
  const mins = Math.max(0, Math.round((Date.now() - refreshedAt.value) / 60000))
  if (mins < 1) return 'Actualizado hace un momento'
  if (mins === 1) return 'Actualizado hace 1 min'
  return `Actualizado hace ${mins} min`
})

const dayPages = computed(() => Math.max(1, Math.ceil((data.value?.byDay || []).length / PAGE)))
const daySlice = computed(() => {
  const list = data.value?.byDay || []
  const start = page.value * PAGE
  return list.slice(start, start + PAGE)
})
const maxDay = computed(() => Math.max(0.01, ...daySlice.value.map((d) => d.amount)))
const maxLine = computed(() => Math.max(0.01, ...(data.value?.lines || []).map((l) => l.amount)))

const peak = computed(() => {
  const list = data.value?.byDay || []
  if (!list.length) return null
  return list.reduce((best, d) => (d.amount > (best?.amount || 0) ? d : best), list[0])
})

const tone = computed(() => data.value?.tone || { level: 'idle', title: '', detail: '' })
</script>

<template>
  <div
    v-if="embedded || open"
    class="ops-shell"
    :class="{ embedded }"
    :data-level="tone.level"
    :role="embedded ? 'region' : 'dialog'"
    aria-labelledby="openai-title"
  >
      <header class="head">
        <div>
          <h2 id="openai-title">OpenAI</h2>
          <p class="sub">Gasto de la organización. No incluye saldo de créditos.</p>
        </div>
        <div class="head-actions">
          <span v-if="lastUpdatedLabel && !loading" class="updated">{{ lastUpdatedLabel }}</span>
          <button type="button" class="ghost-btn" :disabled="loading" title="Actualizar" @click="load(true)">↻</button>
          <button v-if="!embedded" type="button" class="close" aria-label="Cerrar" @click="emit('close')">✕</button>
        </div>
      </header>

      <p v-if="tone.title" class="tone-banner" :data-level="tone.level">
        <strong>{{ tone.title }}</strong>
        <span>{{ tone.detail }}</span>
      </p>

      <nav class="tabs">
        <button type="button" class="tab" :class="{ on: days === 7 }" @click="days = 7">7 días</button>
        <button type="button" class="tab" :class="{ on: days === 30 }" @click="days = 30">30 días</button>
        <button type="button" class="tab" :class="{ on: days === 90 }" @click="days = 90">90 días</button>
      </nav>

      <p v-if="loading" class="state">Cargando gasto…</p>
      <p v-else-if="error" class="error">{{ error }}</p>

      <template v-else-if="data">
        <p v-if="!data.configured" class="empty-banner">
          Aún no hay clave de administración de OpenAI. La del chat no vale para ver el gasto.
        </p>
        <p v-else-if="data.configured && !(data.rangeTotal > 0)" class="empty-banner">
          En estos {{ data.days }} días no hay gasto registrado.
        </p>

        <div class="kpis">
          <article class="kpi">
            <span class="k">Hoy</span>
            <strong>{{ money(data.today) }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Este periodo</span>
            <strong>{{ money(data.rangeTotal) }}</strong>
            <span class="hint">{{ data.days }} días seleccionados</span>
          </article>
          <article class="kpi">
            <span class="k">Mes en curso</span>
            <strong>{{ money(data.month) }}</strong>
          </article>
          <article class="kpi">
            <span class="k">Día más caro</span>
            <strong>{{ peak ? money(peak.amount) : money(0) }}</strong>
            <span class="hint">{{ peak?.label || 'Sin datos' }}</span>
          </article>
        </div>

        <div class="cols">
          <section class="panel">
            <h3>Gasto diario</h3>
            <p class="split">Del más reciente al más antiguo.</p>
            <ul v-if="daySlice.length" class="bars">
              <li v-for="d in daySlice" :key="d.start">
                <span>{{ d.label }}</span>
                <div class="track"><i :style="{ width: `${(d.amount / maxDay) * 100}%` }" /></div>
                <strong>{{ money(d.amount) }}</strong>
              </li>
            </ul>
            <p v-else class="empty-inline">Sin días en este periodo.</p>
            <div v-if="dayPages > 1" class="pager">
              <button type="button" class="ghost-btn" :disabled="page <= 0" @click="page -= 1">‹</button>
              <span>{{ page + 1 }} / {{ dayPages }}</span>
              <button type="button" class="ghost-btn" :disabled="page + 1 >= dayPages" @click="page += 1">›</button>
            </div>
          </section>
          <section class="panel">
            <h3>Por modelo / línea</h3>
            <p class="split">Suma del periodo seleccionado.</p>
            <ul v-if="data.lines?.length" class="bars">
              <li v-for="line in data.lines" :key="line.name">
                <span>{{ line.name }}</span>
                <div class="track"><i :style="{ width: `${(line.amount / maxLine) * 100}%` }" /></div>
                <strong>{{ money(line.amount) }}</strong>
              </li>
            </ul>
            <p v-else class="empty-inline">Sin desglose en estos días.</p>
          </section>
        </div>
      </template>
    </div>
</template>
