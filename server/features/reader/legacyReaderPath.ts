import { restrictedTranslation } from "../../../shared/quran-translation.js";
import { importedAttachmentPath } from "../community/articles.js";
import { hadithOutline } from "../hadith/hadithNavigation.js";
import { HttpError, rows } from "../../db.js";
import { canonicalVirtualReport } from "../hadith/virtualReport.js";
import { exportableBook } from "../library/bookExportData.js";
import { canonicalBookPath } from "../library/books.js";
import { sharhJoin } from "../search/sources.js";

async function collectionReportPath(alias: string, number: string, commentary?: string) {
  const entries = await rows(
    `SELECT h.num,h.num sourceNumber,owner.alias sourceAlias,h.id
     FROM books owner JOIN hadiths h ON h.bookId=owner.id
     WHERE owner.alias=? AND owner.hidden=0 AND owner.type='hadith' AND owner.virtual=0 AND h.num=?
     UNION ALL
     SELECT v.num,h.num sourceNumber,source.alias sourceAlias,h.id
     FROM books owner JOIN hadiths_virtual v ON v.bookId=owner.id
     LEFT JOIN hadiths h ON h.id=v.hadithId LEFT JOIN books source ON source.id=h.bookId
     WHERE owner.alias=? AND owner.hidden=0 AND owner.type='hadith'
       AND v.num=? AND ${canonicalVirtualReport("v")}`, [alias, number, alias, number]);
  if (entries.length !== 1) return "";
  const [entry] = entries;
  if (commentary) {
    if (!entry.id || entry.sourceAlias === "misc") return "";
    const links = await rows(`SELECT 1 FROM hdith_hadith_sharh s ${sharhJoin}
      WHERE s.hadith_id=? AND b.alias=? LIMIT 1`, [entry.id, commentary]);
    return links.length ? "/sharh/" + commentary + "/" + entry.sourceAlias + ":" + entry.sourceNumber : "";
  }
  return "/" + alias + ":" + entry.num;
}

export async function readerRedirect(path: string) {
  const canonical = canonicalBookPath(path);
  if (canonical) return canonical;
  const misc = /^\/(?:sharh\/([\w-]+)\/)?misc:([a-z][a-z0-9_-]*?)-(\d+(?:[a-z]+|-\d+)?)\/?$/.exec(path);
  if (misc) {
    // Only registered prefixes are historical addresses. Never guess a source
    // from a similar alias or choose between two collections sharing a prefix.
    const owners = await rows(`SELECT alias FROM books WHERE type='hadith' AND hidden=0
      AND JSON_CONTAINS(properties,JSON_QUOTE(?),'$.legacyMiscPrefixes') LIMIT 2`, [misc[2]]);
    if (owners.length === 1) return collectionReportPath(owners[0].alias, misc[3], misc[1]);
  }
  const outline = /^\/reader\/hadith\/([a-z][\w-]*)\/outline(?:\/([1-9]\d{0,4}))?\/?$/.exec(path);
  if (outline && outline[1] !== "index") {
    const [, alias, chapter] = outline;
    try {
      const { items } = await hadithOutline(alias);
      const book = "/" + alias;
      if (!chapter) return items.length ? book : "";
      return items.find(item => item.path === book + "/" + chapter)?.href || "";
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) return "";
      throw error;
    }
  }
  const similar = /^\/reader\/hadith\/([a-z][\w-]*)\/similar\/(i?\d[\da-z.-]{0,14})\/?$/.exec(path);
  if (similar) {
    const [, alias, number] = similar;
    const target = await collectionReportPath(alias, number);
    if (target) return target + "#similar";
  }
  const epub = /^\/(?:sharh\/|quran\/(?:tafsir\/)?)?([a-z][\w-]*)\.epub$/.exec(path);
  if (epub && !restrictedTranslation(epub[1])) {
    const [book] = await rows(`SELECT alias FROM books WHERE alias=? AND ${exportableBook}`, [epub[1]]);
    if (book) return "/api/v1/books/" + book.alias + "/download.epub";
  }
  if (/^\/blog\/Attachments\/[^/]+\.(?:jpe?g|png|webp)$/i.test(path)) {
    let legacy: string;
    try { legacy = decodeURIComponent(path.slice("/blog/".length)); } catch { return ""; }
    return importedAttachmentPath(legacy);
  }
  return "";
}
