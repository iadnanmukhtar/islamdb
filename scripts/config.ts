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
export const connection: PoolOptions | undefined = env.ISLAMDB_MYSQL_URL
  ? { uri: env.ISLAMDB_MYSQL_URL }
  : mysql.connection;
mysql.connectionLimit = positiveInteger(
  "mysql.connectionLimit",
  mysql.connectionLimit ?? 6,
);

const logging = (settings.logging ??= {});
for (const [name, fallback] of Object.entries({ memory: true, cacheMisses: false, mcpRequests: true })) {
  logging[name] ??= fallback;
  if (typeof logging[name] !== "boolean") throw new Error(`Expected a boolean for logging.${name}`);
}
logging.slowQueryMs = positiveInteger(
  "logging.slowQueryMs",
  logging.slowQueryMs ?? 3000,
);

const meili = (settings.meilisearch ??= {});
meili.host = env.MEILI_HOST || meili.host;
meili.searchKey = env.MEILI_SEARCH_KEY || meili.searchKey;
meili.writeKey = env.MEILI_WRITE_KEY || meili.writeKey;
meili.index = env.ISLAMDB_SEARCH_INDEX || meili.index || "islamdb_v1";
meili.batchSize = positiveInteger(
  "meilisearch.batchSize",
  env.ISLAMDB_BATCH_SIZE || (meili.batchSize ?? 200),
  1000,
);
meili.timeoutMs = positiveInteger(
  "meilisearch.timeoutMs",
  meili.timeoutMs ?? 30000,
);

const search = (settings.search ??= {});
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
