import tafsirModule from "./services/Tafsir.js";
import commentaryHeadings from "./services/CommentaryHeadings.js";
import { HttpError } from "../../db.js";
import { initialize } from "../study/studyGateway.js";
import { cachedReader } from "../../http/readerCache.js";
import { isLocalReverseTafsir, type TafsirRanges } from "../../../shared/tafsir-order.js";
import runtime from "../../runtime.js";

type Work = Record<string, any>;

// An introduction, division or surah link may be the first request to the API.
export async function resolveReaderTafsir(alias: string) {
  await initialize();
  return tafsirModule.resolveTafsir(alias);
}

export function tafsirArticles(bookId: number) {
  return cachedReader(["tafsir-introductions", bookId], async () =>
    (await commentaryHeadings.introductionArticles(bookId))
      .filter(row => row.intro?.trim() || row.intro_en?.trim())
      .map(row => ({ id: row.id, h2: Number(row.h2), title: row.title, title_en: row.title_en })),
    "introduction-membership-v3",
  );
}

export function tafsirRanges(work: Work) {
  async function read() {
    const ranges: TafsirRanges = {};
    for (const { surah, ayah, endAyah } of await tafsirModule.publishedPassages(work))
      (ranges[surah] ||= []).push([ayah, endAyah || ayah]);
    return ranges;
  }
  // Only descending local works also need the full coverage on passage reads.
  return isLocalReverseTafsir(work)
    ? cachedReader(["tafsir-ranges", work.id], read)
    : read();
}

export async function tafsirIntroduction(alias: string) {
  const work = await resolveReaderTafsir(alias);
  if (!work) return;
  const [opening] = await tafsirModule.publishedPassages(work, "introduction");
  const chapter = runtime.surahs.find(s => Number(s.num) === opening?.surah);
  const first = opening && chapter && {
    h1: opening.surah, invocation: opening.ayah === 0,
    title_en: opening.ayah === 0 ? "Invocation" : chapter.name_en,
    href: tafsirModule.passageUrl(work, opening.surah, opening.ayah, opening.endAyah),
  };
  return { navigationSlug: isLocalReverseTafsir(work) ? work.slug : undefined, first };
}

export async function tafsirContents(alias: string) {
  const tafsir = tafsirModule;
  const work = await resolveReaderTafsir(alias);
  if (!work) throw new HttpError(410, "Tafsir not found");
  const [works, ranges, introductions] = await Promise.all([
    tafsir.visibleTafsirs(), tafsirRanges(work), tafsirArticles(work.id),
  ]);
  const index = works.findIndex((b: Work) => b.alias === work.alias && b.lang === work.lang);
  const adjacent = (b?: Work) => b && ({
    href: "/quran/tafsir/" + encodeURIComponent(b.slug),
    title: tafsir.displayShortName(b, "en"),
  });
  const { name, name_en, title, title_en, author, author_en, death, size, publisher,
    published_year, aqidah, description, authorShortName, authorShortName_en, shortName, shortName_en } = work;
  return {
    book: { id: work.id, source:work.source, alias: work.alias, slug: work.slug, type: "tafsir", name, name_en, title, title_en, author, author_en,
      death, size, publisher, published_year, aqidah, description, authorShortName, authorShortName_en, shortName, shortName_en, surah_dir: Number(work.surah_dir) || 0 },
    ranges, localSource: work.source === "local",
    introductions,
    previous: adjacent(works[index - 1]), next: adjacent(works[index + 1]),
  };
}
