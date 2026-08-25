<script setup>
import { computed, nextTick, ref } from 'vue'
import { useAuth } from '../composables/useAuth.js'
import { useTheme } from '../composables/useTheme.js'

const emit = defineEmits(['done', 'open-legal'])
const auth = useAuth()
const { isDark, toggle: toggleTheme } = useTheme()
const mode = ref('login')
const error = ref('')
const busy = ref(false)
const shake = ref(false)
const pulse = ref(false)
const form = ref({
  name: '',
  email: '',
  password: '',
})
const acceptedPrivacy = ref(false)

const lead = computed(() =>
  mode.value === 'register'
    ? 'Crea tu cuenta de Gara. Luego vinculas Mindra, iGym y el resto, aunque usen otra contraseña.'
    : 'Entra con tu cuenta de Gara. Después podrás vincular Mindra, iGym y el resto, aunque usen otra contraseña.',
)

async function submit() {
  error.value = ''
  if (mode.value === 'register' && !acceptedPrivacy.value) {
    error.value = 'Para crear la cuenta, acepta la política de privacidad.'
    shake.value = false
    await nextTick()
    shake.value = true
    return
  }
  busy.value = true
  try {
    if (mode.value === 'register') {
      await auth.register({
        name: form.value.name,
        email: form.value.email,
        password: form.value.password,
      })
    } else {
      await auth.login({
        email: form.value.email,
        password: form.value.password,
      })
    }
    emit('done')
  } catch (err) {
    error.value = err.message || 'No se pudo entrar'
    shake.value = false
    await nextTick()
    shake.value = true
  } finally {
    busy.value = false
  }
}

function switchMode(next) {
  if (busy.value || next === mode.value) return
  mode.value = next
  error.value = ''
  acceptedPrivacy.value = false
  shake.value = false
  pulse.value = false
  requestAnimationFrame(() => {
    pulse.value = true
  })
}

function onStageAnimEnd(e) {
  if (e.animationName === 'shake') shake.value = false
  if (e.animationName === 'card-pulse') pulse.value = false
}
</script>

<template>
  <div class="gate">
    <div class="fx" aria-hidden="true">
      <div class="wash wash-a" />
      <div class="wash wash-b" />
      <div class="wash wash-c" />
    </div>
    <button
      type="button"
      class="theme-toggle"
      :data-on="isDark"
      :aria-pressed="isDark"
      :title="isDark ? 'Modo claro' : 'Modo oscuro'"
      @click="toggleTheme()"
    >
      {{ isDark ? '☾' : '☀' }}
    </button>
    <div
      class="stage"
      :data-shake="shake"
      :data-pulse="pulse"
      @animationend="onStageAnimEnd"
    >
    <form
      class="card"
      :data-mode="mode"
      :data-busy="busy"
      @submit.prevent="submit"
    >
      <h1>Gara</h1>
      <Transition name="copy" mode="out-in">
        <p :key="mode" class="lead">{{ lead }}</p>
      </Transition>

      <div class="fields">
        <Transition name="field">
          <label v-if="mode === 'register'" key="name">
            Nombre
            <input v-model="form.name" type="text" autocomplete="name" required minlength="2" />
          </label>
        </Transition>
        <label>
          Email
          <input v-model="form.email" type="email" autocomplete="email" required />
        </label>
        <label>
          Contraseña
          <input
            v-model="form.password"
            type="password"
            :autocomplete="mode === 'register' ? 'new-password' : 'current-password'"
            required
            minlength="8"
          />
        </label>
      </div>

      <label v-if="mode === 'register'" class="legal-check">
        <input v-model="acceptedPrivacy" type="checkbox" />
        <span>He leído y acepto la política de privacidad y de cookies (LOPD / RGPD).</span>
      </label>

      <Transition name="copy">
        <p v-if="error" class="error">{{ error }}</p>
      </Transition>

      <button type="submit" class="submit" :disabled="busy">
        <Transition name="copy" mode="out-in">
          <span :key="mode" class="submit-label">
            {{ mode === 'register' ? 'Crear cuenta' : 'Entrar' }}
          </span>
        </Transition>
        <span v-if="busy" class="dots" aria-hidden="true"><i /><i /><i /></span>
      </button>

      <p class="switch">
        <Transition name="copy" mode="out-in">
          <span :key="mode">
            <template v-if="mode === 'login'">
              ¿Aún no tienes cuenta?
              <button type="button" :disabled="busy" @click="switchMode('register')">Regístrate</button>
            </template>
            <template v-else>
              ¿Ya tienes cuenta?
              <button type="button" :disabled="busy" @click="switchMode('login')">Entra</button>
            </template>
          </span>
        </Transition>
      </p>
      <p class="legal-foot">
        <button type="button" class="linkish" @click="$emit('open-legal', 'privacy')">Privacidad</button>
        ·
        <button type="button" class="linkish" @click="$emit('open-legal', 'cookies')">Cookies</button>
      </p>
    </form>
    </div>
  </div>
</template>

<style scoped>
.gate {
  position: relative;
  min-height: 100%;
  display: grid;
  place-items: center;
  padding: 1.5rem;
  color: var(--ink);
  animation: gate-in var(--dur-slow, 0.7s) var(--ease-spring, cubic-bezier(0.22, 1, 0.36, 1)) both;
}
.fx {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: var(--app-wash);
}
.wash {
  position: absolute;
  border-radius: 50%;
  filter: blur(72px);
  opacity: 0.55;
  animation: drift 18s ease-in-out infinite alternate;
  will-change: transform;
}
.theme-toggle {
  position: fixed;
  top: max(1rem, env(safe-area-inset-top, 0px));
  right: max(1rem, env(safe-area-inset-right, 0px));
  z-index: 2;
  width: 2.6rem;
  height: 2.6rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-btn);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  color: var(--ink);
  cursor: pointer;
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  box-shadow: var(--shadow);
}
.theme-toggle:active {
  transform: scale(0.94);
}
.wash-a {
  width: 48vmax;
  height: 48vmax;
  left: -18%;
  top: -10%;
  background: color-mix(in srgb, var(--sea) 32%, transparent);
}
.wash-b {
  width: 36vmax;
  height: 36vmax;
  right: -12%;
  top: 18%;
  background: color-mix(in srgb, var(--sea-deep) 28%, transparent);
  animation-delay: -7s;
}
.wash-c {
  width: 28vmax;
  height: 28vmax;
  left: 35%;
  bottom: -14%;
  background: color-mix(in srgb, var(--sky) 55%, transparent);
  animation-delay: -3s;
}
.stage {
  position: relative;
  z-index: 1;
  width: min(420px, 100%);
}
.stage[data-shake='true'] {
  animation: shake var(--dur-slow, 0.48s) var(--ease-press, ease);
}
.stage[data-pulse='true'] {
  animation: card-pulse var(--dur-enter, 0.42s) var(--ease-spring, cubic-bezier(0.22, 1, 0.36, 1));
}
.card {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1.6rem 1.45rem 1.35rem;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  border: 1px solid var(--bar-border);
  box-shadow: var(--shadow), var(--glass-shine);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  animation: card-in calc(var(--dur-slow, 0.48s) * 1.6) var(--ease-spring, cubic-bezier(0.22, 1, 0.36, 1)) 0.08s both;
  transition: box-shadow 0.35s ease;
}
.card[data-busy='true'] {
  box-shadow: 0 18px 44px rgba(74, 150, 192, 0.2);
}
h1 {
  margin: 0;
  font-family: var(--font-display), Fraunces, Georgia, serif;
  font-size: 2.4rem;
  font-weight: 600;
  color: var(--sea-deep);
  animation: rise calc(var(--dur-slow, 0.48s) * 1.4) var(--ease-spring, cubic-bezier(0.22, 1, 0.36, 1)) 0.26s both;
}
.lead {
  margin: 0 0 0.4rem;
  color: var(--ink-soft);
  line-height: 1.45;
  font-size: 0.95rem;
  min-height: 2.8em;
}
.fields {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  overflow: hidden;
}
label {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-soft);
}
input {
  border: 1px solid var(--line);
  border-radius: 0.85rem;
  padding: 0.75rem 0.85rem;
  font: inherit;
  color: var(--ink);
  background: var(--surface);
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
  -webkit-tap-highlight-color: transparent;
}
input:focus {
  outline: none;
  border-color: var(--sea);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--sea) 22%, transparent);
  transform: translateY(-1px);
}
.error {
  margin: 0;
  color: #b42318;
  font-size: 0.88rem;
}
.submit {
  position: relative;
  margin-top: 0.2rem;
  border: 0;
  border-radius: 999px;
  padding: 0.8rem 1rem;
  min-height: 2.85rem;
  font-weight: 700;
  color: #fff;
  background: var(--sea-deep);
  cursor: pointer;
  overflow: hidden;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: transform 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
}
.submit::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 20%, rgba(255, 255, 255, 0.28) 45%, transparent 70%);
  transform: translateX(-120%);
  animation: sheen 4.5s ease-in-out 1.2s infinite;
  pointer-events: none;
}
.submit:active:not(:disabled) {
  transform: scale(0.97);
  filter: brightness(0.92);
}
.submit:disabled {
  opacity: 0.72;
  cursor: wait;
}
.submit-label {
  display: inline-block;
}
.dots {
  display: inline-flex;
  gap: 0.22rem;
  margin-left: 0.45rem;
  vertical-align: middle;
}
.dots i {
  width: 0.38rem;
  height: 0.38rem;
  border-radius: 50%;
  background: #fff;
  animation: bounce 0.9s ease-in-out infinite;
}
.dots i:nth-child(2) {
  animation-delay: 0.12s;
}
.dots i:nth-child(3) {
  animation-delay: 0.24s;
}
.switch {
  margin: 0.2rem 0 0;
  text-align: center;
  color: var(--mist);
  font-size: 0.88rem;
  min-height: 1.4em;
}
.switch button {
  border: 0;
  background: none;
  color: var(--sea-deep);
  font-weight: 700;
  cursor: pointer;
  padding: 0.25rem 0.15rem;
  min-height: 2.4rem;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: color 0.18s ease, transform 0.18s ease;
}
.switch button:active:not(:disabled) {
  transform: scale(0.96);
  color: var(--ink);
}
.switch button:disabled {
  opacity: 0.5;
}
.legal-check {
  display: flex;
  gap: 0.55rem;
  align-items: flex-start;
  margin: 0.85rem 0 0;
  font-size: 0.82rem;
  line-height: 1.4;
  color: var(--ink-soft);
  cursor: pointer;
}
.legal-check input {
  margin-top: 0.2rem;
  width: auto;
  flex: none;
}
.legal-foot {
  margin: 0.85rem 0 0;
  text-align: center;
  font-size: 0.8rem;
  color: var(--ink-soft);
}
.linkish {
  border: 0;
  background: none;
  color: var(--sea-deep);
  font: inherit;
  font-weight: 700;
  padding: 0;
  cursor: pointer;
}

@media (hover: hover) and (pointer: fine) {
  input:hover {
    border-color: color-mix(in srgb, var(--sea) 40%, var(--line));
  }
  .theme-toggle:hover {
    border-color: var(--sea);
  }
  .submit:hover:not(:disabled) {
    background: var(--sea);
    transform: translateY(-1px);
    box-shadow: 0 10px 22px color-mix(in srgb, var(--sea-deep) 28%, transparent);
  }
  .switch button:hover:not(:disabled) {
    color: var(--ink);
  }
}

.copy-enter-active,
.copy-leave-active {
  transition: opacity 0.28s ease, transform 0.28s ease;
}
.copy-enter-from,
.copy-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

.field-enter-active,
.field-leave-active {
  overflow: hidden;
  transition:
    opacity 0.32s ease,
    transform 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    max-height 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    margin 0.36s ease;
}
.field-enter-from,
.field-leave-to {
  opacity: 0;
  max-height: 0;
  margin: 0;
  transform: translateY(-8px);
}
.field-enter-to,
.field-leave-from {
  max-height: 6rem;
}

@keyframes gate-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes card-in {
  from {
    opacity: 0;
    transform: scale(0.14);
    clip-path: circle(0% at 50% 60%);
    filter: blur(10px);
    border-radius: 999px;
  }
  to {
    opacity: 1;
    transform: scale(1);
    clip-path: circle(160% at 50% 60%);
    filter: none;
    border-radius: 1.4rem;
  }
}
@keyframes rise {
  from {
    opacity: 0;
    transform: scale(0.88);
    filter: blur(4px);
  }
  to {
    opacity: 1;
    transform: scale(1);
    filter: none;
  }
}
@keyframes drift {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(3%, -3%, 0) scale(1.05);
  }
}
@keyframes shake {
  0%,
  100% {
    transform: translateX(0);
  }
  20% {
    transform: translateX(-7px);
  }
  40% {
    transform: translateX(6px);
  }
  60% {
    transform: translateX(-4px);
  }
  80% {
    transform: translateX(3px);
  }
}
@keyframes sheen {
  0%,
  70% {
    transform: translateX(-120%);
  }
  100% {
    transform: translateX(120%);
  }
}
@keyframes bounce {
  0%,
  80%,
  100% {
    transform: translateY(0);
    opacity: 0.55;
  }
  40% {
    transform: translateY(-4px);
    opacity: 1;
  }
}

@keyframes card-pulse {
  0% {
    transform: scale(1);
  }
  45% {
    transform: scale(0.985);
  }
  100% {
    transform: scale(1);
  }
}

@media (max-width: 959px) {
  .gate {
    padding: max(1rem, env(safe-area-inset-top, 0px)) 1rem max(1rem, env(safe-area-inset-bottom, 0px));
    animation-duration: 0.55s;
  }
  .card {
    animation-duration: 0.7s;
    padding: 1.4rem 1.2rem 1.25rem;
  }
  .submit,
  input {
    min-height: 2.9rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .gate,
  .card,
  h1,
  .wash,
  .theme-toggle,
  .submit::after,
  .dots i,
  .stage[data-shake='true'],
  .stage[data-pulse='true'] {
    animation: none;
  }
  .card,
  .copy-enter-from,
  .copy-leave-to,
  .field-enter-from,
  .field-leave-to,
  input:focus,
  .submit:hover:not(:disabled),
  .submit:active:not(:disabled),
  .switch button:active:not(:disabled) {
    transform: none;
  }
  .copy-enter-active,
  .copy-leave-active,
  .field-enter-active,
  .field-leave-active {
    transition: opacity 0.15s ease;
  }
}
</style>
