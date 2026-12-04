import { pool } from "../../db.js";
import { prepareEditIndex, queueEditIndex, runEditIndex, publishBodyEdit } from "./contentIndex.js";
import { emptyEditScope } from "./editScope.js";

export async function refreshTranslationSearch(type: "hadith" | "tafsir", id: number) {
  await prepareEditIndex();
  const job = await queueEditIndex(pool, emptyEditScope(), {
    kind: type === "hadith" ? "item" : "commentary", id: String(id), structural: false, bodyOnly: true,
  });
  await publishBodyEdit(job, type === "hadith" ? "item" : "commentary", String(id));
  return runEditIndex(job);
}
