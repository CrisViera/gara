<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { fetchMediaCapabilities } from '../api/gara.js'

const props = defineProps({
  fileName: { type: String, default: '' },
  isImage: { type: Boolean, default: false },
  attachIntent: { type: String, default: 'convert' },
  targetFormat: { type: String, default: '' },
})

const emit = defineEmits(['update:attachIntent', 'update:targetFormat'])

const caps = ref(null)

onMounted(async () => {
  try {
    caps.value = await fetchMediaCapabilities()
  } catch {
    caps.value = null
  }
})

const formatOptions = computed(() => {
  if (!props.isImage && props.attachIntent === 'food') return []
  const presets = caps.value?.presets || {
    audio: ['mp3', 'm4a', 'aac'],
    image: ['png', 'webp', 'jpg'],
    document: ['pdf', 'docx'],
  }
  if (props.isImage || props.attachIntent === 'convert') {
    return [...new Set([...presets.image, ...presets.audio, ...presets.document])]
  }
  return [...new Set([...presets.audio, ...presets.document])]
})

function pickFormat(fmt) {
  emit('update:targetFormat', fmt === props.targetFormat ? '' : fmt)
}

function setIntent(intent) {
  emit('update:attachIntent', intent)
}
</script>

<template>
  <div v-if="fileName" class="media-bar">
    <div class="intent-row">
      <span class="label">Usar para</span>
      <div class="intent-btns">
        <button
          type="button"
          class="intent-btn"
          :data-on="attachIntent === 'food' && isImage"
          :disabled="!isImage"
          @click="setIntent('food')"
        >
          Comida (iGym)
        </button>
        <button
          type="button"
          class="intent-btn"
          :data-on="attachIntent === 'convert'"
          @click="setIntent('convert')"
        >
          Convertir
        </button>
      </div>
    </div>
    <div v-if="attachIntent === 'convert'" class="format-row">
      <span class="label">Formato</span>
      <div class="format-chips">
        <button
          v-for="fmt in formatOptions"
          :key="fmt"
          type="button"
          class="fmt-chip"
          :data-on="targetFormat === fmt"
          @click="pickFormat(fmt)"
        >
          {{ fmt }}
        </button>
      </div>
    </div>
    <p v-if="attachIntent === 'convert' && targetFormat" class="summary">
      {{ fileName }} → <strong>{{ targetFormat.toUpperCase() }}</strong> · Media Tools
    </p>
  </div>
</template>

<style scoped>
.media-bar {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.15rem 0.1rem 0.35rem;
  animation: bar-in 0.32s cubic-bezier(0.22, 1.35, 0.36, 1) both;
}
.label {
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--mist);
}
.intent-row,
.format-row {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.intent-btns,
.format-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.intent-btn,
.fmt-chip {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink-soft);
  border-radius: 999px;
  padding: 0.35rem 0.7rem;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.15s ease, border-color 0.15s ease, background 0.15s ease;
}
.intent-btn[data-on='true'],
.fmt-chip[data-on='true'] {
  border-color: var(--sea-deep);
  background: var(--sea-soft);
  color: var(--ink);
}
.intent-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.summary {
  margin: 0;
  font-size: 0.8rem;
  color: var(--ink-soft);
}
@keyframes bar-in {
  from {
    opacity: 0;
    transform: scale(0.2);
    clip-path: circle(0% at 50% 100%);
    filter: blur(5px);
  }
  to {
    opacity: 1;
    transform: scale(1);
    clip-path: circle(160% at 50% 100%);
    filter: none;
  }
}
</style>
