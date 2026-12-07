import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PoolOptions } from "mysql2";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";

export const root = dirname(fileURLToPath(import.meta.resolve("#repository")));
const path = process.env.ISLAMDB_SETTINGS || resolve(root, "settings.json");
// Older settings files can also contain optional provider-specific keys.
export const settings: Record<string, any> = readSettings();
function readSettings() {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (
      !(error instanceof Error && "code" in error && error.code === "ENOENT") ||
      process.env.ISLAMDB_SETTINGS
    )
      throw new Error(`Could not read IslamDB settings at ${path}`, {
        cause: error,
      });
  }
  return {};
}
// Resolve deployment overrides once. Shared domain modules receive these same settings.
const env = process.env;
function positiveInteger(
  name: string,
  value: unknown,
  max = Number.MAX_SAFE_INTEGER,
) {
  const number = Number(value);
  if (
    !/^\d+$/.test(String(value)) ||
    !Number.isSafeInteger(number) ||
    number < 1 ||
    number > max
  )
    throw new Error(`Invalid positive integer for ${name}`);
  return number;
}

const server = (settings.server ??= {});
export const host = server.host || "127.0.0.1";
export const apiPort = positiveInteger(
  "server.apiPort",
  server.apiPort ?? 3005,
  65535,
);
export const readerPort = positiveInteger(
  "server.readerPort",
  server.readerPort ?? 3006,
  65535,
);
const localHost =
  host === "::"
    ? "[::1]"
    : host === "0.0.0.0"
      ? "127.0.0.1"
      : host.includes(":")
        ? "[" + host + "]"
        : host;
export const apiOrigin =
  env.ISLAMDB_API_ORIGIN ||
  server.apiOrigin ||
  `http://${localHost}:${apiPort}`;

const mysql = (settings.mysql ??= {});
// Older installations kept driver options in the connection object. Keep them
// readable until their private settings file is migrated.
const legacyConnection = mysql.connection;
mysql.queueLimit ??= legacyConnection?.queueLimit ?? 0;
if (!Number.isSafeInteger(mysql.queueLimit) || mysql.queueLimit < 0)
  throw new Error("Invalid nonnegative integer for mysql.queueLimit");
mysql.waitForConnections ??= legacyConnection?.waitForConnections ?? true;
if (typeof mysql.waitForConnections !== "boolean")
  throw new Error("Expected a boolean for mysql.waitForConnections");
mysql.charset ??= "utf8mb4_unicode_ci";
if (typeof mysql.charset !== "string" || !mysql.charset.trim())
  throw new Error("Expected a charset name for mysql.charset");
function connectionFromUrl(uri: string): PoolOptions {
  const url = new URL(uri);
  // mysql2 merges URI options over explicitly supplied false and zero values.
  for (const option of ["connectionLimit", "queueLimit", "charset", "waitForConnections"])
    url.searchParams.delete(option);
  return { uri: url.href };
}
export const connection: PoolOptions | undefined = env.ISLAMDB_MYSQL_URL
  ? connectionFromUrl(env.ISLAMDB_MYSQL_URL)
  : mysql.connection;
mysql.connectionLimit = positiveInteger(
  "mysql.connectionLimit",
  mysql.connectionLimit ?? 6,
);

const logging = (settings.logging ??= {});
// Production settings are maintained separately. Prefer the current spelling
// when a deployment has both versions of a flag.
for (const [name, previous, fallback] of [
  ["emitRuntimeMemory", "memory", true],
  ["emitCacheMisses", "cacheMisses", false],
  ["emitReaderCacheTimings", "readerCacheTimings", true],
  ["emitMcpRequests", "mcpRequests", true],
] as const) {
  logging[name] ??= logging[previous] ?? fallback;
  if (typeof logging[name] !== "boolean") throw new Error(`Expected a boolean for logging.${name}`);
}
if (logging.emitSlowQuery === undefined) {
  logging.emitSlowQuery = positiveInteger("logging.emitSlowQuery",
    logging.slowQueryThresholdMs ?? logging.slowQueryMs ?? 3000);
}
if (logging.emitSlowQuery !== false && (!Number.isFinite(logging.emitSlowQuery) || logging.emitSlowQuery < 0))
  throw new Error("Expected false or a nonnegative millisecond threshold for logging.emitSlowQuery");

const search = (settings.search ??= {});
// Production settings live outside the release and can be migrated after deployment.
const legacyMeili = settings.meilisearch;
const meili = (search.meilisearch ??= {});
meili.host = env.MEILI_HOST || (meili.host ?? legacyMeili?.host);
meili.searchKey = env.MEILI_SEARCH_KEY || (meili.searchKey ?? legacyMeili?.searchKey);
meili.writeKey = env.MEILI_WRITE_KEY || (meili.writeKey ?? legacyMeili?.writeKey);
meili.index = env.ISLAMDB_SEARCH_INDEX || (meili.index ?? legacyMeili?.index) || "islamdb_v1";
search.batchSize = positiveInteger(
  "search.batchSize",
  env.ISLAMDB_BATCH_SIZE || (search.batchSize ?? legacyMeili?.batchSize ?? 200),
  1000,
);
search.timeoutMs = positiveInteger(
  "search.timeoutMs",
  search.timeoutMs ?? legacyMeili?.timeoutMs ?? 30000,
);

search.itemsPerPage = positiveInteger(
  "search.itemsPerPage",
  search.itemsPerPage ?? 50,
  100,
);
const blog = (settings.blog ??= {});
blog.itemsPerPage = positiveInteger(
  "blog.itemsPerPage",
  blog.itemsPerPage ?? 5,
);

const publication = (settings.publication ??= {});
publication.readerImportsPublishEdits ??= false;
if (typeof publication.readerImportsPublishEdits !== "boolean")
  throw new Error("Expected a boolean for publication.readerImportsPublishEdits");
publication.publicOrigin =
  env.ISLAMDB_PUBLIC_ORIGIN || publication.publicOrigin || settings.site?.url;
publication.websubHub = env.ISLAMDB_WEBSUB_HUB || publication.websubHub;
publication.stateDir =
  env.ISLAMDB_STATE_DIR ||
  publication.stateDir ||
  resolve(homedir(), ".islamdb");

settings.communityMediaCacheDir = resolve(
  publication.stateDir,
  "cache",
  "community-media",
);

const upstreams = (settings.upstreams ??= {});
upstreams.tajwidUrl ??=
  "https://api.quran.com/api/v4/quran/verses/uthmani_tajweed";
upstreams.announcementsUrl ??=
  "https://masjidal.com/api/v2/masjids/5AvPx2KX?date_end=2024-06-21&date_start=2024-06-11&expand=slideshow,announcements";

export default {
  root,
  settings,
  connection,
  host,
  apiPort,
  readerPort,
  apiOrigin,
};
