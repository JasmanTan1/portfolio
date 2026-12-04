// jhub Books inline Markdown subset.
function parse(source) {
  const parts = [];
  let text = '';
  for (let i = 0; i < source.length;) {
    const char = source[i];
    if (char === '\\' && /[*_\\]/.test(source[i + 1] ?? '')) {
      text += source[i + 1];
      i += 2;
      continue;
    }
    if ((char === '*' || char === '_') && (char !== '_' || !/\w/.test(source[i - 1] ?? ''))) {
      let length = 1;
      while (source[i + length] === char) length++;
      const start = i + length;
      if (length <= 3 && /\S/.test(source[start] ?? '')) {
        for (let end = start; end < source.length; end++) {
          if (source[end] === '\\') { end++; continue; }
          if (source[end] !== char) continue;
          let count = 1;
          while (source[end + count] === char) count++;
          const intraword = char === '_' && /\w/.test(source[end + count] ?? '');
          if ((count === length || count === 3 && length < 3) && /\S/.test(source[end - 1] ?? '') && !intraword) {
            if (text) parts.push(text);
            text = '';
            const inner = parse(source.slice(start, end + count - length));
            parts.push(length === 3 ? { kind: 'strong', parts: [{ kind: 'em', parts: inner }] }
              : { kind: length === 2 ? 'strong' : 'em', parts: inner });
            i = end + count;
            break;
          }
          end += count - 1;
        }
        if (i >= start) continue;
      }
      text += source.slice(i, start);
      i = start;
      continue;
    }
    text += char;
    i++;
  }
  if (text) parts.push(text);
  return parts;
}

function render(parts) {
  return parts.map((part) => {
    if (typeof part === 'string') return document.createTextNode(part);
    const element = document.createElement(part.kind);
    element.append(...render(part.parts));
    return element;
  });
}

export const inlineProse = (source) => render(parse(source));
