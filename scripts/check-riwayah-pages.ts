// Compare all prepared pages with the reader, optionally including MySQL.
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
  qalun: [[584,"79:43:4","ذِكْرَىٰهَا"],[584,"79:44:3","مُنتَهَىٰهَا"],[584,"79:45:5","يَّخْشَىٰهَا"]],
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
const db=process.argv.includes("--database") ? (await import("../server/db.js")).pool : null;
let checked=0,stored=0;
try {
  for(const [,id] of riwayat){
    let chapter = 0, sequence = 0, total = 0;
    for (const leaf of leaves) {
      for (const row of numberedWords(leaf, id)) {
        if (!row.is_ayah_marker) continue;
        if (chapter !== row.surah) {
          assert.equal(row.surah, ++chapter, id);
          sequence = 0;
        }
        assert.equal(row.displayAyah ?? row.ayah, ++sequence, id + " " + chapter);
        total++;
      }
    }
    assert.equal(chapter, 114);
    const totals: Partial<Record<typeof id,number>> = {
      qalun:6214, warsh:6214, bazzi:6220, qunbul:6220, "duri-abu-amr":6204, susi:6204,
      hisham:6226, "ibn-dhakwan":6226, "ibn-wardan":6214, "ibn-jammaz":6214, ruways:6204, rawh:6206,
    };
    assert.equal(total, totals[id] ?? 6236, id);
    const data=id==="hafs"?null:await load(id);
    for(const [page,ref,expected] of examples[id] ?? []){
      assert.equal(data.pages[page][ref][1],expected,id+" "+ref);
    }
    if(id==="qalun") assert.deepEqual(data.pages[584]["79:46:9"],["ضُحَىٰهَا"]);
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
    for(const [page,words] of pages){
      if(page<3 || !data){
        assert.ok(reviewedChanges(id,page,words),id+" "+page);
      }else{
        const edition=pageEdition(id,page);
        assert.ok(edition);
        const payload={page,reading:id,words:data.pages[page]};
        const changes=importedChanges(id,page,words,payload);
        assert.ok(changes,id+" "+page);
        for(const [ref,change] of Object.entries(changes)) {
          assert.ok(readingExplanation(id,words.get(ref)!,change)?.trim(), id+" "+ref);
          assert.doesNotMatch(change.text,/[َٜۭ]يٰ/u,id+" "+ref);
        }
        if(db){
          const row=saved.get(page);
          assert.equal(row?.edition,edition);
          assert.equal(row?.source_version,data.version);
          assert.deepEqual(row?.page_words,payload.words,id+" "+page);
          stored++;
        }
      }
      checked++;
    }
  }
}finally{await db?.end()}
console.log({checked,stored});
