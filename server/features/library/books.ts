import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { bookRedirectFile, renamedBookPath, type BookRedirects } from "../../../shared/book-redirects.js";
import tafsir from "../quran/services/Tafsir.js";
import type { RowDataPacket } from "mysql2";
import bookAliases, { type AliasBook } from "./services/BookAliases.js";
import booksModule from "./services/Books.js";
import runtime from "../../runtime.js";
import { list, pool, required, rows, settings, type Page } from "../../db.js";
import { tafsirSlug } from "../search/sources.js";

const bookFields =
  "b.id,b.alias,b.type,b.virtual,b.lang,b.shortName,b.shortName_en,b.name,b.name_en,b.authorShortName,b.authorShortName_en,b.properties,b.content_lastmod";
const visible = "(b.hidden=0 OR b.type='sharh')" + (settings.features.canonicalHadith ? "" : " AND b.alias<>'index'");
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

let redirects: BookRedirects = { aliases: [], translations: [] };
export function bookRedirectCatalog() { return redirects; }
export function canonicalBookPath(path: string): string {
  return renamedBookPath(path, redirects.aliases);
}
// A refresh requested during an edit must read again after earlier publications finish.
let pendingRefresh = Promise.resolve();
export function refreshBookCatalog() {
  const refresh = pendingRefresh.then(loadBookCatalog);
  pendingRefresh = refresh.catch(() => {});
  return refresh;
}
async function loadBookCatalog() {
  const [books] = await pool.execute<(AliasBook & RowDataPacket)[]>("SELECT * FROM books ORDER BY ordinal,id");
  runtime.books = books;
  runtime.commentaries = books.filter(
    (b) => b.type === "tafsir" || b.type === "trans",
  );
  runtime.booksByAlias = new Map(books.map((book) => [book.alias, book]));
  delete runtime.tafsirCarouselBooks;
  const next = { aliases: bookAliases.redirectPairs(books), translations: tafsir.visibleTranslationsSync().map(book => String(book.alias)) };
  await booksModule.refreshUnifiedCatalog();
  const file = join(settings.publication.stateDir, bookRedirectFile);
  const temporary = file + "." + randomUUID();
  await mkdir(settings.publication.stateDir, { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(next));
    await rename(temporary, file);
    redirects = next;
  } finally {
    await rm(temporary, { force: true });
  }
}
