<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { createDevicePairCode, fetchDevices, fetchNeuralVoices, revokeDevice } from '../api/gara.js'
import { useAuth } from '../composables/useAuth.js'
import { useDevicePrefs, useSpeechVoices } from '../composables/useDevicePrefs.js'
import { useLocation } from '../composables/useLocation.js'
import { useTheme } from '../composables/useTheme.js'
import { useOlivitoNav } from '../composables/useOlivitoNav.js'
import { clearCarmenPin, pendingCarmenPin } from '../lib/carmenHandoff.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  focusApp: { type: String, default: '' },
  status: { type: Object, default: () => ({ ok: false, label: '' }) },
  ttsEnabled: { type: Boolean, default: true },
  memory: { type: Object, default: () => ({}) },
})

const emit = defineEmits([
  'close',
  'toggle-tts',
  'save-memory',
  'wipe-chats',
  'open-legal',
  'reset-consent',
  'request-notify',
  'export-data',
  'delete-account',
  'save-device-prefs',
  'preview-voice',
  'show-security',
  'show-host',
  'show-analytics',
  'show-openai',
  'show-house',
])
const auth = useAuth()
const { goOlivito } = useOlivitoNav()

function openOlivito() {
  emit('close')
  goOlivito()
}
const { user, links, catalog } = auth
const { isDark, toggle: toggleTheme } = useTheme()
const geo = useLocation()
const { prefs, patch } = useDevicePrefs()
const { voices, refresh: refreshVoices } = useSpeechVoices()
const neuralVoices = ref([])
const devices = ref([])
const deviceCommands = ref([])
const pairCode = ref('')
const pairExpiresAt = ref(0)
const deviceBusy = ref(false)
const confirmRevokeId = ref('')

async function loadNeuralVoices() {
  try {
    neuralVoices.value = await fetchNeuralVoices()
  } catch {
    neuralVoices.value = []
  }
}

onMounted(() => {
  loadNeuralVoices()
})

async function loadDevices() {
  try {
    const data = await fetchDevices()
    devices.value = data.devices || []
    deviceCommands.value = data.commands || []
  } catch {
    devices.value = []
    deviceCommands.value = []
  }
}

async function generatePairCode() {
  error.value = ''
  deviceBusy.value = true
  try {
    const data = await createDevicePairCode({ name: 'iPhone' })
    pairCode.value = data.code || ''
    pairExpiresAt.value = data.expiresAt || 0
    await loadDevices()
  } catch (err) {
    error.value = err.message || 'No pude generar el código del iPhone.'
  } finally {
    deviceBusy.value = false
  }
}

async function copyPairCode() {
  if (!pairCode.value) return
  try {
    await navigator.clipboard.writeText(pairCode.value)
  } catch {
    error.value = 'No pude copiar el código. Cópialo a mano.'
  }
}

async function revokeLinkedDevice(id) {
  if (confirmRevokeId.value !== id) {
    confirmRevokeId.value = id
    return
  }
  error.value = ''
  deviceBusy.value = true
  try {
    const data = await revokeDevice(id)
    devices.value = data.devices || []
    confirmRevokeId.value = ''
    await loadDevices()
  } catch (err) {
    error.value = err.message || 'No pude revocar ese iPhone.'
  } finally {
    deviceBusy.value = false
  }
}

function commandStatusLabel(status) {
  if (status === 'pending') return 'Pendiente del atajo'
  if (status === 'claimed') return 'El atajo la recogió'
  if (status === 'completed') return 'Hecha en el iPhone'
  if (status === 'failed') return 'Falló'
  if (status === 'expired') return 'Caducó'
  if (status === 'cancelled') return 'Cancelada'
  return status
}

const selected = ref('')
const identifier = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
const panelEl = ref(null)
const micStatus = ref('unknown')
const cameraStatus = ref('unknown')

const apps = computed(() => catalog.value || [])
const current = computed(() => apps.value.find((a) => a.key === selected.value) || null)
const pinAuth = computed(() => current.value?.identifierField === 'pin')
const locationOn = computed(() => geo.status.value === 'granted' || prefs.value.locationOn)

function fillPendingCarmenPin() {
  if (selected.value !== 'carmen' || identifier.value) return
  const pending = pendingCarmenPin()
  if (pending) identifier.value = pending
}

watch(
  () => [props.open, props.focusApp, apps.value.length],
  async () => {
    if (!props.open) return
    selected.value = props.focusApp || apps.value[0]?.key || ''
    identifier.value = ''
    password.value = ''
    error.value = ''
    fillPendingCarmenPin()
    refreshVoices()
    probeMediaPerms()
    loadDevices()
    await nextTick()
    if (panelEl.value) panelEl.value.scrollTop = 0
    if (props.focusApp) {
      const form = panelEl.value?.querySelector('.link-form')
      form?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      form?.querySelector('input')?.focus()
    }
  },
)

watch(selected, () => fillPendingCarmenPin())

async function probeMediaPerms() {
  if (!navigator.permissions?.query) return
  try {
    const mic = await navigator.permissions.query({ name: 'microphone' })
    micStatus.value = mic.state
    if (mic.state === 'granted') patch({ micOn: true })
    mic.onchange = () => {
      micStatus.value = mic.state
      if (mic.state === 'granted') patch({ micOn: true })
    }
  } catch {
    /* Safari may not support microphone query */
  }
  try {
    const cam = await navigator.permissions.query({ name: 'camera' })
    cameraStatus.value = cam.state
    if (cam.state === 'granted') patch({ cameraOn: true })
    cam.onchange = () => {
      cameraStatus.value = cam.state
      if (cam.state === 'granted') patch({ cameraOn: true })
    }
  } catch {
    /* ignore */
  }
}

function persistDevice() {
  emit('save-device-prefs')
}

async function toggleLocation() {
  error.value = ''
  if (locationOn.value) {
    geo.clear()
    persistDevice()
    return
  }
  try {
    await geo.ensure({ interactive: true, force: true })
    patch({ locationOn: true, lastLocation: geo.snapshot() })
    persistDevice()
  } catch (err) {
    error.value = err.message || 'No pude usar la ubicación'
  }
}

async function toggleMic() {
  error.value = ''
  if (prefs.value.micOn && micStatus.value === 'granted') {
    patch({ micOn: false })
    persistDevice()
    return
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((t) => t.stop())
    patch({ micOn: true })
    micStatus.value = 'granted'
    persistDevice()
  } catch (err) {
    error.value = err?.message || 'No pude usar el micrófono'
    patch({ micOn: false })
    persistDevice()
  }
}

async function toggleCamera() {
  error.value = ''
  if (prefs.value.cameraOn && cameraStatus.value === 'granted') {
    patch({ cameraOn: false })
    persistDevice()
    return
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true })
    stream.getTracks().forEach((t) => t.stop())
    patch({ cameraOn: true })
    cameraStatus.value = 'granted'
    persistDevice()
  } catch (err) {
    error.value = err?.message || 'No pude usar la cámara'
    patch({ cameraOn: false })
    persistDevice()
  }
}

function onEngineSelect(e) {
  patch({ ttsEngine: e.target.value === 'browser' ? 'browser' : 'neural' })
  persistDevice()
}

function onNeuralVoiceSelect(e) {
  patch({ neuralVoice: e.target.value, ttsEngine: 'neural' })
  persistDevice()
}

function onVoiceSelect(e) {
  const uri = e.target.value
  const hit = voices.value.find((v) => v.uri === uri)
  patch({
    ttsEngine: 'browser',
    voiceURI: uri,
    voiceName: hit?.name || '',
    lang: hit?.lang || prefs.value.lang,
  })
  persistDevice()
}

function onRateInput(e) {
  patch({ rate: Number(e.target.value) })
  persistDevice()
}

function onPitchInput(e) {
  patch({ pitch: Number(e.target.value) })
  persistDevice()
}

function previewVoice() {
  emit('preview-voice')
}

function isLinked(key) {
  return Boolean(links.value?.[key])
}

async function submitLink() {
  if (!current.value) return
  error.value = ''
  busy.value = true
  try {
    await auth.link(current.value.key, {
      identifier: identifier.value,
      pin: identifier.value,
      password: pinAuth.value ? '' : password.value,
    })
    if (current.value.key === 'carmen') clearCarmenPin()
    identifier.value = ''
    password.value = ''
  } catch (err) {
    error.value = err.message || (pinAuth.value
      ? 'No se pudo vincular. Revisa el código de Carmen.'
      : 'No se pudo vincular. Revisa usuario y contraseña de esa app.')
  } finally {
    busy.value = false
  }
}

async function submitUnlink(key) {
  error.value = ''
  busy.value = true
  try {
    await auth.unlink(key)
  } catch (err) {
    error.value = err.message || 'No se pudo desvincular'
  } finally {
    busy.value = false
  }
}

const breakfast = ref('')
const routineName = ref('')
const notes = ref('')
const briefingHour = ref(8)
const confirmWipe = ref(false)
const confirmWipeChats = ref(false)
const confirmDelete = ref(false)

watch(
  () => props.memory,
  (mem) => {
    breakfast.value = mem?.typicalBreakfast || ''
    routineName.value = mem?.routineName || ''
    notes.value = mem?.notes || ''
    briefingHour.value = mem?.briefingHour ?? 8
  },
  { immediate: true },
)

const hasMemory = computed(() => {
  const m = props.memory || {}
  return Boolean(
    m.usualProducts?.length ||
      m.usualExercises?.length ||
      m.lastSerie?.ejercicio ||
      m.typicalBreakfast ||
      m.routineName ||
      m.notes ||
      m.customs?.length,
  )
})

function removeProduct(producto) {
  const usualProducts = (props.memory?.usualProducts || []).filter(
    (p) => p.producto !== producto,
  )
  emit('save-memory', { usualProducts })
}

function removeExercise(ejercicio) {
  const usualExercises = (props.memory?.usualExercises || []).filter(
    (e) => e.ejercicio !== ejercicio,
  )
  emit('save-memory', { usualExercises })
}

function clearLastSerie() {
  emit('save-memory', { lastSerie: null })
}

function removeCustom(fact) {
  emit('save-memory', {
    customs: (props.memory?.customs || []).filter((c) => c !== fact),
  })
}

function savePrefs() {
  confirmWipe.value = false
  confirmWipeChats.value = false
  confirmDelete.value = false
  emit('save-memory', {
    typicalBreakfast: breakfast.value.trim(),
    routineName: routineName.value.trim(),
    notes: notes.value.trim(),
    briefingHour: Number(briefingHour.value) || 8,
  })
}

function wipeMemory() {
  confirmWipeChats.value = false
  if (!confirmWipe.value) {
    confirmWipe.value = true
    return
  }
  emit('save-memory', { wipe: true })
  confirmWipe.value = false
}

function wipeChats() {
  confirmWipe.value = false
  confirmDelete.value = false
  if (!confirmWipeChats.value) {
    confirmWipeChats.value = true
    return
  }
  emit('wipe-chats')
  confirmWipeChats.value = false
}

function deleteAccount() {
  confirmWipe.value = false
  confirmWipeChats.value = false
  if (!confirmDelete.value) {
    confirmDelete.value = true
    return
  }
  emit('delete-account')
  confirmDelete.value = false
}

async function logout() {
  await auth.logout()
  emit('close')
}
</script>

<template>
  <Transition name="account">
  <div v-if="open" class="overlay">
    <button class="scrim" type="button" aria-label="Cerrar" @click="$emit('close')" />
    <aside ref="panelEl" class="panel">
      <header>
        <div>
          <p class="kicker">Cuenta Gara</p>
          <h2>{{ user?.name || 'Tu cuenta' }}</h2>
          <p class="email">{{ user?.email }}</p>
          <p v-if="status?.label" class="health" :data-ok="status.ok">{{ status.label }}</p>
        </div>
        <button type="button" class="icon" aria-label="Cerrar" @click="$emit('close')">✕</button>
      </header>

      <section class="iphone-bridge">
        <p class="kicker">iPhone Bridge</p>
        <p class="hint">
          El atajo Gara Bridge recoge órdenes de Gara. El código caduca en unos minutos. El token
          se queda en el iPhone; no uses la clave general de Gara.
        </p>
        <div v-if="devices.length" class="device-list">
          <div v-for="d in devices" :key="d.id" class="device-row">
            <div>
              <strong>{{ d.name }}</strong>
              <p class="hint">
                {{ d.lastSeenAt ? 'Visto hace un momento o en la última ejecución del atajo' : 'Aún no ha ejecutado el atajo' }}
              </p>
            </div>
            <button type="button" class="ghost" :disabled="deviceBusy" @click="revokeLinkedDevice(d.id)">
              {{ confirmRevokeId === d.id ? 'Sí, revocar' : 'Revocar' }}
            </button>
          </div>
        </div>
        <p v-else class="hint">Ningún iPhone vinculado todavía.</p>
        <div class="actions">
          <button type="button" class="primary" :disabled="deviceBusy" @click="generatePairCode">
            {{ pairCode ? 'Generar otro código' : 'Generar código de vinculación' }}
          </button>
          <button v-if="pairCode" type="button" class="ghost" @click="copyPairCode">Copiar código</button>
        </div>
        <p v-if="pairCode" class="pair-code" aria-live="polite">{{ pairCode }}</p>
        <p class="hint">
          En el iPhone, instala el atajo y ejecútalo. La primera vez te pedirá el código.
        </p>
        <div class="actions">
          <a class="ghost shortcut-download" href="/atajos/GaraBridge.shortcut">Descargar atajo Gara Bridge</a>
        </div>
        <p v-if="pairCode" class="hint">
          En el iPhone: abre Atajos → Gara Bridge → introduce este código cuando te lo pida.
          Caduca pronto. Luego di a Gara: «crea en mi iPhone un recordatorio…».
        </p>
        <div v-if="deviceCommands.length" class="device-commands">
          <p class="mem-label">Órdenes recientes</p>
          <p v-for="c in deviceCommands" :key="c.id" class="hint">
            {{ c.payload?.title || c.payload?.label || c.action }} · {{ commandStatusLabel(c.status) }}
          </p>
        </div>
      </section>

      <button
        v-if="auth.canViewCrowdsec"
        type="button"
        class="ghost server-open"
        @click="emit('close'); emit('show-host')"
      >
        Servidor
      </button>

      <div class="prefs">
        <label class="check-row" :data-on="isDark">
          <span>Tema oscuro</span>
          <input type="checkbox" :checked="isDark" @change="toggleTheme()" />
          <span class="tick" aria-hidden="true" />
        </label>
        <label class="check-row" :data-on="ttsEnabled">
          <span>Gara lee las respuestas</span>
          <input type="checkbox" :checked="ttsEnabled" @change="$emit('toggle-tts')" />
          <span class="tick" aria-hidden="true" />
        </label>
        <label class="check-row" :data-on="locationOn">
          <span>Ubicación</span>
          <input
            type="checkbox"
            :checked="locationOn"
            :disabled="geo.status.value === 'asking'"
            @change="toggleLocation"
          />
          <span class="tick" aria-hidden="true" />
        </label>
        <label class="check-row" :data-on="prefs.micOn || micStatus === 'granted'">
          <span>Micrófono</span>
          <input
            type="checkbox"
            :checked="prefs.micOn || micStatus === 'granted'"
            @change="toggleMic"
          />
          <span class="tick" aria-hidden="true" />
        </label>
        <label class="check-row" :data-on="prefs.cameraOn || cameraStatus === 'granted'">
          <span>Cámara</span>
          <input
            type="checkbox"
            :checked="prefs.cameraOn || cameraStatus === 'granted'"
            @change="toggleCamera"
          />
          <span class="tick" aria-hidden="true" />
        </label>
        <label class="check-row" :data-on="memory?.notifyOn !== false">
          <span>Avisos del teléfono</span>
          <input
            type="checkbox"
            :checked="memory?.notifyOn !== false"
            @change="$emit('request-notify', $event.target.checked)"
          />
          <span class="tick" aria-hidden="true" />
        </label>
        <label class="check-row" :data-on="memory?.briefingOn !== false">
          <span>Resumen por la mañana</span>
          <input
            type="checkbox"
            :checked="memory?.briefingOn !== false"
            @change="$emit('save-memory', { briefingOn: $event.target.checked })"
          />
          <span class="tick" aria-hidden="true" />
        </label>
      </div>
      <p v-if="error" class="hint warn">{{ error }}</p>
      <p class="hint">
        Ubicación, micrófono y cámara se recuerdan en este dispositivo. El sistema solo vuelve a
        preguntar si las denegaste en Ajustes.
      </p>

      <section class="voice-prefs">
        <p class="kicker">Voz de Gara</p>
        <label class="field">
          Motor
          <select :value="prefs.ttsEngine" @change="onEngineSelect">
            <option value="neural">Natural (recomendada)</option>
            <option value="browser">Navegador (básica)</option>
          </select>
        </label>
        <label v-if="prefs.ttsEngine !== 'browser'" class="field">
          Voz
          <select :value="prefs.neuralVoice" @change="onNeuralVoiceSelect">
            <option v-if="!neuralVoices.length" value="es-ES-ElviraNeural">Elvira (España)</option>
            <option v-for="v in neuralVoices" :key="v.id" :value="v.id">
              {{ v.name }} ({{ v.locale }})
            </option>
          </select>
        </label>
        <label v-else class="field">
          Voz
          <select :value="prefs.voiceURI" @change="onVoiceSelect">
            <option value="">Automática (español)</option>
            <option v-for="v in voices" :key="v.uri" :value="v.uri">
              {{ v.name }} ({{ v.lang }})
            </option>
          </select>
        </label>
        <label class="field">
          Velocidad ({{ Number(prefs.rate).toFixed(2) }})
          <input
            type="range"
            min="0.7"
            max="1.35"
            step="0.05"
            :value="prefs.rate"
            @input="onRateInput"
          />
        </label>
        <label class="field">
          Tono ({{ Number(prefs.pitch).toFixed(2) }})
          <input
            type="range"
            min="0.7"
            max="1.3"
            step="0.05"
            :value="prefs.pitch"
            @input="onPitchInput"
          />
        </label>
        <button type="button" class="ghost preview" @click="previewVoice">Probar voz</button>
      </section>

      <section class="memory">
        <p class="kicker">Lo que Gara recuerda</p>
        <p v-if="!hasMemory" class="hint">Aún no hay hábitos guardados. Se irán apuntando al usar Gara.</p>
        <div v-if="memory?.usualProducts?.length" class="mem-block">
          <p class="mem-label">Compra habitual</p>
          <div class="mem-chips">
            <button
              v-for="p in memory.usualProducts"
              :key="p.producto"
              type="button"
              class="mem-chip"
              :title="`Olvidar ${p.producto}`"
              @click="removeProduct(p.producto)"
            >
              {{ p.producto }} ×
            </button>
          </div>
        </div>
        <div v-if="memory?.usualExercises?.length" class="mem-block">
          <p class="mem-label">Ejercicios habituales</p>
          <div class="mem-chips">
            <button
              v-for="e in memory.usualExercises"
              :key="e.ejercicio"
              type="button"
              class="mem-chip"
              :title="`Olvidar ${e.ejercicio}`"
              @click="removeExercise(e.ejercicio)"
            >
              {{ e.ejercicio }} ×
            </button>
          </div>
        </div>
        <p v-if="memory?.lastSerie?.ejercicio" class="hint">
          Última serie: {{ memory.lastSerie.ejercicio }}
          <button type="button" class="linkish" @click="clearLastSerie">olvidar</button>
        </p>
        <div v-if="memory?.customs?.length" class="mem-block">
          <p class="mem-label">Costumbres</p>
          <div class="mem-chips">
            <button
              v-for="c in memory.customs"
              :key="c"
              type="button"
              class="mem-chip"
              :title="`Olvidar ${c}`"
              @click="removeCustom(c)"
            >
              {{ c }} ×
            </button>
          </div>
        </div>
        <label>
          Desayuno habitual
          <input v-model="breakfast" type="text" placeholder="p. ej. avena con yogur" />
        </label>
        <label>
          Rutina de gym
          <input v-model="routineName" type="text" placeholder="p. ej. Full body A" />
        </label>
        <label>
          Notas para Gara
          <input v-model="notes" type="text" placeholder="tono, días sin gym…" />
        </label>
        <label>
          Hora del resumen
          <input v-model.number="briefingHour" type="number" min="0" max="23" step="1" />
        </label>
        <div class="actions">
          <button type="button" class="primary" @click="savePrefs">Guardar recuerdos</button>
          <button type="button" class="ghost" @click="wipeMemory">
            {{ confirmWipe ? 'Sí, vaciar memoria' : 'Vaciar memoria' }}
          </button>
          <button type="button" class="ghost" @click="wipeChats">
            {{ confirmWipeChats ? 'Sí, vaciar chats' : 'Vaciar chats' }}
          </button>
          <button
            v-if="confirmWipe || confirmWipeChats || confirmDelete"
            type="button"
            class="ghost"
            @click="confirmWipe = false; confirmWipeChats = false; confirmDelete = false"
          >
            Cancelar
          </button>
        </div>
        <p v-if="confirmWipe" class="hint">
          Se borran hábitos y costumbres que Gara ha aprendido. Los chats y las apps vinculadas se
          quedan.
        </p>
        <p v-else-if="confirmWipeChats" class="hint">
          Se borran todas las conversaciones. Los hábitos, la cuenta y las apps vinculadas se quedan.
        </p>
        <p v-else-if="confirmDelete" class="hint">
          Se borra la cuenta de Gara, chats, memoria, avisos y vínculos. Las otras apps no se tocan.
        </p>
      </section>

      <section class="legal">
        <p class="kicker">Otras apps</p>
        <details class="extras">
          <summary>Más</summary>
          <p class="hint">Dados para juegos de mesa. App aparte, con su propio icono.</p>
          <div class="legal-links">
            <button type="button" class="linkish" @click="openOlivito">Abrir Dado</button>
            <button
              v-if="auth.canViewAnalytics"
              type="button"
              class="linkish"
              @click="emit('close'); emit('show-analytics')"
            >
              Analíticas
            </button>
            <button
              v-if="auth.canViewCrowdsec"
              type="button"
              class="linkish"
              @click="emit('close'); emit('show-security')"
            >
              Seguridad CrowdSec
            </button>
            <button
              v-if="auth.canViewCrowdsec"
              type="button"
              class="linkish"
              @click="emit('close'); emit('show-host')"
            >
              Servidor
            </button>
            <button
              v-if="auth.canViewOpenaiSpend"
              type="button"
              class="linkish"
              @click="emit('close'); emit('show-openai')"
            >
              Gasto OpenAI
            </button>
            <button
              v-if="auth.canViewCrowdsec || auth.canViewOpenaiSpend || auth.canViewAnalytics"
              type="button"
              class="linkish"
              @click="emit('close'); emit('show-house')"
            >
              Estado de la casa
            </button>
          </div>
        </details>
      </section>

      <section class="legal">
        <p class="kicker">Privacidad</p>
        <p class="hint">
          Gara te habla de tú, por tu nombre, y aprende costumbres con tu consentimiento. Cumplimos
          LOPD y RGPD.
        </p>
        <div class="legal-links">
          <button type="button" class="linkish" @click="$emit('open-legal', 'privacy')">
            Política de privacidad
          </button>
          <button type="button" class="linkish" @click="$emit('open-legal', 'cookies')">
            Política de cookies
          </button>
          <button type="button" class="linkish" @click="$emit('reset-consent')">
            Cambiar cookies
          </button>
          <button type="button" class="linkish" @click="$emit('export-data')">
            Descargar mis datos
          </button>
          <button type="button" class="linkish" @click="deleteAccount">
            {{ confirmDelete ? 'Sí, borrar cuenta' : 'Borrar cuenta' }}
          </button>
        </div>
      </section>

      <p class="help">
        Cada app tiene su propia cuenta. Vincúlalas aquí con <strong>sus</strong> credenciales;
        no hace falta que la contraseña coincida con la de Gara.
      </p>

      <ul class="apps">
        <li v-for="app in apps" :key="app.key">
          <button
            type="button"
            class="app-row"
            :data-on="selected === app.key"
            @click="selected = app.key; error = ''"
          >
            <span>{{ app.label }}</span>
            <span class="badge" :data-ok="isLinked(app.key)">
              {{ isLinked(app.key) ? 'Vinculada' : 'Sin vincular' }}
            </span>
          </button>
        </li>
      </ul>

      <Transition name="copy" mode="out-in">
      <form v-if="current" :key="current.key" class="link-form" @submit.prevent="submitLink">
        <p class="hint">{{ current.hint }}</p>
        <p v-if="isLinked(current.key)" class="linked-as">
          Conectada como {{ links[current.key]?.remoteLabel || links[current.key]?.remoteEmail }}
        </p>
        <label>
          {{ current.identifierLabel }}
          <input
            v-model="identifier"
            type="text"
            :inputmode="pinAuth ? 'numeric' : 'text'"
            :autocomplete="pinAuth ? 'one-time-code' : 'username'"
            :maxlength="pinAuth ? 6 : undefined"
            :pattern="pinAuth ? '\\d{6}' : undefined"
            required
          />
        </label>
        <label v-if="!pinAuth">
          Contraseña de {{ current.label }}
          <input v-model="password" type="password" autocomplete="current-password" required />
        </label>
        <p v-if="error" class="error">{{ error }}</p>
        <div class="actions">
          <button type="submit" class="primary" :disabled="busy">
            {{ isLinked(current.key) ? 'Volver a vincular' : 'Vincular' }}
          </button>
          <button
            v-if="isLinked(current.key)"
            type="button"
            class="ghost"
            :disabled="busy"
            @click="submitUnlink(current.key)"
          >
            Quitar vínculo
          </button>
        </div>
      </form>
      </Transition>

      <button type="button" class="logout" @click="logout">Cerrar sesión</button>
    </aside>
  </div>
  </Transition>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  justify-items: end;
  align-items: stretch;
}
.scrim {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(45, 63, 77, 0.28);
}
.panel {
  position: relative;
  width: min(400px, 100%);
  height: 100%;
  overflow: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
  padding: calc(1.1rem + env(safe-area-inset-top, 0px)) 1.15rem calc(1.1rem + env(safe-area-inset-bottom, 0px));
  background: var(--bar-bg);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  border-left: 1px solid var(--bar-border);
  color: var(--ink);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  transition: transform var(--dur-slow, 0.48s) var(--ease-spring);
}
.panel > * {
  animation: rise-in var(--dur-enter, 0.55s) var(--ease-spring) both;
}
.panel > *:nth-child(1) { animation-delay: 0.04s; }
.panel > *:nth-child(2) { animation-delay: 0.09s; }
.panel > *:nth-child(3) { animation-delay: 0.14s; }
.panel > *:nth-child(4) { animation-delay: 0.19s; }
.panel > *:nth-child(5) { animation-delay: 0.24s; }
.panel > *:nth-child(6) { animation-delay: 0.29s; }
.panel > *:nth-child(7) { animation-delay: 0.34s; }
.panel > *:nth-child(8) { animation-delay: 0.39s; }
.panel > *:nth-child(9) { animation-delay: 0.44s; }
.panel::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}
header {
  display: flex;
  justify-content: space-between;
  gap: 0.6rem;
}
.kicker {
  margin: 0;
  font-size: 0.68rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--mist);
}
h2 {
  margin: 0.15rem 0 0;
  font-family: var(--font-display), Fraunces, Georgia, serif;
  font-size: 1.45rem;
}
.email {
  margin: 0.15rem 0 0;
  color: var(--ink-soft);
  font-size: 0.88rem;
}
.health {
  margin: 0.35rem 0 0;
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--mist);
}
.health[data-ok='true'] {
  color: #2f7d57;
}
.prefs {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.voice-prefs {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}
.voice-prefs .field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-soft);
}
.voice-prefs select,
.voice-prefs input[type='range'] {
  width: 100%;
  accent-color: var(--sea-deep);
}
.voice-prefs select {
  border: 1px solid var(--line);
  border-radius: var(--radius-chip);
  background: var(--surface);
  color: var(--ink);
  padding: 0.55rem 0.65rem;
  font: inherit;
  font-weight: 600;
}
.voice-prefs .preview {
  align-self: flex-start;
}
.hint.warn {
  color: #c4554a;
}
.check-row {
  width: 100%;
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: 0.95rem;
  padding: 0.78rem 0.85rem;
  cursor: pointer;
  position: relative;
  font-size: 0.95rem;
  font-weight: 700;
  text-align: left;
  transition: background 0.22s var(--ease-out), border-color 0.22s var(--ease-out),
    box-shadow 0.22s var(--ease-out), transform 0.18s var(--ease-spring);
}

.check-row:active {
  transform: scale(0.985);
}
.check-row[data-on='true'] {
  border-color: color-mix(in srgb, var(--sea) 70%, var(--line));
  background: var(--sea-soft);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--sea) 16%, transparent);
}
.check-row input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: 0;
  border: 0;
  appearance: none;
  box-shadow: none;
  pointer-events: none;
}
.tick {
  position: relative;
  flex: none;
  width: 1.45rem;
  height: 1.45rem;
  border-radius: 0.42rem;
  border: 2px solid color-mix(in srgb, var(--sea) 55%, var(--line));
  background: var(--surface);
  transition: background 0.22s var(--ease-spring), border-color 0.22s var(--ease-out),
    transform 0.22s var(--ease-spring);
}
.check-row[data-on='true'] .tick {
  animation: tick-pop var(--dur-enter, 0.42s) var(--ease-spring);
}
.tick::after {
  content: '';
  position: absolute;
  left: 0.32rem;
  top: 0.08rem;
  width: 0.38rem;
  height: 0.7rem;
  border: solid var(--surface);
  border-width: 0 2.4px 2.4px 0;
  transform: rotate(45deg) scale(0);
  transition: transform 0.22s var(--ease-spring);
}
.check-row[data-on='true'] .tick {
  background: var(--sea-deep);
  border-color: var(--sea-deep);
}
.check-row[data-on='true'] .tick::after {
  transform: rotate(45deg) scale(1);
}
.check-row:has(input:focus-visible) {
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--sea) 28%, transparent);
}
.check-row:has(input:disabled) {
  opacity: 0.6;
  cursor: wait;
}
.memory {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding-bottom: 0.4rem;
  border-bottom: 1px solid var(--line);
}
.mem-block {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.mem-label {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-soft);
}
.mem-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.mem-chip,
.linkish {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: 99px;
  padding: 0.22rem 0.6rem;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  animation: pop-in var(--dur-enter, 0.4s) var(--ease-spring) both;
  transition: transform 0.18s var(--ease-spring), background 0.18s ease;
}
.mem-chip:nth-child(1) { animation-delay: 0.02s; }
.mem-chip:nth-child(2) { animation-delay: 0.06s; }
.mem-chip:nth-child(3) { animation-delay: 0.1s; }
.mem-chip:nth-child(4) { animation-delay: 0.14s; }
.mem-chip:nth-child(5) { animation-delay: 0.18s; }
.mem-chip:active {
  transform: scale(0.94);
}
.linkish {
  border: 0;
  background: none;
  color: var(--sea-deep);
  padding: 0 0.2rem;
}
.icon,
.app-row,
.primary,
.ghost,
.logout {
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: transform 0.18s ease, background 0.18s ease, border-color 0.18s ease, opacity 0.18s ease;
}
.icon {
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  cursor: pointer;
}
.icon:active {
  transform: scale(0.94);
  background: var(--sea-soft);
}
.help {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.9rem;
  line-height: 1.45;
}
.apps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.app-row {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  border: 1px solid var(--line);
  background: var(--surface);
  border-radius: 0.9rem;
  padding: 0.7rem 0.8rem;
  cursor: pointer;
  font-weight: 700;
  color: var(--ink);
}
.app-row[data-on='true'] {
  border-color: var(--sea);
  background: var(--sea-soft);
}
.app-row:active {
  transform: scale(0.98);
}
.badge {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--mist);
  transition: color 0.2s ease;
}
.badge[data-ok='true'] {
  color: #2f7d57;
}
.hint,
.linked-as {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ink-soft);
}
.link-form {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}
label {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink-soft);
}
input {
  border: 1px solid var(--line);
  border-radius: 0.85rem;
  padding: 0.7rem 0.8rem;
  font: inherit;
  color: var(--ink);
  background: var(--surface);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
input:focus {
  outline: none;
  border-color: var(--sea);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--sea) 22%, transparent);
}
.error {
  margin: 0;
  color: #b42318;
  font-size: 0.86rem;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}
.actions .primary {
  flex: 1 1 100%;
}
.actions .ghost {
  flex: 1 1 calc(50% - 0.3rem);
}
.iphone-bridge {
  display: grid;
  gap: 0.55rem;
}
.device-list,
.device-commands {
  display: grid;
  gap: 0.45rem;
}
.device-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}
.device-row .hint {
  margin: 0.15rem 0 0;
}
.pair-code {
  margin: 0;
  font-size: 1.45rem;
  font-weight: 800;
  letter-spacing: 0.18em;
  text-align: center;
  color: var(--ink);
}
.legal {
  display: grid;
  gap: 0.45rem;
}
.legal-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.75rem;
}
.primary,
.ghost,
.logout {
  border-radius: 999px;
  cursor: pointer;
  font-weight: 700;
}
.primary {
  flex: 1;
  border: 0;
  padding: 0.72rem 0.9rem;
  color: #fff;
  background: var(--sea-deep);
}
.primary:active:not(:disabled) {
  transform: scale(0.97);
  filter: brightness(0.92);
}
.ghost {
  border: 1px solid var(--line);
  background: var(--surface);
  padding: 0.72rem 0.9rem;
  color: var(--ink);
}
.shortcut-download {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  text-align: center;
}
.ghost:active:not(:disabled) {
  transform: scale(0.97);
  background: var(--sea-soft);
}
.logout {
  margin-top: auto;
  border: 1px solid var(--line);
  background: var(--surface);
  padding: 0.7rem;
  color: var(--ink-soft);
}
.logout:active {
  transform: scale(0.98);
  background: var(--sea-soft);
}

.account-enter-active,
.account-leave-active {
  transition: opacity 0.38s var(--ease-out);
}
.account-enter-active .panel,
.account-leave-active .panel {
  transition: transform var(--dur-slow, 0.48s) var(--ease-spring);
}
.account-enter-from,
.account-leave-to {
  opacity: 0;
}
.account-enter-from .panel,
.account-leave-to .panel {
  transform: translateX(100%);
}

.copy-enter-active,
.copy-leave-active {
  transition: opacity 0.32s var(--ease-out), transform 0.38s var(--ease-spring);
}
.copy-enter-from,
.copy-leave-to {
  opacity: 0;
  transform: translateY(10px);
}

@keyframes rise-in {
  from {
    opacity: 0;
    transform: translateY(16px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes pop-in {
  from {
    opacity: 0;
    transform: scale(0.86);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
@keyframes tick-pop {
  0% {
    transform: scale(0.72);
  }
  58% {
    transform: scale(1.16);
  }
  100% {
    transform: scale(1);
  }
}

@media (hover: hover) and (pointer: fine) {
  .icon:hover {
    background: var(--sea-soft);
    transform: scale(1.05);
  }
  .app-row:hover {
    background: var(--sea-soft);
    transform: translateX(3px);
  }
  .primary:hover:not(:disabled) {
    background: var(--sea);
    transform: translateY(-1px);
  }
  .check-row:hover {
    border-color: color-mix(in srgb, var(--sea) 50%, var(--line));
    transform: translateY(-1px);
  }
  .ghost:hover:not(:disabled) {
    background: var(--sea-soft);
  }
}

@media (max-width: 640px) {
  .overlay {
    justify-items: stretch;
    align-items: end;
  }
  .panel {
    width: 100%;
    height: auto;
    max-height: min(92dvh, 100%);
    border-left: 0;
    border-top: 1px solid rgba(74, 150, 192, 0.16);
    border-radius: 1.25rem 1.25rem 0 0;
    padding-bottom: calc(1.1rem + env(safe-area-inset-bottom, 0px));
  }
  .account-enter-from .panel,
  .account-leave-to .panel {
    transform: translateY(100%);
  }
  .primary,
  .ghost,
  .logout,
  .app-row {
    min-height: 2.75rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .account-enter-active,
  .account-leave-active,
  .account-enter-active .panel,
  .account-leave-active .panel,
  .copy-enter-active,
  .copy-leave-active,
  .icon,
  .app-row,
  .primary,
  .ghost,
  .logout,
  .check-row,
  .tick,
  .tick::after,
  .mem-chip {
    transition: opacity 0.15s ease;
    animation: none;
  }
  .panel > * {
    animation: none;
  }
  .account-enter-from .panel,
  .account-leave-to .panel,
  .copy-enter-from,
  .copy-leave-to {
    transform: none;
  }
}
</style>
