import test from "node:test";
import assert from "node:assert/strict";
import type { RiwayahVariant } from "../shared/reading-catalog.js";
const integration = process.env.QURANPEDIA_TEST === "1" ? test : test.skip;
let rows: RiwayahVariant[];
if (process.env.QURANPEDIA_TEST === "1") {
  const { sourceEntry } = await import("../server/features/quran/quranpedia.js");
  rows = (await sourceEntry<RiwayahVariant[]>("riwayat-help","variants")).data;
  test.after(async () => { await (await import("../server/db.js")).pool.end(); });
}
import { riwayat } from "../shared/riwayat.js";

integration("Every riwayah has indexed occurrences and unambiguous word anchors", () => {
  assert.deepEqual(
    new Set(rows.flatMap((r) => r.ids)),
    new Set(riwayat.slice(1).map((r) => r[1])),
  );
  const seen = new Set<string>();
  for (const row of rows) {
    assert.match(row.ref, /^\d+:\d+:\d+$/);
    assert.ok(row.page >= 1 && row.page <= 604);
    assert.notEqual(row.base, row.variant);
    for (const id of row.ids) {
      const key = row.ref + "/" + id;
      assert.ok(!seen.has(key), key);
      seen.add(key);
    }
  }
});

integration("Keep core readings even when recitation rules coincide", () => {
  for (const [ref, kind, id] of [
    ["1:4:1", "Spelling", "susi"],
    ["2:132:1", "Spelling", "warsh"],
    ["2:37:2", "Vowel", "qunbul"],
    ["82:7:4", "Shaddah", "hisham"],
    ["9:100:18", "Addition", "bazzi"],
    ["57:24:10", "Omission", "qalun"],
    ["49:6:8", "Substitution", "khallad"],
  ])
    assert.ok(
      rows.some((r) => r.ref === ref && r.kind === kind && r.ids.includes(id)),
      ref,
    );
  assert.ok(
    !rows.some((r) =>
      ["1:3:2", "1:6:2", "1:7:4", "2:3:7", "2:3:2"].includes(r.ref),
    ),
  );
  assert.ok(!rows.some((r) => r.ref === "9:100:5" && r.ids.includes("warsh")));
  assert.ok(!rows.some((r) => r.variant.includes("مُۥ")));
});

integration("Word rules survive compound notes without adding performance-only rows", () => {
  const has = (ref: string, id: string) =>
    rows.some((row) => row.ref === ref && row.ids.includes(id));
  for (const [ref, id] of [
    ["3:50:19", "ruways"],
    ["11:40:11", "shubah"],
    ["13:17:13", "shubah"],
    ["43:88:1", "qalun"],
    ["83:31:6", "shubah"],
    ["36:49:8", "susi"],
  ])
    assert.ok(has(ref, id), ref);
  assert.equal(rows.filter((row) => row.ref === "79:16:6").length, 1);
  assert.ok(!has("2:260:5", "duri-abu-amr"));
  assert.ok(has("2:260:5", "bazzi"));
  assert.ok(!rows.some((row) => row.ref === "2:79:5"));
});
