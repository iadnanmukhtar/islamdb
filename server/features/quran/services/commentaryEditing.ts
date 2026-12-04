import createError from "http-errors";
import MySQL from "mysql";
import ContentRevision from "../../reader/services/ContentRevision.js";
import Books from "../../library/services/Books.js";
import Utils from "../../reader/services/Utils.js";
import {
  type Id,
  type Row,
  sql,
  write,
} from "../../reader/services/editorSql.js";
import runtime from "../../../runtime.js";
import Tafsir, { commentaryFormat } from "./Tafsir.js";

interface CommentaryEdit {
  value: unknown;
  code: number;
  message: string;
  id?: number;
  revised?: unknown;
  commentaryValues?: Record<string, unknown>;
  commentaryRendered?: unknown;
}

export async function editCommentary(
  ids: string[],
  col: string,
  status: CommentaryEdit,
  userId: string,
) {
  const commentaryColumns = [
    "text",
    "text_en",
    "footnotes",
    "footnotes_en",
    "revise",
  ];
  if (!commentaryColumns.includes(col))
    throw createError(400, `Invalid commentary field '${col}'`);
  if (col === "revise") {
    const revisedCommentary = await ContentRevision.revise(
      "commentary",
      ids[0],
      { userId },
    );
    status.revised = revisedCommentary.fields;
    status.commentaryValues = revisedCommentary.fields;
    status.value = "Revised";
  } else {
    status.value =
      status.value == null
        ? status.value
        : Tafsir.stripPageMarkers(String(status.value));
  }
  if (col === "text" && status.value != null)
    status.value = Utils.normalizeArabicHonorifics(String(status.value))
      .trim();
  const commentaryId =
    ids[0] === "new-commentary"
      ? await createLocalCommentaryPassage(ids, col, status.value)
      : parseInt(ids[0], 10);
  if (!Number.isInteger(commentaryId) || commentaryId <= 0)
    throw createError(400, "Invalid commentary passage id");
  const commentary = await localCommentaryUpdateTargetById(commentaryId);
  if (!commentary) throw createError(404, "Local commentary passage not found");
  let message = "Tafsir passage revised";
  if (col !== "revise") {
    const saved = await updateCommentaryWithRenumberedFootnotes(
      commentaryId,
      col,
      status,
      commentary.format,
      commentary.commentary_type,
    );
    message =
      ids[0] === "new-commentary"
        ? "Created local commentary passage"
        : saved.message;
  }
  status.code = 200;
  status.id = commentaryId;
  await Books.touchBookContentLastmodById(commentary.bookId);
  const refreshedCommentary =
    await localCommentaryUpdateTargetById(commentaryId);
  if (!refreshedCommentary)
    throw createError(404, "Local commentary passage not found after update");
  for (const column of ["text", "text_en", "footnotes", "footnotes_en"])
    refreshedCommentary[column] = Tafsir.stripPageMarkers(
      refreshedCommentary[column],
    );
  const commentaryLang = col.endsWith("_en") ? "en" : "ar";
  const commentarySuffix = commentaryLang === "en" ? "_en" : "";
  status.commentaryRendered = {
    html: Tafsir.renderLocalCommentaryLanguage(
      refreshedCommentary,
      false,
      commentaryLang,
      refreshedCommentary.commentary_alias,
    ),
    edit: {
      id: commentaryId,
      lang: commentaryLang,
      format: refreshedCommentary.format || "md",
      text: refreshedCommentary[`text${commentarySuffix}`] || "",
      text_prop: `commentary.text${commentarySuffix}`,
      footnotes: refreshedCommentary[`footnotes${commentarySuffix}`] || "",
      footnotes_prop: `commentary.footnotes${commentarySuffix}`,
    },
  };
  await flushCommentaryPassageCaches(refreshedCommentary);
  status.message = `${message}; reindexed local commentary passage`;
}

async function localCommentaryUpdateTargetById(id: Id) {
  id = parseInt(String(id), 10);
  if (!Number.isInteger(id) || id <= 0) return null;
  const commentaryJoin = await Books.commentaryJoin("bc", "hc");
  return (
    (
      await runtime.query(`
    SELECT
      hc.id,
      ${commentaryJoin.bookIdSelect},
      bc.alias AS commentary_alias,
      bc.type AS commentary_type,
      bc.format, hc.surah, hc.ayahFrom, hc.ayahTo, hc.text, hc.text_en, hc.footnotes, hc.footnotes_en
    FROM ${commentaryJoin.from}
    ${commentaryJoin.join}
    WHERE hc.id=${id}
      AND bc.source='local'
      AND bc.hidden=0
      AND ${commentaryJoin.typePredicate}
    LIMIT 1`)
    )[0] || null
  );
}

async function updateCommentaryWithRenumberedFootnotes(
  id: Id,
  col: string,
  status: CommentaryEdit,
  format: string,
  type: string,
) {
  if (type === "tafsir" && col.startsWith("footnotes"))
    throw createError(400, "Put tafsir footnote definitions in the passage text.");
  if (type === "tafsir" || commentaryFormat(format, col.endsWith("_en") ? "en" : "ar") !== "md") {
    status.commentaryValues = { [col]: status.value };
    return write(`UPDATE hadiths_commentary
      SET ${col}=${sql(status.value)}, lastmod=CURRENT_TIMESTAMP()
      WHERE id=${parseInt(String(id), 10)}`);
  }
  const suffix = col.endsWith("_en") ? "_en" : "";
  const textColumn = `text${suffix}`;
  const footnotesColumn = `footnotes${suffix}`;
  if (col === footnotesColumn) {
    status.commentaryValues = { [footnotesColumn]: status.value };
    return write(`UPDATE hadiths_commentary
      SET ${footnotesColumn}=${sql(status.value)}, lastmod=CURRENT_TIMESTAMP()
      WHERE id=${parseInt(String(id), 10)}`);
  }
  const row = (
    await runtime.query(`
    SELECT ${textColumn} AS text, ${footnotesColumn} AS footnotes
    FROM hadiths_commentary
    WHERE id=${parseInt(String(id), 10)}
    LIMIT 1`)
  )[0];
  if (!row)
    throw createError(
      404,
      "Local commentary passage not found while renumbering footnotes",
    );
  row.text = status.value;
  const normalized = Tafsir.renumberMarkdownFootnotes(row.text, row.footnotes);
  status.value = col === textColumn ? normalized.text : normalized.footnotes;
  status.commentaryValues = {
    [textColumn]: normalized.text,
    [footnotesColumn]: normalized.footnotes,
  };
  return write(`UPDATE hadiths_commentary
    SET ${textColumn}=${sql(normalized.text)}, ${footnotesColumn}=${sql(normalized.footnotes)}, lastmod=CURRENT_TIMESTAMP()
    WHERE id=${parseInt(String(id), 10)}`);
}

async function flushCommentaryPassageCaches(commentary: Row) {
  if (!commentary || !commentary.commentary_alias) return;
  Tafsir.invalidateMemoryCaches(commentary.commentary_alias);
  const surah = Number(commentary.surah);
  const ayahFrom = Number(commentary.ayahFrom);
  const ayahTo = Number(commentary.ayahTo);
  if (
    !Number.isInteger(surah) ||
    !Number.isInteger(ayahFrom) ||
    !Number.isInteger(ayahTo)
  )
    return;
  const commentaryCacheType =
    commentary.commentary_type === "trans" ? "translation" : "tafsir";
  await Utils.flushCacheContaining(
    `${commentaryCacheType}:${commentary.commentary_alias}:toc`,
  );
  if (commentaryCacheType === "tafsir")
    await Utils.flushCacheContaining(
      `tafsir:${commentary.commentary_alias}:catalog`,
    );
  for (let ayah = ayahFrom; ayah <= ayahTo; ayah++) {
    await Utils.flushCacheContaining(
      `tafsir:${commentary.commentary_alias}:quran:${surah}:${ayah}`,
    );
    await Utils.flushCacheContaining(`quran:${surah}:${ayah}`);
  }
}

async function createLocalCommentaryPassage(
  ids: string[],
  col: string,
  value: unknown,
) {
  if (ids.length !== 5)
    throw createError(400, "Invalid new commentary passage id");
  const alias = (ids[1] || "").toString();
  const surah = parseInt(ids[2], 10);
  const ayahFrom = parseInt(ids[3], 10);
  const ayahTo = parseInt(ids[4], 10);
  if (
    !/^[A-Za-z0-9_-]+$/.test(alias) ||
    !Number.isInteger(surah) ||
    surah < 1 ||
    surah > 114 ||
    !Number.isInteger(ayahFrom) ||
    ayahFrom < 0 ||
    !Number.isInteger(ayahTo) ||
    ayahTo < ayahFrom
  )
    throw createError(400, "Invalid new commentary passage id");

  const book = await Books.commentaryBookByAlias(alias);
  if (!book) throw createError(404, "Local commentary book not found");

  if (book.type === "tafsir" && col.startsWith("footnotes"))
    throw createError(400, "Put tafsir footnote definitions in the passage text.");

  const quranAyah = (
    await runtime.query(`
    SELECT id
    FROM hadiths
    WHERE bookId=0
      AND h1=${surah}
      AND num=${MySQL.escape(`${surah}:${ayahFrom}`)}
    LIMIT 1`)
  )[0];
  if (!quranAyah)
    throw createError(404, `Quran ayah not found: ${surah}:${ayahFrom}`);

  const bookId = Number(book.id);
  await write(`
    INSERT INTO hadiths_commentary
      (bookId, hadithId, surah, ayahFrom, ayahTo, passageNum, ${col})
    VALUES
      (${bookId}, ${parseInt(quranAyah.id, 10)}, ${surah}, ${ayahFrom}, ${ayahTo}, ${ayahFrom}, ${sql(value)})
    ON DUPLICATE KEY UPDATE
      hadithId=VALUES(hadithId),
      passageNum=VALUES(passageNum),
      ${col}=VALUES(${col}),
      lastmod=CURRENT_TIMESTAMP()`);

  const row = (
    await runtime.query(`
    SELECT hc.id
    FROM hadiths_commentary hc
    WHERE hc.bookId=${bookId}
      AND surah=${surah}
      AND ayahFrom=${ayahFrom}
      AND ayahTo=${ayahTo}
    LIMIT 1`)
  )[0];
  if (!row) throw createError(500, "Unable to create local commentary passage");
  return parseInt(row.id, 10);
}
