<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth.js'
import { useTheme } from '../composables/useTheme.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  focusApp: { type: String, default: '' },
  status: { type: Object, default: () => ({ ok: false, label: '' }) },
  ttsEnabled: { type: Boolean, default: true },
  memory: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['close', 'toggle-tts', 'save-memory'])
const auth = useAuth()
const { user, links, catalog } = auth
const { isDark, toggle: toggleTheme } = useTheme()

const selected = ref('')
const identifier = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

const apps = computed(() => catalog.value || [])
const current = computed(() => apps.value.find((a) => a.key === selected.value) || null)

watch(
  () => [props.open, props.focusApp, apps.value.length],
  async () => {
    if (!props.open) return
    selected.value = props.focusApp || apps.value[0]?.key || ''
    identifier.value = ''
    password.value = ''
    error.value = ''
    await nextTick()
    document.querySelector('.overlay .link-form input')?.focus()
  },
)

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

watch(
  () => props.memory,
  (mem) => {
    breakfast.value = mem?.typicalBreakfast || ''
    routineName.value = mem?.routineName || ''
    notes.value = mem?.notes || ''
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
      m.notes,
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

function savePrefs() {
  emit('save-memory', {
    typicalBreakfast: breakfast.value.trim(),
    routineName: routineName.value.trim(),
    notes: notes.value.trim(),
  })
}

function wipeMemory() {
  emit('save-memory', { wipe: true })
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
    <aside class="panel">
      <header>
        <div>
          <p class="kicker">Cuenta Gara</p>
          <h2>{{ user?.name || 'Tu cuenta' }}</h2>
          <p class="email">{{ user?.email }}</p>
          <p v-if="status?.label" class="health" :data-ok="status.ok">{{ status.label }}</p>
        </div>
        <button type="button" class="icon" aria-label="Cerrar" @click="$emit('close')">✕</button>
      </header>

      <div class="prefs">
        <button type="button" class="pref" :data-on="isDark" @click="toggleTheme()">
          <span>{{ isDark ? 'Tema oscuro' : 'Tema claro' }}</span>
          <span class="pref-state">{{ isDark ? 'Oscuro' : 'Claro' }}</span>
        </button>
        <button type="button" class="pref" :data-on="ttsEnabled" @click="$emit('toggle-tts')">
          <span>Gara lee las respuestas</span>
          <span class="pref-state">{{ ttsEnabled ? 'On' : 'Off' }}</span>
        </button>
      </div>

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
        <div class="actions">
          <button type="button" class="primary" @click="savePrefs">Guardar recuerdos</button>
          <button v-if="hasMemory" type="button" class="ghost" @click="wipeMemory">Borrar memoria</button>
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
          <input v-model="identifier" type="text" autocomplete="username" required />
        </label>
        <label>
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
  background: color-mix(in srgb, var(--surface) 96%, transparent);
  border-left: 1px solid var(--line);
  color: var(--ink);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  transition: transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
}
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
  gap: 0.35rem;
}
.pref {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: 0.9rem;
  padding: 0.7rem 0.8rem;
  cursor: pointer;
  font-weight: 700;
  text-align: left;
}
.pref[data-on='true'] {
  border-color: var(--sea);
  background: var(--sea-soft);
}
.pref-state {
  font-size: 0.72rem;
  color: var(--mist);
}
.pref[data-on='true'] .pref-state {
  color: var(--sea-deep);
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
  gap: 0.45rem;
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
  transition: opacity 0.32s ease;
}
.account-enter-active .panel,
.account-leave-active .panel {
  transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1);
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
  transition: opacity 0.28s ease, transform 0.28s ease;
}
.copy-enter-from,
.copy-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

@media (hover: hover) and (pointer: fine) {
  .icon:hover {
    background: var(--sea-soft);
  }
  .app-row:hover {
    background: #f2f8fc;
  }
  .primary:hover:not(:disabled) {
    background: #6bb0d6;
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
  .logout {
    transition: opacity 0.15s ease;
  }
  .account-enter-from .panel,
  .account-leave-to .panel,
  .copy-enter-from,
  .copy-leave-to {
    transform: none;
  }
}
</style>
