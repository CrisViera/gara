<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CssDice from './components/CssDice.vue'
import {
  GAMES,
  clearOlivitoHistory,
  defaultPlayerNames,
  formatDieValue,
  keepsTurn,
  loadOlivitoHistory,
  loadOlivitoPrefs,
  normalizePlayerNames,
  pushOlivitoHistory,
  rollOne,
  saveOlivitoPrefs,
  shuffleArray,
} from './lib/diceGames.js'
import { hapticDice, playDiceSound, playRevealSound, resumeOlivitoAudio } from './lib/olivitoFx.js'
import { useOlivitoNav } from './composables/useOlivitoNav.js'
import { isDadoHost } from './lib/dadoHost.js'

const emit = defineEmits(['back'])
const standalone = isDadoHost()
const { goGara } = useOlivitoNav()

function backToGara() {
  emit('back')
  goGara()
}

const saved = loadOlivitoPrefs()
const selectedGameKey = ref(saved?.game || 'parchis')
const selectedType = ref(saved?.type || 'd6')
const diceCount = ref(saved?.count || 1)
const settingsOpen = ref(false)
const rolling = ref(false)
const lastRoll = ref([])
const dieRefs = ref([])
const uiMode = ref('material')
const revealOpen = ref(false)
const revealText = ref('')
const revealSub = ref('')
const revealPlayer = ref('')
const multiplayer = ref(Boolean(saved?.multiplayer))
const playerNames = ref(
  Array.isArray(saved?.players) && saved.players.length
    ? saved.players.map(String)
    : defaultPlayerNames(2),
)
const turnIndex = ref(Number.isInteger(saved?.turnIndex) ? saved.turnIndex : 0)
const resultMode = ref(
  saved?.resultMode === 'total' || saved?.resultMode === 'breakdown' ? saved.resultMode : 'both',
)
const soundOn = ref(saved?.soundOn !== false)
/** null = aún no respondió; true = cara de Javi; false = puntos */
const isJaviTemisas = ref(
  saved?.isJaviTemisas === true ? true : saved?.isJaviTemisas === false ? false : null,
)
const history = ref(loadOlivitoHistory())
const shareHint = ref('')
const viewport = ref({ w: 390, h: 844, landscape: false })
let revealTimer = 0
let shareHintTimer = 0

function refreshViewport() {
  const w = window.innerWidth || 390
  const h = window.innerHeight || 844
  viewport.value = { w, h, landscape: w > h }
}

const selectedGame = computed(() => GAMES.find((g) => g.key === selectedGameKey.value) || GAMES[0])
const availableDice = computed(() => selectedGame.value.dice)
const playersConfig = computed(() => selectedGame.value.players || null)
const turnsViable = computed(() => Boolean(playersConfig.value))
const multiActive = computed(
  () => turnsViable.value && multiplayer.value && playerNames.value.length >= (playersConfig.value?.min || 2),
)
const currentPlayer = computed(() => {
  if (!multiActive.value) return ''
  const i = ((turnIndex.value % playerNames.value.length) + playerNames.value.length) % playerNames.value.length
  return playerNames.value[i] || ''
})
const total = computed(() => lastRoll.value.reduce((n, v) => n + v, 0))
const label = computed(() => {
  const n = diceCount.value
  const t = selectedType.value.toUpperCase()
  return n > 1 ? `${n}${t}` : t
})
const showBreakdown = computed(
  () =>
    !rolling.value &&
    lastRoll.value.length > 1 &&
    (resultMode.value === 'breakdown' || resultMode.value === 'both'),
)
const showTotalLine = computed(
  () => !rolling.value && lastRoll.value.length > 0 && resultMode.value !== 'breakdown',
)
const displayDice = computed(() => {
  const n = Math.max(1, Math.min(12, diceCount.value))
  const values = lastRoll.value.length === n ? lastRoll.value : Array.from({ length: n }, () => null)
  return values
})
const dieSize = computed(() => {
  const n = displayDice.value.length
  const { w, h, landscape } = viewport.value
  const short = Math.min(w, h)
  const budget = landscape ? short * 0.42 : short * 0.52
  let base
  if (n === 1) base = budget / 16
  else if (n === 2) base = budget / 22
  else if (n <= 4) base = budget / 28
  else if (n <= 6) base = budget / 34
  else base = budget / 42
  return Math.max(3.2, Math.min(base, landscape ? 11 : 14))
})
const gameTip = computed(() => {
  if (rolling.value || !lastRoll.value.length) return ''
  const key = selectedGameKey.value
  if (key === 'parchis' || key === 'ludo') {
    if (lastRoll.value.includes(5)) return '¡5! Puedes sacar ficha'
    if (lastRoll.value.includes(6)) return '¡6! Tiras otra vez'
  }
  if (key === 'parcheesi') {
    const [a, b] = lastRoll.value
    if (a != null && a === b) return '¡Dobles! Tiras otra vez'
    if (lastRoll.value.includes(5)) return 'Con 5 puedes sacar ficha'
  }
  if (key === 'monopoly') {
    const [a, b] = lastRoll.value
    if (a != null && a === b) return '¡Dobles! Tiras otra vez'
  }
  return ''
})
const resultHint = computed(() => {
  if (!rolling.value && !lastRoll.value.length) {
    return multiActive.value ? `Turno de ${currentPlayer.value}` : 'Toca para tirar'
  }
  if (rolling.value) return multiActive.value ? `${currentPlayer.value} tira…` : 'Girando…'
  if (gameTip.value) return gameTip.value
  if (resultMode.value === 'breakdown' && lastRoll.value.length > 1) {
    return lastRoll.value.map((v) => formatDieValue(selectedType.value, v)).join(' + ')
  }
  return showTotalLine.value ? `Total ${total.value}` : 'Toca para tirar'
})
const historyPreview = computed(() => history.value.slice(0, 12))
const canShare = computed(() => lastRoll.value.length > 0 && !rolling.value)

function setDieRef(el, i) {
  if (el) dieRefs.value[i] = el
}

function persist() {
  saveOlivitoPrefs({
    game: selectedGameKey.value,
    type: selectedType.value,
    count: diceCount.value,
    multiplayer: multiplayer.value,
    players: playerNames.value,
    turnIndex: turnIndex.value,
    resultMode: resultMode.value,
    soundOn: soundOn.value,
    isJaviTemisas: isJaviTemisas.value,
  })
}

function clampPlayersToGame() {
  const cfg = playersConfig.value
  if (!cfg) {
    multiplayer.value = false
    return
  }
  playerNames.value = normalizePlayerNames(playerNames.value, cfg.min, cfg.max)
  if (turnIndex.value >= playerNames.value.length) turnIndex.value = 0
}

function onGameChange() {
  const game = selectedGame.value
  selectedType.value = game.defaultType
  diceCount.value = game.defaultCount
  lastRoll.value = []
  dieRefs.value = []
  clampPlayersToGame()
  persist()
}

function pickType(type) {
  selectedType.value = type
  lastRoll.value = []
  persist()
}

function bumpCount(delta) {
  diceCount.value = Math.min(12, Math.max(1, diceCount.value + delta))
  lastRoll.value = []
  dieRefs.value = []
  persist()
}

function toggleMultiplayer() {
  if (!turnsViable.value) return
  multiplayer.value = !multiplayer.value
  if (multiplayer.value) clampPlayersToGame()
  persist()
}

function setResultMode(mode) {
  resultMode.value = mode
  persist()
}

function toggleSound() {
  soundOn.value = !soundOn.value
  if (soundOn.value) resumeOlivitoAudio()
  persist()
}

function answerJaviGate(yes) {
  isJaviTemisas.value = Boolean(yes)
  persist()
  hapticDice('land')
  if (soundOn.value) playRevealSound()
}

function toggleJaviFace() {
  isJaviTemisas.value = !isJaviTemisas.value
  persist()
}

function addPlayer() {
  const cfg = playersConfig.value
  if (!cfg || playerNames.value.length >= cfg.max) return
  playerNames.value = [...playerNames.value, `Jugador ${playerNames.value.length + 1}`]
  persist()
}

function removePlayer(i) {
  const cfg = playersConfig.value
  if (!cfg || playerNames.value.length <= cfg.min) return
  const next = playerNames.value.filter((_, idx) => idx !== i)
  playerNames.value = next
  if (turnIndex.value >= next.length) turnIndex.value = 0
  persist()
}

function renamePlayer(i, event) {
  const value = String(event?.target?.value ?? '').trim() || `Jugador ${i + 1}`
  const next = [...playerNames.value]
  next[i] = value
  playerNames.value = next
  persist()
}

function setTurn(i) {
  turnIndex.value = i
  persist()
}

function shufflePlayers() {
  if (!(multiplayer.value && playerNames.value.length > 1)) return
  playerNames.value = shuffleArray(playerNames.value)
  turnIndex.value = 0
  persist()
  flashShareHint('Orden mezclado')
  hapticDice('share')
}

function pickWhoStarts() {
  if (!(multiplayer.value && playerNames.value.length > 1)) return
  turnIndex.value = Math.floor(Math.random() * playerNames.value.length)
  persist()
  flashShareHint(`Empieza ${currentPlayer.value}`)
  hapticDice('land')
  if (soundOn.value) playRevealSound()
}

function advanceTurn(values) {
  if (!multiActive.value) return
  if (keepsTurn(selectedGameKey.value, values)) return
  turnIndex.value = (turnIndex.value + 1) % playerNames.value.length
  persist()
}

function recordHistory(values, player) {
  const type = selectedType.value
  const sum = values.reduce((n, v) => n + v, 0)
  history.value = pushOlivitoHistory({
    game: selectedGameKey.value,
    gameName: selectedGame.value.name,
    type,
    values: [...values],
    total: sum,
    player: player || null,
    label: label.value,
  })
}

function wipeHistory() {
  history.value = clearOlivitoHistory()
  flashShareHint('Historial borrado')
}

function formatHistoryTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function flashShareHint(msg) {
  shareHint.value = msg
  if (shareHintTimer) window.clearTimeout(shareHintTimer)
  shareHintTimer = window.setTimeout(() => {
    shareHint.value = ''
    shareHintTimer = 0
  }, 1800)
}

function buildShareText(values = lastRoll.value) {
  const type = selectedType.value
  const parts = values.map((v) => formatDieValue(type, v))
  const sum = values.reduce((n, v) => n + v, 0)
  const who = revealPlayer.value || (multiActive.value ? currentPlayer.value : '')
  const lines = [
    'Olivito',
    `${selectedGame.value.name} · ${label.value}`,
    who ? `Jugador: ${who}` : null,
    values.length > 1 ? `${parts.join(' + ')} = ${sum}` : `Resultado: ${parts[0]}`,
    gameTip.value || null,
  ].filter(Boolean)
  return lines.join('\n')
}

async function shareResult() {
  if (!canShare.value) return
  resumeOlivitoAudio()
  hapticDice('share')
  const text = buildShareText()
  const title = 'Olivito'
  try {
    if (navigator.share) {
      const file = await makeShareImage()
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, text, files: [file] })
        flashShareHint('Compartido')
        return
      }
      await navigator.share({ title, text })
      flashShareHint('Compartido')
      return
    }
  } catch (err) {
    if (err?.name === 'AbortError') return
  }
  try {
    await navigator.clipboard.writeText(text)
    flashShareHint('Copiado')
  } catch {
    flashShareHint('No se pudo compartir')
  }
}

async function makeShareImage() {
  try {
    const values = lastRoll.value
    const type = selectedType.value
    const sum = values.reduce((n, v) => n + v, 0)
    const w = 720
    const h = 900
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#e8f4fb')
    grad.addColorStop(1, '#f7f9fc')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1c3d52'
    ctx.font = '700 42px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Olivito', w / 2, 90)
    ctx.font = '600 28px system-ui, sans-serif'
    ctx.fillStyle = '#4d7a92'
    ctx.fillText(`${selectedGame.value.name} · ${label.value}`, w / 2, 140)
    const who = revealPlayer.value || currentPlayer.value
    if (who) {
      ctx.fillStyle = '#1a73e8'
      ctx.fillText(who, w / 2, 190)
    }
    ctx.fillStyle = '#1c252c'
    ctx.font = '800 220px system-ui, sans-serif'
    ctx.fillText(String(values.length > 1 ? sum : formatDieValue(type, values[0])), w / 2, 480)
    if (values.length > 1) {
      ctx.font = '600 36px system-ui, sans-serif'
      ctx.fillStyle = '#5b6b75'
      ctx.fillText(values.map((v) => formatDieValue(type, v)).join(' + '), w / 2, 560)
    }
    if (gameTip.value) {
      ctx.fillStyle = '#b45309'
      ctx.font = '700 32px system-ui, sans-serif'
      ctx.fillText(gameTip.value, w / 2, 640)
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return null
    return new File([blob], 'olivito.png', { type: 'image/png' })
  } catch {
    return null
  }
}

function clearRevealTimer() {
  if (revealTimer) {
    window.clearTimeout(revealTimer)
    revealTimer = 0
  }
}

function dismissReveal() {
  clearRevealTimer()
  revealOpen.value = false
}

function showReveal(values) {
  clearRevealTimer()
  const type = selectedType.value
  if (values.length === 1) {
    revealText.value = formatDieValue(type, values[0])
    revealSub.value = type.toUpperCase()
  } else if (resultMode.value === 'breakdown') {
    revealText.value = values.map((v) => formatDieValue(type, v)).join('+')
    revealSub.value = `Suma ${values.reduce((n, v) => n + v, 0)}`
  } else {
    const sum = values.reduce((n, v) => n + v, 0)
    revealText.value = String(sum)
    revealSub.value =
      resultMode.value === 'total'
        ? type.toUpperCase()
        : values.map((v) => formatDieValue(type, v)).join(' + ')
  }
  revealPlayer.value = multiActive.value ? currentPlayer.value : ''
  revealOpen.value = true
  if (soundOn.value) playRevealSound()
  hapticDice('land')
  revealTimer = window.setTimeout(() => {
    revealOpen.value = false
    revealTimer = 0
  }, 2200)
}

async function rollDice() {
  if (rolling.value || settingsOpen.value || revealOpen.value || isJaviTemisas.value == null) return
  if (!availableDice.value.includes(selectedType.value)) {
    selectedType.value = selectedGame.value.defaultType
  }
  resumeOlivitoAudio()
  rolling.value = true
  const playerAtRoll = multiActive.value ? currentPlayer.value : ''
  const values = Array.from({ length: diceCount.value }, () => rollOne(selectedType.value))
  if (soundOn.value) playDiceSound()
  hapticDice('roll')
  try {
    const refs = dieRefs.value.filter(Boolean)
    await Promise.all(refs.map((die, i) => die.rollTo(values[i])))
    lastRoll.value = values
    recordHistory(values, playerAtRoll)
    showReveal(values)
    advanceTurn(values)
  } finally {
    rolling.value = false
  }
}

watch(selectedGameKey, () => {
  clampPlayersToGame()
})

onMounted(() => {
  document.documentElement.dataset.app = 'olivito'
  uiMode.value = document.documentElement.dataset.ui || 'material'
  clampPlayersToGame()
  refreshViewport()
  window.addEventListener('resize', refreshViewport, { passive: true })
  window.addEventListener('orientationchange', refreshViewport, { passive: true })
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', uiMode.value === 'glass' ? '#e8f4fb' : '#f6f8fb')
  }
})

onBeforeUnmount(() => {
  clearRevealTimer()
  if (shareHintTimer) window.clearTimeout(shareHintTimer)
  window.removeEventListener('resize', refreshViewport)
  window.removeEventListener('orientationchange', refreshViewport)
})
</script>

<template>
  <div
    class="olivito"
    :data-ui="uiMode"
    :data-rolling="rolling ? 'true' : 'false'"
    :data-landscape="viewport.landscape ? 'true' : 'false'"
    @click="rollDice"
  >
    <div class="wash" aria-hidden="true">
      <span class="orb a" />
      <span class="orb b" />
      <span class="orb c" />
    </div>

    <header class="chrome top" @click.stop>
      <div class="brand-block">
        <span class="brand">{{ standalone ? 'Dado' : 'Olivito' }}</span>
        <span class="meta">{{ label }} · {{ selectedGame.name }}</span>
      </div>
      <div class="top-actions">
        <span v-if="multiActive" class="turn-pill" :title="'Turno actual'">{{ currentPlayer }}</span>
        <button v-if="!standalone" type="button" class="chip-btn ghost" @click="backToGara">Gara</button>
      </div>
    </header>

    <main class="stage">
      <div class="tray" :data-count="displayDice.length">
        <CssDice
          v-for="(v, i) in displayDice"
          :key="`${selectedType}-${diceCount}-${i}`"
          :ref="(el) => setDieRef(el, i)"
          :type="selectedType"
          :value="v"
          :index="i"
          :size="dieSize"
          :ui="uiMode"
          :use-javi="isJaviTemisas === true"
        />
      </div>

      <p class="status" :class="{ tip: Boolean(gameTip), strong: !rolling && lastRoll.length }">
        {{ resultHint }}
      </p>
      <p v-if="shareHint" class="share-hint">{{ shareHint }}</p>

      <Transition name="fade">
        <div v-if="showBreakdown" class="breakdown" @click.stop>
          <span v-for="(v, i) in lastRoll" :key="`r-${i}-${v}`" class="pip-chip">
            <img v-if="isJaviTemisas" src="/olivito/javi.png" alt="" />
            <span v-else class="chip-dot" aria-hidden="true" />
            {{ formatDieValue(selectedType, v) }}
          </span>
        </div>
      </Transition>
    </main>

    <footer class="chrome foot" @click.stop>
      <div class="foot-actions">
        <button
          type="button"
          class="chip-btn ghost"
          :disabled="!canShare"
          @click="shareResult"
        >
          Compartir
        </button>
        <button
          type="button"
          class="chip-btn primary"
          :aria-expanded="settingsOpen"
          @click="settingsOpen = !settingsOpen"
        >
          {{ settingsOpen ? 'Listo' : 'Ajustes' }}
        </button>
      </div>

      <Transition name="sheet">
        <div v-if="settingsOpen" class="sheet-panel" key="settings">
          <div class="sheet-clip">
            <div class="sheet">
              <label class="field">
                <span>Juego</span>
                <select v-model="selectedGameKey" @change="onGameChange">
                  <option v-for="g in GAMES" :key="g.key" :value="g.key">{{ g.name }}</option>
                </select>
              </label>

              <div class="dice-row">
                <button
                  v-for="type in availableDice"
                  :key="type"
                  type="button"
                  class="type-btn"
                  :data-on="selectedType === type"
                  @click="pickType(type)"
                >
                  {{ type.toUpperCase() }}
                </button>
              </div>

              <div class="count-row">
                <span>Cantidad</span>
                <div class="count-ctrl">
                  <button type="button" aria-label="Menos" @click="bumpCount(-1)">−</button>
                  <strong>{{ diceCount }}</strong>
                  <button type="button" aria-label="Más" @click="bumpCount(1)">+</button>
                </div>
              </div>

              <div class="prefs-block">
                <div class="count-row">
                  <span>Sonido</span>
                  <button
                    type="button"
                    class="toggle"
                    :data-on="soundOn"
                    :aria-pressed="soundOn"
                    @click="toggleSound"
                  >
                    {{ soundOn ? 'On' : 'Off' }}
                  </button>
                </div>
                <div v-if="isJaviTemisas != null" class="count-row">
                  <span>Cara de Javi</span>
                  <button
                    type="button"
                    class="toggle"
                    :data-on="isJaviTemisas"
                    :aria-pressed="isJaviTemisas"
                    @click="toggleJaviFace"
                  >
                    {{ isJaviTemisas ? 'On' : 'Off' }}
                  </button>
                </div>
                <div class="field">
                  <span>Resultado</span>
                  <div class="mode-row">
                    <button type="button" class="type-btn" :data-on="resultMode === 'both'" @click="setResultMode('both')">
                      Ambos
                    </button>
                    <button type="button" class="type-btn" :data-on="resultMode === 'total'" @click="setResultMode('total')">
                      Solo total
                    </button>
                    <button
                      type="button"
                      class="type-btn"
                      :data-on="resultMode === 'breakdown'"
                      @click="setResultMode('breakdown')"
                    >
                      Desglose
                    </button>
                  </div>
                </div>
              </div>

              <div v-if="turnsViable" class="players-block">
                <div class="count-row">
                  <span>Varios jugadores</span>
                  <button
                    type="button"
                    class="toggle"
                    :data-on="multiplayer"
                    :aria-pressed="multiplayer"
                    @click="toggleMultiplayer"
                  >
                    {{ multiplayer ? 'On' : 'Off' }}
                  </button>
                </div>

                <template v-if="multiplayer">
                  <p class="players-hint">
                    {{ playersConfig.min }}–{{ playersConfig.max }} jugadores · turnos automáticos
                  </p>
                  <div class="mode-row">
                    <button type="button" class="type-btn" @click="shufflePlayers">Mezclar orden</button>
                    <button type="button" class="type-btn" @click="pickWhoStarts">Quién empieza</button>
                  </div>
                  <ul class="player-list">
                    <li v-for="(name, i) in playerNames" :key="`p-${i}`" class="player-row">
                      <button
                        type="button"
                        class="turn-dot"
                        :data-on="turnIndex === i"
                        :aria-label="`Turno de ${name}`"
                        @click="setTurn(i)"
                      />
                      <input
                        class="player-input"
                        :value="name"
                        maxlength="18"
                        @change="renamePlayer(i, $event)"
                        @click.stop
                      />
                      <button
                        type="button"
                        class="player-rm"
                        :disabled="playerNames.length <= playersConfig.min"
                        aria-label="Quitar jugador"
                        @click="removePlayer(i)"
                      >
                        ×
                      </button>
                    </li>
                  </ul>
                  <button
                    type="button"
                    class="add-player"
                    :disabled="playerNames.length >= playersConfig.max"
                    @click="addPlayer"
                  >
                    + Añadir jugador
                  </button>
                </template>
              </div>

              <div class="history-block">
                <div class="count-row">
                  <span>Historial</span>
                  <button type="button" class="type-btn" :disabled="!history.length" @click="wipeHistory">
                    Borrar
                  </button>
                </div>
                <ul v-if="historyPreview.length" class="history-list">
                  <li v-for="h in historyPreview" :key="h.id" class="history-row">
                    <span class="history-who">{{ h.player || '—' }}</span>
                    <span class="history-vals">
                      <template v-if="h.values?.length > 1">
                        {{ h.values.map((v) => formatDieValue(h.type, v)).join('+') }} = {{ h.total }}
                      </template>
                      <template v-else>
                        {{ formatDieValue(h.type, h.values?.[0]) }}
                      </template>
                    </span>
                    <span class="history-time">{{ formatHistoryTime(h.at) }}</span>
                  </li>
                </ul>
                <p v-else class="players-hint">Aún no hay tiradas</p>
              </div>
            </div>
          </div>
        </div>
      </Transition>
    </footer>


    <Transition name="gate">
      <div
        v-if="isJaviTemisas == null"
        class="javi-gate"
        role="dialog"
        aria-modal="true"
        aria-labelledby="javi-gate-title"
        @click.stop
      >
        <div class="javi-gate-card">
          <div class="javi-gate-orb" aria-hidden="true" />
          <p class="javi-gate-kicker">{{ standalone ? 'Dado' : 'Olivito' }}</p>
          <h2 id="javi-gate-title" class="javi-gate-title">¿Eres Javi Temisas?</h2>
          <p class="javi-gate-sub">Si lo eres, los dados llevan tu cara. Si no, solo puntos clásicos.</p>
          <div class="javi-gate-actions">
            <button type="button" class="chip-btn primary gate-yes" @click="answerJaviGate(true)">
              Sí, soy yo
            </button>
            <button type="button" class="chip-btn ghost gate-no" @click="answerJaviGate(false)">
              No
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <Transition name="reveal">
      <div
        v-if="revealOpen"
        class="reveal"
        role="status"
        aria-live="assertive"
        @click.stop="dismissReveal"
      >
        <div class="reveal-glow" aria-hidden="true" />
        <p v-if="revealPlayer" class="reveal-player">{{ revealPlayer }}</p>
        <p class="reveal-num">{{ revealText }}</p>
        <p v-if="revealSub" class="reveal-sub">{{ revealSub }}</p>
        <p v-if="gameTip" class="reveal-tip">{{ gameTip }}</p>
        <button type="button" class="reveal-share" @click.stop="shareResult">Compartir</button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.olivito {
  --ink: #1c3d52;
  --muted: #4d7a92;
  --line: rgba(28, 61, 82, 0.12);
  --surface: rgba(255, 255, 255, 0.72);
  --surface-solid: #ffffff;
  --accent: #1aade6;
  --accent-ink: #063447;
  --radius: 1.35rem;
  --radius-btn: 999px;
  --blur: saturate(1.6) blur(28px);
  --shadow: 0 10px 30px rgba(20, 180, 238, 0.12);
  --font: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Nunito Sans', system-ui, sans-serif;
  --chrome-max: 42rem;
  --pad-x: clamp(0.55rem, 2.8vw, 1.35rem);
  --pad-y: clamp(0.4rem, 1.6vh, 0.85rem);
  position: fixed;
  inset: 0;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  max-width: 100vw;
  max-height: 100dvh;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  justify-items: center;
  gap: var(--pad-y);
  padding:
    calc(env(safe-area-inset-top, 0px) + var(--pad-y))
    calc(env(safe-area-inset-right, 0px) + var(--pad-x))
    calc(env(safe-area-inset-bottom, 0px) + var(--pad-y))
    calc(env(safe-area-inset-left, 0px) + var(--pad-x));
  color: var(--ink);
  font-family: var(--font);
  background: #eef7fb;
  overflow: hidden;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

/* Material (Android / desktop) */
.olivito[data-ui='material'] {
  --ink: #1c252c;
  --muted: #5b6b75;
  --line: rgba(28, 37, 44, 0.14);
  --surface: #f6f8fb;
  --surface-solid: #ffffff;
  --accent: #1a73e8;
  --accent-ink: #ffffff;
  --radius: 0.85rem;
  --radius-btn: 1.25rem;
  --blur: none;
  --shadow: 0 1px 2px rgba(28, 61, 82, 0.14), 0 4px 12px rgba(28, 61, 82, 0.08);
  --font: 'Roboto', 'Nunito Sans', system-ui, sans-serif;
  background: #f6f8fb;
}

.olivito[data-ui='material'] .wash {
  opacity: 0.35;
}

.olivito[data-ui='material'] .chrome {
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

.olivito[data-ui='material'] .chip-btn.primary {
  background: var(--accent);
  color: var(--accent-ink);
  border-color: transparent;
}

.olivito[data-ui='material'] .sheet {
  background: var(--surface-solid);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}

/* Liquid Glass (iOS / macOS) */
.olivito[data-ui='glass'] .chrome {
  background: var(--surface);
  border: 1px solid rgba(255, 255, 255, 0.45);
  box-shadow: var(--shadow), inset 0 1px 0 rgba(255, 255, 255, 0.75);
  backdrop-filter: var(--blur);
  -webkit-backdrop-filter: var(--blur);
}

.olivito[data-ui='glass'] .chip-btn.primary {
  background: color-mix(in srgb, var(--accent) 22%, rgba(255, 255, 255, 0.55));
  color: var(--accent-ink);
  border-color: rgba(255, 255, 255, 0.5);
}

.olivito[data-ui='glass'] .sheet {
  background: rgba(255, 255, 255, 0.58);
  border: 1px solid rgba(255, 255, 255, 0.5);
  box-shadow: var(--shadow), inset 0 1px 0 rgba(255, 255, 255, 0.8);
  backdrop-filter: var(--blur);
  -webkit-backdrop-filter: var(--blur);
}

.wash {
  pointer-events: none;
  position: absolute;
  inset: 0;
  overflow: hidden;
  z-index: 0;
}

.orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(40px);
  opacity: 0.55;
}

.orb.a {
  width: 55vw;
  height: 55vw;
  left: -10%;
  top: -8%;
  background: #9fdfff;
}

.orb.b {
  width: 48vw;
  height: 48vw;
  right: -12%;
  top: 28%;
  background: #c7b8ff;
}

.orb.c {
  width: 60vw;
  height: 60vw;
  left: 20%;
  bottom: -20%;
  background: #ffe0b8;
}

.chrome {
  position: relative;
  z-index: 3;
  box-sizing: border-box;
  width: 100%;
  max-width: var(--chrome-max);
  min-width: 0;
  margin: 0;
  padding: 0.65rem 0.75rem;
  border-radius: var(--radius);
}

.top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.65rem;
}

.top-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem;
  min-width: 0;
  max-width: 100%;
}

.turn-pill {
  max-width: min(8rem, 36vw);
  padding: 0.35rem 0.65rem;
  border-radius: var(--radius-btn);
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface-solid));
  color: var(--ink);
  font-size: 0.75rem;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.brand-block {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
  flex: 1 1 7rem;
}

.brand {
  font-size: clamp(0.95rem, 2.6vw, 1.1rem);
  font-weight: 700;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta {
  font-size: clamp(0.65rem, 2vw, 0.72rem);
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.chip-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  min-height: 2.25rem;
  padding: 0.4rem 0.9rem;
  border-radius: var(--radius-btn);
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface-solid) 70%, transparent);
  color: var(--ink);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.chip-btn.ghost {
  background: transparent;
}

.chip-btn.primary {
  width: min(100%, 12rem);
  margin: 0 auto;
}

.stage {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  width: 100%;
  max-width: var(--chrome-max);
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 0.15rem 0;
  overflow: hidden;
}

.tray {
  flex: 1 1 auto;
  width: 100%;
  min-height: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: clamp(0.45rem, 1.8vw, 1.1rem);
  padding: 0.35rem 0.15rem;
  overflow: hidden;
}

.status {
  margin: 0;
  max-width: 100%;
  padding: 0 0.35rem;
  font-size: clamp(0.85rem, 2.4vw, 0.98rem);
  color: var(--muted);
  text-align: center;
  overflow-wrap: anywhere;
}

.status.strong {
  color: var(--ink);
  font-weight: 700;
}

.status.tip {
  color: #b45309;
  font-weight: 700;
}

.breakdown {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
  max-width: 22rem;
}

.pip-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 2.4rem;
  padding: 0.3rem 0.55rem;
  border-radius: var(--radius-btn);
  background: color-mix(in srgb, var(--surface-solid) 80%, transparent);
  border: 1px solid var(--line);
  font-size: 0.85rem;
  font-weight: 700;
}

.pip-chip img {
  width: 1.35rem;
  height: 1.7rem;
  border-radius: 0;
  object-fit: contain;
  background: transparent;
}

.foot {
  box-sizing: border-box;
  width: 100%;
  max-width: var(--chrome-max);
  min-width: 0;
  margin: 0;
  display: grid;
  gap: 0.65rem;
  justify-items: stretch;
}

.sheet-panel {
  display: grid;
  grid-template-rows: 1fr;
  min-width: 0;
  transform-origin: bottom center;
}

.sheet-clip {
  min-height: 0;
  overflow: hidden;
}

.sheet {
  display: grid;
  gap: 0.85rem;
  padding: 0.85rem;
  border-radius: var(--radius);
  max-height: min(42vh, 22rem);
  overflow: auto;
  min-width: 0;
  transform-origin: bottom center;
}

.field {
  display: grid;
  gap: 0.35rem;
  font-size: 0.85rem;
  color: var(--muted);
}

.field select {
  font: inherit;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: calc(var(--radius) * 0.7);
  background: color-mix(in srgb, var(--surface-solid) 85%, transparent);
  color: var(--ink);
}

.dice-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.type-btn {
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  padding: 0.45rem 0.7rem;
  border-radius: var(--radius-btn);
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface-solid) 70%, transparent);
  color: var(--ink);
}

.type-btn[data-on='true'] {
  background: var(--accent);
  color: #fff;
  border-color: transparent;
}

.olivito[data-ui='glass'] .type-btn[data-on='true'] {
  background: color-mix(in srgb, var(--accent) 70%, #063447);
}

.count-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.85rem;
  color: var(--muted);
}

.count-ctrl {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.count-ctrl button {
  width: 2.15rem;
  height: 2.15rem;
  border-radius: var(--radius-btn);
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface-solid) 80%, transparent);
  font: inherit;
  font-size: 1.1rem;
  line-height: 1;
  color: var(--ink);
}

.players-block {
  display: grid;
  gap: 0.65rem;
  padding-top: 0.25rem;
  border-top: 1px solid var(--line);
}

.players-hint {
  margin: 0;
  font-size: 0.75rem;
  color: var(--muted);
}

.toggle {
  min-width: 3.2rem;
  min-height: 2rem;
  padding: 0.3rem 0.65rem;
  border-radius: var(--radius-btn);
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface-solid) 80%, transparent);
  color: var(--muted);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 700;
}

.toggle[data-on='true'] {
  background: var(--accent);
  color: #fff;
  border-color: transparent;
}

.player-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
}

.player-row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0.45rem;
}

.turn-dot {
  width: 1.15rem;
  height: 1.15rem;
  border-radius: 50%;
  border: 2px solid var(--line);
  background: transparent;
  padding: 0;
}

.turn-dot[data-on='true'] {
  border-color: var(--accent);
  background: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent);
}

.player-input {
  width: 100%;
  min-width: 0;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 600;
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--line);
  border-radius: calc(var(--radius) * 0.65);
  background: color-mix(in srgb, var(--surface-solid) 88%, transparent);
  color: var(--ink);
}

.player-rm {
  width: 2rem;
  height: 2rem;
  border-radius: var(--radius-btn);
  border: 1px solid var(--line);
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 1.15rem;
  line-height: 1;
}

.player-rm:disabled {
  opacity: 0.35;
}

.add-player {
  font: inherit;
  font-size: 0.85rem;
  font-weight: 650;
  padding: 0.55rem 0.75rem;
  border-radius: var(--radius-btn);
  border: 1px dashed var(--line);
  background: transparent;
  color: var(--ink);
}


.add-player:disabled {
  opacity: 0.4;
}

.foot-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.55rem;
  width: 100%;
}

.foot-actions .chip-btn.primary {
  width: 100%;
  margin: 0;
}

.foot-actions .chip-btn:disabled {
  opacity: 0.4;
}

.prefs-block,
.history-block {
  display: grid;
  gap: 0.65rem;
  padding-top: 0.35rem;
  border-top: 1px solid var(--line);
}

.mode-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.share-hint {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 650;
  color: var(--accent);
  text-align: center;
}

.history-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
  max-height: 9.5rem;
  overflow: auto;
}

.history-row {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.4fr) auto;
  gap: 0.35rem;
  align-items: center;
  padding: 0.35rem 0.45rem;
  border-radius: calc(var(--radius) * 0.55);
  background: color-mix(in srgb, var(--surface-solid) 75%, transparent);
  border: 1px solid var(--line);
  font-size: 0.75rem;
}

.history-who {
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-vals {
  color: var(--ink);
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-time {
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.reveal-share {
  position: relative;
  margin-top: 1rem;
  min-height: 2.4rem;
  padding: 0.45rem 1.2rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.45);
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
  font: inherit;
  font-size: 0.95rem;
  font-weight: 700;
  animation: reveal-fade 0.55s ease 0.28s both;
}


.reveal-player {
  position: relative;
  margin: 0 0 0.35rem;
  font-size: clamp(1rem, 4vw, 1.35rem);
  font-weight: 700;
  letter-spacing: 0.02em;
  color: rgba(255, 255, 255, 0.88);
  text-align: center;
  animation: reveal-fade 0.45s ease both;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.24s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(10px);
}

.sheet-enter-active {
  transition:
    grid-template-rows 0.46s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.34s ease;
}

.sheet-leave-active {
  transition:
    grid-template-rows 0.36s cubic-bezier(0.4, 0, 0.2, 1),
    opacity 0.28s ease;
}

.sheet-enter-active .sheet,
.sheet-leave-active .sheet {
  transition:
    opacity 0.32s ease,
    transform 0.42s cubic-bezier(0.22, 1, 0.36, 1);
}

.sheet-enter-from,
.sheet-leave-to {
  grid-template-rows: 0fr;
  opacity: 0;
}

.sheet-enter-from .sheet,
.sheet-leave-to .sheet {
  opacity: 0;
  transform: translateY(1.15rem) scale(0.97);
}

.sheet-enter-active .sheet > * {
  animation: sheet-item-in 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.sheet-enter-active .sheet > *:nth-child(1) {
  animation-delay: 0.06s;
}
.sheet-enter-active .sheet > *:nth-child(2) {
  animation-delay: 0.1s;
}
.sheet-enter-active .sheet > *:nth-child(3) {
  animation-delay: 0.14s;
}
.sheet-enter-active .sheet > *:nth-child(4) {
  animation-delay: 0.18s;
}
.sheet-enter-active .sheet > *:nth-child(5) {
  animation-delay: 0.22s;
}
.sheet-enter-active .sheet > *:nth-child(6) {
  animation-delay: 0.26s;
}

@keyframes sheet-item-in {
  from {
    opacity: 0;
    transform: translateY(0.55rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .sheet-enter-active,
  .sheet-leave-active,
  .sheet-enter-active .sheet,
  .sheet-leave-active .sheet {
    transition-duration: 0.01ms !important;
  }

  .sheet-enter-active .sheet > * {
    animation: none !important;
  }
}

.reveal {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 0.35rem;
  padding: env(safe-area-inset-top, 0px) 1.25rem env(safe-area-inset-bottom, 0px);
  background: color-mix(in srgb, #0b1a24 42%, transparent);
  backdrop-filter: blur(18px) saturate(1.35);
  -webkit-backdrop-filter: blur(18px) saturate(1.35);
  cursor: pointer;
}

.olivito[data-ui='material'] .reveal {
  background: color-mix(in srgb, #101820 48%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.reveal-glow {
  position: absolute;
  width: min(78vw, 28rem);
  height: min(78vw, 28rem);
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, var(--accent) 55%, transparent) 0%, transparent 68%);
  opacity: 0.85;
  pointer-events: none;
  animation: reveal-pulse 1.6s ease-in-out infinite;
}

.reveal-num {
  position: relative;
  margin: 0;
  font-size: min(78vw, 58vh, 22rem);
  font-weight: 800;
  letter-spacing: -0.06em;
  line-height: 0.85;
  color: #fff;
  text-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
  animation: reveal-pop 0.7s cubic-bezier(0.18, 1.25, 0.32, 1) both;
}

.reveal-sub {
  position: relative;
  margin: 0.35rem 0 0;
  font-size: clamp(0.95rem, 3.6vw, 1.25rem);
  font-weight: 600;
  letter-spacing: 0.04em;
  color: rgba(255, 255, 255, 0.78);
  text-align: center;
  animation: reveal-fade 0.55s ease 0.12s both;
}

.reveal-tip {
  position: relative;
  margin: 0.85rem 0 0;
  max-width: 18rem;
  font-size: 1rem;
  font-weight: 700;
  color: #ffd38a;
  text-align: center;
  animation: reveal-fade 0.55s ease 0.22s both;
}

.reveal-enter-active {
  transition: opacity 0.28s ease;
}

.reveal-leave-active {
  transition: opacity 0.32s ease;
}

.reveal-enter-from,
.reveal-leave-to {
  opacity: 0;
}

.reveal-enter-active .reveal-num {
  animation: reveal-pop 0.7s cubic-bezier(0.18, 1.25, 0.32, 1) both;
}

@keyframes reveal-pop {
  0% {
    opacity: 0;
    transform: scale(0.35) translateY(1.5rem);
  }
  55% {
    opacity: 1;
    transform: scale(1.08) translateY(0);
  }
  100% {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

@keyframes reveal-fade {
  from {
    opacity: 0;
    transform: translateY(0.6rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes reveal-pulse {
  0%,
  100% {
    transform: scale(0.92);
    opacity: 0.7;
  }
  50% {
    transform: scale(1.05);
    opacity: 1;
  }
}

/* —— Responsive —— */
@media (max-width: 380px) {
  .olivito {
    --pad-x: 0.5rem;
    --pad-y: 0.35rem;
  }

  .chrome {
    padding: 0.55rem 0.6rem;
  }

  .chip-btn {
    min-height: 2.05rem;
    padding: 0.35rem 0.7rem;
    font-size: 0.8rem;
  }

  .turn-pill {
    max-width: min(6.5rem, 34vw);
    font-size: 0.7rem;
  }

  .sheet {
    max-height: min(48vh, 20rem);
    padding: 0.7rem;
  }
}

@media (min-width: 720px) {
  .olivito {
    --chrome-max: 36rem;
    --pad-x: clamp(1rem, 4vw, 2rem);
  }

  .chrome {
    padding: 0.8rem 1rem;
  }

  .sheet {
    max-height: min(50vh, 28rem);
  }
}

@media (min-width: 1080px) {
  .olivito {
    --chrome-max: 40rem;
  }

  .stage {
    gap: 1rem;
  }
}

/* Landscape móvil / tablet */
@media (orientation: landscape) and (max-height: 520px) {
  .olivito {
    --pad-y: 0.28rem;
    --pad-x: clamp(0.45rem, 2vw, 1rem);
    gap: 0.28rem;
  }

  .chrome {
    padding: 0.4rem 0.65rem;
  }

  .brand {
    font-size: 0.9rem;
  }

  .meta {
    font-size: 0.62rem;
  }

  .chip-btn {
    min-height: 1.9rem;
    padding: 0.28rem 0.7rem;
    font-size: 0.78rem;
  }

  .turn-pill {
    max-width: 6rem;
    padding: 0.25rem 0.55rem;
    font-size: 0.68rem;
  }

  .status {
    font-size: 0.8rem;
  }

  .sheet {
    max-height: min(58vh, 14rem);
  }

  .reveal-num {
    font-size: min(48vw, 52vh, 14rem);
  }
}

.olivito[data-landscape='true'] .tray {
  padding: 0.15rem;
}

.olivito[data-landscape='true'] .breakdown {
  max-width: min(28rem, 90vw);
}

.chip-dot {
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 50%;
  background: #1c252c;
  flex-shrink: 0;
}

.javi-gate {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: calc(env(safe-area-inset-top, 0px) + 1rem) 1.1rem calc(env(safe-area-inset-bottom, 0px) + 1rem);
  background: color-mix(in srgb, #07141e 55%, transparent);
  backdrop-filter: blur(16px) saturate(1.3);
  -webkit-backdrop-filter: blur(16px) saturate(1.3);
}

.javi-gate-card {
  position: relative;
  width: min(100%, 22rem);
  padding: 1.6rem 1.25rem 1.35rem;
  border-radius: calc(var(--radius) + 0.35rem);
  background: color-mix(in srgb, var(--surface-solid) 92%, transparent);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
  text-align: center;
  overflow: hidden;
  animation: gate-pop 0.55s cubic-bezier(0.18, 1.2, 0.32, 1) both;
}

.javi-gate-orb {
  position: absolute;
  width: 12rem;
  height: 12rem;
  left: 50%;
  top: -4.5rem;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, var(--accent) 45%, transparent), transparent 70%);
  pointer-events: none;
  animation: gate-pulse 2.2s ease-in-out infinite;
}

.javi-gate-kicker {
  position: relative;
  margin: 0 0 0.45rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--muted);
  animation: gate-fade 0.5s ease 0.08s both;
}

.javi-gate-title {
  position: relative;
  margin: 0;
  font-size: clamp(1.35rem, 5.5vw, 1.75rem);
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--ink);
  animation: gate-fade 0.5s ease 0.14s both;
}

.javi-gate-sub {
  position: relative;
  margin: 0.65rem 0 0;
  font-size: 0.92rem;
  line-height: 1.4;
  color: var(--muted);
  animation: gate-fade 0.5s ease 0.2s both;
}

.javi-gate-actions {
  position: relative;
  display: grid;
  gap: 0.55rem;
  margin-top: 1.25rem;
  animation: gate-fade 0.5s ease 0.28s both;
}

.javi-gate-actions .chip-btn {
  width: 100%;
}

.gate-enter-active,
.gate-leave-active {
  transition: opacity 0.32s ease;
}

.gate-enter-active .javi-gate-card,
.gate-leave-active .javi-gate-card {
  transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease;
}

.gate-enter-from,
.gate-leave-to {
  opacity: 0;
}

.gate-enter-from .javi-gate-card,
.gate-leave-to .javi-gate-card {
  opacity: 0;
  transform: translateY(1.2rem) scale(0.94);
}

@keyframes gate-pop {
  from {
    opacity: 0;
    transform: translateY(1.4rem) scale(0.92);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes gate-fade {
  from {
    opacity: 0;
    transform: translateY(0.5rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes gate-pulse {
  0%,
  100% {
    opacity: 0.65;
    transform: translateX(-50%) scale(0.92);
  }
  50% {
    opacity: 1;
    transform: translateX(-50%) scale(1.06);
  }
}

</style>