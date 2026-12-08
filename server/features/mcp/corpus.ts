import { indexedReaderPart } from "../reader/detailIndex.js";
import utilsModule from "../reader/services/Utils.js";
import hdithmetadataModule from "../hadith/services/HdithMetadata.js";
import hadithJsonMetadata from "../hadith/services/HadithJsonMetadata.js";
import tafsirModule from "../quran/services/Tafsir.js";
import hadithMcp from "./services/HadithMcp.js";
import quranRecitations from "../quran/services/QuranRecitations.js";
import runtime from "../../runtime.js";
import { reportGradeData } from "../hadith/gradeIndex.js";
import { relatedHadiths } from "../hadith/hadith.js";
import { rows } from "../../db.js";
import { sources } from "../search/sources.js";

const missing = () =>
  Response.json({ error: "Source record not found" }, { status: 404 });

// Supply the same public record shapes consumed by HadithMcp.fetchJson from this library.
async function scripture(alias: string, number: string) {
  const owner = runtime.booksByAlias.get(alias);
  if (
    !owner ||
    Number(owner.hidden) ||
    !["hadith", "quran", "sirah", "history"].includes(owner.type)
  )
    return missing();
  const load = () => scriptureItems(owner, alias, number);
  const data = ["hadith", "sirah", "history"].includes(owner.type)
    ? await indexedReaderPart("mcp:" + alias, number, "projection", load, value => value != null)
    : await load();
  return data == null ? missing() : Response.json(data);
}

async function scriptureItems(owner: NonNullable<ReturnType<typeof runtime.booksByAlias.get>>, alias: string, number: string) {
  const virtual = Number(owner.virtual) === 1;
  const source = virtual ? sources.virtual : sources.record;
  const entry = virtual ? "v" : "h";
  const items = await rows(
    `SELECT h.id,h.part,h.gradeId,h.title,h.title_en,h.chain,h.chain_en,
    ${alias === "quran" ? "COALESCE(NULLIF(h.body_ar_alt,''),h.body)" : "h.body"} body,h.body_en,
    ${virtual ? "v.note footnote,v.note_en footnote_en,v.id gradeVirtualId" : "h.footnote,h.footnote_en"},
    ${entry}.num,${entry}.numInChapter,${entry}.h1,${entry}.h2,${entry}.h3
    FROM ${source.from} WHERE ${entry}.bookId=? AND ${entry}.num=? ORDER BY ${entry}.ordinal,${entry}.id`,
    [owner.id, number],
  );
  if (!items.length) return null;
  const headings = await rows(
    `SELECT level,h1,h2,h3,title,title_en FROM toc WHERE bookId=? AND h1 IN
    (${items.map(() => "?").join(",")}) AND quran_subdivision IS NULL`,
    [owner.id, ...items.map((item) => item.h1)],
  );
  for (const item of items) {
    Object.assign(item, {
      ref: alias + ":" + item.num,
      book_alias: alias,
      book_name: owner.name,
      book_name_en: owner.name_en,
      book_shortName: owner.shortName,
      book_shortName_en: owner.shortName_en,
    });
    for (const h of headings) {
      if (
        h.h1 != item.h1 ||
        (h.level >= 2 && h.h2 != item.h2) ||
        (h.level === 3 && h.h3 != item.h3)
      )
        continue;
      item[`h${h.level}_title`] = h.title;
      item[`h${h.level}_title_en`] = h.title_en;
    }
    for (const key of ["h1", "h2", "h3", "numInChapter"])
      if (item[key] != null) item[key] = Number(item[key]);
    const utils = utilsModule;
    if (alias === "quran") {
      for (const key of ["body", "body_en", "footnote", "footnote_en"])
        item[key] = utils.escapeMarkdownText(item[key]);
    } else {
      item.path = [
        alias,
        ...[item.h1, item.h2, item.h3]
          .filter((n) => n != null)
          .map(utils.formatHadithHeadingNumber),
      ].join("/");
    }
    if (owner.type === "hadith") {
      const metadata = hdithmetadataModule;
      const grades = await reportGradeData(item.id, true, item.gradeVirtualId);
      delete item.gradeVirtualId;
      const [detail, similar] = await Promise.all([
        metadata.forHadith(item.id, { opinions: grades.opinions }),
        relatedHadiths({ id: item.id, part: item.part }),
      ]);
      const primary = grades.legacy[0];
      if (primary) Object.assign(item, {
        grade_grade: primary.grade, grade_grade_en: primary.grade_en,
        grader_shortName: primary.shortName, grader_shortName_en: primary.shortName_en,
        grader_name: primary.name, grader_name_en: primary.name_en,
      });
      item.similar = similar;
      item.hdithMetadata = {
        ...detail,
        grades: metadata.withPrimaryGrade(detail?.grades || [], item),
      };
    }
  }
  return hadithJsonMetadata.publicJson(items);
}

function commentaryRows(bookId: number, surah: number, ayah: number) {
  return rows(
    `SELECT id,ayahFrom,ayahTo,text,text_en,footnotes,footnotes_en FROM hadiths_commentary
    WHERE bookId=? AND surah=? AND ayahFrom<=? AND ayahTo>=? ORDER BY ayahFrom,passageNum,id`,
    [bookId, surah, ayah, ayah],
  );
}

export async function translationText(
  book: Record<string, any>,
  surah: number,
  ayah: number,
) {
  const rows = await commentaryRows(book.id, surah, ayah);
  const tafsir = tafsirModule;
  const stored = rows.find((r) => r.text_en?.trim());
  const entry = tafsir
    .splitTranslationRowByAyah(stored, book)
    .find((r: Record<string, any>) => Number(r.ayahFrom) === ayah);
  if (!entry)
    throw new Error(
      `No translation text available from ${book.alias} for quran:${surah}:${ayah}.`,
    );
  const html = tafsir.renderLocalCommentaryLanguage(
    { ...entry, format: book.format },
    false,
    "en",
    book.alias,
  );
  return hadithMcp.htmlToText(html);
}

export async function corpusFetch(input: string, init?: RequestInit) {
  init?.signal?.throwIfAborted();
  const url = new URL(input);
  const ref = url.pathname.match(
    /\/([a-z0-9_-]+):([0-9]+(?:[:.-][0-9]+)*[a-z]?)$/,
  );
  if (ref && url.searchParams.get("json") === "1")
    return scripture(ref[1], ref[2]);
  const q = url.searchParams;
  const tafsir = tafsirModule;
  if (url.pathname.endsWith("/quran/api/proxy/tafsir/books"))
    return Response.json(await tafsir.visibleTafsirs());
  if (url.pathname.endsWith("/quran/api/proxy/tafsir/local")) {
    const src = q.get("src") || "";
    const work = await tafsir.resolveTafsir(src);
    if (!work || work.source !== "local") return missing();
    const ayah = Number(q.get("a"));
    const surah = Number(q.get("s"));
    const passages = await indexedReaderPart("mcp-tafsir:" + work.alias, JSON.stringify([surah, ayah]), "projection",
      () => commentaryRows(work.id, surah, ayah), rows => rows.length > 0);
    const entries = passages
      .map((row) => {
        row.format = work.format;
        return {
          id: row.id,
          ayahs_start: row.ayahFrom,
          count: row.ayahTo - row.ayahFrom,
          arabic_html: tafsir.renderLocalCommentaryLanguage(
            row,
            false,
            "ar",
            src,
          ),
          translation_html: tafsir.renderLocalCommentaryLanguage(
            row,
            false,
            "en",
            src,
          ),
        };
      })
      .filter((entry) => entry.arabic_html || entry.translation_html);
    return entries.length ? Response.json({ entries }) : missing();
  }
  const audio = quranRecitations;
  if (url.pathname.endsWith("/quran/api/proxy/quran-audio/recitations"))
    return Response.json({ recitations: await audio.list() });
  if (url.pathname.endsWith("/quran/api/proxy/quran-audio/passage"))
    return Response.json({
      audio: await audio.passage(
        q.get("reciter"),
        Number(q.get("s")),
        Number(q.get("from")),
        Number(q.get("to")),
      ),
    });
  return missing();
}
