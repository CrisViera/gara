const KEY = 'gara.outbox.v1'
const MAX = 50

function read() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function write(list) {
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)))
}

export function isNetworkError(err) {
  const msg = String(err?.message || err || '').toLowerCase()
  return (
    err?.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('load failed') ||
    msg.includes('offline')
  )
}

export function useOfflineQueue() {
  function list() {
    return read()
  }

  function enqueue(item) {
    const next = [
      {
        id: crypto.randomUUID(),
        text: String(item?.text || ''),
        image: item?.image || null,
        file: item?.file || null,
        pending: item?.pending || null,
        at: Date.now(),
      },
      ...read(),
    ]
    write(next)
    return next
  }

  function shift() {
    const [first, ...rest] = read()
    write(rest)
    return first || null
  }

  function clear() {
    write([])
  }

  return { list, enqueue, shift, clear }
}
