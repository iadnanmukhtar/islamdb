import { shared } from "../../shared.js";
import { quranHeadings } from "../quran/studyOutline.js";

// The production tool's page and passage contracts, backed by the reader's SQL outline.
const Utils = shared("./lib/Utils");
const QuranMushaf = shared("./lib/QuranMushaf");
interface Word {
  surah: number;
  ayah: number;
  word: number;
  is_ayah_marker: boolean;
}

function integer(value: number, name: string, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(`${name} must be an integer from ${min} to ${max}.`);
  return value;
}

function text(value: unknown) {
  return value === undefined || value === null || value === ""
    ? null
    : String(value);
}

function reference(surah: number, start: number, end: number) {
  return `quran:${surah}:${start}${start === end ? "" : `-${end}`}`;
}

function heading(row: Record<string, any>, baseUrl: string, maxChars: number) {
  const level = Number(row.level);
  const field = (key: string) => row[`h${level}_${key}`] ?? row[key];
  const startParts = String(field("start") || "").split(":");
  const surah = Number(row.h1);
  const start = Number(startParts[1]);
  const count = Number(field("count"));
  if (
    ![2, 3].includes(level) ||
    startParts.length !== 2 ||
    Number(startParts[0]) !== surah ||
    !Number.isInteger(start) ||
    start < 0 ||
    (start === 0 && surah !== 1) ||
    !Number.isInteger(count) ||
    count < 1
  )
    throw new Error("Quran heading has an invalid stored ayah range.");
  const section = Number(row.h2);
  const subsection = level === 3 ? Number(row.h3) : null;
  let truncated = false;
  const bounded = (value: unknown) => {
    const result = text(value);
    if (result && result.length > maxChars) {
      truncated = true;
      return result.slice(0, maxChars);
    }
    return result;
  };
  const introArabic = bounded(field("intro"));
  const introEnglish = bounded(field("intro_en"));
  return {
    key: `${surah}.${section}${subsection === null ? "" : `.${subsection}`}`,
    level,
    surah,
    section,
    subsection,
    title_arabic: text(field("title")),
    title_english: text(field("title_en")),
    introduction_arabic: introArabic,
    introduction_english: introEnglish,
    introduction_scope:
      "Full stored passage or subsection, which may extend beyond the requested page.",
    truncated,
    ayah_from: start,
    ayah_to: start + count - 1,
    reference: reference(surah, start, start + count - 1),
    url: `${baseUrl}${Utils.quranStudySectionPath({ surah, section, subsection })}`,
  };
}

async function headings(
  surahNumbers: number[],
  baseUrl: string,
  profile?: string,
) {
  const rows = (await Promise.all(surahNumbers.map(quranHeadings)))
    .flat()
    .filter((row) => row.level === 2 || row.level === 3);
  const maxChars =
    profile === "full" ? Infinity : profile === "compact" ? 1000 : 6000;
  return rows
    .map((row) => heading(row, baseUrl, maxChars))
    .sort(
      (a, b) =>
        a.surah - b.surah ||
        a.section - b.section ||
        a.level - b.level ||
        (a.subsection || 0) - (b.subsection || 0),
    );
}

export async function listSections(args: Record<string, any>, baseUrl: string) {
  const surah = integer(args.surah, "surah", 1, 114);
  const offset = integer(args.offset ?? 0, "offset", 0, 10000);
  const limit = integer(args.limit ?? 25, "limit", 1, 100);
  const all = await headings([surah], baseUrl, args.response_profile);
  if (!all.length)
    throw new Error(`No Quran sections were found for surah ${surah}.`);
  if (offset >= all.length && offset !== 0)
    throw new Error("Section offset is beyond the available headings.");
  return {
    surah,
    url: `${baseUrl}/quran/${surah}`,
    total: all.length,
    offset,
    has_more: offset + limit < all.length,
    next_offset: offset + limit < all.length ? offset + limit : null,
    headings: all.slice(offset, offset + limit),
  };
}

export async function passage(args: Record<string, any>, baseUrl: string) {
  const surah = integer(args.surah, "surah", 1, 114);
  if ((args.section === undefined) === (args.ayah === undefined))
    throw new Error("Specify exactly one of section or ayah.");
  if (args.subsection !== undefined && args.section === undefined)
    throw new Error("subsection requires section.");
  if (args.section !== undefined) integer(args.section, "section", 1, 1000);
  if (args.subsection !== undefined)
    integer(args.subsection, "subsection", 1, 1000);
  if (args.ayah !== undefined)
    integer(args.ayah, "ayah", surah === 1 ? 0 : 1, 286);
  const all = await headings([surah], baseUrl, args.response_profile);
  const matches = all.filter((item) =>
    args.section !== undefined
      ? item.section === args.section &&
        (args.subsection === undefined
          ? item.level === 2
          : item.subsection === args.subsection)
      : item.level === 2 &&
        item.ayah_from <= args.ayah &&
        item.ayah_to >= args.ayah,
  );
  if (matches.length !== 1)
    throw new Error(
      "Quran passage was not found or its range is ambiguous. Use list_quran_sections to select a section.",
    );
  const selected = matches[0];
  const children =
    selected.level === 2
      ? all.filter(
          (item) => item.level === 3 && item.section === selected.section,
        )
      : [];
  const parent =
    selected.level === 3
      ? all.find(
          (item) => item.level === 2 && item.section === selected.section,
        ) || null
      : null;
  const [first, last] = await Promise.all([
    QuranMushaf.pageForRef(surah, Math.max(1, selected.ayah_from)),
    QuranMushaf.pageForRef(surah, Math.max(1, selected.ayah_to), {
      last: true,
    }),
  ]);
  return {
    passage: selected,
    parent,
    subsections: children,
    first_page: first,
    last_page: last,
    mushaf_url: first
      ? `${baseUrl}/quran/page/${first}?ayah=${surah}:${Math.max(1, selected.ayah_from)}${selected.ayah_to > Math.max(1, selected.ayah_from) ? `-${selected.ayah_to}` : ""}`
      : null,
  };
}

export async function page(args: Record<string, any>, baseUrl: string) {
  if ((args.page === undefined) === (args.surah === undefined))
    throw new Error("Specify either page, or surah and ayah.");
  let number = args.page;
  if (number !== undefined) {
    integer(number, "page", 1, 604);
    if (args.ayah !== undefined)
      throw new Error("ayah requires surah, not page.");
  } else {
    const surah = integer(args.surah, "surah", 1, 114);
    const ayah = integer(args.ayah, "ayah", 1, 286);
    number = await QuranMushaf.pageForRef(surah, ayah);
    if (!number) throw new Error("No Mushaf page was found for this ayah.");
  }
  const data = await QuranMushaf.page(number);
  if (!data) throw new Error(`Mushaf page ${number} was not found.`);
  const ayahs = new Map();
  for (const word of data.lines
    .flatMap((line: { words: Word[] }) => line.words || [])
    .filter((word: Word) => !word.is_ayah_marker)) {
    const ref = `quran:${word.surah}:${word.ayah}`;
    if (!ayahs.has(ref))
      ayahs.set(ref, {
        reference: ref,
        surah: Number(word.surah),
        ayah: Number(word.ayah),
        first_word: null,
        last_word: null,
      });
    const item = ayahs.get(ref);
    if (Number.isInteger(Number(word.word)) && Number(word.word) > 0) {
      item.first_word =
        item.first_word === null
          ? Number(word.word)
          : Math.min(item.first_word, Number(word.word));
      item.last_word =
        item.last_word === null
          ? Number(word.word)
          : Math.max(item.last_word, Number(word.word));
    }
  }
  if (!ayahs.size)
    throw new Error("No Quran ayah mappings are available for this page.");
  const references = [...ayahs.values()];
  const surahs = [...new Set(references.map((item) => item.surah))];
  const ranges = surahs.map((surah) => {
    const values = references
      .filter((item) => item.surah === surah)
      .map((item) => item.ayah);
    return {
      surah,
      ayah_from: Math.min(...values),
      ayah_to: Math.max(...values),
    };
  });
  const all = await headings(surahs, baseUrl, args.response_profile);
  const overlapping = all.filter((item) =>
    ranges.some(
      (range) =>
        range.surah === item.surah &&
        range.ayah_from <= item.ayah_to &&
        range.ayah_to >= item.ayah_from,
    ),
  );
  return {
    page: number,
    url: `${baseUrl}/quran/page/${number}`,
    mushaf: {
      name: text(data.info.name),
      total_pages: Number(data.info.number_of_pages),
      lines_per_page: Number(data.info.lines_per_page),
    },
    previous_page: number > 1 ? number - 1 : null,
    next_page: number < Number(data.info.number_of_pages) ? number + 1 : null,
    ranges,
    ayahs: references,
    page_boundary_note:
      "Ayahs can span pages. first_word and last_word identify the words present here; ranges alone do not imply complete ayahs.",
    summary: {
      kind: "stored_heading_outline",
      text_english:
        overlapping
          .map((item) =>
            item.title_english
              ? `${item.reference}: ${item.title_english}`
              : null,
          )
          .filter(Boolean)
          .join("\n") || null,
      text_arabic:
        overlapping
          .map((item) =>
            item.title_arabic
              ? `${item.reference}: ${item.title_arabic}`
              : null,
          )
          .filter(Boolean)
          .join("\n") || null,
      note: "Overview assembled from stored passage/subsection headings, not a separately authored page summary or Quran text. Heading ranges and introductions can extend beyond this page.",
    },
    headings: overlapping,
  };
}
