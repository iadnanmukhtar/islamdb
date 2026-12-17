import { bookPath } from "../../../shared/book-path.js";
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { HttpError, pool, settings } from "../../db.js";
import { exportBook, exportEntries, exportIntroductions, sourceRevisions, type ExportBook } from "./bookExportData.js";
import { writeBookEpub } from "./bookEpub.js";
import { epubContent, usesQuran } from "./epub-sources.js";

type Format = "json" | "epub";
type Manifest = {digest: string; revision: string; sources: number[]; sourceRevision: string; headingBooks?: number[]};
const epubEdition = "reader12";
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

// Headings and source quotations aren't in the JSON. Include the owning
// collection's revision without rereading the text on warm hits.
async function epubDigest(conn: PoolConnection, book: ExportBook, saved: Manifest) {
  const revision = usesQuran(book) ? await sourceRevisions(conn, [0]) :
    book.type === "sharh" ? saved.sourceRevision : book.revision;
  return revision ? createHash("sha256").update(saved.digest).update(revision).digest("hex") : saved.digest;
}
function cachePath(dir: string, digest: string, edition: string) {
  return join(dir, digest + (edition === "json" ? ".json" : "." + edition + ".epub"));
}

async function writeJson(conn: PoolConnection, book: ExportBook, dir: string, temp: string) {
  const hash = createHash("sha256");
  const sources = new Set<number>();
  const headingBooks = new Set<number>();
  const {revision, virtual, surah_dir, introductions, ...metadata} = book;
  function chunk(text: string) {
    hash.update(text);
    return text;
  }
  async function* document() {
    const chapter = introductions?.length ? {
      introductionChapter: {level:1, h1:0, title:"المقدمة", title_en:"Introduction",
        href:bookPath(book.type, book.alias) + "/introduction",
        sections:introductions.map(article => article.id)},
      introductions,
    } : {};
    const header = JSON.stringify({book:metadata, ...chapter});
    yield chunk(header.slice(0, -1) + ',"entries":[\n');
    let first = true;
    for await (const row of exportEntries(conn, book)) {
      const entry = JSON.stringify(row);
      if (row.sourceBookId != null) sources.add(Number(row.sourceBookId));
      if (book.type === "sharh") headingBooks.add(Number(row.virtualBookId ?? row.sourceBookId));
      yield chunk((first ? "" : ",\n") + "  " + entry);
      first = false;
    }
    if (first) throw new HttpError(404, "No published book entries");
    yield chunk("\n]}\n");
  }
  await pipeline(document(), createWriteStream(temp, {flags:"wx"}));
  const digest = hash.digest("hex");
  const json = cachePath(dir, digest, "json");
  try { await stat(json); } catch (error) {
    if (!missing(error)) throw error;
    await rename(temp, json);
  }
  // A virtual collection can change headings independently of the quoted books.
  for (const id of headingBooks) sources.add(id);
  const ids = [...sources];
  return {digest, revision, sources:ids, sourceRevision:await sourceRevisions(conn, ids),
    headingBooks:headingBooks.size ? [...headingBooks] : undefined};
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
    book.introductions = await exportIntroductions(conn, book);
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
    let epub: string | undefined;
    if (format === "epub") {
      epub = cachePath(dir, await epubDigest(conn, book, saved), epubEdition);
      try { await stat(epub); } catch (error) {
        if (!missing(error)) throw error;
        const {metadata, headings, sources} = await epubContent(conn, book, saved.headingBooks ?? saved.sources);
        // Only sharh needs further database reads during rendering.
        if (!sources.parents) {
          await conn.commit();
          transaction = false;
        }
        await writeBookEpub(temp, cachePath(dir, saved.digest, "json"), metadata, headings, sources);
        await rename(temp, epub);
      }
    }
    if (transaction) {
      await conn.commit();
      transaction = false;
    }
    for (const name of await readdir(dir))
      if (/^[a-f0-9]{64}\.(?:reader\d+\.)?(epub|json)$/.test(name) &&
          (name.endsWith(".json") ? name !== saved.digest + ".json" : epub && join(dir, name) !== epub))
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
          const edition = format === "epub" ? epubEdition : "json";
          const digest = format === "epub" ? await epubDigest(conn, book, saved) : saved.digest;
          const file = await open(cachePath(dir, digest, edition));
          return {file, digest, edition, name:book.alias + "." + format};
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
