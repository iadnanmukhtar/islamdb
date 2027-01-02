import HadithDeletion, { positiveHadithId } from "./HadithDeletion.js";
import createError from "http-errors";
import { editTransaction, type EditQueries } from "../../../editTransaction.js";
import { hasDatabaseCode } from "../../../dbErrors.js";
import Arabic from "../../reader/services/Arabic.js";
import { contains } from "../../library/services/BookTocEditing.js";
import type { RowDataPacket } from "mysql2";
import { entryTable } from "../entries.js";
import { virtualNumberPattern } from "../virtualReport.js";

// Use the same book lock for inserts and renumbering, so two editors cannot
// allocate the same reader address between the availability check and write.
async function lockBook(query: EditQueries, virtualId: number, physical = false) {
  const [book] = await query.rows(`SELECT b.id,b.alias,b.virtual FROM books b WHERE b.type='hadith' AND b.id=(SELECT bookId FROM ${physical ? "hadiths" : "hadiths_virtual"} WHERE id=?) FOR UPDATE`, [virtualId]);
  if (!book || (physical && Number(book.virtual))) throw createError(404, 'Virtual hadith not found');
  return book;
}

// A linked entry can become the first or last address of a physical heading.
// Recalculate its ancestors from both tables, including after the final unlink.
async function refreshMixedHeadings(query: EditQueries, bookId: number, tocId: number) {
  if (!tocId) return;
  type Position = RowDataPacket & {h1:number; h2:number | null; h3:number | null};
  const [leaf] = await query.rows<Position>('SELECT h1,h2,h3 FROM toc WHERE bookId=? AND id=?', [bookId,tocId]);
  if (!leaf) return;
  const headings = await query.rows<Position & {level:number}>(
    'SELECT id,level,h1,h2,h3 FROM toc WHERE bookId=? AND h1 <=> ? AND (level<4 OR id=?)',
    [bookId,leaf.h1,tocId]);
  const table = entryTable({id:bookId, mixed:true});
  const entries = await query.rows<Position>(`SELECT tocId,h1,h2,h3,num,num0 FROM ${table} e WHERE h1 <=> ? ORDER BY ordinal,id`, [leaf.h1]);
  for (const heading of headings) {
    if (heading.id !== tocId && !contains(heading,leaf)) continue;
    const members = entries.filter(row => row.tocId === heading.id || contains(heading,row));
    const first = members[0], last = members.at(-1);
    await query.write('UPDATE toc SET count=?,start=?,start0=?,`end`=?,end0=? WHERE id=?',
      [members.length,first?.num ?? null,first?.num0 ?? null,last?.num ?? null,last?.num0 ?? null,heading.id]);
  }
}

const maxNumberLength = 15; // hadiths_virtual.num

function referenceNumber(input: string | number) {
  const num = Arabic.toLatinDigits(input).trim().toLowerCase();
  const parts = virtualNumberPattern.exec(num);
  if (!parts || num.length > maxNumberLength)
    throw createError(400, 'Use a number, a lettered variant or a numbered part, such as 134, 134a or 1-2.');
  return { num, base: parts[1], suffix: parts[2] ?? '' };
}

function nextLetters(letters: string): string {
  // Increment the last non-z letter, carrying z to a (z → aa, az → ba).
  if (!letters) return 'a';
  const prefix = letters.slice(0, -1);
  return letters.endsWith('z')
    ? nextLetters(prefix) + 'a'
    : prefix + String.fromCharCode(letters.charCodeAt(letters.length - 1) + 1);
}

// Keep existing addresses stable. The numeric sort key is independent of the
// printed reference, particularly in editions that repeat printed numbers.
export function nextVirtualNumber(current: string, used: ReadonlySet<string>) {
  const { base, suffix } = referenceNumber(current);
  const numbered = suffix.startsWith('-') || (!suffix && used.has(base + '-2'));
  let next = suffix;
  for (;;) {
    next = numbered ? '-' + (Number(next.slice(1) || '1') + 1) : nextLetters(next);
    const candidate = base + next;
    if (candidate.length > maxNumberLength) throw createError(409, 'No available reference after this hadith');
    if (!used.has(candidate)) return candidate;
  }
}

export async function restoreMembership(query: EditQueries, source: RowDataPacket) {
  await query.write('UPDATE hadiths SET books=? WHERE id=? AND NOT (books <=> ?)', [source.books,source.id,source.books]);
}

async function editSourceNumber(value: unknown, number: unknown, userId: string) {
  const id = positiveHadithId(value);
  if (typeof number !== "string" || !number.trim() || number.trim().length > 45)
    throw createError(400, "Enter a reference number.");
  const num = number.trim();
  return editTransaction(async query => {
    const [book] = await query.rows('SELECT id,alias FROM books WHERE id=(SELECT bookId FROM hadiths WHERE id=?) FOR UPDATE', [id]);
    if (!book) throw createError(404, 'Hadith not found');
    const [link] = await query.rows('SELECT id FROM hadiths_virtual WHERE bookId=? AND num=? LIMIT 1 FOR UPDATE', [book.id, num]);
    if (link) throw createError(409, 'This reference is already in use in this collection.');
    const [sibling] = await query.rows('SELECT id FROM hadiths WHERE bookId=? AND num=? AND id<>? LIMIT 1 FOR UPDATE',[book.id,num,id]);
    if (sibling) throw createError(409, 'This reference is already in use in this collection.');
    const [source] = await query.rows('SELECT id,books FROM hadiths WHERE id=? FOR UPDATE',[id]);
    await query.write('UPDATE hadiths SET lastmod_user=?,lastfixed=NOW(),num=? WHERE id=? AND bookId=?', [userId,num,id,book.id]);
    // The legacy trigger resolves ref_num on every later placement edit.
    // Keep that reference in sync when its source changes number.
    const updated = await query.write('UPDATE hadiths_virtual SET ref_num=? WHERE hadithId=?',[book.alias+':'+num,id]);
    if (updated.affectedRows) await restoreMembership(query,source);
    const [entry] = await query.rows('SELECT tocId FROM hadiths WHERE id=? AND EXISTS(SELECT 1 FROM hadiths_virtual WHERE bookId=?)', [id,book.id]);
    if (entry) await refreshMixedHeadings(query, book.id, entry.tocId);
  });
}

async function editNumber(id: unknown, field: 'num' | 'num0', value: unknown, userId: string) {
  const virtualId = positiveHadithId(id);
  if (typeof value !== 'string' && typeof value !== 'number')
    throw createError(400, 'Enter a collection number.');
  const number = field === 'num' ? referenceNumber(value).num : Arabic.toLatinDigits(value).trim();
  if (field === 'num0' && (!number || !Number.isFinite(Number(number))))
    throw createError(400, 'Enter a numeric sort number.');
  return editTransaction(async query => {
    const book = await lockBook(query, virtualId);
    const [current] = await query.rows('SELECT hadithId,tocId FROM hadiths_virtual WHERE bookId=? AND id=? FOR UPDATE', [book.id, virtualId]);
    if (!current) throw createError(404, 'Virtual hadith not found');
    if (field === 'num') {
      const [conflict] = await query.rows('SELECT id FROM hadiths_virtual WHERE bookId=? AND num=? AND id<>? LIMIT 1 FOR UPDATE', [book.id, number, virtualId]);
      if (conflict || (!book.virtual && (await query.rows('SELECT id FROM hadiths WHERE bookId=? AND num=? LIMIT 1 FOR UPDATE', [book.id,number])).length)) throw createError(409, 'This reference is already in use in this collection.');
    }
    const [source] = current.hadithId ? await query.rows('SELECT id,books FROM hadiths WHERE id=? FOR UPDATE', [current.hadithId]) : [];
    await query.write('UPDATE hadiths_virtual SET lastmod_user=?,lastfixed=NOW(),??=? WHERE id=?', [userId, field, number, virtualId]);
    if (!book.virtual) await refreshMixedHeadings(query, book.id, current.tocId);
    // Number edits do not change membership, even if a legacy trigger rewrites it.
    if (source) await restoreMembership(query,source);
    return { id: virtualId, bookId: book.id, alias: book.alias, hadithIds: source ? [source.id] : [] };
  });
}

async function lockEntries(query: EditQueries, book: RowDataPacket, virtualId: number, physical: boolean, inserting: boolean) {
    const rows = await query.rows('SELECT id,tocId,ordinal,numInChapter,num,num0,hadithId,h1,h2 FROM hadiths_virtual WHERE bookId=? ORDER BY ordinal,id FOR UPDATE', [book.id]);
    const native = !book.virtual && inserting
      ? await query.rows('SELECT id,tocId,ordinal,numInChapter,num,num0,h1,h2 FROM hadiths WHERE bookId=? ORDER BY ordinal,id FOR UPDATE', [book.id]) : [];
    const current = (physical ? native : rows).find(row => row.id === virtualId);
    if (!current) throw createError(404, 'Entry not found');
    return { rows,native,current };
}

async function makeRoom(query: EditQueries, book: RowDataPacket, {rows,native,current}: Awaited<ReturnType<typeof lockEntries>>) {
  if (current.ordinal == null) throw createError(409, 'This entry needs a reading position before insertion.');
  const num = nextVirtualNumber(current.num, new Set([...rows,...native].map(r => String(r.num).toLowerCase())));
  for (const table of book.virtual ? ['hadiths_virtual'] : ['hadiths','hadiths_virtual']) {
    const chapter = book.virtual ? 'tocId' : 'h1';
    await query.write(`UPDATE ${table} SET ordinal=ordinal+1, numInChapter=CASE WHEN ${chapter} <=> ? THEN numInChapter+1 ELSE numInChapter END WHERE bookId=? AND ordinal>? ORDER BY ordinal DESC`, [current[chapter], book.id, current.ordinal]);
  }
  return [book.id,current.tocId,Number(current.ordinal)+1,Number(current.numInChapter)+1,num,current.num0] as const;
}

// The caller saves the bilingual fields, notes and durable index job in this
// same transaction. Cancelling a draft never creates a placeholder.
export async function insertOriginal(query: EditQueries, anchor: string, physical: boolean, userId: string) {
  const anchorId = positiveHadithId(anchor);
  const book = await lockBook(query,anchorId,physical);
  if (Number(book.virtual)) throw createError(400,'Original hadiths require a physical book.');
  const entries = await lockEntries(query,book,anchorId,physical,true);
  const {rows,current} = entries;
  const shifted = [...new Set(rows.filter(row => row.ordinal > current.ordinal && row.hadithId).map(row => row.hadithId))];
  const originals = shifted.length ? await query.rows('SELECT id,books FROM hadiths WHERE id IN (?) ORDER BY id FOR UPDATE',[shifted]) : [];
  const position = await makeRoom(query,book,entries);
  const inserted = await query.write('INSERT INTO hadiths (bookId,tocId,ordinal,numInChapter,num,num0,lastfixed,lastmod_user) VALUES (?,?,?,?,?,?,NOW(),?)',[...position,userId]);
  for (const source of originals) await restoreMembership(query,source);
  await refreshMixedHeadings(query,book.id,current.tocId);
  return {id:String(inserted.insertId),number:position[4],alias:book.alias};
}

async function selectHadith(virtual: unknown, target: unknown, action: string, userId: string, original?: unknown) {
  const virtualId = positiveHadithId(virtual);
  const targetId = positiveHadithId(target);
  const deletePlaceholder = action === 'replace_delete';
  const expectedOriginalId = deletePlaceholder ? positiveHadithId(original) : 0;
  const physical = action === 'add_after_item';
  if (physical) action = 'add_selected';
  if (!['add_selected', 'replace_selected', 'replace_delete'].includes(action)) throw createError(400, 'Invalid virtual hadith action');
  return editTransaction(async query => {
    const book = await lockBook(query, virtualId, physical);
    const {rows,native,current} = await lockEntries(query,book,virtualId,physical,action === 'add_selected');
    const [target] = await query.rows('SELECT h.id,h.num,h.bookId,b.alias,b.virtual,b.hidden,b.type FROM hadiths h JOIN books b ON b.id=h.bookId WHERE h.id=?', [targetId]);
    if (!target || Number(target.hidden) || target.bookId === book.id || target.alias === 'quran' || Number(target.virtual) === 1 || target.type !== 'hadith')
      throw createError(400, 'Select an original hadith');
    if (action !== 'add_selected' && current.hadithId === targetId) throw createError(409, 'This hadith is already selected');
    const affectedIds = [...new Set([targetId, current.hadithId, ...(action === 'add_selected' ? rows.filter(r => r.ordinal > current.ordinal).map(r => r.hadithId) : [])].filter(Boolean))].sort((a,b) => a-b);
    // Legacy virtual-row triggers overwrite books; preserve unrelated memberships.
    const originals = await query.rows('SELECT id,books FROM hadiths WHERE id IN (?) ORDER BY id FOR UPDATE', [affectedIds]);
    const ref = `${target.alias}:${target.num}`;
    if (!originals.some(row => row.id === targetId)) throw createError(409, 'The source is no longer available.');
    let id = virtualId;
    let deleted;
    if (deletePlaceholder) {
      if (current.hadithId !== expectedOriginalId)
        throw createError(409, 'This entry changed. Reload it before replacing its placeholder.');
      const [source] = await query.rows('SELECT h.num,b.alias FROM hadiths h JOIN books b ON b.id=h.bookId WHERE h.id=?', [expectedOriginalId]);
      if (source?.alias !== 'misc' || !source.num.startsWith(book.alias + '-') || target.alias === 'misc')
        throw createError(400, 'Choose a source hadith to replace this book’s Misc placeholder.');
      const shared = await query.rows('SELECT id FROM hadiths_virtual WHERE hadithId=? AND id<>? LIMIT 1 FOR UPDATE', [expectedOriginalId, virtualId]);
      if (shared.length) throw createError(409, 'Another virtual entry uses this placeholder. Use Replace to keep it.');
    }
    if (action !== 'add_selected') {
      await query.write('UPDATE hadiths_virtual SET hadithId=?,ref_num=?,bookActual=?,lastfixed=NOW(),lastmod_user=? WHERE id=?', [targetId, ref, target.alias, userId, virtualId]);
    } else {
      const position = await makeRoom(query,book,{rows,native,current});
      const inserted = await query.write('INSERT INTO hadiths_virtual (bookId,tocId,ordinal,numInChapter,num,num0,hadithId,ref_num,bookActual,lastfixed,lastmod_user) VALUES (?,?,?,?,?,?,?,?,?,NOW(),?)', [...position,targetId,ref,target.alias,userId]);
      id = inserted.insertId;
      if (!book.virtual) await refreshMixedHeadings(query,book.id,current.tocId);
      else if (current.tocId) await query.write(`UPDATE toc SET count=COALESCE(count,0)+1 WHERE bookId=? AND
        (id=? OR (level=1 AND h1 <=> ?) OR (level=2 AND h1 <=> ? AND h2 <=> ?))`,
        [book.id,current.tocId,current.h1,current.h1,current.h2]);
    }
    const [saved] = await query.rows('SELECT hadithId FROM hadiths_virtual WHERE id=?',[id]);
    if (saved?.hadithId !== targetId) throw createError(409, 'The source reference changed. Select the hadith again.');
    const linked = new Set((await query.rows('SELECT DISTINCT hadithId FROM hadiths_virtual WHERE bookId=? AND hadithId IN (?)', [book.id, affectedIds])).map(r => r.hadithId));
    const token = `{${book.alias}}`;
    // Ordinal shifts fire membership triggers. Read their result in one batch
    // so unchanged memberships cost no individual database round trips.
    const storedBooks = new Map((await query.rows('SELECT id,books FROM hadiths WHERE id IN (?)', [affectedIds]))
      .map(row => [row.id, row.books] as const));
    for (const original of originals) {
      let books = original.books || '';
      if (linked.has(original.id)) { if (!books.includes(token)) books += token; }
      else books = books.split(token).join('').trim();
      if (storedBooks.get(original.id) !== (books || null))
        await query.write('UPDATE hadiths SET books=? WHERE id=? AND NOT (books <=> ?)', [books || null,original.id,books || null]);
    }
    if (deletePlaceholder) {
      // The virtual-row trigger transfers linked notes. Move any additional
      // commentary owned directly by the placeholder, keeping its stable ID.
      await query.write('UPDATE hdith_hadith_sharh SET hadith_id=? WHERE hadith_id=?', [targetId, expectedOriginalId]);
      await query.write('UPDATE hadiths_sharh SET hadithId=? WHERE hadithId=?', [targetId, expectedOriginalId]);
      const grades = await query.rows('SELECT id FROM hadiths_grades WHERE hadithId=? AND NOT (gradeId <=> -1 AND graderId <=> -1 AND comment IS NULL) LIMIT 1 FOR UPDATE', [expectedOriginalId]);
      if (grades.length) throw createError(409, 'The placeholder has a grading. Use Replace to keep it.');
      const attached = await query.rows(`SELECT 1 FROM hadiths_commentary WHERE hadithId=?
        UNION ALL SELECT 1 FROM hadiths_comments WHERE hadithId=?
        UNION ALL SELECT 1 FROM hadiths_likes WHERE hadithId=? LIMIT 1`, [expectedOriginalId, expectedOriginalId, expectedOriginalId]);
      if (attached.length) throw createError(409, 'This placeholder has linked reader content. Use Replace to keep it.');
      await query.write('DELETE FROM hadiths_grades WHERE hadithId=?', [expectedOriginalId]);
      deleted = await HadithDeletion.removeInTransaction(query, expectedOriginalId);
      const bounds = await query.rows('SELECT num,num0 FROM hadiths WHERE tocId=? ORDER BY ordinal,id FOR UPDATE', [deleted.tocId]);
      await query.write('UPDATE toc SET count=?,start=?,start0=?,`end`=?,end0=? WHERE id=?',
        [bounds.length,bounds[0]?.num ?? null,bounds[0]?.num0 ?? null,bounds.at(-1)?.num ?? null,bounds.at(-1)?.num0 ?? null,deleted.tocId]);
    }
    if (deleted) return { id, bookId: book.id, alias: book.alias, deleted, hadithIds: [targetId] };
    return { id, bookId: book.id, alias: book.alias, hadithIds: [...new Set([current.hadithId,targetId].filter(Boolean))] };
  }).catch(error => {
    if (deletePlaceholder && hasDatabaseCode(error, 'ER_DUP_ENTRY'))
      throw createError(409, 'The replacement already has a conflicting commentary entry. Both records were preserved.');
    throw error;
  });
}
async function remove(virtual: unknown) {
  const virtualId = positiveHadithId(virtual);
  return editTransaction(async query => {
    const book = await lockBook(query, virtualId);
    const [current] = await query.rows('SELECT * FROM hadiths_virtual WHERE bookId=? AND id=? FOR UPDATE', [book.id, virtualId]);
    if (!current) throw createError(404, 'Virtual hadith not found');
    const [original] = await query.rows('SELECT id,books FROM hadiths WHERE id=? FOR UPDATE', [current.hadithId]);
    await query.write('DELETE FROM hadiths_virtual WHERE bookId=? AND id=?', [book.id, virtualId]);
    // Gaps in ordinal are valid. Keep every surviving row's stable order and
    // chapter position; pooled queries must never depend on session variables.
    if (!book.virtual) await refreshMixedHeadings(query,book.id,current.tocId);
    else if (current.tocId) await query.write(`UPDATE toc SET count=GREATEST(COALESCE(count,0)-1,0) WHERE bookId=? AND
      (id=? OR (level=1 AND h1 <=> ?) OR (level=2 AND h1 <=> ? AND h2 <=> ?))`,
      [book.id,current.tocId,current.h1,current.h1,current.h2]);
    const remaining = await query.rows('SELECT id FROM hadiths_virtual WHERE bookId=? AND hadithId=? LIMIT 1', [book.id,current.hadithId]);
    if (original) {
      const token = `{${book.alias}}`;
      const books = remaining.length ? original.books : (original.books || '').split(token).join('').trim() || null;
      await query.write('UPDATE hadiths SET books=? WHERE id=? AND NOT (books <=> ?)', [books,original.id,books]);
    }
    return { id: virtualId, bookId: book.id, alias: book.alias, hadithIds: [current.hadithId] };
  });
}
export default { selectHadith, editNumber, editSourceNumber, remove };
