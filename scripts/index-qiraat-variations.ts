// node --import tsx scripts/index-qiraat-variations.ts
// Local review index. Never writes to the database or supplies rendered text.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pool, rows } from "../server/db.js";
import { pageConcordance, type Anchor } from "../server/features/quran/qiraat-index.js";
import source from "../server/features/quran/qiraat-notes.json" with { type: "json" };
import { root } from "./config.js";

const dir = join(root, "var/qiraat-review");
try {
  const corpus = await rows(`SELECT l.page_number page, w.surah, w.ayah, w.word, COALESCE(w.source_text,c.text) text,c.text_alt alt
    FROM quran_mushaf_pages l JOIN quran_mushaf_words w ON w.global_word_id BETWEEN l.first_word_id AND l.last_word_id
    LEFT JOIN quran_corpus_words c ON c.id=w.corpus_word_id WHERE w.is_ayah_marker=0 ORDER BY w.global_word_id`);
  const rules = await rows("SELECT surah,ayah,readings FROM quran_qiraat_rules ORDER BY surah,ayah");
  const edits = await rows("SELECT ref,word_position,markdown FROM quran_qiraat_edits");
  const byRef = new Map(edits.map(row => [row.ref + ":" + row.word_position, row.markdown]));
  const pages = new Map<number, Anchor[]>();
  const wordNotes = new Map<string, unknown>();
  for (const w of corpus) {
    const page = Number(w.page);
    if (!pages.has(page)) pages.set(page, []);
    pages.get(page)!.push({ref:[w.surah,w.ayah,w.word].join(":"),text:w.text,alt:w.alt});
  }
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
  console.log({pages:pages.size,words:corpus.length,rules:wordNotes.size,candidateWords:Object.keys(lookup).length,counts});
} finally { await pool.end(); }
