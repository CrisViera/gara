export const DICE_TYPES = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100', 'df']

const STD = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20']

/** players: null = no turnos; { min, max } = modo multi viable */
export const GAMES = [
  { key: 'dnd', name: 'Dungeons & Dragons', dice: STD, defaultType: 'd20', defaultCount: 1, players: { min: 2, max: 6 } },
  { key: 'pathfinder', name: 'Pathfinder', dice: STD, defaultType: 'd20', defaultCount: 1, players: { min: 2, max: 6 } },
  { key: 'coc', name: 'La Llamada de Cthulhu', dice: ['d100', 'd10', 'd6'], defaultType: 'd100', defaultCount: 1, players: { min: 2, max: 6 } },
  { key: 'vampire', name: 'Vampiro: la Mascarada', dice: ['d10'], defaultType: 'd10', defaultCount: 5, players: { min: 2, max: 6 } },
  { key: 'savage', name: 'Savage Worlds', dice: ['d4', 'd6', 'd8', 'd10', 'd12'], defaultType: 'd6', defaultCount: 1, players: { min: 2, max: 6 } },
  { key: 'gurps', name: 'GURPS', dice: ['d6'], defaultType: 'd6', defaultCount: 3, players: { min: 2, max: 6 } },
  { key: 'fate', name: 'FATE', dice: ['df'], defaultType: 'df', defaultCount: 4, players: { min: 2, max: 6 } },
  { key: 'pbta', name: 'Powered by the Apocalypse', dice: ['d6'], defaultType: 'd6', defaultCount: 2, players: { min: 2, max: 6 } },
  { key: 'blades', name: 'Blades in the Dark', dice: ['d6'], defaultType: 'd6', defaultCount: 2, players: { min: 2, max: 6 } },
  { key: 'cyberpunk', name: 'Cyberpunk RED', dice: ['d10'], defaultType: 'd10', defaultCount: 1, players: { min: 2, max: 6 } },
  { key: 'warhammer', name: 'Warhammer 40K', dice: ['d6'], defaultType: 'd6', defaultCount: 10, players: { min: 2, max: 4 } },
  { key: 'shadowrun', name: 'Shadowrun', dice: ['d6'], defaultType: 'd6', defaultCount: 6, players: { min: 2, max: 6 } },
  { key: 'laser', name: 'Lasers & Feelings', dice: ['d6'], defaultType: 'd6', defaultCount: 1, players: { min: 2, max: 6 } },
  { key: 'starwars', name: 'Star Wars (FFG)', dice: ['d6', 'd8', 'd12'], defaultType: 'd8', defaultCount: 1, players: { min: 2, max: 6 } },
  { key: 'yahtzee', name: 'Yahtzee', dice: ['d6'], defaultType: 'd6', defaultCount: 5, players: { min: 2, max: 8 } },
  { key: 'parchis', name: 'Parchís', dice: ['d6'], defaultType: 'd6', defaultCount: 1, players: { min: 2, max: 4 } },
  { key: 'parcheesi', name: 'Parcheesi', dice: ['d6'], defaultType: 'd6', defaultCount: 2, players: { min: 2, max: 4 } },
  { key: 'ludo', name: 'Ludo', dice: ['d6'], defaultType: 'd6', defaultCount: 1, players: { min: 2, max: 4 } },
  { key: 'monopoly', name: 'Monopoly', dice: ['d6'], defaultType: 'd6', defaultCount: 2, players: { min: 2, max: 8 } },
  { key: 'risk', name: 'Risk', dice: ['d6'], defaultType: 'd6', defaultCount: 3, players: { min: 2, max: 6 } },
  { key: 'catan', name: 'Catan', dice: ['d6'], defaultType: 'd6', defaultCount: 2, players: { min: 2, max: 4 } },
  { key: 'magic', name: 'Magic: The Gathering', dice: ['d20', 'd6'], defaultType: 'd20', defaultCount: 1, players: { min: 2, max: 4 } },
  { key: 'pokemon', name: 'Pokémon TCG', dice: ['d6'], defaultType: 'd6', defaultCount: 1, players: { min: 2, max: 2 } },
  { key: 'osr', name: 'OSR (Old School)', dice: ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'], defaultType: 'd20', defaultCount: 1, players: { min: 2, max: 6 } },
  { key: 'libre', name: 'Libre', dice: DICE_TYPES, defaultType: 'd6', defaultCount: 1, players: { min: 2, max: 8 } },
]

export function rollOne(type) {
  if (type === 'df') {
    return [-1, 0, 1][Math.floor(Math.random() * 3)]
  }
  if (type === 'd100') {
    return Math.floor(Math.random() * 100) + 1
  }
  const sides = Number.parseInt(String(type).replace('d', ''), 10)
  if (!Number.isFinite(sides) || sides <= 1) return 1
  return Math.floor(Math.random() * sides) + 1
}

export function formatDieValue(type, value) {
  if (type !== 'df') return String(value)
  if (value > 0) return '+'
  if (value < 0) return '−'
  return '0'
}

/** Si true, el mismo jugador tira otra vez */
export function keepsTurn(gameKey, values) {
  if (!values?.length) return false
  if (gameKey === 'parchis' || gameKey === 'ludo') {
    return values.includes(6)
  }
  if (gameKey === 'parcheesi' || gameKey === 'monopoly') {
    return values.length >= 2 && values[0] === values[1]
  }
  return false
}

export function defaultPlayerNames(count = 2) {
  return Array.from({ length: count }, (_, i) => `Jugador ${i + 1}`)
}

export function normalizePlayerNames(names, min, max) {
  const list = (Array.isArray(names) ? names : [])
    .map((n) => String(n ?? '').trim())
    .filter(Boolean)
  const capped = list.slice(0, max)
  while (capped.length < min) {
    capped.push(`Jugador ${capped.length + 1}`)
  }
  return capped
}

export function loadOlivitoPrefs() {
  try {
    const raw = localStorage.getItem('olivito.prefs')
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function saveOlivitoPrefs(prefs) {
  try {
    localStorage.setItem('olivito.prefs', JSON.stringify(prefs))
  } catch {
    /* ignore */
  }
}

const HISTORY_KEY = 'olivito.history'
const HISTORY_MAX = 48

export function loadOlivitoHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const list = JSON.parse(raw)
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function saveOlivitoHistory(entries) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify((entries || []).slice(0, HISTORY_MAX)))
  } catch {
    /* ignore */
  }
}

export function pushOlivitoHistory(entry) {
  const next = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      at: Date.now(),
      ...entry,
    },
    ...loadOlivitoHistory(),
  ].slice(0, HISTORY_MAX)
  saveOlivitoHistory(next)
  return next
}

export function clearOlivitoHistory() {
  saveOlivitoHistory([])
  return []
}

export function shuffleArray(list) {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

