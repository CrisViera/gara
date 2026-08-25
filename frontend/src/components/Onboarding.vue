<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth.js'
import { useDevicePrefs } from '../composables/useDevicePrefs.js'
import { useFeedback } from '../composables/useFeedback.js'
import { useLocation } from '../composables/useLocation.js'

const emit = defineEmits(['done'])
const auth = useAuth()
const { user, links, catalog } = auth
const geo = useLocation()
const { prefs, patch } = useDevicePrefs()
const feedback = useFeedback()

const step = ref(0)
const selected = ref('')
const identifier = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
const locBusy = ref(false)
const micBusy = ref(false)

const apps = computed(() => catalog.value || [])
const current = computed(() => apps.value.find((a) => a.key === selected.value) || apps.value[0] || null)
const linkedCount = computed(() => Object.keys(links.value || {}).length)
const name = computed(() => String(user.value?.name || '').split(/\s+/)[0] || '')
const linkedKeys = computed(() => Object.keys(links.value || {}))

const examples = computed(() => {
  const keys = linkedKeys.value
  const list = []
  if (keys.includes('igym')) {
    list.push('Un vaso de agua', '¿Qué he comido hoy?')
  }
  if (keys.includes('quefalta')) list.push('Falta leche y pan')
  if (keys.includes('mindra')) list.push('Hoy me siento bien')
  if (keys.includes('questly')) list.push('¿Qué tareas tengo?')
  list.push('Qué tiempo hace')
  if (!keys.length) {
    return ['Qué tiempo hace', 'Vincular iGym', 'Hoy me encuentro…']
  }
  return [...new Set(list)].slice(0, 4)
})

watch(
  apps,
  (list) => {
    if (!selected.value && list[0]) selected.value = list[0].key
  },
  { immediate: true },
)

watch(
  () => [step.value, current.value?.key],
  async () => {
    if (step.value !== 2) return
    await nextTick()
    document.querySelector('.onboard .link-form input')?.focus()
  },
)

function isLinked(key) {
  return Boolean(links.value?.[key])
}

function skip() {
  feedback.haptic('light')
  emit('done')
}

function next() {
  error.value = ''
  feedback.haptic('light')
  if (step.value < 3) step.value += 1
  else emit('done')
}

async function enableLocation() {
  error.value = ''
  locBusy.value = true
  try {
    await geo.ensure({ interactive: true, force: true })
    patch({ locationOn: true, lastLocation: geo.snapshot() })
    feedback.success('Ubicación lista')
  } catch (err) {
    error.value = err.message || 'No pude activar la ubicación'
    feedback.warn(error.value)
  } finally {
    locBusy.value = false
  }
}

async function enableMic() {
  error.value = ''
  micBusy.value = true
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((t) => t.stop())
    patch({ micOn: true })
    feedback.success('Micrófono listo')
  } catch (err) {
    error.value = err?.message || 'No pude usar el micrófono'
    feedback.warn(error.value)
  } finally {
    micBusy.value = false
  }
}

async function submitLink() {
  if (!current.value) return
  error.value = ''
  busy.value = true
  try {
    await auth.link(current.value.key, {
      identifier: identifier.value,
      password: password.value,
    })
    identifier.value = ''
    password.value = ''
    feedback.success(`${current.value.label} vinculada`)
  } catch (err) {
    error.value = err.message || 'No se pudo vincular. Revisa usuario y contraseña de esa app.'
    feedback.warn(error.value)
  } finally {
    busy.value = false
  }
}

function pickExample(text) {
  feedback.haptic('success')
  if (text.startsWith('Vincular ')) {
    emit('done', { openAccount: true, app: text.replace(/^Vincular\s+/, '').toLowerCase() })
    return
  }
  emit('done', { example: text })
}
</script>

<template>
  <div class="onboard">
    <div class="sheet">
      <p class="kicker">Empezar · {{ step + 1 }} / 4</p>
      <Transition name="step" mode="out-in">
        <div :key="step" class="step">
          <template v-if="step === 0">
            <h2>{{ name ? `Hola, ${name}` : 'Hola' }}</h2>
            <p class="lead">
              Soy Gara. Te hablo de tú y actúo en tus apps. En un minuto dejamos permisos, un vínculo
              y tu primera acción.
            </p>
            <button type="button" class="primary" @click="next">Empezar</button>
            <button type="button" class="ghost" @click="skip">Saltar</button>
          </template>

          <template v-else-if="step === 1">
            <h2>Permisos útiles</h2>
            <p class="lead">
              Solo lo necesario. Puedes cambiarlo después en cuenta. El sistema no vuelve a preguntar
              si ya lo diste.
            </p>
            <div class="perm-list">
              <button
                type="button"
                class="perm"
                :data-on="prefs.locationOn || geo.status.value === 'granted'"
                :disabled="locBusy"
                @click="enableLocation"
              >
                <span>Ubicación</span>
                <span class="perm-meta">{{
                  prefs.locationOn || geo.status.value === 'granted' ? 'Lista' : 'Activar'
                }}</span>
              </button>
              <button
                type="button"
                class="perm"
                :data-on="prefs.micOn"
                :disabled="micBusy"
                @click="enableMic"
              >
                <span>Micrófono</span>
                <span class="perm-meta">{{ prefs.micOn ? 'Listo' : 'Activar' }}</span>
              </button>
            </div>
            <p v-if="error" class="error">{{ error }}</p>
            <button type="button" class="primary" @click="next">Continuar</button>
            <button type="button" class="ghost" @click="next">Ahora no</button>
          </template>

          <template v-else-if="step === 2">
            <h2>Vincula una app</h2>
            <p class="lead">
              {{
                linkedCount
                  ? `${linkedCount} conectada${linkedCount === 1 ? '' : 's'}. Con una basta para la primera victoria.`
                  : 'iGym, QueFalta o Mindra. Luego puedes añadir el resto.'
              }}
            </p>
            <ul class="apps">
              <li v-for="app in apps" :key="app.key">
                <button
                  type="button"
                  class="app-row"
                  :data-on="current?.key === app.key"
                  @click="selected = app.key; error = ''"
                >
                  <span>{{ app.label }}</span>
                  <span class="badge" :data-ok="isLinked(app.key)">
                    {{ isLinked(app.key) ? 'Vinculada' : 'Sin vincular' }}
                  </span>
                </button>
              </li>
            </ul>
            <form v-if="current" class="link-form" @submit.prevent="submitLink">
              <p class="hint">{{ current.hint }}</p>
              <label>
                {{ current.identifierLabel }}
                <input v-model="identifier" type="text" autocomplete="username" required />
              </label>
              <label>
                Contraseña de {{ current.label }}
                <input v-model="password" type="password" autocomplete="current-password" required />
              </label>
              <p v-if="error" class="error">{{ error }}</p>
              <button type="submit" class="primary" :disabled="busy">
                {{ isLinked(current.key) ? 'Volver a vincular' : 'Vincular' }}
              </button>
            </form>
            <button type="button" class="ghost" @click="next">
              {{ linkedCount ? 'Seguir' : 'Ahora no' }}
            </button>
          </template>

          <template v-else>
            <h2>Tu primera victoria</h2>
            <p class="lead">Elige una frase. Si sale bien, Gara ya está trabajando de verdad.</p>
            <div class="examples">
              <button
                v-for="ex in examples"
                :key="ex"
                type="button"
                class="chip"
                @click="pickExample(ex)"
              >
                {{ ex }}
              </button>
            </div>
            <button type="button" class="primary" @click="skip">Entrar al chat</button>
          </template>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.onboard {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
  padding: 1.25rem;
  background: color-mix(in srgb, var(--foam, #f0f7fb) 72%, transparent);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  animation: veil-in var(--dur-med, 0.4s) var(--ease-out, ease) both;
}
.sheet {
  width: min(440px, 100%);
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 1.5rem 1.35rem 1.25rem;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
  color: var(--ink);
  animation: sheet-in var(--dur-enter, 0.55s) var(--ease-spring, cubic-bezier(0.22, 1, 0.36, 1)) both;
}
.step {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}
.kicker {
  margin: 0;
  font-size: 0.72rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--sea-deep);
}
h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.7rem;
  font-weight: 600;
}
.lead {
  margin: 0;
  color: var(--ink-soft);
  line-height: 1.45;
}
.perm-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.perm {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: var(--radius-card);
  padding: 0.78rem 0.9rem;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  transition:
    transform var(--dur-fast) var(--ease-press),
    border-color var(--dur-fast),
    background var(--dur-fast);
}
.perm[data-on='true'] {
  border-color: color-mix(in srgb, var(--sea) 55%, var(--line));
  background: var(--sea-soft);
}
.perm:active:not(:disabled) {
  transform: scale(var(--press-scale, 0.97));
}
.perm-meta {
  font-size: 0.78rem;
  color: var(--mist);
  font-weight: 650;
}
.perm[data-on='true'] .perm-meta {
  color: var(--sea-deep);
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
  border: 1px solid var(--line);
  background: transparent;
  color: inherit;
  border-radius: 0.85rem;
  padding: 0.65rem 0.8rem;
  cursor: pointer;
  font-weight: 700;
  transition: transform 0.18s ease, border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
}
.app-row[data-on='true'] {
  border-color: var(--sea);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--sea) 25%, transparent);
}
.badge {
  font-size: 0.72rem;
  color: var(--mist);
}
.badge[data-ok='true'] {
  color: var(--sea-deep);
}
.link-form {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}
.hint {
  margin: 0;
  font-size: 0.82rem;
  color: var(--mist);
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
  border-radius: 0.75rem;
  padding: 0.65rem 0.75rem;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
}
.error {
  margin: 0;
  color: #c4554a;
  font-size: 0.86rem;
  font-weight: 650;
}
.examples {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.chip {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: var(--radius-btn);
  padding: 0.55rem 0.85rem;
  font: inherit;
  font-weight: 650;
  cursor: pointer;
}
.primary,
.ghost {
  border: 0;
  border-radius: var(--radius-btn);
  padding: 0.75rem 1rem;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.primary {
  color: #fff;
  background: var(--sea-deep);
}
.ghost {
  color: var(--ink-soft);
  background: transparent;
}
.step-enter-active,
.step-leave-active {
  transition:
    opacity 0.3s ease,
    transform 0.48s cubic-bezier(0.22, 1.25, 0.36, 1),
    filter 0.3s ease;
}
.step-enter-from,
.step-leave-to {
  opacity: 0;
  transform: scale(0.86);
  filter: blur(4px);
}
@keyframes veil-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes sheet-in {
  from {
    opacity: 0;
    transform: translateY(18px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .onboard,
  .sheet,
  .step-enter-active,
  .step-leave-active {
    animation: none;
    transition: opacity 0.15s ease;
  }
}
</style>
