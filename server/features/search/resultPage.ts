import { rows, type Page } from "../../db.js";
import { publicArticle, shared } from "../../shared.js";
import { indexName, normalize, searchClient, searchFilters, snippet, type Document } from "./searchService.js";
import { sources } from "./sources.js";

const recordFields = (number: string, note: string) => `h.title_en titleEn,h.title titleAr,
  CONCAT_WS('\n',h.body_en,h.chain_en,${note}_en) en,CONCAT_WS('\n',h.body,h.chain,${note}) ar,${number} reference`;
const fields: Record<string, string> = {
  record: recordFields("h.num", "h.footnote"),
  virtual: recordFields("v.num", "v.note"),
  intro: "t.title_en titleEn,t.title titleAr,t.intro_en en,t.intro ar",
  commentary: "c.text_en en,c.text ar,c.text_ur ur,c.surah,c.ayahFrom,c.ayahTo",
  sharh: "s.title_en titleEn,s.title titleAr,s.text_en en,s.text ar",
  headingSharh: "s.title_en titleEn,s.title titleAr,s.text_en en,s.text ar",
  article: "p.public_title titleEn,p.public_markdown markdown,p.public_subtitle subtitle,a.handle author,p.published_at publishedAt",
};

async function hydrate(hits: Document[], q: string, filters: Record<string, unknown>) {
  const details = new Map<string, Record<string, any>>();
  await Promise.all(Object.entries(fields).map(async ([type, select]) => {
    const ids = hits.filter(hit => hit.id.startsWith(type + "_")).map(hit => hit.sourceId);
    if (!ids.length) return;
    const s = sources[type];
    const books = type === "article" ? "" : ",b.shortName_en bookName,b.shortName bookAr";
    const data = await rows(`SELECT ${s.id} id,${select}${books} FROM ${s.from}
      WHERE (${s.where}) AND ${s.id} IN (${ids.map(() => "?")})`, ids);
    for (const row of data) details.set(type + "_" + row.id, row);
  }));
  const passages = [...details.values()].filter(row => row.surah && row.ayahFrom);
  const verses = passages.length ? await rows(`SELECT h.h1 surah,h.numInChapter ayah,h.body ar FROM hadiths h
    JOIN books b ON b.id=h.bookId WHERE b.alias='quran' AND (${passages.map(() => "(h.h1=? AND h.numInChapter BETWEEN ? AND ?)").join(" OR ")})
    ORDER BY h.h1,h.numInChapter`, passages.flatMap(r => [r.surah, r.ayahFrom, r.ayahTo || r.ayahFrom])) : [];
  return Promise.all(hits.filter(hit => details.has(hit.id)).map(async hit => {
    const row = details.get(hit.id)!;
    let url = hit.url;
    const ref = url.match(/quran:(\d+):(\d+)(?:-(\d+))?$/);
    if (hit.corpus === "quran" && ref) {
      if (filters.mode === "mushaf") {
        const page = await shared("./lib/QuranMushaf").pageForRef(+ref[1], +ref[2]);
        if (page) url = `/quran/page/${page}?ayah=${ref[1]}:${ref[2]}`;
      } else if (filters.mode === "tafsir" && typeof filters.tafsirMode === "string")
        url = "/quran/tafsir/" + encodeURIComponent(filters.tafsirMode) + hit.url;
    }
    const en = row.markdown ? [row.subtitle, publicArticle(row.markdown).text].filter(Boolean).join("\n") : row.en;
    const reference = row.reference || ref?.[0].slice(6) || (hit.corpus === "sharh" ? hit.url.split("/").at(-1) : "");
    return { id: hit.id, corpus: hit.corpus, url, book: row.bookName || hit.book, bookAr: row.bookAr,
      reference, ayahs: row.surah ? verses.filter(v => v.surah == row.surah && +v.ayah >= +row.ayahFrom && +v.ayah <= +(row.ayahTo || row.ayahFrom))
        .map(v => ({ref: v.surah + ":" + v.ayah, text:v.ar})) : [], titleEn: row.titleEn, titleAr: row.titleAr, author: row.author, publishedAt: row.publishedAt,
      fragments: Object.entries({en, ar: row.ar, ur: row.ur}).filter(([, text]) => text?.trim())
        .map(([lang, text]) => ({lang, html: snippet(text.trim(), q)})) };
  }));
}

export async function resultPage(q: unknown, filters: Record<string, unknown>, page: Page) {
  const {filter, articleScope} = await searchFilters(q, filters);
  const index = searchClient().index<Document>(indexName);
  const query = normalize(String(q));
  const attributesToRetrieve = ["id","sourceId","corpus","book","url"];
  const canonical = filters.sort === "canonical" && filters.area === "quran";
  let hits: Document[], total: number;
  if (canonical || articleScope) {
    // Sort and partition only lightweight identities, across the entire reachable result window.
    const candidates: Document[] = [];
    for (let offset = 0; ; offset += 500) {
      const batch = await index.search(query, {filter, attributesToRetrieve, offset, limit:500});
      candidates.push(...batch.hits);
      if (batch.hits.length < 500) break;
    }
    const selected = candidates.filter(hit => !articleScope || hit.corpus !== "community" ||
      hit.url.startsWith("/blog/") === (articleScope === "blog"));
    if (canonical) {
      const address = (url: string) => {
        const match = url.match(/quran:(\d+):(\d+)/);
        return match ? +match[1] * 1000 + +match[2] : Infinity;
      };
      selected.sort((a,b) => address(a.url) - address(b.url));
    }
    total = selected.length;
    hits = selected.slice(page.offset, page.offset + page.size);
  } else {
    const result = await index.search(query, {filter, attributesToRetrieve, offset:page.offset, limit:page.size + 1});
    hits = result.hits.slice(0,page.size);
    total = result.estimatedTotalHits ?? hits.length;
    const nextOffset = result.hits.length > page.size ? page.offset + page.size : null;
    return {items: await hydrate(hits, String(q), filters), total, nextOffset};
  }
  return {items: await hydrate(hits, String(q), filters), total,
    nextOffset: page.offset + page.size < total ? page.offset + page.size : null};
}
