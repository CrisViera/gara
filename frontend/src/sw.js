/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { clientsClaim } from 'workbox-core'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { NetworkFirst, NetworkOnly } from 'workbox-strategies'

self.skipWaiting()
clientsClaim()
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkOnly(),
)
registerRoute(
  ({ url }) => url.pathname === '/health',
  new NetworkFirst({ cacheName: 'gara-health', networkTimeoutSeconds: 3 }),
)

function isDadoScope() {
  const host = self.location.hostname || ''
  return host === 'olivito.cristianvieracruz.es' || host === 'olivito.localhost'
}

registerRoute(
  new NavigationRoute(createHandlerBoundToURL(isDadoScope() ? 'dado.html' : 'index.html'), {
    denylist: [/^\/api\//, /^\/share$/],
  }),
)

self.addEventListener('push', (event) => {
  const appName = isDadoScope() ? 'Dado' : 'Gara'
  let payload = { title: appName, body: '', tag: appName.toLowerCase(), url: '/' }
  try {
    if (event.data) payload = { ...payload, ...event.data.json() }
  } catch {
    /* ignore */
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || appName, {
      body: payload.body || '',
      tag: payload.tag || appName.toLowerCase(),
      data: { url: payload.url || '/', notificationId: payload.notificationId || null },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = event.notification.data?.url || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const hit = list.find((c) => 'focus' in c)
      if (hit) {
        hit.postMessage({ type: 'gara-open', url: target })
        return hit.focus()
      }
      return self.clients.openWindow(target)
    }),
  )
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method === 'POST' && url.pathname === '/share') {
    event.respondWith(handleShare(event.request))
  }
})

async function handleShare(request) {
  try {
    const formData = await request.formData()
    const title = String(formData.get('title') || '')
    const text = String(formData.get('text') || '')
    const link = String(formData.get('url') || '')
    const file = formData.get('media')
    let image = ''
    if (file && typeof file.arrayBuffer === 'function' && file.size) {
      const buf = await file.arrayBuffer()
      const bytes = new Uint8Array(buf)
      let binary = ''
      const chunk = 8192
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
      }
      image = `data:${file.type || 'image/jpeg'};base64,${btoa(binary)}`
    }
    const cache = await caches.open('gara-share-v1')
    await cache.put(
      '/share-payload',
      new Response(JSON.stringify({ title, text, url: link, image, at: Date.now() }), {
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  } catch {
    /* ignore */
  }
  return Response.redirect('/?shared=1', 303)
}
