import { refreshEditedHadith } from "../../hadith/services/refreshEditedHadith.js";
import createError from "http-errors";
import runtime from "../../../runtime.js";
import Books from "../../library/services/Books.js";
import { Library } from "../../library/services/Model.js";
import HdithMetadata from "../../hadith/services/HdithMetadata.js";
import ContentRevision from "../../reader/services/ContentRevision.js";
import RuntimeRefresh from "../../reader/services/RuntimeRefresh.js";
import Utils from "../../reader/services/Utils.js";
import {
  type Row,
  sql,
  sqlPreserveWhitespace,
  write,
} from "../../reader/services/editorSql.js";
import HadithHeadingSharh from "./HadithHeadingSharh.js";
import Sharh from "./Sharh.js";
import SharhBooks from "./SharhBooks.js";
import { normalizeSharhCitations } from "../quranCitations.js";

const sources = {
  hadith: {
    table: "hdith_hadith_sharh",
    parent: "hadith_id",
    label: "explanation",
  },
  heading: {
    table: "hdith_toc_sharh",
    parent: "toc_id",
    label: "heading explanation",
  },
} as const;
type Kind = keyof typeof sources;
interface Edit {
  value: unknown;
  code: number;
  message: string;
  fields?: unknown;
  revised?: unknown;
  createdSharhId?: number;
}
interface BookSelection {
  sharhBookId?: unknown;
  pairedSharhTitle?: unknown;
}

async function reloadCatalog() {
  await Library.reloadBooks();
  await RuntimeRefresh.publish();
}

async function reorder(kind: Kind, id: number, value: unknown) {
  const { table, parent, label } = sources[kind];
  const requested = String(value || "")
    .split(",")
    .map(Number)
    .filter(Number.isSafeInteger);
  const rows = await runtime.query(
    `SELECT id FROM ${table} WHERE ${parent}=${id} ORDER BY COALESCE(ordinal, 65535), id`,
  );
  const existing = new Set(rows.map((row) => Number(row.id)));
  if (
    !requested.length ||
    requested.length !== rows.length ||
    new Set(requested).size !== requested.length ||
    requested.some((entry) => !existing.has(entry))
  )
    throw createError(400, `Invalid ${label} order`);
  const cases = requested
    .map((entry, index) => `WHEN ${entry} THEN ${index + 1}`)
    .join(" ");
  await write(
    `UPDATE ${table} SET ordinal=CASE id ${cases} END WHERE ${parent}=${id}`,
  );
}

async function add(
  kind: Kind,
  id: number,
  edit: Edit,
  selection: BookSelection,
) {
  const { table, parent } = sources[kind];
  const updateTitle = kind === "hadith" ? ", title=VALUES(title)" : "";
  await write(`INSERT INTO hdith_sharh_sources (source_book_id, title, author, source_url)
    VALUES (${HdithMetadata.CUSTOM_SHARH_SOURCE_BOOK_ID}, 'شرح مخصص', NULL, '')
    ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)${updateTitle}`);
  const [source] = await runtime.query(
    `SELECT id FROM hdith_sharh_sources WHERE source_book_id=${HdithMetadata.CUSTOM_SHARH_SOURCE_BOOK_ID} LIMIT 1`,
  );
  if (!source)
    throw createError(500, "Unable to create custom explanation source");
  const [entry] = await runtime.query(
    `SELECT LEAST(COALESCE(MIN(source_entry_id), 0), 0) - 1 AS source_entry_id FROM ${table} WHERE ${parent}=${id}`,
  );
  const [order] = await runtime.query(
    `SELECT GREATEST(COALESCE(MAX(ordinal), 0), COUNT(*)) + 1 AS ordinal FROM ${table} WHERE ${parent}=${id}`,
  );
  const title = String(edit.value ?? "").trim() || "شرح مخصص";
  const chapterColumn = kind === "hadith" ? "chapter," : "";
  const chapterValue = kind === "hadith" ? "NULL," : "";
  const inserted = await write(`INSERT INTO ${table}
    (${parent}, ordinal, source_id, source_entry_id, ${chapterColumn} page_num, title, title_en, text, text_en, format, source_url)
    VALUES (${id}, ${Number(order.ordinal)}, ${Number(source.id)}, ${Number(entry.source_entry_id)}, ${chapterValue} NULL, ${sql(title)}, NULL, '', NULL, 'md', '')`);
  edit.createdSharhId = Number(inserted.insertId);
  try {
    await SharhBooks.assignEntryBook(kind, edit.createdSharhId, {
      bookId: Number(selection.sharhBookId) || undefined,
      title,
      title_en:
        typeof selection.pairedSharhTitle === "string"
          ? selection.pairedSharhTitle
          : undefined,
    });
  } catch (error) {
    await write(`DELETE FROM ${table} WHERE id=${edit.createdSharhId}`);
    throw error;
  }
  await reloadCatalog();
}

async function updateEntry(
  kind: Kind,
  id: number,
  col: string,
  row: Row,
  edit: Edit,
  selection: BookSelection,
  userId: string,
) {
  const { table, label } = sources[kind];
  if (col === "revise") {
    const revision = await ContentRevision.revise(
      kind === "hadith" ? "hdith_sharh" : "hdith_toc_sharh",
      id,
      { userId },
    );
    edit.revised = revision.fields;
    edit.fields = revision.fields;
    edit.value = "Revised";
    edit.message =
      kind === "hadith" ? "Explanation revised" : "Heading explanation revised";
  } else if (col === "delete") {
    if (Number(row.source_book_id) >= 0)
      throw createError(
        400,
        "Only locally managed explanations can be deleted",
      );
    await write(`DELETE FROM ${table} WHERE id=${id}`);
    edit.message = `Custom ${label} deleted`;
    HdithMetadata.invalidateSharhTitleSuggestionCache();
  } else if (col === "text" || col === "text_en") {
    if (col === "text_en" && Utils.isFalsey(edit.value)) {
      const subject = kind === "hadith" ? "hadith" : "chapter or section";
      edit.value = Utils.trimToEmpty(
        await Utils.openai(
          `Translate this Arabic ${subject} explanation into clear scholarly English. Preserve Markdown structure and return only the translation:\n${row.text}`,
        ),
      );
      if (Utils.isFalsey(edit.value))
        throw createError(
          502,
          "The translation service returned an empty explanation. Please try again.",
        );
    }
    if (col === "text_en" && typeof edit.value === "string")
      edit.value = normalizeSharhCitations(edit.value);
    await write(
      `UPDATE ${table} SET ${col}=${sqlPreserveWhitespace(edit.value)} WHERE id=${id}`,
    );
    edit.message =
      kind === "hadith" ? "Explanation updated" : "Heading explanation updated";
  } else if (col === "title" || col === "title_en") {
    if (col === "title_en" && Utils.isFalsey(edit.value))
      edit.value = Utils.trimToEmpty(
        await Utils.openai(
          `Translate this Arabic Sharh book title into concise English. Return only the translation:\n${row.title}`,
        ),
      );
    if (col === "title" && Utils.isFalsey(edit.value))
      throw createError(400, "The Arabic Sharh book title cannot be empty");
    const paired = Utils.trimToEmpty(selection.pairedSharhTitle);
    const book = await SharhBooks.assignEntryBook(kind, id, {
      bookId: Number(selection.sharhBookId) || undefined,
      title: col === "title" ? edit.value : paired || row.title,
      title_en: col === "title_en" ? edit.value : paired || row.title_en,
    });
    edit.fields = { title: book.shortName, title_en: book.shortName_en };
    await reloadCatalog();
    HdithMetadata.invalidateSharhTitleSuggestionCache();
    edit.message = "Explanation book title updated";
  } else {
    throw createError(400, `Invalid ${label} field '${col}'`);
  }
  edit.code = 200;
}

async function entryForEdit(kind: Kind, id: number) {
  const [row] = await runtime.query(
    kind === "hadith"
      ? `SELECT hs.id, hs.book_id AS sharh_book_id, hs.title AS source_title, hs.hadith_id, hs.source_id, hs.text, hs.text_en, ss.source_book_id,
		  COALESCE(NULLIF(hs.title, ''), ss.title) AS title, COALESCE(NULLIF(hs.title_en, ''), ss.title_en) AS title_en
		  FROM hdith_hadith_sharh hs JOIN hdith_sharh_sources ss ON ss.id=hs.source_id
          WHERE hs.id=${id} LIMIT 1`
      : `SELECT ts.id, ts.book_id AS sharh_book_id, ts.title AS source_title, ts.toc_id, ts.source_id, ts.text, ts.text_en, ss.source_book_id,
          t.bookId AS book_id, b.alias,
          COALESCE(NULLIF(ts.title, ''), ss.title) AS title,
          COALESCE(NULLIF(ts.title_en, ''), ss.title_en) AS title_en
          FROM hdith_toc_sharh ts JOIN hdith_sharh_sources ss ON ss.id=ts.source_id
          JOIN toc t ON t.id=ts.toc_id JOIN books b ON b.id=t.bookId
          WHERE ts.id=${id} AND b.alias<>'quran' AND COALESCE(b.type, 'hadith')='hadith' LIMIT 1`,
  );
  if (!row)
    throw createError(
      404,
      kind === "hadith"
        ? "Explanation not found"
        : "Heading explanation not found",
    );
  return Sharh.decorate(row, kind);
}

export async function editExplanation(
  kind: Kind,
  rawId: string,
  col: string,
  edit: Edit,
  selection: BookSelection,
  userId: string,
) {
  if (kind === "hadith") await HdithMetadata.ensureEditableColumns();
  await HadithHeadingSharh.ensureSchema();
  const id = Number.parseInt(rawId, 10);
  const { label } = sources[kind];
  if (!Number.isInteger(id) || id <= 0)
    throw createError(400, `Invalid ${label} ID`);
  let owner: Row;
  if (col === "add" || col === "reorder") {
    [owner] = await runtime.query(
      kind === "hadith"
        ? `SELECT id FROM hadiths WHERE id=${id} LIMIT 1`
        : `SELECT t.id, t.bookId AS book_id, b.alias FROM toc t JOIN books b ON b.id=t.bookId
       WHERE t.id=${id} AND b.alias<>'quran' AND COALESCE(b.type, 'hadith')='hadith' LIMIT 1`,
    );
    if (!owner)
      throw createError(
        404,
        kind === "hadith"
          ? "Hadith not found"
          : "Hadith chapter or section heading not found",
      );
    if (col === "add") {
      await add(kind, id, edit, selection);
      edit.message = `Custom ${label} added`;
    } else {
      await reorder(kind, id, edit.value);
      edit.message =
        kind === "hadith"
          ? "Explanations reordered"
          : "Heading explanations reordered";
    }
    edit.code = 200;
    HdithMetadata.invalidateSharhTitleSuggestionCache();
  } else {
    owner = await entryForEdit(kind, id);
    await updateEntry(kind, id, col, owner, edit, selection, userId);
  }
  if (["text", "text_en", "revise"].includes(col)) {
    // The owner report and its virtual snapshot do not store explanation text.
    await Books.touchBookContentLastmodById(owner.sharh_book_id ?? owner.sharh_book?.id);
    return;
  }
  if (kind === "hadith") {
    await refreshEditedHadith(
      col === "add" || col === "reorder" ? id : owner.hadith_id,
    );
    return;
  }
  await Books.touchBookContentLastmodById(owner.book_id);
  await Promise.all([
    Utils.flushCacheContaining(owner.alias),
    Utils.flushCacheContaining(`book:${owner.alias}`),
  ]);
  if (
    ["add", "title", "title_en"].includes(col) &&
    (await SharhBooks.sync()).created
  )
    await reloadCatalog();
}
