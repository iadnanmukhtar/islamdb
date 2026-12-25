import type { ResultSetHeader } from "mysql2/promise";
import { HttpError, pool, rows } from "../../db.js";
import { dictionaryEditField, dictionaryPath } from "../../../shared/dictionary-key.js";
import type { WordDetail } from "./dictionary.js";
import { distinctForms } from "./dictionary-lemmas.js";

type Corrections = Map<string, string>;
type Edits = Map<string, Corrections>;

// Reads never create tables. A new installation with no corrections can
// serve the original dictionary until an administrator saves the first edit.
let snapshot: Promise<Edits> | undefined;
let expires = 0;
export function dictionaryEdits() {
  if (snapshot && Date.now() < expires) return snapshot;
  const previous = snapshot;
  expires = Date.now() + 30_000;
  const pending: Promise<Edits> = rows(
    "SELECT entry_path,field,content FROM quran_dictionary_edits ORDER BY entry_path,field",
  ).catch(error => {
    if (error.code === "ER_NO_SUCH_TABLE") return [];
    if (snapshot === pending) snapshot = undefined;
    throw error;
  }).then(async records => {
    const edits: Edits = new Map();
    for (const { entry_path, field, content } of records) {
      if (!edits.has(entry_path)) edits.set(entry_path, new Map());
      edits.get(entry_path)!.set(field, content);
    }
    const old = await previous;
    // The search index can reuse all unaffected pages after an edit.
    let unchanged = old?.size === edits.size;
    for (const [path, fields] of edits) {
      const prior = old?.get(path);
      if (prior?.size === fields.size && [...fields].every(([k, v]) => prior.get(k) === v))
        edits.set(path, prior);
      else unchanged = false;
    }
    return unchanged && old ? old : edits;
  });
  snapshot = pending;
  return pending;
}

// Enumerate the displayed fields after sense selection and deduplication.
// Neither the client nor a saved field name can address arbitrary properties.
export function dictionaryFields(row: WordDetail, changes?: Corrections) {
  const fields: Record<string, string> = {};
  const read = (key: string, text: string) => {
    if (!text) return text;
    return fields[key] = changes?.get(key) ?? text;
  };
  row.headword = read("headword", row.headword);
  row.gloss = read("gloss_en", row.gloss);
  const forms = row.forms ??= distinctForms([row]);
  for (const form of forms) {
    for (const section of ["meaning", "morphology", "linguistic", "quranic", "commentary", "benefit"] as const) {
      form[section].forEach((text, index) => {
        form[section][index] = read(dictionaryEditField(form.word, section, index), text);
      });
    }
    for (const section of ["scholars", "context"] as const) {
      form[section].forEach((item, index) => {
        const key = dictionaryEditField(form.word, section, item.ordinal ?? index);
        // The attribution of a context is a linked āyah, not free text.
        form[section][index] = { ...item, text: read(key, item.text) };
        if (section === "scholars" && item.attribution)
          form[section][index].attribution = read(key + ":attribution", item.attribution);
      });
    }
  }
  const primary = forms[0];
  // A citation heading has its own gloss. Preserve the imported form
  // (e.g. فَكَبِّرْ) when editing the entry for كَبَّرَ.
  if (primary.word === row.word) {
    primary.headword = row.headword;
    primary.gloss = row.gloss;
  }
  if (primary.meaning.length) row.arabic = primary.meaning[0];
  if (primary.morphology.length) row.morphology = primary.morphology[0];
  return fields;
}

export function applyDictionaryEdits(row: WordDetail, edits: Edits) {
  const fields = edits.get(row.path ?? dictionaryPath(row.word));
  if (fields) dictionaryFields(row, fields);
  return row;
}

let schema: Promise<void> | undefined;
function ensureTable() {
  return schema ??= pool.query(`CREATE TABLE IF NOT EXISTS quran_dictionary_edits (
    entry_path VARCHAR(1024) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    field VARCHAR(200) COLLATE utf8mb4_bin NOT NULL,
    content MEDIUMTEXT NOT NULL,
    updated_by VARCHAR(255) NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (entry_path,field)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`).then(() => {}).catch(error => {
    schema = undefined;
    throw error;
  });
}

export async function saveDictionaryField(row: WordDetail, changes: unknown, uid: string) {
  const change = Array.isArray(changes) && changes.length === 1 && changes[0];
  const fields = dictionaryFields(row);
  if (typeof change?.field !== "string" || !Object.hasOwn(fields, change.field) ||
      typeof change.original !== "string" || typeof change.value !== "string" ||
      !change.value.trim() || change.value.length > 100_000)
    throw new HttpError(400, "Supply a valid dictionary field and non-empty text.");
  const { field, original, value } = change;
  const path = row.path ?? dictionaryPath(row.word);
  const conflict = new HttpError(409, "This field has changed. Copy your draft before reopening the editor.");
  const saved = (await dictionaryEdits()).get(path)?.has(field);
  if (fields[field] !== original) throw conflict;
  await ensureTable();
  try {
    if (saved) {
      const [result] = await pool.execute<ResultSetHeader>(
        "UPDATE quran_dictionary_edits SET content=?,updated_by=? WHERE entry_path=? AND field=? AND BINARY content=?",
        [value, uid, path, field, original],
      );
      if (!result.affectedRows) throw conflict;
    } else {
      await pool.execute(
        "INSERT INTO quran_dictionary_edits (entry_path,field,content,updated_by) VALUES (?,?,?,?)",
        [path, field, value, uid],
      );
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ER_DUP_ENTRY") throw conflict;
    throw error;
  } finally {
    expires = 0;
  }
}
