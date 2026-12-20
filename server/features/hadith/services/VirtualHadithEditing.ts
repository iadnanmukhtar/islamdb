import HadithDeletion, { positiveHadithId } from "./HadithDeletion.js";
import createError from "http-errors";
import { editTransaction, type EditQueries } from "../../../editTransaction.js";
import { hasDatabaseCode } from "../../../dbErrors.js";
import Arabic from "../../reader/services/Arabic.js";
import { virtualNumberPattern } from "../virtualReport.js";

// Use the same book lock for inserts and renumbering, so two editors cannot
// allocate the same reader address between the availability check and write.
async function lockBook(query: EditQueries, virtualId: number) {
  const [book] = await query.rows('SELECT b.id,b.alias,b.virtual FROM books b WHERE b.id=(SELECT bookId FROM hadiths_virtual WHERE id=?) FOR UPDATE', [virtualId]);
  if (!book || Number(book.virtual) !== 1) throw createError(404, 'Virtual hadith not found');
  return book;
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

async function editNumber(id: unknown, field: 'num' | 'num0', value: unknown, userId: string) {
  const virtualId = positiveHadithId(id);
  if (typeof value !== 'string' && typeof value !== 'number')
    throw createError(400, 'Enter a collection number.');
  const number = field === 'num' ? referenceNumber(value).num : Arabic.toLatinDigits(value).trim();
  if (field === 'num0' && (!number || !Number.isFinite(Number(number))))
    throw createError(400, 'Enter a numeric sort number.');
  return editTransaction(async query => {
    const book = await lockBook(query, virtualId);
    const [current] = await query.rows('SELECT hadithId FROM hadiths_virtual WHERE bookId=? AND id=? FOR UPDATE', [book.id, virtualId]);
    if (!current) throw createError(404, 'Virtual hadith not found');
    if (field === 'num') {
      const [conflict] = await query.rows('SELECT id FROM hadiths_virtual WHERE bookId=? AND num=? AND id<>? LIMIT 1 FOR UPDATE', [book.id, number, virtualId]);
      if (conflict) throw createError(409, 'This reference is already in use in this collection.');
    }
    const [source] = current.hadithId ? await query.rows('SELECT id,books FROM hadiths WHERE id=? FOR UPDATE', [current.hadithId]) : [];
    await query.write('UPDATE hadiths_virtual SET lastmod_user=?,lastfixed=NOW(),??=? WHERE id=?', [userId, field, number, virtualId]);
    // Number edits do not change membership, even if a legacy trigger rewrites it.
    if (source) await query.write('UPDATE hadiths SET books=? WHERE id=? AND NOT (books <=> ?)', [source.books, source.id, source.books]);
    return { id: virtualId, bookId: book.id, alias: book.alias, hadithIds: source ? [source.id] : [] };
  });
}

async function selectHadith(virtual: unknown, target: unknown, action: string, userId: string, original?: unknown) {
  const virtualId = positiveHadithId(virtual);
  const targetId = positiveHadithId(target);
  const deletePlaceholder = action === 'replace_delete';
  const expectedOriginalId = deletePlaceholder ? positiveHadithId(original) : 0;
  if (!['add_selected', 'replace_selected', 'replace_delete'].includes(action)) throw createError(400, 'Invalid virtual hadith action');
  return editTransaction(async query => {
    const book = await lockBook(query, virtualId);
    const rows = await query.rows('SELECT id,tocId,ordinal,numInChapter,num,num0,hadithId,h1,h2 FROM hadiths_virtual WHERE bookId=? ORDER BY ordinal,id FOR UPDATE', [book.id]);
    const current = rows.find(row => row.id === virtualId);
    if (!current) throw createError(404, 'Virtual hadith not found');
    const [target] = await query.rows('SELECT h.id,h.num,b.alias,b.virtual,b.type FROM hadiths h JOIN books b ON b.id=h.bookId WHERE h.id=?', [targetId]);
    if (!target || target.alias === 'quran' || Number(target.virtual) === 1 || target.type !== 'hadith')
      throw createError(400, 'Select an original hadith');
    if (action !== 'add_selected' && current.hadithId === targetId) throw createError(409, 'This hadith is already selected');
    const affectedIds = [...new Set([targetId, current.hadithId, ...(action === 'add_selected' ? rows.filter(r => r.ordinal > current.ordinal).map(r => r.hadithId) : [])].filter(Boolean))].sort((a,b) => a-b);
    // Legacy virtual-row triggers overwrite books; preserve unrelated memberships.
    const originals = await query.rows('SELECT id,books FROM hadiths WHERE id IN (?) ORDER BY id FOR UPDATE', [affectedIds]);
    const ref = `${target.alias}:${target.num}`;
    let id = virtualId;
    let deleted;
    if (deletePlaceholder) {
      if (current.hadithId !== expectedOriginalId)
        throw createError(409, 'This entry changed. Reload it before replacing its placeholder.');
      if (!originals.some(row => row.id === targetId)) throw createError(409, 'The replacement is no longer available.');
      const [source] = await query.rows('SELECT h.num,b.alias FROM hadiths h JOIN books b ON b.id=h.bookId WHERE h.id=?', [expectedOriginalId]);
      if (source?.alias !== 'misc' || !source.num.startsWith(book.alias + '-') || target.alias === 'misc')
        throw createError(400, 'Choose a source hadith to replace this book’s Misc placeholder.');
      const shared = await query.rows('SELECT id FROM hadiths_virtual WHERE hadithId=? AND id<>? LIMIT 1 FOR UPDATE', [expectedOriginalId, virtualId]);
      if (shared.length) throw createError(409, 'Another virtual entry uses this placeholder. Use Replace to keep it.');
    }
    if (action !== 'add_selected') {
      await query.write('UPDATE hadiths_virtual SET hadithId=?,ref_num=?,bookActual=?,lastfixed=NOW(),lastmod_user=? WHERE id=?', [targetId, ref, target.alias, userId, virtualId]);
    } else {
      const num = nextVirtualNumber(current.num, new Set(rows.map(r => String(r.num).toLowerCase())));
      await query.write('UPDATE hadiths_virtual SET ordinal=ordinal+1, numInChapter=CASE WHEN tocId <=> ? THEN numInChapter+1 ELSE numInChapter END WHERE bookId=? AND ordinal>?', [current.tocId, book.id, current.ordinal]);
      const inserted = await query.write('INSERT INTO hadiths_virtual (bookId,tocId,ordinal,numInChapter,num,num0,hadithId,ref_num,bookActual,lastfixed,lastmod_user) VALUES (?,?,?,?,?,?,?,?,?,NOW(),?)', [book.id,current.tocId,Number(current.ordinal)+1,Number(current.numInChapter)+1,num,current.num0,targetId,ref,target.alias,userId]);
      id = inserted.insertId;
      if (current.tocId) await query.write(`UPDATE toc SET count=COALESCE(count,0)+1 WHERE bookId=? AND
        (id=? OR (level=1 AND h1 <=> ?) OR (level=2 AND h1 <=> ? AND h2 <=> ?))`,
        [book.id,current.tocId,current.h1,current.h1,current.h2]);
    }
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
    if (current.tocId) await query.write(`UPDATE toc SET count=GREATEST(COALESCE(count,0)-1,0) WHERE bookId=? AND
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
export default { selectHadith, editNumber, remove };
