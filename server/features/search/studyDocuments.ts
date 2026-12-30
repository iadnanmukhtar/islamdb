import { abrogationMarkup } from "../../../shared/abrogation.js";
import { CANONICAL_AYAH_COUNTS } from "@hadithdb/quran-review-core";
import { irabTitles, irabAuthor } from "../quran/irab.js";
import { wordNotes } from "../quran/qiraat.js";
import { sourceRecords } from "../quran/quranpedia.js";
import { searchText } from "./searchText.js";
import { toDocument } from "./searchService.js";
import { studyTypes } from "../../../shared/study-search.js";
type Tab = Exclude<keyof typeof studyTypes, "gloss"> | "gharib";
type Token = { pos: string; rel: string; rel_ar?: string; constituent?: { label: string } };
type Sentence = { words: { text: string; tokens: Token[] }[] };
type Note = { text: string; sources: { id: number; author: string; book?: { name: string } }[] };

export function studyDocument(
  tab: Tab,
  key: string,
  references: string[],
  subtype: string,
  source: string,
  author: string,
  original: string,
  bookOrdinal?: number | string,
) {
  const category = tab === "gharib" ? "gloss" : tab;
  const sourceId = key.replaceAll(":", "_");
  const title = [...new Set([studyTypes[category], subtype, source, author].filter(Boolean))].join(" · ");
  const url = "/quran:" + references[0] + "?tab=" + tab + "&entry=" + sourceId;
  const doc = toDocument("study", {
    sourceId,
    corpus: "ayah_study",
    category,
    book: source,
    bookOrdinal,
    title,
    original,
    url,
  });
  return { ...doc, studyId: doc.id, subtype, author, references, tab };
}

export function irabDocument(row: Record<string, any>) {
  const doc = studyDocument(
    row.title === "البلاغة" ? "rhetoric" : "grammar",
    row.entryId,
    [row.surah + ":" + row.ayah],
    row.title,
    irabTitles.get(row.book)!,
    irabAuthor(row.book),
    searchText(row.content + "\n" + row.notes),
    row.bookOrdinal,
  );
  const id = "irab_" + row.sourceId;
  return { ...doc, id, studyId: id, sourceId: String(row.sourceId) };
}

type Placement = { surah: number; ayah: number; entryId: string; details: Note & { source: string; sharedFrom?: string } };
export function studyNoteDocument(row: Record<string, any>) {
  const placements = (row.placements as Placement[]).sort((a, b) =>
    Number(!!a.details.sharedFrom) - Number(!!b.details.sharedFrom) || a.surah - b.surah || a.ayah - b.ayah);
  const refs = placements.map((p) => p.surah + ":" + p.ayah);
  const { entryId, details } = placements[0];
  const create = (tab: Tab, title: string, source: string, author: string, text = row.content) =>
    studyDocument(tab, entryId, refs, title, source, author, text);
  function project() {
    switch (row.dataset) {
      case "gharib": {
        const [book, author] = details.source.split(" · ");
        return create("gharib", details.text, book, author);
      }
      case "mujtaba":
        return create("grammar", "الإعراب المختصر", "المجتبى من مشكل إعراب القرآن", "أحمد الخراط");
      case "abrogation":
        return create(
          "abrogation",
          "الناسخ والمنسوخ",
          row.meta.title,
          row.meta.author,
          searchText(abrogationMarkup(row.content)),
        );
      case "rhetoric": {
        const authors = placements.flatMap((p) =>
          p.details.sources.map((s) => s.author || s.book?.name || "بدون مصدر"),
        );
        return create("rhetoric", "بلاغة القرآن", "Quranpedia", [...new Set(authors)].join("، "));
      }
      default:
        throw Error("Unknown study dataset");
    }
  }
  const id = "studyNote_" + row.sourceId;
  return { ...project(), id, studyId: id, sourceId: String(row.sourceId) };
}

export async function* studyDocuments() {
  const grammar = await sourceRecords<Sentence[]>("grammar");
  for (const [ref, sentences] of Object.entries(grammar)) {
    const lines = sentences.flatMap((s) =>
      s.words.map((w) =>
        [
          w.text,
          ...w.tokens.flatMap((t) => [
            t.pos,
            t.constituent?.label,
            t.rel_ar || (t.rel === "root" ? "أصل الجملة" : ""),
          ]),
        ]
          .filter(Boolean)
          .join(" "),
      ),
    );
    yield studyDocument(
      "grammar",
      "tree_" + ref,
      [ref],
      "التحليل النحوي",
      "The Quranic Treebank",
      "NoorBayan",
      lines.join("\n"),
    );
  }
  for (const [i, count] of CANONICAL_AYAH_COUNTS.entries()) {
    const surah = i + 1;
    yield* readingDocuments(surah, 1, count);
  }
}

export async function* readingDocuments(surah: number, start: number, end: number) {
  for (const note of await wordNotes(surah, start, end)) {
    const ref = surah + ":" + note.ayah;
    const body =
      note.markdown != null
        ? searchText(note.markdown)
        : note.sections
            .flatMap((section) => [
              ...(section.label.startsWith("الحالة العامة") ? [] : [section.label]),
              ...section.lines,
            ])
            .join("\n");
    if (body.trim())
      yield studyDocument(
        "qiraat",
        "reading_" + ref + "_" + note.position,
        [ref],
        note.word,
        note.source?.includes("quranpedia.net") ? "Quranpedia" : "SurahQuran",
        "",
        body,
      );
  }
}
