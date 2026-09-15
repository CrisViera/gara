<script setup>
import { computed, onActivated, onDeactivated, onUnmounted, ref, watch } from 'vue'
import {
  addCrowdsecAllow,
  askCrowdsec,
  banCrowdsecIp,
  fetchCrowdsecDashboard,
  lookupCrowdsecIp,
  removeCrowdsecAllow,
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
const allowValue = ref('')
const allowNote = ref('')
const askQ = ref('')
const askAnswer = ref('')
const askSource = ref('')
const askBusy = ref(false)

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

const bouncerLabel = computed(() => {
  const b = data.value?.bouncer
  if (!data.value?.configured) return 'Sin conectar'
  if (b?.ok === true) return 'Activo'
  if (b?.ok === false) return 'Caído'
  return 'Sin comprobar'
})

const bouncerTone = computed(() => {
  const b = data.value?.bouncer
  if (b?.ok === true) return 'ok'
  if (b?.ok === false) return 'warn'
  return ''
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

const timelineMax = computed(() =>
  Math.max(1, ...(data.value?.timeline || []).map((h) => Number(h.count) || 0)),
)

const currentHour = computed(() => {
  nowTick.value
  return new Date().getHours()
})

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

function looksLikeTarget(raw) {
  const value = String(raw || '').trim()
  if (looksLikeIp(value)) return true
  return /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\/(?:3[0-2]|[12]?\d)$/.test(value)
}

function lookupClass(row) {
  if (row?.allowlisted) return 'allowlisted'
  if (row?.banned) return 'banned'
  return 'clear'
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

async function trust(value = allowValue.value, note = allowNote.value) {
  const target = String(value || '').trim()
  if (!target) return
  if (!looksLikeTarget(target)) {
    toast.value = 'Eso no parece una IP o un rango.'
    return
  }
  writeBusy.value = true
  toast.value = ''
  try {
    const res = await addCrowdsecAllow(target, note)
    toast.value = plain(res.mensaje || 'En lista blanca')
    if (data.value) data.value.allowlist = res.items || data.value.allowlist
    allowValue.value = ''
    allowNote.value = ''
    if (looksLikeIp(target)) {
      query.value = target
      lookup.value = await lookupCrowdsecIp(target)
    }
    await load()
  } catch (err) {
    toast.value = err.message || 'No pude fiar esa IP'
  } finally {
    writeBusy.value = false
  }
}

async function untrust(value) {
  writeBusy.value = true
  toast.value = ''
  try {
    const res = await removeCrowdsecAllow(value)
    toast.value = plain(res.mensaje || 'Fuera de la lista blanca')
    if (data.value) data.value.allowlist = res.items || data.value.allowlist
    if (lookup.value?.ip === value) lookup.value = await lookupCrowdsecIp(value)
    await load()
  } catch (err) {
    toast.value = err.message || 'No pude quitarla de la lista blanca'
  } finally {
    writeBusy.value = false
  }
}

async function askAbout({ kind = 'general', value = '', question = askQ.value } = {}) {
  askBusy.value = true
  askAnswer.value = ''
  try {
    const res = await askCrowdsec({ kind, value, question })
    askAnswer.value = res.answer || ''
    askSource.value = res.source || 'local'
  } catch (err) {
    askAnswer.value = err.message || 'No pude responder'
    askSource.value = 'local'
  } finally {
    askBusy.value = false
  }
}

function askSubmit() {
  const q = askQ.value.trim()
  const ip = lookup.value?.ip || (looksLikeIp(query.value) ? query.value.trim() : '')
  return askAbout({
    kind: ip ? 'ip' : 'general',
    value: ip,
    question: q,
  })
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

function kindLabel(kind) {
  if (kind === 'ssh') return 'SSH'
  if (kind === 'http') return 'Web'
  return 'Otro'
}

function hourTitle(h) {
  const parts = [`${h.hour}:00 · ${h.count} alerta${h.count === 1 ? '' : 's'}`]
  if (h.ssh) parts.push(`${h.ssh} SSH`)
  if (h.http) parts.push(`${h.http} web`)
  if (h.otro) parts.push(`${h.otro} otras`)
  return parts.join(' · ')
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
          <article class="kpi" :data-tone="bouncerTone">
            <span class="k">Cortafuegos</span>
            <strong><span class="dot" aria-hidden="true" />{{ bouncerLabel }}</strong>
            <span class="hint">{{ data.bouncer?.detail || 'nftables / bouncer' }}</span>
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

        <section v-if="data.configured" class="panel">
          <h3>Línea del día</h3>
          <div v-if="data.timeline?.length" class="timeline" role="img" aria-label="Alertas por hora de hoy">
            <div
              v-for="h in data.timeline"
              :key="h.hour"
              class="hour"
              :class="{ now: h.hour === currentHour }"
              :title="hourTitle(h)"
            >
              <i :style="{ height: `${Math.max(h.count ? 12 : 4, (h.count / timelineMax) * 100)}%` }" />
              <span v-if="h.hour % 6 === 0">{{ String(h.hour).padStart(2, '0') }}</span>
            </div>
          </div>
          <p v-else class="empty-inline">Cuando haya alertas de hoy, aquí verás a qué hora pegaron.</p>
        </section>

        <section class="panel">
          <h3>Mirar una IP</h3>
          <form class="row" @submit.prevent="searchIp">
            <input v-model="query" type="text" inputmode="decimal" placeholder="1.2.3.4" autocomplete="off" />
            <button type="submit" class="primary" :disabled="lookupBusy">Buscar</button>
          </form>

          <div
            v-if="lookup && !lookup.needs_context"
            class="result"
            :class="lookupClass(lookup)"
          >
            <h4>{{ lookup.ip || query }}</h4>
            <p>{{ plain(lookup.mensaje) }}</p>
            <p v-for="(d, i) in lookup.decisions || []" :key="d.id || i">
              {{ originName(d.origin) }}
              <template v-if="d.duration"> · {{ d.duration }}</template>
              <template v-if="d.until"> · hasta {{ untilLabel(d.until) }}</template>
              <template v-if="d.scenario"> · {{ d.scenario }}</template>
            </p>
            <div class="row tight">
              <button
                type="button"
                class="ghost-btn"
                :disabled="askBusy"
                @click="askAbout({ kind: 'ip', value: lookup.ip, question: askQ })"
              >
                ¿Qué hago?
              </button>
              <button
                v-if="!lookup.allowlisted"
                type="button"
                class="ghost-btn"
                :disabled="writeBusy"
                @click="trust(lookup.ip, 'desde el panel')"
              >
                Fiar
              </button>
            </div>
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
            <button
              type="button"
              class="ghost-btn"
              :disabled="writeBusy || !query.trim() || lookup?.allowlisted"
              @click="ban"
            >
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
            <h3>Lista blanca</h3>
            <form class="row" @submit.prevent="trust()">
              <input v-model="allowValue" type="text" placeholder="IP o 192.168.1.0/24" autocomplete="off" />
              <input v-model="allowNote" type="text" placeholder="Casa, Mini…" autocomplete="off" />
              <button type="submit" class="primary" :disabled="writeBusy || !allowValue.trim()">Fiar</button>
            </form>
            <ul v-if="data.allowlist?.length" class="list">
              <li v-for="item in data.allowlist" :key="item.value">
                <strong>{{ item.value }}</strong>
                <span class="grow">{{ item.note || item.source }}</span>
                <button
                  type="button"
                  class="ghost-btn"
                  :disabled="writeBusy"
                  @click="untrust(item.value)"
                >
                  Quitar
                </button>
              </li>
            </ul>
            <p v-else class="empty-inline">Casa, el Mini o Carmen. Lo que fíes aquí no se bloquea.</p>
          </section>

          <section class="panel">
            <h3>Reincidentes de hoy</h3>
            <ul v-if="data.offenders?.length" class="list">
              <li
                v-for="o in data.offenders"
                :key="o.ip"
                class="tap"
                @click="inspect(o.ip)"
              >
                <strong>{{ o.ip }}</strong>
                <span class="grow">
                  <em class="kind">{{ kindLabel(o.kind) }}</em>
                  {{ o.hits }} veces
                  <template v-if="o.country"> · {{ o.country }}</template>
                  <template v-if="o.asName"> · {{ o.asName }}</template>
                </span>
                <em>{{ shortTime(o.lastAt) }}</em>
              </li>
            </ul>
            <p v-else class="empty-inline">Nadie ha pegado dos veces hoy. Si se repite una IP, sale aquí.</p>
          </section>
        </div>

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
                <span class="grow">
                  <em class="kind">{{ kindLabel(a.kind) }}</em>
                  {{ a.scenario }}
                  <template v-if="a.country"> · {{ a.country }}</template>
                </span>
                <em>{{ shortTime(a.at) }}</em>
              </li>
            </ul>
            <p v-else class="empty-inline">Hoy no hay detecciones. Si alguien golpea el VPS, sale aquí.</p>
          </section>

          <section class="panel">
            <h3>Qué está pegando</h3>
            <ul v-if="topScenarios.length" class="bars">
              <li v-for="s in topScenarios" :key="s.name">
                <button type="button" class="plain-link" @click="askAbout({ kind: 'scenario', value: s.name })">
                  {{ s.name }}
                </button>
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

        <section v-if="data.configured" class="panel ask-panel">
          <h3>Preguntar a Gara</h3>
          <p class="split ask-hint">Sin salir del panel. Qué es un escenario, si desbloqueas o si fías.</p>
          <form class="row" @submit.prevent="askSubmit">
            <input
              v-model="askQ"
              type="text"
              placeholder="¿Puedo desbloquear esta IP? ¿Qué es ssh-bf?"
              autocomplete="off"
            />
            <button type="submit" class="primary" :disabled="askBusy">Preguntar</button>
          </form>
          <p v-if="askBusy" class="empty-inline">Gara está mirándolo…</p>
          <blockquote v-else-if="askAnswer" class="ask-answer">
            <p>{{ askAnswer }}</p>
            <cite>{{ askSource === 'gara' ? 'Gara' : 'Respuesta local' }}</cite>
          </blockquote>
        </section>
      </template>
    </div>
</template>
