import { commentaryChapter, indexedPassageRows, missingPassageFilter, verseChapter } from "./indexedPassages.js";
import { cachedReader } from "../../http/readerCache.js";
import tafsirModule from "./services/Tafsir.js";
import commentaryHeadings from "./services/CommentaryHeadings.js";
import { quranHeadings } from "./studyOutline.js";
import { HttpError, rows } from "../../db.js";
import { verseFields } from "../reader/fields.js";
import { adjacentSurahs, firstCoveredRange, isReverseSurahOrder } from "../../../shared/tafsir-order.js";
import { resolveReaderTafsir, tafsirArticles, tafsirRanges } from "./tafsirContents.js";

type RecordData = Record<string, any>;

export async function tafsirPassage(
  alias: string,
  surah: number,
  ayah: number,
  requestedEnd = ayah,
) {
  const work = await resolveReaderTafsir(alias);
  if (!work) throw new HttpError(410, "Tafsir not found");
  return loadPassage(work, surah, ayah, requestedEnd);
}

async function loadPassage(work: NonNullable<Awaited<ReturnType<typeof tafsirModule.resolveTafsir>>>, surah: number, ayah: number, requestedEnd: number) {
  const tafsir = tafsirModule;
  const headings = await cachedReader(["quran-headings", surah], () => quranHeadings(surah));
  const chapter = headings.find((h) => h.level === 1);
  if (
    !chapter ||
    ayah < (surah === 1 ? 0 : 1) ||
    requestedEnd < ayah ||
    requestedEnd > chapter.surah_ayahs
  )
    throw new HttpError(416, "Ayah outside surah");

  const reverse = isReverseSurahOrder(work);
  const [members, coverage] = await Promise.all([
    work.source === "local" ? commentaryChapter(work.id, surah) : undefined,
    work.source === "local" && reverse ? tafsirRanges(work) : undefined,
  ]);
  const chapters = adjacentSurahs(surah, reverse, coverage);
  let items: RecordData[];
  if (members) {
    items = await indexedPassageRows("commentary", members.filter(row => row.first <= ayah && row.last >= ayah), missing => rows(
      `SELECT id,lastmod,surah,ayahFrom,ayahTo,passageNum,text,text_en,footnotes,footnotes_en
      FROM hadiths_commentary WHERE bookId=? AND surah=? AND ayahFrom<=? AND ayahTo>=?
      ${missingPassageFilter("id", missing)}
      ORDER BY ayahFrom,passageNum,id`,
      [work.id, surah, ayah, ayah, ...(missing ?? [])],
    ));
    for (const entry of items) {
      delete entry.text_ur;
      delete entry.footnotes_ur;
      entry.alias = work.alias;
      for (const lang of ["ar", "en"]) {
        const suffix = lang === "ar" ? "" : "_" + lang;
        if (entry["text" + suffix])
          entry["html_" + lang] = tafsir.renderCommentaryText(
            entry["text" + suffix],
            entry["footnotes" + suffix],
            work.format || "md",
            {
              bracketedFootnotes: lang === "ar",
              footnoteIdPrefix:
                "tafsir-" +
                work.alias +
                "-" +
                entry.id +
                (lang === "ar" || (lang === "en" && !entry.text?.trim()) ? "" : "-" + lang),
            },
          );
      }
    }
  } else {
    try {
      const remote = await tafsir.tafsirEntries(work, surah, ayah);
      items = remote.map((r: RecordData) => ({
        alias: work.alias,
        lastmod: r.lastmod,
        surah,
        ayahFrom: r.startAyah,
        ayahTo: r.endAyah,
        ...(["ar", "en"].includes(work.lang) && {["html_" + work.lang]: r.html}),
      }));
    } catch (cause) {
      throw new HttpError(503, "Unable to load this tafsir passage", { cause });
    }
  }
  const start = items.length ? Math.min(...items.map((r) => r.ayahFrom)) : ayah;
  const end = items.length
    ? Math.max(...items.map((r) => r.ayahTo))
    : requestedEnd;
  const range = [{ surah, startAyah: start, endAyah: end }];
  const ref = { surah, ayah };
  const base = "/quran/tafsir/" + encodeURIComponent(work.slug);
  const introductions = (await tafsirArticles(work.id))
    .map(row => ({ h2: row.h2, title: row.title_en || row.title }));
  const introductionHref = introductions.length ? base + "/introduction" : undefined;
  async function adjacent(direction: number) {
    const neighbor = direction < 0 ? chapters.previous : chapters.next;
    const target =
      tafsir.invocationBoundary(
        range,
        surah,
        ayah,
        direction,
        introductionHref,
        work,
      ) || (await tafsir.adjacentPassage(work, range, direction, ref, { members, coverage, neighbor }));
    return (
      target &&
      (("href" in target && target.href) ||
        tafsir.passageUrl(work, target.surah, target.ayah, target.endAyah))
    );
  }
  const [prev, next, verses, nearby] = await Promise.all([
    adjacent(-1),
    adjacent(1),
    verseChapter(surah).then(members => indexedPassageRows("record",
      members.filter(row => row.first >= start && row.first <= end), missing => rows(
      `SELECT ${verseFields} FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.alias='quran' AND h.h1=?
      AND h.numInChapter BETWEEN ? AND ? ${missingPassageFilter("h.id", missing)}
      ORDER BY h.numInChapter,h.ordinal,h.id`,
      [surah, start, end, ...(missing ?? [])],
    ))),
    cachedReader(["tafsir-nearby-chapters", chapters.previous, chapters.next], () => rows(
      `SELECT t.h1,t.title_en,t.title FROM toc t JOIN books b ON b.id=t.bookId
      WHERE b.alias='quran' AND t.level=1 AND t.quran_subdivision IS NULL AND t.h1 IN (?,?)`,
      [chapters.previous ?? null, chapters.next ?? null],
    )),
  ]);
  const adjacentChapter = (n?: number) => {
    if (!n) return;
    const h = nearby.find((row:RecordData) => Number(row.h1) === n);
    return h && { ...h, path: base + "/" + n };
  };
  const sections = headings.filter(h => h.level > 1).flatMap((heading): RecordData[] => {
    if (!coverage) return [heading];
    const from = Number(heading.start?.split(":")[1]), to = Number(heading.end?.split(":")[1]);
    const first = firstCoveredRange(coverage, surah, from, to);
    return first ? [{ ...heading, href: tafsir.passageUrl(work, surah, ...first) }] : [];
  });
  // commentaryChapter is ordered by ayahFrom, including the invocation at zero.
  const first = coverage ? coverage[surah]?.[0]?.[0] : members ? members[0]?.first ?? null : 1;
  const intro =
    Number(first) === start
      ? await commentaryHeadings.chapter(work.id, surah)
      : null;
  const {
    id,
    slug,
    type,
    shortName,
    shortName_en,
    name,
    name_en,
    lang,
    surah_dir,
  } = work;
  return {
    book: {
      id,
      alias: work.alias,
      authorShortName: work.authorShortName,
      slug,
      source: work.source,
      type,
      shortName,
      shortName_en,
      name,
      name_en,
      lang,
      surah_dir,
    },
    items,
    nextOffset: null,
    canonicalHref: tafsir.passageUrl(work, surah, start, end),
    focus: ayah !== start ? surah + ":" + ayah : undefined,
    tafsirReader: true,
    surah,
    start,
    end,
    verses,
    chapter,
    sections,
    intro: intro && {
      id: intro.id,
      intro: intro.intro,
      intro_en: intro.intro_en,
    },
    introductionHref,
    introductions,
    previousChapter: adjacentChapter(chapters.previous),
    nextChapter: adjacentChapter(chapters.next),
    navigation: {
      prev: coverage && !chapters.previous && first === start && introductionHref ? introductionHref : prev,
      next,
    },
  };
}
