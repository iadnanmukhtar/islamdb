// Loaded before the API or reader imports HTTP, Express or database drivers.
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");

const root = resolve(__dirname, "..");
const file = process.env.ISLAMDB_SETTINGS || resolve(root, "settings.json");
let settings;
try {
  settings = JSON.parse(readFileSync(file, "utf8")).newRelic;
} catch (error) {
  if (error.code !== "ENOENT" || process.env.ISLAMDB_SETTINGS) throw error;
}

if (!process.env.NEW_RELIC_LICENSE_KEY && settings?.licenseKey)
  process.env.NEW_RELIC_LICENSE_KEY = settings.licenseKey;

if (process.env.NEW_RELIC_LICENSE_KEY) {
  process.env.NEW_RELIC_HOME = root;
  process.env.NEW_RELIC_APP_NAME ||= settings?.appName || "IslamDB";
  const logDirectory = settings?.logDirectory;
  if (logDirectory && !process.env.NEW_RELIC_LOG) {
    const entry = process.env.pm_exec_path || process.argv[1];
    const service = entry?.includes("/client/") ? "reader" : "api";
    process.env.NEW_RELIC_LOG = resolve(logDirectory, `newrelic-${service}.log`);
  }
  // The Mac preview has no production volume. Avoid a checkout-local log.
  if (!process.env.NEW_RELIC_LOG) process.env.NEW_RELIC_LOG_ENABLED = "false";
  require("newrelic/esm-loader.mjs");
  const agent = require("newrelic");
  globalThis.islamdbBrowserTimingHeader = () => agent.getBrowserTimingHeader();
}
