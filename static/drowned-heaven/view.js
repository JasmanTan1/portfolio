// Controls and icon paths adapted from the jhub Books reader and its icon set.
const paths = {
  back: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  contents: '<path d="M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/>',
  marked: '<path fill="currentColor" d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  zoom: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({
    viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none', stroke: 'currentColor',
    'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true, focusable: false,
  })) svg.setAttribute(key, value);
  svg.innerHTML = paths[name];
  return svg;
}

export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

export function button(label, attributes, ...children) {
  return el('button', { type: 'button', 'aria-label': label, ...attributes }, ...children);
}

export function backLink(href, label = 'Back') {
  return el('a', { class: 'bk-back', href }, icon('back'), label);
}

export function dialogView(dialog, title, className, ...children) {
  dialog.className = 'bk-dialog ' + className;
  dialog.setAttribute('aria-label', title);
  const close = button('Close ' + title.toLowerCase(), { class: 'bk-icon bk-dialog-close', autofocus: '' }, icon('close'));
  close.onclick = () => dialog.close();
  const heading = className === 'bk-lightbox' ? [] : [el('h2', {}, title)];
  dialog.replaceChildren(el('div', { class: 'bk-grab', 'aria-hidden': true }),
    el('div', { class: 'bk-dialog-head' }, ...heading, close), ...children);
  if (!dialog.open) dialog.showModal();
  else close.focus();
}

export function artwork(assetUrl, book, art, zoom) {
  const { width, height } = book.assets[art.assetId];
  const src = assetUrl(art.assetId);
  const loading = art.role === 'opening' ? 'eager' : 'lazy';
  const control = button('Zoom illustration: ' + art.alt, {},
    el('img', { class: 'bk-painting-backdrop', src, alt: '', 'aria-hidden': true, loading }),
    el('img', { class: 'bk-painting-image', src, width, height, alt: art.alt, loading }),
    el('span', { class: 'bk-zoom-button', 'aria-hidden': true }, icon('zoom')));
  control.onclick = () => zoom(art);
  return el('figure', { class: 'bk-painting bk-painting-' + art.role, 'data-block': art.id, 'data-kind': art.type }, control);
}

export function lightbox(dialog, assetUrl, book, art) {
  const src = assetUrl(art.assetId);
  const image = el('img', { src, alt: art.alt, draggable: false });
  const { width, height } = book.assets[art.assetId];
  image.style.setProperty('--bk-art-ratio', width / height);
  const pane = el('div', { class: 'bk-lightbox-pan', role: 'region', 'aria-label': 'Pan illustration', tabindex: 0 }, image);
  const viewport = el('i');
  const minimap = el('div', { class: 'bk-minimap', 'aria-hidden': true }, el('img', { src, alt: '' }), viewport);
  const backdrop = el('div', { class: 'bk-lightbox-backdrop', 'aria-hidden': true },
    el('img', { class: 'bk-painting-backdrop', src, alt: '' }));
  dialogView(dialog, 'Illustration', 'bk-lightbox', backdrop, pane, minimap);

  function reflect() {
    if (!pane.scrollWidth || !pane.scrollHeight) return;
    viewport.style.left = (100 * pane.scrollLeft / pane.scrollWidth) + '%';
    viewport.style.top = (100 * pane.scrollTop / pane.scrollHeight) + '%';
    viewport.style.width = (100 * pane.clientWidth / pane.scrollWidth) + '%';
    viewport.style.height = (100 * pane.clientHeight / pane.scrollHeight) + '%';
  }
  function center() {
    pane.scrollLeft = (pane.scrollWidth - pane.clientWidth) / 2;
    pane.scrollTop = (pane.scrollHeight - pane.clientHeight) / 2;
    reflect();
  }

  let drag;
  pane.onscroll = reflect;
  pane.onpointerdown = (event) => {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    pane.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, left: pane.scrollLeft, top: pane.scrollTop };
  };
  pane.onpointermove = (event) => {
    if (!drag) return;
    pane.scrollLeft = drag.left + drag.x - event.clientX;
    pane.scrollTop = drag.top + drag.y - event.clientY;
  };
  pane.onlostpointercapture = () => { drag = null; };
  const resize = new ResizeObserver(center);
  resize.observe(pane);
  dialog.addEventListener('close', () => resize.disconnect(), { once: true });
}

export function settings(dialog, preferences, change, musicOn, toggleMusic) {
  function options(label, name, values) {
    const choices = el('div', { class: 'bk-options', 'data-options': name, role: 'group', 'aria-label': label });
    for (const value of values) {
      const swatch = name === 'theme' ? [el('i', { 'data-swatch': value, 'aria-hidden': true })] : [];
      const control = button(value, { 'aria-pressed': value === preferences[name] }, ...swatch, value);
      control.onclick = () => {
        change({ [name]: value });
        for (const child of choices.children) child.setAttribute('aria-pressed', child === control);
      };
      choices.append(control);
    }
    return el('div', { class: 'bk-setting-row' }, el('span', {}, label), choices);
  }

  function range(name, label, min, max, unit) {
    const input = el('input', { type: 'range', min, max, value: preferences[name], 'aria-label': label,
      'aria-valuetext': preferences[name] + unit });
    input.oninput = () => {
      input.setAttribute('aria-valuetext', input.value + unit);
      change({ [name]: input.valueAsNumber });
    };
    return input;
  }

  const size = el('label', { class: 'bk-setting-row' }, el('span', {}, 'Size'),
    el('span', { class: 'bk-text-size' }, el('span', { 'aria-hidden': true }, 'A'),
      range('size', 'Text size', 16, 26, ' pixels'), el('span', { 'aria-hidden': true }, 'A')));
  const music = button('Scene music', { class: 'bk-setting-row bk-music-switch', role: 'switch' },
    el('span', {}, icon('music'), 'Scene music'), el('i', { 'aria-hidden': true }));
  const slider = range('volume', 'Volume', 0, 100, '%');
  const volume = el('label', { class: 'bk-setting-row bk-volume' }, el('span', {}, 'Volume'), slider);
  function updateMusic(active) {
    music.setAttribute('aria-checked', active);
    music.disabled = !toggleMusic;
    volume.dataset.disabled = !active;
    slider.disabled = !active;
  }
  updateMusic(musicOn);
  if (toggleMusic) music.onclick = () => updateMusic(toggleMusic());
  dialogView(dialog, 'Settings', 'bk-settings',
    options('Font', 'font', ['serif', 'sans']), size, options('Theme', 'theme', ['light', 'sepia', 'dark']), music, volume);
}
