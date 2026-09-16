<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import DataVisuals from './DataVisuals.vue'
import {
  downloadAuthedFile,
  fetchAuthedBlobUrl,
  isImageDownload,
} from '../lib/authedAsset.js'

const props = defineProps({
  card: { type: Object, default: null },
  undo: { type: Object, default: null },
  undoing: { type: Boolean, default: false },
  undone: { type: Boolean, default: false },
})

const emit = defineEmits(['undo', 'confirm', 'option', 'apply-checks', 'location', 'torrent-action'])

function torrentAction(action, t) {
  if (!t?.hash && !t?.name) return
  emit('torrent-action', {
    action,
    hash: t.hash || null,
    name: t.name || '',
  })
}

const checked = ref(new Set())
const previewSrc = ref('')
const previewError = ref(false)
const downloading = ref(false)
let previewObjectUrl = ''

watch(
  () => [props.card?.downloadUrl, props.card?.downloadMime, props.card?.downloadName],
  async () => {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl)
      previewObjectUrl = ''
    }
    previewSrc.value = ''
    previewError.value = false
    const card = props.card
    if (!card?.downloadUrl || !isImageDownload(card)) return
    try {
      previewObjectUrl = await fetchAuthedBlobUrl(card.downloadUrl)
      previewSrc.value = previewObjectUrl
    } catch {
      previewError.value = true
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl)
})

async function onDownloadClick(e) {
  e.preventDefault()
  if (!props.card?.downloadUrl || downloading.value) return
  downloading.value = true
  try {
    await downloadAuthedFile(props.card.downloadUrl, props.card.downloadName || 'archivo')
  } catch {
    previewError.value = true
  } finally {
    downloading.value = false
  }
}

function toggleCheck(key) {
  const next = new Set(checked.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  checked.value = next
}

function isChecked(key) {
  return checked.value.has(key)
}

const checkedList = computed(() => [...checked.value])

const expiryLabel = computed(() => {
  const ts = props.card?.expiresAt
  if (!ts) return ''
  return new Date(ts).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })
})

const sizeLabel = computed(() => {
  const card = props.card
  if (!card?.outputSize && !card?.sourceSize) return ''
  const fmt = (n) => {
    if (n == null) return '—'
    if (n < 1024) return `${n} B`
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
    return `${(n / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${fmt(card.sourceSize)} → ${fmt(card.outputSize)}`
})

function applyChecks() {
  if (!checkedList.value.length) return
  emit('apply-checks', checkedList.value)
}
</script>

<template>
  <div v-if="card" class="card" :data-type="card.type" :data-undone="undone">
    <header>
      <span class="app">{{ card.app }}</span>
      <span class="title">{{ card.title }}</span>
    </header>
    <p v-if="card.body && card.type !== 'clarify' && card.type !== 'torrent' && !card.macros" class="body">{{ card.body }}</p>
    <p v-if="card.errorHint" class="hint">{{ card.errorHint }}</p>

    <div v-if="card.type === 'torrent'" class="torrent-card">
      <div v-if="card.torrentStats" class="torrent-summary">
        <span v-if="card.torrentStats.client" class="torrent-client">{{ card.torrentStats.client }}</span>
        <span class="torrent-pill" data-kind="active">{{ card.torrentStats.active }} bajando</span>
        <span class="torrent-pill" data-kind="done">{{ card.torrentStats.done }} listos</span>
        <span class="torrent-pill" data-kind="total">{{ card.torrentStats.total }} en cola</span>
      </div>
      <ul v-if="card.torrents?.length" class="torrent-list">
        <li
          v-for="(t, i) in card.torrents"
          :key="t.hash || i"
          class="torrent-row"
          :data-active="t.active ? '1' : '0'"
          :data-done="t.progress >= 100 ? '1' : '0'"
        >
          <div class="torrent-top">
            <strong class="torrent-name">{{ t.name }}</strong>
            <span class="torrent-pct">{{ t.progress }}%</span>
          </div>
          <div class="torrent-bar" :aria-valuenow="t.progress" aria-valuemin="0" aria-valuemax="100" role="progressbar">
            <span class="torrent-fill" :style="{ width: `${t.progress}%` }" />
          </div>
          <div class="torrent-meta">
            <span>{{ t.status }}</span>
            <span v-if="t.sizeLabel">{{ t.sizeLabel }}</span>
            <span v-if="t.speedLabel">{{ t.speedLabel }}</span>
          </div>
          <div v-if="t.hash || t.name" class="torrent-actions">
            <button
              v-if="t.paused || (!t.active && t.progress < 100)"
              type="button"
              class="torrent-btn"
              @click="torrentAction('resume', t)"
            >
              Reanudar
            </button>
            <button
              v-else-if="t.active"
              type="button"
              class="torrent-btn"
              @click="torrentAction('pause', t)"
            >
              Pausar
            </button>
            <button type="button" class="torrent-btn" @click="torrentAction('remove', t)">
              Quitar
            </button>
            <button type="button" class="torrent-btn danger" @click="torrentAction('remove_files', t)">
              Borrar archivos
            </button>
          </div>
        </li>
      </ul>
      <p v-else-if="card.body" class="body">{{ card.body }}</p>
    </div>

    <div
      v-if="card.type === 'media' && (card.sourcePreviewUrl || previewSrc)"
      class="media-compare"
    >
      <figure v-if="card.sourcePreviewUrl" class="thumb before">
        <figcaption>Original</figcaption>
        <img :src="card.sourcePreviewUrl" alt="Original" loading="lazy" />
      </figure>
      <figure v-if="previewSrc" class="thumb after">
        <figcaption>{{ (card.conversionFormat || 'Resultado').toString().toUpperCase() }}</figcaption>
        <img :src="previewSrc" :alt="card.downloadName || 'Convertido'" loading="lazy" />
      </figure>
    </div>
    <figure v-else-if="previewSrc" class="download-preview">
      <img :src="previewSrc" :alt="card.downloadName || 'Vista previa'" loading="lazy" />
    </figure>

    <p v-if="sizeLabel" class="size-meta">{{ sizeLabel }}</p>
    <p v-if="expiryLabel" class="expiry">Disponible hasta {{ expiryLabel }}</p>

    <DataVisuals v-if="card.visuals?.length" :visuals="card.visuals" compact />

    <ul v-if="card.emotions?.length" class="emotions">
      <li v-for="(e, i) in card.emotions" :key="i">
        <span>{{ e.emotion }}</span>
        <span v-if="e.intensity != null" class="bar" :style="{ '--n': Math.min(10, Number(e.intensity) || 0) / 10 }">
          {{ e.intensity }}/10
        </span>
      </li>
    </ul>

    <dl v-if="card.macros && !card.visuals?.length" class="macros">
      <div v-if="card.macros.kcal != null">
        <dt>kcal</dt>
        <dd>{{ card.macros.kcal }}<template v-if="card.macros.kcalObj"> / {{ card.macros.kcalObj }}</template></dd>
      </div>
      <div v-if="card.macros.prot != null">
        <dt>prot</dt>
        <dd>{{ card.macros.prot }} g<template v-if="card.macros.protObj"> / {{ card.macros.protObj }}</template></dd>
      </div>
      <div v-if="card.macros.carbs != null">
        <dt>carbs</dt>
        <dd>{{ card.macros.carbs }} g<template v-if="card.macros.carbsObj"> / {{ card.macros.carbsObj }}</template></dd>
      </div>
      <div v-if="card.macros.ml != null">
        <dt>agua</dt>
        <dd>{{ card.macros.ml }} ml<template v-if="card.macros.mlObj"> / {{ card.macros.mlObj }}</template></dd>
      </div>
    </dl>

    <p v-if="card.serie" class="serie">
      <strong>{{ card.serie.ejercicio }}</strong>
      <span v-if="card.serie.repeticiones"> · {{ card.serie.repeticiones }} reps</span>
      <span v-if="card.serie.peso_kg != null"> · {{ card.serie.peso_kg }} kg</span>
    </p>

    <ul v-if="card.checks?.length" class="checks">
      <li v-for="(item, i) in card.checks" :key="i">
        <label>
          <input
            type="checkbox"
            :checked="isChecked(item.producto || item.label)"
            @change="toggleCheck(item.producto || item.label)"
          />
          <span :class="{ done: isChecked(item.producto || item.label) }">{{ item.label }}</span>
        </label>
      </li>
    </ul>
    <button
      v-if="card.checks?.length && checkedList.length"
      type="button"
      class="apply"
      @click="applyChecks"
    >
      {{ checkedList.length === 1 ? 'Marcar comprado' : `Marcar ${checkedList.length} comprados` }}
    </button>

    <ul v-if="card.items?.length && !card.emotions?.length && !card.serie && !card.checks?.length" class="items">
      <li v-for="(item, i) in card.items" :key="i">{{ item }}</li>
    </ul>

    <figure v-if="previewSrc && card.type !== 'media'" class="download-preview standalone">
      <img :src="previewSrc" :alt="card.downloadName || 'Vista previa'" loading="lazy" />
    </figure>

    <a
      v-if="card.mediatoolsUrl && card.type === 'media'"
      class="open"
      :href="card.mediatoolsUrl"
      target="_blank"
      rel="noopener noreferrer"
    >
      Abrir en Media Tools
    </a>

    <a
      v-if="card.downloadUrl"
      class="open download"
      href="#"
      @click="onDownloadClick"
    >
      {{ downloading ? 'Descargando…' : `Descargar ${card.downloadName || 'archivo'}` }}
    </a>
    <a
      v-if="card.openUrl"
      class="open"
      :href="card.openUrl"
      target="_blank"
      rel="noopener noreferrer"
    >
      Abrir {{ card.openLabel || card.app }}
    </a>
    <button
      v-if="card.askLocation"
      type="button"
      class="open"
      @click="emit('location')"
    >
      Permitir ubicación
    </button>
    <div v-if="card.options?.length" class="options">
      <button
        v-for="opt in card.options"
        :key="opt"
        type="button"
        class="chip"
        @click="emit('option', opt)"
      >
        {{ opt }}
      </button>
    </div>
    <button
      v-if="undo && !undone"
      type="button"
      class="undo"
      :disabled="undoing"
      @click="emit('undo')"
    >
      {{ undoing ? 'Deshaciendo…' : undo.label || 'Deshacer' }}
    </button>
    <p v-else-if="undone" class="undone-label">Deshecho</p>
  </div>
</template>

<style scoped>
.card {
  margin-top: 0.55rem;
  padding: 0.7rem 0.8rem 0.65rem;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--sea-soft) 80%, var(--surface));
  border: 1px solid var(--line);
  text-align: left;
  animation: card-in var(--dur-enter, 0.52s) var(--ease-spring, cubic-bezier(0.22, 1.35, 0.36, 1)) both;
  animation-delay: var(--in-delay, 0ms);
  transition:
    opacity 0.4s ease,
    transform 0.4s ease,
    filter 0.4s ease,
    border-color 0.25s ease,
    background 0.25s ease;
}
.card[data-undone='true'] {
  opacity: 0.55;
  transform: scale(0.985);
  filter: grayscale(0.4);
}
header {
  display: flex;
  gap: 0.45rem;
  align-items: baseline;
  flex-wrap: wrap;
}
.app {
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sea-deep);
}
.title {
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--ink);
}
.body {
  margin: 0.35rem 0 0;
  font-size: 0.88rem;
  line-height: 1.4;
  color: var(--ink-soft);
  white-space: pre-wrap;
}
.torrent-card {
  margin-top: 0.45rem;
}
.torrent-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  align-items: center;
  margin-bottom: 0.55rem;
}
.torrent-client {
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: var(--sea-deep);
  margin-right: 0.15rem;
}
.torrent-pill {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.18rem 0.45rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--line) 55%, transparent);
  color: var(--ink-soft);
}
.torrent-pill[data-kind='active'] {
  background: color-mix(in srgb, var(--sea) 22%, transparent);
  color: var(--sea-deep);
}
.torrent-pill[data-kind='done'] {
  background: color-mix(in srgb, #2f9e6a 18%, transparent);
  color: #1f6b47;
}
.torrent-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.55rem;
}
.torrent-row {
  padding: 0.55rem 0.6rem;
  border-radius: 0.65rem;
  background: color-mix(in srgb, var(--surface) 88%, var(--sea-soft));
  border: 1px solid color-mix(in srgb, var(--line) 80%, transparent);
}
.torrent-top {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  justify-content: space-between;
}
.torrent-name {
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--ink);
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.torrent-pct {
  flex-shrink: 0;
  font-size: 0.8rem;
  font-weight: 800;
  color: var(--sea-deep);
  font-variant-numeric: tabular-nums;
}
.torrent-bar {
  margin-top: 0.4rem;
  height: 0.42rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--line) 70%, transparent);
  overflow: hidden;
}
.torrent-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--sea), var(--sea-deep));
  transition: width 0.35s ease;
}
.torrent-row[data-done='1'] .torrent-fill {
  background: linear-gradient(90deg, #3bb27a, #1f6b47);
}
.torrent-row[data-active='0'][data-done='0'] .torrent-fill {
  background: color-mix(in srgb, var(--mist) 70%, var(--sea));
}
.torrent-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.75rem;
  margin-top: 0.35rem;
  font-size: 0.74rem;
  color: var(--mist);
  font-variant-numeric: tabular-nums;
}
.torrent-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.5rem;
}
.torrent-btn {
  appearance: none;
  border: 1px solid color-mix(in srgb, var(--line) 85%, transparent);
  background: color-mix(in srgb, var(--surface) 92%, white);
  color: var(--ink-soft);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.28rem 0.55rem;
  border-radius: 0.45rem;
  cursor: pointer;
}
.torrent-btn:hover {
  border-color: color-mix(in srgb, var(--sea) 45%, var(--line));
  color: var(--sea-deep);
}
.torrent-btn.danger {
  color: #8a3a3a;
  border-color: color-mix(in srgb, #c45c5c 35%, var(--line));
}
.torrent-btn.danger:hover {
  background: color-mix(in srgb, #c45c5c 12%, var(--surface));
}
.hint,
.expiry,
.size-meta {
  margin: 0.35rem 0 0;
  font-size: 0.78rem;
  color: var(--mist);
}
.size-meta {
  font-weight: 700;
  color: var(--sea-deep);
}
.media-compare {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
  gap: 0.55rem;
  margin-top: 0.55rem;
}
.thumb {
  margin: 0;
}
.thumb figcaption {
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--mist);
  margin-bottom: 0.25rem;
}
.thumb img {
  display: block;
  width: 100%;
  max-height: 9rem;
  object-fit: cover;
  border-radius: var(--radius-card);
  border: 1px solid var(--line);
}
.thumb.after img {
  box-shadow: 0 8px 20px color-mix(in srgb, var(--sea-deep) 14%, transparent);
}
.items,
.checks,
.emotions {
  margin: 0.4rem 0 0;
  padding: 0;
  list-style: none;
  color: var(--ink);
  font-size: 0.88rem;
}
.items {
  padding: 0 0 0 1rem;
  list-style: disc;
}
.download-preview {
  margin: 0.55rem 0 0;
  padding: 0;
  animation: preview-in 0.38s var(--ease-spring, cubic-bezier(0.22, 1.35, 0.36, 1)) both;
}
.download-preview img {
  display: block;
  width: 100%;
  max-width: 16rem;
  max-height: 14rem;
  object-fit: cover;
  border-radius: var(--radius-card);
  border: 1px solid var(--line);
  box-shadow: 0 8px 22px color-mix(in srgb, var(--sea-deep) 12%, transparent);
}
.emotions li,
.checks li {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.28rem;
}
.bar {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--sea-deep);
  padding-left: 0.4rem;
  position: relative;
}
.bar::before {
  content: '';
  display: inline-block;
  width: 4.2rem;
  height: 0.35rem;
  margin-right: 0.35rem;
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    var(--sea-deep) calc(var(--n) * 100%),
    color-mix(in srgb, var(--line) 80%, transparent) 0
  );
  vertical-align: middle;
}
.macros {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
  margin: 0.5rem 0 0;
}
.macros div {
  background: color-mix(in srgb, var(--surface) 70%, transparent);
  border: 1px solid var(--line);
  border-radius: 0.7rem;
  padding: 0.4rem 0.45rem;
}
.macros dt {
  font-size: 0.68rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--mist);
}
.macros dd {
  margin: 0.1rem 0 0;
  font-weight: 700;
  font-size: 0.88rem;
}
.serie {
  margin: 0.45rem 0 0;
  font-size: 0.9rem;
}
.checks label {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  cursor: pointer;
}
.checks .done {
  text-decoration: line-through;
  color: var(--mist);
}
.apply {
  margin-top: 0.5rem;
  border: 0;
  border-radius: 999px;
  padding: 0.4rem 0.75rem;
  font-weight: 700;
  font-size: 0.82rem;
  cursor: pointer;
  color: #fff;
  background: var(--sea-deep);
}
.open {
  display: inline-block;
  margin-top: 0.45rem;
  font-weight: 700;
  color: var(--sea-deep);
  text-decoration: none;
  transition: transform 0.18s ease, color 0.18s ease;
}
button.open {
  border: 0;
  background: none;
  cursor: pointer;
  padding: 0.45rem 0;
  font: inherit;
  touch-action: manipulation;
}
.options {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.55rem;
}
@media (min-width: 960px) {
  .options {
    gap: 0.45rem 0.5rem;
  }
  .chip {
    flex: 1 1 auto;
    min-width: min(100%, 10rem);
    max-width: 100%;
    text-align: left;
  }
}
.chip {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.35rem 0.75rem;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.18s ease, background 0.18s ease, border-color 0.18s ease;
}
.chip:active {
  transform: scale(0.96);
}
.undo,
.undone-label {
  margin-top: 0.5rem;
  font-size: 0.78rem;
  font-weight: 700;
}
.undo {
  border: 0;
  background: none;
  color: var(--mist);
  cursor: pointer;
  padding: 0.2rem 0;
}
.undone-label {
  color: var(--mist);
}
@keyframes card-in {
  from {
    opacity: 0;
    transform: scale(0.18);
    clip-path: circle(0% at 50% 50%);
    filter: blur(8px);
    border-radius: 999px;
  }
  to {
    opacity: 1;
    transform: scale(1);
    clip-path: circle(160% at 50% 50%);
    filter: none;
    border-radius: var(--radius-card);
  }
}
@keyframes preview-in {
  from {
    opacity: 0;
    transform: scale(0.2);
    filter: blur(5px);
  }
  to {
    opacity: 1;
    transform: scale(1);
    filter: none;
  }
}
@media (hover: hover) and (pointer: fine) {
  .chip:hover {
    transform: translateY(-2px);
    border-color: var(--sea);
  }
  .open:hover {
    color: var(--ink);
  }
  .undo:hover:not(:disabled) {
    color: var(--sea-deep);
  }
}
@media (prefers-reduced-motion: reduce) {
  .card {
    animation: none;
    transition: none;
  }
}
</style>
