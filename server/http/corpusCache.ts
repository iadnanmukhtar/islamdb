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
  edit: number;
  revision: number;
  owner: string | null;
  until: number;
  body: Buffer | null;
};
type DB = sqlite3.Database;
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

function statement(db: DB, sql: string, args: unknown[] = []) {
  return retryBusy(() => new Promise<Entry | undefined>((resolve, reject) =>
    // Step through SQLITE_DONE before resolving. get() leaves a RETURNING
    // cursor (and its write transaction) open until asynchronous finalization.
    db.all<Entry>(sql, args, (err, rows) => (err ? reject(err) : resolve(rows[0]))),
  ));
}
const builds = new Map<string, {edit: number; data: Promise<unknown>}>();
let opening: Promise<{ reader: DB; writer: DB }> | undefined;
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
    db.configure("busyTimeout", 0);
    // After initial setup a restarted worker can open a warm cache without
    // acquiring a writer lock for the schema or its seed rows.
    const initialized = await statement(db, "SELECT 1 FROM pragma_user_version WHERE user_version >= 1");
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
      PRAGMA user_version=1;`,
        (err) => (err ? reject(err) : resolve()),
      ),
    ));
    // A WAL reader can serve committed entries even while a write waits on
    // the other process. Sharing SQLite's serialized writer queue stalls hits.
    const reader = await new Promise<DB>((resolve, reject) => {
      const connection = new driver.Database(join(directory, "reader.sqlite"), driver.OPEN_READONLY,
        err => err ? reject(err) : resolve(connection));
    });
    return { reader, writer: db };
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
export function corpusKey(identity: unknown[], tagged: boolean) {
  return createHash("sha256").update(JSON.stringify(tagged ? ["tagged", ...identity] : identity)).digest("hex");
}

export async function invalidateCorpusTags(directory: string, tags: string[]) {
  if (!tags.length) return;
  await statement((await store(directory)).writer,
    "INSERT OR REPLACE INTO corpus_edits(tag) SELECT DISTINCT value FROM json_each(?)", [JSON.stringify(tags)]);
}

export async function invalidateCorpus(directory: string, tag?: string) {
  if (tag) {
    await statement((await store(directory)).writer, "INSERT OR REPLACE INTO corpus_edits(tag) VALUES(?)", [tag]);
    return;
  }
  await statement(
    (await store(directory)).writer,
    "UPDATE reader_state SET generation=generation+1 WHERE id=1",
  );
}

export async function cacheCorpus<T>(
  directory: string,
  identity: unknown[],
  build: () => Promise<T>,
  metric?: (name: string) => void,
  dependencies?: (data: T) => string[],
  reuseUntagged = false,
): Promise<T> {
  const key = corpusKey(identity, !!dependencies);
  const owner = randomUUID();
  let db: DB;
  let edit = 0;
  try {
    const storeHandles = await store(directory);
    db = storeHandles.writer;
    for (;;) {
      const now = Date.now();
      const entry = await statement(
        storeHandles.reader,
        `SELECT generation,revision,owner,until,
        CASE WHEN owner IS NOT NULL THEN (SELECT COALESCE(MAX(seq),0) FROM corpus_edits) END AS edit,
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
        if (pending && (!dependencies || pending.edit === entry.edit)) {
          metric?.("coalesced");
          return pending.data as Promise<T>;
        }
        await delay(100);
        continue;
      }
      const claimed = await statement(
        db,
        `INSERT INTO corpus(key,revision,owner,until)
        SELECT ?,generation,?,CAST(unixepoch('subsec')*1000 AS INTEGER)+60000 FROM reader_state WHERE id=1 AND generation=?
        ON CONFLICT(key) DO UPDATE SET revision=excluded.revision,owner=excluded.owner,until=excluded.until,body=NULL
        WHERE corpus.until<=? OR corpus.revision<>excluded.revision RETURNING owner,(SELECT COALESCE(MAX(seq),0) FROM corpus_edits) AS edit`,
        [key, owner, entry.generation, now],
      );
      if (claimed) {
        edit = claimed.edit;
        break;
      }
    }
  } catch (error) {
    logFailure("Reader disk cache unavailable", error);
    metric?.("unavailable");
    return build();
  }
  let expires: number | undefined;
  let previousKey: string | undefined;
  const pending = Promise.resolve().then(async () => {
    // Adopt warm API entries on first use. HTML needs a render to discover
    // its API dependencies. Preserve the original expiry when adopting.
    if (reuseUntagged && dependencies) {
      previousKey = corpusKey(identity, false);
      const previous = await statement(db, `SELECT body,until FROM corpus
        WHERE key=? AND revision=(SELECT generation FROM reader_state WHERE id=1)
        AND until>? AND body IS NOT NULL`, [previousKey, Date.now()]);
      if (!previous) previousKey = undefined;
      if (previous?.body) {
        try {
          const value = JSON.parse((await expand(previous.body)).toString());
          const changed = await statement(db, `SELECT 1 FROM json_each(?) t
            JOIN corpus_edits e ON e.tag=t.value LIMIT 1`, [JSON.stringify(dependencies(value))]);
          if (!changed) {
            expires = previous.until;
            metric?.("hit");
            return value as T;
          }
        } catch (error) {
          logFailure("Could not adopt previous reader cache entry", error);
        }
      }
    }
    metric?.("miss");
    return build();
  });
  builds.set(owner, { edit, data: pending });
  try {
    const data = await pending;
    const body = await compress(JSON.stringify(data));
    const tags = dependencies?.(data) ?? [];
    if (tags.length) {
      const list = JSON.stringify(tags);
      // An edit can commit before we know which rows this render contains.
      // Drop that lease if it read an edited row. Later edits remove registered keys.
      await statement(db, `INSERT OR IGNORE INTO corpus_dependencies(key,tag)
        SELECT c.key,t.value FROM corpus c,json_each(?) t WHERE c.key=? AND c.owner=?`, [list,key,owner]);
      // Fence edits that happened before registration.
      await statement(db, `DELETE FROM corpus WHERE key=? AND owner=? AND EXISTS
        (SELECT 1 FROM corpus_dependencies d JOIN corpus_edits e ON e.tag=d.tag WHERE d.key=? AND e.seq>?)`,
        [key, owner, key, edit]);
    }
    await statement(
      db,
      "UPDATE corpus SET body=?,until=?,owner=NULL WHERE key=? AND owner=?",
      [body, expires ?? Date.now() + corpusLifetime, key, owner],
    );
    if (previousKey) await statement(db, "DELETE FROM corpus WHERE key=? AND owner IS NULL", [previousKey]);
    // Reclaim in small batches and only touch the expiry index when over budget.
    // SQLite reuses freed pages for later entries.
    while (
      await statement(db, "SELECT id FROM corpus_usage WHERE bytes>?", [
        capacity,
      ])
    )
      await statement(
        db,
        `DELETE FROM corpus WHERE (SELECT bytes FROM corpus_usage WHERE id=1)>?
           AND key IN (SELECT key FROM corpus WHERE body IS NOT NULL ORDER BY until LIMIT 32)`,
        [capacity],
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
