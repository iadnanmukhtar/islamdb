import { khattabAlias } from "../../../shared/quran-translation.js";
import { memberTranslations } from "../quran/translationAccess.js";
import type { SearchParams } from "meilisearch";
import { rows } from "../../db.js";
import { entryTable } from "../hadith/entries.js";
import { reportSuffix } from "../hadith/virtualReport.js";
import runtime from "../../runtime.js";
import books from "../library/services/Books.js";
import { corpusSearch } from "./client.js";
import {
  attachVirtualReferences, hadithAttributes, virtualAttribute,
  virtualNoteText, virtualSearchText, type VirtualReference,
} from "./hadithIndex.js";
import { normalize } from "./searchText.js";
import type { Document } from "./searchService.js";

export type SearchHit = Omit<Document, "book"> & { book: string };

// A citation inside commentary or an article remains a text search when
// reports are outside the selected corpus. An empty list includes all hadiths.
export function hadithSearchScope(query: string, selection: string[] | null, filters: string[] = []) {
  const aliases = selection ?? [];
  const match = selection && books.findReference(query, runtime.books);
  const reference = match?.book.type === "hadith" && !Number(match.book.hidden) ? match.ref : undefined;
  const filter = [...filters];
  // Different placements of one document must not satisfy conflicting filters.
  if (match && reference && aliases.length && !aliases.includes(match.book.alias)) filter.push("references IN []");
  // A report can qualify through just its virtual book in a mixed selection.
  const attributes = aliases.length && !reference
    ? hadithAttributes(aliases.flatMap(alias => runtime.booksByAlias.get(alias) ?? []))
    : undefined;
  return { aliases, reference, attributes, query: reference ? "" : normalize(query), filter };
}

type Scope = ReturnType<typeof hadithSearchScope>;
type RankedHit = Document & { matchedReference?: string };

// Try the literal reference in Meili first. Only an absent bare number needs
// the reader's suffixed fallback. Nawawi 1 and 1-2, for example, are distinct.
export function scopedSearch(operation: string, scope: Scope) {
  const run = corpusSearch(operation);
  return async (options: Omit<SearchParams, "filter" | "attributesToSearchOn">, extra?: string) => {
    const filter = [...scope.filter];
    if (extra) filter.push(extra);
    if (!memberTranslations()) filter.push("book != " + JSON.stringify(khattabAlias));
    const lookup = (ref?: string) => run(scope.query, {
      ...options, attributesToSearchOn: scope.attributes,
      filter: ref ? [...filter, "references = " + JSON.stringify(ref)] : filter,
    });
    const result = await lookup(scope.reference);
    if (!scope.reference || result.hits.length || options.offset || extra) return result;
    const [alias, num] = scope.reference.split(":");
    if (!/^\d+$/.test(num) || (scope.aliases.length && !scope.aliases.includes(alias))) return result;
    const book = runtime.booksByAlias.get(alias);
    if (!book) return result;
    const virtual = Number(book.virtual) === 1;
    const [first] = await rows(
      `SELECT num FROM ${entryTable({id:book.id, virtual, mixed:!virtual})} entries
       WHERE bookId=? AND num LIKE ? AND num REGEXP ?
         ${virtual ? "AND hadithId IS NOT NULL" : ""}
       ORDER BY ordinal,id LIMIT 1`,
      [book.id, num + "%", "^" + num + reportSuffix],
    );
    if (!first) return result;
    const matchedReference = alias + ":" + first.num;
    const fallback = await lookup(matchedReference);
    for (const hit of fallback.hits) Object.assign(hit, { matchedReference });
    return fallback;
  };
}

const words = (text: string) => normalize(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const contains = (text: string, term: string) => text.includes(term) ||
  (/^ \p{Script=Arabic}/u.test(term) && text.includes(" ال" + term.slice(1)));

function virtualHit(hit: Document, entry: VirtualReference): SearchHit {
  return {
    ...hit, id: "virtual_" + entry.id, sourceId: entry.id, book: entry.book,
    url: "/" + entry.book + ":" + entry.num, title: entry.title,
    original: [hit.original.slice(0, hit.bodyLength), virtualNoteText(entry)].filter(Boolean).join("\n"),
  };
}

// Meili can correct spelling. When literal terms cannot identify the right note,
// request byte offsets for just those reports on this page. Asking for offsets
// on every ranked hit would also scan every body, grade and translation.
type Unresolved = { hit: Document; source: string; candidates: VirtualReference[]; position: number };
async function resolveNoteMatches(scope: Scope, pending: Map<string, Unresolved>, results: (SearchHit | undefined)[]) {
  const ids = [...pending.values()].flatMap(row => row.candidates.map(entry => entry.id));
  const { hits } = await corpusSearch("hadith_note_matches")(scope.query, {
    filter: ["virtualReferences.id IN " + JSON.stringify(ids)],
    attributesToSearchOn: scope.attributes, attributesToRetrieve: ["id"],
    limit: pending.size, showMatchesPosition: true,
  });
  for (const { id, _matchesPosition } of hits) {
    const row = pending.get(id);
    if (!row || !_matchesPosition) continue;
    const ordinals = new Map<string, number>();
    for (const entry of row.candidates) {
      const ordinal = ordinals.get(entry.book) ?? 0;
      ordinals.set(entry.book, ordinal + 1);
      const matches = _matchesPosition[virtualAttribute(entry.book) as keyof Document];
      if (!matches?.length) continue;
      const text = Buffer.from(virtualSearchText(entry));
      if (matches.some(({indices, start, length}) => indices?.[0] === ordinal &&
          !contains(row.source, " " + words(text.subarray(start, start + length).toString())))) {
        results[row.position] = virtualHit(row.hit, entry);
        break;
      }
    }
  }
}

// Meili ranks one report. Only after pagination choose the public location
// for its snippet, heading and reader URL. Keep the original grade payload.
export async function projectSearchHits(hits: RankedHit[], scope: Scope): Promise<SearchHit[]> {
  // Identity-only queries (results and MCP) avoid transferring the text of up
  // to 1,000 reports and their notes. Fetch only placements on the visible page.
  const partial = hits.filter(hit => Array.isArray(hit.book) && !hit.virtualReferences);
  if (partial.length) await attachVirtualReferences(partial, undefined, true);
  const terms = (scope.query.match(/"[^"]+"|[\p{L}\p{N}]+/gu) || [])
    .map(words).filter(Boolean).map(term => " " + term);
  const allowed = (alias: string) => !scope.aliases.length || scope.aliases.includes(alias);
  const pending = new Map<string, Unresolved>();
  const results = hits.map((hit, position) => {
    if (!Array.isArray(hit.book)) return { ...hit, book: hit.book };
    const book = hit.book[0];
    const entries = hit.virtualReferences || [];
    const candidates = entries.filter(entry => allowed(entry.book));
    // The first alias is the source unless this report has only virtual locations.
    const hasSource = allowed(book) && !Number(runtime.booksByAlias.get(book)?.virtual) &&
      !entries.some(entry => entry.book === book);
    const reference = hit.matchedReference ?? scope.reference;
    let selected = candidates.find(entry => reference === entry.book + ":" + entry.num);
    // A queued edit can remove or move the selected placement between the
    // index lookup and SQL hydration. Never substitute another book or number.
    if (!selected && ((!hasSource && !candidates.length) ||
        (reference && (!hasSource || hit.url !== "/" + reference)))) return undefined;
    if (!selected && !reference && candidates.length) {
      const source = " " + words(hasSource ? [hit.title, hit.original].join(" ") : hit.original.slice(0, hit.bodyLength));
      const missing = terms.filter(term => !contains(source, term));
      // Meili can drop trailing query terms. Prefer the placement explaining
      // the most additional terms, breaking ties in reader order.
      let best = 0;
      for (const entry of candidates) {
        if (best === missing.length) break;
        const notes = " " + words(virtualSearchText(entry));
        const score = missing.filter(term => contains(notes, term)).length;
        if (score > best) {
          selected = entry;
          best = score;
        }
      }
      if (!selected && (hasSource || candidates.length > 1) && missing.some(term => term.length >= 6))
        pending.set(hit.id, { hit, source, candidates, position });
    }
    if (!selected && !hasSource) selected = candidates[0];
    return selected ? virtualHit(hit, selected) : { ...hit, book };
  });
  if (pending.size) await resolveNoteMatches(scope, pending, results);
  return results.filter(hit => hit !== undefined);
}
