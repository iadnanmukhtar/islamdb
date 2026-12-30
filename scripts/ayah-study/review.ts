import assert from "node:assert/strict";
import type { RowDataPacket } from "mysql2/promise";
import { pool, rows } from "../../server/db.js";
import { rhetoricKey } from "../../server/features/quran/studyNotes.js";

// Only reviewed parallels are transferable. An identical verse can have
// a different syntactic connection to the surrounding verses.
const parallels: Record<string, string[]> = {
  "2:1": ["3:1", "29:1", "30:1", "31:1", "32:1"],
  "24:5": ["3:89"],
  "26:48": ["7:122"],
  "61:9": ["9:33"],
  "26:2": ["28:2"],
  "54:30": ["54:21"],
  "54:40": ["54:22"],
  "55:13": [
    16, 18, 21, 23, 25, 28, 30, 32, 34, 36, 38, 40, 42, 45, 47, 49, 51, 53, 55, 57, 59, 61, 63, 65, 67, 69, 71, 73,
    75, 77,
  ].map((a) => "55:" + a),
  "77:15": [19, 24, 28, 34, 37, 40, 45, 47, 49].map((a) => "77:" + a),
};
// Target, source, optional verbatim excerpt. A whole sentence is linked
// directly when it applies in full. Excerpts remain independently editable.
const clauses: [string, string, string?][] = [
  ["7:67", "7:68", "جملة «أبلِّغكم» نعت ثان لـ ﴿رَسُولٌ﴾"],
  ["15:45", "15:47", "جملة «نزعنا» معطوفة على جملة ﴿إِنَّ الْمُتَّقِينَ فِي جَنَّاتٍ﴾."],
  ["15:51", "15:52", "«إذ» ظرف زمان متعلق بـ «نبئهم» السابق"],
  ["15:58", "51:32", "«مجرمين» نعت."],
  ["18:67", "18:68", "جملة «وكيف تصبر» معطوفة على جملة ﴿إِنَّكَ لَنْ تَسْتَطِيعَ﴾."],
  ["26:217", "26:218", "الموصول نعت ثان لـ «العزيز»"],
  ["30:2", "30:3", "الجار «في أدنى» متعلق بـ ﴿غُلِبَتِ﴾، وجملة «وهم سيغلبون» معطوفة على الابتدائية ﴿غُلِبَتِ﴾"],
  ["33:64", "33:65"],
  ["52:2", "52:3"],
  ["53:21", "53:19"],
  ["55:2", "55:1"],
  ["56:32", "56:33", "مقطوعة نعت ثان لفاكهة"],
  ["70:7", "70:8"],
  ["70:9", "70:10", "جملة «ولا يسأل» معطوفة على جملة ﴿تَكُونُ﴾."],
  ["71:9", "71:10", "جملة «فقلت» معطوفة على جملة «أسررت»"],
  ["74:5", "74:6", "جملة «ولا تمنن» معطوفة على جملة «اهجر»"],
  ["74:54", "74:55", "جملة «فمن شاء» معطوفة على جملة ﴿إِنَّهُ تَذْكِرَةٌ﴾"],
  [
    "77:11",
    "77:12",
    "جملة «أجِّلت» مقول القول لقول مضمر أي: يقال، وهذا القول المضمر حال من مرفوع ﴿أُقِّتَتْ﴾ أي: مقولا فيها.",
  ],
  ["77:20", "77:21", "جملة «فجعلناه» معطوفة على جملة ﴿نَخْلُقْكُمْ﴾"],
  ["77:41", "77:42", "قوله «وفواكه» : اسم معطوف على «عيون» مجرور بالفتحة؛ لأنه ممنوع من الصرف"],
  ["78:14", "78:15"],
  ["78:17", "78:18", "قوله «يوم» : بدل من ﴿يَوْمَ الْفَصْلِ﴾"],
  ["78:21", "78:22", "الجار «للطاغين» متعلق بنعت لـ ﴿مِرْصَادًا﴾"],
  ["78:31", "78:32"],
  ["80:1", "80:3", "جملة «وما يدريك» معطوفة على جملة ﴿عَبَسَ﴾"],
  ["83:10", "83:11"],
  ["85:21", "85:22"],
  [
    "89:1",
    "89:2",
    "اسم معطوف على «الفجر» مجرور بالفتحة المقدرة على الياء المحذوفة، وإنما قدرت الفتحة لنيابتها عن الكسرة",
  ],
  ["92:2", "92:3"],
  ["102:1", "102:2", "المصدر المؤول (أن زرتم) مجرور بـ «حتى» متعلق بـ ﴿أَلْهَاكُمُ﴾"],
  ["107:3", "107:1"],
  ["113:1", "113:3"],
];
const apply = process.argv.includes("--apply");
const db = await pool.getConnection();
try {
  const verses = new Map(
    (await rows("SELECT num,body FROM hadiths WHERE bookId=0")).map((x) => [
      x.num,
      x.body.normalize("NFC").replace(/\p{M}/gu, "").replace(/\s+/g, " "),
    ]),
  );
  for (const [source, targets] of Object.entries(parallels))
    for (const target of targets) {
      assert.equal(verses.get(source), verses.get(target), target);
      clauses.push([target, source]);
    }
  await db.beginTransaction();
  const [records] = await db.query<
    RowDataPacket[]
  >(`SELECT n.id,n.content,concat(l.surah,':',l.ayah) ref,r.payload original FROM quran_study_notes n
 JOIN quran_study_links l ON l.noteId=n.id LEFT JOIN quranpedia_records r ON r.dataset='mujtaba' AND r.reference=concat(l.surah,':',l.ayah)
 WHERE l.dataset='mujtaba'`);
  const grammar = new Map(records.map((r) => [r.ref, r]));
  let added = 0,
    excerpts = 0;
  for (const [target, source, text] of clauses) {
    const row = grammar.get(source);
    assert(row && verses.has(target) && row.original === row.content, source);
    if (text) assert(row.content.includes(text), target);
    if (grammar.has(target)) {
      assert.equal(grammar.get(target)!.content, text ?? row.content, target);
      continue;
    }
    added++;
    if (text) excerpts++;
    if (!apply) continue;
    let id = row.id;
    if (text) {
      const [result] = await db.execute<import("mysql2").ResultSetHeader>(
        "INSERT INTO quran_study_notes(dataset,content,meta) VALUES ('mujtaba',?,JSON_OBJECT())",
        [text],
      );
      id = result.insertId;
    }
    await db.execute(
      "INSERT INTO quran_study_links(noteId,dataset,surah,ayah,position,entryId,details) VALUES (?,'mujtaba',?,?,0,?,JSON_OBJECT('sharedFrom',?))",
      [id, ...target.split(":"), "mujtaba_" + target.replace(":", "_"), source],
    );
  }
  const [notes] = await db.query<RowDataPacket[]>(
    "SELECT id,content FROM quran_study_notes WHERE dataset='rhetoric' AND meta->'$.mergedInto' IS NULL",
  );
  const seen = new Map<string, RowDataPacket>();
  let merged = 0;
  for (const row of notes) {
    const key = rhetoricKey(row.content);
    const prior = seen.get(key);
    if (!prior) {
      seen.set(key, row);
      continue;
    }
    const [old, keep] = row.content.trim().startsWith("*") ? [row, prior] : [prior, row];
    assert(old.content.trim().startsWith("*") && !keep.content.trim().startsWith("*"));
    assert(++merged <= 6);
    seen.set(key, keep);
    if (!apply) continue;
    const [locked] = await db.execute<RowDataPacket[]>(
      "SELECT id,content FROM quran_study_notes WHERE id IN (?,?) FOR UPDATE",
      [old.id, keep.id],
    );
    assert(locked.length === 2 && locked.every((x) => rhetoricKey(x.content) === key));
    await db.execute("UPDATE quran_study_links SET noteId=? WHERE noteId=?", [keep.id, old.id]);
    await db.execute("UPDATE quran_study_notes SET meta=JSON_SET(meta,'$.mergedInto',?) WHERE id=?", [
      keep.id,
      old.id,
    ]);
  }
  console.log({ added, excerpts, merged });
  if (apply) {
    const [saved] = await db.query<RowDataPacket[]>(
      `SELECT concat(l.surah,':',l.ayah) ref,n.content,l.details FROM quran_study_links l JOIN quran_study_notes n ON n.id=l.noteId WHERE l.dataset='mujtaba'`,
    );
    const check = new Map(saved.map((r) => [r.ref, r]));
    for (const [target, source, text] of clauses) {
      assert.equal(check.get(target)?.content, text ?? grammar.get(source)?.content);
      assert.equal(check.get(target)?.details.sharedFrom, source);
    }
    const [invalid] = await db.query<
      RowDataPacket[]
    >(`SELECT id FROM quran_study_notes n WHERE dataset='rhetoric' AND
  (meta->'$.mergedInto' IS NULL) <> EXISTS(SELECT 1 FROM quran_study_links l WHERE l.noteId=n.id) LIMIT 1`);
    assert.equal(invalid.length, 0);
    await db.commit();
    console.log("Verified and committed");
  } else await db.rollback();
} catch (e) {
  await db.rollback();
  throw e;
} finally {
  db.release();
  await pool.end();
}
