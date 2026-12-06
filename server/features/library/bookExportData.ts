import type { Connection, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { HttpError } from "../../db.js";
import { sharhJoin } from "../search/sources.js";

export interface ExportBook extends RowDataPacket {
  id: number; alias: string; type: string; name: string; name_en: string;
  author: string; author_en: string; virtual: number; revision: string;
}

export async function exportBook(conn: PoolConnection, alias: string) {
  const [books] = await conn.execute<ExportBook[]>(`SELECT id,alias,type,name,name_en,author,author_en,b.virtual,
    COALESCE(CAST(content_lastmod AS CHAR),'') revision FROM books b
    WHERE alias=? AND ((hidden=0 AND type IN ('hadith','sirah','trans','tafsir')) OR type='sharh') LIMIT 1`, [alias]);
  if (!books.length) throw new HttpError(404, "Book not found");
  return books[0];
}

export async function sourceRevisions(conn: PoolConnection, ids: number[]) {
  if (!ids.length) return "";
  const [books] = await conn.query<RowDataPacket[]>(
    "SELECT id,CAST(content_lastmod AS CHAR) revision FROM books WHERE id IN (?) ORDER BY id", [ids]);
  return JSON.stringify(books);
}

export async function* exportEntries(conn: PoolConnection, book: ExportBook) {
  const texts = "h.title,h.title_en,h.part,h.part_en,h.chain,h.chain_en,h.body,h.body_en,h.footnote,h.footnote_en,h.gradeText";
  let sql: string;
  let args = [book.id];
  if (book.type === "tafsir" || book.type === "trans") {
    sql = `SELECT id,surah,ayahFrom,ayahTo,passageNum,text,text_en,text_ur,footnotes,footnotes_en,footnotes_ur
      FROM hadiths_commentary WHERE bookId=? ORDER BY surah,ayahFrom,passageNum,id`;
  } else if (book.type === "sharh") {
    const sources = ["heading", "hadith"].map(kind => {
      const heading = kind === "heading";
      const field = heading ? "toc_id" : "hadith_id";
      return `SELECT s.id,'${kind}' kind,s.${field} parentId,p.bookId sourceBookId,p.h1,p.ordinal parentOrdinal,
        ${heading ? "NULL" : "p.num"} num,s.ordinal,s.title,s.title_en,s.page_num,s.text,s.text_en
        FROM ${heading ? "hdith_toc_sharh" : "hdith_hadith_sharh"} s ${sharhJoin}
        JOIN ${heading ? "toc" : "hadiths"} p ON p.id=s.${field} WHERE b.id=?`;
    });
    sql = sources.join(" UNION ALL ") + " ORDER BY sourceBookId,h1,parentOrdinal,kind,ordinal,id";
    args = [book.id, book.id];
  } else if (book.virtual) {
    sql = `SELECT v.id,v.num,v.ordinal,v.h1,v.h2,v.h3,h.id sourceId,h.bookId sourceBookId,h.num sourceNumber,
      v.note,v.note_en,${texts} FROM hadiths_virtual v JOIN hadiths h ON h.id=v.hadithId
      WHERE v.bookId=? ORDER BY v.ordinal,v.id`;
  } else {
    sql = `SELECT h.id,h.num,h.ordinal,h.h1,h.h2,h.h3,${texts} FROM hadiths h WHERE h.bookId=? ORDER BY h.ordinal,h.id`;
  }
  // mysql2 exposes the callback connection behind its promise wrapper for row streaming.
  const raw = conn.connection as unknown as Connection;
  const stream = raw.query(sql, args).stream({highWaterMark: 8});
  for await (const row of stream) yield row as Record<string, any>;
}
