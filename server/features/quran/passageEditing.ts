import { createHash } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { validatePassages, type PassageHeading, type PassageOutline } from "../../../shared/quran-passages.js";
import { HttpError, pool, required, rows } from "../../db.js";
import { logFailure } from "../../logFailure.js";
import { nextBookRevision } from "../library/services/Books.js";
import { headingFields } from "../reader/fields.js";
import { emptyEditScope } from "../search/editScope.js";
import { editionNote } from "../search/sources.js";
import QuranMushaf from "./services/QuranMushaf.js";
import { passageBounds, passageHeading, passageOrdinal, quranHeadingOrder, validateStoredPassages } from "./studyOutline.js";

const readHeadings = `SELECT ${headingFields},t.start0,t.end0,t.surah_ayahs FROM toc t
  WHERE t.bookId=0 AND t.h1 IN (?) AND t.quran_subdivision IS NULL AND t.level IN (1,2,3)
  ORDER BY ${quranHeadingOrder}`;
const conflict = () => new HttpError(409, "Another editor changed this outline. Reopen it to review the current passages.");
const integrity = (surah: number, detail: string) => new HttpError(409, "Surah " + surah + " could not be verified. " + detail);

function outline(surah: number, records: RowDataPacket[]): PassageOutline {
  const { first, last } = passageBounds(surah);
  if (records.filter(row => row.level === 1).length !== 1)
    throw integrity(surah, "Expected a single surah heading.");
  const headings = records.filter(row => row.level !== 1).map(passageHeading);
  const revision = createHash("sha256").update(JSON.stringify(records)).digest("hex");
  // An intact set of authored ranges determines both order and parentage,
  // even when the stored H2 or H3 numbers have drifted.
  const ordered = [...headings].sort((a, b) => a.start - b.start || a.level - b.level);
  if (!validatePassages(ordered, first, last)) return { first, last, revision, headings: ordered };

  const source = new Map(records.map(row => [String(row.id), row]));
  const parents: PassageHeading[] = [];
  const children = new Map<string, PassageHeading[]>();
  for (const h of headings) {
    if (h.level === 2) {
      parents.push(h);
      children.set(h.id, []);
    } else if (parents.length) children.get(parents.at(-1)!.id)!.push(h);
    else throw integrity(surah, "A subsection has no parent passage.");
  }
  // When the ranges themselves are damaged, use the stored order and
  // require agreement from a majority of the feasible boundary clues.
  function fit(items: PassageHeading[], from: number, to: number) {
    if (!items.length) return;
    const widths = items.map(h => children.get(h.id)?.length || 1);
    let remaining = widths.reduce((sum, width) => sum + width, 0);
    if (remaining > to - from + 1) throw integrity(surah, "Too many headings for the available ayat.");
    items[0].start = from;
    for (let i = 1; i < items.length; i++) {
      const previous = items[i - 1], next = items[i], stored = source.get(next.id)!;
      remaining -= widths[i - 1];
      const low = previous.start + widths[i - 1], high = to - remaining + 1;
      const candidates = [next.start, Math.round(Number(stored.start0) * 1000) - surah * 1000,
        previous.end + 1, stored.count > 0 ? next.end - Number(stored.count) + 1 : undefined,
        children.get(next.id)?.[0]?.start]
        .filter((n): n is number => n != null && Number.isInteger(n) && n >= low && n <= high);
      const boundary = low === high ? low :
        candidates.find(n => candidates.filter(value => value === n).length > candidates.length / 2);
      if (boundary == null) throw integrity(surah, "Cannot recover the start of heading " + next.id + ".");
      next.start = boundary;
      previous.end = boundary - 1;
    }
    items.at(-1)!.end = to;
  }
  fit(parents, first, last);
  for (const h of parents) fit(children.get(h.id)!, h.start, h.end);
  const error = validatePassages(headings, first, last);
  if (error) throw integrity(surah, error);
  return { first, last, revision, headings };
}

export async function editPassages(surah: number) {
  return outline(surah, await rows(readHeadings, [surah]));
}

function applyDraft(current: PassageOutline, changes: unknown) {
  const { revision, headings, removed = [] } = (changes ?? {}) as Partial<PassageOutline> & {removed?: string[]};
  if (!Array.isArray(headings) || !Array.isArray(removed) || !revision)
    throw new HttpError(400, "Supply the complete passage outline.");
  if (revision !== current.revision) throw conflict();
  const error = validatePassages(headings, current.first, current.last);
  if (error) throw new HttpError(400, error);
  const remaining = new Set(current.headings.map(row => row.id));
  for (const { id } of headings) {
    if (!id.startsWith("new-") && !remaining.delete(id))
      throw new HttpError(400, "A heading does not belong to this surah.");
  }
  if (removed.length !== remaining.size || removed.some(id => !remaining.delete(id)))
    throw new HttpError(400, "Confirm every removed heading before saving.");
  current.headings = headings;
  return removed;
}

type Field = { field: "title" | "title_en" | "intro" | "intro_en"; original: string | null; value: string };
type Inline = { id: string; fields: Field[]; revision?: string };
type Chapter = { surah: number; records: RowDataPacket[]; draft: PassageOutline; inline?: Inline };

// Lock the inverse links before changing or removing a heading. A distant
// ayah can point here even when neither its h1 nor its num is in the draft.
// A wrong h1 on a local reference is repairable by verifyVerses below.
async function checkLinkedVerses(conn: PoolConnection, chapters: Chapter[]) {
  const ids = chapters.flatMap(c => c.records.map(h => h.id));
  const refs = chapters.flatMap(({ surah, draft }) =>
    Array.from({ length: draft.last - draft.first + 1 }, (_, i) => surah + ":" + (draft.first + i)));
  const [[outside]] = await conn.query<RowDataPacket[]>(`SELECT tocId FROM hadiths WHERE tocId IN (?)
    AND (bookId IS NULL OR bookId<>0 OR num IS NULL OR num NOT IN (?)) LIMIT 1 FOR UPDATE`, [ids, refs]);
  if (outside) {
    const target = chapters.find(c => c.records.some(h => h.id === outside.tocId));
    throw integrity(target?.surah ?? chapters[0].surah, "A passage has a verse outside its surah.");
  }
}

async function removeHeadings(conn: PoolConnection, chapter: Chapter, removed: string[]) {
  if (!removed.length) return;
  const [attached] = await conn.query<RowDataPacket[]>(`SELECT hadithId FROM hadiths_comments WHERE type='toc' AND hadithId IN (?)
    UNION ALL SELECT hadithId FROM hadiths_likes WHERE type='toc' AND hadithId IN (?)
    UNION ALL SELECT toc_id FROM hdith_toc_sharh WHERE toc_id IN (?)
    UNION ALL SELECT toc_id FROM hadith_canonical_assignments WHERE toc_id IN (?)
    UNION ALL SELECT t.id FROM toc t JOIN books b ON b.id=t.bookId WHERE t.id IN (?) AND ${editionNote} IS NOT NULL
    LIMIT 1`, [removed, removed, removed, removed, removed]);
  if (attached.length || chapter.records.some(h => removed.includes(String(h.id)) && (h.intro || h.intro_en)))
    throw new HttpError(409, "A removed heading has attached content or activity. Keep it and adjust its range.");
  await conn.query("DELETE FROM toc WHERE bookId=0 AND h1=? AND level IN (2,3) AND quran_subdivision IS NULL AND id IN (?)",
    [chapter.surah, removed]);
}

// Reuse existing ordinal slots. H2/H3 numbers are derived from order, and
// retained IDs keep introductions, discussions and bookmarks attached.
function numberedRows(chapters: Chapter[]) {
  let ordinal = 0;
  return chapters.flatMap(({ surah, records, draft, inline }) => {
    const original = new Map(records.map(row => [String(row.id), row]));
    const chapter = required(records.find(row => row.level === 1));
    const parents = records.filter(row => row.level === 2);
    const slots = parents.map(row => row.ordinal);
    const needed = draft.headings.filter(h => h.level === 2).length;
    for (let n = chapter.ordinal + 1; slots.length < needed; n++)
      if (!slots.includes(n)) slots.push(n);
    slots.sort((a, b) => a - b);
    let h2 = 0, h3 = 0;
    let sameParent = false;
    ordinal = Math.max(ordinal + 1, chapter.ordinal);
    const chapterHeading = { ...passageHeading(chapter), level: 1, start: draft.first, end: draft.last };
    return [chapterHeading, ...draft.headings].map(h => {
      const old = original.get(h.id);
      if (h.level === 2) {
        ordinal = Math.max(ordinal + 1, slots[h2]);
        sameParent = old?.id === parents[h2]?.id && old?.ordinal === ordinal;
        h2++;
        h3 = 0;
      }
      if (h.level === 3) h3++;
      const keepOrdinal = h.level === 3 && sameParent && old?.level === 3 && Number(old.h2) === h2 && Number(old.h3) === h3;
      const opening = h.level === 1 && surah === 1 && Number(old?.start0) === 1.001;
      const expected = {
        id: old?.id ?? null, bookId: 0, ordinal: keepOrdinal ? old.ordinal : ordinal, level: h.level,
        h1: surah, h2: h2 || null, h3: h3 || null,
        title: h.title || null, title_en: h.title_en || null, intro: old?.intro ?? null, intro_en: old?.intro_en ?? null,
        start: surah + ":" + h.start, end: surah + ":" + h.end, start0: opening ? 1.001 : (surah * 1000 + h.start) / 1000,
        end0: (surah * 1000 + h.end) / 1000, count: h.end - h.start + 1, surah_ayahs: h.level === 1 ? draft.last : null,
      };
      if (inline?.id === h.id)
        for (const { field, value } of inline.fields) if (field === "intro" || field === "intro_en") expected[field] = value;
      return expected;
    });
  });
}

type Numbered = ReturnType<typeof numberedRows>[number];
function matches(row: RowDataPacket, expected: Numbered) {
  return (Object.keys(expected) as (keyof Numbered)[]).every(key => {
    if (key === "bookId" || key === "id" && expected.id == null) return true;
    return typeof expected[key] === "number" ? row[key] != null && Number(row[key]) === expected[key] : row[key] === expected[key];
  });
}

async function storeHeadings(conn: PoolConnection, chapters: Chapter[], uid: string) {
  const expected = numberedRows(chapters);
  const original = new Map(chapters.flatMap(c => c.records).map(row => [row.id, row]));
  const writes = expected.filter(h => !h.id || !matches(original.get(h.id)!, h));
  if (writes.length) {
    const last = expected.at(-1)!;
    const [[next]] = await conn.query<RowDataPacket[]>(
      "SELECT ordinal FROM toc WHERE bookId=0 AND h1=? AND level=1 AND quran_subdivision IS NULL FOR UPDATE", [last.h1 + 1]);
    if (next && next.ordinal <= last.ordinal)
      await conn.query("UPDATE toc SET ordinal=ordinal+? WHERE bookId=0 AND h1>? AND quran_subdivision IS NULL",
        [last.ordinal + 1 - next.ordinal, last.h1]);
    const fields = Object.keys(writes[0]);
    const assignments = fields.slice(2).map(field => `\`${field}\`=incoming.\`${field}\``).join(",");
    await conn.query(`INSERT INTO toc (\`${fields.join("\`,\`")}\`,lastmod_user,lastfixed)
      VALUES ? AS incoming ON DUPLICATE KEY UPDATE ${assignments},lastmod_user=incoming.lastmod_user,lastfixed=NOW()`,
      [writes.map(row => [...Object.values(row), uid, new Date()])]);
  }
  const surahs = chapters.map(c => c.surah);
  const [stored] = await conn.query<RowDataPacket[]>(readHeadings + " FOR UPDATE", [surahs]);
  for (const surah of surahs) {
    const error = validateStoredPassages(stored.filter(row => Number(row.h1) === surah), surah);
    if (error) throw integrity(surah, error);
  }
  if (stored.length !== expected.length || !expected.every((h, i) => matches(stored[i], h)))
    throw integrity(surahs[0], "Saved headings do not match the proposed order.");
  return stored;
}

// The authored verse reference is the identity. Repair its derived numbers and
// links only. Missing or duplicate source text must never be silently filled in.
async function verifyVerses(conn: PoolConnection, surahs: number[], stored: RowDataPacket[]) {
  const sections = stored.filter(h => h.level === 2);
  const refs = new Map<string, { surah: number; ayah: number; ordinal: number; tocId: number; h2: number }>();
  for (const section of sections) {
    const surah = Number(section.h1), { start, end } = passageHeading(section);
    for (let ayah = start; ayah <= end; ayah++)
      refs.set(surah + ":" + ayah, { surah, ayah, ordinal: passageOrdinal(surah, ayah), tocId: section.id, h2: Number(section.h2) });
  }
  const byId = new Map<number, string>();
  const drift = async () => {
    const [verses] = await conn.query<RowDataPacket[]>(`SELECT id,num,num0,numInChapter,h1,h2,h3,tocId,ordinal
      FROM hadiths WHERE bookId=0 AND (h1 IN (?) OR num IN (?)) FOR UPDATE`, [surahs, [...refs.keys()]]);
    if (verses.length !== refs.size || new Set(verses.map(v => v.num)).size !== refs.size)
      throw integrity(surahs[0], "Missing or repeated source ayat.");
    return verses.flatMap(v => {
      byId.set(v.id, v.num);
      const ref = refs.get(v.num);
      if (!ref) throw integrity(surahs[0], "Unexpected source ayah " + v.num + ".");
      const { surah, ayah, ordinal, tocId, h2 } = ref;
      if (Number(v.h1) === surah && Number(v.h2) === h2 && v.h3 == null && v.tocId === tocId &&
          v.numInChapter != null && Number(v.numInChapter) === ayah && v.ordinal === ordinal &&
          Number(v.num0) === (surah * 1000 + ayah) / 1000) return [];
      return [{ id: v.id, moved: v.tocId !== tocId, ...ref }];
    });
  };
  const repairs = await drift();
  if (!repairs.length) return;
  const targets = [...new Set(repairs.filter(r => r.moved).map(r => r.tocId))];
  if (targets.length) {
    // hadiths_BEFORE_UPDATE uses MIN(ordinal) at the destination *before*
    // relinking and looks up that ordinal across ALL books. Isolate every
    // moving verse and one stationary member per destination until the last
    // move. Their negative primary keys cannot match another book's ordinal.
    const [occupied] = await conn.query<RowDataPacket[]>("SELECT id FROM hadiths WHERE ordinal<0 LIMIT 1 FOR UPDATE");
    if (occupied.length) throw integrity(surahs[0], "Temporary verse positions are occupied.");
    const [members] = await conn.query<RowDataPacket[]>(
      "SELECT id,tocId FROM hadiths WHERE tocId IN (?) ORDER BY id FOR UPDATE", [targets]);
    const parked = new Set(repairs.map(r => r.id));
    const anchored = new Set<number>();
    for (const member of members) {
      if (!byId.has(member.id)) throw integrity(surahs[0], "A passage has a verse outside its surah.");
      if (parked.has(member.id) || anchored.has(member.tocId)) continue;
      const expected = refs.get(byId.get(member.id)!)!;
      repairs.push({ id: member.id, moved: false, ...expected });
      parked.add(member.id);
      anchored.add(member.tocId);
    }
    await conn.query("UPDATE hadiths SET ordinal=-id WHERE bookId=0 AND id IN (?)", [[...parked]]);
    const [staged] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM hadiths WHERE ordinal<0 AND ordinal=-id AND bookId=0 FOR UPDATE");
    if (staged.length !== parked.size || staged.some(row => !parked.has(row.id)))
      throw integrity(surahs[0], "Could not isolate moving verses before relinking.");
  }
  const data = JSON.stringify(repairs);
  await conn.execute(`UPDATE hadiths h JOIN JSON_TABLE(?, '$[*]' COLUMNS(
      id INT PATH '$.id', surah INT PATH '$.surah', ayah INT PATH '$.ayah', ordinal INT PATH '$.ordinal',
      tocId INT PATH '$.tocId', h2 INT PATH '$.h2')) r ON r.id=h.id
    SET h.h1=r.surah,h.numInChapter=r.ayah,h.num0=r.surah+r.ayah/1000,
      h.ordinal=IF(?,h.ordinal,r.ordinal),h.h2=r.h2,h.h3=NULL,h.tocId=r.tocId WHERE h.bookId=0`, [data, targets.length > 0]);
  if (targets.length) {
    await conn.execute(`UPDATE hadiths h JOIN JSON_TABLE(?, '$[*]' COLUMNS(
      id INT PATH '$.id', ordinal INT PATH '$.ordinal')) r ON r.id=h.id
      SET h.ordinal=r.ordinal WHERE h.bookId=0`, [data]);
    // Restore the proposal after the trigger has written provisional starts
    // and counts. Verify the entire persisted outline again, including IDs.
    const authoritative = sections.filter(h => targets.includes(h.id))
      .map(({id, start, start0, count}) => ({id, start, start0, count}));
    await conn.execute(`UPDATE toc t JOIN JSON_TABLE(?, '$[*]' COLUMNS(
      id INT PATH '$.id', ref VARCHAR(16) PATH '$.start', sortRef DECIMAL(8,3) PATH '$.start0', total INT PATH '$.count'
      )) r ON r.id=t.id SET t.start=r.ref,t.start0=r.sortRef,t.count=r.total
      WHERE t.bookId=0 AND t.level=2 AND t.quran_subdivision IS NULL`, [JSON.stringify(authoritative)]);
    const [checked] = await conn.query<RowDataPacket[]>(readHeadings + " FOR UPDATE", [surahs]);
    if (JSON.stringify(checked) !== JSON.stringify(stored))
      throw integrity(surahs[0], "Heading changes detected after relinking.");
  }
  if ((await drift()).length) throw integrity(surahs[0], "Verse links are inconsistent after repair.");
}

export async function writePassages(conn: PoolConnection, surah: number, changes: unknown, uid: string, inline?: Inline) {
  const surahs = [surah - 1, surah, surah + 1].filter(s => s >= 1 && s <= 114);
  // Serialize overlapping neighborhoods and any global ordinal shifts.
  const [[book]] = await conn.query<RowDataPacket[]>("SELECT id FROM books WHERE id=0 AND alias='quran' FOR UPDATE");
  required(book);
  const [records] = await conn.query<RowDataPacket[]>(readHeadings + " FOR UPDATE", [surahs]);
  const chapters: Chapter[] = surahs.map(s => {
    const group = records.filter(h => Number(h.h1) === s);
    return { surah: s, records: group, draft: outline(s, group) };
  });
  const chapter = required(chapters.find(c => c.surah === surah));
  let removed: string[] = [];
  if (inline) {
    if (inline.revision !== undefined && inline.revision !== chapter.draft.revision) throw conflict();
    chapter.inline = inline;
    const row = required(chapter.records.find(h => String(h.id) === inline.id && h.level !== 1));
    const heading = required(chapter.draft.headings.find(h => h.id === inline.id));
    for (const { field, original, value } of inline.fields) {
      if (row[field] !== original && row[field] !== value) throw conflict();
      if (field === "title" || field === "title_en") heading[field] = value;
    }
    const error = validatePassages(chapter.draft.headings, chapter.draft.first, chapter.draft.last);
    if (error) throw new HttpError(400, error);
  } else {
    removed = applyDraft(chapter.draft, changes);
  }
  await checkLinkedVerses(conn, chapters);
  await removeHeadings(conn, chapter, removed);
  const stored = await storeHeadings(conn, chapters, uid);
  await verifyVerses(conn, surahs, stored);
  if (await QuranMushaf.writeSectionMappings(conn, surahs) !== stored.filter(h => h.level === 2).length)
    throw integrity(surah, "A passage has no corresponding Mushaf page.");
  await conn.execute(`UPDATE books SET content_lastmod=${nextBookRevision} WHERE id=0`);
  const scope = emptyEditScope();
  scope.intro = records.map(h => String(h.id));
  return scope;
}

export async function savePassages(surah: number, changes: unknown, uid: string, inline?: Inline) {
  const { prepareEditIndex, queueEditIndex, publishCommittedEdit, scheduleEditIndex } = await import("../search/contentIndex.js");
  await Promise.all([prepareEditIndex(), QuranMushaf.ensureSectionTable()]);
  const conn = await pool.getConnection();
  let jobId: string;
  try {
    await conn.beginTransaction();
    const scope = await writePassages(conn, surah, changes, uid, inline);
    // Older workers must defer an unknown scope rather than acknowledge a
    // normal heading edit without checking the entire passage neighborhood.
    jobId = await queueEditIndex(conn, scope, {
      kind: "quranPassages", id: String(surah), refreshSubdivisions: true, reloadSurahs: true,
    });
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  const result = { saved: true, refreshPending: true, passageCheck: jobId };
  try {
    await publishCommittedEdit(jobId);
    return { ...result, message: "Passages saved. Verifying the search index." };
  } catch (error) {
    logFailure("Quran passage refresh pending", error, { surah, jobId });
    return { ...result, warning: true, message: "Passages saved. Reader refresh and index verification are pending." };
  } finally {
    scheduleEditIndex(jobId);
  }
}

async function passageSurah(id: string) {
  const [heading] = await rows(`SELECT h1 FROM toc WHERE id=? AND bookId=0 AND h1 BETWEEN 1 AND 114
    AND level IN (2,3) AND quran_subdivision IS NULL`, [id]);
  return heading && Number(heading.h1);
}

export async function savePassageFields(id: string, fields: Field[], uid: string) {
  const surah = await passageSurah(id);
  if (surah) return savePassages(surah, undefined, uid, { id, fields });
}

export async function savePassageAction(id: string, op: "toc.surahReindex" | "toc.revise", uid: string) {
  const surah = await passageSurah(id);
  if (!surah && op === "toc.revise") return; // Other introductions use the generic editor.
  const draft = await editPassages(required(surah));
  if (op === "toc.surahReindex") return savePassages(surah, draft, uid);

  // Do not hold a DB transaction open across the model request. A moved or
  // retitled passage must invalidate the generated text even if its ID survived.
  const { default: revision } = await import("../reader/services/ContentRevision.js");
  const { source, fields } = await revision.prepare("toc", id);
  const saved = await savePassages(surah, undefined, uid, {
    id, revision: draft.revision,
    fields: (["intro", "intro_en"] as const).map(field => ({ field, original: source[field], value: fields[field] })),
  });
  return { ...saved, code: 200, value: "Revised", revised: fields, fields };
}
