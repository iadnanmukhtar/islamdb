// node --import tsx scripts/index-qiraat-variations.ts
// Local review index. Never writes to the database or supplies rendered text.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pool, rows } from "../server/db.js";
import { qiraatAnchors } from "../server/features/quran/qiraat-anchors.js";
import { pageConcordance } from "../server/features/quran/qiraat-index.js";
import { sourceRecords, sourceEntry, type PageNotes } from "../server/features/quran/quranpedia.js";
import { root } from "./config.js";

const dir = join(root, "var/qiraat-review");
try {
  const source = {
    pages: Object.values(await sourceRecords<PageNotes>("pages")),
    meta: (await sourceEntry("pages","1")).meta,
  };
  const pages = await qiraatAnchors(1,604);
  const rules = await rows("SELECT surah,ayah,readings FROM quran_qiraat_rules ORDER BY surah,ayah");
  const edits = await rows("SELECT ref,word_position,markdown FROM quran_qiraat_edits");
  const byRef = new Map(edits.map(row => [row.ref + ":" + row.word_position, row.markdown]));
  const wordNotes = new Map<string, unknown>();
  for (const row of rules) for (const note of row.readings) {
    const id = [row.surah,row.ayah,note.position].join(":");
    wordNotes.set(id, {sections:note.sections, markdown:byRef.get(id)});
  }
  if (pages.size !== source.pages.length || rules.length !== 6236) throw Error("Incomplete Mushaf or Qira’at data");
  await mkdir(dir, {recursive:true});
  const counts: Record<string,number> = {};
  const lookup: Record<string, string[]> = {};
  for (const page of source.pages) {
    const words = pages.get(page.page)!;
    const find = pageConcordance(words);
    const edit = byRef.get("page:" + page.page + ":0");
    const sections = edit ? {markdown: String(edit).split(/\n+/)} : {farsh:page.farsh, usul:page.usul};
    const notes = Object.entries(sections).flatMap(([section,lines]) => lines.map((line:string,i:number) => {
      const id = [page.page,section,i+1].join(":");
      const quotes = find(line);
      if (!quotes.length) counts.unquoted = (counts.unquoted || 0)+1;
      for (const quote of quotes) {
        counts[quote.match] = (counts[quote.match] || 0)+1;
        for (const ref of quote.hits.flat()) if (!(lookup[ref] ??= []).includes(id)) lookup[ref].push(id);
      }
      return {id,line,quotes};
    }));
    const entries = words.map(w => ({...w, rule:wordNotes.get(w.ref),notes:lookup[w.ref]}));
    await writeFile(join(dir,page.page+".json"),JSON.stringify({page:page.page,sourcePage:page.sourcePage,notes,entries},null,2));
  }
  await writeFile(join(dir,"index.json"),JSON.stringify({source:source.meta,counts,lookup},null,2));
  console.log({pages:pages.size,words:[...pages.values()].reduce((n,words) => n+words.length,0),rules:wordNotes.size,candidateWords:Object.keys(lookup).length,counts});
} finally { await pool.end(); }
