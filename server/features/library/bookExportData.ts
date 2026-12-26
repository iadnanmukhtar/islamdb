import { editorialFields, editorialJoin } from "../reader/fields.js";
import { khattabAlias } from "../../../shared/quran-translation.js";
import type { Connection, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { HttpError } from "../../db.js";
import { canonicalTopics } from "./canonicalHadithLocation.js";
import { indexSourceRows, indexOrder } from "./hadithIndex.js";
import { canonicalTocRevision } from "../../../shared/hadith-toc/revision.js";
import { isReverseSurahOrder } from "../../../shared/tafsir-order.js";
import { numberArticles } from "./introductions.js";
import { bookPath, introductionPath } from "../../../shared/book-path.js";
import { authoredIntroduction, sharhJoin } from "../search/sources.js";
import sharh from "../sharh/services/Sharh.js";

interface ArticleRow extends RowDataPacket {
  id: number; h2: string; title: string | null; title_en: string | null;
  intro: string | null; intro_en: string | null;
}

export interface ExportBook extends RowDataPacket {
  id: number; alias: string; type: string; name: string; name_en: string;
  author: string; author_en: string; virtual: number; revision: string;
  introductions?: Awaited<ReturnType<typeof exportIntroductions>>;
}

export const exportableBook = "((hidden=0 AND type IN ('hadith','sirah','trans','tafsir')) OR type='sharh')";

export async function exportBook(conn: PoolConnection, alias: string) {
  const [books] = await conn.execute<ExportBook[]>(`SELECT id,alias,type,name,name_en,author,author_en,b.virtual,b.surah_dir,
    COALESCE(CAST(content_lastmod AS CHAR),'') revision FROM books b
    WHERE alias=? AND ${exportableBook} LIMIT 1`, [alias]);
  if (!books.length || (books[0].alias === khattabAlias && alias !== khattabAlias)) throw new HttpError(404, "Book not found");
  books[0].revision += ":introduction-chapter-v1";
  if (books[0].type === "sharh") books[0].revision += ":sharh-placement-v1";
  // EPUB chapters and their contents follow the cached JSON entry stream.
  if (isReverseSurahOrder(books[0])) books[0].revision += ":descending-surahs-v2";
  if (alias === "index") {
    // Mapping edits can change an export even when the book timestamp is unchanged.
    const source = indexSourceRows();
    const [sources] = await conn.query<RowDataPacket[]>(`SELECT s.alias,s.bookOrdinal,b.content_lastmod,
      COUNT(*) entries,HEX(BIT_XOR(UNHEX(SHA2(JSON_ARRAY(s.entryId,s.topic,s.number,s.sourceOrdinal),256)))) membership
      FROM (${source.sql}) s JOIN books b ON b.id=s.bookId
      GROUP BY s.alias,s.bookOrdinal,b.content_lastmod ORDER BY s.bookOrdinal,s.alias`, source.args);
    books[0].revision += canonicalTocRevision + JSON.stringify(sources);
  }
  return books[0];
}

export async function exportIntroductions(conn: PoolConnection, book: ExportBook) {
  const [articles] = await conn.execute<ArticleRow[]>(
    `SELECT t.id,t.h2,t.title,t.title_en,t.intro,t.intro_en FROM toc t
     WHERE t.bookId=? AND ${authoredIntroduction} ORDER BY t.h2,t.ordinal,t.id`, [book.id]);
  const base = bookPath(book.type, book.alias);
  return numberArticles(articles.filter(article => article.intro?.trim() || article.intro_en?.trim()))
    .map(row => ({ ...row, level: 2, h1: 0, href: introductionPath(base, row.h2) }));
}

export async function sourceRevisions(conn: PoolConnection, ids: number[]) {
  if (!ids.length) return "";
  const [books] = await conn.query<RowDataPacket[]>(
    "SELECT id,CAST(content_lastmod AS CHAR) revision FROM books WHERE id IN (?) ORDER BY id", [ids]);
  return JSON.stringify(books);
}

// The index has a projected outline instead of rows in the toc table. Use the
// same coordinates for its JSON records and the EPUB's links to those records.
export function indexCoordinates() {
  const counters = new Map<string | null, number>();
  const coordinates = new Map<string, number[]>();
  for (const t of canonicalTopics) {
    const n = (counters.get(t.parent) ?? 0) + 1;
    counters.set(t.parent, n);
    coordinates.set(t.id, [...(coordinates.get(t.parent ?? "") ?? []), n]);
  }
  return coordinates;
}

export async function* exportEntries(conn: PoolConnection, book: ExportBook) {
  const texts = "h.title,h.title_en,h.part,h.part_en,h.chain,h.chain_en,h.body,h.body_en,h.footnote,h.footnote_en,h.gradeText";
  let sql: string;
  let args: (number|string)[] = [book.id];
  if (book.type === "tafsir" || book.type === "trans") {
    sql = `SELECT id,surah,ayahFrom,ayahTo,passageNum,text,text_en,text_ur,footnotes,footnotes_en,footnotes_ur
      FROM hadiths_commentary WHERE bookId=? ORDER BY surah ${isReverseSurahOrder(book) ? "DESC" : "ASC"},ayahFrom,passageNum,id`;
  } else if (book.type === "sharh") {
    // The reader follows the collection's placement, but the quotation and
    // passage URL belong to the original report. Keep repeated placements.
    const fields = "s.id,s.ordinal,s.title,s.title_en,s.page_num,s.text,s.text_en";
    sql = `SELECT e.id,e.kind,e.parentId,e.sourceBookId,hb.alias sourceAlias,e.parentOrdinal,e.num,
        v.id virtualId,v.bookId virtualBookId,v.num virtualNumber,t.h1,t.h2,t.h3,
        e.ordinal,e.title,e.title_en,e.page_num,e.text,e.text_en
      FROM (
        SELECT ${fields},'heading' kind,p.id parentId,p.bookId sourceBookId,p.ordinal parentOrdinal,
          NULL num,p.id tocId,COALESCE(s.ordinal,0) numberOrder
        FROM hdith_toc_sharh s ${sharhJoin} JOIN toc p ON p.id=s.toc_id WHERE b.id=?
        UNION ALL
        SELECT ${fields},'hadith',h.id,h.bookId,h.ordinal,h.num,h.tocId,h.num0
        FROM hdith_hadith_sharh s ${sharhJoin} JOIN hadiths h ON h.id=s.hadith_id WHERE b.id=?
      ) e JOIN books hb ON hb.id=e.sourceBookId
      LEFT JOIN hdith_virtual_sharh_links vl ON e.kind='hadith' AND vl.sharh_id=e.id
      LEFT JOIN hadiths_virtual v ON v.id=vl.virtual_id AND v.hadithId=e.parentId
      JOIN books src ON src.id=COALESCE(v.bookId,e.sourceBookId)
      LEFT JOIN toc t ON t.id=COALESCE(v.tocId,e.tocId)
      ORDER BY src.ordinal,src.id,t.h1,COALESCE(t.h2,0),COALESCE(t.h3,0),e.kind DESC,
        COALESCE(v.num0,e.numberOrder),e.ordinal,e.id`;
    args = [book.id, book.id];
  } else if (book.alias === "index") {
    const source = indexSourceRows();
    const coordinates = indexCoordinates();
    const raw = conn.connection as unknown as Connection;
    const stream = raw.query(`SELECT s.alias collection,s.number collectionNumber,s.topic, h.id sourceId,
      h.bookId sourceBookId,h.num sourceNumber,${texts}
      FROM (${source.sql}) s JOIN hadith_canonical_topics t ON t.id=s.topic
      JOIN hadiths h ON h.id=s.entryId
      ORDER BY ${indexOrder}`, source.args).stream({highWaterMark:8});
    let ordinal = 0;
    for await (const entry of stream) {
      const row = entry as Record<string, any>;
      const [h1,h2,h3] = coordinates.get(row.topic)!;
      yield {...row, ordinal: ++ordinal, num: String(ordinal), h1,h2,h3};
    }
    return;
  } else if (book.virtual) {
    sql = `SELECT v.id,v.num,v.ordinal,v.h1,v.h2,v.h3,h.id sourceId,h.bookId sourceBookId,h.num sourceNumber,
      v.note,v.note_en,${texts} FROM hadiths_virtual v JOIN hadiths h ON h.id=v.hadithId
      WHERE v.bookId=? ORDER BY v.ordinal,v.id`;
  } else {
    sql = `SELECT h.id,h.num,h.ordinal,h.h1,h.h2,h.h3,${editorialFields},${texts} FROM hadiths h ${editorialJoin} WHERE h.bookId=? ORDER BY h.ordinal,h.id`;
  }
  // mysql2 exposes the callback connection behind its promise wrapper for row streaming.
  const raw = conn.connection as unknown as Connection;
  const stream = raw.query(sql, args).stream({highWaterMark: 8});
  for await (const entry of stream) {
    const row = entry as Record<string, any>;
    if (book.type === "sharh") {
      const ref = row.kind === "heading" ? row.id : row.sourceAlias + ":" + row.num;
      row.href = sharh.passageUrl(book, ref, row.kind);
    }
    yield row;
  }
}
