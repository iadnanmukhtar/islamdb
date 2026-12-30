// Markdown renderers can percent-encode non-Latin heading fragments.
export function noteFragmentId(href: string) {
  const id = href.slice(1);
  try { return decodeURIComponent(id); } catch { return id; }
}

export function normalizeNoteTitle(title?: string | null) {
  return (title || "").normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

// Use identical title matching for cached editor suggestions and API callers.
export function matchingNoteTitles(notes: {title?: string | null; source_key?: string}[], query: string, limit = 20) {
  const search = (value: string) => normalizeNoteTitle(value).normalize("NFKD").replace(/\p{M}/gu, "");
  const terms = search(query).split(/\s+/).filter(Boolean);
  return notes.flatMap(({title, source_key}) => {
    if (!title) return [];
    const normalized = search(title);
    return terms.every(term => normalized.includes(term)) ? [{title, source_key}] : [];
  }).sort((a, b) => a.title.localeCompare(b.title)).slice(0, limit);
}

// Test the destination of a rendered anchor, so examples in code and link
// captions cannot accidentally turn into incoming links.
export function linksToNote(href: string, wiki: string | null, source: string, title: string, origin: string) {
  if (wiki !== null) return !!title && normalizeNoteTitle(wiki) === normalizeNoteTitle(title);
  if (!href || href.startsWith("#")) return false;
  let url: URL;
  try { url = new URL(href, origin); } catch { return false; }
  if (url.origin !== origin || !/^\/(?:quran\/)?notebook\/?$/.test(url.pathname)) return false;
  const key = url.searchParams.get("note_source");
  if (key) return key === source;
  return !!title && (url.searchParams.get("title") || url.searchParams.get("note")) === title;
}

export function isCitation(ref: string) {
  return /^\/?(?:[\w.-]+:[\w.:-]+|(?:sharh|quran)\/[\w.:/-]+)$/.test(ref);
}
export function citationUrl(ref: string) {
  return "/" + ref.replace(/^\//, "");
}

export function parseWikiLink(source: string) {
  const match = /^\[\[([^\[\]|\r\n]+)(?:\|([^\[\]\r\n]+))?\]\]/.exec(source);
  if (!match) return;
  const target = match[1].trim();
  const label = (match[2] ?? target).trim();
  if (!target || !label) return;
  const citation = isCitation(target);
  const href = citation ? citationUrl(target) : "/notebook?note=" + encodeURIComponent(target);
  return {raw: match[0], target, label, citation, href};
}
