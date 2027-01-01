import { canonicalTocRevision } from "../../../shared/hadith-toc/revision.js";
import { normalize, searchTerms } from "../../../shared/search-query.js";
import type { Page } from "../../db.js";
import { cachedReader } from "../../http/readerCache.js";
import runtime from "../../runtime.js";
import { canonicalTopics } from "../library/canonicalHadithLocation.js";
import { canonicalOutline, canonicalOutlineKey } from "../library/canonicalHadithToc.js";
import { initialize } from "../study/studyGateway.js";
import { catalogScope } from "./catalogSuggestions.js";

const titles = canonicalTopics.map(t => ({
  id: t.id, text: normalize(t.title + " " + t.title_en),
}));

// Search the reader's actual outline, including parents populated only by
// descendants. Use the combined index once for collection-wide queries.
export async function canonicalMatches(query: string, filters: Record<string, unknown>,
  books: string[], commentaries: string[]) {
  const terms = searchTerms(query);
  if (!terms.length || (filters.corpus && !["hadith", "toc"].includes(String(filters.corpus)))) return [];
  const ids = new Set(titles.filter(t => (!filters.category || filters.category === t.id) &&
    terms.every(term => t.text.includes(term))).map(t => t.id));
  if (!ids.size) return [];
  await initialize();
  const allowed = catalogScope({ ...filters, corpus: undefined }, books, commentaries);
  const selected = runtime.books.filter(b => b.type === "hadith" && !Number(b.hidden) &&
    allowed(b.alias, "hadith") && (filters.book || books.includes(b.alias)));
  const aliases = selected.length ? selected.map(b => b.alias) :
    allowed("index", "hadith") || (!filters.book && books.includes("toc")) ? ["index"] : [];
  return (await Promise.all(aliases.map(async alias => {
    const book = runtime.booksByAlias.get(alias);
    const { topics } = await cachedReader(canonicalOutlineKey(alias), () => canonicalOutline(alias), canonicalTocRevision);
    return topics.filter(t => ids.has(t.id)).map(t => ({
      id: "canonical_" + alias + "_" + t.id, corpus: "toc", book: alias,
      url: "/" + encodeURIComponent(alias) + "/canonical/" + t.id,
      titleEn: t.title_en, titleAr: t.title,
      bookName: book?.shortName_en || alias, bookAr: book?.shortName,
    }));
  }))).flat();
}

export function prefixPage<T>(prefix: T[], page: Page) {
  const items = prefix.slice(page.offset, page.offset + page.size);
  return { items, offset: Math.max(0, page.offset - prefix.length), size: page.size - items.length };
}
