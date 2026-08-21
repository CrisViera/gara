const STORAGE_PREFIX = 'gara.conversations.v2'
const WELCOME = 'Soy Gara, ¿en qué puedo ayudarte?'

let ownerId = null

function uid() {
  return crypto.randomUUID()
}

function storageKey() {
  return ownerId ? `${STORAGE_PREFIX}.${ownerId}` : STORAGE_PREFIX
}

function blankConversation() {
  return {
    id: uid(),
    title: 'Nueva conversación',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    pending: null,
    messages: [
      {
        id: uid(),
        role: 'gara',
        text: WELCOME,
      },
    ],
  }
}

function loadAll() {
  try {
    const raw = localStorage.getItem(storageKey())
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function persist(list) {
  localStorage.setItem(storageKey(), JSON.stringify(list))
}

export function setConversationOwner(userId) {
  ownerId = userId || null
}

export function useConversations() {
  function ensureSeed() {
    const all = loadAll()
    if (all.length === 0) {
      const seed = [blankConversation()]
      persist(seed)
      return seed
    }
    return all
  }

  return {
    list: () => ensureSeed(),
    get(id) {
      return loadAll().find((c) => c.id === id) || null
    },
    create() {
      const all = loadAll()
      const next = blankConversation()
      all.unshift(next)
      persist(all)
      return next
    },
    save(conversation) {
      const all = loadAll()
      const idx = all.findIndex((c) => c.id === conversation.id)
      const copy = {
        ...conversation,
        updatedAt: Date.now(),
    title: conversation.titleLocked
      ? conversation.title || deriveTitle(conversation)
      : deriveTitle(conversation),
    titleLocked: Boolean(conversation.titleLocked),
      }
      if (idx === -1) all.unshift(copy)
      else all[idx] = copy
      persist(all)
      return copy
    },
    remove(id) {
      const all = loadAll().filter((c) => c.id !== id)
      if (all.length === 0) {
        const fresh = blankConversation()
        persist([fresh])
        return fresh
      }
      persist(all)
      return all[0]
    },
    blankConversation,
  }
}

function deriveTitle(conversation) {
  const firstUser = (conversation.messages || []).find((m) => m.role === 'user')
  if (!firstUser?.text) return conversation.title || 'Nueva conversación'
  const t = firstUser.text.trim().replace(/\s+/g, ' ')
  return t.length > 42 ? `${t.slice(0, 42)}…` : t
}
