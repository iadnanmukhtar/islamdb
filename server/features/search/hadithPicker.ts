import { confirmedSimilar } from "../hadith/confirmedSimilar.js";
import booksModule from "../library/services/Books.js";
import runtime from "../../runtime.js";
import { rows } from "../../db.js";
import { hadithAttributes } from "./hadithIndex.js";
import { searchText } from "./searchText.js";
import { corpusSearch, normalize, snippet } from "./searchService.js";

export async function hadithPicker(query: string, books: string[], grade: string, exclude: string, excludeSimilar = false) {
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
  const excluded = new Set(exclude.split(",").filter(id => /^\d+$/.test(id)));
  if (excludeSimilar && /^\d+$/.test(exclude)) {
    const confirmed = confirmedSimilar(exclude);
    for (const row of await rows(confirmed.sql, confirmed.args)) excluded.add(String(row.id));
  }
  if (excluded.size) {
    where.push(`h.id NOT IN (${slots([...excluded])})`);
    params.push(...excluded);
  }
  const sql = `SELECT h.id
    FROM hadiths h JOIN books b ON b.id=h.bookId WHERE ${where.join(" AND ")}`;
  const hydrate = async (ids: string[]) => {
    if (!ids.length) return [];
    const records = await rows(
    `SELECT h.id,b.alias,h.gradeId,CONCAT(b.alias,':',h.num) ref,h.body,h.body_en
    FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.hidden=0 AND b.type='hadith' AND b.virtual=0
    AND h.id IN (${slots(ids)})`, ids);
    const byId = new Map(records.map(row => [String(row.id), row]));
    return ids.flatMap(id => byId.get(id) ?? []);
  };
  const result = new Map<string, {id: number; ref: string; fragment: string}>();
  const arabic = /\p{Script=Arabic}/u.test(term);
  const add = (row: Record<string, any>) => {
    const body = arabic ? row.body || row.body_en : row.body_en || row.body;
    result.set(String(row.id), {
      id: Number(row.id), ref: row.ref, fragment: snippet(searchText(body || ""), term),
    });
  };
  const included = (row: Record<string, any>) => (!books.length || books.includes(row.alias)) &&
    (!grade || Number(grade) === Number(row.gradeId) && row.gradeId != null) && !excluded.has(String(row.id));
  if (!term) {
    const selected = await rows(sql + " ORDER BY b.ordinal,h.ordinal,h.id LIMIT 12", params);
    for (const row of await hydrate(selected.map(row => String(row.id)))) add(row);
  } else {
    const reference = booksModule.findReference(term, runtime.books);
    if (reference) {
      const matching = (await rows("SELECT h.id FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.hidden=0 AND b.type='hadith' AND b.virtual=0 AND b.alias=? AND h.num=?", [reference.book.alias, reference.num])).map(row => String(row.id));
      if (matching.length) {
        for (const row of (await hydrate(matching)).filter(included)) add(row);
        return [...result.values()];
      }
    }
    const filter = ['corpus = "hadith"'];
    if (books.length) filter.push("book IN " + JSON.stringify(books));
    const searchIndex = corpusSearch("hadith_picker");
    const attributesToSearchOn = hadithAttributes(runtime.books.filter(book =>
      !Number(book.virtual) && (!books.length || books.includes(book.alias))));
    for (let offset = 0; result.size < 12; offset += 100) {
      const { hits } = await searchIndex(normalize(term), {
        attributesToSearchOn,
        filter, matchingStrategy: "all", limit: 100, offset, attributesToRetrieve: ["id", "sourceId"],
      });
      const ids = hits.filter(hit => hit.id.startsWith("record_")).map(hit => String(hit.sourceId));
      if (ids.length) {
        const records = (await hydrate(ids)).filter(included);
        for (const row of records) {
          add(row);
          if (result.size === 12) break;
        }
      }
      if (hits.length < 100) break;
    }
  }
  return [...result.values()];
}
