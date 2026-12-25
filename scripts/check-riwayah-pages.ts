// Compare all prepared pages with the reader, optionally including MySQL.
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {root} from "./config.js";
import {pageEdition,riwayat} from "../shared/riwayat.js";
import {numberedWords} from "../shared/riwayah-numbering.js";
import {importedChanges,reviewedChanges,readingExplanation} from "../shared/riwayah-words.js";
import type {RowDataPacket} from "mysql2";

const dir=join(root,"var/qiraat-review");
const load=async (key:string|number)=>JSON.parse(await readFile(join(dir,key+".json"),"utf8"));
const pages=new Map<number,Map<string,string>>();
for(let page=1; page<=604; page++){
  const sheet=await load(page);
  const words=new Map<string,string>();
  for(const word of sheet.entries) words.set(word.ref,word.text);
  assert.ok(words.size && words.size===sheet.entries.length);
  pages.set(page,words);
}
// Generate canonical markers once, including verses spanning two leaves.
const allRefs = Array.from(pages.values()).flatMap(sheet => [...sheet.keys()]);
let cursor = 0;
const leaves = Array.from(pages.values(), sheet => [...sheet.keys()].flatMap(ref => {
  const [surah, ayah, word] = ref.split(":").map(Number);
  const token = {surah, ayah, word, is_ayah_marker: 0};
  return allRefs[++cursor]?.startsWith(surah + ":" + ayah + ":")
    ? [token] : [token, {...token, is_ayah_marker: 1}];
}));
// Check the resulting text as well as alignment. Two rules may affect the same
// token, and some readings split a phrase without changing its lookup reference.
const examples: Record<string, [number,string,string][]> = {
  qalun: [[584,"79:43:4","ذِكْرَىٰهَا"],[584,"79:44:3","مُنتَهَىٰهَا"]],
  "ibn-wardan": [[468,"40:15:16","ٱلتَّلَاقِۦ"],[570,"71:4:15","يُوَخَّرُۚ"],[598,"96:16:3","خَاطِيَةࣲ"],
    [314,"20:39:20","وَلْتُصْنَع"],[314,"20:39:21","عَّلَىٰ"],
    [440,"36:1:1","يسٓ"],[496,"44:1:1","حمٓ"],[579,"76:16:1","قَوَارِيرࣰا"],[579,"76:16:2","مِّن"],
    [312,"20:12:1","أَنِّيَ"],[318,"20:94:7","بِرَاسِيَۖ"]],
  "ibn-jammaz": [[312,"20:12:1","أَنِّيَ"],[318,"20:94:7","بِرَاسِيَۖ"]],
  hisham: [[573,"72:19:10","لُبَدࣰا"],[470,"40:26:13",""],[470,"40:26:14","وَأَن"],[145,"6:137:8","شُرَكَآئِهِمْ"],[451,"37:130:3","ءَالِ يَاسِينَ"]],
  "ibn-dhakwan": [[568,"69:41:7","يُؤْمِنُونَ"]],
  khallad: [[284,"17:23:15","كِلٜاهُمَا"],[588,"83:14:3","رّٜانَ"],[168,"7:149:12","تَرْحَمْنَا"],[168,"7:149:13","رَبَّنَا"],[168,"7:149:14","وَتَغْفِرْ"]],
  ruways: [[379,"27:25:1","أَلَا"],[379,"27:25:2","يَا ٱسْجُدُوا۟"]],
};
// SHA-256 of newline-separated canonical closing words in source order.
// Quranpedia (Kufi, Nafi, Makki), aligned Islamweb (Hisham, Ibn Wardan,
// Ruways) and the Rawh scan retaining the endings at 84:7 and 84:10.
// Keep the expected reading assignment independent of the renderer.
const endings = {
  nafi: {count:6214, digest:"d4cb5bedd99c8ea8dbf3a49dbd472addfa9820245cbea7ad8916690029eeb35a"},
  makki: {count:6220, digest:"5d7c5faf3c1c2f58b1bf9b60038ce6a6b320474e1e60764bf56ca102f5040c61"},
  shami: {count:6226, digest:"af644d2e2a695a7ad92f7c01a56e6498092e1e6baa6149713ef9d526a03c9920"},
  abuJafar: {count:6214, digest:"c356e8de77e4aaf1bef9ce28f8887b21385034e0eff1129c1eb63239492fd681"},
  basri: {count:6204, digest:"13497abac7fb00fd8cf62b3b7d7844efff84a611c65c38147ca28bc1661599e6"},
  kufi: {count:6236, digest:"ee81b143922ea6a351f070947077e2b262874cf325a32a6091648ca65312970f"},
  rawh: {count:6206, digest:"a393c9c95ce394c3a14d343cfedb6c772249eca00f28410c97be6f6f5f5cac7f"},
} as const;
const expectedEndings: Partial<Record<(typeof riwayat)[number][1], typeof endings[keyof typeof endings]>> = {
  "ibn-dhakwan": endings.shami,
  "qunbul": endings.makki,
  "rawh": endings.rawh,
  "qalun": endings.nafi,
  "hisham": endings.shami,
  "warsh": endings.nafi,
  "duri-abu-amr": endings.basri,
  "ruways": endings.basri,
  "bazzi": endings.makki,
  "ibn-wardan": endings.abuJafar,
  "susi": endings.basri,
  "ibn-jammaz": endings.abuJafar,
};
import { pool } from "../server/db.js";
import { sourceRecords } from "../server/features/quran/quranpedia.js";
const db=process.argv.includes("--database") ? pool : null;
const missingRules = process.argv.includes("--missing-rules") ? [] as string[] : null;
let checked=0,stored=0;
try {
  const imported = await sourceRecords<string>("boundaries");
  for(const [,id] of riwayat){
    const closingWords: string[] = [];
    let lastWord = "";
    let chapter = 0, sequence = 0, total = 0;
    for (const leaf of leaves) {
      for (const row of numberedWords(leaf, id, imported)) {
        if (!row.is_ayah_marker) {
          lastWord = [row.surah,row.ayah,row.word].join(":");
          continue;
        }
        closingWords.push(lastWord);
        if (chapter !== row.surah) {
          assert.equal(row.surah, ++chapter, id);
          sequence = 0;
        }
        assert.equal(row.displayAyah ?? row.ayah, ++sequence, id + " " + chapter);
        total++;
      }
    }
    assert.equal(chapter, 114);
    const expected = expectedEndings[id] ?? endings.kufi;
    assert.equal(total, expected.count, id);
    assert.equal(createHash("sha256").update(closingWords.join("\n")).digest("hex"),
      expected.digest, id + " verse ending positions");
    const data=id==="hafs"?null:await load(id);
    for(const [page,ref,expected] of examples[id] ?? []){
      assert.equal(data.pages[page][ref][1],expected,id+" "+ref);
    }
    if (!missingRules && data) {
      // Final, post-enrichment forms. The initial missing-rule inventory
      // deliberately examines the raw compiler output before these fixes.
      if (["qalun","ibn-wardan","ibn-jammaz"].includes(id)) {
        assert.equal(data.pages[549]["60:1:36"][1], "وَأَنَا", id);
        assert.match(data.pages[549]["60:1:36"][2], /إثبات الألف/u);
      }
      if (["ruways","ibn-wardan","ibn-jammaz"].includes(id)) {
        assert.equal(data.pages[563]["67:16:5"][1], "اَ۬ن", id);
        assert.equal(data.pages[563]["67:17:6"][1], "اَ۬ن", id);
        assert.equal(data.pages[585]["80:22:4"][1], "ا۬نشَرَهُۥ", id);
      }
      if (id === "bazzi" || id === "qunbul") {
        assert.equal(data.pages[577]["75:1:1"][1], "لَا۟", id);
        assert.equal(data.pages[210]["10:16:9"][1], "أَدْرَىٰكُمُۥ", id);
      }
    }
    if(id==="qalun"){
      assert.deepEqual(data.pages[584]["79:46:9"],["ضُحَىٰهَا"]);
      if (!missingRules) assert.deepEqual(data.pages[584]["79:45:5"],["يَخْشَىٰهَا"]);
    }
    if(id==="khallad" || id==="khalaf-hamzah"){
      assert.equal(data.pages[64]["3:112:28"][2],"السكت");
      assert.equal(data.pages[284]["17:18:9"].length,1);
      assert.equal(data.pages[14]["2:90:18"][2],id==="khallad" ? undefined : "الإدغام بلا غنة");
    }
    // In connected speech, retain sakt independently of stop-only imala.
    const hamzah=id==="khallad" || id==="khalaf-hamzah";
    if(hamzah || ["abu-al-harith","duri-kisai","ishaq","idris"].includes(id)){
      for(const [page,ref,sakt] of [
        [583,"79:16:6",false],[584,"79:40:6",false],[591,"86:9:2",false],[591,"87:1:4",true],
        [592,"87:11:2",true],[592,"87:12:2",false],[596,"92:15:4",true],[596,"92:17:2",true],
      ] as const){
        const row=data.pages[page][ref];
        assert.deepEqual(row,hamzah && sakt ? [row[0],row[0],"السكت"] : [row[0]],id+" "+ref);
      }
    }
    if(data){
      for(const [page,ref] of [[293,"18:1:11"],[578,"75:27:2"]] as const){
        const [base,reading=base]=data.pages[page][ref];
        assert.ok(base.includes("ۜ") && !reading.includes("ۜ"),id+" "+ref);
      }
    }
    if (id === "khalaf-hamzah") {
      assert.equal(data.pages[46]["2:272:8"][1], "يَّشَآءُۗ");
      assert.equal(data.pages[46]["2:272:9"].length, 1);
      assert.equal(data.pages[59]["3:73:13"][1], "يُّؤْتٜىٰٓ");
      assert.equal(data.pages[212]["10:31:8"][1], "يَّمْلِكُ");
    }
    if (hamzah || ["abu-al-harith","duri-kisai","ishaq","idris"].includes(id)) {
      assert.equal(data.pages[76]["3:195:25"][1], "وَقُتِلُوا۟");
      assert.equal(data.pages[76]["3:195:26"][1], "وَقَٰتَلُوا۟");
      assert.equal(data.pages[237]["12:19:2"][1], "سَّيَّارَةࣱ");
      assert.equal(data.pages[519]["50:19:2"][1], "سَّكْرَةُ");
    }
    if (hamzah) {
      assert.equal(data.pages[303]["18:96:1"][0], "ءَاتُونِي");
      assert.equal(data.pages[303]["18:96:16"][1], "ٱءْتُونِيٓ");
    }
    if (id === "ibn-wardan" || id === "ibn-jammaz") {
      assert.equal(data.pages[309]["19:58:18"][1], "وَإِسْرَٰٓࢇِيلَ");
      assert.equal(data.pages[514]["48:27:5"][1], "ٱلرُّيَّا");
      assert.equal(data.pages[22]["2:142:19"][1], "اِٜلَىٰ");
    }
    if (id === "rawh") assert.equal(data.pages[211]["10:21:22"][1], "يَمْكُرُونَ");
    if (id === "ruways") {
      assert.equal(data.pages[313]["20:33:2"][1], "نُسَبِّحَك");
      assert.equal(data.pages[313]["20:33:3"][1], "كَّثِيرࣰا");
    }
    const readsZha=["bazzi","qunbul","duri-abu-amr","susi","abu-al-harith","duri-kisai","ruways"].includes(id);
    const wordAt=(page:number,ref:string)=>data?.pages[page][ref][1] ?? pages.get(page)?.get(ref);
    assert.equal(wordAt(586,"81:24:5"),id==="susi" ? "بِّظَنِينࣲ" : readsZha ? "بِظَنِينࣲ" : "بِضَنِينࣲ",id);
    assert.equal(wordAt(585,"80:24:1"),"فَلْيَنظُرِ",id);
    const saved=new Map<number,RowDataPacket>();
    if(db && data){
      const [rows]=await db.query<RowDataPacket[]>("SELECT page,edition,source_version,page_words FROM quran_riwayah_pages WHERE riwayah=?",[id]);
      assert.equal(rows.length,602,id);
      for(const row of rows) saved.set(row.page,row);
    }
    let outlined = 0, pauses = 0;
    const abuAmr = id === "susi" || id === "duri-abu-amr";
    for(const [page,words] of pages){
      const changes = page<3 || !data ? reviewedChanges(id,page,words)
        : importedChanges(id,page,words,{page,reading:id,words:data.pages[page]});
      assert.ok(changes,id+" "+page);
      if (abuAmr && page === 591) {
        for (const ref of ["87:2:3","87:3:3","87:4:3","87:5:3","87:6:3","87:7:9","87:10:3"])
          assert.match(changes[ref].text, /۪/u, id+" "+ref);
        for (const ref of ["87:8:2","87:9:4"]) assert.match(changes[ref].text, /ٜ/u, id+" "+ref);
        assert.ok(!changes["87:1:4"]?.text.includes("۪"));
      }
      if (id === "warsh" && page === 591) assert.match(changes["87:2:3"].text, /ٜ/u);
      for(const [ref,change] of Object.entries(changes)) {
        if (change.layer === "pause") {
          assert.match(change.text, /\u034fۜ/u, id+" "+ref);
          pauses += change.text.split("ۜ").length - 1;
        }
        if (change.rule?.split(" · ").includes("السكت"))
          assert.equal(change.layer, "pause", id+" "+ref);
        if (change.text.includes("۪")) {
          outlined++;
          if (!abuAmr) assert.match(change.rule ?? "", /تقليل/u, id+" "+ref);
        }
        if (id === "warsh" && ref === "20:135:11" && change.rule === "التقليل")
          assert.equal(change.text, "ٱهْتَدٜىٰ");
        if (abuAmr && ["19:12:1","20:135:11"].includes(ref))
          assert.match(change.text, /۪/u, id+" "+ref);
        if (id === "duri-abu-amr" && ref === "39:56:4") assert.match(change.text, /۪/u);
        if (id === "duri-abu-amr" && ref === "46:35:21") assert.match(change.text, /ٜارِۭ/u);
        // A pause supplied by the renderer must not hide a missing lexical note.
        if (missingRules && page >= 3 && data.pages[page][ref].length === 2)
          missingRules.push(id+" "+ref);
        const original = words.get(ref);
        assert.ok(original, id+" "+ref);
        assert.ok(readingExplanation(id,original,change)?.trim(), id+" "+ref);
        assert.doesNotMatch(change.text,/[َٜۭ۪]يٰ/u,id+" "+ref);
      }
      if(db && data && page>=3){
        const row=saved.get(page);
        assert.equal(row?.edition,pageEdition(id,page));
        assert.equal(row?.source_version,data.version);
        assert.deepEqual(row?.page_words,data.pages[page],id+" "+page);
        stored++;
      }
      checked++;
    }
    assert.equal(pauses, id === "khalaf-hamzah" ? 4686 : id === "khallad" ? 1588 :
      id === "ibn-wardan" || id === "ibn-jammaz" ? 78 : 0, id);
    assert.equal(outlined, id === "susi" ? 593 : id === "duri-abu-amr" ? 626 :
      id === "khallad" || id === "khalaf-hamzah" ? 30 : 0, id);
  }
}finally{await pool.end()}
if (missingRules) console.log(missingRules.join("\n"));
else console.log({checked,stored});
