import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { indexSourceRows } from "../server/features/library/hadithIndex.js";
import data from "../shared/hadith-toc/canonical.json" with { type: "json" };

test("the index follows new original heading mappings without borrowing virtual topics", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE books(id INTEGER, ordinal INTEGER, alias TEXT, virtual INTEGER, type TEXT, hidden INTEGER);
    CREATE TABLE toc(id INTEGER, bookId INTEGER);
    CREATE TABLE hadiths(id INTEGER, bookId INTEGER, tocId INTEGER, num TEXT, ordinal INTEGER);
    CREATE TABLE hadith_toc_canonical(toc_id INTEGER PRIMARY KEY, topic_id TEXT);
    CREATE TABLE hadiths_virtual(id INTEGER, bookId INTEGER, tocId INTEGER, hadithId INTEGER);
    INSERT INTO books VALUES (1,1,'new-source',0,'hadith',0),(2,2,'compiler',1,'hadith',0),
      (3,3,'private',0,'hadith',1),(4,4,'commentary',0,'sharh',0);
    INSERT INTO toc VALUES (11,1),(22,2),(33,3),(44,4);
    INSERT INTO hadiths VALUES (100,1,11,'1',1),(200,2,22,'1',1),(300,3,33,'1',1),(400,4,44,'1',1);
    INSERT INTO hadiths_virtual VALUES (5,2,22,100);
    INSERT INTO hadith_toc_canonical VALUES (22,'faith'),(33,'faith'),(44,'faith');
  `);
  const ids = (topics?: string[]) => {
    const {sql, args} = indexSourceRows(topics);
    return db.prepare(sql).all(...args).map(row => row.entryId);
  };
  assert.deepEqual(ids(), []);
  db.exec("INSERT INTO hadith_toc_canonical VALUES (11,'prayer')");
  assert.deepEqual(ids(), [100]);
  assert.deepEqual(ids(["faith"]), []);
  assert.deepEqual(ids(["faith", "prayer"]), [100]);
});

test("each new source heading has one known canonical destination", () => {
  const topics = new Set(data.topics.map(topic => topic.id));
  for (const [alias, count] of [["nasai-kubra", 4467], ["matalib", 1380]] as const) {
    const groups = data.sources[alias];
    for (const id of Object.keys(groups)) assert.ok(topics.has(id), id);
    const headings = Object.values(groups).flat();
    assert.equal(headings.length, count);
    assert.equal(new Set(headings).size, count);
  }
});
