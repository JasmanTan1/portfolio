const cachePrefix = 'spirit-island-shell:' + self.registration.scope + ':'
// Bump the version whenever the app shell changes.
const cacheName = cachePrefix + 'v1'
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

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll([...shellUrls].map(url => new Request(url, { cache: 'reload' })))
  ))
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
    return (await cache.match(url.href)) ?? fetch(event.request)
  })())
})
