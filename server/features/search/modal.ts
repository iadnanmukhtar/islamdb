import { studyTypes } from "../../../shared/study-search.js";
import tafsirModule from "../quran/services/Tafsir.js";
import bookGroups from "../library/services/BookGroups.js";
import runtime from "../../runtime.js";
import { HttpError } from "../../db.js";
import { initialize } from "../study/studyGateway.js";

type Book = Record<string, any>;
export async function modalCatalog() {
  await initialize();
  const books = runtime.books;
  const tafsir = tafsirModule;
  const groups = bookGroups;
  function commentaries(rows: Book[], kind: string) {
    const local = rows.filter(
      (book) => book.source === "local" && Number(book.hidden) !== 1,
    );
    return [...new Map(local.map((book) => [book.alias, book])).values()]
      .map((book) => ({
        value: book.alias,
        label:
          (kind === "tafsir" && tafsir.rawShortName(book, "en")) ||
          book.shortName_en ||
          book.name_en ||
          book.alias,
        path:
          kind === "tafsir"
            ? "/quran/tafsir/" + tafsir.tafsirSlug(book.alias)
            : "/quran/" + (book.quranBookSlug || book.alias),
      }))
      .sort((a, b) =>
        a.label.localeCompare(b.label, "en", { sensitivity: "base" }),
      );
  }
  const works = (type: string) =>
    books
      .filter(
        (b) =>
          b.type === type &&
          (type === "sharh" || Number(b.hidden) !== 1) &&
          b.alias !== "quran",
      )
      .map((b) => ({
        value: b.alias,
        label: b.shortName_en || b.name_en || b.alias,
        path: (type === "sharh" ? "/sharh/" : "/") + b.alias,
      }));
  const groupOptions = (type: string) =>
    groups.list(type).map((g: Book) => ({ value: g.id, label: g.label }));
  return [
    {
      title: "Hadith Book Groups",
      field: "b",
      options: groupOptions("hadith"),
    },
    { title: "Hadith Books", field: "b", options: works("hadith") },
    { title: "Sharh Books", field: "b", options: works("sharh") },
    {
      title: "Ayah Study",
      field: "b",
      options: Object.entries(studyTypes).map(([key, label]) => ({
        value: "study-" + key,
        label,
      })),
    },
    {
      title: "Tafsir Book Groups",
      field: "tafsir",
      options: groupOptions("tafsir"),
    },
    {
      title: "Tafsir Books",
      field: "tafsir",
      options: commentaries(tafsir.visibleTafsirsSync(), "tafsir"),
    },
    {
      title: "Translations",
      field: "tafsir",
      options: commentaries(tafsir.visibleTranslationsSync(), "trans"),
    },
    { title: "History Books", field: "b", options: works("sirah") },
  ];
}

export function filterValues(value: unknown): string[] {
  if (value === undefined) return [];
  const values = Array.isArray(value) ? value : [value];
  if (values.some((v) => typeof v !== "string" || !v || v.length > 150))
    throw new HttpError(400, "Invalid search filter");
  return values as string[];
}

export async function expandModalFilters(filters: Record<string, unknown>) {
  await initialize();
  const groups = bookGroups;
  return {
    books: groups.expand(filterValues(filters.b), "hadith") as string[],
    commentaries: groups.expand(
      filterValues(filters.tafsir),
      "tafsir",
    ) as string[],
  };
}
