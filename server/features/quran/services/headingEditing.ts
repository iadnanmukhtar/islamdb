import fs from "fs";
import { settings } from "../../../../scripts/config.js";
import Arabic from "../../reader/services/Arabic.js";
import Utils from "../../reader/services/Utils.js";
import QuranTocSubdivisions from "./QuranTocSubdivisions.js";
import QuranMushaf from "./QuranMushaf.js";
import runtime from "../../../runtime.js";
import {
  type Row,
  write,
  sql,
} from "../../reader/services/editorSql.js";
import { cacheBaseName } from "../../reader/services/DiskCache.js";
import debugModule from "../../reader/services/Debug.js";

const debug = debugModule("hadithdb:Update");
function quranHeadingEndAyah(heading: Row) {
  var explicitEnd = quranAyahFromHeadingStart(
    heading.end || heading.h3_end || heading.h2_end,
  );
  if (Number.isInteger(explicitEnd)) return explicitEnd;
  var startAyah = quranAyahFromHeadingStart(
    heading.start || heading.h3_start || heading.h2_start,
  );
  var count = parseInt(
    heading.count || heading.h3_count || heading.h2_count,
    10,
  );
  if (Number.isInteger(startAyah) && Number.isInteger(count) && count > 0)
    return startAyah + count - 1;
  return NaN;
}

export function isQuranThemeHeading(heading: Row) {
  return (
    heading &&
    heading.book_alias === "quran" &&
    [2, 3].includes(parseInt(heading.level, 10))
  );
}

export async function generateAndSaveQuranHeadingTitle(
  heading: Row,
  col: string,
  userId: string,
) {
  if (!isQuranThemeHeading(heading)) return "";
  var title = await generateQuranHeadingTitle(heading, col);
  await write(`UPDATE toc
    SET lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP(), ${col}=${sql(title)}
    WHERE id=${heading.tId || heading.id}`);
  return title;
}

async function generateQuranHeadingTitle(heading: Row, col: string) {
  if (col !== "title_en") return "";
  var title = Utils.trimToEmpty(
    await Utils.openai(await buildQuranHeadingTitlePrompt(heading, col)),
  );
  title = title
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/\s*[.۔]\s*$/g, "")
    .trim();
  title = Utils.replacePBUH(title);
  return title
    ? `✧ ${title.replace(/^(?:\[(?:Machine|AI)\]|✧)\s*/i, "")}`
    : "✧ Passage";
}

async function buildQuranHeadingTitlePrompt(heading: Row, col: string) {
  var surah = Number(heading.h1);
  var startAyah = quranAyahFromHeadingStart(
    heading.start || heading.h3_start || heading.h2_start,
  );
  var endAyah = quranHeadingEndAyah(heading);
  var ayahRows: Row[] = [];
  if (Number.isInteger(startAyah) && Number.isInteger(endAyah)) {
    ayahRows = await runtime.query(`SELECT num, body_en, body
      FROM hadiths
      WHERE bookId=${parseInt(heading.book_id, 10)} AND h1=${surah}
        AND numInChapter BETWEEN ${startAyah} AND ${endAyah}
      ORDER BY numInChapter
      LIMIT 40`);
  }
  var parent =
    parseInt(heading.level, 10) === 3
      ? (
          await runtime.query(`SELECT h2_title_en AS title_en, h2_title AS title
      FROM v_toc
      WHERE book_id=${parseInt(heading.book_id, 10)} AND level=2 AND h1=${surah} AND h2=${Number(heading.h2)}
      LIMIT 1`)
        )[0]
      : null;
  var headingLevel = parseInt(heading.level, 10);
  var h2StyleWhere = Number.isFinite(Number(heading.h2))
    ? ` AND h2<${Number(heading.h2)}`
    : "";
  var siblingRows =
    headingLevel === 3
      ? await runtime.query(`SELECT h3, h3_title_en AS title_en, h3_title AS title, h3_start AS start, h3_count AS count
      FROM v_toc
      WHERE book_id=${parseInt(heading.book_id, 10)} AND level=3 AND h1=${surah} AND h2=${Number(heading.h2)}
      ORDER BY CAST(SUBSTRING_INDEX(h3_start, ':', -1) AS UNSIGNED), h3
      LIMIT 30`)
      : await runtime.query(`SELECT h2, h2_title_en AS title_en, h2_title AS title, h2_start AS start, h2_count AS count
      FROM v_toc
      WHERE book_id=${parseInt(heading.book_id, 10)} AND level=2 AND h1=${surah}${h2StyleWhere}
      ORDER BY h2 DESC
      LIMIT 12`);
  var language = "English";
  var style =
    "Return only one concise English title in sentence case. Do not add punctuation.";
  var lines = [
    "Treat the Quran and its headings as classical Islamic scripture and scholarly reading structure.",
    `Content type: generated ${headingLevel === 3 ? "Quran subsection heading" : "Quran passage heading"} for the Quran reader.`,
    `Create a ${language} Quran ${headingLevel === 3 ? "h3 subsection" : "h2 passage"} title.`,
    style,
    "Base the title primarily on the actual ayat text in the target range.",
    headingLevel === 3
      ? "Use the parent and neighboring headings only to match tone, scope, and naming style."
      : "Use the previous h2 headings only to match tone, scope, and naming style.",
    "Do not simply copy, combine, or paraphrase old subsection titles unless that is what the ayat themselves support.",
    'In personal names, render ibn/bin as "b." and bint as "bt.".',
    "",
    `Surah: ${surah}`,
    `Range: ${surah}:${startAyah}-${endAyah}`,
    "",
    "Ayat text to title:",
  ];
  ayahRows.forEach((row) => {
    var text = row.body_en || row.body;
    lines.push(`${row.num}: ${Utils.trimToEmpty(text).replace(/\s+/g, " ")}`);
  });
  lines.push(
    "",
    "Heading style context:",
    `Current title English: ${Utils.trimToEmpty(heading.title_en)}`,
    `Current title Arabic: ${Utils.trimToEmpty(heading.title)}`,
  );
  if (
    heading.merge_source_title_en ||
    heading.merge_next_title_en ||
    heading.merge_source_title ||
    heading.merge_next_title
  ) {
    lines.push(
      `Merged title 1 English: ${Utils.trimToEmpty(heading.merge_source_title_en)}`,
      `Merged title 1 Arabic: ${Utils.trimToEmpty(heading.merge_source_title)}`,
      `Merged title 2 English: ${Utils.trimToEmpty(heading.merge_next_title_en)}`,
      `Merged title 2 Arabic: ${Utils.trimToEmpty(heading.merge_next_title)}`,
    );
  }
  if (parent)
    lines.push(
      `Parent h2 English: ${Utils.trimToEmpty(parent.title_en)}`,
      `Parent h2 Arabic: ${Utils.trimToEmpty(parent.title)}`,
    );
  lines.push(
    "",
    headingLevel === 3 ? "Neighboring themes:" : "Previous h2 heading style:",
  );
  siblingRows.forEach((row) => {
    var number = row.h3 || row.h2 || "";
    lines.push(
      `- ${number}: ${Utils.trimToEmpty(row.title_en)} / ${Utils.trimToEmpty(row.title)} (${row.start || ""}, ${row.count || ""} āyāt)`,
    );
  });
  return lines.join("\n");
}

function quranAyahFromHeadingStart(start: string) {
  var parts = Utils.trimToEmpty(start).split(/:/);
  return parseInt(Arabic.toLatinDigits(parts[parts.length - 1] || ""), 10);
}

export async function invalidateQuranSurahCaches(surah: number) {
  QuranTocSubdivisions.invalidateSectionRanges();
  await Promise.all([
    Utils.flushCacheContaining(`quran:surah:${Number(surah)}`),
    Utils.flushCacheContaining("quran:navigation-tocs"),
  ]);
  var cacheDir = Utils.cacheBookDirectory("quran", "quran");
  if (!fs.existsSync(cacheDir)) {
    debug(
      `quran ${surah} cache invalidation skipped: ${cacheDir} does not exist`,
    );
    return;
  }
  var surahPattern = new RegExp(`_${Number(surah)}(?:_|$|\\?)`);
  var filenames = fs.readdirSync(cacheDir);
  var matched = 0;
  var deleted = 0;
  for (const filename of filenames) {
    const cachedName = cacheBaseName(filename);
    var currentQuranSurahCache =
      isCurrentQuranCacheFile(cachedName) &&
      surahPattern.test(cachedName.slice(0, -".html".length));
    var currentPassageCache =
      cachedName.startsWith(`_passage:${surah}:`) &&
      cachedName.endsWith(".html");
    if (currentQuranSurahCache || currentPassageCache) {
      matched++;
      if (await Utils.flushCachedFile(`${cacheDir}/${cachedName}`)) deleted++;
    }
  }
  debug(
    `quran ${surah} cache invalidation scanned ${filenames.length}, matched ${matched}, deleted ${deleted}`,
  );
}

export async function invalidateQuranMushafHeadingPageCaches(heading: Row) {
  if (!isQuranThemeHeading(heading)) return;
  var surah = Number(heading.h1);
  var startAyah = Math.max(
    1,
    quranAyahFromHeadingStart(
      heading.start || heading.h3_start || heading.h2_start,
    ),
  );
  var parsedEndAyah = quranHeadingEndAyah(heading);
  var endAyah = Number.isInteger(parsedEndAyah)
    ? Math.max(startAyah, parsedEndAyah)
    : startAyah;
  var firstPage = await QuranMushaf.pageForRef(surah, startAyah);
  var lastPage = await QuranMushaf.pageForRef(surah, endAyah);
  if (
    firstPage == null ||
    lastPage == null ||
    !Number.isInteger(firstPage) ||
    !Number.isInteger(lastPage)
  )
    return;
  var affectedPages = new Set<number>();
  for (
    var page = Math.min(firstPage, lastPage);
    page <= Math.max(firstPage, lastPage);
    page++
  )
    affectedPages.add(page);
  var headingLabel = `${surah}.${Number(heading.h2)}`;
  if (Number(heading.level) === 3) headingLabel += `.${Number(heading.h3)}`;
  await invalidateQuranMushafPageNumberCaches(
    affectedPages,
    `heading ${headingLabel}`,
  );
}

async function invalidateQuranMushafPageNumberCaches(
  affectedPages: Set<number>,
  label: string,
) {
  if (!(affectedPages instanceof Set) || affectedPages.size < 1) return;
  var cacheDirectories = [
    `${settings.publication.stateDir}/cache`,
    Utils.cacheBookDirectory("pages", "quran"),
    Utils.cacheBookDirectory("quran", "quran"),
  ];
  var matched = 0;
  var deleted = 0;
  for (const cacheDir of cacheDirectories) {
    if (!fs.existsSync(cacheDir)) continue;
    for (const filename of fs.readdirSync(cacheDir)) {
      var cachedName = cacheBaseName(filename);
      var match = cachedName.match(/^_quran_page_(\d+)(?:\D|$)/);
      if (!match || !affectedPages.has(Number(match[1]))) continue;
      matched++;
      if (await Utils.flushCachedFile(`${cacheDir}/${cachedName}`)) deleted++;
    }
  }
  affectedPages.forEach((pageNumber) => QuranMushaf.invalidatePage(pageNumber));
  QuranMushaf.invalidateMappings();
  var pageNumbers = Array.from(affectedPages).sort((a, b) => a - b);
  debug(
    `quran Mushaf cache invalidation ${label || ""} pages ${pageNumbers.join(",")}, matched ${matched}, deleted ${deleted}`,
  );
}

function isCurrentQuranCacheFile(cachedName: string) {
  return cachedName.startsWith("_quran") && cachedName.endsWith(".html");
}
