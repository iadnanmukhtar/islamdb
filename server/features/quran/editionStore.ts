import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { access, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import sqlite3 from "sqlite3";
import { settings } from "../../../scripts/config.js";
import runtime from "../../runtime.js";
import { logFailure } from "../../logFailure.js";
import Books from "../library/services/Books.js";

// Upgraded installations can already have immutable published files at this path.
const previous = join(homedir(), ".hadithdb", "cache", "quran-reader-v1.sqlite");
const filename = existsSync(previous) ? previous : join(settings.publication.stateDir, "cache", "quran-reader-v1.sqlite");
let opening: Promise<sqlite3.Database> | undefined;

async function open() {
  await mkdir(dirname(filename), { recursive: true });
  const db = await new Promise<sqlite3.Database>((resolve, reject) => {
    const connection = new sqlite3.Database(filename, error => error ? reject(error) : resolve(connection));
  });
  db.configure("busyTimeout", 10000);
  try {
    await new Promise<void>((resolve, reject) => db.exec(`
      CREATE TABLE IF NOT EXISTS reader_objects(hash TEXT PRIMARY KEY, encoded BLOB NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS reader_editions(book TEXT PRIMARY KEY, version INTEGER NOT NULL, manifest TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS downloads (
        book TEXT NOT NULL, version INTEGER NOT NULL, resource TEXT NOT NULL,
        body TEXT, checked INTEGER DEFAULT 0, owner TEXT, expires INTEGER DEFAULT 0,
        PRIMARY KEY(book, version, resource)
      );
      CREATE TRIGGER IF NOT EXISTS discard_old_editions AFTER UPDATE OF body ON downloads
      WHEN NEW.book='' AND OLD.body IS NOT NEW.body BEGIN
        DELETE FROM downloads WHERE book<>'' AND NOT EXISTS (
          SELECT 1 FROM json_each(NEW.body) WHERE key=downloads.book AND value=downloads.version
        );
      END;`, error => error ? reject(error) : resolve()));
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}

function database() {
  return opening ??= open().catch(error => { opening = undefined; throw error; });
}

async function get<Row>(sql: string, key: string) {
  const db = await database();
  return new Promise<Row | undefined>((resolve, reject) =>
    db.get<Row>(sql, key, (error, row) => error ? reject(error) : resolve(row)));
}

export const edition = (book: string) => get<{manifest: string}>("SELECT manifest FROM reader_editions WHERE book=?", book);
export const editionObject = (hash: string) => get<{encoded: Buffer}>("SELECT encoded FROM reader_objects WHERE hash=?", hash);

// Old installations also store versioned downloads in this file. Rotate their
// catalog after a committed edit so the existing trigger discards stale payloads.
export async function catalogChanged() {
  try {
    if (!opening) await access(filename);
    const db = await database();
    const run = (sql: string, ...values: (number | string)[]) => new Promise<void>((resolve, reject) =>
      db.run(sql, values, error => error ? reject(error) : resolve()));
    const owner = randomUUID();
    await run(`INSERT INTO downloads(book,version,resource,owner,expires) VALUES('',0,'versions',?,?)
      ON CONFLICT(book,version,resource) DO UPDATE SET checked=0,owner=excluded.owner,expires=excluded.expires`,
      owner, Date.now()+60000);
    try {
      const books = await runtime.query("SELECT alias,content_lastmod,lastmod FROM books WHERE alias='quran' OR (hidden=0 AND type IN ('trans','tafsir'))");
      if (!books.some(book => book.alias === 'quran')) throw Error("Quran edition missing from book catalog.");
      const versions = Object.fromEntries(books.map(book => [book.alias, Books.bookVersion(book)]));
      await run("UPDATE downloads SET body=?,checked=?,owner=NULL,expires=0 WHERE book='' AND version=0 AND resource='versions' AND owner=?",
        JSON.stringify(versions), Date.now(), owner);
    } finally {
      await run("UPDATE downloads SET owner=NULL,expires=0 WHERE owner=?", owner);
    }
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
      logFailure("Could not refresh download versions", error);
  }
}
