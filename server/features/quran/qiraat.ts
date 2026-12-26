import { ruleKey } from "./qiraat-key.js";
import { sourceEntry, type PageNotes } from "./quranpedia.js";
import { vocalizeAttribution } from "./readingAttributions.js";
import mushafBooks from "./services/QuranMushafBooks.js";
import type { PoolConnection, ResultSetHeader } from "mysql2/promise";
import { HttpError, integer, pool, required, rows } from "../../db.js";

type Reading = {
  position: number;
  word: string;
  source?: string;
  sections: { label: string; lines: string[] }[];
  markdown?: string;
};

export function preferredRule(entry: Reading, match?: {key:string; lines:string[]}): Reading {
  if (!match || !entry.sections || ruleKey(entry) !== match.key) return entry;
  return {
    ...entry, source: "https://quranpedia.net/dumps/qiraat.json.gz",
    sections: [{ label: entry.sections[0].label, lines: match.lines }],
  };
}

// Store only editorial changes. Reimporting readings never overwrites a correction.
let schema: Promise<void> | undefined;
function ensureEdits() {
  return schema ??= pool.query(`CREATE TABLE IF NOT EXISTS quran_qiraat_edits (
    ref VARCHAR(16) CHARACTER SET ascii NOT NULL,
    word_position SMALLINT UNSIGNED NOT NULL,
    markdown MEDIUMTEXT NOT NULL,
    updated_by VARCHAR(255) NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (ref, word_position)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`).then(() => {}).catch(error => {
    schema = undefined;
    throw error;
  });
}

export async function pageNotes(page: number) {
  const { data, meta } = await sourceEntry<PageNotes>("pages", String(page));
  await ensureEdits();
  const [edit] = await rows("SELECT markdown FROM quran_qiraat_edits WHERE ref=? AND word_position=0", ["page:" + page]);
  return { meta, ...data, ...(edit && { markdown: edit.markdown as string }) };
}

async function rawWordNotes(surah: number, start: number, end: number) {
  await ensureEdits();
  const rules = await rows(
    `SELECT ayah, readings,
      (SELECT JSON_OBJECTAGG(SUBSTRING_INDEX(q.reference,':',-1),q.payload)
       FROM quranpedia_records q WHERE q.dataset='qiraat'
       AND q.reference LIKE CONCAT(r.surah,':',r.ayah,':%')) AS verified,
      (SELECT JSON_OBJECTAGG(e.word_position, e.markdown) FROM quran_qiraat_edits e
       WHERE e.ref=CONCAT(r.surah, ':', r.ayah)) AS edits
     FROM quran_qiraat_rules r WHERE surah=? AND ayah BETWEEN ? AND ? ORDER BY ayah`,
    [surah, start, end],
  );
  if (rules.length !== end - start + 1) throw new HttpError(404, "Qira’at unavailable");
  return rules.flatMap(({ ayah, readings, edits, verified }) =>
    (readings as Reading[]).map(entry => ({
      ...preferredRule(entry, verified?.[entry.position]), ayah,
      ...(edits?.[entry.position] != null && { markdown: edits[entry.position] as string }),
    })));
}

export async function wordNotes(surah: number, start: number, end: number) {
  const items = await rawWordNotes(surah, start, end);
  const display = (line: string) => vocalizeAttribution(line, mushafBooks.names());
  return items.map(item => ({
    ...item,
    ...(item.sections && { sections: item.sections.map(section => ({
      ...section, lines: section.lines.map(display),
    })) }),
    ...(item.markdown && { markdown: item.markdown.split("\n").map(display).join("\n") }),
  }));
}

async function source(id: string) {
  const page = /^page:([1-9]\d{0,2})$/.exec(id);
  if (page) {
    const note = await pageNotes(integer(page[1], 1, 604));
    const text = [...note.farsh, ...note.usul]
      .map(line => line === "من الأصول" ? "**" + line + "**" : line).join("\n\n");
    return { ref: id, position: 0, text, markdown: note.markdown };
  }
  const match = /^([1-9]\d{0,2}):([1-9]\d{0,2}):([1-9]\d{0,4})$/.exec(id);
  if (!match) throw new HttpError(400, "Invalid Qira’at note");
  const surah = integer(match[1], 1, 114);
  const ayah = integer(match[2], 1, 286);
  const position = integer(match[3], 1, 65535);
  const item = required((await rawWordNotes(surah, ayah, ayah)).find(row => row.position === position));
  const text = item.sections.map(({ label, lines }) =>
    (label.startsWith("الحالة العامة") ? "" : "**" + label + "**\n") + lines.join("\n")
  ).join("\n\n");
  return { ref: surah + ":" + ayah, position, text, markdown: item.markdown };
}

export async function editQiraat(id: string) {
  const note = await source(id);
  return { fields: { note: note.markdown ?? note.text } };
}

export async function saveQiraat(id: string, changes: unknown, uid: string, db: Pick<PoolConnection,"execute"> = pool) {
  const change = Array.isArray(changes) && changes.length === 1 && changes[0];
  if (change?.field !== "note" || typeof change.original !== "string" ||
      typeof change.value !== "string" || !change.value.trim())
    throw new HttpError(400, "Supply a non-empty Qira’at note.");

  const { ref, position, text, markdown } = await source(id);
  const conflict = new HttpError(409, "Another editor changed this note. Copy your draft before reopening the editor.");
  const current = markdown ?? text;
  if (current === change.value) return ref;
  if (current !== change.original) throw conflict;
  // Compare again in the write itself, including two concurrent first edits.
  if (markdown === undefined) {
    try {
      await db.execute(
        "INSERT INTO quran_qiraat_edits (ref, word_position, markdown, updated_by) VALUES (?,?,?,?)",
        [ref, position, change.value, uid],
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ER_DUP_ENTRY") throw conflict;
      throw error;
    }
  } else {
    const [result] = await db.execute<ResultSetHeader>(
      "UPDATE quran_qiraat_edits SET markdown=?, updated_by=? WHERE ref=? AND word_position=? AND BINARY markdown=?",
      [change.value, uid, ref, position, current],
    );
    if (!result.affectedRows) throw conflict;
  }
  return ref;
}
