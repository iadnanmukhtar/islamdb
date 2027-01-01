import assert from "node:assert/strict";
import test from "node:test";
import { pool } from "../server/db.js";
import { canonicalModel, refreshCanonicalModel, withCanonicalModel } from "../server/features/library/canonicalModel.js";

test("canonical edits refresh all derived data together and preserve in-flight requests", async t => {
  let revision = 1, reads = 0;
  t.mock.method(pool, "getConnection", async () => ({
    async query(sql: string) {
      if (sql.includes("hadith_canonical_revisions")) return [[{revision}]];
      if (sql.includes("hadith_canonical_sources")) return [[{alias: "book" + revision}]];
      if (sql.includes("hadith_canonical_nodes")) {
        reads++;
        return [[{id:"prayer", parent:null, title:"الصلاة", title_en:"Prayer"},
          {id:"rows", parent:revision === 3 ? "missing" : revision === 2 ? "prayer" : null,
            title:"الصفوف", title_en:revision === 1 ? "Rows" : "Straightening"}]];
      }
      return [[]];
    },
    async commit() {}, async rollback() {}, release() {},
  }));
  await refreshCanonicalModel();
  await refreshCanonicalModel();
  assert.equal(reads, 1);
  const initial = canonicalModel();
  await withCanonicalModel(async () => {
    revision++;
    await refreshCanonicalModel();
    assert.equal(canonicalModel(), initial);
    assert.deepEqual(initial.coordinates.get("rows"), [2]);
  });
  const next = canonicalModel();
  assert.notEqual(next.revision, initial.revision);
  assert.deepEqual(next.coordinates.get("rows"), [1, 1]);
  assert.deepEqual(next.sources, ["book2"]);
  assert.match(next.titles[1].text, /straightening/);
  revision++;
  await assert.rejects(refreshCanonicalModel(), /Invalid canonical heading/);
  assert.equal(canonicalModel(), next);
});
