const PREFIX = 'jasmantan.books.heavens-ledger.';

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Keep the current session usable if browser storage is unavailable.
  }
}

function legacyVolume() {
  try {
    const volume = Number(localStorage.getItem('reader-music-volume'));
    if (volume >= 5 && volume <= 65) return volume;
  } catch {}
  return 24;
}

export function readPreferences() {
  const raw = read('settings', {});
  return {
    font: raw.font === 'sans' ? 'sans' : 'serif',
    size: Number.isInteger(raw.size) && raw.size >= 16 && raw.size <= 26 ? raw.size : 18,
    theme: ['light', 'sepia'].includes(raw.theme) ? raw.theme : 'dark',
    music: raw.music === true,
    volume: typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 100 ? raw.volume : legacyVolume(),
  };
}

const isPosition = (value) => value && typeof value.chapterId === 'string' &&
  (typeof value.blockId === 'string' || value.blockId === null) &&
  Number.isInteger(value.offset) && value.offset >= 0;

export function readState() {
  const progress = read('progress', null);
  const completed = read('completed', []);
  return {
    progress: isPosition(progress) ? progress : null,
    completed: new Set(Array.isArray(completed) ? completed : []),
  };
}
