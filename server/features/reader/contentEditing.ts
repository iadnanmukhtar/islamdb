import { editQueries } from "../../editTransaction.js";
import { insertOriginal, restoreMembership } from "../hadith/services/VirtualHadithEditing.js";
import { studyProblem } from "../quran/studyNotes.js";
import { irabProblem, irabTextKey } from "../quran/irabIntegrity.js";
import { suggestionLimit, suggestionPage } from "../../../shared/suggestion-page.js";
import { readingNameKey } from "../../../shared/reading-catalog.js";
import { editQiraat, saveQiraat } from "../quran/qiraat.js";
import { editPassages, savePassages, savePassageFields } from "../quran/passageEditing.js";
import { lookupDictionaryWord } from "../quran/dictionary.js";
import { dictionaryFields, saveDictionaryField } from "../quran/dictionary-edits.js";
import { dictionaryEditId, dictionaryPath, validDictionaryEditId } from "../../../shared/dictionary-key.js";
import { searchIndexTag } from "../../../shared/reader-body-tags.js";
import { nextBookRevision } from "../library/services/Books.js";
import { verseScriptBody } from "../../../shared/verse-script.js";
import { bodyOnly, bodyEditTags, readableBody } from "../search/bodyEdit.js";
import { emptyEditScope } from "../search/editScope.js";
import adminAccess from "../account/services/AdminAccess.js";
import hdithMetadata from "../hadith/services/HdithMetadata.js";
import hadithBilingualPairs from "../hadith/services/HadithBilingualPairs.js";
import tafsirModule from "../quran/services/Tafsir.js";
import { flushReaderTags } from "../../http/readerCache.js";
import { hadithPicker } from "../search/hadithPicker.js";
import { logFailure } from "../../logFailure.js";
import { catalogAdmin } from "./catalogAdmin.js";
import { editorActions } from "./editorActions.js";
import { Router, type Response } from "express";
import type { RowDataPacket } from "mysql2/promise";
import { HttpError, integer, pool, required, rows } from "../../db.js";
import { bookIntro, sharhJoin } from "../search/sources.js";
import { normalizeSharhCitations } from "../sharh/quranCitations.js";

const isNote = (field: string) => field === "note" || field === "note_en";
const bilingual = (...fields: string[]) =>
  fields.flatMap((field) => [field + "_en", field]);
const specs = {
  studyNote: { table: "quran_study_notes", fields: ["content"] },
  irab: { table: "quran_irab_sections", fields: ["content", "notes"] },
  reading: { table: "quran_reading_names", fields: ["name_en", "arabic"] },
  book: {
    table: "books",
    fields: bilingual(
      "name",
      "shortName",
      "title",
      "author",
      "authorShortName",
    ),
  },
  heading: { table: "toc", fields: bilingual("title", "intro") },
  item: {
    table: "hadiths",
    fields: bilingual("body", "title", "chain", "footnote", "part", "note"),
  },
  ayah: {
    table: "hadiths",
    fields: [
      "body_en",
      "body",
      "body_ar_alt",
      "body_indopak",
      "body_warsh",
      ...bilingual("footnote"),
    ],
  },
  virtual: { table: "hadiths_virtual", fields: bilingual("note") },
  commentary: {
    table: "hadiths_commentary",
    fields: bilingual("text", "footnotes"),
  },
  sharh: { table: "hdith_hadith_sharh", fields: bilingual("text") },
  headingSharh: { table: "hdith_toc_sharh", fields: bilingual("text") },
};
const admin = adminAccess;
export const contentEditing = Router();
contentEditing.use(admin.privateResponse, admin.authorize);
contentEditing.post("/flush", async (req, res) => {
  const tags = req.body?.tags;
  if (!Array.isArray(tags) || tags.some(tag => typeof tag !== "string" ||
      !/^(?:key:[0-9a-f]{64}|(?:item|heading|sharh|headingSharh|virtual|commentary):[0-9]{1,20})$/.test(tag)))
    throw new HttpError(400, "Invalid reader cache entries");
  await flushReaderTags(tags);
  res.json({flushed: true});
});
contentEditing.use("/catalog", catalogAdmin);
contentEditing.use("/actions", editorActions);
contentEditing.get("/hadith-picker", async (req, res) => {
  const book = req.query.book;
  const books = Array.isArray(book)
    ? book.map(String)
    : book
      ? [String(book)]
      : [];
  const offset = integer(req.query.offset ?? "0", 0, 1000000);
  const page = await hadithPicker(String(req.query.q || ""), books, String(req.query.grade || ""),
    String(req.query.exclude || ""), req.query.excludeSimilar === "1", offset);
  res.json(req.query.offset == null ? page.items : page);
});
contentEditing.get("/hadith-picker/filters", async (_req, res) => {
  const [books, grades] = await Promise.all([
    rows(
      "SELECT alias value, shortName_en label, shortName arabic FROM books WHERE hidden=0 AND type='hadith' ORDER BY ordinal,id",
    ),
    rows(
      "SELECT id value, grade_en label, grade arabic FROM grades ORDER BY id",
    ),
  ]);
  res.json({ books, grades });
});
contentEditing.get("/suggestions/:type", async (req, res) => {
  const q = String(req.query.q || "").slice(0, 250);
  const offset = integer(req.query.offset ?? "0", 0, 1000000);
  const limit = suggestionLimit * 2;
  function send(items: unknown[]) {
    const page = suggestionPage(items, offset);
    res.json(req.query.offset == null ? page.items : page);
  }
  if (req.params.type === "narrator") {
    const result = await hdithMetadata.primaryNarratorSuggestions(q, limit, offset);
    return send(result.map(r => ({ arabic: r.narrator, english: r.narrator_en })));
  }
  if (req.params.type === "sharh") {
    const result = await hdithMetadata.sharhTitleSuggestions(q, limit, offset);
    return send(result.map(r => ({
      id: r.book_id, arabic: r.title, english: r.title_en, display: r.display_title_en,
    })));
  }
  if (req.params.type !== "grader") throw new HttpError(400, "Unknown lookup");
  const result = await hadithBilingualPairs.list("grader", q);
  send(result.slice(offset, offset + limit).map(r => ({ arabic: r.value_ar, english: r.value_en })));
});
contentEditing.get("/preview/:heading/:start/:end", async (req, res) => {
  const { heading, start, end } = req.params;
  if (
    !/^[1-9]\d*$/.test(heading) || ![start, end].every((n) => /^\d+$/.test(n)) ||
    +end < +start ||
    +end > 286
  )
    throw new HttpError(400, "Invalid ayah range");
  res.json(
    await rows(
      `SELECT h.body,h.body_en FROM toc t JOIN hadiths h ON h.bookId=t.bookId AND h.h1=t.h1
    WHERE t.id=? AND t.bookId=0 AND h.numInChapter BETWEEN ? AND ? ORDER BY h.numInChapter`,
      [heading, start, end],
    ),
  );
});
contentEditing.get("/intro-drafts/:bookId", async (req, res) => {
  res.json(
    await rows(
      `SELECT t.id,t.title,t.title_en FROM toc t WHERE t.bookId=? AND ${bookIntro}
    AND COALESCE(TRIM(t.intro),'')='' AND COALESCE(TRIM(t.intro_en),'')='' ORDER BY t.h2,t.ordinal,t.id`,
      [req.params.bookId],
    ),
  );
});
async function refreshAfterSave(res: Response, cacheTags: string[], kind: string, id: string) {
  try {
    await flushReaderTags(cacheTags);
    res.json({ saved: true, cacheTags });
  } catch (err) {
    logFailure(kind + " refresh failed after save", err, { id });
    res.json({ saved: true, cacheTags, warning: true, message: "Saved. Reader cache refresh failed." });
  }
}

async function dictionaryRecord(id: string) {
  if (!validDictionaryEditId(id)) throw new HttpError(400, "Invalid dictionary word");
  const [word, sense] = id.split(":");
  const { item } = required(await lookupDictionaryWord(word, sense));
  if (dictionaryEditId(item.path ?? dictionaryPath(item.word)) !== id)
    throw new HttpError(400, "Select the canonical dictionary entry.");
  return item;
}

contentEditing.get("/dictionary/:id", async (req, res) => {
  res.json({ fields: dictionaryFields(await dictionaryRecord(req.params.id)) });
});
contentEditing.patch("/dictionary/:id", async (req, res) => {
  await saveDictionaryField(await dictionaryRecord(req.params.id), req.body?.changes, req.user!.uid);
  await refreshAfterSave(res, ["reader:dictionary", searchIndexTag], "Dictionary", req.params.id);
});
contentEditing.get("/qiraat/:id", async (req, res) => {
  res.json(await editQiraat(req.params.id));
});
contentEditing.patch("/qiraat/:id", async (req, res) => {
  const { prepareEditIndex, queueEditIndex, scheduleEditIndex } = await import("../search/contentIndex.js");
  const id = req.params.id;
  if (id.startsWith("page:")) {
    const ref = await saveQiraat(id, req.body?.changes, req.user!.uid);
    return refreshAfterSave(res, ["qiraat:" + ref], "Qira’at", id);
  }
  await prepareEditIndex();
  const conn = await pool.getConnection();
  let ref: string;
  try {
    await conn.beginTransaction();
    ref = await saveQiraat(id, req.body?.changes, req.user!.uid, conn);
    const job = await queueEditIndex(conn, emptyEditScope(), {kind:"studyReading", id:ref}, true);
    await conn.commit();
    scheduleEditIndex(job);
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  await refreshAfterSave(res, ["qiraat:" + ref], "Qira’at", id);
});

contentEditing.get("/quran-passages/:surah", async (req, res) => {
  res.json(await editPassages(integer(req.params.surah, 1, 114)));
});
contentEditing.patch("/quran-passages/:surah", async (req, res) => {
  res.json(await savePassages(integer(req.params.surah, 1, 114), req.body?.changes, req.user!.uid));
});
contentEditing.get("/passage-checks/:id", async (req, res) => {
  const { id } = req.params;
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) throw new HttpError(400, "Invalid passage check.");
  const pending = await rows("SELECT 1 FROM islamdb_content_index_jobs WHERE id=?", [id]);
  res.set("Cache-Control", "no-store").json({ pending: pending.length > 0 });
});

const route = "/:kind/:id";
const insertKind = (kind:string) => kind === "insert-item" || kind === "insert-virtual";
function target(kind: string, id: string) {
  if (
    !Object.hasOwn(specs, kind) ||
    (kind === "reading" ? !readingNameKey.test(id) : !(kind === "book" && id === "0") && !/^[1-9]\d{0,19}$/.test(id))
  )
    throw new HttpError(400, "Unknown content record");
  const { table, fields } = specs[kind as keyof typeof specs];
  if (kind === "studyNote") return { table, fields, select: "SELECT content, dataset AS catalogType FROM quran_study_notes WHERE id=? AND meta->'$.mergedInto' IS NULL" };
  if (kind === "reading") return {
    table, fields, select: "SELECT name_en,arabic FROM quran_reading_names WHERE name_key=?",
  };
  const explanation = kind === "sharh" || kind === "headingSharh";
  const item = table === "hadiths";
  const joins = explanation
    ? sharhJoin
    : item || kind === "commentary"
      ? "JOIN books b ON b.id=s.bookId"
      : "";
  const owner =
    explanation || item ? "b.id" : kind === "book" ? "s.id" : "s.bookId";
  const condition =
    kind === "commentary" ? " AND b.alias NOT IN ('irab-daas','irab-al-quran')" :
    kind === "ayah"
      ? " AND b.type='quran'"
      : kind === "item"
        ? " AND b.type IN ('hadith','sirah','history')"
        : "";
  const select = `SELECT ${fields.map((f) => (kind === "item" && isNote(f) ? "editorial." : "s.") + f).join(",")},${owner} ownerId${kind === "book" ? ", s.type AS catalogType" : ""}${kind === "commentary" ? ", b.type AS commentaryType" : ""}
    FROM ${table} s ${joins} ${kind === "item" ? "LEFT JOIN hadith_editorial_notes editorial ON editorial.hadith_id=s.id" : ""} WHERE s.id=?${condition}`;
  return { table, fields, select };
}
contentEditing.get(route, async (req, res) => {
  const { kind, id } = req.params;
  if (insertKind(kind)) {
    target("item",id);
    return res.json({fields:Object.fromEntries(specs.item.fields.map(field => [field,null]))});
  }
  const { select } = target(kind, id);
  const { ownerId, catalogType, commentaryType, ...fields } = required((await rows(select, [id]))[0]);
  if (commentaryType === "tafsir") {
    delete fields.footnotes;
    delete fields.footnotes_en;
  }
  res.json({ fields });
});
contentEditing.patch(route, async (req, res) => {
  const inserting = insertKind(req.params.kind);
  const kind = inserting ? "item" : req.params.kind;
  let id = req.params.id;
  const { table, fields, select } = target(kind, id);
  const { changes } = req.body || {};
  if (
    !Array.isArray(changes) ||
    !changes.length ||
    changes.length > fields.length ||
    new Set(changes.map((c) => c?.field)).size !== changes.length ||
    changes.some(
      (c) =>
        !fields.includes(c?.field) ||
        typeof c.value !== "string" ||
        !(c.original === null || typeof c.original === "string"),
    )
  )
    throw new HttpError(400, "Invalid content fields");
  if (inserting && (!changes.some(c => ["body","body_en"].includes(c.field) && c.value.trim()) ||
      changes.some(c => c.original !== null)))
    throw new HttpError(400,"Enter the hadith text in Arabic or English.");
  if (kind === "heading") {
    const passage = await savePassageFields(id, changes, req.user!.uid);
    if (passage) return res.json(passage);
  }
  const { prepareEditIndex, queueEditIndex, scheduleEditIndex, publishCommittedEdit } = await import(
    "../search/contentIndex.js"
  );
  const { editScope } = await import("../search/editScope.js");
  await prepareEditIndex();
  const candidate = !inserting && bodyOnly(kind, changes.map(c => c.field));
  const scope = inserting || candidate || kind === "reading" ? emptyEditScope() : await editScope(kind, id);
  let scoped = candidate;
  let stableNavigation = false;
  const conn = await pool.getConnection();
  let job: string | undefined;
  let quranHeading = false;
  try {
    await conn.beginTransaction();
    if (inserting) {
      const created = await insertOriginal(editQueries(conn),id,req.params.kind === "insert-item",req.user!.uid);
      id = created.id;
    }
    const audited = ["toc", "hadiths", "hadiths_virtual"].includes(table);
    const [records] = await conn.execute<RowDataPacket[]>(
      select + " FOR UPDATE",
      [id],
    );
    const record = required(records[0]);
    quranHeading = kind === "heading" && Number(record.ownerId) === 0;
    if (record.commentaryType === "tafsir" && changes.some(c => c.field.startsWith("footnotes")))
      throw new HttpError(400, "Put tafsir footnote definitions in the passage text.");
    if (kind === "sharh" || kind === "headingSharh") {
      for (const change of changes) {
        if (change.field === "text_en")
          change.value = normalizeSharhCitations(change.value);
      }
    }
    if (kind === "ayah") {
      for (const change of changes) {
        if (["body", "body_ar_alt", "body_indopak", "body_warsh"].includes(change.field))
          change.value = verseScriptBody(change.value, change.field);
      }
    }
    if (kind === "reading" || (kind === "book" && ["mushaf", "dictionary"].includes(record.catalogType))) {
      for (const change of changes) {
        if (!["name", "name_en", "arabic"].includes(change.field)) continue;
        change.value = change.value.trim();
        if (!change.value || change.value.length > 160 || /[\r\n]/.test(change.value))
          throw new HttpError(400, "Use a single name of up to 160 characters.");
        if (change.field !== "name_en" && !/[ً-ْ]/u.test(change.value))
          throw new HttpError(400, "Include tashkil in the Arabic name.");
      }
    }
    const writes = changes.filter((c) => inserting || record[c.field] !== c.value);
    if (!inserting && (kind === "irab" ? changes : writes).some((c) => record[c.field] !== c.original))
      throw new HttpError(
        409,
        "Another editor changed this field. Copy your draft before reopening the editor.",
      );
    if (kind === "studyNote" && writes.length) {
      const problem = studyProblem(record.catalogType, writes[0].value);
      if (problem) throw new HttpError(400, problem);
    }
    if (kind === "irab") {
      const next = { ...record, ...Object.fromEntries(writes.map(c => [c.field, c.value])) };
      const problem = irabProblem(next.content,next.notes);
      if (problem) throw new HttpError(400, problem);
      if (next.content !== record.content) {
        const [siblings] = await conn.execute<RowDataPacket[]>(
          `SELECT other.content FROM quran_irab_sections s JOIN quran_irab_sections other
           ON other.surah=s.surah AND other.ayah=s.ayah AND other.bookId=s.bookId
           AND other.title=s.title AND other.id<>s.id WHERE s.id=? FOR UPDATE`, [id]);
        if (siblings.some(row => irabTextKey(row.content) === irabTextKey(next.content)))
          throw new HttpError(400, "This section already exists at this ayah.");
      }
    }
    if (writes.length) {
      if (kind === "commentary" && record.commentaryType !== "tafsir") {
        const [owners] = await conn.execute<RowDataPacket[]>(
          "SELECT format FROM books WHERE id=?",
          [record.ownerId],
        );
        const formats = String(owners[0]?.format || "md")
          .split(",")
          .map((f) => f.trim());
        const tafsir = tafsirModule;
        for (const lang of ["en", "ar"]) {
          const suffix = lang === "en" ? "_en" : "";
          const text = writes.find((c) => c.field === "text" + suffix);
          const format =
            formats
              .find((f) => f.startsWith(lang + ":"))
              ?.slice(lang.length + 1) ||
            formats.find((f) => !f.includes(":")) ||
            "md";
          if (!text || format !== "md") continue;
          const field = "footnotes" + suffix;
          const notes = writes.find((c) => c.field === field);
          const normalized = tafsir.renumberMarkdownFootnotes(
            text.value,
            notes?.value ?? record[field],
          );
          text.value = normalized.text;
          if (notes) notes.value = normalized.footnotes;
          else if (normalized.footnotes !== (record[field] || ""))
            writes.push({ field, value: normalized.footnotes });
        }
      }
      // Forms can also submit unchanged metadata. Only fields actually
      // written by this transaction determine the invalidation scope.
      scoped = !inserting && bodyOnly(kind, writes.map(c => c.field));
      // Empty-to-readable transitions can add a navigation destination.
      if (["heading", "sharh", "headingSharh"].includes(kind)) {
        const updated = {...record, ...Object.fromEntries(writes.map(c => [c.field, c.value]))};
        const wasReadable = readableBody(kind, record);
        const nowReadable = readableBody(kind, updated);
        if (wasReadable !== nowReadable) scoped = false;
        // Only skip membership eviction when both versions have nonblank
        // text. This also keeps whitespace-only SQL TRIM edge cases conservative.
        stableNavigation = scoped && wasReadable && nowReadable;
      }
      const direct = kind === "item" ? writes.filter(c => !isNote(c.field)) : writes;
      if (direct.length !== writes.length) {
        const notes = writes.filter(c => isNote(c.field));
        // Preserve imported provenance and the untouched language on updates.
        await conn.execute(
          `INSERT INTO hadith_editorial_notes (hadith_id,source_url,${notes.map(c => c.field)})
           VALUES (?,'',${notes.map(() => "?")}) ON DUPLICATE KEY UPDATE ${notes.map(c => c.field + "=?")}`,
          [id, ...notes.map(c => c.value), ...notes.map(c => c.value)],
        );
      }
      const assignments = direct.map((c) => c.field + "=?");
      const values = direct.map((c) => c.value);
      const body = writes.find((c) => c.field === "body_en");
      if (kind === "item" && body) {
        assignments.push(
          "text_en=IF(EXISTS(SELECT 1 FROM books b WHERE b.id=hadiths.bookId AND b.type IN ('sirah','history')),?,text_en)",
        );
        values.push(body.value);
      }
      if (kind === "commentary") assignments.push("lastmod=CURRENT_TIMESTAMP");
      if (audited) {
        assignments.push("lastfixed=CURRENT_TIMESTAMP", "lastmod_user=?");
        values.push((req as typeof req & { user: { uid: string } }).user.uid);
      }
      if (kind === "sharh" || kind === "headingSharh")
        assignments.push("content_updated_at=CURRENT_TIMESTAMP");
      const query = editQueries(conn);
      const [linkedSource] = kind === "virtual" ? await query.rows(
        "SELECT h.id,h.books FROM hadiths_virtual v JOIN hadiths h ON h.id=v.hadithId WHERE v.id=? FOR UPDATE",[id],
      ) : [];
      await conn.execute(
        `UPDATE ${table} SET ${assignments.join(",")} WHERE ${kind === "reading" ? "name_key" : "id"}=?`,
        [...values, id],
      );
      if (linkedSource) {
        const [saved] = await query.rows("SELECT hadithId FROM hadiths_virtual WHERE id=?",[id]);
        if (saved?.hadithId !== linkedSource.id) throw new HttpError(409,"The linked source changed. Reopen the editor.");
        await restoreMembership(query,linkedSource);
      }
      if (kind !== "reading" && kind !== "studyNote") await conn.execute(
        `UPDATE books SET content_lastmod=${nextBookRevision} WHERE id=?`,
        [record.ownerId],
      );
      job = await queueEditIndex(conn, scope, inserting ? {
        kind:"book", id:String(record.ownerId), structural:true, reloadCatalog:true,
      } : {
        kind, id, structural: false, bodyOnly: scoped,
        stableNavigation,
        reloadCatalog: kind === "book" || kind === "reading", refreshSubdivisions: quranHeading, reloadSurahs: quranHeading,
      });
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  const refresh = scoped ? { cacheTags: bodyEditTags(kind, id), stableNavigation: stableNavigation || undefined } : {};
  try {
    if (!job) { res.json({ saved: true, cacheTags: [], refreshPending: false }); return; }
    await publishCommittedEdit(job);
    res.json({ saved: true, ...refresh, refreshPending: true });
  } catch (err) {
    logFailure("Content refresh failed after save", err, { kind, id, jobId: job });
    res.json({ saved: true, ...refresh, refreshPending: true, warning: true,
      message: "Saved. Reader refresh is pending." });
  } finally {
    if (job) scheduleEditIndex(job);
  }
});
