// Double brackets distinguish source references from ordinary editorial brackets.
const verse = '<span class="book-ayah text-primary">';
const reference = '<span class="surah-ref">';
export function abrogationMarkup(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(
      /﴿[^﴾]*﴾|\[\[.*?\]\]/g,
      (token) => (token.startsWith("﴿") ? verse + token : reference + token.slice(1, -1)) + "</span>",
    )
    .replaceAll("\n", "<br>");
}

export function abrogationText(html: string) {
  const text = html
    .replaceAll(verse, "")
    .replaceAll(reference + "[", "[[")
    .replaceAll("]</span>", "]]")
    .replaceAll("</span>", "")
    .replaceAll("<br>", "\n");
  if (abrogationMarkup(text) !== html) throw Error("Abrogation formatting failed round-trip verification");
  return text;
}
