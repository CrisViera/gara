<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth.js'

const emit = defineEmits(['done'])
const auth = useAuth()
const { user, links, catalog } = auth

const step = ref(0)
const selected = ref('')
const identifier = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

const apps = computed(() => catalog.value || [])
const current = computed(() => apps.value.find((a) => a.key === selected.value) || apps.value[0] || null)
const linkedCount = computed(() => Object.keys(links.value || {}).length)
const name = computed(() => String(user.value?.name || '').split(/\s+/)[0] || '')

const examples = [
  'Hoy me encuentro triste',
  '¿Qué he comido hoy?',
  'Falta leche y pan',
]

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
    if (step.value !== 1) return
    await nextTick()
    document.querySelector('.onboard .link-form input')?.focus()
  },
)

function isLinked(key) {
  return Boolean(links.value?.[key])
}

function skip() {
  emit('done')
}

function next() {
  error.value = ''
  if (step.value < 2) step.value += 1
  else emit('done')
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
  } catch (err) {
    error.value = err.message || 'No se pudo vincular. Revisa usuario y contraseña de esa app.'
  } finally {
    busy.value = false
  }
}

function pickExample(text) {
  emit('done', { example: text })
}
</script>

<template>
  <div class="onboard">
    <div class="sheet">
      <p class="kicker">Empezar</p>
      <Transition name="step" mode="out-in">
        <div :key="step" class="step">
          <template v-if="step === 0">
            <h2>{{ name ? `Hola, ${name}` : 'Hola' }}</h2>
            <p class="lead">
              Soy Gara. Hablo contigo y actúo en Mindra, iGym, QueFalta y el resto.
              Cada app tiene su propia cuenta: las vinculas cuando quieras.
            </p>
            <button type="button" class="primary" @click="next">Continuar</button>
            <button type="button" class="ghost" @click="skip">Saltar</button>
          </template>

          <template v-else-if="step === 1">
            <h2>Vincula tus apps</h2>
            <p class="lead">
              {{ linkedCount ? `${linkedCount} ya conectada${linkedCount === 1 ? '' : 's'}.` : 'Ninguna todavía.' }}
              Puedes hacerlo ahora o más tarde desde cuenta.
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
            <h2>Prueba a decirme</h2>
            <p class="lead">Elige una frase o escribe la tuya en el chat.</p>
            <div class="examples">
              <button v-for="ex in examples" :key="ex" type="button" class="chip" @click="pickExample(ex)">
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
  transition: color 0.2s ease;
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
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}
input:focus {
  outline: none;
  border-color: var(--sea);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--sea) 22%, transparent);
  transform: translateY(-1px);
}
.error {
  margin: 0;
  color: #c4554a;
  font-size: 0.85rem;
}
.primary,
.ghost {
  border: 0;
  border-radius: 999px;
  padding: 0.75rem 1rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.18s ease, background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;
}
.primary {
  background: var(--sea-deep);
  color: #fff;
}
.primary:active:not(:disabled) {
  transform: scale(0.97);
}
.ghost {
  background: none;
  color: var(--mist);
}
.ghost:active {
  transform: scale(0.97);
  color: var(--ink);
}
.examples {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}
.chip {
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--sea-soft, #e5f3fb) 70%, white);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.45rem 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.18s ease, background 0.18s ease, border-color 0.18s ease;
}
.chip:active {
  transform: scale(0.96);
}

.step-enter-active,
.step-leave-active {
  transition: opacity 0.28s ease, transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
}
.step-enter-from {
  opacity: 0;
  transform: translateX(12px);
}
.step-leave-to {
  opacity: 0;
  transform: translateX(-12px);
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
    transform: translateY(16px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (hover: hover) and (pointer: fine) {
  .app-row:hover {
    background: color-mix(in srgb, var(--sea-soft) 55%, transparent);
  }
  .primary:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 10px 22px color-mix(in srgb, var(--sea-deep) 28%, transparent);
  }
  .ghost:hover {
    color: var(--ink);
  }
  .chip:hover {
    transform: translateY(-1px);
    border-color: var(--sea);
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
  .step-enter-from,
  .step-leave-to,
  .sheet {
    transform: none;
  }
}
</style>
