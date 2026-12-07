import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bookRedirectFile, renamedBookPath, resolveBookRedirect } from "../shared/book-redirects.js";
import assert from "node:assert/strict";
import { test } from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { default: aliases } = await import("../server/features/library/services/BookAliases.js");

test("historical book aliases preserve the passage and match whole URL components", () => {
  const books = [{ type: "hadith", alias: "new-name", properties: { url_aliases: ["old-name"] } }];
  assert.equal(renamedBookPath("/old-name:100", aliases.redirectPairs(books)), "/new-name:100");
  assert.equal(renamedBookPath("/old-name/1/2", aliases.redirectPairs(books)), "/new-name/1/2");
  assert.equal(renamedBookPath("/old-name-extra:100", aliases.redirectPairs(books)), "");
});

test("translation chapter redirects compose with historical aliases", () => {
  const catalog = { aliases: aliases.redirectPairs([{ type: "trans", alias: "new", properties: { url_aliases: ["old"] } }]), translations: ["new"] };
  assert.equal(resolveBookRedirect("/quran/old/002/", catalog), "/quran/new/2/1");
  assert.equal(resolveBookRedirect("/quran/new/115", catalog), "");
  assert.equal(resolveBookRedirect("/quran/unknown/2", catalog), "");
});

test("reader redirects follow atomic catalog replacement and use the API only when the file is unavailable", async t => {
  const dir = await mkdtemp(join(tmpdir(), "reader-redirects-"));
  const previous = process.env.ISLAMDB_STATE_DIR;
  process.env.ISLAMDB_STATE_DIR = dir;
  t.after(async () => {
    if (previous === undefined) delete process.env.ISLAMDB_STATE_DIR;
    else process.env.ISLAMDB_STATE_DIR = previous;
    await rm(dir, { recursive: true, force: true });
  });
  const { readerBookRedirect } = await import("../client/src/shared/book-redirects.server.js");
  const fallback = t.mock.method(globalThis, "fetch", async () => Response.json({ path: "/fallback" }));
  const catalog = join(dir, bookRedirectFile);
  async function publish(target: string) {
    await writeFile(catalog + ".tmp", JSON.stringify({ aliases: [["/old", target]], translations: [] }));
    await rename(catalog + ".tmp", catalog);
  }
  await publish("/first");
  assert.equal(await readerBookRedirect("/old:1", {}), "/first:1");
  assert.equal(await readerBookRedirect("/current:1", {}), "");
  await publish("/other");
  assert.equal(await readerBookRedirect("/old:1", {}), "/other:1");
  assert.equal(fallback.mock.callCount(), 0);
  await rm(catalog);
  assert.equal(await readerBookRedirect("/old:1", {}), "/fallback");
  assert.equal(fallback.mock.callCount(), 1);
});
