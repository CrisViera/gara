export async function consumeShareTarget() {
  const params = new URLSearchParams(window.location.search)
  const fromQuery = {
    title: params.get('title') || '',
    text: params.get('text') || '',
    url: params.get('url') || '',
    image: '',
  }
  let fromCache = null
  if (params.get('shared') === '1' && typeof caches !== 'undefined') {
    try {
      const cache = await caches.open('gara-share-v1')
      const res = await cache.match('/share-payload')
      if (res) {
        fromCache = await res.json()
        await cache.delete('/share-payload')
      }
    } catch {
      /* ignore */
    }
  }
  const raw = fromCache || fromQuery
  const text = [raw.text, raw.title, raw.url].filter(Boolean).join('\n').trim()
  const image = raw.image && String(raw.image).startsWith('data:') ? raw.image : ''
  if (params.has('text') || params.has('title') || params.has('url') || params.get('shared') === '1') {
    history.replaceState({}, '', window.location.pathname)
  }
  if (!text && !image) return null
  return { text, image }
}
