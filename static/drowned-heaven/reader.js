import { chapterStart } from './position.js';
import { createSceneMusic } from './scene-music.js';
import { readPreferences, readState, save } from './storage.js';
import { backLink, button, dialogView, el, icon, lightbox, settings } from './view.js';
import { chapterHash, chapterView } from './reading.js';
import { savedArcs, saveArc } from './offline.js';

const root = document.querySelector('#reader');
const host = document.querySelector('#view');
const dialog = document.querySelector('#reader-dialog');
const notice = document.querySelector('#reader-notice');
const bookUrl = (path) => new URL('./public-1/' + path, import.meta.url).href;

async function get(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Reader content unavailable');
  return response.json();
}

const worker = 'serviceWorker' in navigator && 'caches' in window
  ? navigator.serviceWorker.register('./sw.js', { type: 'module' })
    .then(() => navigator.serviceWorker.ready).then(() => true, () => false)
  : Promise.resolve(false);

function showError(message, retry, back = '#book') {
  const tryAgain = button('Try again', { class: 'bk-pill' }, 'Try again');
  tryAgain.onclick = retry;
  host.replaceChildren(el('div', { class: 'bk-reader-wait' }, backLink(back),
    el('p', { role: 'alert' }, message), tryAgain));
}

function start(book) {
  const entries = new Map(book.arcs.flatMap((arc) => arc.chapters.map((entry) => [entry.number, entry])));
  const entryById = new Map([...entries.values()].map((entry) => [entry.id, entry]));
  const arcsByChapter = new Map(book.arcs.flatMap((arc) => arc.chapters.map((entry) => [entry.id, arc.id])));
  const assetUrl = (id) => bookUrl(book.assets[id].path);
  const cover = () => el('img', { src: assetUrl(book.cover.assetId), alt: book.cover.alt });
  const state = readState();
  const preferences = readPreferences();
  let saved = new Map();
  let reading;
  let request;
  let musicErrorTimer;
  let download;
  let downloadMessage = '';
  let updateDownloadPanel;
  const player = createSceneMusic(book, assetUrl, () => showNotice(navigator.onLine
    ? 'Scene music is unavailable.' : 'Scene music was not saved.'));

  function showNotice(message) {
    clearTimeout(musicErrorTimer);
    notice.hidden = false;
    notice.textContent = message;
    musicErrorTimer = setTimeout(() => { notice.hidden = true; }, 4000);
  }

  function applyPreferences() {
    root.dataset.theme = preferences.theme;
    root.dataset.font = preferences.font;
    root.style.setProperty('--bk-text-size', preferences.size + 'px');
  }
  applyPreferences();

  function changePreferences(next) {
    const changesLayout = next.font !== undefined || next.size !== undefined;
    if (changesLayout) reading?.flush();
    Object.assign(preferences, next);
    applyPreferences();
    save('settings', preferences);
    if (next.volume !== undefined) player.setVolume(next.volume);
    if (changesLayout) reading?.restore();
  }

  const app = {
    book, entries, preferences, assetUrl,
    bookmarks: state.bookmarks,
    completed: state.completed,
    controlsShown: true,
    musicOn: false,
    setCue: player.setCue,
    record(position) {
      state.progress = position;
      save('progress', position);
    },
    markRead(id) {
      state.completed.add(id);
      save('completed', [...state.completed]);
    },
    changeBookmark(position, match) {
      if (match) state.bookmarks.splice(state.bookmarks.indexOf(match), 1);
      else state.bookmarks.unshift(position);
      save('bookmarks', state.bookmarks);
    },
    zoom: (art) => lightbox(dialog, assetUrl, book, art),
    settings: (toggle) => settings(dialog, preferences, changePreferences, app.musicOn, toggle),
    contents: showContents,
    available: (entry) => navigator.onLine || saved.has(arcsByChapter.get(entry.id)),
    toggleMusic(cue) {
      notice.hidden = true;
      if (app.musicOn) {
        player.stop();
        app.musicOn = false;
        changePreferences({ music: false });
      } else if (player.start(preferences.volume, cue)) {
        app.musicOn = true;
        changePreferences({ music: true });
      } else showNotice('Scene music is unavailable.');
      reading?.updateMusic();
      return app.musicOn;
    },
  };

  function menuButton(label, glyph, action) {
    const control = button(label, { class: 'bk-pill' }, icon(glyph), label);
    control.onclick = action;
    return control;
  }

  function showBook() {
    player.stop();
    app.musicOn = false;
    const resume = entryById.get(state.progress?.chapterId);
    const open = el('a', { class: 'bk-primary', href: chapterHash(resume ?? entries.get(1)) },
      resume ? 'Continue' : 'Read chapter 1');
    const tools = el('div', { class: 'bk-pills' },
      menuButton('Chapters', 'contents', () => showContents(resume?.number)),
      ...(state.bookmarks.length ? [menuButton('Bookmarks', 'bookmark', showBookmarks)] : []),
      menuButton('Download', 'download', showDownloads));
    const info = el('div', { class: 'bk-book-info' }, el('h1', {}, book.title),
      el('p', { class: 'bk-byline' }, `${book.author} · ${entries.size} chapters`),
      el('p', { class: 'bk-synopsis' }, book.synopsis), open,
      ...(resume ? [el('p', { class: 'bk-byline' }, `Chapter ${resume.number} · ${resume.title}`)] : []), tools);
    const screen = el('div', { class: 'bk-book-screen' },
      el('header', { class: 'bk-book-top' }, backLink('/', 'Portfolio')),
      el('div', { class: 'bk-book' }, el('div', { class: 'bk-book-art' }, cover()), info));
    host.replaceChildren(screen);
    open.focus({ preventScroll: true });
  }

  function showContents(from) {
    const resume = entryById.get(state.progress?.chapterId);
    let selected = book.arcs.findIndex((arc) => arc.chapters.some((entry) => entry.number === (from ?? resume?.number)));
    selected = Math.max(0, selected);
    const tabs = el('div', { class: 'bk-arc-picker', role: 'group', 'aria-label': 'Arcs' });
    const chapters = el('ol', { class: 'bk-chapter-grid' });

    function choose(index) {
      const arc = book.arcs[index];
      for (const [at, tab] of [...tabs.children].entries()) tab.setAttribute('aria-pressed', at === index);
      chapters.replaceChildren(...arc.chapters.map((entry) => {
        const items = [el('span', { class: 'bk-chapter-number' }, String(entry.number)),
          el('span', { class: 'bk-chapter-name' }, entry.title)];
        if (!app.available(entry)) return el('li', {}, el('span', { class: 'bk-index-row' }, ...items, el('small', {}, 'Not saved')));
        const link = el('a', { class: 'bk-index-row', href: chapterHash(entry) }, ...items);
        if (entry.id === resume?.id) link.setAttribute('aria-current', 'location');
        if (state.completed.has(entry.id)) link.append(el('span', { 'aria-label': 'Read', role: 'img' }, icon('check')));
        link.onclick = () => dialog.close();
        return el('li', {}, link);
      }));
      chapters.scrollTop = 0;
    }
    book.arcs.forEach((arc, index) => {
      const tab = button(`Arc ${index + 1}, ${arc.title}`, { class: 'bk-pill' },
        el('span', { class: 'bk-arc-number' }, 'Arc ' + (index + 1)), el('span', { class: 'bk-arc-title' }, arc.title));
      tab.onclick = () => choose(index);
      tabs.append(tab);
    });
    choose(selected);
    const tools = el('div', { class: 'bk-pills' },
      ...(state.bookmarks.length ? [menuButton('Bookmarks', 'bookmark', showBookmarks)] : []),
      menuButton('Download', 'download', showDownloads));
    dialogView(dialog, 'Contents', 'bk-contents-dialog',
      el('div', { class: 'bk-contents' },
        el('aside', {}, el('div', { class: 'bk-contents-cover' }, cover(), el('p', {}, book.title)), tabs, tools),
        chapters));
  }

  function showBookmarks() {
    const list = el('div');
    for (const position of state.bookmarks) {
      const entry = entryById.get(position.chapterId);
      if (!entry) continue;
      const link = el('a', { href: chapterHash(entry) }, icon('bookmark'),
        el('span', {}, entry.title, el('small', {}, 'Chapter ' + entry.number)));
      link.onclick = (event) => {
        if (event.metaKey || event.shiftKey || event.ctrlKey || event.altKey) return;
        event.preventDefault();
        if (location.hash !== link.hash) history.pushState(null, '', link.hash);
        void route(position);
      };
      const remove = button('Remove bookmark in ' + entry.title, { class: 'bk-icon' }, icon('close'));
      remove.onclick = () => {
        app.changeBookmark(position, position);
        showBookmarks();
      };
      list.append(el('div', { class: 'bk-bookmark-row' }, link, remove));
    }
    if (!list.childElementCount) list.append(el('p', {}, 'No bookmarks yet.'));
    dialogView(dialog, 'Bookmarks', 'bk-bookmarks-dialog', list);
  }

  function showDownloads() {
    const list = el('div', { class: 'bk-download-list' });
    const musicBytes = Object.values(book.music.cues).reduce((total, cue) => total + book.assets[cue.assetId].bytes, 0);
    const include = el('input', { type: 'checkbox' });
    const option = el('label', { class: 'bk-setting-row' },
      el('span', {}, 'Scene music', el('small', {}, ' · ' + (musicBytes / 1e6).toFixed(1) + ' MB')), include);
    const status = el('p', { class: 'bk-download-status', role: 'status' });
    const controls = [];
    function update() {
      status.textContent = downloadMessage;
      include.disabled = !!download;
      for (const [arc, control] of controls) {
        const existing = saved.get(arc.id);
        const complete = existing === 'music' || existing === 'text' && !include.checked;
        control.disabled = complete || !!download || !navigator.onLine;
        control.textContent = download?.arc === arc.id ? 'Saving…' : complete ? 'Saved' : 'Save';
      }
    }
    function report(message) {
      downloadMessage = message;
      if (dialog.open && dialog.classList.contains('bk-download-dialog')) updateDownloadPanel();
    }
    updateDownloadPanel = update;
    include.onchange = update;
    for (const [index, arc] of book.arcs.entries()) {
      const control = button('Save arc ' + (index + 1), { class: 'bk-pill' }, 'Save');
      controls.push([arc, control]);
      control.onclick = async () => {
        download = { arc: arc.id };
        const withMusic = include.checked;
        report('Preparing download…');
        try {
          if (!await worker) throw new Error('Offline support unavailable');
          await saveArc(arc, book, bookUrl, withMusic, (done, total, phase) => {
            report(`Saving ${phase} ${done} of ${total}…`);
          });
          saved.set(arc.id, withMusic ? 'music' : 'text');
          report('Saved for offline reading.');
          reading?.updateAdjacent();
        } catch {
          report('Could not save this arc. Try again while connected.');
        } finally {
          download = undefined;
          report(downloadMessage);
        }
      };
      list.append(el('div', { class: 'bk-download-row' }, el('span', {}, arc.title,
        el('small', {}, `Chapters ${arc.chapters[0].number}–${arc.chapters.at(-1).number}`)), control));
    }
    update();
    dialogView(dialog, 'Downloads', 'bk-download-dialog', option, list, status);
  }

  function chapterForHash() {
    const hash = /^#ch0*(\d+)$/.exec(location.hash);
    if (hash && entries.has(Number(hash[1]))) return entries.get(Number(hash[1]));
    return entryById.get(state.progress?.chapterId) ?? entries.get(1);
  }

  async function route(bookmark) {
    if (dialog.open) dialog.close();
    const entry = chapterForHash();
    const toBook = location.hash === '#book';
    if (!toBook && !bookmark && reading?.chapterId === entry.id) return;
    reading?.dispose();
    reading = undefined;
    request?.abort();
    notice.hidden = true;
    if (toBook) {
      document.title = book.title;
      showBook();
      return;
    }

    const controller = new AbortController();
    request = controller;
    const initial = bookmark ?? (state.progress?.chapterId === entry.id ? state.progress : chapterStart(entry.id));
    host.replaceChildren(el('div', { class: 'bk-reader-wait' }, backLink('#book'),
      el('p', { role: 'status' }, 'Opening chapter ' + entry.number + '…')));
    try {
      const chapter = await get(bookUrl(entry.path), controller.signal);
      if (controller.signal.aborted) return;
      document.title = `Chapter ${entry.number} · ${book.title}`;
      reading = chapterView(host, chapter, initial, app);
    } catch {
      if (!controller.signal.aborted) showError(navigator.onLine ? 'Could not open this chapter.' :
        'This chapter is not saved for offline reading.', () => void route(bookmark));
    }
  }

  window.addEventListener('hashchange', () => void route());
  window.addEventListener('pagehide', (event) => {
    reading?.flush();
    if (event.persisted) player.stop();
    else player.dispose();
    app.musicOn = false;
    reading?.updateMusic();
  });
  function updateConnectivity() {
    reading?.updateAdjacent();
    if (dialog.open && dialog.classList.contains('bk-download-dialog')) updateDownloadPanel();
  }
  window.addEventListener('online', updateConnectivity);
  window.addEventListener('offline', updateConnectivity);
  void savedArcs(book.arcs).then((result) => {
    for (const [id, mode] of result) saved.set(id, mode);
    reading?.updateAdjacent();
  }).catch(() => {});
  void route();
}

async function boot() {
  try {
    start(await get(bookUrl('manifest.json')));
  } catch {
    showError('Could not open The Drowned Heaven Salvage Company.', boot, '/');
  }
}

void boot();
