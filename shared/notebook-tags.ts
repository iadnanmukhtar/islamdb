export function normalizeSearch(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[ـʿʾ]/g, '').toLowerCase();
}

type MarkdownParser = {
  parse(source: string, env: object): { children: { type: string; content: string }[] | null }[];
};

export function notebookTags(body: string, parser: MarkdownParser, saved: string[] = []) {
  const tags = new Map<string, string>();
  if (/#[\p{L}\p{N}_]/u.test(body)) {
    let blocks: ReturnType<MarkdownParser["parse"]> = [];
    // Markdown turns an escaped hash into ordinary text. Mask it for this scan only.
    const source = body.replace(/(\\+)#/g, (match, escapes: string) =>
      escapes.length % 2 ? escapes + "!" : match);
    try { blocks = parser.parse(source, {}); } catch { /* Keep manually entered tags if parsing fails. */ }
    for (const block of blocks) {
      for (const token of block.children || []) {
        if (token.type !== "text") continue;
        for (const match of token.content.matchAll(/(?:^|[^\p{L}\p{M}\p{N}_/#])#([\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*)/gu)) {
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
