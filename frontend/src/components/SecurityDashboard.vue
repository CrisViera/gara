<script setup>
import { computed, onActivated, onDeactivated, onUnmounted, ref, watch } from 'vue'
import {
  banCrowdsecIp,
  fetchCrowdsecDashboard,
  lookupCrowdsecIp,
  unbanCrowdsecIp,
} from '../api/gara.js'
import '../styles/ops-shell.css'

const props = defineProps({
  open: { type: Boolean, default: false },
  embedded: { type: Boolean, default: false },
})

const emit = defineEmits(['close'])

const loading = ref(false)
const error = ref('')
const data = ref(null)
const query = ref('')
const lookup = ref(null)
const lookupBusy = ref(false)
const writeBusy = ref(false)
const banHours = ref('4h')
const toast = ref('')
const refreshedAt = ref(null)
const nowTick = ref(Date.now())

let tickTimer

function stopTick() {
  clearInterval(tickTimer)
}

function startTick() {
  stopTick()
  tickTimer = setInterval(() => {
    nowTick.value = Date.now()
    if (data.value?.configured) load({ silent: true })
  }, 30000)
}

function arm(silent = false) {
  load({ silent })
  startTick()
}

watch(
  () => props.open,
  (open) => {
    stopTick()
    if (open) arm(Boolean(data.value))
  },
  { immediate: true },
)

onActivated(() => {
  if (!props.open) return
  startTick()
  if (data.value) load({ silent: true })
})
onDeactivated(stopTick)
onUnmounted(stopTick)

async function load({ silent = false } = {}) {
  if (!silent) loading.value = true
  error.value = ''
  try {
    data.value = await fetchCrowdsecDashboard()
    refreshedAt.value = Date.now()
  } catch (err) {
    error.value = err.message || 'No pude cargar CrowdSec'
    data.value = null
  } finally {
    loading.value = false
  }
}

const motorLabel = computed(() => {
  if (!data.value?.configured) return 'Sin conectar'
  if (data.value?.motor?.ok) return 'Activo'
  return 'Caído'
})

const motorTone = computed(() => {
  if (!data.value?.configured) return 'warn'
  return data.value?.motor?.ok ? 'ok' : 'warn'
})

const lastUpdatedLabel = computed(() => {
  nowTick.value
  if (!refreshedAt.value) return ''
  const mins = Math.max(0, Math.round((Date.now() - refreshedAt.value) / 60000))
  if (mins < 1) return 'Actualizado hace un momento'
  if (mins === 1) return 'Actualizado hace 1 min'
  return `Actualizado hace ${mins} min`
})

const topScenarios = computed(() => {
  const map = new Map()
  for (const a of data.value?.recentAlerts || []) {
    const name = String(a.scenario || '').trim() || 'sin escenario'
    map.set(name, (map.get(name) || 0) + 1)
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }))
})

const maxScenario = computed(() => Math.max(1, ...topScenarios.value.map((s) => s.count)))

const tone = computed(
  () => data.value?.tone || { level: motorTone.value === 'ok' ? 'ok' : 'idle', title: '', detail: '' },
)

function plain(text) {
  return String(text || '').replace(/\*\*/g, '')
}

function looksLikeIp(raw) {
  const value = String(raw || '').trim()
  if (/^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(value)) return true
  return value.includes(':') && value.length >= 3
}

async function searchIp() {
  const ip = query.value.trim()
  if (!ip) return
  lookupBusy.value = true
  lookup.value = null
  toast.value = ''
  if (!looksLikeIp(ip)) {
    lookup.value = { ip, banned: false, decisions: [], mensaje: 'Eso no parece una IP.' }
    lookupBusy.value = false
    return
  }
  try {
    lookup.value = await lookupCrowdsecIp(ip)
  } catch (err) {
    lookup.value = { ip, banned: false, decisions: [], mensaje: err.message || 'No pude mirar esa IP' }
  } finally {
    lookupBusy.value = false
  }
}

async function inspect(ip) {
  if (!ip) return
  query.value = ip
  await searchIp()
}

async function unban(ip) {
  writeBusy.value = true
  toast.value = ''
  try {
    const res = await unbanCrowdsecIp(ip)
    toast.value = plain(res.mensaje || 'IP desbloqueada')
    lookup.value = await lookupCrowdsecIp(ip)
    await load()
  } catch (err) {
    toast.value = err.message || 'No pude desbloquear'
  } finally {
    writeBusy.value = false
  }
}

async function ban() {
  const ip = query.value.trim()
  if (!ip) return
  if (!looksLikeIp(ip)) {
    toast.value = 'Eso no parece una IP.'
    return
  }
  writeBusy.value = true
  toast.value = ''
  try {
    const res = await banCrowdsecIp(ip, { duration: banHours.value, reason: 'manual Gara' })
    toast.value = plain(res.mensaje || 'IP bloqueada')
    lookup.value = await lookupCrowdsecIp(ip)
    await load()
  } catch (err) {
    toast.value = err.message || 'No pude bloquear'
  } finally {
    writeBusy.value = false
  }
}

function shortTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
}

function untilLabel(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })
}

function originName(origin) {
  const o = String(origin || '').toLowerCase()
  if (o === 'capi' || o === 'lists') return 'comunidad'
  if (o === 'cscli') return 'manual'
  if (o === 'crowdsec') return 'local'
  return origin || 'otro'
}
</script>

<template>
  <div
    v-if="embedded || open"
    class="ops-shell"
    :class="{ embedded }"
    :data-level="tone.level"
    :role="embedded ? 'region' : 'dialog'"
    aria-labelledby="crowdsec-title"
  >
      <header class="head">
        <div>
          <h2 id="crowdsec-title">Seguridad</h2>
          <p class="sub">CrowdSec: IPs, ataques y bloqueos del VPS</p>
        </div>
        <div class="head-actions">
          <span v-if="lastUpdatedLabel && !loading" class="updated">{{ lastUpdatedLabel }}</span>
          <button type="button" class="ghost-btn" :disabled="loading" title="Actualizar" @click="load">↻</button>
          <button v-if="!embedded" type="button" class="close" aria-label="Cerrar" @click="emit('close')">✕</button>
        </div>
      </header>

      <p v-if="tone.title" class="tone-banner" :data-level="tone.level">
        <strong>{{ tone.title }}</strong>
        <span>{{ tone.detail }}</span>
      </p>

      <p v-if="loading" class="state">Cargando CrowdSec…</p>
      <p v-else-if="error" class="error">{{ error }}</p>

      <template v-else-if="data">
        <p v-if="!data.configured" class="empty-banner">
          CrowdSec aún no está enlazado. Cuando esté en el servidor, aquí verás bans y alertas.
        </p>
        <p v-else-if="data.configured && !data.motor?.ok" class="empty-banner">
          CrowdSec está configurado, pero Gara no llega a la API local. Revisa la URL y las claves.
        </p>

        <div class="kpis">
          <article class="kpi" :data-tone="motorTone">
            <span class="k">Motor</span>
            <strong><span class="dot" aria-hidden="true" />{{ motorLabel }}</strong>
            <span class="hint">{{ data.motor?.mode || (data.configured ? 'API local' : 'Pendiente de conectar') }}</span>
          </article>
          <article class="kpi">
            <span class="k">Baneos activos</span>
            <strong>{{ data.bans?.total ?? 0 }}</strong>
            <span class="hint">IPs cortadas ahora mismo</span>
          </article>
          <article class="kpi" :data-tone="tone.level === 'ok' || tone.level === 'idle' ? 'ok' : 'warn'">
            <span class="k">Alertas hoy</span>
            <strong>{{ data.alertsToday ?? 0 }}</strong>
            <span class="hint">Detecciones de este día</span>
          </article>
        </div>

        <div v-if="data.configured" class="chips">
          <span class="chip">Comunidad <strong>{{ data.bans?.community ?? 0 }}</strong></span>
          <span class="chip">Local <strong>{{ data.bans?.local ?? 0 }}</strong></span>
          <span class="chip">Manual <strong>{{ data.bans?.manual ?? 0 }}</strong></span>
        </div>

        <section class="panel">
          <h3>Mirar una IP</h3>
          <form class="row" @submit.prevent="searchIp">
            <input v-model="query" type="text" inputmode="decimal" placeholder="1.2.3.4" autocomplete="off" />
            <button type="submit" class="primary" :disabled="lookupBusy">Buscar</button>
          </form>

          <div
            v-if="lookup && !lookup.needs_context"
            class="result"
            :class="lookup.banned ? 'banned' : 'clear'"
          >
            <h4>{{ lookup.ip || query }}</h4>
            <p>{{ plain(lookup.mensaje) }}</p>
            <p v-for="(d, i) in lookup.decisions || []" :key="d.id || i">
              {{ originName(d.origin) }}
              <template v-if="d.duration"> · {{ d.duration }}</template>
              <template v-if="d.until"> · hasta {{ untilLabel(d.until) }}</template>
              <template v-if="d.scenario"> · {{ d.scenario }}</template>
            </p>
          </div>
          <p v-else-if="lookup?.needs_context" class="split">{{ lookup.question || '¿Qué IP miro?' }}</p>

          <div v-if="data.canWrite" class="row">
            <select v-model="banHours" aria-label="Duración del bloqueo">
              <option value="1h">1 hora</option>
              <option value="4h">4 horas</option>
              <option value="24h">24 horas</option>
              <option value="7d">7 días</option>
            </select>
            <button
              v-if="lookup?.banned"
              type="button"
              class="ghost-btn"
              :disabled="writeBusy"
              @click="unban(lookup.ip)"
            >
              Desbloquear
            </button>
            <button type="button" class="ghost-btn" :disabled="writeBusy || !query.trim()" @click="ban">
              Bloquear
            </button>
          </div>
          <p v-if="toast" class="toast">{{ toast }}</p>
          <p v-if="!data.canWrite && data.configured" class="split">
            Ahora mismo solo puedes consultar. Para bloquear o quitar un ban hace falta la cuenta máquina.
          </p>
        </section>

        <div v-if="data.configured" class="cols">
          <section class="panel">
            <h3>Alertas de hoy</h3>
            <ul v-if="data.recentAlerts?.length" class="list">
              <li
                v-for="(a, i) in data.recentAlerts"
                :key="a.id || i"
                class="tap"
                @click="inspect(a.ip)"
              >
                <strong>{{ a.ip || '—' }}</strong>
                <span class="grow">{{ a.scenario }}</span>
                <em>{{ shortTime(a.at) }}</em>
              </li>
            </ul>
            <p v-else class="empty-inline">Hoy no hay detecciones. Si alguien golpea el VPS, sale aquí.</p>
          </section>

          <section class="panel">
            <h3>Qué está pegando</h3>
            <ul v-if="topScenarios.length" class="bars">
              <li v-for="s in topScenarios" :key="s.name">
                <span>{{ s.name }}</span>
                <div class="track"><i :style="{ width: `${(s.count / maxScenario) * 100}%` }" /></div>
                <strong>{{ s.count }}</strong>
              </li>
            </ul>
            <p v-else class="empty-inline">Sin escenarios todavía. Aparecen al haber alertas de hoy.</p>
          </section>
        </div>

        <section v-if="data.configured" class="panel">
          <h3>Bans locales y manuales</h3>
          <ul v-if="data.recentBans?.length" class="list">
            <li
              v-for="(d, i) in data.recentBans"
              :key="d.id || i"
              class="tap"
              @click="inspect(d.ip)"
            >
              <strong>{{ d.ip }}</strong>
              <span class="grow">{{ originName(d.origin) }} · {{ d.scenario || d.duration }}</span>
              <button
                v-if="data.canWrite"
                type="button"
                class="ghost-btn"
                :disabled="writeBusy"
                @click.stop="unban(d.ip)"
              >
                Quitar
              </button>
            </li>
          </ul>
          <p v-else class="empty-inline">
            No hay bans puestos a mano ni por el motor local. Los de la comunidad no se listan aquí.
          </p>
        </section>
      </template>
    </div>
</template>
