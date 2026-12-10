import { retentionAssignments } from "../../shared/reader-policy-revision.js";
import { CorpusWriterQueue, type WriterOperation } from "./corpusWriterQueue.js";
import type { CacheClaimTrace } from "./cacheClaimTrace.js";
import type { Database, sqlite3 } from "@appthreat/sqlite3";
import { readerCachePolicy } from "../../shared/reader-cache-policy.js";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { logFailure } from "../logFailure.js";

export const retentionSignature = createHash("sha256").update(JSON.stringify([
  "catalog-and-audio-source-slots-v2", Object.entries(retentionAssignments).sort(), readerCachePolicy.pinnedTranslationAlias,
])).digest("hex");

type Entry = {
  generation: number;
  retained: string | null;
  etag?: string;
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

function allRows<Row>(db: Database, sql: string, args: unknown[]) {
  return retryBusy(() => new Promise<Row[]>((resolve, reject) =>
    // Step through SQLITE_DONE before resolving. get() leaves a RETURNING
    // cursor (and its write transaction) open until asynchronous finalization.
    db.all<Row>(sql, args, (err, rows) => (err ? reject(err) : resolve(rows))),
  ));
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
    const initialized = await statement(db, "SELECT 1 FROM pragma_user_version WHERE user_version >= 8");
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
      CREATE TABLE IF NOT EXISTS reader_index_identity(id INTEGER PRIMARY KEY, token TEXT NOT NULL);
      INSERT OR IGNORE INTO reader_index_identity VALUES(1,hex(randomblob(16)));
      CREATE TABLE IF NOT EXISTS corpus_validators(key TEXT PRIMARY KEY,etag TEXT NOT NULL) WITHOUT ROWID;
      CREATE TRIGGER IF NOT EXISTS corpus_validator_forget AFTER DELETE ON corpus BEGIN
        DELETE FROM corpus_validators WHERE key=OLD.key;
      END;
      CREATE TRIGGER IF NOT EXISTS corpus_validator_reclaim AFTER UPDATE OF owner ON corpus WHEN NEW.owner IS NOT NULL BEGIN
        DELETE FROM corpus_validators WHERE key=NEW.key;
      END;
      INSERT OR IGNORE INTO corpus_layer_usage VALUES('static',0);
      CREATE TABLE IF NOT EXISTS corpus_static_slots(slot TEXT PRIMARY KEY,key TEXT UNIQUE NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS corpus_daily(id INTEGER PRIMARY KEY,day INTEGER NOT NULL,path TEXT NOT NULL);
      CREATE TRIGGER IF NOT EXISTS corpus_static_forget AFTER DELETE ON corpus BEGIN
        DELETE FROM corpus_static_slots WHERE key=OLD.key;
      END;
      CREATE TRIGGER IF NOT EXISTS corpus_static_generation AFTER UPDATE OF generation ON reader_state BEGIN
        DELETE FROM corpus WHERE key IN (SELECT key FROM corpus_static_slots);
      END;
      CREATE TABLE IF NOT EXISTS corpus_policy(id INTEGER PRIMARY KEY,signature TEXT NOT NULL);
      -- The fixed signature represents the retention assignments used by schema 7.
      INSERT OR IGNORE INTO corpus_policy VALUES(1,'99b646c6f0c1b311f1741dd2a08f78f1a98c133af10fba183f5d735bf2cc456f');
      CREATE TRIGGER IF NOT EXISTS corpus_policy_change AFTER UPDATE OF signature ON corpus_policy BEGIN
        DELETE FROM corpus WHERE key IN (SELECT key FROM corpus_static_slots);
        DELETE FROM corpus_daily;
      END;
      PRAGMA user_version=8;`,
        (err) => (err ? reject(err) : resolve()),
      ),
    ));
    const policy = await statement<{ signature: string }>(db, "SELECT signature FROM corpus_policy WHERE id=1");
    if (policy?.signature !== retentionSignature)
      await statement(db, "UPDATE corpus_policy SET signature=? WHERE id=1 AND signature<>?", [retentionSignature, retentionSignature]);
    // A WAL reader can serve committed entries even while a write waits on
    // the other process. Sharing SQLite's serialized writer queue stalls hits.
    const reader = await new Promise<Database>((resolve, reject) => {
      const connection = new driver.Database(join(directory, "reader.sqlite"), driver.OPEN_READONLY,
        err => err ? reject(err) : resolve(connection));
    });
    // All commands on this connection, including single writes, must queue
    // behind a transaction until it commits or rolls back.
    const queue = new CorpusWriterQueue();
    const write = <Row = Entry>(sql: string, args: unknown[] = []) => statement<Row>(db, sql, args);
    return {
      writerBacklogged: () => queue.isBacklogged(),
      admitHtmlClaim: queue.admitHtmlClaim.bind(queue),
      readRows: <Row>(sql: string, args: unknown[]) => allRows<Row>(reader, sql, args),
      read: <Row = Entry>(sql: string, args: unknown[] = []) => statement<Row>(reader, sql, args),
      write: (sql: string, args: unknown[] = [], operation: WriterOperation = "statement", trace?: CacheClaimTrace, beforeExecute?: () => void) =>
        queue.enqueue(operation, () => {
          beforeExecute?.();
          return write(sql, args);
        }, trace),
      transaction: <T>(work: (execute: typeof write) => Promise<T>, operation: WriterOperation = "transaction", trace?: CacheClaimTrace) => queue.enqueue(operation, async () => {
        await write("BEGIN IMMEDIATE");
        try {
          const result = await work(write);
          await write("COMMIT");
          return result;
        } catch (error) {
          await write("ROLLBACK").catch(rollbackError => logFailure("Reader cache rollback failed", rollbackError));
          throw error;
        }
      }, trace),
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
