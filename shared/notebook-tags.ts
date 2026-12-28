import type MarkdownIt from "markdown-it";

export function normalizeSearch(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[ـʿʾ]/g, '').toLowerCase();
}

type MarkdownParser = {
  parse(source: string, env: object): { children: { type: string; content: string }[] | null }[];
};

export function numericTag(label: string) {
  return /^\p{N}+$/u.test(label);
}

const tagPattern = /(?<![\p{L}\p{M}\p{N}_/#])#([\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*)/gu;
const tagAtCursor = new RegExp(tagPattern.source, "uy");

export function* inlineTags(text: string) {
  for (const match of text.matchAll(tagPattern)) {
    if (!numericTag(match[1])) yield match;
  }
}

export function tagHref(label: string) {
  return "/notebook?tag=" + encodeURIComponent(label);
}

export function installTagLinks(md: InstanceType<typeof MarkdownIt>) {
  md.inline.ruler.before("text", "notebook_tag", (state, silent) => {
    if (!state.env?.tagLinks || ("linkLevel" in state && state.linkLevel) || state.src[state.pos] !== "#") return false;
    tagAtCursor.lastIndex = state.pos;
    const match = tagAtCursor.exec(state.src);
    if (!match || tagAtCursor.lastIndex > state.posMax || numericTag(match[1])) return false;
    if (!silent) {
      const link = state.push("link_open", "a", 1);
      link.attrSet("href", tagHref(match[1]));
      link.attrSet("data-notebook-tag", match[1]);
      state.push("text", "", 0).content = match[0];
      state.push("link_close", "a", -1);
    }
    state.pos += match[0].length;
    return true;
  });
}

export function notebookTags(body: string, parser: MarkdownParser, saved: string[] = []) {
  const tags = new Map<string, string>();
  if (/#[\p{L}\p{N}_]/u.test(body)) {
    let blocks: ReturnType<MarkdownParser["parse"]> = [];
    // Markdown turns an escaped hash into ordinary text. Mask it for this scan only.
    const source = body.replace(/(\\+)#/g, (match, escapes: string) =>
      escapes.length % 2 ? escapes + "!" : match);
    try { blocks = parser.parse(source, {}); } catch { /* Keep manually entered tags if parsing fails. */ }
    for (const block of blocks) {
      let linkDepth = 0;
      for (const token of block.children || []) {
        if (token.type === "link_open") linkDepth++;
        if (token.type === "link_close") linkDepth--;
        if (linkDepth) continue;
        if (token.type !== "text") continue;
        for (const match of inlineTags(token.content)) {
          tags.set(normalizeSearch(match[1]), match[1]);
        }
      }
    }
  }
  for (const tag of saved) {
    const label = tag.replace(/^#/, "");
    tags.set(normalizeSearch(label), label);
  }
  return [...tags.values()];
}
