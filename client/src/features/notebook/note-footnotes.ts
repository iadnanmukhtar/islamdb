import { splitNoteFrontmatter } from "./note-frontmatter";
import { isNamedFootnote } from "../../../../shared/notebook-footnote-labels.js";
import MarkdownIt from "markdown-it";
import footnotes from "markdown-it-footnote";

const parser = new MarkdownIt().use(footnotes);
// Keep definitions in place, including ones without a reference.
parser.core.ruler.disable("footnote_tail");

export function noteFootnoteChanges(markdown: string) {
  const changes: { from: number; to: number; insert: string }[] = [];
  if (!markdown.includes("[^")) return changes;
  const {header, body} = splitNoteFrontmatter(markdown);
  const marker = /\[\^([^\]\s]+)\]/g;
  const labels: string[] = [];
  const refs: Record<string, number> = {};
  // Tag each occurrence in a parsing copy. The Markdown parser then identifies
  // the actual markers, excluding examples in code, escapes and link targets.
  const tagged = body.replace(marker, (_raw, label: string) => {
    const id = labels.push(label) - 1;
    refs[":" + id] = -1;
    return "[^" + id + "]";
  });
  if (!labels.length) return changes;
  const env = { footnotes: { refs, list: [] as { label?: string }[] } };
  const tokens = parser.parse(tagged, env);
  const definitions = new Map<string, number[]>();
  for (const token of tokens) {
    if (token.type !== "footnote_reference_open") continue;
    const id = Number(token.meta!.label),
      label = labels[id];
    const group = definitions.get(label) || [];
    group.push(id);
    definitions.set(label, group);
  }

  const remaining = new Map<string, number>();
  for (const { label: id } of env.footnotes.list) {
    if (id === undefined) continue;
    const label = labels[Number(id)];
    remaining.set(label, (remaining.get(label) || 0) + 1);
  }
  let next = 1;
  const numbers = new Map<number, number>();
  const unresolved = new Map<string, number>();
  const cursor = new Map<string, number>();
  for (const { label: ref } of env.footnotes.list) {
    if (ref === undefined) {
      next++;
      continue;
    } // Anonymous inline footnote.
    const id = Number(ref),
      label = labels[id],
      group = definitions.get(label);
    if (isNamedFootnote(label)) continue;
    const left = remaining.get(label)!;
    remaining.set(label, left - 1);
    if (!group) {
      if (!unresolved.has(label)) unresolved.set(label, next++);
      numbers.set(id, unresolved.get(label)!);
      continue;
    }
    let index = cursor.get(label) || 0;
    // Pasted sections can reuse a label. Prefer the next definition in source
    // order, leaving one reference per subsequent definition when possible.
    while (
      index + 1 < group.length &&
      numbers.has(group[index]) &&
      (group[index] < id || group.length - index - 1 >= left)
    )
      index++;
    cursor.set(label, index);
    const definition = group[index];
    if (!numbers.has(definition)) numbers.set(definition, next++);
    numbers.set(id, numbers.get(definition)!);
  }
  for (const token of tokens) {
    if (token.type !== "footnote_reference_open") continue;
    const id = Number(token.meta!.label);
    if (!isNamedFootnote(labels[id]) && !numbers.has(id)) numbers.set(id, next++);
  }
  let position = 0;
  for (const match of body.matchAll(marker)) {
    const label = match[1];
    const number = numbers.get(position++);
    if (number === undefined) continue;
    const zero = /^[٠-٩]+$/.test(label)
      ? "٠"
      : /^[۰-۹]+$/.test(label)
        ? "۰"
        : "0";
    const digits = String(number).replace(/\d/g, (d) =>
      String.fromCharCode(zero.charCodeAt(0) + Number(d)),
    );
    if (label !== digits) {
      const from = header.length + match.index + 2;
      changes.push({ from, to: from + label.length, insert: digits });
    }
  }
  return changes;
}

export function applyFootnoteChanges(
  markdown: string,
  changes: ReturnType<typeof noteFootnoteChanges>,
) {
  let result = "",
    start = 0;
  for (const { from, to, insert } of changes) {
    result += markdown.slice(start, from) + insert;
    start = to;
  }
  return result + markdown.slice(start);
}
