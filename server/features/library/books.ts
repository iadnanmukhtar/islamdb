import { mixedFlag } from "../hadith/entries.js";
import { defaultTranslationAlias } from "../../../shared/quran-translation.js";
import { irabAliases } from "../quran/irab.js";
import { visibleTranslation } from "../quran/translationAccess.js";
import { cachedReader } from "../../http/readerCache.js";
import { bookPath, tafsirSlug as shortTafsirAlias } from "../../../shared/book-path.js";
import mushafBooks from "../quran/services/QuranMushafBooks.js";
import type { RowDataPacket } from "mysql2";
import bookAliases, { type AliasBook } from "./services/BookAliases.js";
import booksModule from "./services/Books.js";
import runtime from "../../runtime.js";
import { pool, required, rows, type Page } from "../../db.js";
import { tafsirSlug } from "../search/sources.js";

const bookFields =
  "b.id,b.alias,b.type,b.virtual,b.lang,b.shortName,b.shortName_en,b.name,b.name_en,b.authorShortName,b.authorShortName_en,b.properties,b.content_lastmod";
const visible = "(b.hidden=0 OR b.type='sharh')";
export async function catalog(page: Page, type?: string) {
  const all = await cachedReader(["catalog-rows", type], () =>
    rows(`SELECT ${bookFields} FROM books b WHERE ${visible} ${type ? "AND b.type=?" : ""} ORDER BY b.ordinal,b.id`,
      type ? [type] : []));
  const books = all.filter(b => !irabAliases.has(b.alias) && visibleTranslation(b.alias));
  if (type === "trans") books.sort((a,b) => Number(b.alias === defaultTranslationAlias) - Number(a.alias === defaultTranslationAlias));
  const end = page.offset + page.size;
  return {items: books.slice(page.offset, end), nextOffset: end < books.length ? end : null};
}
export const bookIdentity = (alias: string, role?: string, withPublicationDetails = false) =>
  ["book", alias, role, withPublicationDetails];

export async function book(alias: string, role?: string, withPublicationDetails = false) {
  const result = await cachedReader(bookIdentity(alias, role, withPublicationDetails), () => readBook(alias, role, withPublicationDetails));
  return required(visibleTranslation(result.alias) ? result : undefined);
}

async function readBook(alias: string, role: string | undefined, withPublicationDetails: boolean) {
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
        `SELECT ${bookFields},${mixedFlag},b.title breadcrumbTitle,b.surah_dir ${withPublicationDetails ? ",b.author,b.author_en,b.death,b.published_year,b.publisher" : ""} FROM books b WHERE ${predicates.join(" AND ")} ORDER BY (b.alias=?) DESC,b.ordinal,b.id LIMIT 1`,
        [...args, alias],
      )
    )[0],
  );
}

let renamedBooks: AliasBook[] = [];
let nonQuranBooks = new Map<string, string>();
let shortBooks = new Map<string, string>();
export function canonicalBookPath(path: string): string {
  const scoped = /^\/quran\/([a-z][a-z0-9_-]*)(?=[:/.]|$)/.exec(path);
  if (scoped) {
    const destination = nonQuranBooks.get(scoped[1]);
    if (destination) return destination + path.slice(scoped[0].length);
  }
  const renamed = renamedBooks.length ? bookAliases.canonicalPath(path, renamedBooks) : "";
  if (renamed) return renamed;
  const match = /^\/([a-z][a-z0-9_-]*)(\/.*)?$/.exec(path);
  if (!match) return "";
  const target = shortBooks.get(match[1]);
  const suffix = (match[2] || "").replace(/\/+$/, "");
  if (!target || (suffix && target.includes("?"))) return "";
  return target + suffix;
}
export async function refreshBookCatalog() {
  const [books] = await pool.execute<(AliasBook & RowDataPacket)[]>("SELECT * FROM books ORDER BY ordinal,id");
  await mushafBooks.refresh(books);
  renamedBooks = books.filter(b => bookAliases.history(b).length);
  runtime.books = books;
  runtime.commentaries = books.filter(
    (b) => b.type === "tafsir" || b.type === "trans",
  );
  runtime.booksByAlias = new Map(books.map((book) => [book.alias, book]));
  const paths = new Map(mushafBooks.catalog().map(b => [b.alias, b.href]));
  for (const b of books) {
    if (!["tafsir", "trans", "sharh"].includes(b.type) || (b.type !== "sharh" && Number(b.hidden))) continue;
    const href = bookPath(b.type, b.alias);
    paths.set(b.alias, href);
    if (b.type === "tafsir" && !runtime.booksByAlias.has(shortTafsirAlias(b.alias))) paths.set(shortTafsirAlias(b.alias), href);
  }
  nonQuranBooks = new Map();
  for (const book of books) {
    if (["quran", "trans", "tafsir", "mushaf", "dictionary"].includes(book.type)) continue;
    const destination = bookPath(book.type, book.alias);
    for (const alias of [book.alias, ...bookAliases.history(book)]) nonQuranBooks.set(alias, destination);
  }
  paths.set("quran-dictionary", "/quran/dictionary");
  shortBooks = paths;
  delete runtime.tafsirCarouselBooks;
  await booksModule.refreshUnifiedCatalog();
}
