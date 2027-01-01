import { canonicalMatches, prefixPage } from "./canonicalSearch.js";
import { rows, type Page } from "../../db.js";
import runtime from "../../runtime.js";
import { headingPath } from "../hadith/hadithNavigation.js";
import { bookUrl, catalogScope } from "./catalogSuggestions.js";
import { searchTerms } from "../../../shared/search-query.js";
import { searchText } from "./searchText.js";
import { postPath, publicPosts, published, readingHeading, sources } from "./sources.js";

// The general index only includes selected TOC rows. Read the actual outline,
// including sections without an introduction or a canonical mapping.
export async function headingMatches(query: string, filters: Record<string, unknown>,
  books: string[], commentaries: string[], page: Page, limit: number) {
  const canonical = (await canonicalMatches(query, filters, books, commentaries)).slice(0, limit);
  const rest = prefixPage(canonical, page);
  const allowed = catalogScope(filters.corpus === "toc" ? { ...filters, corpus: undefined } : filters, books, commentaries);
  const selected = runtime.books.filter(b => (!Number(b.hidden) || b.type === "sharh") &&
    allowed(b.alias, b.type === "trans" ? "translation" : b.type));
  const ids = (sharh: boolean) => selected.filter(b => (b.type === "sharh") === sharh).map(b => Number(b.id));
  const parts: string[] = [];
  const params: (string | number)[] = [];
  const slots = (values: number[]) => values.map(() => "?").join(",");
  const terms = [...new Set(searchTerms(query))];
  const category = filters.category;
  const toc = ids(false);
  if (toc.length) {
    parts.push(`SELECT t.id,t.title,t.title_en,b.alias,t.level,t.h1,t.h2,t.h3,
        b.ordinal,t.ordinal,NULL
      FROM toc t JOIN books b ON b.id=t.bookId
      WHERE t.bookId IN (${slots(toc)}) AND t.level BETWEEN 1 AND 3
      AND t.quran_subdivision IS NULL AND (t.h1>0 OR (b.type='hadith' AND t.count>0 AND ${readingHeading}))
      ${category ? "AND EXISTS (SELECT 1 FROM hadith_canonical_assignments m WHERE m.toc_id=t.id AND m.topic_id=?)" : ""}`);
    params.push(...toc);
    if (category) params.push(String(category));
  }
  // A sharh's own title is the work's name. The heading belongs to its source.
  const sharh = ids(true);
  if (sharh.length && !category) {
    const source = sources.headingSharh;
    parts.push(`SELECT s.id,h.title,h.title_en,b.alias,h.level,h.h1,h.h2,h.h3,b.ordinal,h.ordinal,
      CONCAT('/sharh/',b.alias,'/heading/',s.id) COLLATE utf8mb4_unicode_ci FROM ${source.from}
      WHERE b.id IN (${slots(sharh)}) AND ${source.where}`);
    params.push(...sharh);
  }
  const blog = books.includes("blog"), community = books.includes("community");
  const featured = "EXISTS (SELECT 1 FROM community_blog_posts f WHERE f.post_id=p.id)";
  if (!category && !filters.book && (!filters.corpus || filters.corpus === "community") &&
      (blog || community || (!books.length && !commentaries.length))) {
    parts.push(`SELECT p.id,NULL,p.public_title COLLATE utf8mb4_unicode_ci,
        'community' COLLATE utf8mb4_unicode_ci,NULL,NULL,NULL,NULL,0,p.id,${postPath} COLLATE utf8mb4_unicode_ci
      FROM ${publicPosts} WHERE ${published}
      ${blog === community ? "" : "AND " + (blog ? "" : "NOT ") + featured}`);
  }
  if (!terms.length || !parts.length) return { items: rest.items, total: canonical.length,
    nextOffset: page.offset + page.size < canonical.length ? page.offset + page.size : null,
    previousOffset: page.offset ? Math.max(0, page.offset - page.size) : null };

  // Only letters and numbers enter the pattern. Allow vocalization between
  // Arabic letters, with the same letter variants as normal search.
  const conditions = terms.map(term => {
    if (!/\p{Script=Arabic}/u.test(term)) {
      params.push(term);
      return "INSTR(CONCAT_WS(' ',en,ar),?) > 0";
    }
    params.push([...term].map(c => c === "ا" ? "[اأإآٱ]" : c === "ه" ? "[هة]" : c === "ي" ? "[يى]" : c)
      .join("[ـ\\p{M}]*"));
    return "REGEXP_LIKE(CONCAT_WS(' ',ar,en),?)";
  });
  // Bound the count as in normal search. Only transfer this page's bilingual
  // titles, even when a short query matches thousands of sections.
  const matches = await rows(`WITH headings(id,ar,en,alias,level,h1,h2,h3,bookOrder,positionInBook,destination) AS (
    ${parts.join(" UNION ALL ")}
  ), matched AS (
    SELECT * FROM headings WHERE ${conditions.join(" AND ")}
    ORDER BY bookOrder,alias,positionInBook,id LIMIT ${limit - canonical.length}
  )
  SELECT page.*, totals.total FROM (SELECT COUNT(*) total FROM matched) totals
  LEFT JOIN (SELECT * FROM matched ORDER BY bookOrder,alias,positionInBook,id
    LIMIT ${rest.size} OFFSET ${rest.offset}) page ON TRUE
  ORDER BY bookOrder,alias,positionInBook,id`, params);
  const total = canonical.length + Number(matches[0].total);
  const items = matches.filter(row => row.id != null).map(row => {
    const book = runtime.booksByAlias.get(row.alias);
    const url = book && !row.destination ? headingPath(bookUrl(book).slice(1), row) : row.destination;
    const title = searchText(row.en || "");
    const arabicArticle = row.alias === "community" && /^[^\p{L}]*\p{Script=Arabic}/u.test(title);
    return {
      id: "heading_" + row.alias + "_" + row.id, corpus: "toc", book: String(row.alias), url: String(url),
      titleEn: arabicArticle ? "" : title, titleAr: arabicArticle ? title : searchText(row.ar || ""),
      bookName: book?.shortName_en || (row.destination?.startsWith("/blog/") ? "Blog" : "Community"), bookAr: book?.shortName,
    };
  });
  return { items: [...rest.items, ...items], total, nextOffset: page.offset + page.size < total ? page.offset + page.size : null,
    previousOffset: page.offset ? Math.max(0, Math.min(total, page.offset) - page.size) : null };
}
