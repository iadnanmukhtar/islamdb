import Utils from "../../reader/services/Utils.js";
import debug from "../../reader/services/Debug.js";

async function invalidate() {
  if (!Utils.diskCacheEnabled()) return;
  // The revision check remains authoritative if this local cleanup fails.
  try {
    await Utils.flushCacheContaining('blog:pages', { strict: true });
  }
  catch (error) { debug('hadithdb:BlogPageCache').error(`Blog cache cleanup failed: ${error instanceof Error ? error.message : String(error)}`); }
}
export default {invalidate};
