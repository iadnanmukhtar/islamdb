// Preserve the authored level as typography without emitting a document heading.
export function sizeQuotedHeadings(tokens: {
  type: string;
  tag: string;
  attrJoin(name: string, value: string): void;
}[]) {
  let depth = 0;
  for (const token of tokens) {
    if (token.type === "blockquote_open") depth++;
    if (depth && token.type === "heading_open") {
      token.attrJoin("class", "notebook-quote-size-" + token.tag.slice(1));
      token.tag = "p";
    }
    if (depth && token.type === "heading_close") token.tag = "p";
    if (token.type === "blockquote_close") depth--;
  }
}
