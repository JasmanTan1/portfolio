import { CACHE_PREFIX, savedMarker } from './offline.js';

const SHELL_CACHE = CACHE_PREFIX + 'shell-v2';
const scope = new URL(self.registration.scope);
const shell = [
  'index.html', 'reader.css', 'reader.js', 'reading.js', 'view.js', 'storage.js', 'inline.js',
  'position.js', 'scene-music.js', 'offline.js', 'public-1/manifest.json',
  'fonts/literata-normal.woff2', 'fonts/literata-italic.woff2', 'fonts/marcellus-normal.woff2',
  '/favicon.svg',
];
const shellUrls = new Set(shell.map((path) => new URL(path, scope).href));
const index = new URL('index.html', scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll([...shellUrls].map((url) => new Request(url, { cache: 'reload' })));
    const manifest = await (await cache.match(new URL('public-1/manifest.json', scope))).json();
    await cache.add(new URL('public-1/' + manifest.assets[manifest.cover.assetId].path, scope));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await caches.delete(CACHE_PREFIX + 'shell');
    await self.clients.claim();
  })());
});

async function cachedResponse(request, navigation) {
  const shellCache = await caches.open(SHELL_CACHE);
  if (navigation) return shellCache.match(index);
  const shared = await shellCache.match(request);
  if (shared) return shared;
  for (const name of await caches.keys()) {
    if (!name.startsWith(CACHE_PREFIX + 'arc:')) continue;
    const arc = await caches.open(name);
    if (!await arc.match(savedMarker)) continue;
    const response = await arc.match(request);
    if (response) return response;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const navigation = request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === new URL(index).pathname);
  const bundle = url.origin === scope.origin && url.pathname.startsWith(scope.pathname + 'public-1/');
  if (request.method !== 'GET' || (!navigation && !shellUrls.has(url.href) && !bundle)) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok || response.status < 500) return response;
      return await cachedResponse(request, navigation) ?? response;
    } catch {
      return await cachedResponse(request, navigation) ?? new Response('Not available offline', { status: 503 });
    }
  })());
});
