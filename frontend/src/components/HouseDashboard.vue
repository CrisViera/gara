<script setup>
import { computed, onActivated, onMounted, ref, watch } from 'vue'
import { fetchOpsStatus } from '../api/gara.js'
import '../styles/ops-shell.css'

defineProps({
  open: { type: Boolean, default: false },
  embedded: { type: Boolean, default: false },
})

const loading = ref(false)
const error = ref('')
const house = ref(null)
const refreshedAt = ref(null)

async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await fetchOpsStatus()
    house.value = data?.house || null
    refreshedAt.value = Date.now()
  } catch (err) {
    error.value = err?.message || 'No pude cargar el estado de la casa.'
  } finally {
    loading.value = false
  }
}

const apps = computed(() => house.value?.apps || [])
const flags = computed(() => house.value?.flags || {})
const circuits = computed(() => house.value?.circuits || [])
const queueCount = computed(() => house.value?.queueCount || 0)
const mensaje = computed(() => house.value?.mensaje || '')

onMounted(load)
onActivated(load)
watch(
  () => house.value,
  () => {},
)
</script>

<template>
  <section class="ops-shell house-shell" aria-labelledby="house-title">
    <header class="ops-head">
      <div>
        <p class="ops-kicker">Ops</p>
        <h2 id="house-title">Casa</h2>
        <p class="ops-lead">{{ mensaje || 'Estado de las apps vinculadas y la cola de Gara.' }}</p>
      </div>
      <button type="button" class="ops-btn" :disabled="loading" @click="load">
        {{ loading ? '…' : 'Actualizar' }}
      </button>
    </header>

    <p v-if="error" class="ops-error">{{ error }}</p>

    <div class="house-grid">
      <article class="ops-card">
        <h3>Cola</h3>
        <p class="house-metric">{{ queueCount }}</p>
        <p class="ops-muted">pedidos pendientes de reintento</p>
      </article>
      <article class="ops-card">
        <h3>Flags</h3>
        <ul class="house-flags">
          <li v-for="(on, key) in flags" :key="key">
            <span>{{ key }}</span>
            <strong :data-on="on ? '1' : '0'">{{ on ? 'on' : 'off' }}</strong>
          </li>
        </ul>
      </article>
    </div>

    <article class="ops-card">
      <h3>Apps</h3>
      <ul class="house-apps">
        <li v-for="app in apps" :key="app.app" :data-ok="app.ok ? '1' : '0'">
          <div>
            <strong>{{ app.app }}</strong>
            <span>{{ app.status }}</span>
          </div>
          <p>{{ app.mensaje }}</p>
        </li>
      </ul>
      <p v-if="!apps.length && !loading" class="ops-muted">Sin datos de apps.</p>
    </article>

    <article v-if="circuits.length" class="ops-card">
      <h3>Circuitos</h3>
      <ul class="house-apps">
        <li v-for="c in circuits" :key="c.app" :data-ok="c.state === 'closed' ? '1' : '0'">
          <div>
            <strong>{{ c.app }}</strong>
            <span>{{ c.state }}</span>
          </div>
          <p>fallos: {{ c.failures }}</p>
        </li>
      </ul>
    </article>

    <p v-if="refreshedAt" class="ops-muted">
      Actualizado {{ new Date(refreshedAt).toLocaleTimeString('es-ES') }}
    </p>
  </section>
</template>

<style scoped>
.house-grid {
  display: grid;
  gap: 0.85rem;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  margin-bottom: 0.85rem;
}

.house-metric {
  margin: 0.35rem 0 0;
  font-size: 2rem;
  font-weight: 800;
  letter-spacing: -0.03em;
}

.house-flags {
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}

.house-flags li {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.92rem;
}

.house-flags strong[data-on='1'] {
  color: var(--sea);
}

.house-flags strong[data-on='0'] {
  color: var(--ink-soft);
}

.house-apps {
  list-style: none;
  margin: 0.65rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.55rem;
}

.house-apps li {
  border: 1px solid var(--line);
  border-radius: 0.85rem;
  padding: 0.7rem 0.85rem;
  background: var(--surface);
}

.house-apps li[data-ok='0'] {
  border-color: color-mix(in srgb, #c4554a 45%, var(--line));
}

.house-apps li div {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  align-items: baseline;
}

.house-apps li span {
  color: var(--ink-soft);
  font-size: 0.85rem;
}

.house-apps li p {
  margin: 0.35rem 0 0;
  color: var(--ink-soft);
  font-size: 0.9rem;
}
</style>
