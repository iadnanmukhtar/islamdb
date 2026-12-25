import { surahIntroduction } from "../surahIntroductions.js";
import { riwayat } from "../../../../shared/riwayat.js";
import { qiraat, qiraatWord } from "../qiraat.js";
import { listSections, passage, page } from "../navigation.js";

const string = { type: 'string' };
const number = { type: 'integer' };
const nullableString = { type: ['string', 'null'] };
const nullableNumber = { type: ['integer', 'null'] };
const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const array = (items: Record<string, unknown>) => ({ type: 'array', items });
const headingSchema = object({
  key: string, level: { type: 'integer', enum: [2, 3] }, surah: number, section: number, subsection: nullableNumber,
  title_arabic: nullableString, title_english: nullableString,
  introduction_arabic: nullableString, introduction_english: nullableString,
  introduction_scope: string, truncated: { type: 'boolean' },
  ayah_from: number, ayah_to: number, reference: string, url: string
});
const profile = { type: 'string', enum: ['compact', 'default', 'full'], default: 'default', description: 'Per-heading introduction limits: compact 1000 characters per language, default 6000, full all stored text. Titles and ranges are always preserved.' };
const surahInput = { type: 'integer', minimum: 1, maximum: 114, description: 'Surah number in Quran order.' };
const ayahInputs = { surah: surahInput, ayah: { type: 'integer', minimum: 1, maximum: 286 } };
const introSearch = {
  query: string, results: array(object({ surah: number, title: string, excerpt: string, url: string }))
};
const introArticle = {
  surah: number, url: string, title_arabic: nullableString, title_english: nullableString,
  revelation: string, revelation_order: number, ayahs: number, words: number,
  introduction_arabic: nullableString, introduction_english: nullableString
};
const DEFINITIONS = [
  {
    name: 'lookup_quran_surah_introduction', title: 'Search or read surah introductions',
    description: 'Supply query to search all 114 surah introductions by title or Arabic and available English text. Supply surah instead to read its editorial Markdown and metadata. Use the same input with next_offset until null. A language returns null when absent or exhausted. For Quran verses use search_quran.',
    inputSchema: { type: 'object', properties: {
      surah: surahInput,
      query: { type: 'string', minLength: 1, maxLength: 300 },
      limit: { type: 'integer', minimum: 1, maximum: 20000, description: 'Search results (default 10, maximum 25) or characters per language (default 6000, maximum 20000).' },
      offset: { type: 'integer', minimum: 0, default: 0 }
    }, oneOf: [
      { required: ['query'], properties: { limit: { maximum: 25 }, offset: { maximum: 113 } }, not: { required: ['surah'] } },
      { required: ['surah'], not: { required: ['query'] } }
    ], additionalProperties: false },
    outputProperties: { ...introSearch, ...introArticle, offset: number, next_offset: nullableNumber },
    outputVariants: [introSearch, introArticle].map(fields => [...Object.keys(fields), 'offset', 'next_offset']),
    handler: surahIntroduction
  },
  {
    name: 'lookup_quran_qiraat_word', title: 'Look up word pronunciation and riwayah audio',
    description: 'Look up Qiraat pronunciation differences for one word by selecting one of the 20 riwayat to compare with Hafs. Returns the marked pronunciation rule and matching NQuran ayah audio in playback order when available. Use lookup_quran_qiraat for the full ayah and additional Arabic rules.',
    inputSchema: { type: 'object', properties: {
      ...ayahInputs,
      word: { type: 'integer', minimum: 1, description: 'One-based word position in the Hafs ayah.' },
      riwayah: { type: 'string', enum: riwayat.map(([, alias]) => alias) }
    }, required: ['surah', 'ayah', 'word', 'riwayah'], additionalProperties: false },
    outputProperties: {
      ref: string, alias: string, narrator: string, reader: string, hafs: string, reading: nullableString,
      status: { type: 'string', enum: ['baseline', 'different', 'no_marked_difference', 'unavailable'] },
      rule: nullableString, explanation: nullableString, url: string, playback: string,
      audio: { anyOf: [object({ source: string, scope: string, start: number, end: number, urls: array(string) }), { type: 'null' }] }
    }, handler: qiraatWord
  },
  {
    name: 'lookup_quran_qiraat', title: 'Compare Quran readings',
    description: 'Compare Qiraat differences across 20 riwayat for one ayah. Returns Arabic recitation rules with source links and word changes by riwayah relative to Hafs. Edited Markdown replaces original sections. Null differences indicate unavailable coverage. Use lookup_quran_qiraat_word for a specific word and riwayah audio.',
    inputSchema: { type: 'object', properties: {
      ...ayahInputs
    }, required: ['surah', 'ayah'], additionalProperties: false },
    outputProperties: {
      reference: string, url: string, baseline: string, coverage: string,
      rules: array(object({ position: number, word: string, source: nullableString, markdown: nullableString,
        sections: array(object({ label: string, lines: array(string) })) })),
      comparisons: array(object({ alias: string, narrator: string, reader: string,
        differences: { anyOf: [array(object({ ref: string, hafs: string, reading: string, rule: nullableString })), { type: 'null' }] } }))
    }, handler: qiraat
  },
  {
    name: 'lookup_quran_page', title: 'Look up Quran page',
    description: 'Get a Mushaf page by page number, or find the first page containing a surah and ayah. Returns edition information, ayah/word boundaries, all overlapping passage and subsection headings, stored introductions, and a page overview assembled from those headings. The overview is not a separately authored summary or Quran text. Ayahs and passages may continue across pages.',
    inputSchema: { type: 'object', properties: {
      page: { type: 'integer', minimum: 1, maximum: 604, description: 'Printed Mushaf page number. Supply either page or a surah and ayah pair.' }, surah: surahInput,
      ayah: { type: 'integer', minimum: 1, maximum: 286, description: 'Ayah within the selected surah whose first Mushaf page should be returned.' }, response_profile: profile
    }, oneOf: [{ required: ['page'], not: { anyOf: [{ required: ['surah'] }, { required: ['ayah'] }] } },
      { required: ['surah', 'ayah'], not: { required: ['page'] } }], additionalProperties: false },
    outputProperties: {
      page: number, url: string,
      mushaf: object({ name: nullableString, total_pages: number, lines_per_page: number }),
      previous_page: nullableNumber, next_page: nullableNumber,
      ranges: array(object({ surah: number, ayah_from: number, ayah_to: number })),
      ayahs: array(object({ reference: string, surah: number, ayah: number, first_word: nullableNumber, last_word: nullableNumber })),
      page_boundary_note: string,
      summary: object({ kind: { type: 'string', enum: ['stored_heading_outline'] }, text_english: nullableString, text_arabic: nullableString, note: string }),
      headings: array(headingSchema)
    }, handler: page
  },
  {
    name: 'list_quran_sections', title: 'List Quran sections',
    description: 'List a surah’s passage (level 2) and subsection (level 3) headings in hierarchy order, with exact section identities, Arabic/English titles, stored introductions, ayah ranges, and URLs. These editorial headings and introductions are distinct from Quran text. Follow next_offset for more results.',
    inputSchema: { type: 'object', properties: {
      surah: surahInput, limit: { type: 'integer', minimum: 1, maximum: 100, default: 25, description: 'Maximum number of headings to return.' },
      offset: { type: 'integer', minimum: 0, maximum: 10000, default: 0, description: 'Zero-based start position. Use next_offset from the preceding page.' }, response_profile: profile
    }, required: ['surah'], additionalProperties: false },
    outputProperties: { surah: number, url: string, total: number, offset: number, has_more: { type: 'boolean' }, next_offset: nullableNumber, headings: array(headingSchema) },
    handler: listSections
  },
  {
    name: 'lookup_quran_passage', title: 'Look up Quran passage',
    description: 'Get an exact Quran passage by surah and section number, optionally subsection; or find the passage containing a surah and ayah. Returns stored bilingual headings/introductions, exact ayah ranges, parent/subsection relationships, and Mushaf links. A section number is an editorial passage identifier, not an ayah number. Use list_quran_sections to discover section IDs.',
    inputSchema: { type: 'object', properties: {
      surah: surahInput, section: { type: 'integer', minimum: 1, maximum: 1000, description: 'Passage number within the surah from list_quran_sections.' },
      subsection: { type: 'integer', minimum: 1, maximum: 1000, description: 'Child heading number within the specified section.' },
      ayah: { type: 'integer', minimum: 0, maximum: 286, description: 'Ayah 0 is valid only in surah 1.' }, response_profile: profile
    }, required: ['surah'], oneOf: [
      { required: ['section'], not: { required: ['ayah'] } },
      { required: ['ayah'], not: { anyOf: [{ required: ['section'] }, { required: ['subsection'] }] } }
    ], additionalProperties: false },
    outputProperties: { passage: headingSchema, parent: { anyOf: [headingSchema, { type: 'null' }] }, subsections: array(headingSchema), first_page: nullableNumber, last_page: nullableNumber, mushaf_url: nullableString },
    handler: passage
  }
];

export default { listSections, passage, page, DEFINITIONS };
