import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { confirmedSimilar } from "../server/features/hadith/confirmedSimilar.js";

test("the picker and reader agree on confirmed links in either direction and unsuppressed shared parts", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE hadiths(id INTEGER PRIMARY KEY, part TEXT);
    CREATE TABLE hadiths_sim(hadithId1 INTEGER, hadithId2 INTEGER);
    CREATE TABLE hadiths_sim_suppressed(hadithId1 INTEGER, hadithId2 INTEGER);
    CREATE TABLE hadiths_sim_candidates(hadithId1 INTEGER, hadithId2 INTEGER, rating REAL);
    INSERT INTO hadiths VALUES (1,'a'),(2,NULL),(3,NULL),(4,'a'),(5,'a'),(6,'a'),(7,NULL),(8,'null'),(9,'null');
    INSERT INTO hadiths_sim VALUES (1,2),(3,1);
    INSERT INTO hadiths_sim_suppressed VALUES (1,5),(6,1);
    INSERT INTO hadiths_sim_candidates VALUES (7,1,0.98);
  `);
  for (const [id, part, expected] of [[1,"a",[2,3,4]], [8,"null",[]]] as const) {
    for (const query of [confirmedSimilar(String(id)), confirmedSimilar(id, {part})]) {
      const ids = db.prepare(query.sql).all(...query.args).map(row => row.id).filter(other => other !== id);
      assert.deepEqual(ids.sort(), expected);
    }
  }
});
