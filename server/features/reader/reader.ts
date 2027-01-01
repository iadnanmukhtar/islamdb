import { introductionPath, standaloneHistoryAlias } from "../../../shared/book-path.js";
import runtime from "../../runtime.js";
import { initialize } from "../study/studyGateway.js";
import { irabAliases, irabTarget } from "../quran/irab.js";
import { tafsirPassage } from "../quran/tafsirPassage.js";
import { resolveReaderTafsir, tafsirContents, tafsirRanges } from "../quran/tafsirContents.js";
import { divisionPassages, isLocalReverseTafsir } from "../../../shared/tafsir-order.js";
import { required, rows, type Page } from "../../db.js";
import { quranSubdivisions } from "../quran/quranSubdivisions.js";
import { sectionForAyah } from "../quran/studyOutline.js";
import { book, catalog } from "../library/books.js";
import { mushaf, passage } from "../quran/passages.js";
import { headingPath } from "../hadith/hadithNavigation.js";
import { historyPage, historySequence } from "../hadith/historySequence.js";
import { hadith } from "../hadith/hadith.js";
import { canonicalReadingPage } from "../library/canonicalHadithToc.js";
import { contents } from "./contents.js";
import { sharh } from "../sharh/sharh.js";

export async function reader(
  parts: string[],
  page: Page,
  sourceBook?: string,
  deferSimilar = false,
): Promise<unknown> {
  const [first, second, ...rest] = parts;
  if (first === "quran" && rest.length === 1) {
    if (second === "introduction" && /^[1-9]\d*$/.test(rest[0]) && Number(rest[0]) <= 114)
      return { canonicalHref: introductionPath("/quran", rest[0]) };
    if (rest[0] === "introduction" && /^\d+$/.test(second))
      return contents(first, ["introduction", second], page);
  }
  if (second === "canonical" && rest.length === 1 && !/^\d/.test(rest[0]))
    return canonicalReadingPage(first, rest[0], page);
  if (!first || (first === "books" && !second)) return catalog(page);
  if (first === "sharh" && rest[0] === "introduction")
    return contents(second, rest, page, "sharh");
  if (first === "sharh")
    return second
      ? sharh(second, rest, page, sourceBook)
      : catalog(page, "sharh");
  if (first === "quran" && second === "page" && rest.length === 1)
    return mushaf(rest[0]);
  const tafsir = first === "quran" && second === "tafsir",
    compare = first === "quran" && second === "translations";
  if ((tafsir || compare) && !rest.length)
    return catalog(page, tafsir ? "tafsir" : "trans");
  const ref = parts.at(-1)?.match(/^(?:quran|passage):(\d+):(\d+)(?:-(\d+))?$/);
  const tafsirEntry = async (surah: string, ayah: string, end = ayah) => {
    if (irabAliases.has(rest[0])) {
      return {canonicalHref: required(await irabTarget(rest[0],Number(surah), Number(ayah)))};
    }
    return tafsirPassage(rest[0], Number(surah), Number(ayah), Number(end));
  };
  if (tafsir && rest.length === 1 && irabAliases.has(rest[0])) return tafsirEntry("1", "1");
  if (tafsir && ref && parts.length === 4)
    return tafsirEntry(ref[1], ref[2], ref[3]);
  if (
    ref &&
    (parts.length === 1 ||
      (first === "quran" && !tafsir && parts.length === 3))
  )
    return passage(
      ref[1],
      ref[2],
      ref[3] || ref[2],
      page,
      compare ? undefined : second,
      compare ? "compare" : "trans",
    );
  if (compare && rest.length === 2 && rest.every((p) => /^\d+$/.test(p)))
    return passage(rest[0], rest[1], rest[1], page, undefined, "compare");
  const division = parts.at(-2);
  const divisionNumber = parts.at(-1);
  if (first === "quran" && (division === "juz" || division === "manzil") &&
      divisionNumber && /^\d+$/.test(divisionNumber) &&
      (parts.length === 3 || (!tafsir && !compare && parts.length === 4) || (tafsir && parts.length === 5))) {
    const entry = required((await quranSubdivisions()).find(r=>r.kind===division && Number(r.number)===Number(divisionNumber)));
    if (tafsir && !irabAliases.has(rest[0])) {
      const work = required(await resolveReaderTafsir(rest[0]));
      if (isLocalReverseTafsir(work)) {
        const first = required(divisionPassages(await tafsirRanges(work), true, entry.start, entry.end)[0]);
        return tafsirEntry(String(first.surah), String(first.ayah), String(first.endAyah));
      }
    }
    const [surah, ayah] = String(entry.start).split(":");
    if (tafsir && division === "manzil" && !irabAliases.has(rest[0]))return {canonicalHref:"/quran/tafsir/"+encodeURIComponent(rest[0])+"/"+surah};
    if (tafsir) return tafsirEntry(surah, ayah);
    const section = required(await sectionForAyah(Number(surah), Number(ayah)));
    if(parts.length===4)await book(second,"trans");
    return {canonicalHref:"/quran/"+(parts.length===4?encodeURIComponent(second)+"/":"")+surah+"/"+Number(section)};
  }
  if (tafsir && rest.length === 2 && /^\d+$/.test(rest[1])) {
    if (irabAliases.has(rest[0])) return tafsirEntry(rest[1],"1");
    const owner = required(await resolveReaderTafsir(rest[0]));
    if (isLocalReverseTafsir(owner)) {
      const [start, end] = required((await tafsirRanges(owner))[Number(rest[1])]?.[0]);
      return tafsirEntry(rest[1], String(start), String(end));
    }
    const first=required((await rows("SELECT ayahFrom FROM hadiths_commentary WHERE bookId=? AND surah=? ORDER BY ayahFrom,passageNum,id LIMIT 1",[owner.id,rest[1]]))[0]);
    return tafsirEntry(rest[1],String(first.ayahFrom));
  }
  if (tafsir && rest.length === 3 && rest.slice(1).every(p => /^\d+$/.test(p)))
    return tafsirEntry(rest[1], rest[2]);
  if (tafsir && rest.length === 1) return tafsirContents(rest[0]);
  if (tafsir) return contents(rest[0], rest.slice(1), page, "tafsir");
  if (
    first === "quran" &&
    second !== "introduction" &&
    second &&
    !/^\d+$/.test(second)
  )
    return contents(second, rest, page, "trans");
  const record = first.match(/^([^:]+):(.+)$/);
  if (record && parts.length === 1) {
    const [, alias, number] = record;
    if (!runtime.booksByAlias.size) await initialize();
    return readReference(alias, number, page, deferSimilar);
  }
  return contents(first, parts.slice(1), page);
}

async function readReference(alias: string, number: string, page: Page, deferSimilar: boolean) {
  const result = await hadith(alias, number, deferSimilar);
  const { book: owner, item } = result;
  if (owner.type !== "sirah") return result;

  const chapter = String(Number(item.h1));
  const section = item.h2 == null ? null : Number(item.h2);
  const groups = await historySequence(owner.id, owner.alias, chapter);
  const group = required(groups.find(g => g.section === section &&
    item.ordinal >= g.firstOrdinal && item.ordinal <= g.lastOrdinal));
  const withinGroup = section == null
    ? "h2 IS NULL AND ordinal BETWEEN ? AND ? AND (ordinal,id) < (?,?)"
    : "h2=? AND (COALESCE(numInChapter,-1),ordinal,id) < (?,?,?)";
  const bounds = section == null
    ? [group.firstOrdinal, group.lastOrdinal]
    : [section, item.numInChapter ?? -1];
  const [position] = await rows(
    `SELECT COUNT(*) n FROM hadiths WHERE bookId=? AND h1=? AND ${withinGroup}`,
    [owner.id, chapter, ...bounds, item.ordinal, item.id],
  );
  const standalone = owner.alias === standaloneHistoryAlias;
  const { size, offset, path } = historyPage(group.href, Number(position.n), !standalone && page.explicitLimit ? page.size : undefined);
  const sectionUrl = path.pathname + path.search;
  const readingPageUrl = standalone ? "/" + owner.alias + ":" + encodeURIComponent(item.num) : sectionUrl;
  const headings = await rows(
    "SELECT id,level,h1,h2,h3,title,title_en,start FROM toc WHERE bookId=? AND h1=? AND (level=1 OR (level=2 AND h2=?)) ORDER BY level",
    [owner.id, item.h1, item.h2],
  );
  const context = headings.map(h => ({ ...h, href: section == null ? group.href : headingPath(owner.alias, h) }));
  // The section URL locates the passage in context. A standalone page only needs the selected record.
  const readingPage = standalone ? {
    book: owner, chapter: required(context[0]), heading: required(context.at(-1)),
    items: [item], pageSize: size, previous: result.previous, next: result.next,
    passageHref: readingPageUrl, contextHref: sectionUrl + "#" + encodeURIComponent(item.num),
  } : await contents(owner.alias, path.pathname.split("/").slice(2), {
    size, offset, explicitLimit: page.explicitLimit, passage: path.searchParams.get("passage") || undefined,
  });
  return { ...result, context, readingPage, readingPageUrl };
}
