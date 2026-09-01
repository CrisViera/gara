const PREFIX = 'gara.conversations.snapshot.v1'

function key(userId) {
  return userId ? `${PREFIX}.${userId}` : PREFIX
}

export function saveConversationSnapshot(userId, conversations) {
  if (!userId || !Array.isArray(conversations)) return
  try {
    localStorage.setItem(
      key(userId),
      JSON.stringify({ at: Date.now(), conversations }),
    )
  } catch {
    /* quota */
  }
}

export function loadConversationSnapshot(userId) {
  if (!userId) return null
  try {
    const raw = localStorage.getItem(key(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed?.conversations) ? parsed.conversations : null
  } catch {
    return null
  }
}

export function clearConversationSnapshot(userId) {
  if (!userId) return
  try {
    localStorage.removeItem(key(userId))
  } catch {
    /* ignore */
  }
}
