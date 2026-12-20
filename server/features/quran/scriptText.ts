import { dictionaryKey, ilYasinRef, isIlYasin } from "../../../shared/dictionary-key.js";
import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.js";
import runtime from "../../runtime.js";
import QuranMushaf from "./services/QuranMushaf.js";

const scripts = {
  "indo-pak": { slug: "indo-pak", name: "Indo-Pak", fontFamily: "QuranIndoPak" },
  warsh: { slug: "warsh", name: "Warsh", fontFamily: "QuranWarsh" },
} as const;
type Script = keyof typeof scripts;
const columns: Record<Script, string> = { "indo-pak": "body_indopak", warsh: "body_warsh" };

export function scriptSlug(value: string): Script | undefined {
  const slug = value.trim().toLowerCase();
  if (slug === "indo-pak" || slug === "warsh") return slug;
}

export function scriptRefs(value: unknown): string[] {
  const refs = new Set<string>();
  for (const item of Array.isArray(value) ? value : String(value ?? "").split(",")) {
    const ref = String(item).trim().replace(/^quran:/, "");
    const match = /^(\d{1,3}):(\d{1,3})$/.exec(ref);
    if (match && +match[1] >= 1 && +match[1] <= 114 && +match[2] >= 1 && +match[2] <= 300) refs.add(ref);
    if (refs.size === 250) break;
  }
  return [...refs];
}

interface Word extends RowDataPacket { surah: number; ayah: number; word: number; text: string }
interface Verse extends RowDataPacket { ref: string; body: string }
interface StudyVerse extends Verse {
  id: number | string; body_ar_alt: string | null; chain: string | null; chain_en: string | null;
  body_en: string | null; footnote_en: string | null;
}

function wordsByAyah(rows: Word[]) {
  const result: Record<string, { word: number; text: string }[]> = {};
  for (const row of rows) (result[row.surah + ":" + row.ayah] ||= []).push({ word: row.word, text: row.text });
  const words = result[ilYasinRef];
  if (words?.length === 4) {
    const text = words[2].text + " " + words[3].text;
    if (isIlYasin(dictionaryKey(text))) words.splice(2, 2, { word: 3, text });
  }
  return result;
}

function ayahsByRef(rows: Verse[]): Record<string, string> {
  return Object.fromEntries(rows.filter(row => row.body).map(row => [row.ref, row.body]));
}

export async function scriptPassage(script: Script, surah: number) {
  const [[verses], [words]] = await Promise.all([
    pool.query<Verse[]>(`SELECT h.num AS ref,h.${columns[script]} AS body FROM hadiths h JOIN toc t ON h.tocId=t.id
      WHERE t.bookId=0 AND h.h1=? ORDER BY h.ordinal`, [surah]),
    pool.query<Word[]>(`SELECT surah,ayah,word,text FROM quran_corpus_script_words WHERE script_slug=?
      AND surah=? ORDER BY surah,ayah,word`, [script, surah]),
  ]);
  return { script: scripts[script], ayahsByRef: ayahsByRef(verses), wordsByAyah: wordsByAyah(words) };
}

export async function editionPart(script: Script | "uthmani", part: number) {
  const from = 1 + part * 4;
  const to = Math.min(114, from + 3);
  if (script !== "uthmani") {
    const [[verses], [words]] = await Promise.all([
      pool.query<Verse[]>(`SELECT num AS ref,${columns[script]} AS body FROM hadiths WHERE bookId=0 AND h1 BETWEEN ? AND ? ORDER BY ordinal`, [from, to]),
      pool.query<Word[]>("SELECT surah,ayah,word,text FROM quran_corpus_script_words WHERE script_slug=? AND surah BETWEEN ? AND ? ORDER BY surah,ayah,word", [script, from, to]),
    ]);
    return { ayahsByRef: ayahsByRef(verses), wordsByAyah: wordsByAyah(words) };
  }
  const [[verses], [words], pages] = await Promise.all([
    pool.query<StudyVerse[]>("SELECT num AS ref,body,body_ar_alt,body_en,footnote_en,chain,chain_en,id FROM hadiths WHERE bookId=0 AND h1 BETWEEN ? AND ? ORDER BY ordinal", [from, to]),
    pool.query<Word[]>(`SELECT map.surah,map.ayah,map.word,COALESCE(map.source_text,corpus.text) AS text FROM quran_mushaf_words map
      LEFT JOIN quran_corpus_words corpus ON corpus.id=map.corpus_word_id WHERE map.is_ayah_marker=0 AND map.surah BETWEEN ? AND ? ORDER BY map.global_word_id`, [from, to]),
    QuranMushaf.referenceMappings(),
  ]);
  const records = Object.fromEntries(verses.map(v => [v.ref, {
    id: v.id, page: pages.get(v.ref)?.first, display: v.body_ar_alt || v.body,
    chain: v.chain, chain_en: v.chain_en, translation: v.body_en || "", footnotes: v.footnote_en || "",
  }]));
  const chapters = Object.fromEntries(runtime.surahs.filter(s => s.num >= from && s.num <= to).map(s => {
    const previous = runtime.surahs.find(row => row.num === (s.num === 1 ? 114 : s.num - 1));
    return [s.num, { title: s.name_en, count: s.ayahs, previousCount: previous?.ayahs }];
  }));
  return { ayahsByRef: ayahsByRef(verses), wordsByAyah: wordsByAyah(words), records, chapters };
}
