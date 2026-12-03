import createError from "http-errors";
import { editTransaction, type EditQueries } from "../../../editTransaction.js";

export function positiveHadithId(value: unknown) {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) throw createError(400, "Invalid hadith ID");
  return Number(value);
}
function remove(value: unknown) {
  const id = positiveHadithId(value);
  return editTransaction(query => removeInTransaction(query, id));
}

async function removeInTransaction(query: EditQueries, id: number) {
  const [hadith] = await query.rows(`SELECT h.*, b.alias, b.type, b.virtual FROM hadiths h
    JOIN books b ON b.id=h.bookId WHERE h.id=? FOR UPDATE`, [id]);
  if (!hadith) throw createError(404, 'Hadith not found');
  if (hadith.alias === 'quran' || Number(hadith.bookId) === 0 || Number(hadith.virtual) === 1 || (hadith.type && hadith.type !== 'hadith'))
    throw createError(400, 'Only original hadith records can be deleted here');
  const references = await query.rows('SELECT id FROM hadiths_virtual WHERE hadithId=? LIMIT 1 FOR UPDATE', [id]);
  if (references.length)
    throw createError(409, 'Remove the virtual-book entries referencing this hadith before deleting it');
  // Outgoing links and owned metadata are removed by foreign-key cascades.
  await query.write('DELETE FROM hadiths_sim WHERE hadithId2=?', [id]);
  await query.write('DELETE FROM hadiths_sim_candidates WHERE hadithId2=?', [id]);
  await query.write('DELETE FROM hadiths WHERE id=?', [id]);
  return hadith;
}

export default { remove, removeInTransaction };
