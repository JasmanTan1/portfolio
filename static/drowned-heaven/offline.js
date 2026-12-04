// A saved arc consists of chapter JSON, all referenced art, and optionally music.
export const CACHE_PREFIX = 'jt-drowned-heaven:public-1:';
export const SHELL_CACHE = CACHE_PREFIX + 'shell';
export const arcCacheName = (arcId) => CACHE_PREFIX + 'arc:' + arcId;
export const savedMarker = new URL('./saved-arc', import.meta.url).href;

export async function savedArcs(arcs) {
  const saved = new Map();
  if (!('caches' in globalThis)) return saved;
  const names = new Set(await caches.keys());
  for (const arc of arcs) {
    const name = arcCacheName(arc.id);
    if (!names.has(name)) continue;
    const cache = await caches.open(name);
    const marker = await cache.match(savedMarker);
    if (marker) saved.set(arc.id, await marker.text());
  }
  return saved;
}

export async function saveArc(arc, book, bookUrl, includeMusic, progress) {
  const cache = await caches.open(arcCacheName(arc.id));
  const assets = new Set();
  let done = 0;

  async function download(url) {
    const existing = await cache.match(url);
    if (existing) return existing;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Download unavailable');
    await cache.put(url, response.clone());
    return response;
  }

  for (const entry of arc.chapters) {
    const response = await download(bookUrl(entry.path));
    const chapter = await response.json();
    for (const block of chapter.blocks) {
      if (block.assetId) assets.add(block.assetId);
    }
    progress(++done, arc.chapters.length, 'chapters');
  }
  if (includeMusic) {
    for (const cue of Object.values(book.music.cues)) assets.add(cue.assetId);
  }
  done = 0;
  for (const id of assets) {
    await download(bookUrl(book.assets[id].path));
    progress(++done, assets.size, 'illustrations and audio');
  }
  await cache.put(savedMarker, new Response(includeMusic ? 'music' : 'text'));
}
