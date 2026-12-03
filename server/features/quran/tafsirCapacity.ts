import { settings } from "../../../scripts/config.js";
import { queryRequest } from "../../slowQuery.js";

// Admission belongs immediately before a MySQL read. A page can perform
// multiple independent queries or finish entirely from SQLite and Meilisearch.
const limit = Math.max(1, Math.floor(settings.mysql.connectionLimit / 2));
const waiting = new Set<() => void>();
let active = 0;

export async function runReaderQuery<T>(query: () => Promise<T>): Promise<T> {
  if (!queryRequest.getStore()?.tafsirRead) return query();
  if (active < limit) {
    active++;
  } else {
    const busy = () => Object.assign(new Error("Tafsir MySQL read queue full"), {status:503});
    if (waiting.size >= limit * 4) throw busy();
    await new Promise<void>((resolve, reject) => {
      const resume = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        waiting.delete(resume);
        reject(busy());
      }, 3000);
      waiting.add(resume);
    });
  }
  try {
    return await query();
  } finally {
    const next = waiting.values().next().value;
    if (next) {
      waiting.delete(next);
      next();
    } else {
      active--;
    }
  }
}
