// Keep the ornament and digits in one shaping run in both Markdown renderers.
export function renderAyahMarkers(text: string, renderText: (value: string) => string) {
  let html = "", cursor = 0;
  for (const match of text.matchAll(/۝[٠-٩۰-۹]+/gu)) {
    html += renderText(text.slice(cursor, match.index));
    html += `<span class="quran-ayah-end-marker" lang="ar" dir="rtl">${match[0]}</span>`;
    cursor = match.index + match[0].length;
  }
  return html + renderText(text.slice(cursor));
}
