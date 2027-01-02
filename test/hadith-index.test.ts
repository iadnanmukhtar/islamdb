import { canonicalTest, data, snapshot } from "./canonicalFixture.js";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { indexSourceRows } from "../server/features/library/hadithIndex.js";

test("the index follows new original heading mappings without borrowing virtual topics", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE books(id INTEGER, ordinal INTEGER, alias TEXT, virtual INTEGER, type TEXT, hidden INTEGER);
    CREATE TABLE toc(id INTEGER, bookId INTEGER);
    CREATE TABLE hadiths(id INTEGER, bookId INTEGER, tocId INTEGER, num TEXT, ordinal INTEGER);
    CREATE TABLE hadith_canonical_assignments(toc_id INTEGER PRIMARY KEY, topic_id TEXT);
    CREATE TABLE hadiths_virtual(id INTEGER, bookId INTEGER, tocId INTEGER, hadithId INTEGER, ordinal INTEGER);
    INSERT INTO books VALUES (1,1,'new-source',0,'hadith',0),(2,2,'compiler',1,'hadith',0),
      (3,3,'private',0,'hadith',1),(4,4,'commentary',0,'sharh',0);
    ALTER TABLE books ADD COLUMN properties TEXT;
    INSERT INTO toc VALUES (11,1),(22,2),(33,3),(44,4);
    INSERT INTO hadiths VALUES (100,1,11,'1',1),(200,2,22,'1',1),(300,3,33,'1',1),(400,4,44,'1',1);
    INSERT INTO hadiths_virtual VALUES (5,2,22,100,1);
    INSERT INTO hadith_canonical_assignments VALUES (22,'faith'),(33,'faith'),(44,'faith');
  `);
  const ids = (topics?: string[]) => {
    const {sql, args} = indexSourceRows(topics);
    return db.prepare(sql).all(...args).map(row => row.entryId);
  };
  assert.deepEqual(ids(), []);
  db.exec("INSERT INTO hadith_canonical_assignments VALUES (11,'prayer')");
  assert.deepEqual(ids(), [100]);
  assert.deepEqual(ids(["faith"]), []);
  assert.deepEqual(ids(["faith", "prayer"]), [100]);

  db.exec(`
    INSERT INTO books (id,ordinal,alias,virtual,type,hidden) VALUES (5,5,'ahmad',0,'hadith',0),(6,6,'ahmad-topical',1,'hadith',0);
    UPDATE books SET properties='{"canonicalIndexSourceId":5}' WHERE id=6;
    INSERT INTO toc VALUES (55,5),(66,6),(67,6);
    INSERT INTO hadiths VALUES (500,5,55,'42',1),(501,5,55,'43',2);
    INSERT INTO hadith_canonical_assignments VALUES (66,'faith'),(67,'prayer');
    INSERT INTO hadiths_virtual VALUES (6,6,67,500,2),(7,6,66,500,1),(8,6,66,300,3),
      (9,6,66,100,4),(10,2,22,501,1);
  `);
  assert.deepEqual(ids(), [100,500]);
  assert.deepEqual(ids(["faith"]), [500]);
  assert.deepEqual(ids(["prayer"]), [100]);
  db.exec("UPDATE books SET virtual=0,alias='mixed-compiler' WHERE id=6; INSERT INTO hadiths VALUES (600,6,67,'3',3)");
  assert.deepEqual(ids(["faith"]), [500]);
  assert.deepEqual(ids(["prayer"]), [100,600]);
  db.exec("UPDATE books SET hidden=1 WHERE id=6");
  assert.deepEqual(ids(), [100]);
  db.exec("INSERT INTO hadith_canonical_assignments VALUES (55,'prayer'); UPDATE books SET hidden=0 WHERE id=6");
  assert.deepEqual(ids(["faith"]), []);
  assert.deepEqual(ids(["prayer"]).sort(), [100,500,501,600]);
});

canonicalTest("all canonical paths have one to four levels and unique coordinates", async () => {
  const { ancestors, indexCoordinates } = await import("../server/features/library/canonicalHadithLocation.js");
  const coordinates = indexCoordinates();
  const seen = new Set<string>();
  for (const {id, parent} of data.topics) {
    const parts = coordinates.get(id)!;
    assert.ok(parts.length >= 1 && parts.length <= 4, id);
    assert.equal(parts.length, ancestors(id).length, id);
    assert.deepEqual(parts.slice(0, -1), parent ? coordinates.get(parent) : [], id);
    assert.ok(!seen.has(parts.join(".")), id);
    seen.add(parts.join("."));
  }
  assert.deepEqual(ancestors("straightening-rows"), ["straightening-rows", "lead", "worship", "prayer"]);
});

// Source-specific assertions require the complete reviewed database export.
if (snapshot) {
  test("reference collections retain their native heading counts", () => {
    for (const [alias, count] of [["nasai-kubra", 4467], ["matalib", 1380], ["ahmad-topical", 2814], ["fadail", 205]] as const) {
      const groups = data.sources[alias];
      const headings = Object.values(groups).flat();
      assert.equal(headings.length, count, `Unexpected heading count for ${alias}`);
    }
  });

  test("topical Ahmad maps specific headings to new and existing subjects", () => {
    const groups = data.sources["ahmad-topical"];
    assert.ok(groups.witr.includes(178542));
    assert.ok(groups["witr-time"].includes(178543));
    assert.ok(groups.ila.includes(179521));
    assert.ok(groups["surah-2"].includes(179768));
    assert.ok(groups.animals.includes(181083));
    assert.ok(groups["surah-41"].includes(181095));
  });

  test("physical and virtual headings distinguish the rows, the imam and funeral prayer", () => {
    const sources = data.sources;
    assert.ok(sources.bukhari["straightening-rows"].includes(28316));
    assert.ok(sources["ahmad-topical"]["straightening-rows"].includes(178629));
    assert.ok(sources.ibnabishaybah["straightening-rows"].includes(134080));
    for (const id of [168078, 168079, 168080, 168081])
      assert.ok(sources.mishkat["straightening-rows"].includes(id));
    assert.ok(sources.bukhari["imam-choice"].includes(28294));
    assert.ok(sources.abdalrazzaq["funeral-rows"].includes(131804));
    assert.ok(sources.abdalrazzaq["first-row"].includes(131394));
  });

  test("a source chapter does not override a more specific subject", () => {
    const {matalib, abdalrazzaq, ibnabishaybah, mishkat, bayhaqi} = data.sources;
    assert.ok(matalib.feast.includes(162677));
    assert.ok(matalib.custody.includes(162688));
    assert.ok(matalib.support.includes(162718));
    assert.ok(matalib.vows.includes(162721));
    assert.ok(abdalrazzaq.permission.includes(133351));
    assert.ok(ibnabishaybah["eid-sermon"].includes(134389));
    assert.ok(ibnabishaybah.ship.includes(134496));
    assert.ok(bayhaqi.ila.includes(153357));
    assert.ok(bayhaqi.zihar.includes(153364));
    for (const id of [168121, 168122, 168123, 168124]) assert.ok(mishkat.witr.includes(id));
  });
}

test("every mapped heading has exactly one destination across all collections", () => {
  const known = new Set(data.topics.map(t => t.id));
  const assigned = new Set<number>();
  for (const [alias, groups] of Object.entries(data.sources)) {
    for (const [topic, ids] of Object.entries(groups)) {
      assert.ok(known.has(topic), alias + "/" + topic);
      for (const id of ids) {
        assert.ok(!assigned.has(id), alias + "/" + id);
        assigned.add(id);
      }
    }
  }
});

test("virtual outline and report pages agree on direct, fallback and unmapped headings", async t => {
  const {projection} = await import("../server/features/library/canonicalHadithLocation.js");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE toc(id INTEGER PRIMARY KEY, bookId INTEGER);
    CREATE TABLE hadiths(id INTEGER PRIMARY KEY, bookId INTEGER, tocId INTEGER);
    CREATE TABLE hadiths_virtual(id INTEGER, bookId INTEGER, tocId INTEGER, hadithId INTEGER);
    CREATE TABLE hadith_canonical_assignments(toc_id INTEGER PRIMARY KEY, topic_id TEXT);
    INSERT INTO toc VALUES (11,1),(22,2),(23,2);
    INSERT INTO hadiths VALUES (100,1,11),(101,1,NULL);
    INSERT INTO hadiths_virtual VALUES (1,2,22,100),(2,2,23,100),(3,2,NULL,101),(4,2,11,100);
    INSERT INTO hadith_canonical_assignments VALUES (11,'lead'),(22,'straightening-rows');
  `);
  for (const mode of ["topics","reports"] as const) {
    const p = projection(true,mode);
    const rows = db.prepare(`SELECT ${p.topic} topic,h.id source FROM ${p.from} ORDER BY v.id`).all();
    assert.deepEqual(rows.map(r => r.topic), ["straightening-rows","lead",null,"lead"]);
    assert.deepEqual(rows.map(r => r.source), [mode === "reports" ? 100 : null,100,101,100]);
  }
});
