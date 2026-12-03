import type { RowDataPacket } from "mysql2";
import { pool } from "../../../db.js";
import { hasDatabaseCode } from "../../../dbErrors.js";
import debugModule from "../../reader/services/Debug.js";

const debug = debugModule("hadithdb:QuranTocSubdivisions");
interface Division {
  id: number;
  num: number;
  title: string;
  title_en: string;
  start: string;
  end: string;
  count: number;
  quran_verse_mapping?: unknown;
}
interface SectionRange {
  section: number;
  subsection?: number;
  title_en: string;
  title: string;
  start: number;
  end: number;
}
type Ranges = Record<number, SectionRange[]>;

// Share an in-flight load across readers. A flush drops only the cached promise,
// so an older request can finish without repopulating the next generation.
function catalog<T>(load: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  return {
    read() {
      if (!pending) {
        const current = load().catch(error => {
          if (pending === current) pending = undefined;
          throw error;
        });
        pending = current;
      }
      return pending;
    },
    invalidate() { pending = undefined; }
  };
}

const columns = catalog(async () => {
  for (const [name, definition] of [["quran_subdivision", "varchar(16) NULL"], ["quran_verse_mapping", "json NULL"]]) {
    const [found] = await pool.query<RowDataPacket[]>("SHOW COLUMNS FROM toc LIKE ?", [name]);
    if (!found.length) {
      try { await pool.query(`ALTER TABLE toc ADD COLUMN ${name} ${definition}`); }
      catch (error) { if (!hasDatabaseCode(error, "ER_DUP_FIELDNAME")) throw error; }
    }
  }
});

async function divisionRows(kind: "juz" | "manzil") {
  await columns.read();
  const [rows] = await pool.query<(Division & RowDataPacket)[]>(`SELECT id,h1 AS num,title_en,title,start,end,count
    ${kind === "juz" ? ",quran_verse_mapping" : ""} FROM toc
    WHERE bookId=(SELECT id FROM books WHERE alias='quran' LIMIT 1) AND quran_subdivision=? ORDER BY h1`, [kind]);
  return rows;
}

const juz = catalog(async () => {
  const rows = (await divisionRows("juz")).map(row => {
    let mapping = row.quran_verse_mapping;
    if (typeof mapping === "string") {
      try { mapping = JSON.parse(mapping); } catch { mapping = {}; }
    }
    return { ...row, num: Number(row.num), count: Number(row.count) || 0,
      visual_start: Number(row.num) === 1 ? "2:1" : row.start,
      quran_verse_mapping: mapping && typeof mapping === "object" ? mapping : {} };
  });
  const starts = rows.map(row => {
    const [surah, ayah] = String(row.visual_start || "").split(":").map(Number);
    return { row, surah, ayah, count: Math.max(1, String(row.title || "").trim().split(/\s+/).filter(Boolean).length) };
  }).filter(x => Number.isInteger(x.surah) && Number.isInteger(x.ayah));
  if (starts.length) {
    try {
      const [words] = await pool.query<RowDataPacket[]>(`SELECT surah,ayah,text FROM quran_corpus_words WHERE
        ${starts.map(() => "(surah=? AND ayah=? AND word<=?)").join(" OR ")} ORDER BY surah,ayah,word`,
        starts.flatMap(x => [x.surah, x.ayah, x.count]));
      for (const { row, surah, ayah, count } of starts) {
        const parts = words.filter(word => Number(word.surah) === surah && Number(word.ayah) === ayah)
          .map(word => String(word.text || "").trim()).filter(Boolean);
        const title = parts.join(" ");
        if (parts.length === count && normalizeArabicForMatch(title) === normalizeArabicForMatch(row.title)) row.title = title;
      }
    } catch (error) { debug(`unable to apply vocalized juz titles: ${error}`); }
  }
  return rows;
});
function normalizeArabicForMatch(value: string) {
	return (value || '')
		.normalize('NFKD')
		.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
		.replace(/[ٱأإآ]/g, 'ا')
		.replace(/ى/g, 'ي')
		.replace(/\s+/g, '')
		.trim();
}


interface RemoteManzil { id?: number; manzil_number?: number; verses_count?: number; verse_mapping?: Record<string, string> }
async function remoteManzils(): Promise<Division[]> {
  try {
    const response = await fetch("https://api.quran.com/api/v4/manzils", { signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!response.ok) return [];
    const body: { manzils?: RemoteManzil[] } = await response.json();
    if (!Array.isArray(body?.manzils)) return [];
    return body.manzils.flatMap(item => {
      const mapping = item?.verse_mapping || {};
      const surahs = Object.keys(mapping).map(Number).filter(Number.isInteger).sort((a,b) => a-b);
      if (!surahs.length) return [];
      const first = surahs[0], last = surahs[surahs.length - 1];
      const verse = (value: string | undefined) => Math.max(1, parseInt(value || "", 10) || 1);
      const num = Number(item.manzil_number) || 1;
      return [{ id: Number(item.id) || Number(item.manzil_number), num, title_en: `Manzil ${num}`, title: `منزل ${num}`,
        start: first + ":" + verse(String(mapping[first]).split("-")[0]), end: last + ":" + verse(String(mapping[last]).split("-").pop()),
        count: Number(item.verses_count) || 0, quran_verse_mapping: mapping }];
    }).sort((a,b) => a.num-b.num);
  } catch { return []; }
}
function parseStartParts(start: string) {
  const [surah, ayah] = String(start || "").split(":").map(n => parseInt(n, 10));
  return { surah: Number.isInteger(surah) ? surah : 1, ayah: Number.isInteger(ayah) ? ayah : 1 };
}
const manzil = catalog(async () => {
  const stored = await divisionRows("manzil");
  return (stored.length ? stored : await remoteManzils()).map(row => {
    const { surah, ayah } = parseStartParts(row.start);
    return { ...row, num: Number(row.num), count: Number(row.count) || 0, startSurah: surah, startAyah: ayah,
      name: row.title_en || row.title || `Manzil ${row.num}` };
  });
});

async function sectionRanges(level: 2 | 3) {
  const prefix = "h" + level;
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT h2 AS section,${level === 3 ? "h3" : "NULL"} AS subsection,
    ${prefix}_title_en AS title_en,${prefix}_title AS title,${prefix}_start AS start,${prefix}_count AS count
    FROM v_toc WHERE book_alias='quran' AND level=? AND ${prefix}_start IS NOT NULL AND ${prefix}_count IS NOT NULL
    ORDER BY h1,h2${level === 3 ? ",h3" : ""}`, [level]);
  const result: Ranges = {};
  for (const row of rows) {
    const {surah, ayah} = parseStartParts(row.start);
    const section = Number(row.section), subsection = Number(row.subsection), count = parseInt(row.count, 10);
    if (!Number.isInteger(section) || !Number.isInteger(count) || count <= 0 ||
        (level === 2 ? section <= 0 || surah <= 0 : !Number.isInteger(subsection))) continue;
    (result[surah] ||= []).push({ section, ...(level === 3 && {subsection}), start: ayah, end: ayah + count - 1,
      title_en: String(row.title_en || "").trim(), title: String(row.title || "").trim() });
  }
  for (const ranges of Object.values(result)) ranges.sort((a,b) => a.start-b.start || a.section-b.section || (a.subsection || 0)-(b.subsection || 0));
  return result;
}
const sections = catalog(() => sectionRanges(2));
const subsections = catalog(() => sectionRanges(3));
function mushafPassageTonesBySurah(sectionsBySurah: Ranges, subsectionsBySurah: Ranges) {
	const tonesBySurah: Record<number, {start: number; end: number; tone: number}[]> = {};
	let index = 0;
	const surahs = new Set([...Object.keys(sectionsBySurah), ...Object.keys(subsectionsBySurah)]);
	Array.from(surahs).map(Number).sort((a, b) => a - b).forEach(surah => {
		const ranges = [...(sectionsBySurah[surah] || []), ...(subsectionsBySurah[surah] || [])];
		// A subsection starting with its parent passage is one boundary, not two.
		const starts = Array.from(new Set(ranges.map(range => range.start))).sort((a, b) => a - b);
		const end = Math.max(...ranges.map(range => range.end));
		tonesBySurah[surah] = starts.map((start, position) => ({
			start,
			end: position + 1 < starts.length ? starts[position + 1] - 1 : end,
			tone: index++ % 2
		}));
	});
	return tonesBySurah;
}


function invalidateSectionRanges() { sections.invalidate(); subsections.invalidate(); }
export default {
  juzRows: juz.read, manzilRows: manzil.read, quranSectionRangesBySurah: sections.read,
  quranSubsectionRangesBySurah: subsections.read, mushafPassageTonesBySurah, invalidateSectionRanges,
  invalidateAll() { juz.invalidate(); manzil.invalidate(); invalidateSectionRanges(); },
  async preload() { await Promise.all([juz.read(), manzil.read(), sections.read(), subsections.read()]); },
  ensureColumns: columns.read
};
