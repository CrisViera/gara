<script setup>
import { ref } from 'vue'
import MediaAttachBar from '../MediaAttachBar.vue'

defineProps({
  dropActive: { type: Boolean, default: false },
  queued: { type: Number, default: 0 },
  voiceError: { type: String, default: '' },
  voiceHudOpen: { type: Boolean, default: false },
  pendingFile: { type: Object, default: null },
  pendingImage: { type: Object, default: null },
  attachIntent: { type: String, default: 'convert' },
  targetFormat: { type: String, default: '' },
  attachOpen: { type: Boolean, default: false },
  input: { type: String, default: '' },
  listening: { type: Boolean, default: false },
  voiceMode: { type: Boolean, default: false },
  sending: { type: Boolean, default: false },
  speaking: { type: Boolean, default: false },
  chatMood: { type: String, default: 'idle' },
  canSend: { type: Boolean, default: false },
  voiceCaps: { type: Object, default: () => ({ stt: false, supported: false }) },
})

const emit = defineEmits([
  'flush-outbox',
  'clear-file',
  'clear-photo',
  'update:attachIntent',
  'update:targetFormat',
  'submit',
  'pick-photo',
  'pick-file',
  'toggle-attach',
  'keep-focus',
  'mic',
  'toggle-voice',
  'update:input',
  'focus',
  'blur',
  'resize',
  'keydown',
])

const photoInputEl = ref(null)
const cameraInputEl = ref(null)
const fileInputEl = ref(null)
const inputEl = ref(null)
const sendBtnEl = ref(null)

defineExpose({
  get inputEl() {
    return inputEl.value
  },
  get sendBtnEl() {
    return sendBtnEl.value
  },
  get photoInputEl() {
    return photoInputEl.value
  },
  get cameraInputEl() {
    return cameraInputEl.value
  },
  get fileInputEl() {
    return fileInputEl.value
  },
})
</script>

<template>
  <div class="composer-dock" :data-drop-active="dropActive">
    <p v-if="queued" class="queue-banner">
      {{
        queued === 1
          ? '1 mensaje guardado sin red.'
          : `${queued} mensajes guardados sin red.`
      }}
      <button type="button" class="stop-link" @click="emit('flush-outbox')">Enviar ahora</button>
    </p>
    <p v-if="voiceError && !voiceHudOpen" class="voice-error">{{ voiceError }}</p>
    <Transition name="attach">
      <div v-if="pendingFile" key="file" class="photo-preview file-preview">
        <div class="file-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22">
            <path
              fill="currentColor"
              d="M16.5 6v11.5a4 4 0 1 1-8 0V5a2.5 2.5 0 0 1 5 0v10.5a1 1 0 1 1-2 0V6H10v9.5a2.5 2.5 0 0 0 5 0V5a4 4 0 0 0-8 0v12.5a6 6 0 0 0 12 0V6h-2.5z"
            />
          </svg>
        </div>
        <div class="photo-meta">
          <p>{{ pendingFile.name }}</p>
          <button type="button" class="photo-clear" @click="emit('clear-file')">Quitar</button>
        </div>
      </div>
      <div v-else-if="pendingImage" key="photo" class="photo-preview">
        <img :src="pendingImage.dataUrl" alt="Foto para iGym" />
        <div class="photo-meta">
          <p>Foto para iGym</p>
          <button type="button" class="photo-clear" @click="emit('clear-photo')">Quitar</button>
        </div>
      </div>
    </Transition>
    <MediaAttachBar
      v-if="pendingFile || pendingImage"
      :file-name="pendingFile?.name || pendingImage?.name || 'Archivo'"
      :is-image="Boolean(pendingImage || pendingFile?.mime?.startsWith('image/'))"
      :attach-intent="attachIntent"
      :target-format="targetFormat"
      @update:attach-intent="emit('update:attachIntent', $event)"
      @update:target-format="emit('update:targetFormat', $event)"
    />
    <form
      class="composer"
      :data-speaking="speaking"
      :data-mood="chatMood"
      @submit.prevent="emit('submit')"
    >
      <input
        ref="photoInputEl"
        class="sr-only"
        type="file"
        accept="image/*"
        @change="emit('pick-photo', $event)"
      />
      <input
        ref="cameraInputEl"
        class="sr-only"
        type="file"
        accept="image/*"
        capture="environment"
        @change="emit('pick-photo', $event)"
      />
      <input
        ref="fileInputEl"
        class="sr-only"
        type="file"
        accept="audio/*,video/*,image/*,.pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.mp3,.mp4,.mov,.mkv,.wav,.flac"
        @change="emit('pick-file', $event)"
      />
      <div class="attach-wrap">
        <Transition name="fan">
          <div v-if="attachOpen" class="attach-fan" role="menu">
            <button
              type="button"
              role="menuitem"
              class="action-btn attach-opt"
              style="--i: 2"
              aria-label="Archivo para convertir"
              title="Convertir archivo"
              @pointerdown="emit('keep-focus')"
              @click="fileInputEl?.click(); emit('toggle-attach', false)"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm-1 2 5 5h-5V4zM8 13h8v2H8v-2zm0 4h5v2H8v-2z"
                />
              </svg>
            </button>
            <button
              type="button"
              role="menuitem"
              class="action-btn attach-opt"
              style="--i: 1"
              aria-label="Cámara"
              title="Cámara"
              @pointerdown="emit('keep-focus')"
              @click="cameraInputEl?.click(); emit('toggle-attach', false)"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M9 3 7.17 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.17L15 3H9zm3 15a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-2a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"
                />
              </svg>
            </button>
            <button
              type="button"
              role="menuitem"
              class="action-btn attach-opt gallery"
              style="--i: 0"
              aria-label="Galería"
              title="Galería"
              @pointerdown="emit('keep-focus')"
              @click="photoInputEl?.click(); emit('toggle-attach', false)"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1 16 4.2-5.4 2.6 3.2 3.5-4.6L19 19H6zm2.5-9.5A1.75 1.75 0 1 0 8.5 6a1.75 1.75 0 0 0 0 3.5z"
                />
              </svg>
            </button>
          </div>
        </Transition>
        <button
          type="button"
          class="action-btn attach"
          :disabled="sending"
          aria-label="Añadir adjunto"
          title="Añadir adjunto"
          :data-on="attachOpen"
          :aria-expanded="attachOpen"
          @pointerdown="emit('keep-focus')"
          @click="emit('toggle-attach')"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path fill="currentColor" d="M11 11V5h2v6h6v2h-6v6h-2v-6H5v-2z" />
          </svg>
        </button>
      </div>
      <label class="sr-only" for="gara-input">Mensaje</label>
      <textarea
        id="gara-input"
        ref="inputEl"
        :value="input"
        rows="1"
        :placeholder="
          listening
            ? 'Te escucho…'
            : voiceMode
              ? 'Habla o escribe…'
              : pendingFile
                ? 'Di el formato (mp3, pdf, webp…)…'
                : pendingImage
                  ? 'Añade un detalle o envía la foto…'
                  : 'Pregunta a Gara…'
        "
        @keydown="emit('keydown', $event)"
        @focus="emit('focus')"
        @blur="emit('blur', $event)"
        @input="emit('update:input', ($event.target).value); emit('resize')"
      />
      <div class="composer-actions">
        <button
          type="button"
          class="action-btn mic"
          :data-on="listening || voiceMode"
          :disabled="!voiceCaps.stt || sending"
          :aria-label="speaking ? 'Callar' : listening ? 'Parar micrófono' : 'Dictar'"
          @pointerdown="emit('keep-focus')"
          @click="emit('mic')"
        >
          <span class="mic-pulse" aria-hidden="true" />
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2z"
            />
          </svg>
        </button>
        <button
          v-if="canSend"
          ref="sendBtnEl"
          class="action-btn send"
          type="submit"
          aria-label="Enviar"
          @pointerdown="emit('keep-focus')"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path fill="currentColor" d="M3.4 20.6 21 12 3.4 3.4l.1 6.8L14 12 3.5 13.8z" />
          </svg>
        </button>
        <button
          v-else
          type="button"
          class="action-btn live"
          :data-on="voiceMode"
          :disabled="!voiceCaps.supported || sending"
          :aria-pressed="voiceMode"
          :aria-label="voiceMode ? 'Salir del modo voz' : 'Modo voz manos libres'"
          :title="voiceMode ? 'Salir del modo voz' : 'Modo voz manos libres'"
          @pointerdown="emit('keep-focus')"
          @click="emit('toggle-voice')"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path fill="currentColor" d="M7 16v-2h2v2H7zm4 0v-4h2v4h-2zm4 0V8h2v8h-2z" />
          </svg>
        </button>
      </div>
    </form>
  </div>
</template>
