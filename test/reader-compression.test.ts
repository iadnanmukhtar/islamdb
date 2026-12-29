import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { brotliCompressSync, brotliDecompressSync, gzipSync } from "node:zlib";
import { compressReaderAssets } from "../client/reader-compression.js";

test("reader compression shares aliases, verifies cached bytes and drops obsolete content", async t => {
  const root = mkdtempSync(join(tmpdir(), "reader-compression-"));
  const oldCache = process.env.XDG_CACHE_HOME;
  t.after(() => {
    if (oldCache === undefined) delete process.env.XDG_CACHE_HOME;
    else process.env.XDG_CACHE_HOME = oldCache;
    rmSync(root, { recursive: true, force: true });
  });
  process.env.XDG_CACHE_HOME = root;
  const cache = join(root, "islamdb", "reader-brotli.json");
  async function build(name: string, content: string) {
    const dir = join(root, name);
    mkdirSync(dir);
    for (const file of ["current.js", "legacy.js"]) {
      writeFileSync(join(dir, file), content);
      writeFileSync(join(dir, file + ".gz"), gzipSync(content));
    }
    await compressReaderAssets(dir);
    for (const file of ["current.js.br", "legacy.js.br"]) {
      assert.equal(brotliDecompressSync(readFileSync(join(dir, file))).toString(), content);
    }
    const keys = Object.keys(JSON.parse(readFileSync(cache, "utf8")));
    assert.equal(keys.length, 1);
    return keys[0];
  }
  const key = await build("cold", "first");
  assert.equal(await build("warm", "first"), key);
  writeFileSync(cache, JSON.stringify({ [key]: brotliCompressSync("wrong").toString("base64") }));
  await build("mismatch", "first");
  writeFileSync(cache, JSON.stringify({ [key]: "broken" }));
  await build("damaged", "first");
  assert.notEqual(await build("changed", "second"), key);
});
