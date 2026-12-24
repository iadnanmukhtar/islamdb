// Offline review only. Run after index-qiraat-variations.ts with Quranpedia's
// qiraat.json.gz. Never pass candidate readings directly to the importer.
import assert from "node:assert/strict";
import {readFile, writeFile, mkdir} from "node:fs/promises";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import {pageConcordance, type Anchor} from "../server/features/quran/qiraat-index.js";
import {usesCompiledEdition, riwayat, textEditions} from "../shared/riwayat.js";
import {root} from "./config.js";

type Source = {surah:number; ayah:number; qiraat:{
  ayah_word:string;
  qiraat:{qiraa_text:string; rewayat:{rawi:{id:number; name:string; qiraa:{id:number}}}[]}[];
}[]};
const dir = join(root,"var/qiraat-review");
const out = join(dir,"candidates");
await mkdir(out,{recursive:true});
const source = JSON.parse(gunzipSync(await readFile(process.argv[2])).toString());
assert.equal(source.license.source,"https://quranpedia.net");
const passages = new Map<string,Source["qiraat"]>();
for (const verse of source.data as Source[]) {
  const key = verse.surah+":"+verse.ayah;
  passages.set(key,[...passages.get(key) ?? [],...verse.qiraat]);
}
// IDs in this dump differ from the reader's recording IDs. Check both
// narrator and teacher, especially the two transmissions of al-Duri.
const narrators: Record<number,readonly [string,string]> = {
  7:["hisham","هشام"], 8:["ibn-dhakwan","ابن ذكوان"], 10:["hafs","حفص"],
  11:["khalaf-hamzah","خلف"], 12:["khallad","خلاد"],
  13:["abu-al-harith","أبو الحارث"], 14:["duri-kisai","الدوري"],
  15:["ibn-wardan","ابن وردان"], 16:["ibn-jammaz","ابن جمّاز"],
  17:["ruways","رويس"], 18:["rawh","روح"],
  19:["ishaq","إسحاق"], 20:["idris","إدريس"],
};
const partial = riwayat.filter(([,id])=>id!=="hafs" && !textEditions[id]);
assert.deepEqual(new Set(partial.map(([,id])=>id)),new Set(Object.values(narrators).map(([slug])=>slug).filter(s=>s!=="hafs")));
const counts:Record<string,number> = {};
let pages=0;
for(let page=3;page<=604;page++){
  if(!partial.some(([,id])=>usesCompiledEdition(id,page))) continue;
  const sheet = JSON.parse(await readFile(join(dir,page+".json"),"utf8"));
  const verses = new Map<string,Anchor[]>();
  for(const word of sheet.entries as Anchor[]){
    const key=word.ref.split(":").slice(0,2).join(":");
    if(!verses.has(key)) verses.set(key,[]);
    verses.get(key)!.push(word);
  }
  const candidates=[];
  for(const [ref,words] of verses){
    const find=pageConcordance(words);
    for(const group of passages.get(ref) ?? []){
      const forms=new Map<string,string[]>();
      for(const reading of group.qiraat) for(const {rawi} of reading.rewayat){
        if(!Object.hasOwn(narrators,rawi.id)) continue;
        const [slug,name]=narrators[rawi.id];
        assert.equal(rawi.name,name);
        assert.equal(rawi.qiraa.id,Math.ceil(rawi.id/2));
        forms.set(slug,[...forms.get(slug) ?? [],reading.qiraa_text]);
      }
      const hafs=forms.get("hafs") ?? [];
      const different=Object.fromEntries([...forms].filter(([id,values])=>id!=="hafs" && values.some(v=>!hafs.includes(v))));
      const incomplete=forms.size!==partial.length+1;
      if(!incomplete && !Object.keys(different).length) continue;
      const matches=find("("+group.ayah_word+")");
      const match=matches.length===1 ? matches[0].match : "unmatched";
      counts[match]=(counts[match]??0)+1;
      if(incomplete) counts.incomplete=(counts.incomplete??0)+1;
      candidates.push({ref,quote:group.ayah_word,matches,incomplete,hafs,different});
    }
  }
  await writeFile(join(out,page+".json"),JSON.stringify({page,candidates},null,2));
  pages++;
}
console.log({pages,counts});
