import { indexedReaderRows, indexedReaderPart } from "../reader/detailIndex.js";
import booksModule from "../library/services/Books.js";
import runtime from "../../runtime.js";
import { rows } from "../../db.js";
import { corpusSearch, normalize, snippet } from "./searchService.js";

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
  const sql = `SELECT h.id
    FROM hadiths h JOIN books b ON b.id=h.bookId WHERE ${where.join(" AND ")}`;
  const hydrate = (ids: string[]) => indexedReaderRows("picker", ids, missing => rows(
    `SELECT h.id,b.alias,h.gradeId,CONCAT(b.alias,':',h.num) ref,h.body,h.body_en
    FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.hidden=0 AND b.type='hadith' AND b.virtual=0
    AND h.id IN (${slots(missing)})`, missing), row => String(row.id));
  const result = new Map<string, {id: number; ref: string; fragment: string}>();
  const add = (row: Record<string, any>) => result.set(String(row.id), {
    id: Number(row.id), ref: row.ref,
    fragment: snippet(String((/\p{Script=Arabic}/u.test(term) ? row.body : row.body_en) || row.body || ""), term),
  });
  const included = (row: Record<string, any>) => (!books.length || books.includes(row.alias)) &&
    (!grade || Number(grade) === Number(row.gradeId) && row.gradeId != null) && !excluded.includes(String(row.id));
  if (!term) {
    const selected = await rows(sql + " ORDER BY b.ordinal,h.ordinal,h.id LIMIT 12", params);
    for (const row of await hydrate(selected.map(row => String(row.id)))) add(row);
  } else {
    const reference = booksModule.findReference(term, runtime.books);
    if (reference) {
      const matching = await indexedReaderPart("picker-ref:" + reference.book.alias, String(reference.num), "projection", async () =>
        (await rows("SELECT h.id FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.hidden=0 AND b.type='hadith' AND b.virtual=0 AND b.alias=? AND h.num=?", [reference.book.alias, reference.num])).map(row => String(row.id)),
        ids => ids.length > 0);
      const exact = (await hydrate(matching)).find(included);
      if (exact) add(exact);
    }
    const filter = ['corpus = "hadith"'];
    if (books.length) filter.push("book IN " + JSON.stringify(books));
    const searchIndex = corpusSearch("hadith_picker");
    for (let offset = 0; result.size < 12; offset += 100) {
      const { hits } = await searchIndex(normalize(term), {
        filter, matchingStrategy: "all", limit: 100, offset, attributesToRetrieve: ["id", "sourceId"],
      });
      const ids = hits.filter(hit => hit.id.startsWith("record_")).map(hit => String(hit.sourceId));
      if (ids.length) {
        const records = (await hydrate(ids)).filter(included);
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
