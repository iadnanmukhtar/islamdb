import { shared } from "../../shared.js";
import { list, required, rows, type Page } from "../../db.js";
import { tafsirSlug } from "../search/sources.js";

const bookFields =
  "b.id,b.alias,b.type,b.virtual,b.lang,b.shortName,b.shortName_en,b.name,b.name_en,b.authorShortName,b.authorShortName_en,b.properties,b.content_lastmod";
const visible = "(b.hidden=0 OR b.type='sharh')";
export function catalog(page: Page, type?: string) {
  return list(
    `SELECT ${bookFields} FROM books b WHERE ${visible} ${type ? "AND b.type=?" : ""} ORDER BY b.ordinal,b.id`,
    type ? [type] : [],
    page,
  );
}
export async function book(alias: string, role?: string) {
  const predicates = [visible],
    args: string[] = [];
  if (role === "tafsir") {
    predicates.push(`(b.alias=? OR ${tafsirSlug}=?)`);
    args.push(alias, alias);
  } else {
    predicates.push("b.alias=?");
    args.push(alias);
  }
  if (role === "tafsir" || role === "trans") {
    predicates.push(
      "b.type IN ('trans','tafsir') AND (b.type=? OR JSON_CONTAINS(b.properties,JSON_QUOTE(?),'$.quran.display_as') OR JSON_CONTAINS(b.properties,JSON_QUOTE(?),'$.quran.display_as'))",
    );
    args.push(role, role, role === "trans" ? "translation" : role);
  }
  if (role === "sharh") predicates.push("b.type='sharh'");
  return required(
    (
      await rows(
        `SELECT ${bookFields},b.title breadcrumbTitle,b.surah_dir FROM books b WHERE ${predicates.join(" AND ")} ORDER BY (b.alias=?) DESC,b.ordinal,b.id LIMIT 1`,
        [...args, alias],
      )
    )[0],
  );
}

let renamedBooks: Record<string,any>[] = [];
export function canonicalBookPath(path: string): string {
  return renamedBooks.length ? shared("./lib/BookAliases").canonicalPath(path, renamedBooks) : "";
}
export async function refreshBookCatalog() {
  const globals = globalThis as typeof globalThis & Record<string, unknown>;
  const books = await rows("SELECT * FROM books ORDER BY ordinal,id");
  renamedBooks = books.filter(b => shared("./lib/BookAliases").history(b).length);
  globals.books = books;
  globals.commentaries = books.filter(
    (b) => b.type === "tafsir" || b.type === "trans",
  );
  globals.booksByAlias = new Map(books.map((book) => [book.alias, book]));
  delete globals.tafsirCarouselBooks;
  await shared("./lib/Books").refreshUnifiedCatalog();
}
