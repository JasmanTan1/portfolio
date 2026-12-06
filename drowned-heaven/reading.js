import { inlineProse } from './inline.js';
import { readPosition, restorePosition, sceneAt } from './position.js';
import { artwork, backLink, button, el, icon } from './view.js';

export const chapterHash = (entry) => '#ch' + entry.number;
const SAVE_DELAY = 200;
const progressBar = () => el('div', { class: 'bk-progress', role: 'progressbar', 'aria-label': 'Chapter progress',
  'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0 });

export function chapterView(host, chapter, initial, app) {
  const hint = el('span', { id: 'bk-reader-controls-hint', class: 'sr-only' },
    'Tap the page edge or press Enter to show or hide reader controls.');
  const article = el('article', { id: chapterHash(chapter).slice(1), lang: app.book.language });
  const scroller = el('div', { class: 'bk-prose', tabindex: 0, role: 'region',
    'aria-label': `Chapter ${chapter.number}: ${chapter.title}`, 'aria-describedby': hint.id }, article);
  const heading = el('header', { class: 'bk-chapter-heading' }, el('span', {}, 'Chapter ' + chapter.number),
    el('h1', {}, chapter.title));
  const column = el('div', { class: 'bk-reader-column' }, heading);
  const paint = (block) => artwork(app.assetUrl, app.book, block, app.zoom);
  for (const block of chapter.blocks) {
    switch (block.type) {
      case 'prose':
        column.append(el('p', { 'data-block': block.id, 'data-kind': 'prose' }, ...inlineProse(block.markdown)));
        break;
      case 'break':
        column.append(el('div', { class: 'bk-scene-break', role: 'separator', 'data-block': block.id },
          el('span', { 'aria-hidden': true }, '· · ·')));
        break;
      case 'music':
        column.append(el('div', { 'data-cue': block.cueId, 'aria-hidden': true }));
        break;
      default:
        (block.role === 'opening' ? article : column).append(paint(block));
    }
  }
  article.append(column);

  const chapterNav = el('nav', { class: 'bk-reader-end', 'aria-label': 'Chapter navigation' });
  const earlier = app.entries.get(chapter.number - 1);
  const later = app.entries.get(chapter.number + 1);
  function adjacent(entry, next) {
    const label = el('span', {}, el('small', {}, next ? 'Next' : 'Previous'), entry.title);
    if (!app.available(entry)) {
      return el('span', { class: 'bk-not-saved' }, label, el('small', {}, 'Not saved'));
    }
    const items = next ? [label, icon('next')] : [icon('back'), label];
    const link = el('a', { href: chapterHash(entry) }, ...items);
    if (next) link.onclick = (event) => {
      if (!event.metaKey && !event.shiftKey && !event.ctrlKey && !event.altKey) app.markRead(chapter.id);
    };
    return link;
  }
  function updateAdjacent() {
    chapterNav.replaceChildren();
    if (earlier) chapterNav.append(adjacent(earlier, false));
    if (later) chapterNav.append(adjacent(later, true));
    else if (app.completed.has(chapter.id)) chapterNav.append(el('span', {}, 'Chapter complete'));
    else {
      const mark = button('Mark as read', { class: 'bk-pill' }, 'Mark as read');
      mark.onclick = () => {
        app.markRead(chapter.id);
        updateAdjacent();
        chapterNav.lastElementChild.tabIndex = -1;
        chapterNav.lastElementChild.focus({ preventScroll: true });
      };
      chapterNav.append(mark);
    }
  }
  updateAdjacent();
  column.append(chapterNav);

  const hasMusic = Object.keys(app.book.music.cues).length > 0;
  const music = button('Scene music', { class: 'bk-icon' }, icon('music'));
  // A book without music shows no music control; the empty span keeps the header grid centred.
  const top = el('header', { class: 'bk-reader-top' }, backLink('#book'),
    el('span', {}, 'Chapter ' + chapter.number), hasMusic ? music : el('span', { 'aria-hidden': true }));
  const percentText = el('span', { 'aria-hidden': true }, '0%');
  const meter = progressBar();
  const hairline = progressBar();
  const hairlineWrap = el('div', { class: 'bk-reader-hairline' }, hairline);
  const contents = button('Contents', {}, icon('contents'), 'Contents');
  const settings = button('Settings', {}, el('span', { class: 'bk-settings-icon', 'aria-hidden': true }, 'Aa'), 'Settings');
  const bottom = el('div', { class: 'bk-reader-bottom' }, el('div', { class: 'bk-reader-meter' }, meter, percentText),
    el('nav', { 'aria-label': 'Reader tools' }, contents, settings));
  const toggle = button('Hide reader controls', { class: 'bk-margin-toggle', 'aria-expanded': true }, icon('contents'));

  const cue = () => sceneAt(scroller, app.book.music.defaultCueId);
  music.disabled = !hasMusic;
  music.onclick = () => app.toggleMusic(cue());
  contents.onclick = () => app.contents(chapter.number);
  settings.onclick = () => app.settings(hasMusic ? () => app.toggleMusic(cue()) : null);

  let anchor = initial;
  let frame = 0;
  let measuredTop;
  let saveTimer;
  let needsSave = false;
  let disposed = false;

  function measure() {
    measuredTop = scroller.scrollTop;
    const distance = scroller.scrollHeight - scroller.clientHeight;
    const percent = distance > 0 ? Math.round(100 * Math.max(0, Math.min(1, measuredTop / distance))) : 0;
    for (const bar of [meter, hairline]) {
      bar.style.setProperty('--bk-progress', percent + '%');
      bar.setAttribute('aria-valuenow', percent);
    }
    percentText.textContent = percent + '%';
    app.setCue(cue());
  }

  function updateScroll() {
    frame = 0;
    if (scroller.scrollTop !== measuredTop) {
      anchor = readPosition(scroller, chapter.id);
      measure();
      needsSave = true;
    }
  }

  function flush() {
    clearTimeout(saveTimer);
    cancelAnimationFrame(frame);
    updateScroll();
    if (needsSave) {
      needsSave = false;
      app.record(anchor);
    }
  }

  function restore() {
    anchor = restorePosition(scroller, anchor);
    measure();
  }

  scroller.onscroll = () => {
    if (scroller.scrollTop === measuredTop) return;
    if (!frame) frame = requestAnimationFrame(updateScroll);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, SAVE_DELAY);
  };
  const setControls = (shown) => {
    top.hidden = bottom.hidden = !shown;
    hairlineWrap.hidden = shown;
    toggle.setAttribute('aria-label', shown ? 'Hide reader controls' : 'Show reader controls');
    toggle.setAttribute('aria-expanded', shown);
    app.controlsShown = shown;
  };
  const toggleControls = () => setControls(!app.controlsShown);
  toggle.onclick = toggleControls;
  scroller.onkeydown = (event) => {
    if (event.target === scroller && event.key === 'Enter') {
      event.preventDefault();
      toggleControls();
    }
  };
  scroller.addEventListener('click', (event) => {
    if (!event.detail || window.getSelection()?.toString()) return;
    const art = event.target.closest('.bk-painting');
    if (!art && event.target.closest('a, button')) return;
    const bounds = scroller.getBoundingClientRect();
    const text = column.getBoundingClientRect();
    const edge = event.clientX < bounds.left + 44 || event.clientX >= bounds.right - 44;
    const margin = event.clientX < text.left + 20 || event.clientX >= text.right - 20;
    if (art ? edge : margin) {
      event.stopPropagation();
      toggleControls();
    }
  }, true);

  function updateMusic() {
    const active = app.musicOn;
    music.setAttribute('aria-pressed', active);
    music.title = active ? 'Turn off scene music' : app.preferences.music ? 'Resume scene music' : 'Turn on scene music';
  }
  host.replaceChildren(hint, scroller, toggle, top, bottom, hairlineWrap);
  setControls(app.controlsShown);
  updateMusic();
  scroller.classList.add('bk-initial-focus');
  const clearInitialFocus = () => scroller.classList.remove('bk-initial-focus');
  scroller.addEventListener('blur', clearInitialFocus, { once: true });
  scroller.addEventListener('keydown', clearInitialFocus, { once: true });
  scroller.focus({ preventScroll: true });
  restore();
  app.record(anchor);
  document.fonts.ready.then(() => {
    if (!disposed) restore();
  });
  window.addEventListener('resize', restore);

  return {
    chapterId: chapter.id,
    flush, restore, updateMusic, updateAdjacent,
    dispose() {
      flush();
      disposed = true;
      scroller.onscroll = null;
      window.removeEventListener('resize', restore);
    },
  };
}
