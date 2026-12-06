export const digits = (n: number) =>
  String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);

// The Qurʾān sources can attach pause marks to the verse number. Keep those
// marks on the preceding word when the renderer supplies the numbered ending.
export function verseScriptBody(body: string, field = "body") {
  const text = body.replace(/(?:\s*۝[٠-٩۰-۹0-9]*\p{M}*)+(?=\s*$)/u,
    ending => ending.replace(/\s*۝[٠-٩۰-۹0-9]*/gu, ""));
  // Older Indo-Pak editions used a standalone private-use ending glyph.
  return field === "body_indopak"
    ? text.replace(/\s+[\uE000-\uF8FF]+(?=\s*$)/u, "")
    : text;
}

export function verseScriptEnding(number: number, field = "body") {
  return (field === "body_warsh" ? "" : "۝") + digits(number);
}
