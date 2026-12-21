import { invalidateReaderCache } from "../../../http/readerCache.js";
import Utils from "../../reader/services/Utils.js";
import debug from "../../reader/services/Debug.js";

async function invalidate() {
  await invalidateReaderCache("community:articles");
  await invalidateLegacy();
}
async function invalidateLegacy() {
  if (!Utils.diskCacheEnabled()) return;
  // Also clear the legacy disk cache when it is enabled.
  try {
    await Utils.flushCacheContaining('blog:pages', { strict: true });
  }
  catch (error) { debug('hadithdb:BlogPageCache').error(`Blog cache cleanup failed: ${error instanceof Error ? error.message : String(error)}`); }
}
export default {invalidate, invalidateLegacy};
