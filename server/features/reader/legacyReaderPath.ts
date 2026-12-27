import { restrictedTranslation } from "../../../shared/quran-translation.js";
import { rows } from "../../db.js";
import { canonicalVirtualReport } from "../hadith/virtualReport.js";
import { exportableBook } from "../library/bookExportData.js";
import { canonicalBookPath } from "../library/books.js";
import { sharhJoin } from "../search/sources.js";

// Old Misc identifiers carry the collection number, not necessarily the
// number of the source report currently linked to that collection.
const collections = new Map([
  ["sat", "ahmad-topical"], ["blg", "bulugh"], ["mishkat", "mishkat"],
  ["adhkar", "adhkar"], ["hisn", "hisn"], ["mujtaba", "mujtaba"],
]);

async function virtualReportPath(alias: string, number: string, commentary?: string) {
  const [entry] = await rows(
    `SELECT v.num,h.num sourceNumber,source.alias sourceAlias,h.id
     FROM books owner JOIN hadiths_virtual v ON v.bookId=owner.id
     LEFT JOIN hadiths h ON h.id=v.hadithId LEFT JOIN books source ON source.id=h.bookId
     WHERE owner.alias=? AND owner.hidden=0 AND owner.type='hadith' AND owner.virtual=1
       AND v.num=? AND ${canonicalVirtualReport("v")}`, [alias, number]);
  if (!entry) return "";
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
  const misc = /^\/(?:sharh\/([\w-]+)\/)?misc:([a-z]+)-(\d+[a-z]?)\/?$/.exec(path);
  if (misc) {
    const alias = collections.get(misc[2]);
    if (alias) return virtualReportPath(alias, misc[3], misc[1]);
  }
  const similar = /^\/reader\/hadith\/([a-z][\w-]*)\/similar\/(i?\d+(?:[.-]\d+)?[a-z]*)\/?$/.exec(path);
  if (similar) {
    const [, alias, number] = similar;
    const [entry] = await rows(`SELECT h.num FROM books b JOIN hadiths h ON h.bookId=b.id
      WHERE b.alias=? AND b.hidden=0 AND b.type='hadith' AND b.virtual=0 AND h.num=? LIMIT 1`, [alias, number]);
    const target = entry ? "/" + alias + ":" + entry.num : await virtualReportPath(alias, number);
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
    // Only expose an unambiguous imported asset still used in a published post.
    const media = await rows(
      "SELECT DISTINCT i.media_id FROM community_blog_media_imports i WHERE i.legacy_path=? AND EXISTS (" +
      "SELECT 1 FROM community_posts p WHERE p.author_uid=i.user_uid AND p.status='published' AND " +
      "(p.public_cover_url=CONCAT('/community/media/',i.media_id) OR LOCATE(CONCAT('/community/media/',i.media_id),p.public_markdown)>0)) LIMIT 2",
      [legacy]);
    if (media.length === 1) return "/api/v1/community/media/" + media[0].media_id;
  }
  return "";
}
