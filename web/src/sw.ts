/// <reference lib="webworker" />
/**
 * The service worker: makes the app installable and work offline.
 *
 * - The app shell (HTML, JS, CSS, fonts, icons) is precached.
 * - The Python runtime (Pyodide, pandas, the statistics core: ~20 MB) is cached on
 *   first use and then served from the cache, so the second visit starts offline.
 * - Files shared to the installed app (Android share sheet) are stashed in a cache
 *   and picked up by the start page. They never leave the device.
 */
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> }

const SHARE_CACHE = 'share-target'

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || !url.pathname.endsWith('/share-target')) return
  event.respondWith(
    (async () => {
      const form = await event.request.formData()
      const cache = await caches.open(SHARE_CACHE)
      for (const request of await cache.keys()) await cache.delete(request)
      const files = form.getAll('files').filter((f): f is File => f instanceof File)
      await Promise.all(files.map((file, i) => cache.put(new URL(`shared/${i}/${encodeURIComponent(file.name)}`, self.registration.scope).href, new Response(file))))
      return Response.redirect(`${self.registration.scope}#/?shared=1`, 303)
    })(),
  )
})

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
// Control the page right away on the first visit, so the Python runtime the page
// loads next is already cached (updates still wait for the user, see pwa.tsx).
clientsClaim()

// Pyodide, its packages and the core wheel have versioned/hashed URLs: cache first.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && /\/(pyodide|py)\//.test(url.pathname) && !url.pathname.endsWith('/manifest.json'),
  new CacheFirst({ cacheName: 'python-runtime', plugins: [new ExpirationPlugin({ maxEntries: 40, purgeOnQuotaError: true })] }),
)

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting()
})
