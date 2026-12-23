import { bookPath } from "../../../shared/book-path.js";
import tafsirModule from "../quran/services/Tafsir.js";
import bookGroups from "./services/BookGroups.js";
import quranMushafBooks from "../quran/services/QuranMushafBooks.js";
import sharh from "../sharh/services/Sharh.js";
import { rows } from "../../db.js";
import { initialize } from "../study/studyGateway.js";

const mushafArabicNames: Record<string, string> = {
  uthmani: "الْمُصْحَفُ الْعُثْمَانِيُّ",
  "indo-pak": "الْمُصْحَفُ الْهِنْدِيُّ الْبَاكِسْتَانِيُّ",
};

// A reference book in the catalog, with its own reader instead of ayah passages.
const quranDictionary = {
  alias: "quran-dictionary",
  type: "dictionary",
  href: "/quran/dictionary",
  name_en: "Quran Dictionary",
  name: "معجم كلمات القرآن الكريم",
  author: "Virtual book · Quran",
  language: "en-ar",
  description: "Browse Quranic words alphabetically or search by word, root or English meaning. Explore Arabic definitions, morphology and usage in context, with links to the āyāt.",
};
const dictionaryMembership = {
  alias: quranDictionary.alias,
  properties: {
    searchGroups: [{ scope: "tafsir", id: "tafsir-language-rhetoric", label: "Language" }],
  },
};

export async function bookCatalog(collection: string) {
  await initialize();
  const tafsir = tafsirModule;
  const groups = bookGroups;
  const type =
    ({ history: "sirah", translation: "trans" } as Record<string, string>)[
      collection
    ] || collection;
  const entries: Record<string, any>[] =
    type === "mushaf"
      ? quranMushafBooks.catalog().filter(book => book.script !== "warsh")
      : type === "sharh"
        ? await sharh.catalog()
        : type === "trans"
          ? await tafsir.visibleTranslations()
          : type === "tafsir"
            ? tafsir.catalogOrder(await tafsir.visibleTafsirs())
            : await rows(
                `SELECT b.id,b.alias,b.type,b.name,b.name_en,b.shortName_en,b.shortName,b.authorShortName_en,b.authorShortName,b.author_en,b.author,b.properties,b.title_en,b.title,b.lang,b.size,b.death,b.published_year,b.publisher,b.description,
                CASE WHEN b.alias='index' THEN 1 WHEN b.virtual=1 THEN EXISTS(SELECT 1 FROM v_hadiths_virtual_snapshot v WHERE v.book_id=b.id AND NULLIF(TRIM(v.body_en),'') IS NOT NULL)
                  ELSE EXISTS(SELECT 1 FROM hadiths h WHERE h.bookId=b.id AND NULLIF(TRIM(h.body_en),'') IS NOT NULL) END hasEnglish,
                CASE WHEN b.alias='index' THEN 1 WHEN b.virtual=1 THEN EXISTS(SELECT 1 FROM v_hadiths_virtual_snapshot v WHERE v.book_id=b.id AND NULLIF(TRIM(v.body),'') IS NOT NULL)
                  ELSE EXISTS(SELECT 1 FROM hadiths h WHERE h.bookId=b.id AND NULLIF(TRIM(h.body),'') IS NOT NULL) END hasArabic
                FROM books b WHERE b.hidden=0 AND b.type=? AND b.alias<>'quran' ORDER BY b.ordinal,b.id`,
                [type],
              );
  const members = type === "tafsir" ? [...entries, dictionaryMembership] : entries;
  const classifications: { id: string; label: string; aliases: string[] }[] =
    type === "trans"
      ? groups.translationGroups(entries)
      : ["hadith", "sharh", "tafsir"].includes(type)
        ? groups.list(type, members, { membershipOrder: true })
        : [];
  const books = entries.map((b) => ({
    id: type === "mushaf" ? undefined : b.id,
    alias: b.alias,
    type,
    name: type === "mushaf" ? mushafArabicNames[b.script] ?? b.name : b.name,
    name_en: b.name_en || b.shortName_en,
    author: b.authorShortName_en || b.authorShortName || b.author_en || (type === "mushaf" ? "Virtual book · Quran" : ""),
    fullAuthor: b.author_en,
    fullAuthorAr: b.author,
    railName: type === "tafsir" ? tafsir.displayShortName(b, "en").replace(/^Tafs[īi]r\s+/i, "") : b.shortName_en || b.name_en || b.alias,
    publishedYear: b.published_year,
    sortYear: groups.sortYear(b),
    death: b.death,
    deathLabel: b.translationDeathLabel || (b.death ? "d. " + String(b.death).replace(/^d\.\s*/i,"") + (/\b(?:AH|H|CE)\b|هـ/i.test(b.death) ? "" : type==="trans" ? " CE" : " AH") : ""),
    publication: [b.published_year && "Pub. " + b.published_year,b.publisher].filter(Boolean).join(", "),
    description: b.description,
    title: b.title,
    title_en: b.title_en,
    shortName: b.shortName,
    shortName_en: b.shortName_en,
    authorAr: b.authorShortName || b.author,
    size: b.size,
    language: ["sirah", "hadith"].includes(type)
      ? Number(b.hasEnglish)
        ? (Number(b.hasArabic) ? "en-ar" : "en")
        : b.lang === "en"
          ? "en"
          : "ar"
      : tafsir.commentaryLanguages(b).includes("en")
        ? tafsir.commentaryLanguages(b).includes("ar")
          ? "en-ar"
          : "en"
        : "ar",
    href: type === "mushaf" ? b.href : bookPath(type, type === "trans" ? b.quranBookSlug || b.alias : b.alias),
  }));
  if(type==="sharh"){
    const year=(b:typeof books[number])=>Number(String(b.death || "").match(/\d+/)?.[0]) || Infinity;
    books.sort((a,b)=>year(a)-year(b) || String(a.name_en || a.alias).localeCompare(String(b.name_en || b.alias)));
  }
  const highlights: string[] =
    type === "hadith"
      ? classifications.find((g) => g.id === "beginner-books")?.aliases || []
      : type === "tafsir"
        ? tafsir
            .englishHighlights(entries)
            .map(b => b.alias)
        : type === "trans"
          ? groups.modernTranslationShelf(entries).map(b => b.alias)
          : type === "sharh"
            ? [
                "bukhari-ibnhajar",
                "muslim-nawawi",
                "abudawud-shamsalhaqq",
                "tirmidhi-mubarakfuri",
                "nasai-suyuti",
                "ibnmajah-sindi",
                "riyad-ibnallan",
              ]
            : books.map((b) => b.alias);
  return {
    books: type === "tafsir" ? [...books, quranDictionary] : books,
    groups: classifications,
    shelves: [
      {
        label: "Highlighted books",
        books: highlights
          .map((alias) => books.find((b) => b.alias === alias))
          .filter(Boolean),
      },
    ],
  };
}
