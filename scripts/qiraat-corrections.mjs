import assert from "node:assert/strict";

// Reviewed against Quranpedia qiraat.json.gz (2026-12-22). Restrict changes
// to verified occurrences, including both repetitions at 2:253 and 18:29.
// Rawis 8, 11, 12, 19 and 20, not Khalaf as a transmitter alone.
const imala = new Set(`2:20:15 2:70:15 2:253:23 2:253:44 6:35:20 6:41:9 6:107:2
6:112:17 6:128:30 6:137:14 6:148:5 6:149:6 7:188:10 9:28:23 10:16:3 10:49:10
10:99:2 11:33:7 11:107:9 11:108:14 11:118:2 12:99:12 16:9:8 16:35:5 16:93:2
18:29:6 18:29:9 18:69:4 23:24:17 25:10:4 25:45:9 25:57:9 27:87:14 33:24:8
37:102:23 42:8:2 43:20:3 48:27:11 74:37:2 78:39:5 80:22:3 81:28:2`.split(/\s+/));
const source = "https://quranpedia.net/dumps/qiraat.json.gz";

export async function correctRules(db, verses) {
  const missing = Object.entries(verses).flatMap(([ref, entries]) =>
    entries.filter(i => !i.word).map(i => [...ref.split(":").map(Number), i.position]));
  const [words] = missing.length ? await db.query(
    "SELECT surah,ayah,word,text FROM quran_corpus_words WHERE (surah,ayah,word) IN (?)", [missing],
  ) : [[]];
  const labels = new Map(words.map(w => [w.surah + ":" + w.ayah + ":" + w.word, w.text]));
  // On the first import the editor may not yet have initialized its table.
  const [tables] = await db.query("SHOW TABLES LIKE 'quran_qiraat_edits'");
  const [edits] = tables.length ? await db.query(
    "SELECT ref,word_position FROM quran_qiraat_edits WHERE word_position>0",
  ) : [[]];
  const protectedKeys = new Set(edits.map(e => e.ref + ":" + e.word_position));
  const stats = { labels: 0, moved: 0, empty: 0, quotes: 0, added: 0, enriched: 0, duplicates: 0 };
  for (const [ref, entries] of Object.entries(verses)) {
    if (ref === "43:20" && !protectedKeys.has("43:20:3") && !entries.some(i => i.position === 3)) {
      entries.push({ position: 3, word: "شَاءَ", source, sections: [] });
      stats.added++;
    }
    verses[ref] = entries.filter(item => {
      let key = ref + ":" + item.position;
      if (protectedKeys.has(key)) return true;
      if (key === "2:1:5" && item.word === "الم") {
        assert(!protectedKeys.has("2:1:1") && !entries.some(i => i.position === 1));
        item.position = 1;
        stats.moved++;
        key = "2:1:1";
      }
      if (!item.word) {
        item.word = labels.get(key)?.normalize("NFC");
        assert(item.word, key);
        stats.labels++;
      }
      for (const section of item.sections) {
        if (section.lines.some(l => /^"+$/.test(l))) {
          section.lines = section.lines.filter(l => !/^"+$/.test(l));
          stats.quotes++;
        }
        section.lines = section.lines.map(l => l.replace(/^(لا خلاف بين القراء في هذا الموضع)\s*"$/, "$1"));
        const lines = [...new Set(section.lines)];
        stats.duplicates += section.lines.length - lines.length;
        section.lines = lines;
      }
      item.sections = item.sections.filter(s => s.lines.length);
      if (imala.has(key)) {
        assert.equal(item.word, "شَاءَ", key);
        if (!item.sections.some(s => s.lines.some(l => /إمال|أمال/.test(l)))) {
          // At 6:107 the existing residual group describes hamzah as well.
          // Preserve that part without assigning fath to Ibn Dhakwan and Khalaf.
          if (key === "6:107:2") {
            const section = item.sections[0];
            section.lines = section.lines.map(l => l.replace("بالفتح مع تحقيق الهمزة", "بتحقيق الهمزة"));
          }
          item.sections.push({ label: "الفتح والإمالة", source, lines: [
            "ابن ذكوان عن ابن عامر وَحمزة وَخلف العاشر: قرأ بالإمالة.",
            "باقي الرواة: قرؤوا بالفتح.",
          ] });
          stats.enriched++;
        }
      }
      if (!item.sections.length) {
        assert(["3:21:6", "30:46:5", "45:28:2"].includes(key), key);
        stats.empty++;
        return false;
      }
      return true;
    }).sort((a,b) => a.position - b.position);
  }
  return stats;
}

export async function storeRules(db, records) {
  for (let i = 0; i < records.length; i += 200) {
    await db.query(
      "INSERT INTO quran_qiraat_rules (surah,ayah,readings) VALUES ? AS incoming ON DUPLICATE KEY UPDATE readings=incoming.readings",
      [records.slice(i, i + 200)],
    );
  }
}
