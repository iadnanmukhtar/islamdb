import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import AdmZip from "adm-zip";
import { pool, settings } from "../server/db.js";
import { bookDownload } from "../server/features/library/bookDownloads.js";

test("book files survive revalidation, share cold work and follow virtual source edits", async t => {
  const dir = await mkdtemp(join(tmpdir(), "islamdb-export-"));
  const owner = {id:17, alias:"test-book", type:"hadith", virtual:1, name_en:"Test", description:"Fixture description", revision:"1"};
  const records = [{id:1, num:"1a", sourceBookId:2, body:"سلام ﴿قُلْ *هُوَ* اللَّهُ أَحَدٌ﴾", body_en:"One[^7] and again[^7].", footnotes_en:"[^7]: English note.", footnote:"ملاحظة"}];
  let sourceRevision = 1, scans = 0;
  const conn = {
    execute: async () => [[owner]],
    query: async (sql: string) => {
      if (sql.includes("GET_LOCK")) return [[{acquired:1}]];
      if (sql.includes("IN (?)")) return [[{id:2, revision:sourceRevision}]];
      return [[]];
    },
    commit: async () => {}, rollback: async () => {}, release: () => {},
    connection: {query: () => ({stream: () => { scans++; return Readable.from(records); }})},
  };
  t.mock.method(pool, "getConnection", async () => conn);
  const previous = settings.publication.stateDir;
  settings.publication.stateDir = dir;
  t.after(async () => { settings.publication.stateDir = previous; await rm(dir, {recursive:true, force:true}); });
  async function get(format: "json" | "epub") {
    const {file, digest} = await bookDownload(owner.alias, format);
    try { return {digest, inode:(await file.stat()).ino, data:await file.readFile()}; }
    finally { await file.close(); }
  }
  const [json, epub] = await Promise.all([get("json"),get("epub")]);
  assert.equal(scans, 1);
  assert.equal(JSON.parse(json.data.toString()).entries[0].num, "1a");
  const zip = new AdmZip(epub.data);
  assert.equal(zip.readAsText("mimetype"), "application/epub+zip");
  assert.match(zip.readAsText("book/1.xhtml"), /سلام/);
  const chapter = zip.readAsText("book/1.xhtml");
  assert.match(chapter, /class="quran-ayah" lang="ar">﴿قُلْ/);
  assert.match(chapter, /<em><span class="quran-ayah" lang="ar">هُوَ/);
  assert.ok(zip.getEntry("book/fonts/kitab-base.woff2"));
  assert.ok(zip.getEntry("book/fonts/DigitalKhattV1.otf"));
  assert.match(chapter, /epub:type="noteref"[^>]*href="#entry-1-en-fn-1">7</);
  assert.match(chapter, /epub:type="footnote"[^>]*id="entry-1-ar-fn-1"/);
  assert.match(chapter, /role="doc-backlink"[^>]*href="#entry-1-en-fn-1-ref-2"/);
  assert.doesNotMatch(chapter, /\[\^7\]/);
  assert.match(zip.readAsText("book/details.xhtml"), /Fixture description/);
  assert.match(zip.readAsText("book/details.xhtml"), /Hadith\/Quran Unlocked/);
  assert.match(zip.readAsText("book/nav.xhtml"), /data-items="entry-1"/);
  assert.match(zip.readAsText("book/1.xhtml"), /href="https?:[^"]+\/test-book:1a"/);
  assert.equal((await get("epub")).inode, epub.inode);
  assert.equal(scans, 1);
  // Another report in a source collection changed. Keep both existing files.
  sourceRevision++;
  assert.equal((await get("json")).inode, json.inode);
  assert.equal((await get("epub")).inode, epub.inode);
  records[0].body_en = "Edited";
  sourceRevision++;
  const changed = await get("epub");
  assert.notEqual(changed.digest, epub.digest);
  assert.match(new AdmZip(changed.data).readAsText("book/1.xhtml"), /Edited/);
  records.push({...records[0], id:2, num:"2"});
  owner.revision = "2";
  assert.equal(JSON.parse((await get("json")).data.toString()).entries.length, 2);
  records.shift();
  owner.revision = "3";
  assert.deepEqual(JSON.parse((await get("json")).data.toString()).entries.map((r:{id:number}) => r.id), [2]);
});
