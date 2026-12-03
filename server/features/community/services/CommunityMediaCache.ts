import { hasDatabaseCode } from "../../../dbErrors.js";
import path from "path";
import crypto from "crypto";
import Utils from "../../reader/services/Utils.js";
import fsModule from "fs";
import debug from "../../reader/services/Debug.js";
import runtime from "../../../runtime.js";

const fs = fsModule.promises;

const directory = () => runtime.settings?.communityMediaCacheDir || Utils.cacheBookDirectory('media', 'community');
function filename(id: string) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw new Error('Invalid media cache ID');
  return path.join(directory(), id + '.bin');
}
async function remove(id: string) {
  await fs.rm(filename(id), { force: true });
}
async function invalidate() {
  await fs.rm(directory(), { recursive: true, force: true });
}
async function load(id: string, metadata: { mime: string; bytes: number | string }, fetchImage: () => Promise<{ mime: string; data: Buffer }>) {
  if (!runtime.settings?.communityMediaCacheDir && !Utils.diskCacheEnabled()) return fetchImage();
  // Uploads/imports use immutable, unique IDs. Replacing a cover creates a new
  // URL. Metadata is checked after authorization on every request, not cached.
  const signature = crypto.createHash('sha256').update(JSON.stringify([id, metadata.mime, Number(metadata.bytes)])).digest('hex') + '\n';
  const file = filename(id);
  try {
    const cached = await fs.readFile(file);
    if (cached.subarray(0, 65).toString() === signature && cached.length - 65 === Number(metadata.bytes)) return { mime: metadata.mime, data: cached.subarray(65) };
  } catch (error) { if (!hasDatabaseCode(error, 'ENOENT')) log(error); }
  const image = await fetchImage();
  const temporary = `${file}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(temporary, Buffer.concat([Buffer.from(signature), image.data]), { mode: 0o600 });
    await fs.rename(temporary, file);
  } catch (error) { log(error); }
  finally { await fs.rm(temporary, { force: true }).catch(log); }
  return image;
}
function log(error: unknown) { debug('hadithdb:CommunityMediaCache').error(`Media cache: ${error instanceof Error ? error.message : String(error)}`); }
export default { load, remove, invalidate };
