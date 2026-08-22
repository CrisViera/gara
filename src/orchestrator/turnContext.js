/** Adjunto y metadatos del turno en curso (un request). */
let turn = {};

export function setTurnContext(partial) {
  turn = { ...turn, ...partial };
}

export function getTurnContext() {
  return turn;
}

export function clearTurnContext() {
  turn = {};
}
