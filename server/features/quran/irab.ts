import { sourceRecords } from "./quranpedia.js";
import { rows } from "../../db.js";

export const jadwalAlias = "irab-al-quran";

export function jadwalSections(text: string) {
  const start = text.search(/^\[\^[^\]]+\]:/m);
  const notes = start < 0 ? "" : text.slice(start);
  const body = start < 0 ? text : text.slice(0, start);
  const definitions = notes.split(/(?=^\[\^[^\]]+\]:)/m);
  const sections = [];
  let title = "الإعراب المفصل";
  let offset = 0;
  for (const match of body.matchAll(/^(?:\*\*\\?\* *)?(الإعراب|الصرف|البلاغة|الفوائد|فوائد):?(?:\*\*)? *$/gm)) {
    if (match[1] === "الإعراب") continue;
    const content = body.slice(offset, match.index).trim();
    if (content) sections.push({title, content});
    title = match[1] === "فوائد" ? "الفوائد" : match[1];
    offset = match.index + match[0].length;
  }
  const last = body.slice(offset).trim();
  if (last) sections.push({title, content:last});
  return sections.map(section => ({
    ...section,
    content: section.content.replace(/^\*\*\\\* الإعراب:?\*\*\s*/, ""),
    notes: definitions.filter(note => section.content.includes(note.slice(0, note.indexOf("]:") + 1))).join("\n"),
  }));
}

export async function irab(surah: number, ayah: number) {
  const ref = `${surah}:${ayah}`;
  const concise = (await sourceRecords<string>("mujtaba", ref))[ref];
  return [
    ...(concise ? [{entryId:"mujtaba_"+surah+"_"+ayah, title:"الإعراب المختصر", author:"أحمد الخراط", plain:concise}] : []),
    ...await jadwalForTab(surah, ayah, "grammar"),
  ];
}

export async function jadwalForTab(surah: number, ayah: number, tab: "grammar" | "rhetoric") {
  const passages = await rows(`SELECT c.id,c.text,c.ayahFrom,c.ayahTo FROM hadiths_commentary c
    JOIN books b ON b.id=c.bookId WHERE b.alias=? AND c.surah=? AND ? BETWEEN c.ayahFrom AND c.ayahTo
    ORDER BY c.passageNum,c.id`, [jadwalAlias, surah, ayah]);
  return passages.flatMap(row => jadwalSections(row.text)
    .map((section,i) => ({...section, entryId:"jadwal_"+row.id+"_"+i}))
    .filter(section => (section.title === "البلاغة") === (tab === "rhetoric"))
    .map(section => ({
      ...section,
      title: tab === "rhetoric" ? "البلاغة · الجدول في إعراب القرآن الكريم" : section.title,
      author: "محمود صافي",
      range: row.ayahFrom === row.ayahTo ? undefined : `${surah}:${row.ayahFrom}–${row.ayahTo}`,
    })));
}
