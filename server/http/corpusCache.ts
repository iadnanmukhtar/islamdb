// Shared by the API and the server-side HTML renderer. Both processes open the
// same SQLite file, so editor invalidation fences in-flight renders as well.
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";
import { openCorpus, type CorpusStore } from "./corpusStore.js";
import { logFailure } from "../logFailure.js";

const compress = promisify(gzip),
  expand = promisify(gunzip);
export const corpusLifetime = 72 * 60 * 60_000;
const capacity = 8 * 1024 ** 3;
const builds = new Map<string, {edit: number; data: Promise<unknown>}>();
export function corpusKey(identity: unknown[], tagged: boolean) {
  return createHash("sha256").update(JSON.stringify(tagged ? ["tagged", ...identity] : identity)).digest("hex");
}

export async function invalidateCorpusTags(directory: string, tags: string[]) {
  if (!tags.length) return;
  await (await openCorpus(directory)).write(
    "INSERT OR REPLACE INTO corpus_edits(tag) SELECT DISTINCT value FROM json_each(?)", [JSON.stringify(tags)]);
}

export async function invalidateCorpus(directory: string, tag?: string) {
  if (tag) return invalidateCorpusTags(directory, [tag]);
  await (await openCorpus(directory)).write(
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
  let db: CorpusStore;
  let edit = 0;
  try {
    db = await openCorpus(directory);
    for (;;) {
      const now = Date.now();
      const entry = await db.read(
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
            await db.write(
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
      const claimed = await db.write(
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
  // Only long renders renew their lease. A crashed worker stops renewing,
  // while a live worker doing a slow render can still serve concurrent callers.
  let renewal: NodeJS.Timeout;
  function renew() {
    renewal = setTimeout(async () => {
      try {
        await db.write(`UPDATE corpus SET until=CAST(unixepoch('subsec')*1000 AS INTEGER)+60000
          WHERE key=? AND owner=?`, [key, owner]);
      } catch (error) {
        logFailure("Reader cache lease renewal failed", error);
      }
      if (builds.has(owner)) renew();
    }, 20_000);
    renewal.unref();
  }
  renew();
  let expires: number | undefined;
  let previousKey: string | undefined;
  let previousUntil: number | undefined;
  const pending = Promise.resolve().then(async () => {
    // Adopt warm API entries on first use. HTML needs a render to discover
    // its API dependencies. Preserve the original expiry when adopting.
    if (reuseUntagged && dependencies) {
      previousKey = corpusKey(identity, false);
      try {
        const previous = await db.read(`SELECT body,until FROM corpus
        WHERE key=? AND revision=(SELECT generation FROM reader_state WHERE id=1)
        AND until>? AND body IS NOT NULL`, [previousKey, Date.now()]);
        previousUntil = previous?.until;
        if (previous?.body) {
          const value = JSON.parse((await expand(previous.body)).toString());
          const changed = await db.read(`SELECT 1 FROM json_each(?) t
            JOIN corpus_edits e ON e.tag=t.value LIMIT 1`, [JSON.stringify(dependencies(value))]);
          if (!changed) {
            expires = previous.until;
            metric?.("hit");
            return value as T;
          }
        }
      } catch (error) {
        logFailure("Could not adopt previous reader cache entry", error);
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
    // Compress before taking the writer lock. Publish the dependencies and
    // bytes in one commit, conditional on still owning the current generation.
    await db.transaction(async write => {
      const current = await write(`SELECT 1 FROM corpus WHERE key=? AND owner=?
        AND revision=(SELECT generation FROM reader_state WHERE id=1)`, [key, owner]);
      if (!current) {
        await write("DELETE FROM corpus WHERE key=? AND owner=?", [key, owner]);
        return;
      }
      if (tags.length) {
        const list = JSON.stringify(tags);
        const edited = await write(`SELECT 1 FROM json_each(?) t
          JOIN corpus_edits e ON e.tag=t.value WHERE e.seq>? LIMIT 1`, [list, edit]);
        if (edited) {
          await write("DELETE FROM corpus WHERE key=? AND owner=?", [key, owner]);
          return;
        }
        await write(`INSERT OR IGNORE INTO corpus_dependencies(key,tag)
          SELECT ?,value FROM json_each(?)`, [key, list]);
      }
      await write("UPDATE corpus SET body=?,until=?,owner=NULL WHERE key=?",
        [body, expires ?? Date.now() + corpusLifetime, key]);
      if (previousUntil !== undefined) {
        await write("DELETE FROM corpus WHERE key=? AND until=? AND owner IS NULL", [previousKey, previousUntil]);
      }
    });
    // Reclaim in small batches and only touch the expiry index when over budget.
    // SQLite reuses freed pages for later entries.
    await trimToCapacity(db);
    return data;
  } catch (error) {
    await db.write("DELETE FROM corpus WHERE key=? AND owner=?", [
      key,
      owner,
    ]).catch((e) => logFailure("Reader cache cleanup failed", e));
    // If only persistence failed, the generated response is still usable.
    const data = await pending;
    logFailure("Reader disk cache write failed", error);
    return data;
  } finally {
    clearTimeout(renewal!);
    builds.delete(owner);
  }
}

const trimming = new WeakMap<CorpusStore, Promise<void>>();
function trimToCapacity(db: CorpusStore) {
  const running = trimming.get(db);
  if (running) return running;
  const trim = (async () => {
    while (await db.read("SELECT id FROM corpus_usage WHERE bytes>?", [capacity]))
      await db.write(
        `DELETE FROM corpus WHERE (SELECT bytes FROM corpus_usage WHERE id=1)>?
           AND key IN (SELECT key FROM corpus WHERE body IS NOT NULL ORDER BY until LIMIT 32)`,
        [capacity],
      );
  })().finally(() => trimming.delete(db));
  trimming.set(db, trim);
  return trim;
}
