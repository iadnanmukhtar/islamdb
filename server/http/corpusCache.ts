// Shared by the API and the server-side HTML renderer. Both processes open the
// same SQLite file, so editor invalidation fences in-flight renders as well.
import type sqlite3 from "sqlite3";
import { createRequire } from "node:module";
import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";
import { logFailure } from "../logFailure.js";

const compress = promisify(gzip),
  expand = promisify(gunzip);
export const corpusLifetime = 72 * 60 * 60_000;
const capacity = 8 * 1024 ** 3;
type Entry = {
  generation: number;
  revision: number;
  owner: string | null;
  until: number;
  body: Buffer | null;
};
type DB = sqlite3.Database;
function statement(db: DB, sql: string, args: unknown[] = []) {
  return new Promise<Entry | undefined>((resolve, reject) =>
    // Step through SQLITE_DONE before resolving. get() leaves a RETURNING
    // cursor (and its write transaction) open until asynchronous finalization.
    db.all<Entry>(sql, args, (err, rows) => (err ? reject(err) : resolve(rows[0]))),
  );
}
const builds = new Map<string, Promise<unknown>>();
let opening: Promise<DB> | undefined;
async function open(directory: string) {
  await mkdir(directory, { recursive: true });
  const driver: typeof sqlite3 = createRequire(
    join(process.cwd(), "package.json"),
  )("sqlite3");
  const db = await new Promise<DB>((resolve, reject) => {
    const connection = new driver.Database(
      join(directory, "reader.sqlite"),
      (err) => (err ? reject(err) : resolve(connection)),
    );
  });
  db.serialize();
  try {
    await new Promise<void>((resolve, reject) =>
      db.exec(
        `
      PRAGMA busy_timeout=5000;
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS reader_state(id INTEGER PRIMARY KEY,generation INTEGER NOT NULL);
      INSERT OR IGNORE INTO reader_state VALUES(1,1);
      CREATE TABLE IF NOT EXISTS corpus(key TEXT PRIMARY KEY, revision INTEGER NOT NULL, owner TEXT, until INTEGER NOT NULL, body BLOB);
      CREATE INDEX IF NOT EXISTS corpus_expiry ON corpus(until) WHERE body IS NOT NULL;
      CREATE TABLE IF NOT EXISTS corpus_usage(id INTEGER PRIMARY KEY,bytes INTEGER NOT NULL);
      INSERT OR IGNORE INTO corpus_usage VALUES(1,0);
      CREATE TRIGGER IF NOT EXISTS corpus_size_update AFTER UPDATE OF body ON corpus BEGIN
        UPDATE corpus_usage SET bytes=bytes+coalesce(length(NEW.body),0)-coalesce(length(OLD.body),0) WHERE id=1;
      END;
      CREATE TRIGGER IF NOT EXISTS corpus_size_delete AFTER DELETE ON corpus WHEN OLD.body IS NOT NULL BEGIN
        UPDATE corpus_usage SET bytes=bytes-length(OLD.body) WHERE id=1;
      END;`,
        (err) => (err ? reject(err) : resolve()),
      ),
    );
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}
function store(directory: string) {
  return (opening ??= open(directory).catch((error) => {
    opening = undefined;
    throw error;
  }));
}
export async function invalidateCorpus(directory: string) {
  await statement(
    await store(directory),
    "UPDATE reader_state SET generation=generation+1 WHERE id=1",
  );
}

export async function cacheCorpus<T>(
  directory: string,
  identity: unknown[],
  build: () => Promise<T>,
  metric?: (name: string) => void,
): Promise<T> {
  const key = createHash("sha256")
    .update(JSON.stringify(identity))
    .digest("hex");
  const owner = randomUUID();
  let db: DB;
  try {
    db = await store(directory);
    for (;;) {
      const now = Date.now();
      const entry = await statement(
        db,
        `SELECT generation,revision,owner,until,
        CASE WHEN revision=generation AND until>? THEN body END AS body
        FROM reader_state LEFT JOIN corpus ON key=? WHERE reader_state.id=1`,
        [now, key],
      );
      if (!entry) throw Error("Missing reader cache generation");
      if (entry.revision === entry.generation && entry.until > now) {
        if (entry.body) {
          try {
            const value = JSON.parse((await expand(entry.body)).toString());
            metric?.("hit");
            return value;
          } catch {
            await statement(
              db,
              "DELETE FROM corpus WHERE key=? AND revision=? AND until=? AND owner IS NULL",
              [key, entry.revision, entry.until],
            );
            continue;
          }
        }
        const pending = entry.owner && builds.get(entry.owner);
        if (pending) {
          metric?.("coalesced");
          return pending as Promise<T>;
        }
        await delay(100);
        continue;
      }
      const claimed = await statement(
        db,
        `INSERT INTO corpus(key,revision,owner,until)
        SELECT ?,generation,?,? FROM reader_state WHERE id=1 AND generation=?
        ON CONFLICT(key) DO UPDATE SET revision=excluded.revision,owner=excluded.owner,until=excluded.until,body=NULL
        WHERE corpus.until<=? OR corpus.revision<>excluded.revision RETURNING owner`,
        [key, owner, now + 60_000, entry.generation, now],
      );
      if (claimed) break;
    }
  } catch (error) {
    logFailure("Reader disk cache unavailable", error);
    return build();
  }
  metric?.("miss");
  const pending = Promise.resolve().then(build);
  builds.set(owner, pending);
  try {
    const data = await pending;
    const body = await compress(JSON.stringify(data));
    await statement(
      db,
      "UPDATE corpus SET body=?,until=?,owner=NULL WHERE key=? AND owner=?",
      [body, Date.now() + corpusLifetime, key, owner],
    );
    // Reclaim in small batches and only touch the expiry index when over budget.
    // SQLite reuses freed pages for later entries.
    while (
      await statement(db, "SELECT id FROM corpus_usage WHERE bytes>?", [
        capacity,
      ])
    )
      await statement(
        db,
        "DELETE FROM corpus WHERE key IN (SELECT key FROM corpus WHERE body IS NOT NULL ORDER BY until LIMIT 256)",
      );
    return data;
  } catch (error) {
    await statement(db, "DELETE FROM corpus WHERE key=? AND owner=?", [
      key,
      owner,
    ]).catch((e) => logFailure("Reader cache cleanup failed", e));
    // If only persistence failed, the generated response is still usable.
    const data = await pending;
    logFailure("Reader disk cache write failed", error);
    return data;
  } finally {
    builds.delete(owner);
  }
}
