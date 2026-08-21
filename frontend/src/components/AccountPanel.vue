<script setup>
import { computed, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  focusApp: { type: String, default: '' },
})

const emit = defineEmits(['close'])
const auth = useAuth()
const { user, links, catalog } = auth

const selected = ref('')
const identifier = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

const apps = computed(() => catalog.value || [])
const current = computed(() => apps.value.find((a) => a.key === selected.value) || null)

watch(
  () => [props.open, props.focusApp, apps.value.length],
  () => {
    if (!props.open) return
    selected.value = props.focusApp || apps.value[0]?.key || ''
    identifier.value = ''
    password.value = ''
    error.value = ''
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
    error.value = err.message || 'No se pudo vincular'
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
        </div>
        <button type="button" class="icon" aria-label="Cerrar" @click="$emit('close')">✕</button>
      </header>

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
  background: rgba(255, 255, 255, 0.96);
  border-left: 1px solid rgba(74, 150, 192, 0.16);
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
  color: #7a93a3;
}
h2 {
  margin: 0.15rem 0 0;
  font-family: Fraunces, Georgia, serif;
  font-size: 1.45rem;
}
.email {
  margin: 0.15rem 0 0;
  color: #5a7080;
  font-size: 0.88rem;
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
  border: 1px solid rgba(74, 150, 192, 0.16);
  background: #fff;
  cursor: pointer;
}
.icon:active {
  transform: scale(0.94);
  background: #e5f3fb;
}
.help {
  margin: 0;
  color: #5a7080;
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
  border: 1px solid rgba(74, 150, 192, 0.16);
  background: #fff;
  border-radius: 0.9rem;
  padding: 0.7rem 0.8rem;
  cursor: pointer;
  font-weight: 700;
  color: #2d3f4d;
}
.app-row[data-on='true'] {
  border-color: rgba(74, 150, 192, 0.45);
  background: #e5f3fb;
}
.app-row:active {
  transform: scale(0.98);
}
.badge {
  font-size: 0.72rem;
  font-weight: 700;
  color: #7a93a3;
  transition: color 0.2s ease;
}
.badge[data-ok='true'] {
  color: #2f7d57;
}
.hint,
.linked-as {
  margin: 0;
  font-size: 0.85rem;
  color: #5a7080;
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
  color: #5a7080;
}
input {
  border: 1px solid rgba(74, 150, 192, 0.22);
  border-radius: 0.85rem;
  padding: 0.7rem 0.8rem;
  font: inherit;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
input:focus {
  outline: none;
  border-color: #6bb0d6;
  box-shadow: 0 0 0 4px rgba(107, 176, 214, 0.22);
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
  background: #4a96c0;
}
.primary:active:not(:disabled) {
  transform: scale(0.97);
  background: #3e86ae;
}
.ghost {
  border: 1px solid rgba(74, 150, 192, 0.22);
  background: #fff;
  padding: 0.72rem 0.9rem;
  color: #2d3f4d;
}
.ghost:active:not(:disabled) {
  transform: scale(0.97);
  background: #e5f3fb;
}
.logout {
  margin-top: auto;
  border: 1px solid rgba(74, 150, 192, 0.22);
  background: #fff;
  padding: 0.7rem;
  color: #5a7080;
}
.logout:active {
  transform: scale(0.98);
  background: #e5f3fb;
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
    background: #e5f3fb;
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
