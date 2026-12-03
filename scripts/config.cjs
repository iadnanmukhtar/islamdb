const { readFileSync } = require("node:fs");
const { homedir } = require("node:os");
const { resolve } = require("node:path");

const root = resolve(__dirname, "..");
const path = process.env.ISLAMDB_SETTINGS || resolve(root, "settings.json");
let settings = {};
try {
  settings = JSON.parse(readFileSync(path, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT" || process.env.ISLAMDB_SETTINGS)
    throw new Error(`Could not read IslamDB settings at ${path}`, { cause: error });
}
// Resolve deployment overrides once. Shared domain modules receive these same settings.
const env = process.env;
function positiveInteger(name, value, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(number) || number < 1 || number > max)
    throw new Error(`Invalid positive integer for ${name}`);
  return number;
}

const server = settings.server ??= {};
const host = server.host || "127.0.0.1";
const apiPort = positiveInteger("server.apiPort", server.apiPort ?? 3005, 65535);
const readerPort = positiveInteger("server.readerPort", server.readerPort ?? 3006, 65535);
const localHost = host === "::" ? "[::1]" : host === "0.0.0.0" ? "127.0.0.1" :
  host.includes(":") ? "[" + host + "]" : host;
const apiOrigin = env.ISLAMDB_API_ORIGIN || server.apiOrigin || `http://${localHost}:${apiPort}`;

settings.sharedRoot = resolve(root, env.HADITHDB_ROOT || settings.sharedRoot || "../hadithdb");
const mysql = settings.mysql ??= {};
const connection = env.ISLAMDB_MYSQL_URL ? { uri: env.ISLAMDB_MYSQL_URL } : mysql.connection;
mysql.connectionLimit = positiveInteger("mysql.connectionLimit", mysql.connectionLimit ?? 6);

const logging = settings.logging ??= {};
logging.slowQueryMs = positiveInteger("logging.slowQueryMs", logging.slowQueryMs ?? 3000);

const meili = settings.meilisearch ??= {};
meili.host = env.MEILI_HOST || meili.host;
meili.searchKey = env.MEILI_SEARCH_KEY || meili.searchKey;
meili.writeKey = env.MEILI_WRITE_KEY || meili.writeKey;
meili.index = env.ISLAMDB_SEARCH_INDEX || meili.index || "islamdb_v1";
meili.batchSize = positiveInteger("meilisearch.batchSize", env.ISLAMDB_BATCH_SIZE || (meili.batchSize ?? 200), 1000);
meili.timeoutMs = positiveInteger("meilisearch.timeoutMs", meili.timeoutMs ?? 30000);

const search = settings.search ??= {};
search.backend = "meilisearch";
search.itemsPerPage = positiveInteger("search.itemsPerPage", search.itemsPerPage ?? 50, 100);
const blog = settings.blog ??= {};
blog.itemsPerPage = positiveInteger("blog.itemsPerPage", blog.itemsPerPage ?? 5);

const publication = settings.publication ??= {};
publication.publicOrigin = env.ISLAMDB_PUBLIC_ORIGIN || publication.publicOrigin || settings.site?.url;
publication.websubHub = env.ISLAMDB_WEBSUB_HUB || publication.websubHub;
publication.stateDir = env.ISLAMDB_STATE_DIR || publication.stateDir || resolve(homedir(), ".islamdb");

settings.communityMediaCacheDir = resolve(publication.stateDir, "cache", "community-media");

const upstreams = settings.upstreams ??= {};
upstreams.tajwidUrl ??= "https://api.quran.com/api/v4/quran/verses/uthmani_tajweed";
upstreams.announcementsUrl ??= "https://masjidal.com/api/v2/masjids/5AvPx2KX?date_end=2024-06-21&date_start=2024-06-11&expand=slideshow,announcements";

module.exports = { root, settings, connection, host, apiPort, readerPort, apiOrigin };
