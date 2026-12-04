// Reading-line anchors adapted from jhub Books (position.ts).
export const chapterStart = (chapterId) => ({ chapterId, blockId: null, offset: 0 });

const readingLine = (scroller) => scroller.getBoundingClientRect().top + scroller.clientHeight * .32;

function textNodes(block) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.length) nodes.push(node);
  }
  return nodes;
}

function characterRect(nodes, offset) {
  for (const node of nodes) {
    if (offset < node.length) {
      const range = document.createRange();
      range.setStart(node, offset);
      range.setEnd(node, offset + 1);
      return range.getBoundingClientRect();
    }
    offset -= node.length;
  }
}

function intersectingOffset(block, line) {
  if (block.dataset.kind !== 'prose') {
    const { top, height } = block.getBoundingClientRect();
    return Math.round(1000 * Math.max(0, Math.min(1, (line - top) / Math.max(1, height))));
  }
  const nodes = textNodes(block);
  let lo = 0;
  let hi = Math.max(0, (block.textContent?.length ?? 0) - 1);
  // Find the first character in the line intersecting the reading guide.
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const rect = characterRect(nodes, mid);
    if (!rect) return 0;
    if (rect.bottom <= line) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function readPosition(scroller, chapterId) {
  if (scroller.scrollTop <= 0) return chapterStart(chapterId);
  const line = readingLine(scroller);
  const blocks = [...scroller.querySelectorAll('[data-block]')];
  const block = blocks.reverse().find((item) => item.getBoundingClientRect().top <= line);
  return block ? { chapterId, blockId: block.dataset.block, offset: intersectingOffset(block, line) } : chapterStart(chapterId);
}

export function bookmarkPosition(scroller, position) {
  const blocks = [...scroller.querySelectorAll('[data-block]')];
  const index = blocks.findIndex((item) => item.dataset.block === position.blockId);
  const block = blocks[index];
  if (block?.dataset.kind === 'prose') return position;
  const prose = blocks.slice(index + 1).find((item) => item.dataset.kind === 'prose')
    ?? blocks.reverse().find((item) => item.dataset.kind === 'prose');
  return prose ? { ...position, blockId: prose.dataset.block, offset: 0 } : position;
}

export function restorePosition(scroller, position) {
  const block = [...scroller.querySelectorAll('[data-block]')].find((item) => item.dataset.block === position.blockId);
  if (!block) {
    scroller.scrollTop = 0;
    return chapterStart(position.chapterId);
  }
  const length = block.dataset.kind === 'prose' ? block.textContent?.length ?? 0 : 0;
  const offset = Math.max(0, Math.min(position.offset, length || 1000));
  const rect = length ? characterRect(textNodes(block), Math.min(offset, length - 1)) : block.getBoundingClientRect();
  if (rect) {
    const inset = length ? Math.min(2, rect.height / 2) : rect.height * offset / 1000;
    scroller.scrollTop += rect.top + inset - readingLine(scroller);
  }
  return { ...position, offset };
}

export function sceneAt(scroller, fallback) {
  const markers = [...scroller.querySelectorAll('[data-cue]')];
  const line = readingLine(scroller);
  return markers.reverse().find((marker) => marker.getBoundingClientRect().top <= line)?.dataset.cue ?? fallback;
}
