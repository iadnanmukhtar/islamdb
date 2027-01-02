import { canonicalMatches } from "./canonicalSearch.js";
import { headingMatches } from "./headingSearch.js";
import { corpusSearch } from "./client.js";
import { canonicalIntroductionPath } from "../../../shared/book-path.js";
import { dictionaryResults, interleaveWords, wordResult } from "./dictionaryResults.js";
import { verseScriptBody } from "../../../shared/verse-script.js";
import communityName from "../community/services/CommunityName.js";
import quranMushaf from "../quran/services/QuranMushaf.js";
import arabic from "../reader/services/Arabic.js";
import { catalogScope, matchingBooks, bookUrl } from "./catalogSuggestions.js";
import surahsModule from "../quran/services/Surahs.js";
import { rows, type Page } from "../../db.js";
import {
  maxSearchResults,
  normalize,
  searchFilters,
  snippet,
  toDocument,
  type Document,
} from "./searchService.js";
import { projectSearchHits, scopedSearch, type SearchHit } from "./hadithSearch.js";
import { initialize } from "../study/studyGateway.js";
import { attachOriginalSections, decorateHadiths, headingPath } from "../hadith/hadithNavigation.js";
import { searchText } from "./searchText.js";
import { sources, supportedCommentary } from "./sources.js";

// Preserve word boundaries and numbers when comparing a passage to its section.
function repeatsTitle(title: string | null, section: string | null) {
  const key = (text: string) => text.normalize("NFKD").toLowerCase()
    .replace(/[\p{M}ـ]/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const normalized = title && key(title);
  return !!normalized && !!section && normalized === key(section);
}

const recordFields = (
  number: string,
  note: string,
) => `h.id recordId,h.likes,h.commented,h.title_en titleEn,h.title titleAr,
  CONCAT_WS('\n',h.body_en,h.chain_en,h.footnote_en,${note}_en) en,CONCAT_WS('\n',h.body,h.chain,h.footnote,${note}) ar,${number} reference`;
const fields: Record<string, string> = {
  record: recordFields("h.num", "editorial.note"),
  virtual: recordFields("v.num", "v.note"),
  intro: "t.title_en titleEn,t.title titleAr,t.intro_en en,t.intro ar",
  commentary:
    "CONCAT_WS(' ',c.text_en,c.footnotes_en) en,CONCAT_WS(' ',c.text,c.footnotes) ar,c.surah,c.ayahFrom,c.ayahTo",
  sharh:
    "s.title_en titleEn,s.title titleAr,s.text_en en,s.text ar,h.body sourceAr,h.body_en sourceEn,hb.alias sourceAlias,hb.shortName sourceNameAr,hb.shortName_en sourceNameEn,h.num sourceNumber",
  headingSharh: "s.title_en titleEn,s.title titleAr,s.text_en en,s.text ar,hb.alias sourceAlias,hb.shortName sourceNameAr,hb.shortName_en sourceNameEn,h.level,h.h1,h.h2,h.h3,h.title headingAr,h.title_en headingEn",
  article: `${sources.article.fields},p.id sourceId,a.name author,a.custom_name customName,p.published_at publishedAt`,
};

function normalizedWords(value: string) {
  return normalize(value).match(/[\p{L}\p{N}]+/gu)?.join(" ") || "";
}

function containsPhrase(text: string, phrase: string) {
  return (" " + normalizedWords(text) + " ").includes(" " + phrase + " ");
}

// Highlight the source only when the displayed commentary also contains the match.
function quotedPhrase(
  query: string,
  fragments: { html: string }[],
) {
  const phrase = normalizedWords(query);
  const quoted = phrase && fragments.some(({ html }) =>
    html.includes("<mark>") && containsPhrase(html.replace(/<\/?mark>/g, ""), phrase)
  );
  return quoted ? phrase : "";
}

function sourcePreview(text: string, lang: string, query: string, fragments: { html: string }[]) {
  const phrase = quotedPhrase(query, fragments);
  if (phrase) {
    const tokens = [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
    const terms = phrase.split(" ");
    const normalized = tokens.map((token) => normalize(token[0]));
    const start = normalized.findIndex(
      (word, i) =>
        word === terms[0] &&
        terms.every((term, j) => normalized[i + j] === term),
    );
    if (start >= 0) {
      const first = Math.max(0, start - 6),
        last = Math.min(tokens.length - 1, start + terms.length + 10);
      const end = tokens[last].index + tokens[last][0].length;
      const excerpt =
        (first ? "…" : "") +
        text.slice(tokens[first].index, end) +
        (last < tokens.length - 1 ? "…" : text.slice(end));
      return { lang, matched: true, html: snippet(excerpt, query, true) };
    }
  }
  return { lang, matched: false, html: snippet(text, "") };
}

async function hydrate(
  hits: SearchHit[],
  q: string,
  filters: Record<string, unknown>,
) {
  const revisions = new Map(
    hits.filter((h) => h.corpus === "community").map((h) => [h.id, h.revision]),
  );
  const details = new Map<string, Record<string, any>>();
  // Fetch the full notes for just the current page, not the entire ranked list.
  const studyIds = hits.filter(hit => hit.corpus === "ayah_study").map(hit => hit.id);
  if (studyIds.length) {
    const page = await corpusSearch("study_entries")("", {
      filter: ['corpus = "ayah_study"', "studyId IN " + JSON.stringify(studyIds)],
      attributesToRetrieve: ["id","original","author","subtype","category","tab","references"],
      limit: studyIds.length,
    });
    for (const note of page.hits) {
      const refs = note.references!;
      const [surah, ayahFrom] = refs[0].split(":").map(Number);
      // A shared thematic note may link distant ayat. Iʿrab results each target one ayah.
      details.set(note.id, {
        surah, ayahFrom, ayahTo: ayahFrom,
        ar: note.original,
        reference: refs[0],
        author: note.author,
        study: { category: note.category, subtype: note.subtype, tab: note.tab },
      });
    }
  }
  await Promise.all(
    Object.entries(fields).map(async ([type, select]) => {
      const ids = hits
        .filter((hit) => hit.id.startsWith(type + "_"))
        .map((hit) => hit.sourceId);
      if (!ids.length) return;
      const s = sources[type];
      const books =
        type === "article" ? "" : ",b.shortName_en bookName,b.shortName bookAr,b.name,b.name_en";
      const isRecord = type === "virtual" || type === "record";
      const context = isRecord
        ? ",t.level,t.h1,t.h2,t.h3,t.title contextAr,t.title_en contextEn"
        : "";
      const toc = isRecord
        ? " LEFT JOIN toc t ON t.id=" +
          (type === "virtual" ? "v" : "h") +
          ".tocId"
        : "";
      const load = async (ids: string[]) => {
        const data = await rows(
          `SELECT ${s.id} id,${select}${books}${context} FROM ${s.from}${toc}
          WHERE (${s.where}) AND ${s.id} IN (${ids.map(() => "?")})`,
          ids,
        );
        if (isRecord) {
          const byId = new Map(hits.filter(hit => hit.corpus === "hadith" && hit.id.startsWith(type + "_")).map(hit => [String(hit.sourceId),hit]));
          const reports = data.filter(row => byId.has(String(row.id))).map(row => {
            const hit = byId.get(String(row.id))!;
            return {id: row.recordId, hitId: hit.id, alias: hit.book, book_alias:hit.book,
              virtualId:type === "virtual" ? hit.sourceId : undefined};
          });
          const grades = new Map<string, Record<string, any> | null>();
          for (const row of data) {
            const grade = byId.get(String(row.id))?.primaryGrade;
            if (grade !== undefined) grades.set(String(row.recordId),grade);
          }
          await Promise.all([
            decorateHadiths(reports, grades),
            attachOriginalSections(reports, {virtual: type === "virtual"}),
          ]);
          const metadata = new Map(reports.map(report => [report.hitId,report]));
          for (const row of data) row.report = metadata.get(type + "_" + row.id);
        }
        return data;
      };
      const data = await load(ids.map(String));
      for (const row of data) {
        const id = type + "_" + row.id;
        if (type === "article") {
          const doc = toDocument(type, row);
          if (doc.revision !== revisions.get(id)) continue;
          row.titleEn = doc.title;
          row.en = doc.original;
          row.author = communityName(
            row.author,
            row.customName,
          );
        }
        details.set(id, row);
      }
    }),
  );
  const passages = [...details.values()].filter(
    (row) => row.surah && row.ayahFrom,
  );
  const verses = passages.length
    ? await rows(
        `SELECT h.id,h.h1 surah,h.numInChapter ayah,h.body ar FROM hadiths h
    JOIN books b ON b.id=h.bookId WHERE b.alias='quran' AND (${passages.map(() => "(h.h1=? AND h.numInChapter BETWEEN ? AND ?)").join(" OR ")})
    ORDER BY h.h1,h.numInChapter`,
        passages.flatMap((r) => [r.surah, r.ayahFrom, r.ayahTo || r.ayahFrom]),
      )
    : [];
  return Promise.all(
    hits
      .filter((hit) => details.has(hit.id))
      .map(async (hit) => {
        const row = details.get(hit.id)!;
        let url = hit.url;
        const ref = url.match(/quran:(\d+):(\d+)(?:-(\d+))?$/);
        if (hit.corpus === "quran" && ref) {
          if (filters.mode === "mushaf") {
            const page = await quranMushaf.pageForRef(
              +ref[1],
              +ref[2],
            );
            if (page) url = `/quran/page/${page}?ayah=${ref[1]}:${ref[2]}`;
          } else if (
            filters.mode === "tafsir" &&
            typeof filters.tafsirMode === "string"
          )
            url =
              "/quran/tafsir/" +
              encodeURIComponent(filters.tafsirMode) +
              hit.url;
        }
        if (row.study) {
          if (filters.mode === "mushaf") {
            const page = await quranMushaf.pageForRef(row.surah, row.ayahFrom);
            if (page) url = "/quran/page/" + page + "?ayah=" + row.surah + ":" + row.ayahFrom + "&" + url.split("?")[1];
          }
          url += "&highlight=" + encodeURIComponent(q);
        }
        const en = row.en;
        const reference =
          row.reference ||
          ref?.[0].slice(6) ||
          (hit.corpus === "sharh" ? hit.url.split("/").at(-1) : "");
        const surahNumber = row.surah || ref?.[1];
        const surah = surahNumber && surahsModule.find(surahNumber);
        const quranReference = surah && {
          en: surah.name_en + " " + reference,
          ar: surah.name_ar + " " + arabic.toArabicDigits(String(reference)),
        };
        let sourceReference;
        if (hit.corpus === "tafsir" && quranReference) {
          sourceReference = { ...quranReference, href: "/quran:" + reference };
        } else if (row.sourceNumber || (hit.corpus === "tafsir" && ref)) {
          const number = String(row.sourceNumber || reference);
          const arabicNumber = arabic.toArabicDigits(number);
          sourceReference = {
            href: row.sourceAlias ? "/" + row.sourceAlias + ":" + number : "/quran:" + number,
            en: (row.sourceNameEn || row.sourceAlias || "Quran") + " " + number,
            ar: (row.sourceNameAr || (row.sourceAlias ? row.sourceNameEn : "القرآن")) + ":" + arabicNumber,
          };
        } else if (row.sourceAlias && row.level) {
          sourceReference = {
            href: headingPath(row.sourceAlias,row),
            en: row.headingEn || row.headingAr || row.sourceNameEn,
            ar: row.headingAr || row.headingEn || row.sourceNameAr,
          };
        }
        const meta = row.report;
        const titleEn = row.titleEn && searchText(row.titleEn);
        const titleAr = row.titleAr && searchText(row.titleAr);
        const context =
          row.level && (row.contextAr || row.contextEn)
            ? {
                href: headingPath(hit.book, row),
                ar: row.contextAr && searchText(row.contextAr),
                en: row.contextEn && searchText(row.contextEn),
              }
            : undefined;
        const ayahs = row.surah
          ? verses
              .filter(
                (v) =>
                  v.surah == row.surah &&
                  +v.ayah >= +row.ayahFrom &&
                  +v.ayah <= +(row.ayahTo || row.ayahFrom),
              )
              .map((v) => ({
                ref: Number(v.surah) + ":" + Number(v.ayah),
                text: verseScriptBody(searchText(v.ar)),
                id: v.id,
              }))
          : [];
        const fragments = Object.entries({ en, ar: row.ar })
          .filter(([, text]) => text?.trim())
          .map(([lang, text]) => {
            const plain = searchText(text);
            const body = hit.corpus === "quran" && lang === "ar" ? verseScriptBody(plain) : plain;
            return { lang, html: snippet(body, q, hit.corpus === "quran") };
          });
        const sourcePreviews = [];
        const previewAyahs = hit.corpus === "tafsir" || row.study;
        const phrase = previewAyahs && quotedPhrase(q, fragments);
        const highlight = phrase && ayahs.some(v => containsPhrase(v.text, phrase));
        for (const [lang, body] of [
          ["ar", row.sourceAr],
          ["en", row.sourceEn],
        ]) {
          if (body?.trim())
            sourcePreviews.push(
              sourcePreview(searchText(body), lang, q, fragments),
            );
        }
        return {
          context: context && hit.corpus === "sirah" ? {
            ...context, repeated: {
              en: repeatsTitle(titleEn, context.en),
              ar: repeatsTitle(titleAr, context.ar),
            },
          } : context,
          originalSections: meta?.originalSections,
          canonicalPath: meta?.canonicalPath,
          sourceReference,
          narrator: meta?.hdithNarrator,
          classification: meta?.hdithClassification,
          grade: meta?.primaryGrades?.[0],
          id: hit.id,
          corpus: hit.corpus,
          url,
          references: hit.references,
          book: row.bookName || hit.book,
          bookAr: row.bookAr,
          name: row.name, name_en: row.name_en,
          alias: hit.book,
          record: row.recordId
            ? {
                id: row.recordId,
                num: reference,
                title_en: row.titleEn,
                title: row.titleAr,
                likes: row.likes,
                commented: row.commented,
              }
            : undefined,
          reference,
          quranReference,
          ayahs: previewAyahs
            ? ayahs.map(v => ({ ref: v.ref, html: snippet(v.text, highlight ? q : "", true) }))
            : hit.corpus === "translation" ? ayahs : [],
          sourcePreviews,
          titleEn: titleEn && snippet(titleEn, q, true),
          titleAr: titleAr && snippet(titleAr, q, true),
          postKind: row.postKind,
          isBlog: Boolean(Number(row.isBlog)),
          author: row.author,
          study: row.study,
          publishedAt: row.publishedAt,
          fragments,
        };
      }),
  );
}

async function catalogMatches(
  q: string,
  filters: Record<string, unknown>,
  books: string[],
  commentaries: string[],
) {
  await initialize();
  const surahs = surahsModule;
  const lang = /\p{Script=Arabic}/u.test(q) ? "ar" : "en";
  const matches: Record<string, any>[] = [];
  function add(
    kind: string,
    url: string,
    titleEn: string,
    titleAr: string,
    en: string,
    ar: string,
  ) {
    matches.push({
      id: "catalog:" + url,
      corpus: "catalog",
      kind,
      url,
      titleEn: snippet(searchText(titleEn || ""), q, true),
      titleAr: snippet(searchText(titleAr || ""), q, true),
      ayahs: [],
      fragments: [
        { lang: "en", text: en },
        { lang: "ar", text: ar },
      ]
        .filter((f) => f.text)
        .map((f) => ({ lang: f.lang, html: snippet(searchText(f.text), q, true) })),
    });
  }
  if (filters.category || q.length < 2) return matches;
  const allowed = catalogScope(filters, books, commentaries);
  if (allowed("quran", "quran")) {
    for (const surah of surahs.matches(q))
      add(
        "Quran · Surah",
        "/quran/" + surah.num,
        surah.name_en,
        surah.name_ar,
        "Surah " + surah.num + " · " + surah.ayahs + " ayat",
        surah.revelation_ar,
      );
  }
  for (const book of matchingBooks(q, lang, allowed)) {
    add(
      (
        {
          trans: "Quran · Translation",
          tafsir: "Tafsir",
          sharh: "Sharh",
        } as Record<string, string>
      )[book.type] || "Book",
      bookUrl(book),
      book.name_en || book.shortName_en || book.alias,
      book.name || book.shortName,
      book.authorShortName_en || book.author_en,
      book.authorShortName || book.author,
    );
  }
  return matches;
}

export async function resultPage(
  q: unknown,
  filters: Record<string, unknown>,
  page: Page,
) {
  const { articleScope, books, commentaries, hadith } = await searchFilters(
    q,
    filters,
  );
  const headingResult = (hit: Awaited<ReturnType<typeof canonicalMatches>>[number]) => ({
    ...hit, alias: hit.book, book: hit.bookName, fragments: [], ayahs: [],
    titleEn: snippet(hit.titleEn, String(q), true), titleAr: snippet(hit.titleAr, String(q), true),
  });
  if (filters.headings === "1") {
    const result = await headingMatches(String(q), filters, books, commentaries, page, maxSearchResults);
    return { ...result, items: result.items.map(headingResult) };
  }
  const searchIndex = scopedSearch("result_page", hadith);
  const attributesToRetrieve = [
    "id",
    "sourceId",
    "corpus",
    "book",
    "references",
    "url",
    "revision",
    "primaryGrade",
    "isBlog",
  ];
  async function identities(extra?: string) {
    const hits: Document[] = [];
    // Search keys can read hits but cannot read the index's pagination settings.
    for (let offset = 0; ; offset += 1001) {
      const batch = await searchIndex({
        attributesToRetrieve,
        offset,
        limit: 1001,
      }, extra);
      for (const hit of batch.hits) {
        if (hit.corpus === "intro") hit.url = canonicalIntroductionPath(hit.url);
        hits.push(hit);
      }
      if (batch.hits.length < 1001) return hits;
    }
  }
  const selections = [filters.b].flat();
  const quranFirst =
    !hadith.reference && filters.area === "quran" &&
    selections.includes("quran") &&
    selections.length > 1;
  const candidates = quranFirst
    ? (
        await Promise.all([
          identities('corpus = "quran"'),
          identities('corpus != "quran"'),
        ])
      ).flat()
    : await identities();
  // Older index generations can contain commentary available only in Urdu.
  // Exclude those records before counting or slicing a results page.
  const commentaryIds = candidates.filter(hit => hit.id.startsWith("commentary_")).map(hit => hit.sourceId);
  const excluded = commentaryIds.length ? await rows(
    `SELECT c.id FROM hadiths_commentary c WHERE c.id IN (${commentaryIds.map(() => "?")})
     AND NOT (${supportedCommentary})`, commentaryIds,
  ) : [];
  const excludedIds = new Set(excluded.map(row => "commentary_" + row.id));
  const hits = candidates.filter(
    (hit) =>
      !excludedIds.has(hit.id) && (!articleScope ||
      hit.corpus !== "community" ||
      (hit.isBlog ?? hit.url.startsWith("/blog/")) === (articleScope === "blog")),
  );
  if (filters.sort === "canonical" && filters.area === "quran") {
    const address = (hit: Document) => {
      const intro = hit.url.match(/^\/quran\/(\d+)\/introduction$/);
      if (intro) return +intro[1] * 1000;
      const match = hit.url.match(/quran:(\d+):(\d+)/);
      return match ? +match[1] * 1000 + +match[2] : Number.MAX_SAFE_INTEGER;
    };
    const kinds = ["quran", "translation", "tafsir", "ayah_study"];
    hits.sort(
      (a, b) =>
        address(a) - address(b) ||
        kinds.indexOf(a.corpus) - kinds.indexOf(b.corpus) ||
        String(a.book).localeCompare(String(b.book)) ||
        Number(a.sourceId) - Number(b.sourceId),
    );
  }
  const query = String(q);
  const includeWords = !hadith.reference && !filters.category &&
    catalogScope(filters, books, commentaries)("quran", "quran");
  const [canonical, catalog, dictionary] = await Promise.all([
    canonicalMatches(query, filters, books, commentaries),
    catalogMatches(query, filters, books, commentaries),
    includeWords ? dictionaryResults(query) : { query, words: [] },
  ]);
  catalog.push(...canonical.map(headingResult));
  // Lead with a short run of ayat in Quran scope. Keep dictionary entries
  // reachable even if the query fills the entire 1,000-result window.
  const quranScope = filters.area === "quran" || filters.corpus === "quran" ||
    (selections.length === 1 && selections[0] === "quran");
  let leadingAyahs = 0;
  while (quranScope && leadingAyahs < 3 && hits[leadingAyahs]?.corpus === "quran") leadingAyahs++;
  const merged = interleaveWords(hits, dictionary.words, leadingAyahs);
  const total = Math.min(maxSearchResults, catalog.length + merged.length);
  const end = Math.min(page.offset + page.size, total);
  const prefix = catalog.slice(page.offset, end);
  const start = Math.max(0, page.offset - catalog.length);
  const visible = merged.slice(start, Math.max(0, end - catalog.length));
  const pageHits = await projectSearchHits(
    visible.flatMap(item => "hit" in item ? [item.hit] : []), hadith,
  );
  // Projection can change record IDs for virtual books. Consume the hydrated
  // rows in their original order instead of joining on the pre-projection ID.
  const rowsInOrder = (await hydrate(pageHits, query, filters)).values();
  const items = visible.map(item =>
    "word" in item ? wordResult(item.word, dictionary.query) : rowsInOrder.next().value,
  ).filter(Boolean);
  return {
    items: [...prefix, ...items],
    total,
    previousOffset: page.offset ? Math.max(0, Math.min(page.offset, total) - page.size) : null,
    nextOffset: end < total ? end : null,
  };
}
