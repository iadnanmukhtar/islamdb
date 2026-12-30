import { isReverseSurahOrder } from "./tafsir-order.js";

export const searchIndexTag = "reader:search-index";
export function usesSearchIndex(kind: unknown) {
  return ["search", "search-results", "autocomplete", "suggestions"].includes(String(kind));
}

export function contentEditTags(tags: readonly string[], options?: { stableNavigation?: boolean }) {
  if (!tags.length) return [];
  const result = [...tags, "reader:content-edit"];
  // A previously blank introduction or commentary can enter its navigation after an edit.
  if (!options?.stableNavigation && tags.some(tag => tag.startsWith("heading:"))) result.push("reader:introductions");
  if (!options?.stableNavigation && tags.some(tag => /^(?:sharh|headingSharh):/.test(tag)))
    result.push("reader:sharh-membership");
  if (tags.some(tag => tag.startsWith("commentary:"))) result.push("reader:tafsir-coverage");
  return result;
}

// A book's first authored article adds a link to a previously empty boundary.
function introductionBoundary(link: unknown) {
  return link == null || typeof link === "string" && link.endsWith("/introduction");
}

// Identify the source rows whose editable text is embedded in a public reader payload.
// Link-only outlines and navigation entries do not depend on the destination's body.
export function readerBodyTags(data: unknown, identity: unknown[] = []): string[] {
  const tags = new Set<string>();
  const kind = String(identity[0]);
  if (kind === "quran-lookup") {
    const [resource, first, start, end] = String(identity[1]).split("/").filter(Boolean);
    if (resource === "mushaf-qiraat") return ["qiraat:page:" + Number(first)];
    if (resource === "qiraat") {
      tags.add("quran:reading-names");
      for (let ayah = Number(start); ayah >= 1 && ayah <= Number(end) && ayah <= 286; ayah++)
        tags.add("qiraat:" + Number(first) + ":" + ayah);
      return [...tags];
    }
  }
  const page = kind === "page" && Array.isArray(identity[1]) ? identity[1] : undefined;
  if (kind === "sharh-sequence" || kind === "sharh-outline" || page?.[0] === "sharh")
    tags.add("reader:sharh-membership");
  if (kind === "tafsir-introductions" || page?.includes("introduction")) tags.add("reader:introductions");
  if (kind === "tafsir-ranges" || kind === "tafsir-drawer") tags.add("reader:tafsir-coverage");
  const search = usesSearchIndex(kind);
  if (search) tags.add(searchIndexTag);
  if (kind === "suggestions" || kind === "book-catalog" && identity[1] === "mushaf")
    tags.add("quran:reading-names");
  if (["latest-articles", "article-list", "blog-archive", "publication-feed", "sitemap", "search-control"].includes(kind) || search) tags.add("community:articles");
  if (["sitemap", "book", "catalog-rows", "publication-feed", "similar-hadith", "search-control"].includes(kind) || search) tags.add("reader:content-edit");
  if (kind === "script-surah" || kind === "edition-text") tags.add("quran:scripts");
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
    if (row.entryId) { add("irab", row.sectionId); add("studyNote", row.noteId); }
    const sharh = row.kind === "heading" || row.kind === "hadith";
    const navigation = sharh ? row.navigation as {prev?: string | null} | undefined : undefined;
    const chapterBoundary = row.heading && "previous" in row && "next" in row &&
      (introductionBoundary(row.previous) || introductionBoundary(row.next));
    if (row.tafsirIntroduction || Array.isArray(row.articleTitles) || Array.isArray(row.introductions) ||
        chapterBoundary || navigation && introductionBoundary(navigation.prev) ||
        typeof row.canonicalHref === "string" && /\/introduction(?:#article-|\/)\d+|^\/quran\/\d+\/introduction$/.test(row.canonicalHref))
      tags.add("reader:introductions");
    if (row.tafsirIntroduction || ((row.ranges || row.tafsirReader) && row.book && isReverseSurahOrder(row.book as Record<string, unknown>)))
      tags.add("reader:tafsir-coverage");
    if (sharh && Array.isArray(row.choices)) tags.add("reader:sharh-membership");
    if ("body" in row || "body_en" in row) add("item", row.id);
    if ("note" in row || "note_en" in row) add("virtual", row.virtualId);
    if ("intro" in row || "intro_en" in row) add("heading", row.id);
    if ("text" in row || "text_en" in row || ("hasEnglish" in row && "sourceBookId" in row)) {
      if ("ayahFrom" in row) add("commentary", row.id);
      else if ("sourceBookId" in row || "page_num" in row || "parentBook" in row || "source_id" in row || "toc_id" in row)
        add(headingSharh || "toc_id" in row ? "headingSharh" : "sharh", row.id);
    }
    add("commentary", row.commentaryId);
    add("item", row.verseId);
    if (Array.isArray(row.similar)) add("item", row.parentId);
    if ("sourceHadithId" in row) {
      add("item", row.sourceHadithId);
      add("virtual", row.virtualId);
    }
    if ("level" in row && "h2" in row && ("title" in row || "title_en" in row)) add("heading", row.id);
    for (const [key, child] of Object.entries(row))
      if (typeof child === "object") visit(child, row.kind === "heading" && key === "items");
  }
  visit(data);
  return [...tags];
}

// Composite HTTP responses omit internal row IDs or wrap several cached sources.
export function readerResponseTags(path: string, data: unknown) {
  const name = path.split("?")[0];
  if (/^\/reader\/quran\/dictionary(?:\/|$)/.test(name) && !name.endsWith("/verses"))
    return ["reader:dictionary", ...readerBodyTags(data).filter(tag => tag.startsWith("studyNote:"))];
  if (/^\/reader\/quran\/(?:mushaf-)?qiraat\//.test(name))
    return readerBodyTags(data, ["quran-lookup", name.slice("/reader/quran".length)]);
  if (name.startsWith("/reader/quran/drawer/")) return readerBodyTags(data, ["tafsir-drawer"]);
  if (/^\/reader\/sharh\/[^/]+\/outline$/.test(name)) return readerBodyTags(data, ["sharh-outline"]);
  if (["/search", "/reader/autocomplete", "/search/suggestions"].includes(name)) return readerBodyTags(data, ["search"]);
  if (name === "/reader/quran/reading-names" || name === "/catalog/mushaf") return ["quran:reading-names"];
  if (name === "/library/articles") return readerBodyTags(data, ["latest-articles"]);
  if (name === "/blog/archive/cards") return readerBodyTags(data, ["blog-archive"]);
  if (name === "/pages/books") return readerBodyTags(data, ["catalog-rows"]);
  if (name.startsWith("/pages/")) return readerBodyTags(data, ["page", name.slice("/pages/".length).split("/")]);
  if (/^\/reader\/quran\/(?:script|text)\//.test(name)) return readerBodyTags(data, ["edition-text"]);
  if (name === "/sunnah" && data && typeof data === "object" && "id" in data && /^\d+$/.test(String(data.id)))
    return ["virtual:" + data.id, "reader:content-edit"];
  return readerBodyTags(data);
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
