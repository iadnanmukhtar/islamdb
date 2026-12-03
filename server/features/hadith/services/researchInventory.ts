import runtime from "../../../runtime.js";
type Fields = Record<string, unknown>;
interface Commentary extends Fields {
  sharh_book?: Fields; source_url?: string; text?: string; text_en?: string;
}
interface Link { internal_ref: string; label?: string }
export interface Metadata {
  grades?: Fields[]; narrators?: Fields[]; sharh?: Commentary[];
  takhrij?: Link[]; shawahid?: Link[]; similar?: Link[];
}
export const txt = (value: unknown) => value === undefined || value === null || value === '' ? null : String(value);
export function source(book: Fields = {}) {
  return { id: Number(book.id) || null, alias: txt(book.alias), title_arabic: txt(book.title || book.name), title_english: txt(book.title_en || book.name_en), author_arabic: txt(book.author), author_english: txt(book.author_en) };
}
export function sourceForEntry(entry: Commentary) {
  return source(entry.sharh_book || (runtime.books || []).find(book => Number(book.id) === Number(entry.bookId)) || {
    id: entry.bookId, alias: entry.commentary_alias, title: entry.commentary_name || entry.source_title || entry.title,
    title_en: entry.commentary_name_en || entry.title_en, author: entry.commentary_author || entry.author, author_en: entry.commentary_author_en || entry.author_en
  });
}
export const refPattern = /^[a-z0-9_-]+:[0-9]+(?:[.-][0-9]+)*[a-z]?$/;
function relatedReports(metadata?: Metadata | null) {
  return (['takhrij', 'shawahid', 'similar'] as const).flatMap(kind => (Array.isArray(metadata?.[kind]) ? metadata[kind]! : [])
    .filter(entry => refPattern.test(entry.internal_ref || ''))
    .map(entry => ({ reference: entry.internal_ref, relationship: kind, label: txt(entry.label) })));
}
export function inventory(metadata: Metadata | null | undefined, reference: unknown) {
  const entries = Array.isArray(metadata?.sharh) ? metadata.sharh : [];
  const works = new Set(entries.map(entry => sourceForEntry(entry).id || `${entry.source_id}:${entry.source_title}`));
  return {
    commentary_status: metadata ? (entries.length ? 'found' : 'searched_no_match') : 'unavailable',
    commentary_entry_count: entries.length, commentary_work_count: works.size,
    commentaries: entries.map(entry => ({ id: Number(entry.id) || null, source: sourceForEntry(entry), hadith_reference: reference })),
    related_reports: relatedReports(metadata),
    commentary_text_included: false,
    next_step: entries.length ? 'Use lookup_hadith_commentary with entry IDs, or lookup_hadith_detail with response_profile default/full. Search other works with search_hadith_commentary.' : 'Search other works with search_hadith_commentary; absent attached commentary does not establish that no scholarly explanation exists.'
  };
}
