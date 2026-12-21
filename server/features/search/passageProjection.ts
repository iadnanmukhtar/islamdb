import { CANONICAL_AYAH_COUNTS } from "@hadithdb/quran-review-core";
import type { RowDataPacket } from "mysql2/promise";
import type { rows } from "../../db.js";
import { passageHeading, passageOrdinal, quranHeadingOrder, validateStoredPassages } from "../quran/studyOutline.js";

type Heading = {
  id: string;
  position: number;
  title: string | null;
  title_en: string | null;
  start: string;
  end: string;
};
type Links = { previous: string | null; next: string | null };
export type PassageProjection = Links & { h2: Heading; h3?: Heading & Links };

function heading(row: RowDataPacket): Heading {
  return {
    id: String(row.id), position: Number(row.level === 2 ? row.h2 : row.h3),
    title: row.title, title_en: row.title_en, start: row.start, end: row.end,
  };
}

function path(row?: RowDataPacket) {
  if (!row) return null;
  const parent = "/quran/" + Number(row.h1) + "/" + Number(row.h2);
  return row.level === 3 ? parent + "/" + Number(row.h3) : parent;
}

// A batch can contain just one ayah. Its neighbours must still come from the
// complete Study outline, including the last and first passages across a surah boundary.
export async function attachPassageProjections(verses: Record<string, any>[], query: typeof rows) {
  if (!verses.length) return;
  const selected = new Set(verses.map(row => Number(row.reader_h1)));
  const chapters = new Map<number, RowDataPacket[]>();
  for (const surah of selected) {
    if (!Number.isInteger(surah) || !CANONICAL_AYAH_COUNTS[surah - 1])
      throw Error("Invalid Quran chapter " + surah);
    for (const s of [surah - 1, surah, surah + 1])
      if (CANONICAL_AYAH_COUNTS[s - 1]) chapters.set(s, []);
  }
  const records = await query(
    `SELECT t.id,t.h1,t.h2,t.h3,t.level,t.title,t.title_en,t.start,t.end,t.count,t.start0,t.end0,t.surah_ayahs
     FROM toc t WHERE t.bookId=0 AND t.h1 IN (${Array(chapters.size).fill("?")})
       AND t.level IN (1,2,3) AND t.quran_subdivision IS NULL ORDER BY ${quranHeadingOrder}`,
    [...chapters.keys()].sort((a, b) => a - b));
  for (const row of records) chapters.get(Number(row.h1))!.push(row);

  // Validate the destination as well as the source. A first or final
  // endpoint alone can conceal duplicate section numbers or overlapping ayat.
  for (const [surah, outline] of chapters) {
    const error = validateStoredPassages(outline, surah);
    if (error) throw Error("Cannot index Quran " + surah + ". " + error);
  }
  const byRef = new Map<string, PassageProjection>();
  for (const surah of selected) {
    const outline = chapters.get(surah)!;
    const previous = chapters.get(surah - 1)?.findLast(row => row.level === 2);
    const next = chapters.get(surah + 1)?.find(row => row.level === 2);

    const parents = outline.filter(row => row.level === 2).map((row, i, sections) => ({
      h2: heading(row),
      previous: path(sections[i - 1] ?? previous),
      next: path(sections[i + 1] ?? next),
    }));
    for (const [i, row] of outline.entries()) {
      if (row.level === 1 || (row.level === 2 && outline[i + 1]?.level === 3)) continue;
      const parent = parents[Number(row.h2) - 1];
      // Study moves through siblings, then opens the neighbouring H2.
      const passage = row.level === 2 ? parent : { ...parent, h3: {
        ...heading(row),
        previous: outline[i - 1]?.level === 3 ? path(outline[i - 1]) : parent.previous,
        next: outline[i + 1]?.level === 3 ? path(outline[i + 1]) : parent.next,
      } };
      const { start, end } = passageHeading(row);
      for (let ayah = start; ayah <= end; ayah++) byRef.set(surah + ":" + ayah, passage);
    }
  }
  for (const verse of verses) {
    const surah = Number(verse.reader_h1), ayah = Number(verse.reader_numInChapter);
    const ref = surah + ":" + ayah;
    const passage = byRef.get(ref);
    if (!passage || verse.reader_numInChapter == null || verse.reader_num !== ref || verse.url !== "/quran:" + ref)
      throw Error("Missing or inconsistent Quran reference for record " + verse.sourceId);
    // Reader payloads link to the H2. The optional H3 comes from its child ranges.
    if (Number(verse.reader_h2) !== passage.h2.position || verse.reader_h3 != null ||
        String(verse.passageTocId) !== passage.h2.id || Number(verse.reader_ordinal) !== passageOrdinal(surah, ayah) ||
        Number(verse.passageNum0) !== (surah * 1000 + ayah) / 1000)
      throw Error("Inconsistent Quran passage assignment for " + ref);
    verse.passage = passage;
    byRef.delete(ref); // Two different source IDs cannot claim the same ayah.
  }
}
