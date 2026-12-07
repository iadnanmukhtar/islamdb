import type { Database, sqlite3 } from "@appthreat/sqlite3";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { logFailure } from "../logFailure.js";

type Entry = {
  generation: number;
  retained: string | null;
  pressure: number;
  edit: number;
  revision: number;
  owner: string | null;
  until: number;
  body: Buffer | null;
};
// WAL permits a single writer across API and reader processes. Back off outside
// SQLite so a transient lock doesn't occupy a libuv thread for the whole wait.
async function retryBusy<T>(operation: () => Promise<T>): Promise<T> {
  const deadline = performance.now() + 20_000;
  let backoff = 25;
  for (;;) {
    try {
      return await operation();
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== "SQLITE_BUSY" || performance.now() >= deadline) throw error;
      await delay(backoff + Math.random() * backoff);
      backoff = Math.min(250, backoff * 2);
    }
  }
}

function queryRows<Row>(db: Database, sql: string, args: unknown[]) {
  return new Promise<Row[]>((resolve, reject) =>
    // Step through SQLITE_DONE before resolving. get() leaves a RETURNING
    // cursor (and its write transaction) open until asynchronous finalization.
    db.all<Row>(sql, args, (err, rows) => (err ? reject(err) : resolve(rows))),
  );
}
function allRows<Row>(db: Database, sql: string, args: unknown[]) {
  return retryBusy(() => queryRows<Row>(db, sql, args));
}
async function statement<Row = Entry>(db: Database, sql: string, args: unknown[] = []): Promise<Row | undefined> {
  return (await allRows<Row>(db, sql, args))[0];
}
async function open(directory: string) {
  await mkdir(directory, { recursive: true });
  const driver: sqlite3 = createRequire(
    join(process.cwd(), "package.json"),
  )("@appthreat/sqlite3").default;
  const db = await new Promise<Database>((resolve, reject) => {
    const connection = new driver.Database(
      join(directory, "reader.sqlite"),
      (err) => (err ? reject(err) : resolve(connection)),
    );
  });
  db.serialize();
  try {
    // Catch short peer transactions inside SQLite before backing off in JS.
    // Only the head of this process's write queue can occupy a worker here.
    db.configure("busyTimeout", 100);
    // Let SQLite reclaim oversized WAL files on its next normal reset without
    // forcing a checkpoint while readers are active.
    await statement(db, "PRAGMA journal_size_limit=67108864");
    // After initial setup a restarted worker can open a warm cache without
    // acquiring a writer lock for the schema or its seed rows.
    const initialized = await statement(db, "SELECT 1 FROM pragma_user_version WHERE user_version >= 4");
    if (!initialized) await retryBusy(() => new Promise<void>((resolve, reject) =>
      db.exec(
        `
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS reader_state(id INTEGER PRIMARY KEY,generation INTEGER NOT NULL);
      INSERT OR IGNORE INTO reader_state VALUES(1,1);
      CREATE TABLE IF NOT EXISTS corpus(key TEXT PRIMARY KEY, revision INTEGER NOT NULL, owner TEXT, until INTEGER NOT NULL, body BLOB);
      CREATE TABLE IF NOT EXISTS corpus_dependencies(key TEXT,tag TEXT,PRIMARY KEY(key,tag)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS corpus_by_tag ON corpus_dependencies(tag);
      CREATE TABLE IF NOT EXISTS corpus_edits(seq INTEGER PRIMARY KEY AUTOINCREMENT,tag TEXT UNIQUE NOT NULL);
      CREATE TRIGGER IF NOT EXISTS corpus_edit AFTER INSERT ON corpus_edits BEGIN
        DELETE FROM corpus WHERE key IN (SELECT key FROM corpus_dependencies WHERE tag=NEW.tag);
      END;
      CREATE TRIGGER IF NOT EXISTS corpus_key_edit AFTER INSERT ON corpus_edits WHEN NEW.tag LIKE 'key:%' BEGIN
        DELETE FROM corpus WHERE key=substr(NEW.tag,5);
      END;
      CREATE TRIGGER IF NOT EXISTS corpus_forget AFTER DELETE ON corpus BEGIN
        DELETE FROM corpus_dependencies WHERE key=OLD.key;
      END;
      CREATE TRIGGER IF NOT EXISTS corpus_reclaim AFTER UPDATE OF owner ON corpus WHEN NEW.owner IS NOT NULL BEGIN
        DELETE FROM corpus_dependencies WHERE key=NEW.key;
      END;
      CREATE INDEX IF NOT EXISTS corpus_expiry ON corpus(until) WHERE body IS NOT NULL;
      CREATE TABLE IF NOT EXISTS corpus_usage(id INTEGER PRIMARY KEY,bytes INTEGER NOT NULL);
      INSERT OR IGNORE INTO corpus_usage VALUES(1,0);
      CREATE TRIGGER IF NOT EXISTS corpus_size_update AFTER UPDATE OF body ON corpus BEGIN
        UPDATE corpus_usage SET bytes=bytes+coalesce(length(NEW.body),0)-coalesce(length(OLD.body),0) WHERE id=1;
      END;
      CREATE TRIGGER IF NOT EXISTS corpus_size_delete AFTER DELETE ON corpus WHEN OLD.body IS NOT NULL BEGIN
        UPDATE corpus_usage SET bytes=bytes-length(OLD.body) WHERE id=1;
      END;
      CREATE TABLE IF NOT EXISTS reader_grade_jobs(document TEXT,job TEXT,PRIMARY KEY(document,job)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS reader_grade_jobs_by_job ON reader_grade_jobs(job);
      -- Keys written before this migration have no layer in their digest.
      -- Register them on first use, without rewriting or scanning cached bodies.
      CREATE TABLE IF NOT EXISTS corpus_retention(
        key TEXT PRIMARY KEY, layer TEXT NOT NULL, saved INTEGER NOT NULL, bytes INTEGER NOT NULL,
        edit_driven INTEGER NOT NULL DEFAULT 0
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS corpus_retention_age ON corpus_retention(layer,saved);
      CREATE TABLE IF NOT EXISTS corpus_layer_usage(layer TEXT PRIMARY KEY,bytes INTEGER NOT NULL);
      INSERT OR IGNORE INTO corpus_layer_usage VALUES('api',0),('html',0);
      CREATE TRIGGER IF NOT EXISTS corpus_retention_add AFTER INSERT ON corpus_retention BEGIN
        UPDATE corpus_layer_usage SET bytes=bytes+NEW.bytes WHERE layer=NEW.layer;
      END;
      CREATE TRIGGER IF NOT EXISTS corpus_retention_remove AFTER DELETE ON corpus_retention BEGIN
        UPDATE corpus_layer_usage SET bytes=bytes-OLD.bytes WHERE layer=OLD.layer;
      END;
      CREATE TRIGGER IF NOT EXISTS corpus_retention_forget AFTER DELETE ON corpus BEGIN
        DELETE FROM corpus_retention WHERE key=OLD.key;
      END;
      CREATE TRIGGER IF NOT EXISTS corpus_retention_reclaim AFTER UPDATE OF owner ON corpus WHEN NEW.owner IS NOT NULL BEGIN
        DELETE FROM corpus_retention WHERE key=NEW.key;
      END;
      -- One full digest per fixed slot bounds the cost of one-off requests.
      CREATE TABLE IF NOT EXISTS corpus_candidates(slot INTEGER PRIMARY KEY, key TEXT NOT NULL);
      PRAGMA user_version=4;`,
        (err) => (err ? reject(err) : resolve()),
      ),
    ));
    // A WAL reader can serve committed entries even while a write waits on
    // the other process. Sharing SQLite's serialized writer queue stalls hits.
    const reader = await new Promise<Database>((resolve, reject) => {
      const connection = new driver.Database(join(directory, "reader.sqlite"), driver.OPEN_READONLY,
        err => err ? reject(err) : resolve(connection));
    });
    // All commands on this connection, including single writes, must queue
    // behind a transaction until it commits or rolls back.
    let lastWrite: Promise<void> = Promise.resolve();
    function enqueue<T>(work: () => Promise<T>) {
      const result = lastWrite.then(work);
      lastWrite = result.then(() => {}, () => {});
      return result;
    }
    // A cold reader request can build directly. Abandon an optional write before
    // execution if the writer queue stalls. Once started, SQLite must finish
    // the statement so a successful lease always has an owner to publish it.
    function tryReaderWrite(sql: string, args: unknown[]): Promise<Entry | undefined | "busy"> {
      return new Promise((resolve, reject) => {
        let expired = false;
        const timer = setTimeout(() => { expired = true; resolve("busy"); }, 250);
        enqueue(async () => {
          clearTimeout(timer);
          if (expired) return;
          try {
            resolve((await queryRows<Entry>(db, sql, args))[0]);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "SQLITE_BUSY") resolve("busy");
            else reject(error);
          }
        }).catch(reject);
      });
    }
    const write = <Row = Entry>(sql: string, args: unknown[] = []) => statement<Row>(db, sql, args);
    // First visits under pressure only need a digest. Combine concurrent
    // observations into one commit and use the same short optional-write budget.
    let observations: { slots: Map<number, string>; done: Promise<void> } | undefined;
    function rememberCandidate(slot: number, key: string) {
      if (!observations) {
        const slots = new Map<number, string>();
        const done = new Promise<void>(resolve => setImmediate(resolve)).then(async () => {
          observations = undefined;
          await tryReaderWrite(`INSERT INTO corpus_candidates(slot,key)
            SELECT value->>0,value->>1 FROM json_each(?) WHERE true
            ON CONFLICT(slot) DO UPDATE SET key=excluded.key`, [JSON.stringify([...slots])]);
        });
        observations = {slots, done};
      }
      observations.slots.set(slot, key);
      return observations.done;
    }
    return {
      tryReaderWrite, rememberCandidate,
      readRows: <Row>(sql: string, args: unknown[]) => allRows<Row>(reader, sql, args),
      read: <Row = Entry>(sql: string, args: unknown[] = []) => statement<Row>(reader, sql, args),
      write: (sql: string, args: unknown[] = []) => enqueue(() => write(sql, args)),
      transaction: <T>(work: (execute: typeof write) => Promise<T>) => enqueue(async () => {
        await write("BEGIN IMMEDIATE");
        try {
          const result = await work(write);
          await write("COMMIT");
          return result;
        } catch (error) {
          await write("ROLLBACK").catch(rollbackError => logFailure("Reader cache rollback failed", rollbackError));
          throw error;
        }
      }),
    };
  } catch (err) {
    db.close();
    throw err;
  }
}
export type CorpusStore = Awaited<ReturnType<typeof open>>;
const stores = new Map<string, Promise<CorpusStore>>();

export function openCorpus(directory: string) {
  const path = resolve(directory);
  const existing = stores.get(path);
  if (existing) return existing;
  const opening = open(path).catch(error => {
    stores.delete(path);
    throw error;
  });
  stores.set(path, opening);
  return opening;
}
