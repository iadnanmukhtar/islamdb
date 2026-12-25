import test from "node:test";
import assert from "node:assert/strict";
import type { Request } from "express";

test("Quranpedia coverage and reader lookups", {skip: process.env.QURANPEDIA_TEST !== "1"}, async t => {
  const { pool, rows } = await import("../server/db.js");
  t.after(() => pool.end());
  const { quranResource } = await import("../server/features/quran/quran.js");
  const { sourceRecords } = await import("../server/features/quran/quranpedia.js");
  const totals = await rows(`SELECT dataset,COUNT(*) n FROM quranpedia_records
    WHERE reference <> '@' GROUP BY dataset`);
  const expected = { abrogation:182, mujtaba:5895, grammar:6236, gharib:4775,
    qiraat:276, pages:604, surahs:114, boundaries:2, imala:42, "riwayat-help":1 };
  for (const [name,count] of Object.entries(expected))
    assert.equal(Number(totals.find(row => row.dataset === name)?.n),count,name);
  const pages = await sourceRecords<import("../server/features/quran/quranpedia.js").PageNotes>("pages");
  for (let n=1;n<=604;n++) {
    const page = pages[n];
    assert.equal(page.page,n);
    assert.equal(page.sourcePage,n+8);
    assert.ok(page.farsh.length + page.usul.length);
  }
  const get = (path:string) => quranResource({ path,query:{} } as Request) as Promise<any>;
  const [ref] = Object.keys(await sourceRecords("abrogation"));
  const path = "/ayah-study/" + ref.replace(":","/");
  assert.equal(Number((await get(path+"/counts")).abrogation),1);
  assert.ok((await get(path+"/abrogation")).author);
  assert.ok((await get("/ayah-study/2/255/grammar")).sentences.length);
  assert.match((await get("/qiraat/26/1/1")).items[0].sections[0].lines[2], /وإظهار نون/);
});
