const cachePrefix = 'spirit-island-shell:' + self.registration.scope + ':'
// Bump the version whenever the app shell changes.
const cacheName = cachePrefix + 'v2'
const shell = [
  './',
  './index.html',
  './app.js',
  './logic.js',
  './data.js',
  './style.css',
  './fonts/fraunces.woff2',
  './fonts/nunitosans.woff2',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './sw.js',
]
const shellUrls = new Set(shell.map(path => new URL(path, self.registration.scope).href))
const networkFirst = new Set(['./', './index.html', './app.js', './data.js', './logic.js']
  .map(path => new URL(path, self.registration.scope).href))

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    await cache.addAll([...shellUrls].map(url => new Request(url, { cache: 'reload' })))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (event.request.mode === 'navigate') url.search = ''
  if (!shellUrls.has(url.href)) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    if (networkFirst.has(url.href)) {
      try {
        const response = await fetch(event.request, { cache: 'no-cache' })
        if (response.ok) {
          await cache.put(url.href, response.clone()).catch(() => {})
          return response
        }
        return (await cache.match(url.href)) ?? response
      } catch {
        return (await cache.match(url.href)) ?? Response.error()
      }
    }
    return (await cache.match(url.href)) ?? fetch(event.request)
  })())
})
