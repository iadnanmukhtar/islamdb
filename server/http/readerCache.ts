import sqlite3 from "sqlite3";
import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";
import { settings } from "../../scripts/config.js";
import { queryRequest } from "../slowQuery.js";
import { logFailure } from "../logFailure.js";

const compress = promisify(gzip), expand = promisify(gunzip);
const slotBytes = 128 * 1024;
const ttl = 15 * 60_000;
type Entry = { generation: number; key: string | null; owner: string | null; until: number; body: Buffer | null };
type Store = {
  get(sql: string, args: unknown[], cb: (err: Error | null, row?: Entry) => void): void;
  exec(sql: string, cb: (err: Error | null) => void): void;
};

function statement(db: Store, sql: string, args: unknown[]) {
  return new Promise<Entry | undefined>((resolve, reject) =>
    db.get(sql, args, (err, row) => err ? reject(err) : resolve(row)));
}

// Keep only in-flight work. Completed payloads live on disk.
const activeBuilds = new Map<string, Promise<unknown>>();
let opening: Promise<Store> | undefined;
async function open() {
  const directory = join(settings.publication.stateDir, "cache");
  await mkdir(directory, { recursive: true });
  const driver = sqlite3;
  const db = await new Promise<Store>((resolve, reject) => {
    const connection = new driver.Database(join(directory, "reader.sqlite"), (err: Error | null) =>
      err ? reject(err) : resolve(connection));
  });
  await new Promise<void>((resolve, reject) => db.exec(
    `PRAGMA busy_timeout=3000;
     CREATE TABLE IF NOT EXISTS reader(slot INTEGER PRIMARY KEY,key TEXT NOT NULL,owner TEXT,until INTEGER NOT NULL,body BLOB);
     CREATE TABLE IF NOT EXISTS reader_state(id INTEGER PRIMARY KEY, generation INTEGER NOT NULL);
     INSERT OR IGNORE INTO reader_state VALUES(1,1)`,
    err => err ? reject(err) : resolve()));
  return db;
}
function store() {
  return opening ??= open().catch(error => { opening = undefined; throw error; });
}

export async function invalidateReaderCache() {
  // Rotate the generation in constant time; old slots are reused as readers return.
  await statement(await store(), "UPDATE reader_state SET generation=generation+1 WHERE id=1", []);
}

// Fixed slots bound storage even for arbitrary page ranges and pagination. A lease
// coalesces builders across API workers. Its token also fences a pre-edit build.
export async function cachedReader<T>(identity: unknown[], build: () => Promise<T>): Promise<T> {
  const hash = createHash("sha256").update(JSON.stringify(["reader-v1", ...identity])).digest();
  return cachedSlot(hash.readUInt32BE() % 4096, hash.toString("hex"), build, slotBytes, ttl);
}

// Catalog IDs reserve one slot per commentary work, including books larger than a page slot.
// Reader edits rotate the same generation that fences concurrent page builds.
export function cachedSharhSequence<T>(bookId: number, build: () => Promise<T>): Promise<T> {
  if (!Number.isSafeInteger(bookId) || bookId < 1) return build();
  return cachedSlot(-bookId, "sharh-sequence-v1", build, Infinity, 24 * 60 * 60_000);
}

async function cachedSlot<T>(slot: number, digest: string, build: () => Promise<T>, maxBytes: number, lifetime: number): Promise<T> {
  const request = queryRequest.getStore();
  if (request?.freshReader) return build();
  const owner = randomUUID();
  const metrics = request && (request.readerCache ??= []);
  let db: Store;
  try {
    db = await store();
    for (;;) {
      const now = Date.now();
      const entry = await statement(db, `SELECT generation,key,owner,until,
        CASE WHEN key=(generation || ':' || ?) AND until>? THEN body END AS body
        FROM reader_state LEFT JOIN reader ON slot=? WHERE reader_state.id=1`, [digest,now,slot]);
      if (!entry) throw Error("Missing reader cache generation");
      const key = entry.generation + ":" + digest;
      if (entry.key === key && entry.until > now) {
        if (entry.body) {
          try {
            const data = JSON.parse((await expand(entry.body)).toString());
            metrics?.push("hit");
            return data;
          } catch {
            await statement(db, "DELETE FROM reader WHERE slot=? AND key=? AND until=? AND owner IS NULL", [slot,key,entry.until]);
            continue;
          }
        }
        const pending = entry.owner && activeBuilds.get(entry.owner);
        if (pending) return pending as Promise<T>;
        await delay(100);
        continue;
      }
      // A different key hashing to this slot can finish serving its own callers.
      if (entry.owner && entry.until > now && entry.key?.startsWith(entry.generation + ":")) return build();
      const claimed = await statement(db, `INSERT INTO reader(slot,key,owner,until)
        SELECT ?,?,?,? FROM reader_state WHERE id=1 AND generation=?
        ON CONFLICT(slot) DO UPDATE SET key=excluded.key,owner=excluded.owner,until=excluded.until,body=NULL
        WHERE reader.until<=? OR (reader.key<>excluded.key AND (reader.owner IS NULL OR reader.key NOT LIKE ?)) RETURNING owner`,
        [slot,key,owner,now+60_000,entry.generation,now,entry.generation+":%"]);
      if (claimed) { metrics?.push("miss"); break; }
    }
  } catch (error) {
    logFailure("Reader disk cache unavailable", error);
    return build();
  }
  const pending = Promise.resolve().then(build);
  activeBuilds.set(owner, pending);
  let stored = false;
  try {
    const data = await pending;
    try {
      const body = await compress(JSON.stringify(data));
      if (body.length <= maxBytes) {
        await statement(db, "UPDATE reader SET body=?,until=?,owner=NULL WHERE slot=? AND owner=?", [body,Date.now()+lifetime,slot,owner]);
        stored = true;
      }
    } catch (error) { logFailure("Reader disk cache write failed", error); }
    return data;
  } finally {
    activeBuilds.delete(owner);
    if (!stored) await statement(db, "DELETE FROM reader WHERE slot=? AND owner=?", [slot,owner])
      .catch(error => logFailure("Reader cache cleanup failed", error));
  }
}
