import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { HttpError, pool, settings } from "../../db.js";
import { exportBook, exportEntries, sourceRevisions, type ExportBook } from "./bookExportData.js";
import { canonicalTopics } from "./canonicalHadithLocation.js";
import { writeBookEpub } from "./bookEpub.js";

export const epubEdition = "reader5";

type Format = "json" | "epub";
type Manifest = {digest: string; revision: string; sources: number[]; sourceRevision: string};
const cache = () => join(settings.publication.stateDir, "cache", "book-downloads", "v1");
const pending = new Map<string, Promise<void>>();
let queue = Promise.resolve();

function missing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}
async function manifest(dir: string): Promise<Manifest | undefined> {
  try { return JSON.parse(await readFile(join(dir, "manifest.json"), "utf8")); }
  catch (error) { if (!missing(error)) throw error; }
}
async function current(conn: PoolConnection, book: ExportBook, saved?: Manifest) {
  return saved && saved.revision === book.revision &&
    saved.sourceRevision === await sourceRevisions(conn, saved.sources);
}
function cachePath(dir: string, digest: string, format: Format) {
  return join(dir, digest + (format === "epub" ? "." + epubEdition + ".epub" : ".json"));
}

async function writeJson(conn: PoolConnection, book: ExportBook, dir: string, temp: string) {
  const hash = createHash("sha256");
  const sources = new Set<number>();
  const {revision, virtual, ...metadata} = book;
  async function* document() {
    yield '{"book":' + JSON.stringify(metadata) + ',"entries":[\n';
    let first = true;
    for await (const row of exportEntries(conn, book)) {
      const entry = JSON.stringify(row);
      if (row.sourceBookId != null) sources.add(Number(row.sourceBookId));
      hash.update(entry).update("\n");
      yield (first ? "" : ",\n") + "  " + entry;
      first = false;
    }
    if (first) throw new HttpError(404, "No published book entries");
    yield "\n]}\n";
  }
  await pipeline(document(), createWriteStream(temp, {flags:"wx"}));
  const digest = hash.digest("hex");
  const json = cachePath(dir, digest, "json");
  try { await stat(json); } catch (error) {
    if (!missing(error)) throw error;
    await rename(temp, json);
  }
  const ids = [...sources];
  return {digest, revision, sources:ids, sourceRevision:await sourceRevisions(conn, ids)};
}

async function generate(alias: string, format: Format) {
  const conn = await pool.getConnection();
  let locked = false;
  let transaction = false;
  let temp: string | undefined;
  try {
    // One cold build across API workers. Warm transfers never take this lock.
    const [lock] = await conn.query<RowDataPacket[]>("SELECT GET_LOCK('islamdb.book-downloads',60) acquired");
    if (!lock[0].acquired) throw new HttpError(503, "Book generation busy. Please retry.");
    locked = true;
    await conn.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await conn.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
    transaction = true;
    const book = await exportBook(conn, alias);
    const dir = join(cache(), String(book.id));
    await mkdir(dir, {recursive:true});
    // Only the build lock holder writes here. Reclaim interrupted partial builds.
    for (const name of await readdir(dir))
      if (name.endsWith(".partial")) await rm(join(dir, name), {force:true});
    temp = join(dir, randomUUID() + ".partial");
    let saved = await manifest(dir);
    if (!saved || !await current(conn, book, saved) ||
        !await stat(cachePath(dir, saved.digest, "json")).catch(error => { if (!missing(error)) throw error; })) {
      saved = await writeJson(conn, book, dir, temp);
      await writeFile(temp, JSON.stringify(saved));
      await rename(temp, join(dir, "manifest.json"));
    }
    await conn.commit();
    transaction = false;
    if (format === "epub") {
      const epub = cachePath(dir, saved.digest, format);
      try { await stat(epub); } catch (error) {
        if (!missing(error)) throw error;
        const [metadata] = await conn.execute<RowDataPacket[]>(
          "SELECT title,title_en,description,death,publisher,published_year FROM books WHERE id=?", [book.id]);
        const [headings] = await conn.execute<RowDataPacket[]>(
          "SELECT h1,title_en,title FROM toc WHERE bookId=? AND level=1 ORDER BY ordinal,id",
          [["trans","tafsir"].includes(book.type) ? 0 : book.id]);
        const parentBooks = book.type === "sharh" && saved.sources.length
          ? (await conn.query<RowDataPacket[]>("SELECT id,alias FROM books WHERE id IN (?)", [saved.sources]))[0] : [];
        await writeBookEpub(temp, cachePath(dir, saved.digest, "json"), Object.assign({}, book, metadata[0]),
          book.alias === "index" ? new Map(canonicalTopics.filter(t => !t.parent).map((t,i) => [String(i+1),t.title_en]))
            : new Map(headings.map(h => [String(h.h1), h.title_en || h.title])),
          new Map(parentBooks.map(b => [Number(b.id), b.alias])));
        await rename(temp, epub);
      }
    }
    for (const name of await readdir(dir))
      if (/^[a-f0-9]{64}\.(?:reader\d+\.)?(epub|json)$/.test(name) &&
          name !== saved.digest + ".json" && name !== saved.digest + "." + epubEdition + ".epub")
        await rm(join(dir, name), {force:true});
  } finally {
    try {
      if (transaction) await conn.rollback();
      if (locked) await conn.query("SELECT RELEASE_LOCK('islamdb.book-downloads')");
    } finally {
      conn.release();
      if (temp) await rm(temp, {force:true});
    }
  }
}

export async function bookDownload(alias: string, format: Format) {
  for (;;) {
    const conn = await pool.getConnection();
    try {
      const book = await exportBook(conn, alias);
      const dir = join(cache(), String(book.id));
      const saved = await manifest(dir);
      if (saved && await current(conn, book, saved)) {
        try {
          const file = await open(cachePath(dir, saved.digest, format));
          return {file, digest:saved.digest, name:book.alias + "." + format};
        } catch (error) { if (!missing(error)) throw error; }
      }
    } finally { conn.release(); }
    const key = JSON.stringify([alias, format]);
    let work = pending.get(key);
    if (!work) {
      work = queue.then(() => generate(alias, format)).finally(() => pending.delete(key));
      pending.set(key, work);
      queue = work.catch(() => {});
    }
    await work;
  }
}
