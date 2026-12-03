import fs from "fs";
import createError from "http-errors";
import Arabic from "../../reader/services/Arabic.js";
import Utils from "../../reader/services/Utils.js";
import QuranTocSubdivisions from "./QuranTocSubdivisions.js";
import QuranMushaf from "./QuranMushaf.js";
import Surahs from "./Surahs.js";
import runtime from "../../../runtime.js";
import { Library } from "../../library/services/Model.js";
import { type Request } from "express";
import {
  type Row,
  type Id,
  write,
  sql,
} from "../../reader/services/editorSql.js";
import { cacheBaseName } from "../../reader/services/DiskCache.js";
import { settings } from "../../../../scripts/config.js";
import debugModule from "../../reader/services/Debug.js";

const debug = debugModule("hadithdb:Update");
export async function updateQuranPassageRange(
  headingId: Id,
  value: unknown,
  userId: string,
) {
  headingId = parseInt(String(headingId), 10);
  if (!Number.isInteger(headingId) || headingId <= 0)
    throw createError(400, "Invalid heading id");
  var payload = parsePassageRangeValue(value);
  var heading = await quranSectionFromId(headingId, value);
  if (!heading) throw createError(404, "Heading not found");
  if (heading.book_alias !== "quran")
    throw createError(400, "Passage ranges can only be set for Quran headings");
  if (parseInt(heading.level, 10) !== 2)
    throw createError(
      400,
      "Passage ranges can only be set for level 2 Quran passage headings",
    );
  var surah = parseInt(heading.h1, 10);
  validateAyahRange(payload.startAyah, payload.endAyah, surah);
  var rangeRows = await runtime.query(`SELECT COUNT(*) AS count
    FROM hadiths
    WHERE bookId=${parseInt(heading.book_id, 10)} AND h1=${surah} AND numInChapter BETWEEN ${payload.startAyah} AND ${payload.endAyah}`);
  if (
    !rangeRows[0] ||
    Number(rangeRows[0].count) !== payload.endAyah - payload.startAyah + 1
  )
    throw createError(
      400,
      `Ayah range ${surah}:${payload.startAyah}-${payload.endAyah} is outside this surah`,
    );
  var startRef = `${surah}:${payload.startAyah}`;
  var start0 = quranNum0(surah, payload.startAyah);
  var endRef = `${surah}:${payload.endAyah}`;
  var end0 = quranNum0(surah, payload.endAyah);
  var count = payload.endAyah - payload.startAyah + 1;
  var updateResult = await write(`UPDATE toc
    SET lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP(), start=${sql(startRef)}, end=${sql(endRef)}, start0=${start0}, end0=${end0}, count=${count}
    WHERE id=${heading.tId || heading.id}`);
  await normalizeQuranSurahHeadingRanges(heading.book_id, surah, userId, {
    deleteOrphanSubsections: true,
  });
  await relinkQuranSurahAyahsToSections(heading.book_id, surah);
  await syncQuranSurahHadithHeadingNumbers(heading.book_id, surah);
  await QuranMushaf.syncSectionMappings(surah);
  QuranTocSubdivisions.invalidateSectionRanges();

  await invalidateQuranSurahCaches(surah);
  await invalidateQuranMushafPageCaches(surah);
  return {
    message: updateResult.message,
    value: {
      startAyah: payload.startAyah,
      endAyah: payload.endAyah,
      start: startRef,
      start0: start0,
      count: count,
    },
  };
}

export async function reindexQuranSurah(
  sectionHeadingId: Id,
  value: unknown,
  userId: string,
) {
  var section = await quranSectionFromId(sectionHeadingId, value);
  if (!section) throw createError(404, "Passage heading not found");
  var bookId = parseInt(section.book_id, 10);
  var surah = Number(section.h1);
  var surahs = [surah - 1, surah, surah + 1].filter(
    (value) => Number.isInteger(value) && value >= 1 && value <= 114,
  );
  var mushafMappingCounts: Record<
    number,
    Awaited<ReturnType<typeof QuranMushaf.syncSectionMappings>>
  > = {};
  for (const affectedSurah of surahs) {
    await normalizeQuranSurahHeadingRanges(bookId, affectedSurah, userId, {
      deleteOrphanSubsections: true,
    });
    await relinkQuranSurahAyahsToSections(bookId, affectedSurah);
    await syncQuranSurahHadithHeadingNumbers(bookId, affectedSurah);
    mushafMappingCounts[affectedSurah] =
      await QuranMushaf.syncSectionMappings(affectedSurah);
  }
  for (const affectedSurah of surahs) {
    await invalidateQuranSurahCaches(affectedSurah);
    await invalidateQuranMushafPageCaches(affectedSurah);
  }
  await invalidateQuranTocCaches();
  await invalidateAllQuranNavigationCaches();
  await rebuildQuranInMemoryCaches();
  return {
    message: `Reindexed Quran Surahs ${surahs.join(", ")}`,
    value: {
      h1: surah,
      h2: Number(section.h2),
      path: `quran/${surah}/${Number(section.h2)}`,
      reindexedSurahs: surahs,
      mushafMappingCounts: mushafMappingCounts,
    },
  };
}

async function invalidateQuranTocCaches() {
  var cacheDir = Utils.cacheBookDirectory("quran", "quran");
  if (!fs.existsSync(cacheDir)) return;
  var filenames = fs.readdirSync(cacheDir);
  for (const filename of filenames) {
    var cachedName = cacheBaseName(filename);
    if (!isCurrentQuranCacheFile(cachedName)) continue;
    var cacheKey = cachedName.slice(0, -".html".length);
    if (cacheKey === "_quran" || !/_\d+(?:_|$|\?)/.test(cacheKey))
      await Utils.flushCachedFile(`${cacheDir}/${cachedName}`);
  }
}

async function invalidateAllQuranNavigationCaches() {
  var cacheDir = Utils.cacheBookDirectory("quran", "quran");
  if (!fs.existsSync(cacheDir)) return;
  var filenames = fs.readdirSync(cacheDir);
  var matched = 0;
  var deleted = 0;
  for (const filename of filenames) {
    var cachedName = cacheBaseName(filename);
    if (!isCurrentQuranCacheFile(cachedName)) continue;
    var cacheKey = cachedName.slice(0, -".html".length);
    if (!/_\d+(?:_|$|\?)/.test(cacheKey)) continue;
    matched++;
    if (await Utils.flushCachedFile(`${cacheDir}/${cachedName}`)) deleted++;
  }
  debug(
    `quran navigation cache invalidation scanned ${filenames.length}, matched ${matched}, deleted ${deleted}`,
  );
}

async function rebuildQuranInMemoryCaches() {
  QuranTocSubdivisions.invalidateAll();
  await Surahs.load();
  var quranBook = Library.instance.findBook("quran");
  if (quranBook) {
    quranBook.chapters = undefined;
    await quranBook.getChapters();
  }
  await QuranTocSubdivisions.preload();
}

export async function addQuranSection(
  anchorHeadingId: Id,
  value: unknown,
  userId: string,
) {
  anchorHeadingId = parseInt(String(anchorHeadingId), 10);
  if (!Number.isInteger(anchorHeadingId) || anchorHeadingId <= 0)
    throw createError(400, "Invalid passage heading id");
  var payload = parseSectionValue(value);
  var anchor = await quranSectionFromId(anchorHeadingId);
  if (!anchor) throw createError(404, "Passage heading not found");
  if (anchor.book_alias !== "quran")
    throw createError(
      400,
      "Passages can only be added here for Quran headings",
    );
  if (parseInt(anchor.level, 10) !== 2)
    throw createError(
      400,
      "Passages can only be added from a level 2 Quran heading",
    );
  var bookId = parseInt(anchor.book_id, 10);
  var surah = parseInt(anchor.h1, 10);
  validateAyahRange(payload.startAyah, payload.endAyah, surah);
  var insertH2 = Number(anchor.h2) + (payload.position === "before" ? 0 : 1);
  if (!Number.isInteger(insertH2) || insertH2 < 1)
    throw createError(400, "Invalid passage position");
  var insertOrdinal = await quranSectionInsertOrdinal(anchor, payload.position);
  await write(`UPDATE toc
    SET ordinal=ordinal+1
    WHERE bookId=${bookId} AND ordinal>=${insertOrdinal}`);
  await write(`UPDATE toc
    SET h2=h2+1
    WHERE bookId=${bookId} AND h1=${surah} AND h2>=${insertH2} AND level IN (2, 3)`);
  var startRef = `${surah}:${payload.startAyah}`;
  var start0 = quranNum0(surah, payload.startAyah);
  var endRef = `${surah}:${payload.endAyah}`;
  var end0 = quranNum0(surah, payload.endAyah);
  var count = payload.endAyah - payload.startAyah + 1;
  var insertResult = await write(`INSERT INTO toc
    (ordinal, bookId, level, h1, h2, h3, title_en, title, intro_en, intro, start, end, start0, end0, count, lastmod_user, lastfixed)
    VALUES
    (${insertOrdinal}, ${bookId}, 2, ${surah}, ${insertH2}, NULL, ${sql(payload.title_en)}, ${sql(payload.title)}, NULL, NULL, ${sql(startRef)}, ${sql(endRef)}, ${start0}, ${end0}, ${count}, '${userId}', CURRENT_TIMESTAMP())`);
  await relinkQuranAyahRangeToSection(
    bookId,
    surah,
    insertResult.insertId,
    insertH2,
    payload.startAyah,
    payload.endAyah,
  );
  await syncQuranSurahHadithHeadingNumbers(bookId, surah);

  await invalidateQuranSurahCaches(surah);
  return {
    message: insertResult.message,
    value: {
      id: insertResult.insertId,
      h1: surah,
      h2: insertH2,
      path: `quran/${surah}/${insertH2}`,
      start: startRef,
      startAyah: payload.startAyah,
      endAyah: payload.endAyah,
      count: count,
    },
  };
}

export async function addQuranSubsection(
  sectionHeadingId: Id,
  value: unknown,
  userId: string,
) {
  sectionHeadingId = parseInt(String(sectionHeadingId), 10);
  if (!Number.isInteger(sectionHeadingId) || sectionHeadingId <= 0)
    throw createError(400, "Invalid passage heading id");
  var payload = parseSubsectionValue(value);
  var section = await quranSectionFromId(sectionHeadingId, value);
  if (!section) throw createError(404, "Passage heading not found");
  if (section.book_alias !== "quran")
    throw createError(
      400,
      "Subsections can only be added here for Quran headings",
    );
  if (parseInt(section.level, 10) !== 2)
    throw createError(
      400,
      "Subsections can only be added within a level 2 passage",
    );
  var surah = parseInt(section.h1, 10);
  validateAyahRange(payload.startAyah, payload.endAyah, surah);
  validateSubsectionWithinSection(payload, section);
  var h3 = await nextQuranSubsectionNumber(section.book_id, surah, section.h2);
  var startRef = `${surah}:${payload.startAyah}`;
  var start0 = quranNum0(surah, payload.startAyah);
  var endRef = `${surah}:${payload.endAyah}`;
  var end0 = quranNum0(surah, payload.endAyah);
  var count = payload.endAyah - payload.startAyah + 1;
  var insertOrdinal = parseInt(section.ordinal, 10);
  if (!Number.isInteger(insertOrdinal)) insertOrdinal = 0;
  var insertResult = await write(`INSERT INTO toc
    (ordinal, bookId, level, h1, h2, h3, title_en, title, intro_en, intro, start, end, start0, end0, count, lastmod_user, lastfixed)
    VALUES
    (${insertOrdinal}, ${parseInt(section.book_id, 10)}, 3, ${surah}, ${Number(section.h2)}, ${h3}, ${sql(payload.title_en)}, ${sql(payload.title)}, NULL, NULL, ${sql(startRef)}, ${sql(endRef)}, ${start0}, ${end0}, ${count}, '${userId}', CURRENT_TIMESTAMP())`);
  await renumberQuranSubsections(section.book_id, surah, section.h2);
  var insertedSubsection = (
    await runtime.query(
      `SELECT h3 FROM toc WHERE id=${Number(insertResult.insertId)} LIMIT 1`,
    )
  )[0];
  h3 = insertedSubsection ? Number(insertedSubsection.h3) : h3;

  await invalidateQuranSurahCaches(surah);
  return {
    message: insertResult.message,
    value: {
      id: insertResult.insertId,
      h1: surah,
      h2: Number(section.h2),
      h3: h3,
      path: `quran/${surah}/${Number(section.h2)}/${h3}`,
      start: startRef,
      startAyah: payload.startAyah,
      endAyah: payload.endAyah,
      count: count,
    },
  };
}

export async function updateQuranSubsectionRange(
  subsectionHeadingId: Id,
  value: unknown,
  userId: string,
) {
  subsectionHeadingId = parseInt(String(subsectionHeadingId), 10);
  if (!Number.isInteger(subsectionHeadingId) || subsectionHeadingId <= 0)
    throw createError(400, "Invalid subsection heading id");
  var payload = parseSubsectionValue(value);
  var subsection = await quranSubsectionFromId(subsectionHeadingId);
  if (!subsection) throw createError(404, "Subsection heading not found");
  if (subsection.book_alias !== "quran")
    throw createError(
      400,
      "Subsection ranges can only be adjusted here for Quran headings",
    );
  if (parseInt(subsection.level, 10) !== 3)
    throw createError(
      400,
      "Only level 3 subsection ranges can be adjusted here",
    );
  var section = (
    await runtime.query(`SELECT * FROM v_toc
    WHERE book_id=${parseInt(subsection.book_id, 10)} AND level=2 AND h1=${Number(subsection.h1)} AND h2=${Number(subsection.h2)}
    LIMIT 1`)
  )[0];
  if (!section) throw createError(404, "Parent passage heading not found");
  var surah = parseInt(subsection.h1, 10);
  validateAyahRange(payload.startAyah, payload.endAyah, surah);
  validateSubsectionWithinSection(payload, section);
  var startRef = `${surah}:${payload.startAyah}`;
  var start0 = quranNum0(surah, payload.startAyah);
  var endRef = `${surah}:${payload.endAyah}`;
  var end0 = quranNum0(surah, payload.endAyah);
  var count = payload.endAyah - payload.startAyah + 1;
  var updateResult = await write(`UPDATE toc
    SET lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP(), start=${sql(startRef)}, end=${sql(endRef)}, start0=${start0}, end0=${end0}, count=${count}
    WHERE id=${subsection.tId || subsection.id}`);
  await normalizeQuranSurahHeadingRanges(subsection.book_id, surah, userId, {
    deleteOrphanSubsections: true,
  });
  var updatedSubsection = (
    await runtime.query(
      `SELECT h3 FROM toc WHERE id=${Number(subsection.tId || subsection.id)} LIMIT 1`,
    )
  )[0];
  var updatedH3 = updatedSubsection
    ? Number(updatedSubsection.h3)
    : Number(subsection.h3);

  await invalidateQuranSurahCaches(surah);
  await invalidateQuranMushafPageCaches(surah);
  return {
    message: updateResult.message,
    value: {
      id: subsection.tId || subsection.id,
      h1: surah,
      h2: Number(subsection.h2),
      h3: updatedH3,
      path: `quran/${surah}/${Number(subsection.h2)}/${updatedH3}`,
      start: startRef,
      startAyah: payload.startAyah,
      endAyah: payload.endAyah,
      count: count,
    },
  };
}

async function quranSubsectionFromId(subsectionHeadingId: Id) {
  subsectionHeadingId = parseInt(String(subsectionHeadingId), 10);
  if (!Number.isInteger(subsectionHeadingId) || subsectionHeadingId <= 0)
    return null;
  return (
    (
      await runtime.query(`SELECT * FROM v_toc
    WHERE book_alias='quran' AND level=3
      AND (hId=${subsectionHeadingId} OR tId=${subsectionHeadingId} OR id=${subsectionHeadingId})
    LIMIT 1`)
    )[0] || null
  );
}

async function quranSectionFromId(sectionHeadingId: Id, input?: unknown) {
  const location = editFields(input);
  var surah = parseInt(String(location.h1 || location.surah), 10);
  var h2 = parseInt(String(location.h2 || location.section), 10);
  if (Number.isInteger(surah) && Number.isInteger(h2) && surah > 0 && h2 > 0) {
    var locatedSection = (
      await runtime.query(`SELECT * FROM v_toc
      WHERE book_alias='quran' AND level=2 AND h1=${surah} AND h2=${h2}
      LIMIT 1`)
    )[0];
    if (locatedSection) return locatedSection;
  }
  sectionHeadingId = parseInt(String(sectionHeadingId), 10);
  if (!Number.isInteger(sectionHeadingId) || sectionHeadingId <= 0) return null;
  return (
    (
      await runtime.query(`SELECT * FROM v_toc
    WHERE book_alias='quran' AND level=2
      AND (hId=${sectionHeadingId} OR tId=${sectionHeadingId} OR id=${sectionHeadingId})
    LIMIT 1`)
    )[0] || null
  );
}

export async function quranSectionFromPath(path: string) {
  var parts = Utils.trimToEmpty(path).split("?")[0].split("/").filter(Boolean);
  var h2 = parseInt(parts.pop() || "", 10);
  var surah = parseInt(parts.pop() || "", 10);
  if (
    !Number.isInteger(surah) ||
    !Number.isInteger(h2) ||
    surah <= 0 ||
    h2 <= 0
  )
    return null;
  return (
    (
      await runtime.query(`SELECT * FROM v_toc
    WHERE book_alias='quran' AND level=2 AND h1=${surah} AND h2=${h2}
    LIMIT 1`)
    )[0] || null
  );
}

export function isQuranUpdateEndpoint(req: Request) {
  return (
    Utils.trimToEmpty(req && req.baseUrl).replace(/\/+$/, "") ===
    "/quran/api/update"
  );
}

export async function deleteQuranSubsection(subsectionHeadingId: Id) {
  subsectionHeadingId = parseInt(String(subsectionHeadingId), 10);
  if (!Number.isInteger(subsectionHeadingId) || subsectionHeadingId <= 0)
    throw createError(400, "Invalid subsection heading id");
  var subsection = await quranSubsectionFromId(subsectionHeadingId);
  if (!subsection) throw createError(404, "Subsection heading not found");
  if (subsection.book_alias !== "quran")
    throw createError(
      400,
      "Subsections can only be removed here for Quran headings",
    );
  if (parseInt(subsection.level, 10) !== 3)
    throw createError(
      400,
      "Only level 3 subsection headings can be removed here",
    );
  var deleteResult = await write(
    `DELETE FROM toc WHERE id=${subsection.tId || subsection.id}`,
  );
  await renumberQuranSubsections(
    subsection.book_id,
    subsection.h1,
    subsection.h2,
  );

  await invalidateQuranSurahCaches(subsection.h1);
  return {
    message: deleteResult.message,
    value: {
      id: subsection.tId || subsection.id,
      h1: Number(subsection.h1),
      h2: Number(subsection.h2),
      h3: Number(subsection.h3),
      deleted: true,
    },
  };
}

export async function promoteQuranSubsection(
  subsectionHeadingId: Id,
  userId: string,
) {
  subsectionHeadingId = parseInt(String(subsectionHeadingId), 10);
  if (!Number.isInteger(subsectionHeadingId) || subsectionHeadingId <= 0)
    throw createError(400, "Invalid subsection heading id");
  var subsection = await quranSubsectionFromId(subsectionHeadingId);
  if (!subsection) throw createError(404, "Subsection heading not found");
  if (subsection.book_alias !== "quran")
    throw createError(
      400,
      "Subsections can only be promoted here for Quran headings",
    );
  if (parseInt(subsection.level, 10) !== 3)
    throw createError(
      400,
      "Only level 3 subsection headings can be promoted here",
    );
  var bookId = parseInt(subsection.book_id, 10);
  var surah = Number(subsection.h1);
  var sourceH2 = Number(subsection.h2);
  var insertH2 = sourceH2 + 1;
  var section = (
    await runtime.query(`SELECT * FROM v_toc
    WHERE book_id=${bookId} AND level=2 AND h1=${surah} AND h2=${sourceH2}
    LIMIT 1`)
  )[0];
  if (!section) throw createError(404, "Parent passage heading not found");
  var rawSection =
    (
      await runtime.query(`SELECT start, end, count
    FROM toc
    WHERE id=${section.tId || section.id}
    LIMIT 1`)
    )[0] || {};
  var sectionStart = quranAyahFromHeadingStart(
    rawSection.start || section.start || section.h2_start,
  );
  var sectionEnd = quranHeadingEndAyah({
    start: rawSection.start || section.start || section.h2_start,
    end: rawSection.end,
    count: rawSection.count || section.count || section.h2_count,
  });
  var splitAyah = quranAyahFromHeadingStart(
    subsection.start || subsection.h3_start,
  );
  if (
    !Number.isInteger(sectionStart) ||
    !Number.isInteger(sectionEnd) ||
    !Number.isInteger(splitAyah)
  )
    throw createError(400, "The passage range is incomplete");
  if (splitAyah <= sectionStart || splitAyah > sectionEnd)
    throw createError(
      400,
      "Choose a subsection that starts after the first ayah of its parent passage",
    );
  var nextSection = (
    await runtime.query(`SELECT start
    FROM toc
    WHERE bookId=${bookId} AND level=2 AND h1=${surah} AND h2>${sourceH2}
    ORDER BY h2
    LIMIT 1`)
  )[0];
  var nextSectionStart = nextSection
    ? quranAyahFromHeadingStart(nextSection.start)
    : NaN;
  var promotedEnd = sectionEnd;
  if (
    Number.isInteger(nextSectionStart) &&
    nextSectionStart > splitAyah &&
    nextSectionStart <= sectionEnd
  )
    promotedEnd = nextSectionStart - 1;
  var sourceEnd = splitAyah - 1;
  var sourceCount = sourceEnd - sectionStart + 1;
  var promotedCount = promotedEnd - splitAyah + 1;
  var promotedTitleEn = await generateQuranHeadingTitle(
    {
      ...subsection,
      level: 2,
      h2: insertH2,
      h3: null,
      start: `${surah}:${splitAyah}`,
      end: `${surah}:${promotedEnd}`,
      count: promotedCount,
      title_en: subsection.title_en || subsection.h3_title_en,
      title: subsection.title || subsection.h3_title,
    },
    "title_en",
  );
  var insertOrdinal = await quranSectionInsertOrdinal(section, "after");
  var movedSubsections = await runtime.query(`SELECT id
    FROM toc
    WHERE bookId=${bookId} AND level=3 AND h1=${surah} AND h2=${sourceH2}
      AND CAST(SUBSTRING_INDEX(start, ':', -1) AS UNSIGNED) >= ${splitAyah}
      AND CAST(SUBSTRING_INDEX(start, ':', -1) AS UNSIGNED) <= ${promotedEnd}
    ORDER BY start0, h3`);
  await write(`UPDATE toc
    SET ordinal=ordinal+1
    WHERE bookId=${bookId} AND ordinal>=${insertOrdinal}`);
  await write(`UPDATE toc
    SET h2=h2+1
    WHERE bookId=${bookId} AND h1=${surah} AND h2>=${insertH2} AND level IN (2, 3)`);
  await write(`UPDATE toc
    SET lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP(),
      end=${sql(`${surah}:${sourceEnd}`)}, end0=${quranNum0(surah, sourceEnd)}, count=${sourceCount}
    WHERE id=${section.tId || section.id}`);
  var insertResult = await write(`INSERT INTO toc
    (ordinal, bookId, level, h1, h2, h3, title_en, title, intro_en, intro, start, end, start0, end0, count, lastmod_user, lastfixed)
    VALUES
    (${insertOrdinal}, ${bookId}, 2, ${surah}, ${insertH2}, NULL, ${sql(promotedTitleEn)}, NULL, ${sql(subsection.intro_en)}, ${sql(subsection.intro)}, ${sql(`${surah}:${splitAyah}`)}, ${sql(`${surah}:${promotedEnd}`)}, ${quranNum0(surah, splitAyah)}, ${quranNum0(surah, promotedEnd)}, ${promotedCount}, '${userId}', CURRENT_TIMESTAMP())`);
  var movedSubsectionIds = movedSubsections
    .map((row) => Number(row.id))
    .filter((id) => Number.isInteger(id));
  if (movedSubsectionIds.length > 0) {
    await timedUpdateStep(
      `quran ${surah} promote subsection ${subsectionHeadingId}: move ${movedSubsectionIds.length} subsection headings`,
      async () => {
        await write(`UPDATE toc
        SET ordinal=${insertOrdinal}, h2=${insertH2}
        WHERE id IN (${movedSubsectionIds.join(",")})`);
        await renumberQuranSubsections(bookId, surah, insertH2);
      },
    );
  }
  await timedUpdateStep(
    `quran ${surah} promote subsection ${subsectionHeadingId}: relink āyāt ${splitAyah}-${promotedEnd}`,
    async () => {
      await relinkQuranAyahRangeToSection(
        bookId,
        surah,
        insertResult.insertId,
        insertH2,
        splitAyah,
        promotedEnd,
      );
    },
  );
  await timedUpdateStep(
    `quran ${surah} promote subsection ${subsectionHeadingId}: normalize heading ranges`,
    async () => {
      await normalizeQuranSurahHeadingRanges(bookId, surah, userId);
    },
  );
  await timedUpdateStep(
    `quran ${surah} promote subsection ${subsectionHeadingId}: sync heading numbers`,
    async () => {
      await syncQuranSurahHadithHeadingNumbers(bookId, surah);
    },
  );
  await timedUpdateStep(
    `quran ${surah} promote subsection ${subsectionHeadingId}: invalidate cache`,
    async () => {
      await invalidateQuranSurahCaches(surah);
    },
  );
  return {
    message: insertResult.message,
    value: {
      id: insertResult.insertId,
      h1: surah,
      h2: insertH2,
      path: `quran/${surah}/${insertH2}`,
      start: `${surah}:${splitAyah}`,
      startAyah: splitAyah,
      endAyah: promotedEnd,
      count: promotedCount,
      title_en: promotedTitleEn,
    },
  };
}

export async function mergeQuranSubsectionWithNext(
  subsectionHeadingId: Id,
  userId: string,
) {
  subsectionHeadingId = parseInt(String(subsectionHeadingId), 10);
  if (!Number.isInteger(subsectionHeadingId) || subsectionHeadingId <= 0)
    throw createError(400, "Invalid subsection heading id");
  var subsection = await quranSubsectionFromId(subsectionHeadingId);
  if (!subsection) throw createError(404, "Subsection heading not found");
  if (subsection.book_alias !== "quran")
    throw createError(
      400,
      "Subsections can only be merged here for Quran headings",
    );
  if (parseInt(subsection.level, 10) !== 3)
    throw createError(
      400,
      "Only level 3 subsection headings can be merged here",
    );
  var bookId = parseInt(subsection.book_id, 10);
  var surah = Number(subsection.h1);
  var h2 = Number(subsection.h2);
  var startAyah = quranAyahFromHeadingStart(
    subsection.start || subsection.h3_start,
  );
  if (!Number.isInteger(startAyah))
    throw createError(400, "The subsection range is incomplete");
  var next = (
    await runtime.query(`SELECT id AS hId, id AS tId, id, bookId AS book_id, level, h1, h2, h3, title_en, title, intro_en, intro, start, count
    FROM toc
    WHERE bookId=${bookId} AND level=3 AND h1=${surah} AND h2=${h2}
      AND CAST(SUBSTRING_INDEX(start, ':', -1) AS UNSIGNED)>${startAyah}
    ORDER BY CAST(SUBSTRING_INDEX(start, ':', -1) AS UNSIGNED), h3
    LIMIT 1`)
  )[0];
  if (!next)
    throw createError(400, "No following subsection is available to merge");
  var nextEndAyah = quranHeadingEndAyah(next);
  if (
    !Number.isInteger(startAyah) ||
    !Number.isInteger(nextEndAyah) ||
    nextEndAyah < startAyah
  )
    throw createError(400, "The subsection ranges are incomplete");
  var count = nextEndAyah - startAyah + 1;
  var mergedHeading = {
    ...subsection,
    start: `${surah}:${startAyah}`,
    end: `${surah}:${nextEndAyah}`,
    start0: quranNum0(surah, startAyah),
    end0: quranNum0(surah, nextEndAyah),
    count: count,
    merge_source_title_en: subsection.title_en || subsection.h3_title_en,
    merge_source_title: subsection.title || subsection.h3_title,
    merge_next_title_en: next.title_en,
    merge_next_title: next.title,
  };
  var title_en = await generateQuranHeadingTitle(mergedHeading, "title_en");
  var updateResult = await write(`UPDATE toc
    SET lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP(),
      title_en=${sql(title_en)}, title=NULL,
      end=${sql(`${surah}:${nextEndAyah}`)}, end0=${quranNum0(surah, nextEndAyah)}, count=${count}
    WHERE id=${subsection.tId || subsection.id}`);
  await write(`DELETE FROM toc WHERE id=${next.tId || next.id}`);
  await renumberQuranSubsections(bookId, surah, h2);

  await invalidateQuranSurahCaches(surah);
  return {
    message: updateResult.message,
    value: {
      id: subsection.tId || subsection.id,
      h1: surah,
      h2: h2,
      h3: Number(subsection.h3),
      path: `quran/${surah}/${h2}/${Number(subsection.h3)}`,
      start: `${surah}:${startAyah}`,
      startAyah: startAyah,
      endAyah: nextEndAyah,
      count: count,
      title_en: title_en,
      title: null,
      mergedId: next.tId || next.id,
    },
  };
}

export async function demoteQuranSection(
  sectionHeadingId: Id,
  value: unknown,
  userId: string,
) {
  sectionHeadingId = parseInt(String(sectionHeadingId), 10);
  if (!Number.isInteger(sectionHeadingId) || sectionHeadingId <= 0)
    throw createError(400, "Invalid passage heading id");
  var section = await quranSectionFromId(sectionHeadingId, value);
  if (!section) throw createError(404, "Passage heading not found");
  var bookId = parseInt(section.book_id, 10);
  var surah = Number(section.h1);
  var currentH2 = Number(section.h2);
  var currentId = Number(section.tId || section.id);
  var previous = (
    await runtime.query(`SELECT * FROM v_toc
    WHERE book_id=${bookId} AND level=2 AND h1=${surah} AND h2<${currentH2}
    ORDER BY h2 DESC
    LIMIT 1`)
  )[0];
  if (!previous)
    throw createError(400, "The first passage in a surah cannot be demoted");
  var previousId = Number(previous.tId || previous.id);
  var previousH2 = Number(previous.h2);
  var rawRows = await runtime.query(
    `SELECT * FROM toc WHERE id IN (${previousId}, ${currentId})`,
  );
  var currentRaw: Row =
    rawRows.find((row) => Number(row.id) === currentId) || {};
  var previousRaw: Row =
    rawRows.find((row) => Number(row.id) === previousId) || {};
  var currentStart = quranAyahFromHeadingStart(
    currentRaw.start || section.h2_start,
  );
  var currentEnd = quranHeadingEndAyah({
    start: currentRaw.start || section.h2_start,
    end: currentRaw.end || section.h2_end,
    count: currentRaw.count || section.h2_count,
  });
  var previousStart = quranAyahFromHeadingStart(
    previousRaw.start || previous.h2_start,
  );
  if (
    !Number.isInteger(currentStart) ||
    !Number.isInteger(currentEnd) ||
    !Number.isInteger(previousStart)
  )
    throw createError(400, "The passage ranges are incomplete");
  if (currentStart <= previousStart || currentEnd < currentStart)
    throw createError(
      400,
      "The passage ranges cannot be demoted in their current order",
    );

  var currentSubsections = await runtime.query(`SELECT * FROM toc
    WHERE bookId=${bookId} AND level=3 AND h1=${surah} AND h2=${currentH2}
    ORDER BY start0, h3, id`);
  var demotedSubsection = currentSubsections.find(
    (row) => quranAyahFromHeadingStart(row.start) === currentStart,
  );
  var demotedSubsectionId = demotedSubsection
    ? Number(demotedSubsection.id)
    : null;
  if (currentSubsections.length > 0) {
    await write(`UPDATE toc
      SET ordinal=${Number(previousRaw.ordinal || previous.ordinal)}, h2=${previousH2}, lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP()
      WHERE bookId=${bookId} AND level=3 AND h1=${surah} AND h2=${currentH2}`);
  }
  if (!demotedSubsectionId) {
    var nextSubsectionStart = currentSubsections
      .map((row) => quranAyahFromHeadingStart(row.start))
      .find((start) => Number.isInteger(start) && start > currentStart);
    var demotedEnd =
      nextSubsectionStart !== undefined ? nextSubsectionStart - 1 : currentEnd;
    var h3 = await nextQuranSubsectionNumber(bookId, surah, previousH2);
    var insertResult = await write(`INSERT INTO toc
      (ordinal, bookId, level, h1, h2, h3, title_en, title, intro_en, intro, start, end, start0, end0, count, lastmod_user, lastfixed)
      VALUES
      (${Number(previousRaw.ordinal || previous.ordinal)}, ${bookId}, 3, ${surah}, ${previousH2}, ${h3}, ${sql(currentRaw.title_en || section.h2_title_en)}, ${sql(currentRaw.title || section.h2_title)}, ${sql(currentRaw.intro_en || section.h2_intro_en)}, ${sql(currentRaw.intro || section.h2_intro)}, ${sql(`${surah}:${currentStart}`)}, ${sql(`${surah}:${demotedEnd}`)}, ${quranNum0(surah, currentStart)}, ${quranNum0(surah, demotedEnd)}, ${demotedEnd - currentStart + 1}, '${userId}', CURRENT_TIMESTAMP())`);
    demotedSubsectionId = Number(insertResult.insertId);
  }

  var previousEnd = currentEnd;
  await write(`UPDATE toc
    SET end=${sql(`${surah}:${previousEnd}`)}, end0=${quranNum0(surah, previousEnd)}, count=${previousEnd - previousStart + 1}, lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP()
    WHERE id=${previousId}`);
  await write(`DELETE FROM toc WHERE id=${currentId}`);
  await write(`UPDATE toc
    SET h2=h2-1
    WHERE bookId=${bookId} AND h1=${surah} AND h2>${currentH2} AND level IN (2, 3)`);
  await renumberQuranSubsections(bookId, surah, previousH2);
  var demotedRow = (
    await runtime.query(
      `SELECT h3 FROM toc WHERE id=${demotedSubsectionId} LIMIT 1`,
    )
  )[0];
  var demotedH3 = demotedRow ? Number(demotedRow.h3) : 1;
  await timedUpdateStep(
    `quran ${surah} demote section ${sectionHeadingId}: relink āyāt ${currentStart}-${currentEnd}`,
    async () => {
      await relinkQuranAyahRangeToSection(
        bookId,
        surah,
        previousId,
        previousH2,
        currentStart,
        currentEnd,
      );
    },
  );
  await timedUpdateStep(
    `quran ${surah} demote section ${sectionHeadingId}: normalize heading ranges`,
    async () => {
      await normalizeQuranSurahHeadingRanges(bookId, surah, userId);
    },
  );
  await timedUpdateStep(
    `quran ${surah} demote section ${sectionHeadingId}: sync heading numbers`,
    async () => {
      await syncQuranSurahHadithHeadingNumbers(bookId, surah);
    },
  );
  await timedUpdateStep(
    `quran ${surah} demote section ${sectionHeadingId}: invalidate cache`,
    async () => {
      await invalidateQuranSurahCaches(surah);
    },
  );
  return {
    message: "Quran passage demoted",
    value: {
      id: demotedSubsectionId,
      h1: surah,
      h2: previousH2,
      h3: demotedH3,
      path: `quran/${surah}/${previousH2}`,
      start: `${surah}:${currentStart}`,
      startAyah: currentStart,
      endAyah: currentEnd,
      count: currentEnd - currentStart + 1,
    },
  };
}

export async function deleteQuranSection(sectionHeadingId: Id) {
  sectionHeadingId = parseInt(String(sectionHeadingId), 10);
  if (!Number.isInteger(sectionHeadingId) || sectionHeadingId <= 0)
    throw createError(400, "Invalid passage heading id");
  var section = await quranSectionFromId(sectionHeadingId);
  if (!section) throw createError(404, "Passage heading not found");
  if (section.book_alias !== "quran")
    throw createError(
      400,
      "Passages can only be removed here for Quran headings",
    );
  if (parseInt(section.level, 10) !== 2)
    throw createError(400, "Only level 2 passage headings can be removed here");
  var bookId = parseInt(section.book_id, 10);
  var surah = Number(section.h1);
  var h2 = Number(section.h2);
  var destination = (
    await runtime.query(`SELECT id, h2
    FROM toc
    WHERE bookId=${bookId} AND level=2 AND h1=${surah} AND h2<>${h2}
    ORDER BY CASE WHEN h2<${h2} THEN 0 ELSE 1 END, ABS(h2-${h2})
    LIMIT 1`)
  )[0];
  if (!destination)
    throw createError(
      400,
      "The only Quran passage in a surah cannot be removed",
    );
  await write(`UPDATE hadiths
    SET tocId=${destination.id}, h1=${surah}, h2=${destination.h2}, h3=NULL
    WHERE bookId=${bookId} AND tocId=${section.tId || section.id}`);
  var deleteResult = await write(`DELETE FROM toc
    WHERE bookId=${bookId} AND h1=${surah} AND h2=${h2} AND level IN (2, 3)`);
  await write(`UPDATE toc
    SET h2=h2-1
    WHERE bookId=${bookId} AND h1=${surah} AND h2>${h2} AND level IN (2, 3)`);
  await syncQuranSurahHadithHeadingNumbers(bookId, surah);

  await invalidateQuranSurahCaches(surah);
  return {
    message: deleteResult.message,
    value: {
      id: section.tId || section.id,
      h1: surah,
      h2: h2,
      deleted: true,
      redirectPath: `/quran/${surah}`,
    },
  };
}

function editFields(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}
function headingRange(value: unknown, fallback: string) {
  const fields = editFields(value);
  return {
    ...parsePassageRangeValue(value),
    title_en: Utils.trimToEmpty(fields.title_en || fields.title || fallback),
    title: Utils.trimToEmpty(fields.title_ar || fields.titleArabic),
  };
}
function parseSubsectionValue(value: unknown) {
  return headingRange(value, "Subsection");
}
function parseSectionValue(value: unknown) {
  return {
    ...headingRange(value, "Passage"),
    position:
      String(editFields(value).position ?? "")
        .trim()
        .toLowerCase() === "before"
        ? "before"
        : "after",
  };
}
async function quranSectionInsertOrdinal(anchor: Row, position: string) {
  var bookId = parseInt(anchor.book_id, 10);
  var surah = Number(anchor.h1);
  var h2 = Number(anchor.h2);
  if (position === "before") return Number(anchor.ordinal);
  var rows =
    await runtime.query(`SELECT COALESCE(MAX(ordinal), ${Number(anchor.ordinal)}) + 1 AS ordinal
    FROM v_toc
    WHERE book_id=${bookId} AND h1=${surah} AND h2=${h2} AND level IN (2, 3)`);
  return Number(rows[0].ordinal);
}

function validateSubsectionWithinSection(
  payload: ReturnType<typeof parsePassageRangeValue>,
  section: Row,
) {
  var sectionStart = quranAyahFromHeadingStart(
    section.start || section.h2_start,
  );
  var sectionCount = parseInt(section.count || section.h2_count, 10);
  if (
    !Number.isInteger(sectionStart) ||
    !Number.isInteger(sectionCount) ||
    sectionCount < 1
  )
    return;
  var sectionEnd = sectionStart + sectionCount - 1;
  if (payload.startAyah < sectionStart || payload.endAyah > sectionEnd)
    throw createError(
      400,
      `Subsection range must be within ${section.h1}:${sectionStart}-${sectionEnd}`,
    );
}

async function nextQuranSubsectionNumber(bookId: Id, h1: number, h2: number) {
  var rows = await runtime.query(`SELECT COALESCE(MAX(h3), 0) + 1 AS h3
    FROM toc
    WHERE bookId=${parseInt(String(bookId), 10)} AND level=3 AND h1=${Number(h1)} AND h2=${Number(h2)}`);
  return Number(rows[0].h3);
}

async function renumberQuranSubsections(bookId: Id, h1: number, h2: number) {
  var rows = await runtime.query(`SELECT id
    FROM toc
    WHERE bookId=${parseInt(String(bookId), 10)} AND level=3 AND h1=${Number(h1)} AND h2=${Number(h2)}
    ORDER BY start0, h3, id`);
  for (var i = 0; i < rows.length; i++) {
    await write(`UPDATE toc SET h3=${i + 1} WHERE id=${Number(rows[i].id)}`);
  }
}

async function normalizeQuranSurahHeadingRanges(
  bookId: Id,
  surah: number,
  userId: string,
  options: { deleteOrphanSubsections?: boolean } = {},
) {
  options = options || {};
  bookId = parseInt(String(bookId), 10);
  surah = Number(surah);
  var sections = await runtime.query(`SELECT id, h2, ordinal, start, end, count
    FROM toc
    WHERE bookId=${bookId} AND level=2 AND h1=${surah}
    ORDER BY h2, id`);
  var surahInfo = (runtime.surahs || []).find(
    (item) => Number(item.num) === surah,
  );
  var surahEnd = Number(surahInfo && surahInfo.ayahs);
  var sectionRanges = [];
  for (var i = 0; i < sections.length; i++) {
    var section = sections[i];
    var startAyah = quranAyahFromHeadingStart(section.start);
    if (i === 0 && Number.isInteger(startAyah)) startAyah = surah === 1 ? 0 : 1;
    var nextStart =
      i + 1 < sections.length
        ? quranAyahFromHeadingStart(sections[i + 1].start)
        : NaN;
    var endAyah =
      Number.isInteger(nextStart) && nextStart > startAyah
        ? nextStart - 1
        : quranHeadingEndAyah(section);
    if (
      i === sections.length - 1 &&
      Number.isInteger(surahEnd) &&
      surahEnd >= startAyah
    )
      endAyah = surahEnd;
    if (
      !Number.isInteger(startAyah) ||
      !Number.isInteger(endAyah) ||
      endAyah < startAyah
    )
      continue;
    await write(`UPDATE toc
      SET start=${sql(`${surah}:${startAyah}`)}, start0=${quranNum0(surah, startAyah)},
        end=${sql(`${surah}:${endAyah}`)}, end0=${quranNum0(surah, endAyah)}, count=${endAyah - startAyah + 1}, lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP()
      WHERE id=${Number(section.id)}`);
    sectionRanges.push({
      id: Number(section.id),
      h2: Number(section.h2),
      ordinal: Number(section.ordinal),
      start: startAyah,
      end: endAyah,
    });
  }

  var subsections =
    await runtime.query(`SELECT id, h2, h3, ordinal, start, end, count
    FROM toc
    WHERE bookId=${bookId} AND level=3 AND h1=${surah}
    ORDER BY start0, h2, h3, id`);
  var assigned = [];
  var orphanSubsectionIds = [];
  for (const subsection of subsections) {
    var subsectionStart = quranAyahFromHeadingStart(subsection.start);
    var subsectionEnd = quranHeadingEndAyah(subsection);
    var assignedParent = sectionRanges.find(
      (range) => Number(range.h2) === Number(subsection.h2),
    );
    var parent = options.deleteOrphanSubsections
      ? assignedParent
      : sectionRanges.find(
          (range) =>
            Number.isInteger(subsectionStart) &&
            subsectionStart >= range.start &&
            subsectionStart <= range.end,
        );
    var outsideParent =
      !parent ||
      !Number.isInteger(subsectionStart) ||
      subsectionStart < parent.start ||
      subsectionStart > parent.end ||
      (Number.isInteger(subsectionEnd) && subsectionEnd < subsectionStart);
    if (!parent || outsideParent) {
      if (options.deleteOrphanSubsections)
        orphanSubsectionIds.push(Number(subsection.id));
      continue;
    }
    assigned.push({
      id: subsection.id,
      h3: subsection.h3,
      ...subsection,
      startAyah: subsectionStart,
      parent: parent,
    });
  }
  if (orphanSubsectionIds.length > 0) {
    await write(
      `DELETE FROM toc WHERE id IN (${orphanSubsectionIds.join(",")})`,
    );
    debug(
      `quran ${surah} deleted ${orphanSubsectionIds.length} orphan subsection headings`,
    );
  }
  for (const parent of sectionRanges) {
    var children = assigned
      .filter((row) => row.parent.id === parent.id)
      .sort(
        (a, b) =>
          a.startAyah - b.startAyah ||
          Number(a.h3) - Number(b.h3) ||
          Number(a.id) - Number(b.id),
      );
    for (var childIndex = 0; childIndex < children.length; childIndex++) {
      var child = children[childIndex];
      var childEnd = quranHeadingEndAyah(child);
      var nextChildStart =
        childIndex + 1 < children.length
          ? children[childIndex + 1].startAyah
          : NaN;
      var maximumEnd = Number.isInteger(nextChildStart)
        ? nextChildStart - 1
        : parent.end;
      if (!Number.isInteger(childEnd) || childEnd < child.startAyah)
        childEnd = maximumEnd;
      else childEnd = Math.min(childEnd, maximumEnd);
      await write(`UPDATE toc
        SET ordinal=${parent.ordinal}, h2=${parent.h2}, h3=${childIndex + 1},
          end=${sql(`${surah}:${childEnd}`)}, end0=${quranNum0(surah, childEnd)}, count=${childEnd - child.startAyah + 1},
          lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP()
        WHERE id=${Number(child.id)}`);
    }
  }
  QuranTocSubdivisions.invalidateSectionRanges();
}

async function relinkQuranSurahAyahsToSections(bookId: Id, surah: number) {
  var sections = await runtime.query(`SELECT id, h2, start, end, count
    FROM toc
    WHERE bookId=${parseInt(String(bookId), 10)} AND level=2 AND h1=${Number(surah)}
    ORDER BY h2, id`);
  for (const section of sections) {
    var startAyah = quranAyahFromHeadingStart(section.start);
    var endAyah = quranHeadingEndAyah(section);
    if (
      !Number.isInteger(startAyah) ||
      !Number.isInteger(endAyah) ||
      endAyah < startAyah
    )
      continue;
    await relinkQuranAyahRangeToSection(
      bookId,
      surah,
      section.id,
      section.h2,
      startAyah,
      endAyah,
    );
  }
}

function parsePassageRangeValue(input: unknown) {
  const match =
    typeof input === "string" && /^\s*(\d+)\s*[-:]\s*(\d+)\s*$/.exec(input);
  const value: Record<string, unknown> = match
    ? { startAyah: match[1], endAyah: match[2] }
    : editFields(input);
  var firstRangeValue = function (keys: string[]) {
    for (const key of keys) {
      if (
        value[key] !== undefined &&
        value[key] !== null &&
        value[key].toString().trim() !== ""
      )
        return String(value[key]);
    }
    return "";
  };
  var startAyah = parseInt(
    Arabic.toLatinDigits(firstRangeValue(["startAyah", "start", "ayah1"])),
    10,
  );
  var endAyah = parseInt(
    Arabic.toLatinDigits(firstRangeValue(["endAyah", "end", "ayah2"])),
    10,
  );
  return { startAyah, endAyah };
}

function validateAyahRange(startAyah: number, endAyah: number, surah: number) {
  var minimumAyah = Number(surah) === 1 ? 0 : 1;
  if (
    !Number.isInteger(startAyah) ||
    !Number.isInteger(endAyah) ||
    startAyah < minimumAyah ||
    endAyah < startAyah
  )
    throw createError(400, "Invalid ayah range");
  var surahInfo = runtime.surahs.find(
    (item) => Number(item.num) === Number(surah),
  );
  if (surahInfo && surahInfo.ayahs && endAyah > Number(surahInfo.ayahs))
    throw createError(400, `Surah ${surah} only has ${surahInfo.ayahs} āyāt`);
}

function quranNum0(surah: number, ayah: number) {
  return Number(surah) + Number(ayah) / 1000;
}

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

async function relinkQuranAyahRangeToSection(
  bookId: Id,
  surah: number,
  tocId: Id,
  h2: number,
  startAyah: number,
  endAyah: number,
) {
  var started = Date.now();
  debug(
    `quran ${surah} relink āyāt ${startAyah}-${endAyah} to section ${h2}: start`,
  );
  let result = await write(`UPDATE hadiths
    SET tocId=${parseInt(String(tocId), 10)}, h1=${Number(surah)}, h2=${Number(h2)}, h3=NULL
    WHERE bookId=${parseInt(String(bookId), 10)} AND h1=${Number(surah)}
      AND numInChapter BETWEEN ${Number(startAyah)} AND ${Number(endAyah)}`);
  debug(
    `quran ${surah} relink āyāt ${startAyah}-${endAyah} to section ${h2}: done in ${Date.now() - started}ms (${result?.affectedRows ?? "unknown"} rows)`,
  );
}

async function syncQuranSurahHadithHeadingNumbers(bookId: Id, surah: number) {
  var started = Date.now();
  debug(`quran ${surah} sync hadith heading numbers: start`);
  var sections = await runtime.query(`SELECT id, h1, h2
    FROM toc
    WHERE bookId=${parseInt(String(bookId), 10)} AND level=2 AND h1=${Number(surah)}
    ORDER BY h2`);
  var affectedRows = 0;
  for (const section of sections) {
    let result = await write(`UPDATE hadiths
      SET h1=${Number(section.h1)}, h2=${Number(section.h2)}, h3=NULL
      WHERE bookId=${parseInt(String(bookId), 10)} AND tocId=${Number(section.id)}
        AND NOT (h1<=>${Number(section.h1)} AND h2<=>${Number(section.h2)} AND h3<=>NULL)`);
    affectedRows += Number(result?.affectedRows) || 0;
  }
  debug(
    `quran ${surah} sync hadith heading numbers: done in ${Date.now() - started}ms (${sections.length} sections, ${affectedRows} rows)`,
  );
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

async function invalidateQuranMushafPageCaches(surah: number) {
  surah = Number(surah);
  var surahInfo = (runtime.surahs || []).find(
    (item) => Number(item.num) === surah,
  );
  var ayahCount = Number(surahInfo && surahInfo.ayahs);
  if (!Number.isInteger(surah) || !Number.isInteger(ayahCount) || ayahCount < 1)
    return;
  var firstPage = await QuranMushaf.pageForRef(surah, 1);
  var lastPage = await QuranMushaf.pageForRef(surah, ayahCount);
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
  await invalidateQuranMushafPageNumberCaches(affectedPages, `surah ${surah}`);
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

async function timedUpdateStep<T>(label: string, fn: () => Promise<T>) {
  var started = Date.now();
  debug(`${label}: start`);
  try {
    let result = await fn();
    debug(`${label}: done in ${Date.now() - started}ms`);
    return result;
  } catch (cause) {
    const err = cause instanceof Error ? cause : new Error(String(cause));
    debug.error(
      `${label}: failed after ${Date.now() - started}ms: ${err.message}\n${err.stack || ""}`,
    );
    throw err;
  }
}
