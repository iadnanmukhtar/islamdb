import { parallelSeparator as separator } from "../../shared/markdown-parallel";


function wrapped(text: string, marker: string) {
  if (text.length <= marker.length * 2 || !text.startsWith(marker) || !text.endsWith(marker)) return false;
  if (marker === '*') return /^\*+/.exec(text)![0].length % 2 === 1 && /\*+$/.exec(text)![0].length % 2 === 1;
  return true;
}
export function wrapSelection(value: string, start: number, end: number, marker: string) {
  if (start === end) return null;
  const selected = value.slice(start, end);
  const leading = /^\s*/.exec(selected)![0].length, trailing = /\s*$/.exec(selected)![0].length;
  if (leading === selected.length) return null;
  start += leading; end -= trailing;
  const text = value.slice(start, end);
  const before = value.slice(0, start), after = value.slice(end);
  const surrounded = before.endsWith(marker) && after.startsWith(marker) &&
    (marker !== '*' || (/\*+$/.exec(before)![0].length % 2 === 1 && /^\*+/.exec(after)![0].length % 2 === 1));
  if (surrounded) return { start: start - marker.length, end: end + marker.length, text, selectStart: start - marker.length, selectEnd: end - marker.length };
  if (marker === '__' && /<u>$/i.test(before) && /^<\/u>/i.test(after))
    return { start: start - 3, end: end + 4, text, selectStart: start - 3, selectEnd: end - 3 };
  // Format each nonblank line so selections across paragraphs stay valid Markdown.
  const lines = text.split('\n');
  const remove = lines.filter(line => line.trim()).every(line => wrapped(line.trim(), marker));
  const changed = lines.map(line => line.replace(/^(\s*)(.*?)(\s*)$/, (_, left, body, right) =>
    body ? left + (remove ? body.slice(marker.length, -marker.length) : marker + body + marker) + right : line)).join('\n');
  const inset = remove || lines.length > 1 ? 0 : marker.length;
  return { start, end, text: changed, selectStart: start + inset, selectEnd: start + changed.length - inset };
}
function lineParts(line: string) {
  const quote = /^[ \t]*(?:>[ \t]?)+/.exec(line)?.[0] || '';
  const rest = line.slice(quote.length);
  const list = /^([ \t]*)([-+*]|\d{1,9}[.)])([ \t]+)(\[[ xX]\][ \t]+)?/.exec(rest);
  return { quote, rest, list };
}
function literalContext(value: string, position: number) {
  let fence = null, frontmatter = false;
  const lines = value.slice(0, position).split('\n');
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (index === 0 && line === '---') { frontmatter = true; continue; }
    if (frontmatter) { if (/^(---|\.\.\.)\s*$/.test(line)) frontmatter = false; continue; }
    const match = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(lineParts(line).rest);
    if (!match) continue;
    if (!fence) fence = match[1];
    else if (match[1][0] === fence[0] && match[1].length >= fence.length && !match[2].trim()) fence = null;
  }
  return frontmatter || !!fence;
}
export function continueLine(value: string, start: number, end: number) {
  const lineStart = start ? value.lastIndexOf('\n', start - 1) + 1 : 0;
  const nextBreak = value.indexOf('\n', start), lineEnd = nextBreak < 0 ? value.length : nextBreak;
  if (end > lineEnd) return null;
  const line = value.slice(lineStart, lineEnd), { quote, rest, list } = lineParts(line);
  if ((!quote && !list) || literalContext(value, lineStart)) return null;
  let prefix = quote;
  if (list) {
    const [marker, indent, bullet, space, task] = list;
    if (start < lineStart + quote.length + marker.length) return null;
    if (!rest.slice(marker.length).trim()) {
      return { start: lineStart, end: lineEnd, text: quote, selectStart: lineStart + quote.length, selectEnd: lineStart + quote.length };
    }
    const next = /^\d/.test(bullet) ? `${Number(bullet.slice(0, -1)) + 1}${bullet.slice(-1)}` : bullet;
    prefix += indent + next + space + (task ? '[ ] ' : '');
  } else {
    if (start < lineStart + quote.length) return null;
    if (!rest.trim()) return { start: lineStart, end: lineEnd, text: '', selectStart: lineStart, selectEnd: lineStart };
  }
  const text = '\n' + prefix;
  return { start, end, text, selectStart: start + text.length, selectEnd: start + text.length };
}
const indentStep = 2;

export function indentLines(value: string, start: number, end: number, outdent: boolean) {
  const first = start ? value.lastIndexOf('\n', start - 1) + 1 : 0;
  const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const nextBreak = value.indexOf('\n', last);
  const lines = value.slice(first, nextBreak < 0 ? value.length : nextBreak).split('\n');
  const literal = literalContext(value, first);
  const parts = (line: string) => literal ? {quote: '', rest: line, list: null} : lineParts(line);
  const current = parts(lines[0]);
  if (!outdent && start === end && !current.list) {
    const column = start - first - (start >= first + current.quote.length ? current.quote.length : 0);
    return [{from: start, to: end, insert: ' '.repeat(indentStep - column % indentStep)}];
  }

  let step = indentStep;
  if (current.list) {
    // Markdown measures a list child from its parent's content column. A
    // numbered marker can be wider than the usual two-space bullet prefix.
    const indent = current.list[1].length;
    for (let pos = first; pos > 0;) {
      const previousEnd = pos - 1;
      pos = previousEnd ? value.lastIndexOf('\n', previousEnd - 1) + 1 : 0;
      const previous = parts(value.slice(pos, previousEnd));
      if (previous.quote !== current.quote || !previous.rest.trim()) break;
      const parent = previous.list;
      if (parent && (outdent ? parent[1].length < indent : parent[1].length <= indent)) {
        const target = parent[1].length + parent[2].length + parent[3].length;
        step = outdent ? indent - parent[1].length : Math.max(indentStep, target - indent);
        break;
      }
      if (!/^\s/.test(previous.rest) && !parent) break;
    }
  }
  let offset = first;
  return lines.map(line => {
    const {quote, rest} = parts(line);
    const from = offset + quote.length;
    const leading = /^ */.exec(rest)![0].length;
    const remove = outdent ? Math.min(step, leading) || Number(rest.startsWith('\t')) : 0;
    offset += line.length + 1;
    return {from, to: from + remove, insert: outdent ? '' : ' '.repeat(step)};
  });
}
const arabic = 'نص عربي هنا';
export function insertParallelText(value: string, position: number) {
  const start = position ? value.lastIndexOf('\n', position - 1) + 1 : 0;
  const next = value.indexOf('\n', position), end = next < 0 ? value.length : next;
  const line = value.slice(start, end), split = separator(line);
  if (split >= 0) return {start, end, text:line, selectStart:start + split + 2, selectEnd:end};
  const left = line.trim() ? line : 'English text here';
  const text = left + ' || ' + arabic;
  return {start, end, text, selectStart:start + left.length + 4, selectEnd:start + text.length};
}

export function footnoteInsertion(source: string, caret: number, nearParagraph: boolean) {
  const used = new Set(Array.from(source.matchAll(/\[\^([^\]\s]+)\]/g), match => match[1]));
  let number = 1;
  while (used.has(String(number))) number++;
  const label = String(number);
  const ref = "[^" + label + "]";
  const boundary = nearParagraph ? /\n[ \t]*\n/.exec(source.slice(caret)) : null;
  const at = boundary ? caret + boundary.index : source.length;
  const placeholder = "Footnote text";
  const prefix = "\n\n" + ref + ": ";
  const selectStart = at + ref.length + prefix.length;
  return { label, ref, at, definition: prefix + placeholder, selectStart, selectEnd: selectStart + placeholder.length };
}
