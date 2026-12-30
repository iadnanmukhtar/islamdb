import { abrogationText } from "../../shared/abrogation.js";
import assert from "node:assert/strict";
import { pool, rows } from "../../server/db.js";
import { studyDatasets, studyProblem, type StudyDataset } from "../../server/features/quran/studyNotes.js";
import { validIrabRef } from "../../server/features/quran/irabIntegrity.js";
import { glossKey } from "../../server/features/quran/studyKeys.js";

// These sentences explicitly relate both ayat. Keep only the joint clause
// when the next entry also contains individual word analysis.
const joint: Record<string, string> = {
  "2:155": "للصابرين",
  "3:33": "عُطِف عليه",
  "7:104": "في الآية السابقة",
  "7:130": "«أخذنا»",
  "10:96": "في الآية السابقة",
  "15:80": "",
  "23:1": "﴿الْمُؤْمِنُونَ﴾",
  "26:132": "",
  "28:69": "«ربك يعلم»",
  "31:2": "﴿الْكِتَابِ﴾",
  "39:30": "«إنهم ميتون»",
  "44:43": "",
  "44:51": "",
  "50:13": "المتقدمين",
  "54:1": "«انشق القمر»",
  "54:54": "",
  "56:5": "«بُسَّتْ»",
  "69:34": "«لا يحض»",
  "70:20": "",
  "74:46": "",
  "80:21": "",
  "91:7": "",
  "94:2": "",
  "108:1": "",
  "114:1": "",
};
const notes: any[][] = [],
  links: any[][] = [];
const shared = new Map<string, number>();
const keys = new Set<string>();
const order = new Intl.Collator("en", { numeric: true });
function add(
  dataset: StudyDataset,
  ref: string,
  position: number,
  entryId: string,
  content: string,
  details: any,
  meta: any = {},
) {
  const [surah, ayah] = ref.split(":").map(Number);
  assert(validIrabRef(surah, ayah), ref);
  assert(!studyProblem(dataset, content), dataset + ref);
  assert(!keys.has(ref + "/" + entryId), entryId);
  keys.add(ref + "/" + entryId);
  const key = content.trim().replace(/\s+/g, " ");
  let id = dataset === "rhetoric" ? shared.get(key) : undefined;
  if (!id) {
    id = notes.push([dataset, content, JSON.stringify(meta)]);
    if (dataset === "rhetoric") shared.set(key, id);
  }
  links.push([
    id,
    dataset,
    surah,
    ayah,
    position,
    entryId,
    details.lemma?.normalize("NFC") ?? null,
    JSON.stringify(details),
  ]);
}
try {
  for (const d of studyDatasets) {
    const data = await rows("SELECT reference,payload FROM quranpedia_records WHERE dataset=?", [d]);
    const source = new Map(data.map((r) => [r.reference, r.payload]));
    const meta = source.get("@");
    assert(meta);
    source.delete("@");
    if (d === "mujtaba")
      for (const [ref, end] of Object.entries(joint)) {
        const [s, a] = ref.split(":").map(Number);
        const text = source.get(s + ":" + (a + 1));
        assert(!source.has(ref) && text && text.includes(end), ref);
        source.set(ref, end ? text.slice(0, text.indexOf(end) + end.length) : text);
      }
    for (const [ref, record] of [...source].sort(([a], [b]) => order.compare(a, b))) {
      const key = d + "_" + ref.replace(":", "_");
      if (d === "mujtaba")
        add(
          d,
          ref,
          0,
          key,
          record,
          ref in joint ? { sharedFrom: ref.split(":")[0] + ":" + (Number(ref.split(":")[1]) + 1) } : {},
        );
      if (d === "abrogation")
        add(
          d,
          ref,
          0,
          key,
          abrogationText(record.text),
          { page: record.page },
          { title: meta.title, author: meta.author },
        );
      if (d === "gharib")
        record.forEach((e: any, i: number) => {
          if (ref === "86:15" && e.book === 327 && e.meaning === ".") return;
          const { meaning, ...details } = e;
          const label = meta.sources[e.book];
          assert(label);
          add(d, ref, i, glossKey({ ...e, ref }), meaning, { ...details, source: label });
        });
      if (d === "rhetoric")
        record.forEach((e: any, i: number) => {
          const min = Math.min(...e.sources.map((s: any) => s.id));
          // 44150 quotes 2:33 and 24:29. Its duplicate 44164 is filed at 2:33.
          if (ref === "2:32" && min === 44150) return;
          let text = e.text;
          if (ref === "2:33" && min === 44164) {
            const old = source.get("2:32").find((n: any) => n.sources.some((s: any) => s.id === 44150));
            assert.equal(old.text, "* " + text);
            e.sources.push(...old.sources);
          }
          if (ref === "24:29" && min === 44150) text = text.replace(/^\* /, "");
          add(d, ref, i, "rhetoric_" + min, text, { sources: e.sources });
        });
    }
    console.log(d, notes.filter((n) => n[0] === d).length, links.filter((l) => l[1] === d).length);
  }
  assert.equal(links.length, 20210 + 10844 + 5895 + Object.keys(joint).length + 182);
  if (process.argv.includes("--apply")) {
    await pool.query(`CREATE TABLE IF NOT EXISTS quran_study_notes (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,dataset VARCHAR(16) CHARACTER SET ascii NOT NULL,
 content MEDIUMTEXT NOT NULL,meta JSON NOT NULL,
 updatedAt TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
 UNIQUE KEY note_dataset(id,dataset),CHECK(CHAR_LENGTH(TRIM(content))>0)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await pool.query(`CREATE TABLE IF NOT EXISTS quran_study_links (
 noteId BIGINT UNSIGNED NOT NULL,dataset VARCHAR(16) CHARACTER SET ascii NOT NULL,
 surah TINYINT UNSIGNED NOT NULL,ayah SMALLINT UNSIGNED NOT NULL,position SMALLINT UNSIGNED NOT NULL,
 entryId VARCHAR(96) CHARACTER SET ascii NOT NULL,lemma VARCHAR(128) COLLATE utf8mb4_bin,details JSON NOT NULL,
 PRIMARY KEY(dataset,surah,ayah,position), UNIQUE KEY target(surah,ayah,entryId),
 UNIQUE KEY placement(noteId,surah,ayah), KEY lemma_lookup(dataset,lemma),
 FOREIGN KEY(noteId,dataset) REFERENCES quran_study_notes(id,dataset),
 CHECK(surah BETWEEN 1 AND 114 AND ayah BETWEEN 1 AND 286)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    const db = await pool.getConnection();
    try {
      await db.beginTransaction();
      assert.deepEqual(
        (await db.query("SELECT 1 FROM quran_study_notes LIMIT 1"))[0],
        [],
        "Refusing to overwrite saved entries",
      );
      for (const [table, records] of [
        ["quran_study_notes", notes.map((v, i) => [i + 1, ...v])],
        ["quran_study_links", links],
      ] as const) {
        const fields =
          table === "quran_study_notes"
            ? "id,dataset,content,meta"
            : "noteId,dataset,surah,ayah,position,entryId,lemma,details";
        for (let i = 0; i < records.length; i += 300)
          await db.query("INSERT INTO " + table + " (" + fields + ") VALUES ?", [records.slice(i, i + 300)]);
        const [saved] = await db.query({ sql: "SELECT " + fields + " FROM " + table, rowsAsArray: true });
        const compare = (a: any, b: any) =>
          Number(a[0]) - Number(b[0]) || (table === "quran_study_links" ? a[2] - b[2] || a[3] - b[3] : 0);
        const expected = [...records].sort(compare);
        assert(Array.isArray(saved));
        saved.sort(compare);
        assert.equal(saved.length, expected.length);
        for (const [i, row] of saved.entries()) {
          const value = expected[i];
          assert.deepEqual(row, [String(value[0]), ...value.slice(1, -1), JSON.parse(value.at(-1))]);
        }
      }
      await db.commit();
      console.log("Committed verified records");
    } catch (e) {
      await db.rollback();
      throw e;
    } finally {
      db.release();
    }
  }
} finally {
  await pool.end();
}
