import type { RowDataPacket } from "mysql2";
import type { mcpSearch } from "../search.js";
type RawRow = Omit<RowDataPacket, "constructor">;
type SearchOptions = Parameters<typeof mcpSearch>[3];
type Search = (query: string, filters: string[], offset: number, options: SearchOptions) => Promise<RawRow[] & {total?: number}>;
interface Scope { scope: string; query: string; filters?: string[]; searchOptions?: Partial<SearchOptions> }
interface PageOptions<T> extends Scope {
  offset?: number; cursor?: string; limit: number;
  mapItem(raw: RawRow): T | null;
  key(item: T, raw: RawRow): string;
  merge?(previous: T, item: T, raw: RawRow): T;
}
import crypto from "crypto";

const CURSOR_VERSION = 1;
const MAX_RAW_RESULTS = 100;
const MAX_LOGICAL_OFFSET = 500;
const MAX_RAW_PAGES_PER_CALL = 6;
const SEARCH_DEADLINE_MS = 10000;
const PAGINATION_DEPTH_ERROR = 'Pagination depth exceeded. Refine the query or restart from an earlier cursor.';

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, entry]) => [key, stableValue(entry)]));
}

function searchFingerprint(options: Scope) {
  const contract = stableValue({
    scope: options.scope,
    query: options.query,
    filters: options.filters || [],
    searchOptions: options.searchOptions || {}
  });
  return crypto.createHash('sha256').update(JSON.stringify(contract)).digest('hex').slice(0, 24);
}

function encodeCursor(offset: number, fingerprint: string) {
  return Buffer.from(JSON.stringify({ v: CURSOR_VERSION, o: offset, f: fingerprint }), 'utf8').toString('base64url');
}

function decodeCursor(cursor: unknown, fingerprint: string) {
  if (typeof cursor !== 'string' || !cursor || cursor.length > 512)
    throw new Error('Invalid search cursor.');
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (parsed.v !== CURSOR_VERSION || !Number.isInteger(parsed.o) || parsed.o < 0 || parsed.f !== fingerprint)
      throw new Error('Invalid search cursor.');
    return Number(parsed.o);
  } catch (err) {
    throw new Error('Invalid search cursor.');
  }
}

function logicalOffset(options: {cursor?: string; offset?: number}, fingerprint: string) {
  if (options.cursor !== undefined) {
    if (options.offset !== undefined && options.offset !== 0)
      throw new Error('Use either cursor or offset, not both.');
    return decodeCursor(options.cursor, fingerprint);
  }
  return options.offset || 0;
}

function withDeadline<T>(promise: Promise<T>, deadlineAt: number) {
  const remaining = deadlineAt - Date.now();
  if (remaining <= 0)
    return Promise.reject(new Error('Search request deadline exceeded.'));
  let timer: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<never>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Search request deadline exceeded.')), remaining);
    })
  ]).finally(() => clearTimeout(timer));
}

async function searchPage<T>(options: PageOptions<T>, context: {search?: Search; deadlineMs?: number} = {}) {
  const fingerprint = searchFingerprint(options);
  const offset = logicalOffset(options, fingerprint);
  if (offset > MAX_LOGICAL_OFFSET)
    throw new Error(PAGINATION_DEPTH_ERROR);
  const search: Search = context.search || (await import("../search.js")).mcpSearch;
  const results: T[] = [];
  const positions = new Map<string,number>();
  const targetCount = offset + options.limit + 1;
  let rawOffset = 0;
  let rawPagesScanned = 0;
  let rawTotal = null;
  let exhausted = false;
  const deadlineAt = Date.now() + (context.deadlineMs || SEARCH_DEADLINE_MS);
  while (!exhausted && results.length < targetCount && rawPagesScanned < MAX_RAW_PAGES_PER_CALL) {
    const rawResults = await withDeadline(Promise.resolve(search(options.query, options.filters || [], rawOffset, {
      ...(options.searchOptions || {}),
      resultSize: MAX_RAW_RESULTS,
      resultLimit: MAX_RAW_RESULTS * MAX_RAW_PAGES_PER_CALL,
      redactLogs: true
    })), deadlineAt);
    rawPagesScanned += 1;
    const rawPage = Array.isArray(rawResults) ? rawResults : [];
    if (Number.isFinite(rawResults && rawResults.total))
      rawTotal = Math.min(Number(rawResults.total), MAX_RAW_RESULTS * MAX_RAW_PAGES_PER_CALL);
    for (const rawItem of rawPage) {
      const item = options.mapItem(rawItem);
      if (!item)
        continue;
      const key = options.key(item, rawItem);
      if (!key)
        continue;
      if (positions.has(key)) {
        if (options.merge)
          results[positions.get(key)!] = options.merge(results[positions.get(key)!], item, rawItem);
        continue;
      }
      positions.set(key, results.length);
      results.push(item);
    }
    rawOffset += rawPage.length;
    exhausted = rawPage.length === 0 || (rawTotal !== null ? rawOffset >= rawTotal : rawPage.length < MAX_RAW_RESULTS);
  }
  if (results.length < targetCount && rawPagesScanned >= MAX_RAW_PAGES_PER_CALL && rawOffset >= MAX_RAW_RESULTS * MAX_RAW_PAGES_PER_CALL)
    throw new Error(PAGINATION_DEPTH_ERROR);
  if (offset > results.length)
    throw new Error('Search cursor is past the available results.');
  const pageResults = results.slice(offset, offset + options.limit);
  const nextOffset = offset + pageResults.length;
  const hasMore = nextOffset < results.length;
  return {
    results: pageResults,
    pagination: {
      limit: options.limit,
      returned: pageResults.length,
      offset,
      total_available: exhausted ? results.length : null,
      total_is_exact: exhausted,
      has_more: hasMore,
      next_cursor: hasMore ? encodeCursor(nextOffset, fingerprint) : null
    }
  };
}

export default {
  MAX_LOGICAL_OFFSET,
  MAX_RAW_PAGES_PER_CALL,
  MAX_RAW_RESULTS,
  PAGINATION_DEPTH_ERROR,
  SEARCH_DEADLINE_MS,
  decodeCursor,
  encodeCursor,
  searchFingerprint,
  searchPage
};
