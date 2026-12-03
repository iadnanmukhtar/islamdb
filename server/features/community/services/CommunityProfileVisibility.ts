import { hasDatabaseCode, type SchemaQuery } from "../../../dbErrors.js";
import error from "http-errors";

async function migrate(sql: SchemaQuery) {
  try { await sql("ALTER TABLE community_authors ADD COLUMN profile_visibility VARCHAR(7) NOT NULL DEFAULT 'public'"); }
  catch (err) { if (!hasDatabaseCode(err, 'ER_DUP_FIELDNAME')) throw err; }
}
function check(author: { profile_visibility?: string; uid: string } | null, user?: { uid: string } | null) {
  if (!user?.uid) throw error(401, 'Please sign in to view profiles.');
  if (!author || (author.profile_visibility === 'private' && author.uid !== user.uid)) throw error(404, 'This profile is unavailable.');
}
function value(input: unknown, current = 'public') {
  const visibility = input === undefined ? current : input;
  if (visibility !== 'public' && visibility !== 'private') throw error(400, 'Choose Public or Private for your profile.');
  return visibility;
}
export default {migrate,check,value};
