<script setup>
import { computed, nextTick, ref } from 'vue'
import { useAuth } from '../composables/useAuth.js'

const emit = defineEmits(['done'])
const auth = useAuth()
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

const lead = computed(() =>
  mode.value === 'register'
    ? 'Crea tu cuenta de Gara. Luego vinculas Mindra, iGym y el resto, aunque usen otra contraseña.'
    : 'Entra con tu cuenta de Gara. Después podrás vincular Mindra, iGym y el resto, aunque usen otra contraseña.',
)

async function submit() {
  error.value = ''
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
      <p class="kicker">Conectada</p>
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
    </form>
    </div>
  </div>
</template>

<style scoped>
.gate {
  position: relative;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 1.5rem;
  color: #2d3f4d;
  animation: gate-in 0.7s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.fx {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: linear-gradient(165deg, #f2f8fc 0%, #e8f3fa 45%, #f5f9fc 100%);
}
.wash {
  position: absolute;
  border-radius: 50%;
  filter: blur(72px);
  opacity: 0.55;
  animation: drift 18s ease-in-out infinite alternate;
  will-change: transform;
}
.wash-a {
  width: 48vmax;
  height: 48vmax;
  left: -18%;
  top: -10%;
  background: rgba(107, 176, 214, 0.32);
}
.wash-b {
  width: 36vmax;
  height: 36vmax;
  right: -12%;
  top: 18%;
  background: rgba(150, 200, 230, 0.36);
  animation-delay: -7s;
}
.wash-c {
  width: 28vmax;
  height: 28vmax;
  left: 35%;
  bottom: -14%;
  background: rgba(190, 220, 240, 0.45);
  animation-delay: -3s;
}
.stage {
  position: relative;
  z-index: 1;
  width: min(420px, 100%);
}
.stage[data-shake='true'] {
  animation: shake 0.48s ease;
}
.stage[data-pulse='true'] {
  animation: card-pulse 0.42s cubic-bezier(0.22, 1, 0.36, 1);
}
.card {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1.6rem 1.45rem 1.35rem;
  border-radius: 1.35rem;
  background: rgba(255, 255, 255, 0.88);
  border: 1px solid rgba(74, 150, 192, 0.16);
  box-shadow: 0 16px 40px rgba(74, 150, 192, 0.12);
  backdrop-filter: blur(18px);
  animation: card-in 0.85s cubic-bezier(0.22, 1, 0.36, 1) 0.08s both;
  transition: box-shadow 0.35s ease;
}
.card[data-busy='true'] {
  box-shadow: 0 18px 44px rgba(74, 150, 192, 0.2);
}
.kicker {
  margin: 0;
  font-size: 0.72rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #4a96c0;
  animation: rise 0.7s cubic-bezier(0.22, 1, 0.36, 1) 0.18s both;
}
h1 {
  margin: 0;
  font-family: Fraunces, Georgia, serif;
  font-size: 2.4rem;
  font-weight: 600;
  animation: rise 0.75s cubic-bezier(0.22, 1, 0.36, 1) 0.26s both;
}
.lead {
  margin: 0 0 0.4rem;
  color: #5a7080;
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
  color: #5a7080;
}
input {
  border: 1px solid rgba(74, 150, 192, 0.22);
  border-radius: 0.85rem;
  padding: 0.75rem 0.85rem;
  font: inherit;
  color: #2d3f4d;
  background: #fff;
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
  -webkit-tap-highlight-color: transparent;
}
input:focus {
  outline: none;
  border-color: #6bb0d6;
  box-shadow: 0 0 0 4px rgba(107, 176, 214, 0.22);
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
  background: #4a96c0;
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
  background: #3e86ae;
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
  color: #7a93a3;
  font-size: 0.88rem;
  min-height: 1.4em;
}
.switch button {
  border: 0;
  background: none;
  color: #4a96c0;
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
  color: #2d3f4d;
}
.switch button:disabled {
  opacity: 0.5;
}

@media (hover: hover) and (pointer: fine) {
  input:hover {
    border-color: rgba(74, 150, 192, 0.4);
  }
  .submit:hover:not(:disabled) {
    background: #6bb0d6;
    transform: translateY(-1px);
    box-shadow: 0 10px 22px rgba(74, 150, 192, 0.28);
  }
  .switch button:hover:not(:disabled) {
    color: #2d3f4d;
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
    transform: translateY(22px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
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
  .kicker,
  h1,
  .wash,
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
