import { refreshCanonicalModel } from "./features/library/canonicalModel.js";
import { startEditIndexWorker } from "./features/search/contentIndex.js";
import { startPublicationNotifications, stopPublicationNotifications } from "./features/seo/publications.js";
import { app } from "./app.js";
import { pool } from "./db.js";
import { host as configuredHost, apiPort } from "../scripts/config.js";
import { startMemoryLog } from "../scripts/runtime-memory.js";
startMemoryLog("api");
await refreshCanonicalModel();
async function pollCanonicalRevision() {
  try {
    await refreshCanonicalModel();
  } catch (error) {
    console.error("Canonical TOC refresh failed", error);
  }
  setTimeout(pollCanonicalRevision, 15000).unref();
}
setTimeout(pollCanonicalRevision, 15000).unref();
const preflight = process.env.ISLAMDB_PREFLIGHT === "1";
const stopEditIndexWorker = preflight ? undefined : startEditIndexWorker();
const port = Number(process.env.PORT || apiPort);
const host = process.env.HOST || configuredHost;
const server = app.listen(port, host, (error) => {
  if (error) throw error;
  if (!preflight) startPublicationNotifications();
  console.log(`IslamDB API http://${host}:${port}/api/v1`);
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => { stopPublicationNotifications(); stopEditIndexWorker?.(); server.close(() => void pool.end()); });
