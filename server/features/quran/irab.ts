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
  const { default: source } = await import("./mujtaba.json", { with: { type: "json" } });
  const ref = `${surah}:${ayah}`;
  const concise = source.entries[ref as keyof typeof source.entries];
  const passages = await rows(`SELECT c.text,c.ayahFrom,c.ayahTo FROM hadiths_commentary c
    JOIN books b ON b.id=c.bookId WHERE b.alias=? AND c.surah=? AND ? BETWEEN c.ayahFrom AND c.ayahTo
    ORDER BY c.passageNum,c.id`, [jadwalAlias, surah, ayah]);
  return [
    ...(concise ? [{title:"الإعراب المختصر", author:"أحمد الخراط", plain:concise}] : []),
    ...passages.flatMap(row => jadwalSections(row.text).map(section => ({
      ...section, author:"محمود صافي",
      range: row.ayahFrom === row.ayahTo ? undefined : `${surah}:${row.ayahFrom}–${row.ayahTo}`,
    }))),
  ];
}
