<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { formatDieValue } from '../lib/diceGames.js'

const JAVI = '/olivito/javi.png'

const props = defineProps({
  type: { type: String, default: 'd20' },
  value: { type: [Number, String], default: null },
  index: { type: Number, default: 0 },
  size: { type: Number, default: 5.4 },
  ui: { type: String, default: 'material' },
  /** Si false, puntos clásicos en vez de la cara de Javi */
  useJavi: { type: Boolean, default: false },
})

const rolling = ref(false)
const rotX = ref(-22)
const rotY = ref(28)
const rotZ = ref(0)
const lift = ref(0)

const IDLE = { x: -22, y: 28, z: 0 }

const isCube = computed(() => props.type === 'd6' || props.type === 'df')

const PIP_LAYOUT = {
  1: [5],
  2: [1, 9],
  3: [1, 5, 9],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
}

const cubeFaces = computed(() => {
  if (props.type === 'df') {
    return [
      { kind: 'fate', symbol: '+', pips: 1 },
      { kind: 'fate', symbol: '−', pips: 1 },
      { kind: 'fate', symbol: '0', pips: 0 },
      { kind: 'fate', symbol: '0', pips: 0 },
      { kind: 'fate', symbol: '+', pips: 1 },
      { kind: 'fate', symbol: '−', pips: 1 },
    ]
  }
  return [1, 2, 3, 4, 5, 6].map((n) => ({ kind: 'pips', n, cells: PIP_LAYOUT[n] }))
})

const showValue = computed(() => props.value != null && props.value !== '')

const polyPips = computed(() => {
  if (!showValue.value) return []
  const n = Number(props.value)
  if (!Number.isFinite(n) || n <= 0) return []
  if (n <= 6) return PIP_LAYOUT[n] || []
  return Array.from({ length: Math.min(n, 16) }, (_, i) => i + 1)
})

const polyOverflow = computed(() => {
  const n = Number(props.value)
  if (!Number.isFinite(n) || n <= 16) return 0
  return n - 16
})

function cubeTarget(face) {
  const map = {
    1: { x: 0, y: 0 },
    2: { x: 0, y: -90 },
    3: { x: 0, y: 180 },
    4: { x: 0, y: 90 },
    5: { x: -90, y: 0 },
    6: { x: 90, y: 0 },
    '+': { x: 0, y: 0 },
    '−': { x: 0, y: -90 },
    '0': { x: 0, y: 180 },
  }
  return map[face] || { x: 0, y: 0 }
}

function faceKey(type, value) {
  if (type === 'df') return formatDieValue(type, value)
  return String(value)
}

function polyShape(type) {
  if (type === 'd4') return 'tetra'
  if (type === 'd8') return 'octa'
  if (type === 'd10' || type === 'd100') return 'deca'
  if (type === 'd12') return 'dodeca'
  return 'icosa'
}

function nextAngle(current, targetBase, spins) {
  const turns = spins * 360
  let dest = targetBase + turns
  while (dest < current + 180) dest += 360
  while (dest > current + 720) dest -= 360
  return dest
}

async function rollTo(value) {
  rolling.value = true
  const spins = 3 + Math.floor(Math.random() * 3)

  if (isCube.value) {
    const key = faceKey(props.type, value)
    const target = cubeTarget(props.type === 'd6' ? Number(value) : key)
    lift.value = 36
    rotX.value = nextAngle(rotX.value, target.x + IDLE.x + 180, spins)
    rotY.value = nextAngle(rotY.value, target.y + IDLE.y + 140, spins)
    rotZ.value = nextAngle(rotZ.value, 90, Math.max(1, spins - 1))
    await wait(700)
    rotX.value = target.x + IDLE.x + spins * 360
    rotY.value = target.y + IDLE.y + spins * 360
    rotZ.value = IDLE.z
    lift.value = 0
    await wait(560)
  } else {
    lift.value = 36
    rotX.value = nextAngle(rotX.value, IDLE.x + 200, spins)
    rotY.value = nextAngle(rotY.value, IDLE.y + 260, spins)
    rotZ.value = nextAngle(rotZ.value, 120, spins)
    await wait(700)
    rotX.value = IDLE.x + spins * 360
    rotY.value = IDLE.y + spins * 360
    rotZ.value = IDLE.z
    lift.value = 0
    await wait(560)
  }

  rolling.value = false
  await nextTick()
}

function wait(ms) {
  return new Promise((r) => window.setTimeout(r, ms))
}

watch(
  () => props.type,
  () => {
    rotX.value = IDLE.x
    rotY.value = IDLE.y
    rotZ.value = IDLE.z
    lift.value = 0
  },
)

defineExpose({ rollTo })
</script>

<template>
  <div
    class="die-wrap"
    :data-ui="ui"
    :data-rolling="rolling ? 'true' : 'false'"
    :data-javi="useJavi ? 'true' : 'false'"
    :style="{
      '--die': `${size}rem`,
      '--half': `${size / 2}rem`,
    }"
  >
    <div class="die-shadow" aria-hidden="true" />
    <div
      class="die-scene"
      :class="{ rolling }"
      :style="{
        transform: `translateY(${-lift}px) rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg)`,
      }"
    >
      <div v-if="isCube" class="cube">
        <div
          v-for="(face, i) in cubeFaces"
          :key="i"
          class="face"
          :data-face="i + 1"
          :data-fate="face.kind === 'fate' ? face.symbol : undefined"
        >
          <div class="face-inner">
            <div v-if="face.kind === 'pips'" class="pips">
              <span
                v-for="cell in 9"
                :key="cell"
                class="pip-slot"
                :data-on="face.cells.includes(cell) ? 'true' : 'false'"
              >
                <img
                  v-if="useJavi && face.cells.includes(cell)"
                  :src="JAVI"
                  alt=""
                  class="javi"
                  draggable="false"
                />
                <span v-else-if="face.cells.includes(cell)" class="dot" aria-hidden="true" />
              </span>
            </div>
            <div v-else class="fate-face">
              <img
                v-if="useJavi && face.pips > 0"
                :src="JAVI"
                alt=""
                class="javi fate"
                draggable="false"
              />
              <span v-else-if="face.pips > 0" class="dot fate-dot" aria-hidden="true" />
              <span class="fate-sym">{{ face.symbol }}</span>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="poly" :data-shape="polyShape(type)">
        <div class="poly-core">
          <template v-if="!showValue">
            <img v-if="useJavi" :src="JAVI" alt="" class="javi solo" draggable="false" />
            <span v-else class="poly-blank">{{ type.toUpperCase() }}</span>
            <span v-if="useJavi" class="poly-tag">{{ type.toUpperCase() }}</span>
          </template>
          <template v-else-if="Number(value) <= 6">
            <div class="pips poly-pips">
              <span
                v-for="cell in 9"
                :key="cell"
                class="pip-slot"
                :data-on="polyPips.includes(cell) ? 'true' : 'false'"
              >
                <img
                  v-if="useJavi && polyPips.includes(cell)"
                  :src="JAVI"
                  alt=""
                  class="javi"
                  draggable="false"
                />
                <span v-else-if="polyPips.includes(cell)" class="dot" aria-hidden="true" />
              </span>
            </div>
          </template>
          <template v-else>
            <div v-if="useJavi" class="javi-grid">
              <img
                v-for="n in Math.min(Number(value), 16)"
                :key="n"
                :src="JAVI"
                alt=""
                class="javi tiny"
                draggable="false"
              />
            </div>
            <span v-else class="poly-num-lg">{{ value }}</span>
            <span v-if="polyOverflow && useJavi" class="poly-more">+{{ polyOverflow }}</span>
            <span v-if="useJavi" class="poly-num-sm">{{ value }}</span>
          </template>
        </div>
        <div class="poly-side s1" />
        <div class="poly-side s2" />
        <div class="poly-side s3" />
        <div class="poly-side s4" />
        <div class="poly-cap top" />
        <div class="poly-cap bottom" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.die-wrap {
  position: relative;
  /* Cubo rotado (idle ~22°/28°) necesita ~√3 del lado; si no, se recorta abajo */
  width: calc(var(--die) * 1.95);
  height: calc(var(--die) * 1.95);
  perspective: 1100px;
  perspective-origin: 50% 45%;
  display: grid;
  place-items: center;
  overflow: visible;
}

.die-shadow {
  position: absolute;
  left: 50%;
  bottom: 12%;
  z-index: 0;
  width: 58%;
  height: 12%;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(ellipse, rgba(28, 37, 44, 0.28) 0%, transparent 70%);
  pointer-events: none;
}

.die-wrap[data-ui='glass'] .die-shadow {
  background: radial-gradient(ellipse, rgba(20, 100, 160, 0.3) 0%, transparent 72%);
}

.die-scene {
  position: relative;
  z-index: 1;
  width: var(--die);
  height: var(--die);
  margin-bottom: 4%;
  transform-style: preserve-3d;
  transition: transform 0.85s cubic-bezier(0.22, 1.05, 0.36, 1);
  will-change: transform;
}

.die-scene.rolling {
  transition: transform 0.68s cubic-bezier(0.35, 0.05, 0.55, 0.95);
}

.cube,
.poly {
  width: 100%;
  height: 100%;
  position: relative;
  transform-style: preserve-3d;
}

.face {
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  padding: 0;
  border-radius: 0;
  overflow: hidden;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
  transform-style: flat;
  /* isolation ayuda a que overflow clippe en capas 3D */
  isolation: isolate;
}

.face-inner {
  position: absolute;
  inset: 10%;
  box-sizing: border-box;
  display: grid;
  place-items: center;
  overflow: hidden;
  contain: paint;
}

.die-wrap[data-ui='material'] .face,
.die-wrap[data-ui='material'] .poly-core {
  background: linear-gradient(155deg, #ffffff 0%, #eef2f6 55%, #e2e8ee 100%);
  border: 1px solid rgba(28, 37, 44, 0.12);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.95),
    inset 0 -8px 16px rgba(28, 37, 44, 0.04);
}

.die-wrap[data-ui='material'] .poly-side,
.die-wrap[data-ui='material'] .poly-cap {
  background: linear-gradient(180deg, #e8ecf1, #cfd6de);
  border: 1px solid rgba(28, 37, 44, 0.12);
}

.die-wrap[data-ui='material'] .poly-cap.bottom {
  background: linear-gradient(180deg, #c5ced8, #aeb8c4);
}

.die-wrap[data-ui='glass'] .face,
.die-wrap[data-ui='glass'] .poly-core {
  background: linear-gradient(155deg, #f7fcff 0%, #e4f4fc 50%, #d5eefc 100%);
  border: 1px solid rgba(120, 180, 220, 0.35);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.98),
    inset 0 -8px 16px rgba(40, 120, 170, 0.06);
}

.die-wrap[data-ui='glass'] .poly-side,
.die-wrap[data-ui='glass'] .poly-cap {
  background: linear-gradient(180deg, #d8eefb, #b4d8ee);
  border: 1px solid rgba(255, 255, 255, 0.4);
}

.die-wrap[data-ui='glass'] .poly-cap.bottom {
  background: linear-gradient(180deg, #9ec9e4, #7eb4d6);
}

.die-wrap[data-ui='material'] .face[data-face='2'],
.die-wrap[data-ui='material'] .face[data-face='4'] {
  background: linear-gradient(155deg, #f7f9fb 0%, #e6ebf1 55%, #d9e0e8 100%);
}

.die-wrap[data-ui='material'] .face[data-face='3'],
.die-wrap[data-ui='material'] .face[data-face='6'] {
  background: linear-gradient(155deg, #eef2f6 0%, #dce3ea 55%, #cfd8e2 100%);
}

.die-wrap[data-ui='glass'] .face[data-face='2'],
.die-wrap[data-ui='glass'] .face[data-face='4'] {
  background: linear-gradient(155deg, #eef8fd 0%, #d4ebf8 50%, #c4e2f3 100%);
}

.die-wrap[data-ui='glass'] .face[data-face='3'],
.die-wrap[data-ui='glass'] .face[data-face='6'] {
  background: linear-gradient(155deg, #e2f2fb 0%, #c5e3f4 50%, #b0d7ec 100%);
}

.face[data-face='1'] { transform: rotateY(0deg) translateZ(calc(var(--half) + 0.35px)); }
.face[data-face='2'] { transform: rotateY(90deg) translateZ(calc(var(--half) + 0.35px)); }
.face[data-face='3'] { transform: rotateY(180deg) translateZ(calc(var(--half) + 0.35px)); }
.face[data-face='4'] { transform: rotateY(-90deg) translateZ(calc(var(--half) + 0.35px)); }
.face[data-face='5'] { transform: rotateX(90deg) translateZ(calc(var(--half) + 0.35px)); }
.face[data-face='6'] { transform: rotateX(-90deg) translateZ(calc(var(--half) + 0.35px)); }

.pips {
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(0, 1fr));
  gap: clamp(2px, 5%, 0.4rem);
  place-items: center;
  overflow: hidden;
}

.pip-slot {
  box-sizing: border-box;
  width: 92%;
  height: 92%;
  max-width: 100%;
  max-height: 100%;
  min-width: 0;
  min-height: 0;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 0;
}

.pip-slot[data-on='false'] {
  visibility: hidden;
}

.javi {
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: center;
  background: transparent;
  display: block;
  pointer-events: none;
  border-radius: 0;
}

.dot {
  width: 58%;
  height: 58%;
  max-width: 1.35rem;
  max-height: 1.35rem;
  border-radius: 50%;
  background: radial-gradient(circle at 32% 28%, #4a5560 0%, #1c252c 70%);
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.25);
  display: block;
}

.die-wrap[data-ui='glass'] .dot {
  background: radial-gradient(circle at 32% 28%, #2a6f92 0%, #0d3a52 72%);
}

.dot.fate-dot {
  width: 42%;
  height: 42%;
  max-width: 2.4rem;
  max-height: 2.4rem;
}

.poly-blank {
  font-size: 0.85rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: #6b6560;
}

.poly-num-lg {
  font-size: clamp(1.4rem, 8vw, 2.4rem);
  font-weight: 800;
  color: #1a1714;
  line-height: 1;
}

.javi.solo {
  width: 68%;
  height: 68%;
  object-fit: contain;
  border-radius: 0;
}

.javi.fate {
  width: 64%;
  height: 64%;
  max-width: 5rem;
  max-height: 6rem;
  object-fit: contain;
  border-radius: 0;
}

.javi.tiny {
  width: 1.15rem;
  height: 1.45rem;
  object-fit: contain;
  border-radius: 0;
}

.fate-face {
  position: relative;
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
}

.fate-sym {
  position: absolute;
  bottom: 4%;
  right: 4%;
  font-size: 0.85rem;
  font-weight: 800;
  color: #1a1714;
  background: rgba(255, 255, 255, 0.9);
  border-radius: 999px;
  width: 1.1rem;
  height: 1.1rem;
  display: grid;
  place-items: center;
  line-height: 1;
}

.face[data-fate='0'] .fate-face {
  opacity: 0.45;
}

.poly-core {
  position: absolute;
  inset: 12%;
  display: grid;
  place-content: center;
  gap: 0.15rem;
  border-radius: 0.65rem;
  transform: translateZ(calc(var(--die) * 0.25));
  z-index: 2;
  padding: 0.45rem;
  overflow: hidden;
  backface-visibility: hidden;
}

.poly[data-shape='tetra'] .poly-core {
  clip-path: polygon(50% 4%, 96% 88%, 4% 88%);
  inset: 8%;
}

.poly[data-shape='octa'] .poly-core {
  clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
  border-radius: 0;
}

.poly[data-shape='deca'] .poly-core {
  border-radius: 40% / 28%;
}

.poly[data-shape='icosa'] .poly-core {
  clip-path: polygon(50% 0%, 92% 25%, 92% 75%, 50% 100%, 8% 75%, 8% 25%);
  border-radius: 0.2rem;
}

.poly-pips {
  width: 78%;
  height: 78%;
}

.javi-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.12rem;
  max-width: 78%;
}

.poly-num-sm {
  font-size: 0.75rem;
  font-weight: 800;
  color: #1a1714;
  text-align: center;
}

.poly-more {
  font-size: 0.6rem;
  font-weight: 700;
  color: #6b6560;
}

.poly-tag {
  font-size: 0.55rem;
  letter-spacing: 0.12em;
  color: #6b6560;
  text-transform: uppercase;
  text-align: center;
}

.poly-side {
  position: absolute;
  inset: 18% 8%;
  border-radius: 0;
  opacity: 0.95;
  backface-visibility: hidden;
}

.poly-side.s1 { transform: rotateY(72deg) translateZ(calc(var(--die) * 0.39)); }
.poly-side.s2 { transform: rotateY(-72deg) translateZ(calc(var(--die) * 0.39)); }
.poly-side.s3 { transform: rotateY(144deg) translateZ(calc(var(--die) * 0.39)); }
.poly-side.s4 { transform: rotateY(-144deg) translateZ(calc(var(--die) * 0.39)); }

.poly-cap {
  position: absolute;
  left: 18%;
  right: 18%;
  height: 42%;
  backface-visibility: hidden;
}

.poly-cap.top {
  top: 4%;
  transform: rotateX(78deg) translateZ(calc(var(--die) * 0.2));
  border-radius: 50% 50% 20% 20%;
}

.poly-cap.bottom {
  bottom: 4%;
  transform: rotateX(-78deg) translateZ(calc(var(--die) * 0.2));
  border-radius: 20% 20% 50% 50%;
}
</style>
