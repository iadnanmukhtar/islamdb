import { CANONICAL_AYAH_COUNTS } from "@hadithdb/quran-review-core";
import { glossKey } from "../quran/studyKeys.js";
import { rows } from "../../db.js";
import { jadwalSections } from "../quran/irab.js";
import { wordNotes } from "../quran/qiraat.js";
import { gharibVerse } from "../quran/gharib.js";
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
    title,
    original,
    url,
  });
  return { ...doc, studyId: doc.id, subtype, author, references, tab };
}

export function* jadwalDocuments(row: {
  id: string;
  bookOrdinal?: number | string;
  surah: number;
  ayahFrom: number;
  ayahTo: number;
  text: string;
}) {
  const refs = Array.from(
    { length: row.ayahTo - row.ayahFrom + 1 },
    (_, i) => row.surah + ":" + (Number(row.ayahFrom) + i),
  );
  for (const [i, section] of jadwalSections(row.text).entries()) {
    yield {
      ...studyDocument(
        section.title === "البلاغة" ? "rhetoric" : "grammar",
        "jadwal_" + row.id + "_" + i,
        refs,
        section.title,
        "الجدول في إعراب القرآن الكريم",
        "محمود صافي",
        searchText(section.content + "\n" + section.notes),
      ),
      ...(row.bookOrdinal != null && { bookOrdinal: Number(row.bookOrdinal) }),
      studyOwner: String(row.id),
    };
  }
}
export async function* studyDocuments() {
  yield* grammarDocuments();
  yield* rhetoricDocuments();
  yield* otherStudyDocuments();
}

async function* grammarDocuments() {
  const concise = await sourceRecords<string>("mujtaba");
  for (const [ref, text] of Object.entries(concise))
    yield studyDocument(
      "grammar",
      "mujtaba_" + ref,
      [ref],
      "الإعراب المختصر",
      "المجتبى من مشكل إعراب القرآن",
      "أحمد الخراط",
      text,
    );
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
}

async function* rhetoricDocuments() {
  const notes = await sourceRecords<Note[]>("rhetoric");
  const shared = new Map<number, { note: Note; refs: string[] }>();
  for (const [ref, entries] of Object.entries(notes)) {
    for (const note of entries) {
      const id = Math.min(...note.sources.map((s) => s.id));
      const group = shared.get(id);
      if (group) group.refs.push(ref);
      else shared.set(id, { note, refs: [ref] });
    }
  }
  const order = new Intl.Collator("en", { numeric: true });
  for (const [id, { note, refs }] of shared) {
    const by = [...new Set(note.sources.map((s) => s.author || s.book?.name || "بدون مصدر"))].join("، ");
    yield studyDocument(
      "rhetoric",
      "rhetoric_" + id,
      refs.sort(order.compare),
      "بلاغة القرآن",
      "Quranpedia",
      by,
      note.text,
    );
  }
}

async function* otherStudyDocuments() {
  const abrogation = await sourceRecords<{ text: string }>("abrogation");
  const [meta] = await rows(
    "SELECT payload FROM quranpedia_records WHERE dataset='abrogation' AND reference='@'",
  );
  for (const [ref, item] of Object.entries(abrogation))
    yield studyDocument(
      "abrogation",
      "abrogation_" + ref,
      [ref],
      "الناسخ والمنسوخ",
      meta.payload.title,
      meta.payload.author,
      searchText(item.text),
    );
  for (const [i, count] of CANONICAL_AYAH_COUNTS.entries()) {
    const surah = i + 1;
    yield* readingDocuments(surah, 1, count);
    for (let ayah = 1; ayah <= count; ayah++) {
      const ref = surah + ":" + ayah;
      for (const entry of await gharibVerse(ref)) {
        const [book, author] = entry.source.split(" · ");
        yield studyDocument("gharib", glossKey(entry), [ref], entry.text, book, author, entry.meaning);
      }
    }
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
