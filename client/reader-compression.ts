import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, brotliDecompressSync } from "node:zlib";

const compress = promisify(brotliCompress);

function cachedBytes(value: unknown, source: Buffer) {
  if (typeof value !== "string") return;
  try {
    const bytes = Buffer.from(value, "base64");
    if (brotliDecompressSync(bytes, { maxOutputLength: source.length }).equals(source)) return bytes;
  } catch {
    // A damaged cache entry is a miss.
  }
}

// Follow Nitro's gzip selection, including its size threshold and MIME checks.
// The canonical and legacy Quran URLs often share identical file contents.
export async function compressReaderAssets(directory: string) {
  const cache = join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "islamdb", "reader-brotli.json");
  let previous: Record<string, unknown> = {};
  try {
    previous = JSON.parse(readFileSync(cache, "utf8")) ?? {};
  } catch {
    // First build or unreadable cache.
  }
  const current = new Map<string, Promise<Buffer>>();
  let reused = 0;
  const files = readdirSync(directory, { recursive: true, encoding: "utf8" }).filter(file => file.endsWith(".gz"));
  // Limit concurrent encoders without making small assets wait for a large bundle.
  const pending = files.values();
  async function worker() {
    for (const file of pending) {
      const path = join(directory, file.slice(0, -3));
      if (!existsSync(path) || existsSync(path + ".br")) continue;
      const source = readFileSync(path);
      const key = createHash("sha256").update(source).digest("hex");
      let result = current.get(key);
      if (!result) {
        const cached = cachedBytes(previous[key], source);
        if (cached) reused++;
        result = cached ? Promise.resolve(cached) : compress(source);
        current.set(key, result);
      }
      writeFileSync(path + ".br", await result);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`Brotli: reused ${reused} of ${current.size} distinct assets for ${files.length} files`);
  // Replace just one generation. Concurrent builds never read a partial file.
  const next: Record<string, string> = {};
  for (const [key, result] of current) next[key] = (await result).toString("base64");
  try {
    mkdirSync(dirname(cache), { recursive: true });
    const temporary = cache + "." + process.pid;
    writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
    renameSync(temporary, cache);
  } catch {
    console.warn("Could not save the reader compression cache");
  }
}
