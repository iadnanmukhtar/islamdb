import { addTiming, type RequestTimings } from "../shared/request-timings.js";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { tracingChannel } from "node:diagnostics_channel";
import { settings } from "../scripts/config.js";

type QueryRequest = { timings?: RequestTimings; url: string | null; apiUrl?: string; freshReader?: boolean; tafsirRead?: boolean; readerCache?: string[]; flushKeys?: Set<string> };
export const queryRequest = new AsyncLocalStorage<QueryRequest>();

export function logSlowQuery(start: number, failed: boolean, describe: () => object, request: QueryRequest | null = queryRequest.getStore() ?? null) {
  const durationMs = performance.now() - start;
  const thresholdMs = settings.logging.slowQueryMs;
  if (durationMs < thresholdMs) return;
  console.warn(JSON.stringify({
    timestamp: new Date().toISOString(), event: "slow_query",
    durationMs: Math.round(durationMs), thresholdMs, outcome: failed ? "error" : "ok",
    url: request?.url ?? null, apiUrl: request?.apiUrl,
    ...describe(),
  }));
}

function describeSql(query: string) {
  // mysql2's query channel receives interpolated SQL. Remove literals before extracting identifiers or fingerprinting.
  const shape = query.replace(/'(?:\\[\s\S]|''|[^'\\])*'|"(?:\\[\s\S]|""|[^"\\])*"|\/\*[\s\S]*?\*\/|(?:--\s|#)[^\n]*|\b(?:0x[\da-f]+|\d+(?:\.\d+)?)\b/gi, "?")
    .replace(/\s+/g, " ").trim();
  const operation = shape.match(/^(SELECT|INSERT|UPDATE|DELETE|WITH|REPLACE|CALL|SET|START|COMMIT|ROLLBACK|SHOW|ALTER|CREATE|DROP)\b/i)?.[1].toUpperCase() ?? "OTHER";
  const tables = [...new Set(Array.from(shape.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+`?([a-z_][\w$]*)/gi), m => m[1]))].slice(0, 8);
  return { engine: "mysql", operation, tables, fingerprint: createHash("sha256").update(shape).digest("hex").slice(0, 16) };
}

for (const channelName of ["mysql2:pool:connect", "mysql2:query", "mysql2:execute"]) {
  const channel = tracingChannel(channelName);
  const starts = new WeakMap<object, { time: number; request?: QueryRequest }>();
  channel.start.subscribe(context => starts.set(context as object, {
    time: performance.now(), request: queryRequest.getStore(),
  }));
  // A pooled socket can complete work in a different request's async context.
  // Restore the submitter for queued pool acquisitions and callback-based queries.
  channel.asyncStart.bindStore(queryRequest, context => starts.get(context as object)?.request ?? { url: null });
  const acquire = channelName === "mysql2:pool:connect";
  const finish = (context: object, failed: boolean) => {
    const start = starts.get(context);
    if (start === undefined) return;
    addTiming(start.request?.timings, acquire ? "mysql-acquire" : "mysql-query", performance.now() - start.time);
    if (acquire) return;
    logSlowQuery(start.time, failed, () => describeSql((context as { query: string }).query), start.request ?? null);
  };
  channel.error.subscribe(context => finish(context as object, true));
  channel.asyncStart.subscribe(context => {
    if (!(context as { error?: unknown }).error) finish(context as object, false);
  });
}
