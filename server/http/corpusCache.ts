import { readerCachePolicy, temporaryLifetime } from "../../shared/reader-cache-policy.js";
import { sunnahDay } from "../../shared/sunnah-day.js";
import { HtmlClaimQueueFull } from "./corpusWriterQueue.js";
import type { CacheClaimTrace } from "./cacheClaimTrace.js";
// Shared by the API and the server-side HTML renderer. Both processes open the
// same SQLite file, so editor invalidation fences in-flight renders as well.
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";
import { openCorpus, retentionSignature, type CorpusStore } from "./corpusStore.js";
import { logFailure } from "../logFailure.js";

const compress = promisify(gzip),
  expand = promisify(gunzip);
async function decodeBody(body: Buffer) {
  return JSON.parse((await expand(body)).toString());
}

function discardBody(db: CorpusStore, key: string, revision: number, until: number) {
  return db.write("DELETE FROM corpus WHERE key=? AND revision=? AND until=? AND owner IS NULL",
    [key, revision, until], "discard");
}

type Dependencies = { tags: string[]; validUntil?: number };
export const corpusLifetime = temporaryLifetime;
const capacity = readerCachePolicy.capacityMiB * 1024 ** 2;
// Begin reclaiming before admission can reach the hard limit. Hysteresis
// lets a batch of ordinary fills use the free space between maintenance runs.
const trimThreshold = capacity - Math.min(capacity / 8, 8 * 1024 ** 2);
const trimTarget = capacity - Math.min(capacity / 4, 16 * 1024 ** 2);
// Above either budget, the owner waits for publication, applying backpressure.
const maxBackgroundPages = 32;
const maxBackgroundBytes = 16 * 1024 ** 2;
let backgroundPages = 0;
let backgroundBytes = 0;
// Bound extra source reads while the disk writer is congested. Requests above
// this limit keep the usual cache claim and cross-process ownership checks.
const maxUncachedReads = 4;
const uncachedReads = new Set<string>();
const builds = new Map<string, {edit: number; data: Promise<unknown>; expiry: () => number | undefined}>();
export function corpusKey(identity: unknown[], tagged: boolean) {
  return createHash("sha256").update(JSON.stringify(tagged ? ["tagged", ...identity] : identity)).digest("hex");
}

export function jsonETag(json: string) {
  return '"' + createHash("sha256").update(json).digest("base64url") + '"';
}

// Both reads must agree on whether an edit-driven entry is still current.
const currentBody = `revision=generation AND (until>? OR r.layer='static')`;
export async function currentCorpusETag(directory: string, key: string) {
  const db = await openCorpus(directory);
  const row = await db.read<{etag: string;layer:string}>(`SELECT v.etag,r.layer FROM corpus_validators v
    JOIN corpus c ON c.key=v.key JOIN reader_state ON reader_state.id=1
    LEFT JOIN corpus_retention r ON r.key=c.key
    WHERE v.key=? AND owner IS NULL AND ${currentBody}`, [key, Date.now()]);
  if (row && row.layer !== "static") recordUse(db, key);
  return row?.etag;
}

// Old bodies already have everything needed for this response. Install their
// validators opportunistically without making readers queue behind a write.
const validatorBackfills = new WeakSet<CorpusStore>();
function backfillValidator(db: CorpusStore, key: string, revision: number, body: Buffer, etag: string) {
  if (validatorBackfills.has(db)) return;
  validatorBackfills.add(db);
  void db.write(`INSERT OR IGNORE INTO corpus_validators(key,etag)
    SELECT key,? FROM corpus WHERE key=? AND owner IS NULL AND revision=? AND body=?`,
    [etag, key, revision, body])
    .catch(error => logFailure("Reader validator backfill failed", error))
    .finally(() => validatorBackfills.delete(db));
}

export async function invalidateCorpusTags(directory: string, tags: string[]) {
  if (!tags.length) return;
  await (await openCorpus(directory)).write(
    "INSERT OR REPLACE INTO corpus_edits(tag) SELECT DISTINCT value FROM json_each(?)", [JSON.stringify(tags)], "invalidate");
}

export async function invalidateCorpus(directory: string, tag?: string) {
  if (tag) return invalidateCorpusTags(directory, [tag]);
  await (await openCorpus(directory)).write(
    "UPDATE reader_state SET generation=generation+1 WHERE id=1", [], "invalidate",
  );
}

export class ReaderDisconnectedBeforeClaim extends Error {}

export async function cacheCorpus<T>(
  directory: string,
  identity: unknown[],
  build: () => Promise<T>,
  metric?: (name: string) => void,
  dependencies?: (data: T) => string[] | Dependencies,
  reuseUntagged = false,
  trace?: CacheClaimTrace,
  backgroundHtml?: { bytes: (data: T) => number; published?: () => void; connected?: () => boolean },
  options?: { readThroughBacklog?: boolean; validator?: { etag?: string }; staticSlot?: string; lifetimeMs?: number; scheduledDay?: number; observeExpiry?: (until: number | undefined) => void },
): Promise<T> {
  const { validator, staticSlot } = options ?? {};
  function checkConnection() {
    if (backgroundHtml?.connected?.() === false) throw new ReaderDisconnectedBeforeClaim();
  }
  function describe(data: T): Dependencies {
    const result = dependencies?.(data) ?? [];
    return Array.isArray(result) ? { tags: result } : result;
  }
  const key = corpusKey(identity, !!dependencies);
  const layer = identity[0] === "html" ? "html" : "api";
  const owner = randomUUID();
  let db: CorpusStore;
  let edit = 0;
  try {
    db = await openCorpus(directory);
    for (;;) {
      checkConnection();
      const now = Date.now();
      trace?.enter("sqliteRead");
      const entry = await db.read(
        `SELECT generation,revision,owner,until,
        CASE WHEN owner IS NOT NULL THEN (SELECT COALESCE(MAX(seq),0) FROM corpus_edits) END AS edit,
        r.key AS retained, ${validator ? "(SELECT etag FROM corpus_validators WHERE key=corpus.key) AS etag," : ""}
        CASE WHEN ${currentBody} THEN body END AS body
        FROM reader_state LEFT JOIN corpus ON corpus.key=? LEFT JOIN corpus_retention r ON r.key=corpus.key WHERE reader_state.id=1`,
        [now, key],
      );
      if (!entry) throw Error("Missing reader cache generation");
      if (entry.revision === entry.generation && (entry.body || entry.until > now)) {
        if (entry.body) {
          let value: T;
          try {
            trace?.enter("decode");
            value = await decodeBody(entry.body);
          } catch {
            trace?.enter("discard");
            await discardBody(db, key, entry.revision, entry.until);
            continue;
          }
          if (validator) {
            validator.etag = entry.etag ?? jsonETag(JSON.stringify(value));
            if (!entry.etag) backfillValidator(db, key, entry.revision, entry.body, validator.etag);
          }
          if (!entry.retained) {
            void registerLegacy(db, key, layer, entry.revision, entry.until)
              .catch(error => logFailure("Reader cache retention update failed", error));
          }
          if (!staticSlot) {
            recordUse(db, key);
            options?.observeExpiry?.(entry.until);
          }
          metric?.("hit");
          return value;
        }
        const pending = entry.owner && builds.get(entry.owner);
        if (pending && (!dependencies || pending.edit === entry.edit)) {
          trace?.enter("sharedBuild");
          metric?.("coalesced");
          return pending.data.then(value => {
            options?.observeExpiry?.(pending.expiry());
            return value as T;
          });
        }
        trace?.enter("otherBuilder");
        await delay(100);
        continue;
      }
      if (options?.readThroughBacklog && !staticSlot && db.writerBacklogged() &&
          uncachedReads.size < maxUncachedReads && !uncachedReads.has(key)) {
        uncachedReads.add(key);
        metric?.("bypass-busy");
        // No claim was made. Return fresh data without publishing anything
        // that might outlive an edit made during this build.
        return Promise.resolve().then(build).finally(() => uncachedReads.delete(key));
      }
      trace?.enter("writerQueue");
      const submitClaim = () => db.write(
        `INSERT INTO corpus(key,revision,owner,until)
        SELECT ?,generation,?,CAST(unixepoch('subsec')*1000 AS INTEGER)+60000 FROM reader_state WHERE id=1 AND generation=?
        ON CONFLICT(key) DO UPDATE SET revision=excluded.revision,owner=excluded.owner,until=excluded.until,body=NULL
        WHERE corpus.until<=? OR corpus.revision<>excluded.revision RETURNING owner,(SELECT COALESCE(MAX(seq),0) FROM corpus_edits) AS edit`,
        [key, owner, entry.generation, now],
        staticSlot ? "staticClaim" : "claim", trace, backgroundHtml?.connected && checkConnection,
      );
      const claimed = layer === "html" ? await db.admitHtmlClaim(key, submitClaim, trace, !!staticSlot) : await submitClaim();
      if (claimed) {
        edit = claimed.edit;
        break;
      }
    }
  } catch (error) {
    if (error instanceof ReaderDisconnectedBeforeClaim || error instanceof HtmlClaimQueueFull) throw error;
    checkConnection();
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
          WHERE key=? AND owner=?`, [key, owner], "renew");
      } catch (error) {
        logFailure("Reader cache lease renewal failed", error);
      }
      if (builds.has(owner)) renew();
    }, 20_000);
    renewal.unref();
  }
  renew();
  let expires: number | undefined;
  let resolvedDependencies: Dependencies | undefined;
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
            resolvedDependencies = inputs;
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
  }).then(data => {
    if (!staticSlot && options?.observeExpiry) {
      resolvedDependencies ??= describe(data);
      expires = Math.min(expires ?? Infinity, resolvedDependencies.validUntil ?? Infinity,
        Date.now() + (options.lifetimeMs ?? corpusLifetime));
      options.observeExpiry(expires);
    }
    return data;
  });
  builds.set(owner, { edit, data: pending, expiry: () => staticSlot ? undefined : expires });
  function releaseBuild() {
    clearTimeout(renewal);
    builds.delete(owner);
  }
  async function abandon() {
    await db.write("DELETE FROM corpus WHERE key=? AND owner=?", [key, owner], "cleanup")
      .catch(error => logFailure("Reader cache cleanup failed", error));
  }

  async function publish(data: T, encoded?: string) {
    const json = encoded ?? JSON.stringify(data);
    if (validator) validator.etag = jsonETag(json);
    const body = await compress(json);
    const {tags, validUntil} = resolvedDependencies ?? describe(data);
    if (validUntil !== undefined) expires = Math.min(expires ?? Infinity, validUntil);
    // Compress before taking the writer lock. Publish the dependencies and
    // bytes in one commit, conditional on still owning the current generation.
    const target = await db.transaction(async write => {
      const current = await write<{bytes:number}>(`SELECT (SELECT bytes-(SELECT bytes FROM corpus_layer_usage WHERE layer='static') FROM corpus_usage WHERE id=1) AS bytes FROM corpus WHERE key=? AND owner=?
        AND revision=(SELECT generation FROM reader_state WHERE id=1)
        AND (? IS NULL OR ?=(SELECT signature FROM corpus_policy WHERE id=1))`,
        [key, owner, staticSlot ?? null, retentionSignature]);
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
      const slot = parseInt(key.slice(0, 4), 16);
      if (!staticSlot && projected > trimThreshold && body.length <= capacity) {
        // The exact digest must have been seen on an earlier fill. A slot
        // collision can delay admission but can never qualify another key.
        const first = await write(`INSERT INTO corpus_candidates(slot,key) VALUES(?,?)
          ON CONFLICT(slot) DO UPDATE SET key=excluded.key
          WHERE corpus_candidates.key<>excluded.key RETURNING slot`, [slot, key]);
        if (first) {
          await write("DELETE FROM corpus WHERE key=? AND owner=?", [key, owner]);
          return current.bytes > capacity ? trimTarget : undefined;
        }
      }
      if (!staticSlot && projected > capacity) {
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
      if (options?.scheduledDay !== undefined && options.scheduledDay !== sunnahDay()) {
        await write("DELETE FROM corpus WHERE key=? AND owner=?", [key, owner]);
        return;
      }
      if (staticSlot) {
        await write("DELETE FROM corpus WHERE key IN (SELECT key FROM corpus_static_slots WHERE slot=? AND key<>?)", [staticSlot, key]);
        await write("INSERT OR REPLACE INTO corpus_static_slots(slot,key) VALUES(?,?)", [staticSlot, key]);
      }
      await write("UPDATE corpus SET body=?,until=?,owner=NULL WHERE key=?",
        [body, Math.min(expires ?? Infinity, Date.now() + (options?.lifetimeMs ?? corpusLifetime)), key]);
      if (validator) await write("INSERT INTO corpus_validators(key,etag) VALUES(?,?)", [key, validator.etag]);
      await write("INSERT INTO corpus_retention(key,layer,saved,bytes) VALUES(?,?,?,?)",
        [key, staticSlot ? "static" : layer, Date.now(), body.length]);
      await write("DELETE FROM corpus_candidates WHERE slot=? AND key=?", [slot, key]);
      if (previousUntil !== undefined) {
        await write("DELETE FROM corpus WHERE key=? AND until=? AND owner IS NULL", [previousKey, previousUntil]);
      }
      return !staticSlot && projected > trimThreshold ? trimTarget : undefined;
    }, staticSlot ? "staticPublish" : "publish", trace);
    if (target !== undefined) scheduleTrim(db, layer, target);
  }
  let data: T;
  try {
    data = await pending;
  } catch (error) {
    try { await abandon(); } finally { releaseBuild(); }
    throw error;
  }
  const save = async (encoded?: string) => {
    try {
      await publish(data, encoded);
    } catch (error) {
      await abandon();
      logFailure("Reader disk cache write failed", error);
    } finally {
      releaseBuild();
    }
  };
  const backgroundApi = options?.readThroughBacklog && !staticSlot && db.writerBacklogged();
  if (backgroundPages < maxBackgroundPages && ((layer === "html" && backgroundHtml) || backgroundApi)) {
    let encoded: string | undefined;
    if (backgroundApi) {
      try { encoded = JSON.stringify(data); }
      catch (error) {
        try { await abandon(); } finally { releaseBuild(); }
        throw error;
      }
    }
    const bytes = backgroundHtml ? backgroundHtml.bytes(data) :
      encoded === undefined ? Infinity : Buffer.byteLength(encoded);
    if (bytes + backgroundBytes <= maxBackgroundBytes) {
      backgroundPages++;
      backgroundBytes += bytes;
      void save(encoded).finally(() => {
        backgroundPages--;
        backgroundBytes -= bytes;
        backgroundHtml?.published?.();
      }).catch(error => logFailure("Reader background publication failed", error));
      return data;
    }
  }
  await save();
  return data;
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
    [layer, corpusLifetime, key, revision, until], "registerLegacy");
}

// Coalesce access timestamps so repeated warm reads do not each take SQLite's writer lock.
const recentUses = new WeakMap<CorpusStore, Map<string, number>>();
const scheduledUses = new WeakSet<CorpusStore>();
function scheduleUses(db: CorpusStore) {
  if (scheduledUses.has(db)) return;
  scheduledUses.add(db);
  setTimeout(async () => {
    try { await flushUses(db); }
    catch (error) { logFailure("Reader cache recency update failed", error); }
    finally {
      scheduledUses.delete(db);
      if (recentUses.has(db)) scheduleUses(db);
    }
  }, 1000).unref();
}
function recordUse(db: CorpusStore, key: string) {
  let batch = recentUses.get(db);
  if (!batch) {
    batch = new Map();
    recentUses.set(db, batch);
    scheduleUses(db);
  }
  batch.set(key, Date.now());
}
async function flushUses(db: CorpusStore) {
  const batch = recentUses.get(db);
  if (!batch) return;
  recentUses.delete(db);
  // Start from the touched keys. Starting from the layer index scans the entire
  // LRU while holding SQLite's shared writer lock on every recency flush.
  await db.write(`WITH touches AS MATERIALIZED (
    SELECT r.key,max(r.saved,j.value) AS saved
    FROM json_each(?) j CROSS JOIN corpus_retention r ON r.key=j.key
    WHERE r.layer IN ('api','html')
  ) UPDATE corpus_retention AS r SET saved=t.saved FROM touches t WHERE r.key=t.key`, [JSON.stringify(Object.fromEntries(batch))]);
}

const budgetUsage = `WITH bounded AS (SELECT bytes-(SELECT bytes FROM corpus_layer_usage WHERE layer='static') AS bytes FROM corpus_usage WHERE id=1)
  SELECT bytes-? AS excess,
  (SELECT bytes FROM corpus_layer_usage WHERE layer='api') AS api,
  (SELECT bytes FROM corpus_layer_usage WHERE layer='html') AS html
  FROM bounded WHERE bytes>?`;
type Usage = {api:number; html:number; excess:number};

export async function trimCorpusToCapacity(db: CorpusStore, limit: number, writer: CacheLayer) {
  await flushUses(db);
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
          WHEN c.revision<>s.generation OR c.until<=? THEN 0
          WHEN r.layer=? AND (? IS NULL OR r.saved<=?) THEN 1 ELSE 2 END AS priority
        FROM oldest r JOIN corpus c ON c.key=r.key JOIN reader_state s ON s.id=1
      ), victims AS (
        SELECT key, sum(bytes) OVER (ORDER BY priority,saved,key) - bytes AS preceding
        FROM ranked WHERE priority<2
      ) DELETE FROM corpus WHERE key IN (SELECT key FROM victims WHERE preceding<?) RETURNING 1`,
        [Date.now(), layer, classifiedThrough, classifiedThrough, current.excess]);
    }, "trim");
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
