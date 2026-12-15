import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { indexCoordinates, type ExportBook } from "./bookExportData.js";
import { canonicalTopics } from "./canonicalHadithLocation.js";
import { readingHeading } from "../search/sources.js";

export type EpubEntry = Record<string, any>;

type Coordinates = { h2: string | null; h3: string | null };
export type EpubParent = Coordinates & {
  id: number;
  bookId: number;
  name: string;
  name_en: string | null;
  body: string | null;
  body_en: string | null;
  footnote: string | null;
  footnote_en: string | null;
};

type Basmalah = { text: string | null; text_en: string | null; text_ur: string | null };
type Heading = { number: number; title: string; first: number; last: number };
export type EpubPassage = Heading & { children: Heading[] };
export type EpubSources = {
  verses?: ReadonlyMap<string, string>;
  passages?: ReadonlyMap<string, EpubPassage>;
  basmalah?: Basmalah;
  parents?: (ids: number[]) => Promise<ReadonlyMap<number, EpubParent>>;
  sourceHeadings?: Map<number, Coordinates>;
};

export function usesQuran(book: ExportBook) {
  return book.type === "trans" || book.type === "tafsir";
}

// TOC numbers are MySQL decimals (e.g. "2.00"), surahs are integers, and
// one sharh can cover the same chapter number in several source collections.
export function epubChapterKey(h1: unknown, sourceBookId?: number) {
  const number = h1 == null ? "" : String(Number(h1));
  return sourceBookId == null ? number : sourceBookId + ":" + number;
}

async function chapterHeadings(conn: PoolConnection, book: ExportBook, parentIds: number[], sources: EpubSources) {
  if (book.alias === "index") {
    const coordinates = indexCoordinates();
    return new Map(canonicalTopics.map(t => [coordinates.get(t.id)!.join("/"), t.title_en]));
  }
  const sharh = book.type === "sharh";
  const ids = sharh ? parentIds : [usesQuran(book) ? 0 : book.id];
  const headings = new Map<string, string>();
  if (ids.length) {
    const levels = usesQuran(book) ? "level=1" : "level IN (1,2,3) AND " + readingHeading;
    const [rows] = await conn.query<(RowDataPacket & Coordinates)[]>(
      `SELECT id,bookId,level,h1,h2,h3,title_en,title FROM toc t
       WHERE bookId IN (?) AND ${levels} ORDER BY ordinal,id`, [ids]);
    if (sharh) sources.sourceHeadings = new Map();
    for (const h of rows) {
      let key = epubChapterKey(h.h1, sharh ? h.bookId : undefined);
      if (h.level >= 2) key += "/" + Number(h.h2);
      if (h.level === 3) key += "/" + Number(h.h3);
      const title = h.title_en || h.title || "";
      // Some collections use the same generic label for consecutive sections.
      const generic = h.level > 1 && (!title || title === "Section" || title === "Subsection");
      headings.set(key, generic ? (title || "Section") + " " + Number(h.level === 2 ? h.h2 : h.h3) : title);
      sources.sourceHeadings?.set(Number(h.id), h);
    }
  }
  return headings;
}

export async function epubContent(conn: PoolConnection, book: ExportBook, parentIds: number[]) {
  const [metadata] = await conn.execute<RowDataPacket[]>(
    "SELECT title,title_en,description,death,publisher,published_year FROM books WHERE id=?", [book.id]);
  const sources = await epubSources(conn, book);
  const headings = await chapterHeadings(conn, book, parentIds, sources);
  const parentAliases = new Map<number, string>();
  if (book.type === "sharh" && parentIds.length) {
    const [parents] = await conn.query<RowDataPacket[]>("SELECT id,alias FROM books WHERE id IN (?)", [parentIds]);
    for (const parent of parents) parentAliases.set(parent.id, parent.alias);
  }
  return { metadata: Object.assign({}, book, metadata[0]), headings, parentAliases, sources };
}

// Keep the same parent and child order as Quran Study. Translation passageNum
// identifies the translator's own row, which can be as short as a single ayah.
async function quranPassages(conn: PoolConnection) {
  const [headings] = await conn.query<RowDataPacket[]>(
    `SELECT h1,h2,h3,level,start,end,title_en,title FROM toc
     WHERE bookId=0 AND level IN (2,3) AND quran_subdivision IS NULL
     ORDER BY h1,h2,level,h3,ordinal,id`);
  const passages = new Map<string, EpubPassage>();
  for (const heading of headings) {
    const surah = Number(heading.h1);
    const [firstSurah, first] = String(heading.start).split(":").map(Number);
    const [lastSurah, last] = String(heading.end).split(":").map(Number);
    if (firstSurah !== surah || lastSurah !== surah || !Number.isInteger(first) || !Number.isInteger(last) ||
        first < 0 || first > last || last > 286) continue;
    const title = heading.title_en || heading.title || "";
    if (heading.level === 3) {
      const parent = passages.get(heading.start);
      if (parent?.number === Number(heading.h2) && passages.get(heading.end) === parent)
        parent.children.push({number:Number(heading.h3), title, first, last});
      continue;
    }
    const passage: EpubPassage = {number:Number(heading.h2), title, first, last, children:[]};
    for (let n = first; n <= last; n++) {
      const ref = surah + ":" + n;
      // Match the website's first containing section if two headings overlap.
      if (!passages.has(ref)) passages.set(ref, passage);
    }
  }
  return passages;
}

// Source text belongs to the EPUB, not the public JSON export.
async function epubSources(conn: PoolConnection, book: ExportBook): Promise<EpubSources> {
  if (usesQuran(book)) {
    const [verses] = await conn.query<RowDataPacket[]>("SELECT num,body FROM hadiths WHERE bookId=0");
    const sources: EpubSources = { verses: new Map(verses.map(row => [row.num, row.body])),
      passages: await quranPassages(conn) };
    if (book.type === "trans") {
      const [rows] = await conn.execute<(RowDataPacket & Basmalah)[]>(
        `SELECT text,text_en,text_ur FROM hadiths_commentary
         WHERE bookId=? AND surah=1 AND ayahFrom=1 AND ayahTo=1 ORDER BY passageNum,id LIMIT 1`, [book.id]);
      sources.basmalah = rows[0];
    }
    return sources;
  }
  if (book.type !== "sharh") return {};
  return {
    async parents(ids) {
      const [rows] = await conn.query<(RowDataPacket & EpubParent)[]>(
        `SELECT h.id,h.bookId,h.h2,h.h3,h.body,h.body_en,h.footnote,h.footnote_en,b.name,b.name_en
         FROM hadiths h JOIN books b ON b.id=h.bookId WHERE h.id IN (?)`, [ids]);
      return new Map(rows.map(row => [row.id, row]));
    },
  };
}

// Read a bounded window of sharh entries to look up their source reports in bulk.
// A chapter heading can share a numeric ID with a report. Never quote it as a hadith.
async function* epubEntries(lines: AsyncIterable<string>, sources?: EpubSources) {
  const batch: EpubEntry[] = [];
  async function* flush() {
    const ids = new Set(batch.filter(r => r.kind === "hadith").map(r => Number(r.parentId)));
    const parents = ids.size ? await sources?.parents?.([...ids]) : undefined;
    for (const entry of batch) {
      const parent = entry.kind === "hadith" ? parents?.get(Number(entry.parentId)) : undefined;
      yield { entry, parent: parent?.bookId === Number(entry.sourceBookId) ? parent : undefined };
    }
    batch.length = 0;
  }
  for await (const line of lines) {
    if (!line.startsWith("  {")) continue;
    const entry: EpubEntry = JSON.parse(line.replace(/,$/, ""));
    if (!sources?.parents) yield { entry, parent: undefined };
    else {
      batch.push(entry);
      if (batch.length >= 100) yield* flush();
    }
  }
  if (batch.length) yield* flush();
}

type EpubGroup = { rows: EpubEntry[]; parent?: EpubParent; passage?: EpubPassage };

export async function* epubGroups(lines: AsyncIterable<string>, type: string, sources?: EpubSources): AsyncGenerator<EpubGroup> {
  // Tafsir uses the same headings for navigation but keeps the author's own entries.
  const passages = type === "trans" ? sources?.passages : undefined;
  let group: EpubGroup | undefined;
  for await (const {entry, parent} of epubEntries(lines, sources)) {
    if (!passages) {
      yield {rows:[entry], parent};
      continue;
    }
    // Keep unmapped, non-contiguous or boundary-spanning translations intact.
    const {surah, ayahFrom, ayahTo} = entry;
    let passage = passages.get(surah + ":" + ayahFrom);
    if (ayahTo !== ayahFrom && passages.get(surah + ":" + ayahTo)?.number !== passage?.number)
      passage = undefined;
    const previous = group?.rows.at(-1);
    if (passage && group?.passage?.number === passage.number && previous &&
        previous.surah === surah && Number(previous.ayahTo) + 1 === Number(ayahFrom)) {
      group.rows.push(entry);
      continue;
    }
    if (group) yield group;
    group = {rows:[entry], passage};
  }
  if (group) yield group;
}
