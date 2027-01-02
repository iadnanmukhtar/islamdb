import { rows } from "../../db.js";
import type { Document } from "./searchService.js";
import { normalize } from "./searchText.js";
import { reportBody, reportNotes, reportTitle } from "./sources.js";

type Row = Record<string, any>;
export const virtualAttribute = (alias: string) => "virtualText." + alias;

const bookAttribute = (book: Row) =>
  Number(book.virtual) ? virtualAttribute(book.alias) : "sourceText." + book.alias;

// Meili requires the concrete nested field in attributesToSearchOn.
// Selecting "sourceText" alone does not include its per-book children.
export function hadithAttributes(books: Row[]) {
  const visible = books.filter(book => book.type === "hadith" && !Number(book.hidden));
  const fields = visible.some(book => Number(book.virtual)) ? ["normalized_text"] : ["title", "normalized_text"];
  return [...fields, ...visible.map(bookAttribute)];
}

export function bookPriorityRules(rules: string[]) {
  // A shorter chain or an earlier indexed field should not outrank an
  // equally close, equally exact match in a higher-priority collection.
  const position = new Set(["attributeRank", "wordPosition", "attribute"]);
  const remaining = rules.filter(rule => !rule.startsWith("bookOrdinal:"));
  return [
    ...remaining.filter(rule => !position.has(rule)),
    "bookOrdinal:asc",
    ...remaining.filter(rule => position.has(rule)),
  ];
}

export async function searchIndexSettings(defaultRules: string[]) {
  // Declare even empty collections so a scoped query also works on sample builds.
  const books = await rows("SELECT alias,books.virtual FROM books WHERE hidden=0 AND type='hadith' ORDER BY id");
  return {
    rankingRules: bookPriorityRules(defaultRules),
    searchableAttributes: ["title", "normalized_text", "sourceText", "virtualText", ...books.map(bookAttribute)],
    filterableAttributes: ["corpus", "book", "category", {
      attributePatterns: ["studyId", "references", "virtualReferences.id", "virtualReferences.book"],
      features: { facetSearch: false, filter: { equality: true, comparison: false } },
    }],
    displayedAttributes: ["*"],
  };
}

export interface HadithFields {
  references?: string[];
  virtualReferences?: VirtualReference[];
  virtualText?: Record<string, string[]>;
  sourceText?: Record<string, string>;
  bodyLength?: number;
}

export interface VirtualReference {
  id: string;
  book: string;
  num: string;
  title: string;
  physicalBook?: boolean;
  notes: { ar: string | null; en: string | null };
}

// Keep SQL nulls, empty strings, line breaks and markup intact in the document.
// Combine languages only for matching or displaying a snippet.
export function virtualNoteText({ notes }: VirtualReference) {
  return [notes.ar, notes.en].filter(text => text != null).join("\n");
}

export function virtualSearchText(entry: VirtualReference) {
  return normalize([entry.book + ":" + entry.num, entry.title, virtualNoteText(entry)].join("\n"));
}

function addSourceNotes(doc: Row, notes: string, linked: boolean) {
  if (!notes) return;
  if (linked) doc.bodyLength = doc.original.length;
  doc.original = [doc.original, notes].filter(Boolean).join("\n");
}

export function indexHadith(doc: Document, row: Row) {
  const hidden = Number(row.hidden) === 1;
  // A missing lookup must never be interpreted as deletion of every placement.
  if (!Array.isArray(row.virtualReferences))
    throw Error("Load all virtual references with buildIndexDocuments before indexing " + doc.id);
  const placements: VirtualReference[] = row.virtualReferences;
  if (hidden && !placements.length) throw Error("No public reference for " + doc.id);
  doc.references = hidden ? [] : [doc.url.slice(1)];
  const notes = String(row.sourceNotes || "");
  addSourceNotes(doc, notes, placements.length > 0);
  if (!placements.length) {
    if (notes) doc.normalized_text += "\n" + normalize(notes);
    return;
  }

  const aliases = new Set<string>(hidden ? [] : [row.book]);
  const virtualText: Record<string, string[]> = Object.create(null);
  for (const entry of placements) {
    if (!entry.notes || [entry.notes.ar, entry.notes.en].some(text => text !== null && typeof text !== "string"))
      throw Error("Expected Arabic and English note fields for virtual reference " + entry.id);
    aliases.add(entry.book);
    const ref = entry.book + ":" + entry.num;
    doc.references.push(ref);
    (virtualText[entry.book] ??= []).push(virtualSearchText(entry));
  }
  doc.book = [...aliases];
  doc.virtualReferences = placements;
  doc.virtualText = { ...virtualText };
  if (hidden) doc.url = "/" + doc.references[0];
  // Search the common report once, and keep each edition's title and notes
  // in its own searchable field. The original remains intact for snippets.
  if (!hidden) doc.sourceText = { [row.book]: normalize([doc.references[0], doc.title, notes].join("\n")) };
  // Physical book filters already search sourceText.<alias> on deployed indexes.
  const physical = new Set(placements.filter(entry => entry.physicalBook).map(entry => entry.book));
  for (const alias of physical) (doc.sourceText ??= {})[alias] = virtualText[alias].join("\n");
}

// Fetch placements in reader order without aggregating (and potentially truncating)
// long bilingual notes. A repeated number or a second entry in one book is significant.
export async function attachVirtualReferences(reports: Row[], query = rows, withSource = false) {
  if (!reports.length) return;
  const byId = new Map(reports.map(row => [String(row.sourceId), row]));
  const placements = await query(
    `SELECT v.hadithId,v.id,v.num,vb.alias book,vb.virtual,vb.ordinal bookOrdinal,CONCAT_WS(' ',vb.shortName_en,v.num,h.title,h.title_en) title,
       v.note,v.note_en${withSource ? `,${reportBody} original,${reportNotes} sourceNotes,${reportTitle} sourceTitle` : ""}
     FROM hadiths_virtual v JOIN books vb ON vb.id=v.bookId JOIN hadiths h ON h.id=v.hadithId
     ${withSource ? "JOIN books b ON b.id=h.bookId" : ""}
     WHERE vb.hidden=0 AND v.hadithId IN (${Array(byId.size).fill("?")})
     ORDER BY v.hadithId,vb.ordinal,vb.id,v.ordinal,v.id`, [...byId.keys()]);
  // Replace the entire list, even on retries and after the final link is removed.
  for (const report of reports) report.virtualReferences = [];
  for (const row of placements) {
    const report = byId.get(String(row.hadithId))!;
    // Hidden sources open at their first public placement in reader order.
    if (Number(report.hidden) && !report.virtualReferences.length) report.bookOrdinal = row.bookOrdinal;
    if (withSource && !report.virtualReferences.length) {
      report.original = row.original;
      report.title = row.sourceTitle;
      addSourceNotes(report, row.sourceNotes, true);
    }
    report.virtualReferences.push({
      ...(Number(row.virtual) === 0 ? {physicalBook: true} : {}),
      id: String(row.id), book: row.book, num: String(row.num), title: row.title,
      notes: { ar: row.note, en: row.note_en },
    } satisfies VirtualReference);
  }
}
