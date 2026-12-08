// Identify the source rows whose editable text is embedded in a public reader payload.
// Link-only outlines and navigation entries do not depend on the destination's body.
export function readerBodyDependencies(data: unknown, identity: unknown[] = []) {
  let needsExpiry = false;
  const tags = new Set<string>();
  const add = (kind: string, id: unknown) => {
    if (id != null && /^\d+$/.test(String(id))) tags.add(kind + ":" + id);
  };
  if ((identity[0] === "verse-members" || identity[0] === "tafsir-members") && Array.isArray(data)) {
    for (const row of data) add(identity[0] === "verse-members" ? "item" : "commentary", row.id);
    // Verse checksums include activity counters that change independently of admin edits.
    return { tags: [...tags], needsExpiry: identity[0] === "verse-members" };
  }
  function visit(value: unknown, headingSharh = false) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const child of value) visit(child, headingSharh);
      return;
    }
    const row = value as Record<string, unknown>;
    if ("likes" in row || "commented" in row ||
        (row.type === "tafsir" && typeof row.source === "string" && row.source !== "local"))
      needsExpiry = true;
    if ("body" in row || "body_en" in row) add("item", row.id);
    if ("note" in row || "note_en" in row) add("virtual", row.virtualId);
    if ("intro" in row || "intro_en" in row) add("heading", row.id);
    if ("text" in row || "text_en" in row) {
      if ("ayahFrom" in row) add("commentary", row.id);
      else if ("sourceBookId" in row || "page_num" in row || "parentBook" in row || "source_id" in row || "toc_id" in row)
        add(headingSharh || "toc_id" in row ? "headingSharh" : "sharh", row.id);
    }
    add("commentary", row.commentaryId);
    add("item", row.verseId);
    if ("sourceHadithId" in row) {
      add("item", row.sourceHadithId);
      add("virtual", row.virtualId);
    }
    if (Array.isArray(row.introductions)) tags.add("reader:introductions");
    if ("level" in row && "h2" in row && ("title" in row || "title_en" in row)) add("heading", row.id);
    for (const [key, child] of Object.entries(row))
      if (typeof child === "object") visit(child, row.kind === "heading" && key === "items");
  }
  visit(data);
  return { tags: [...tags], needsExpiry };
}

export function readerBodyTags(data: unknown, identity: unknown[] = []): string[] {
  return readerBodyDependencies(data, identity).tags;
}

// A helper such as a surah outline can contain every heading in the book.
// Flush its own cached response, but only follow source rows from page content.
export function flushContentTags(path: string, data: any): string[] {
  if (!path.startsWith("/pages/") || !data) return [];
  return readerBodyTags({
    kind: data.kind,
    items: data.items, item: data.item, verses: data.verses,
    explanations: data.explanations, passage: data.passage,
    intro: data.intro, introduction: data.introduction,
    heading: data.heading, chapterIntroduction: data.chapterIntroduction,
  }).filter(tag => !tag.startsWith("reader:"));
}

export function cleanFlushPath(path: string) {
  if (!path.includes("?")) return path;
  const [name, query] = path.split("?", 2);
  const params = new URLSearchParams(query);
  if (!params.has("flush")) return path;
  params.delete("flush");
  return name + (params.size ? "?" + params.toString() : "");
}
