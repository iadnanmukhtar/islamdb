// node --import tsx scripts/migrate-maani.mjs [--save | --remove-book]
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { connection, root } from "./config.ts";
import { dictionaryKey as key, ilYasin, ilYasinRef } from "../shared/dictionary-key.ts";
import { mkdir, writeFile, readFile } from "node:fs/promises";

// Original text and verse numbers remain untouched. These are lookup keys
// for joined words, spelling differences and misplaced source references.
const exceptions = new Map(
  `2:42 تلبسوا
2:59 رجزا
3:141 وليمحص
3:154 وليبتلي
4:58 تؤدوا الأمانات
4:78 فتيلا
5:110 الأكمه
6:99 قنوان
7:20 سوآتهما
7:83 الغابرين
8:7 الطائفتين
8:43 لفشلتم
9:70 والمؤتفكات
10:11 يعمهون
11:41 مجراها
12:37 ذلكما
13:37 لكل أجل كتاب
14:25 كلمة طيبة
15:16 بروجا
15:32 لك
15:60 الغابرين
15:66 دابر هؤلاء
15:91 عضين
18:12 فضربنا آذانهم
18:56 ليدحضوا
19:20 بغيا
19:77 أطلع الغيب
20:112 هضما
21:42 يكلؤكم
24:31 بخمرهن
29:58 لنبوئنهم
30:47 فتثير سحابا
37:14 يستسخرون
37:20 ويلنا
37:86 أئفكا
37:130 إل ياسين
37:157 الجنة
42:15 واستقم
42:34 يوبقهن
43:16 مقرنين
43:66 بغتة
44:4 أمر حكيم
47:30 بسيماهم
48:29 سيماهم
55:24 المنشآت
58:13 أأشفقتم
61:8 وأخرى
76:7 مستطيرا
76:15 قواريرا
83:30 يتغامزون
86:4 لما عليها
87:6 سنقرئك
88:22 بمصيطر
101:10 هيه`
    .split("\n")
    .map((s) => [s.split(" ")[0], s.split(" ").slice(1)]),
);
const norm = (w) =>
  key(w)
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L} ]/gu, "")
    .trim();
const prefixes = ["و", "ف", "ب", "ل", "ول", "وب", "فل", "فب", "ك"];
const db = await mysql.createConnection({ ...connection, dateStrings: true });
try {
  const [books] = await db.query(
    "SELECT * FROM books WHERE alias='maani' AND type='tafsir'",
  );
  assert.equal(books.length, 1);
  const id = books[0].id;
  const [passages] = await db.query(
    "SELECT * FROM hadiths_commentary WHERE bookId=? ORDER BY surah,ayahFrom",
    [id],
  );
  assert.equal(passages.length, 3659);
  const [verses] = await db.query(
    "SELECT CONCAT(surah,':',ayah) ref,MAX(ayah_text_simple) body FROM quran_corpus_words WHERE ayah>0 GROUP BY surah,ayah",
  );
  const plain = new Map(verses.map((t) => [t.ref, t.body.split(/ +/)]));
  const all = new Set([...plain.values()].flat());
  const records = [];
  const seen = new Set();
  for (const row of passages) {
    const ref = row.surah + ":" + row.ayahFrom;
    const words = plain.get(ref);
    assert(
      words &&
        row.ayahFrom === row.ayahTo &&
        !row.text_en &&
        !row.text_ur &&
        !row.footnotes &&
        !row.footnotes_en &&
        !row.footnotes_ur,
    );
    for (const [i, part] of row.text.split("\n\n").entries()) {
      const [, phrase, meaning] = part.match(/^\*\*([^*]+)\*\* (.+)$/);
      const parts = norm(phrase).split(/ +/);
      let hits = parts.flatMap((v) => {
        if (v.length < 2) return [];
        const exact = words.filter((w) => norm(w) === v);
        if (exact.length) return exact;
        return words.filter(
          (w) => v.length >= 3 && prefixes.some((pre) => norm(w) === pre + v),
        );
      });
      if (!hits.length) {
        const override =
          ref === "30:47"
            ? phrase.startsWith("يجعله")
              ? ["ويجعله", "كسفا"]
              : phrase === "الودق"
                ? ["الودق"]
                : exceptions.get(ref)
            : exceptions.get(ref);
        assert(override, ref + " " + phrase);
        hits = override;
        for (const w of hits) assert(all.has(w), ref + " " + w);
        seen.add(ref);
      }
      // Avoid indexing a whole phrase under common particles in that phrase.
      const significant = hits.filter(
        (w) =>
          ![
            "من",
            "في",
            "على",
            "عن",
            "ما",
            "إلى",
            "لا",
            "لم",
            "أن",
            "إن",
            "هو",
            "هم",
            "يا",
            "أو",
            "قد",
            "به",
            "له",
            "لك",
            "مع",
            "ذلك",
            "الذي",
            "الذين",
            "هذا",
            "هذه",
          ].includes(w),
      );
      const keys = ref === ilYasinRef ? [ilYasin] : [...new Set(significant.length ? significant : hits)];
      records.push([
        row.id,
        i + 1,
        row.surah,
        row.ayahFrom,
        phrase,
        meaning,
        JSON.stringify(keys),
      ]);
    }
  }
  assert.equal(records.length, 5972);
  assert.equal(seen.size, exceptions.size);
  const backup = root + "/var/maani/backup.json";
  await mkdir(root + "/var/maani", { recursive: true });
  try {
    await writeFile(backup, JSON.stringify({ books, passages }), {
      flag: "wx",
    });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  assert.deepEqual(JSON.parse(await readFile(backup, "utf8")), {
    books,
    passages,
  });
  console.log({
    passages: passages.length,
    pairs: records.length,
    keys: new Set(records.flatMap((r) => JSON.parse(r[6]))).size,
  });
  if (
    process.argv.includes("--save") ||
    process.argv.includes("--remove-book")
  ) {
    await db.query(`CREATE TABLE IF NOT EXISTS quran_dictionary_maani(
 passage_id INT NOT NULL, ordinal SMALLINT NOT NULL, surah SMALLINT NOT NULL, ayah SMALLINT NOT NULL,
 phrase TEXT NOT NULL, meaning TEXT NOT NULL, lookup_words JSON NOT NULL,
 PRIMARY KEY(passage_id,ordinal)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await db.beginTransaction();
    if (process.argv.includes("--save")) {
      for (let i = 0; i < records.length; i += 500)
        await db.query("INSERT INTO quran_dictionary_maani VALUES ?", [
          records.slice(i, i + 500),
        ]);
    }
    const [saved] = await db.query(
      "SELECT * FROM quran_dictionary_maani ORDER BY surah,ayah,ordinal FOR UPDATE",
    );
    assert.deepEqual(
      saved.map((t) => [
        t.passage_id,
        t.ordinal,
        t.surah,
        t.ayah,
        t.phrase,
        t.meaning,
        JSON.stringify(t.lookup_words),
      ]),
      records,
    );
    console.log("Verified all saved pairs");
    if (process.argv.includes("--remove-book")) {
      const [locked] = await db.query(
        "SELECT * FROM books WHERE id=? FOR UPDATE",
        [id],
      );
      assert.deepEqual(locked, books);
      const [original] = await db.query(
        "SELECT * FROM hadiths_commentary WHERE bookId=? ORDER BY surah,ayahFrom FOR UPDATE",
        [id],
      );
      assert.deepEqual(original, passages);
      for (const [table, col] of [
        ["toc", "bookId"],
        ["hadiths", "bookId"],
        ["hdith_book_mappings", "local_book_id"],
        ["quran_commentary_introductions", "bookId"],
      ]) {
        const [other] = await db.query("SELECT 1 FROM ?? WHERE ??=? LIMIT 1", [
          table,
          col,
          id,
        ]);
        assert.equal(other.length, 0);
      }
      const [result] = await db.query(
        "DELETE FROM books WHERE id=? AND alias='maani' AND type='tafsir'",
        [id],
      );
      assert.equal(result.affectedRows, 1);
      const [remaining] = await db.query(
        "SELECT 1 FROM hadiths_commentary WHERE bookId=?",
        [id],
      );
      assert.equal(remaining.length, 0);
    }
    await db.commit();
  }
} catch (e) {
  await db.rollback();
  throw e;
} finally {
  await db.end();
}
