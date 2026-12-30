import { reviewedJadwal } from "./jadwalBoundaries.js";
import { splitIrab } from "./irabSplit.js";
import { rows } from "../../server/db.js";
import { daasAlias } from "../../server/features/quran/irab.js";

const daasEntryId = (id: string | number) => "daas_" + id;

export type IrabRange = { surah: number; ayahFrom: number; ayahTo: number };
export type IrabPassage = IrabRange & { alias: string; id: string | number; text: string };

export async function irabVerses(passages: IrabRange[], query = rows) {
  const refs = new Set<string>();
  for (const { surah, ayahFrom, ayahTo } of passages) {
    if (ayahFrom === ayahTo) continue;
    for (let i = Number(ayahFrom); i <= ayahTo; i++) refs.add(surah + ":" + i);
  }
  if (!refs.size) return new Map<string, string>();
  const data = await query(
    `SELECT h.num,h.body FROM hadiths h JOIN books b ON b.id=h.bookId
    WHERE b.alias='quran' AND h.num IN (${Array.from(refs, () => "?").join(",")})`,
    [...refs],
  );
  return new Map<string, string>(data.map((row) => [row.num, row.body]));
}

export function irabSections(row: IrabPassage, verses: Map<string, string>) {
  const { alias, id, text, surah, ayahFrom, ayahTo } = row;
  const daas = alias === daasAlias;
  const arabic = Array.from({ length: ayahTo - ayahFrom + 1 }, (_, i) => {
    if (ayahFrom === ayahTo) return "";
    const ref = surah + ":" + (Number(ayahFrom) + i);
    const verse = verses.get(ref);
    if (!verse) throw Error("Missing Iʿrab verse " + ref);
    return verse;
  });
  const start = text.search(/^\[\^[^\]]+\]:/m);
  const body = (start < 0 ? text : text.slice(0, start)).trim();
  const preface = body.match(/^(\[\^\d+\]\.?)\s+الإعراب:?(?:\s|$)/)?.[1];
  const notes = start < 0 ? [] : text.slice(start).split(/(?=^\[\^[^\]]+\]:)/m);
  const sections = daas
    ? [{ title: "الإعراب المفصّل", content: body }]
    : jadwalSections(preface ? body.slice(preface.length).trimStart() : body);
  const reviewed = daas ? undefined : reviewedJadwal(surah, ayahFrom, ayahTo, sections);
  return sections.flatMap(({ title, content }, i) => {
    const entryId = daas ? daasEntryId(id) : "jadwal_" + id + "_" + i;
    const parts =
      reviewed?.[i] ??
      new Map(
        splitIrab(content, title, arabic, daas, surah, Number(ayahFrom)).map((part, offset) => [
          Number(ayahFrom) + offset,
          part,
        ]),
      );
    return [...parts].flatMap(([ayah, part]) => {
      if (!/[ء-ي]/.test(part)) return [];
      // The note before 5:106 covers all three ayat. The one before
      // 9:84 specifies the second ayah. The parallel with 2:49 is at 14:6.
      const shared = surah === 5 && ayahFrom === 106;
      const target = surah === 9 && ayahFrom === 84 ? 1 : 0;
      if (preface && i === 0 && (shared || ayah === Number(ayahFrom) + target)) part = preface + "\n\n" + part;
      return [
        {
          entryId,
          title,
          ayah,
          content: part.trim(),
          notes: notes.filter((note) => part.includes(note.slice(0, note.indexOf("]:") + 1))).join("\n"),
        },
      ];
    });
  });
}

function jadwalSections(body: string) {
  const sections = [];
  let title = "الإعراب المفصل";
  let offset = 0;
  for (const match of body.matchAll(/^(?:\*\*\\?\* *)?(الإعراب|الصرف|البلاغة|الفوائد|فوائد):?(?:\*\*)? *$/gm)) {
    const content = body.slice(offset, match.index).trim();
    if (content) sections.push({ title, content });
    title = match[1] === "الإعراب" ? "الإعراب المفصل" : match[1] === "فوائد" ? "الفوائد" : match[1];
    offset = match.index + match[0].length;
  }
  const last = body.slice(offset).trim();
  if (last) sections.push({ title, content: last });
  return sections.length ? sections : [{ title, content: body }];
}
