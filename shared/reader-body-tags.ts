// Identify the source rows whose editable text is embedded in a public reader payload.
// Link-only outlines and navigation entries do not depend on the destination's body.
export function readerBodyTags(data: unknown, identity: unknown[] = []): string[] {
  const tags = new Set<string>();
  const add = (kind: string, id: unknown) => {
    if (id != null && /^\d+$/.test(String(id))) tags.add(kind + ":" + id);
  };
  if ((identity[0] === "verse-members" || identity[0] === "tafsir-members") && Array.isArray(data)) {
    for (const row of data) add(identity[0] === "verse-members" ? "item" : "commentary", row.id);
    return [...tags];
  }
  function visit(value: unknown, headingSharh = false) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const child of value) visit(child, headingSharh);
      return;
    }
    const row = value as Record<string, unknown>;
    if ("body" in row || "body_en" in row) add("item", row.id);
    if ("note" in row || "note_en" in row) add("virtual", row.virtualId);
    if ("intro" in row || "intro_en" in row) add("heading", row.id);
    if ("text" in row || "text_en" in row) {
      if ("ayahFrom" in row) add("commentary", row.id);
      else if ("sourceBookId" in row || "page_num" in row || "parentBook" in row || "source_id" in row || "toc_id" in row)
        add(headingSharh || "toc_id" in row ? "headingSharh" : "sharh", row.id);
    }
    add("commentary", row.commentaryId);
    for (const [key, child] of Object.entries(row))
      if (typeof child === "object") visit(child, row.kind === "heading" && key === "items");
  }
  visit(data);
  return [...tags];
}
