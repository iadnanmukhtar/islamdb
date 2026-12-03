import { hasDatabaseCode, type SchemaQuery } from "../../../dbErrors.js";

async function migrate(sql: SchemaQuery) {
  try { await sql('ALTER TABLE community_posts ADD COLUMN public_updated_at DATETIME(3) NULL'); }
  catch (error) { if (!hasDatabaseCode(error, 'ER_DUP_FIELDNAME')) throw error; }
  // Historical updated_at includes private drafts. Leave unknown revisions unset.
}
export default { migrate };
