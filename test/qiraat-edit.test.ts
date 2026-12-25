import { ruleKey } from "../server/features/quran/qiraat-key.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readerBodyTags, readerResponseTags } from "../shared/reader-body-tags.js";

process.env.ISLAMDB_MYSQL_URL = "mysql://fixture@127.0.0.1:1/islamdb_test";
const { pool } = await import("../server/db.js");
const { editQiraat, saveQiraat, preferredRule } = await import("../server/features/quran/qiraat.js");

test("word edits use the selected position, preserve the import and reject stale drafts", async t => {
  t.mock.method(pool, "query", async () => [{}]);
  const readings = [{ position: 5, word: "أَنفُسَكُمْ", sections: [
    { label: "الحالة العامة", lines: ["الأول", "الثاني"] },
    { label: "الوصل", lines: ["الثالث"] },
  ] }];
  const edits: Record<string, string> = {};
  t.mock.method(pool, "execute", async (sql: string, args: unknown[]) => {
    if (sql.startsWith("SELECT")) {
      assert.deepEqual(args, [2, 44, 44]);
      return [[{ ayah: 44, readings, edits }]];
    }
    assert.match(sql, /^INSERT INTO quran_qiraat_edits/);
    assert.deepEqual(args, ["2:44", 5, "**تعديل**", "admin"]);
    edits[5] = String(args[2]);
    return [{}];
  });
  const id = "2:44:5";
  const original = (await editQiraat(id)).fields.note;
  assert.equal(original, "الأول\nالثاني\n\n**الوصل**\nالثالث");
  const write = (value: string) => saveQiraat(id, [{ field: "note", original, value }], "admin");
  assert.equal(await write("**تعديل**"), "2:44");
  assert.equal((await editQiraat(id)).fields.note, "**تعديل**");
  await assert.rejects(write("قديم"), { status: 409 });
  await assert.rejects(editQiraat("2:44:4"), { status: 404 });
  await assert.rejects(write("  "), { status: 400 });
  assert.equal(readings[0].sections[0].lines[0], "الأول");
});

test("the page editor preserves both arrays in order and excludes attribution", async t => {
  t.mock.method(pool, "query", async () => [{}]);
  t.mock.method(pool, "execute", async (sql: string, args: unknown[]) => {
    if (sql.includes("FROM quranpedia_records")) return [[{payload:{farsh,usul}, meta:{}}]];
    assert.match(sql, /word_position=0/);
    assert.deepEqual(args, ["page:3"]);
    return [[]];
  });
  const farsh = ["فرش"], usul = ["من الأصول"];
  const original = (await editQiraat("page:3")).fields.note;
  assert.deepEqual(original.replaceAll("**من الأصول**", "من الأصول").split("\n\n"), [...farsh, ...usul]);
  await assert.rejects(saveQiraat("page:3", [{ field: "author", original, value: "X" }], "admin"), { status: 400 });
  for (const id of ["page:605", "page:03", "2:44:0", "2:44:5:1"]) {
    await assert.rejects(editQiraat(id), { status: 400 });
  }
});

test("ayah and page edits invalidate only the matching notes and ranges", () => {
  for (const [path, expected] of [
    ["/qiraat/2/43/45", ["quran:reading-names", "qiraat:2:43", "qiraat:2:44", "qiraat:2:45"]],
    ["/mushaf-qiraat/3", ["qiraat:page:3"]],
  ] as const) {
    assert.deepEqual(readerBodyTags({}, ["quran-lookup", path]), expected);
    assert.deepEqual(readerResponseTags("/reader/quran" + path, {}), expected);
  }
});

test("verified word groups replace only the checked source revision", () => {
  const entry = { word: "طسم", position: 1, sections: [
    { label: "الحالة العامة", lines: [
      "أبو جعفر: قرأ بالسكت على حروف الهجاء، مع ترك الإمالة.",
      "شعبة عن عاصم وَالكسائي وَخلف العاشر: أمال الطاء، وأدغم السين في الميم.",
      "حمزة: أمال الطاء، وأظهر السين عند الميم.",
      "باقي الرواة: ترك إمالة الطاء، وأدغموا السين في الميم.",
    ] },
    { label: "عند متابعة القراءة (الوصل):", lines: ["لا خلاف بين القراء في هذا الموضع"] },
  ] };
  const match = { key:ruleKey(entry), lines:entry.sections[0].lines.map(line => line + " وإظهار نون") };
  const preferred = preferredRule(entry, match);
  assert.equal(preferred.sections.length, 1);
  assert.deepEqual(preferred.sections[0].lines.map(line => line.split(":")[0]),
    ["أبو جعفر", "شعبة عن عاصم وَالكسائي وَخلف العاشر", "حمزة", "باقي الرواة"]);
  assert.match(preferred.sections[0].lines[2], /وإظهار نون/);
  assert.equal(preferredRule(entry), entry);
  entry.sections[0].lines.push("تصحيح");
  assert.equal(preferredRule(entry, match), entry);
});
