import { pool } from "../../db.js";
import { prepareEditIndex, queueEditIndex, runEditIndex, publishCommittedEdit } from "./contentIndex.js";
import { emptyEditScope } from "./editScope.js";

export async function refreshTranslationSearch(type: "hadith" | "tafsir", id: number) {
  await prepareEditIndex();
  const job = await queueEditIndex(pool, emptyEditScope(), {
    kind: type === "hadith" ? "item" : "commentary", id: String(id), structural: false, bodyOnly: true,
  });
  await publishCommittedEdit(job);
  return runEditIndex(job);
}
