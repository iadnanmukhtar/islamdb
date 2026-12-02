import { rows } from "../../db.js";
import { shared } from "../../shared.js";
import { indexName, normalize, searchClient, snippet, type Document } from "./searchService.js";

export async function hadithPicker(query: string, books: string[], grade: string, exclude: string) {
  const term = query.trim().slice(0, 300);
  if (term.startsWith("=") || (term ? term.length < 2 : !books.length && !grade)) return [];
  const where = ["b.hidden=0", "b.type='hadith'", "b.virtual=0"];
  const params: string[] = [];
  const slots = (values: string[]) => values.map(() => "?").join(",");
  if (books.length) {
    where.push(`b.alias IN (${slots(books)})`);
    params.push(...books);
  }
  if (grade) {
    if (!/^-?\d+$/.test(grade)) return [];
    where.push("h.gradeId=?");
    params.push(grade);
  }
  const excluded = exclude.split(",").filter(id => /^\d+$/.test(id));
  if (excluded.length) {
    where.push(`h.id NOT IN (${slots(excluded)})`);
    params.push(...excluded);
  }
  const sql = `SELECT h.id,CONCAT(b.alias,':',h.num) ref,h.body,h.body_en
    FROM hadiths h JOIN books b ON b.id=h.bookId WHERE ${where.join(" AND ")}`;
  const result = new Map<string, {id: number; ref: string; fragment: string}>();
  const add = (row: Record<string, any>) => result.set(String(row.id), {
    id: Number(row.id), ref: row.ref,
    fragment: snippet(String((/\p{Script=Arabic}/u.test(term) ? row.body : row.body_en) || row.body || ""), term),
  });
  if (!term) {
    for (const row of await rows(sql + " ORDER BY b.ordinal,h.ordinal,h.id LIMIT 12", params)) add(row);
  } else {
    const reference = shared("./lib/Books").findReference(term, (globalThis as typeof globalThis & {books: unknown[]}).books);
    if (reference) {
      for (const row of await rows(sql + " AND b.alias=? AND h.num=? LIMIT 1", [...params, reference.book.alias, reference.num])) add(row);
    }
    const filter = ['corpus = "hadith"'];
    if (books.length) filter.push("book IN " + JSON.stringify(books));
    const index = searchClient().index<Document>(indexName);
    for (let offset = 0; result.size < 12; offset += 100) {
      const { hits } = await index.search(normalize(term), {
        filter, matchingStrategy: "all", limit: 100, offset, attributesToRetrieve: ["id", "sourceId"],
      });
      const ids = hits.filter(hit => hit.id.startsWith("record_")).map(hit => String(hit.sourceId));
      if (ids.length) {
        const records = await rows(sql + ` AND h.id IN (${slots(ids)})`, [...params, ...ids]);
        const byId = new Map(records.map(row => [String(row.id), row]));
        for (const id of ids) {
          const row = byId.get(id);
          if (row) add(row);
          if (result.size === 12) break;
        }
      }
      if (hits.length < 100) break;
    }
  }
  return [...result.values()];
}
