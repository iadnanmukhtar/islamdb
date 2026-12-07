import { addTiming, type RequestTimings } from "../../shared/request-timings.js";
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
async function decodeBody(body: Buffer) {
  return JSON.parse((await expand(body)).toString());
}

function discardBody(db: CorpusStore, key: string, revision: number, until: number) {
  return db.write("DELETE FROM corpus WHERE key=? AND revision=? AND until=? AND owner IS NULL",
    [key, revision, until]);
}

// A contended writer or a first visit may skip the disk lease. Concurrent
// requests in this process can still share the build from the same edit snapshot.
const unleased = new WeakMap<CorpusStore, Map<string, Promise<unknown>>>();
function buildWithoutLease<T>(db: CorpusStore, snapshot: string, metric: ((result: string) => void) | undefined,
  reason: string, build: () => Promise<T>) {
  let active = unleased.get(db);
  if (!active) {
    active = new Map();
    unleased.set(db, active);
  }
  const previous = active.get(snapshot);
  if (previous) {
    metric?.("coalesced");
    return previous as Promise<T>;
  }
  metric?.(reason);
  const result = Promise.resolve().then(build).finally(() => active.delete(snapshot));
  active.set(snapshot, result);
  return result;
}

type Dependencies = { tags: string[]; needsExpiry: boolean };
export const corpusLifetime = 72 * 60 * 60_000;
const editDrivenPolicy = 2;
const capacity = 8 * 1024 ** 3;
// Begin reclaiming before admission can reach the hard limit. Hysteresis
// lets a batch of ordinary fills use the free space between maintenance runs.
const trimThreshold = capacity - 8 * 1024 ** 2;
const trimTarget = capacity - 16 * 1024 ** 2;
const builds = new Map<string, {edit: number; data: Promise<unknown>}>();
// Start observing first visits before normal eviction consumes its headroom.
const admissionThreshold = trimTarget - 16 * 1024 ** 2;
const sweeping = new WeakMap<CorpusStore, { generation: number; cursor: number; running: boolean; retry: number }>();

function reclaimInvalidEntries(db: CorpusStore, generation: number) {
  let state = sweeping.get(db);
  if (state?.running || (state?.generation === generation && state.retry > Date.now())) return;
  if (!state || state.generation !== generation) {
    state = {generation, cursor: 0, running: false, retry: 0};
    sweeping.set(db, state);
  }
  const sweep = state;
  sweep.running = true;
  // Walk the existing rowid index in small slices. A new index on revision
  // would require scanning the entire production database at startup.
  void (async () => {
    const rows = await db.readRows<{id:number; obsolete:number}>(`SELECT rowid AS id,
      revision < ? OR (body IS NULL AND until<=?) AS obsolete FROM corpus
      WHERE rowid>? ORDER BY rowid LIMIT 32`, [generation, Date.now(), sweep.cursor]);
    const obsolete = rows.filter(row => row.obsolete).map(row => row.id);
    if (obsolete.length) {
      await db.write(`DELETE FROM corpus WHERE rowid IN (SELECT value FROM json_each(?))
        AND (revision < ? OR (body IS NULL AND until<=?))`, [JSON.stringify(obsolete), generation, Date.now()]);
    }
    sweep.cursor = rows.at(-1)?.id ?? 0;
    sweep.retry = Date.now() + (rows.length ? 100 : 60_000);
  })().catch(error => {
    sweep.retry = Date.now() + 60_000;
    logFailure("Reader cache reclamation failed", error);
  }).finally(() => { sweep.running = false; });
}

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
  dependencies?: (data: T) => string[] | Dependencies,
  reuseUntagged = false,
  editsControlExpiry = false,
  timings?: RequestTimings,
): Promise<T> {
  function describe(data: T): Dependencies {
    const result = dependencies?.(data) ?? [];
    return Array.isArray(result) ? { tags: result, needsExpiry: true } : result;
  }
  const key = corpusKey(identity, !!dependencies);
  const layer = identity[0] === "html" ? "html" : "api";
  const readerRequest = layer === "html" || identity[0] === "reader-v3";
  const slot = parseInt(key.slice(0, 4), 16);
  const owner = randomUUID();
  let db: CorpusStore;
  let edit = 0;
  try {
    db = await openCorpus(directory);
    for (;;) {
      const now = Date.now();
      const readStart = performance.now();
      const entry = await db.read(
        `SELECT generation,revision,owner,until,
        CASE WHEN (corpus.key IS NULL OR revision<>generation OR until<=?) THEN
          (SELECT bytes>=? FROM corpus_usage WHERE id=1) ELSE 0 END AS pressure,
        CASE WHEN owner IS NOT NULL OR corpus.key IS NULL OR revision<>generation OR until<=?
          THEN (SELECT COALESCE(MAX(seq),0) FROM corpus_edits) END AS edit,
        r.key AS retained, CASE WHEN revision=generation
          AND (until>? OR (? AND r.edit_driven=${editDrivenPolicy})) THEN body END AS body
        FROM reader_state LEFT JOIN corpus ON corpus.key=? LEFT JOIN corpus_retention r ON r.key=corpus.key WHERE reader_state.id=1`,
        [now, admissionThreshold, now, now, editsControlExpiry, key],
      );
      addTiming(timings, "cache-read", performance.now() - readStart);
      if (!entry) throw Error("Missing reader cache generation");
      if (entry.revision === entry.generation && (entry.body || entry.until > now)) {
        if (entry.body) {
          let value: T;
          try {
            const decodeStart = performance.now();
            value = await decodeBody(entry.body);
            addTiming(timings, "cache-decode", performance.now() - decodeStart);
          } catch {
            await discardBody(db, key, entry.revision, entry.until);
            continue;
          }
          if (!entry.retained) {
            void registerLegacy(db, key, layer, entry.revision, entry.until)
              .catch(error => logFailure("Reader cache retention update failed", error));
          }
          metric?.("hit");
          return value;
        }
        const pending = entry.owner && builds.get(entry.owner);
        if (pending && (!dependencies || pending.edit === entry.edit)) {
          metric?.("coalesced");
          return pending.data as Promise<T>;
        }
        await delay(100);
        continue;
      }
      const snapshot = key + "/" + entry.generation + "/" + entry.edit;
      if (readerRequest && entry.pressure) {
        reclaimInvalidEntries(db, entry.generation);
        const legacyKey = reuseUntagged && dependencies ? corpusKey(identity, false) : null;
        const qualified = await db.read(`SELECT 1 WHERE
          EXISTS (SELECT 1 FROM corpus_candidates WHERE slot=? AND key=?) OR
          EXISTS (SELECT 1 FROM corpus WHERE key=? AND revision=? AND until>? AND body IS NOT NULL)`,
          [slot, key, legacyKey, entry.generation, now]);
        if (!qualified) {
          // A scan never needs a body lease, compression, dependency records,
          // or eviction. Record only successful renders for repeat admission.
          const store = db;
          return buildWithoutLease(db, snapshot, metric, "first-visit", async () => {
            const data = await build();
            await store.rememberCandidate(slot, key).catch(error => logFailure("Reader cache admission failed", error));
            return data;
          });
        }
      }
      const claim = readerRequest ? db.tryReaderWrite : db.write;
      const claimed = await claim(
        `INSERT INTO corpus(key,revision,owner,until)
        SELECT ?,generation,?,CAST(unixepoch('subsec')*1000 AS INTEGER)+60000 FROM reader_state WHERE id=1 AND generation=?
        ON CONFLICT(key) DO UPDATE SET revision=excluded.revision,owner=excluded.owner,until=excluded.until,body=NULL
        WHERE corpus.until<=? OR corpus.revision<>excluded.revision RETURNING owner,(SELECT COALESCE(MAX(seq),0) FROM corpus_edits) AS edit`,
        [key, owner, entry.generation, now],
      );
      if (claimed === "busy") {
        return buildWithoutLease(db, snapshot, metric, "busy-bypass", build);
      }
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
  let adoptedDependencies: Dependencies | undefined;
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
          const value = await decodeBody(previous.body);
          const inputs = describe(value);
          const changed = await db.read(`SELECT 1 FROM json_each(?) t
            JOIN corpus_edits e ON e.tag=t.value LIMIT 1`, [JSON.stringify(inputs.tags)]);
          if (!changed) {
            adoptedDependencies = inputs;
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
  const publication = publish();
  if (!readerRequest) return publication;
  // Allow quick fills to become visible before the next request. A completed
  // response can leave while its owner finishes a contended disk write.
  let timer: NodeJS.Timeout | undefined;
  try {
    const ready = pending.then(
      data => new Promise<T>(resolve => { timer = setTimeout(() => resolve(data), 250); }),
      // Release a failed build's lease before callers retry the request.
      () => publication,
    );
    return await Promise.race([publication, ready]);
  } finally {
    clearTimeout(timer);
  }

  async function publish() {
    try {
      const data = await pending;
      const body = await compress(JSON.stringify(data));
      const {tags, needsExpiry} = adoptedDependencies ?? describe(data);
      // Compress before taking the writer lock. Publish the dependencies and
      // bytes in one commit, conditional on still owning the current generation.
      const target = await db.transaction(async write => {
        const current = await write<{bytes:number}>(`SELECT (SELECT bytes FROM corpus_usage WHERE id=1) AS bytes FROM corpus WHERE key=? AND owner=?
          AND revision=(SELECT generation FROM reader_state WHERE id=1)`, [key, owner]);
        if (!current) {
          await write("DELETE FROM corpus WHERE key=? AND owner=?", [key, owner]);
          return;
        }
        // A legacy adoption replaces a prior body in this same transaction.
        // Only its net increase counts against the shared budget.
        const previous = previousUntil === undefined ? undefined : await write<{bytes:number}>(
          "SELECT length(body) AS bytes FROM corpus WHERE key=? AND until=? AND owner IS NULL",
          [previousKey, previousUntil]);
        const projected = current.bytes + body.length - (previous?.bytes ?? 0);
        if (projected > trimThreshold && body.length <= capacity) {
          // The exact digest must have been seen on an earlier fill. A slot
          // collision can delay admission but can never qualify another key.
          const first = await write(`INSERT INTO corpus_candidates(slot,key) VALUES(?,?)
            ON CONFLICT(slot) DO UPDATE SET key=excluded.key
            WHERE corpus_candidates.key<>excluded.key RETURNING slot`, [slot, key]);
          if (first) {
            await write("DELETE FROM corpus WHERE key=? AND owner=?", [key, owner]);
            return;
          }
        }
        if (projected > capacity) {
          await write("DELETE FROM corpus WHERE key=? AND owner=?", [key, owner]);
          return body.length > capacity ? undefined : Math.min(trimTarget, capacity - body.length + (previous?.bytes ?? 0));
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
        await write("INSERT INTO corpus_retention(key,layer,saved,bytes,edit_driven) VALUES(?,?,?,?,?)",
          [key, layer, Date.now(), body.length, editsControlExpiry && !needsExpiry && tags.length > 0 && expires === undefined ? editDrivenPolicy : 0]);
        await write("DELETE FROM corpus_candidates WHERE slot=? AND key=?", [slot, key]);
        if (previousUntil !== undefined) {
          await write("DELETE FROM corpus WHERE key=? AND until=? AND owner IS NULL", [previousKey, previousUntil]);
        }
        return projected > trimThreshold ? trimTarget : undefined;
      });
      if (target !== undefined) scheduleTrim(db, layer, target);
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
}

type CacheLayer = "html" | "api";

// Older releases stored only the key digest. Classify the oldest bodies
// outside the write transaction before choosing which layer to evict.
const legacyCursors = new WeakMap<CorpusStore, {until:number; rowid:number}>();
type LegacyEntry = {key:string; rowid:number; until:number; revision:number; body:Buffer | null};
async function legacyCandidates(db: CorpusStore) {
  const cursor = legacyCursors.get(db);
  // Limit both rows and compressed bytes before loading blobs. One oversized
  // row can still make progress. Expired rows need no decompression.
  const rows = await db.readRows<LegacyEntry>(`WITH oldest AS MATERIALIZED (
    SELECT c.rowid AS rid,c.until,length(c.body) AS bytes FROM corpus c
    WHERE c.body IS NOT NULL AND (c.until,c.rowid)>(?,?)
      AND NOT EXISTS (SELECT 1 FROM corpus_retention r WHERE r.key=c.key)
    ORDER BY c.until,c.rowid LIMIT 64
  ), batch AS (
    SELECT rid,bytes,sum(bytes) OVER (ORDER BY until,rid)-bytes AS preceding FROM oldest
  ) SELECT c.key,c.rowid,c.until,c.revision,CASE WHEN c.until>? THEN c.body END AS body
    FROM batch JOIN corpus c ON c.rowid=batch.rid WHERE preceding=0 OR preceding+bytes<=1048576
    ORDER BY c.until,c.rowid`, [cursor?.until ?? -1, cursor?.rowid ?? -1, Date.now()]);
  const last = rows.at(-1);
  if (last) legacyCursors.set(db, {until:last.until, rowid:last.rowid});
  else legacyCursors.delete(db);
  const entries = [];
  for (const row of rows) {
    let layer: CacheLayer | null = null;
    if (row.body) {
      try {
        const data = await decodeBody(row.body);
        layer = typeof data?.html === "string" && data.html.includes("</html>") && data.headers ? "html" : "api";
      } catch {
        // A corrupt body can be reclaimed just like an expired one.
      }
    }
    entries.push({key:row.key, until:row.until, revision:row.revision, layer});
  }
  return entries;
}

function registerLegacy(db: CorpusStore, key: string, layer: CacheLayer, revision: number, until: number) {
  return db.write(`INSERT OR IGNORE INTO corpus_retention(key,layer,saved,bytes)
    SELECT key,?,until-?,length(body) FROM corpus
    WHERE key=? AND revision=? AND until=? AND body IS NOT NULL`,
    [layer, corpusLifetime, key, revision, until]);
}

const budgetUsage = `SELECT bytes-? AS excess,
  (SELECT bytes FROM corpus_layer_usage WHERE layer='api') AS api,
  (SELECT bytes FROM corpus_layer_usage WHERE layer='html') AS html
  FROM corpus_usage WHERE id=1 AND bytes>?`;
type Usage = {api:number; html:number; excess:number};

export async function trimCorpusToCapacity(db: CorpusStore, limit: number, writer: CacheLayer) {
  let emptyBatches = 0;
  for (;;) {
    const usage = await db.read<Usage>(budgetUsage, [limit, limit]);
    if (!usage) return;
    const legacy = usage.api + usage.html < limit + usage.excess ? await legacyCandidates(db) : [];
    // While older entries are still being discovered, exhaust that age
    // range before considering newer renders. Bound lookahead for a cache
    // consisting entirely of legacy API bodies.
    const last = legacy.at(-1);
    const classifiedThrough = last && emptyBatches < 3 ? last.until - corpusLifetime : null;
    const evicted = await db.transaction(async write => {
      if (legacy.length) {
        // Recheck the snapshot before registering or deleting. A different
        // process may already have claimed, invalidated or replaced the body.
        const candidates = `FROM json_each(?) j JOIN corpus c ON c.key=j.value->>'$.key'
          AND c.revision=j.value->>'$.revision' AND c.until=j.value->>'$.until'
          WHERE c.owner IS NULL AND c.body IS NOT NULL`;
        const batch = JSON.stringify(legacy);
        await write(`INSERT OR IGNORE INTO corpus_retention(key,layer,saved,bytes)
          SELECT c.key,j.value->>'$.layer',c.until-?,length(c.body) ${candidates}
          AND j.value->>'$.layer' IS NOT NULL`, [corpusLifetime, batch]);
        if (legacy.some(entry => entry.layer === null))
          await write(`DELETE FROM corpus WHERE key IN (SELECT c.key ${candidates}
            AND j.value->>'$.layer' IS NULL)`, [batch]);
      }
      const current = await write<Usage>(budgetUsage, [limit, limit]);
      if (!current || (!current.api && !current.html)) return;
      // HTML fills replace HTML first, even when API data is borrowing spare
      // space. API fills may reclaim HTML above its share of the total budget.
      const replaceHtml = current.html > 0 && (writer === "html" || current.api <= limit / 2 || current.html > limit / 2);
      const layer = replaceHtml ? "html" : "api";
      // Either layer may already contain expired or superseded entries.
      // Inspect only the oldest indexed candidates, keeping the write lock short.
      return write(`WITH oldest_api AS (
        SELECT * FROM corpus_retention WHERE layer='api' ORDER BY saved,key LIMIT 16
      ), oldest_html AS (
        SELECT * FROM corpus_retention WHERE layer='html' ORDER BY saved,key LIMIT 16
      ), oldest AS (
        SELECT * FROM oldest_api UNION ALL SELECT * FROM oldest_html
      ), ranked AS (
        SELECT r.key,r.saved,r.bytes,CASE
          WHEN c.revision<>s.generation OR (c.until<=? AND r.edit_driven<>${editDrivenPolicy}) THEN 0
          WHEN r.layer=? AND (? IS NULL OR r.saved<=?) THEN 1 ELSE 2 END AS priority
        FROM oldest r JOIN corpus c ON c.key=r.key JOIN reader_state s ON s.id=1
      ), victims AS (
        SELECT key, sum(bytes) OVER (ORDER BY priority,saved,key) - bytes AS preceding
        FROM ranked WHERE priority<2
      ) DELETE FROM corpus WHERE key IN (SELECT key FROM victims WHERE preceding<?) RETURNING 1`,
        [Date.now(), layer, classifiedThrough, classifiedThrough, current.excess]);
    });
    emptyBatches = evicted ? 0 : emptyBatches + 1;
  }
}

const trimming = new WeakMap<CorpusStore, Map<CacheLayer, number>>();
function scheduleTrim(db: CorpusStore, layer: CacheLayer, target: number) {
  const running = trimming.get(db);
  if (running) {
    running.set(layer, Math.min(target, running.get(layer) ?? target));
    return;
  }
  const writers = new Map([[layer, target]]);
  trimming.set(db, writers);
  void (async () => {
    try {
      for (const [writer, limit] of writers) {
        writers.delete(writer);
        await trimCorpusToCapacity(db, limit, writer);
      }
    } catch (error) {
      logFailure("Reader cache eviction failed", error);
    } finally {
      trimming.delete(db);
    }
  })();
}
