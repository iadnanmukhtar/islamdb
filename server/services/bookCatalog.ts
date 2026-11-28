import { rows } from "../db.js";
import { shared } from "../shared.js";
import { initialize } from "./studyGateway.js";

export async function bookCatalog(collection: string) {
  await initialize();
  const tafsir = shared("./lib/Tafsir");
  const groups = shared("./lib/BookGroups");
  const type =
    ({ history: "sirah", translation: "trans" } as Record<string, string>)[
      collection
    ] || collection;
  const entries: Record<string, any>[] =
    type === "mushaf"
      ? shared("./lib/QuranMushafBooks").catalog()
      : type === "sharh"
        ? await shared("./lib/Sharh").catalog()
        : type === "trans"
          ? await tafsir.visibleTranslations()
          : type === "tafsir"
            ? tafsir.catalogOrder(await tafsir.visibleTafsirs())
            : await rows(
                `SELECT b.alias,b.type,b.name,b.name_en,b.shortName_en,b.shortName,b.authorShortName_en,b.authorShortName,b.title_en,b.title,b.lang,b.size,b.death,b.published_year,b.publisher,b.description,
                CASE WHEN b.virtual=1 THEN EXISTS(SELECT 1 FROM v_hadiths_virtual_snapshot v WHERE v.book_id=b.id AND NULLIF(TRIM(v.body_en),'') IS NOT NULL)
                  ELSE EXISTS(SELECT 1 FROM hadiths h WHERE h.bookId=b.id AND NULLIF(TRIM(h.body_en),'') IS NOT NULL) END hasEnglish
                FROM books b WHERE b.hidden=0 AND b.type=? AND b.alias<>'quran' ORDER BY b.ordinal,b.id`,
                [type],
              );
  const classifications: { id: string; label: string; aliases: string[] }[] =
    type === "trans"
      ? groups.translationGroups(entries)
      : ["hadith", "sharh", "tafsir"].includes(type)
        ? groups.list(type, entries, { membershipOrder: true })
        : [];
  const books = entries.map((b) => ({
    alias: b.alias,
    type,
    name: b.name,
    name_en: b.name_en || b.shortName_en,
    author: b.authorShortName_en || b.author_en,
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
      ? b.hasEnglish
        ? "en-ar"
        : b.lang === "en"
          ? "en"
          : "ar"
      : tafsir.commentaryLanguages(b).includes("en")
        ? tafsir.commentaryLanguages(b).includes("ar")
          ? "en-ar"
          : "en"
        : "ar",
    href:
      type === "mushaf"
        ? b.href
        : type === "tafsir"
          ? "/quran/tafsir/" + tafsir.tafsirSlug(b.alias)
          : type === "trans"
            ? "/quran/" + (b.quranBookSlug || b.alias)
            : (type === "sharh" ? "/sharh/" : "/") + b.alias,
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
            .map((b: { alias: string }) => b.alias)
        : type === "trans"
          ? groups.modernTranslationAliases(classifications)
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
    books,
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
