import { commentaryChapter } from "../indexedPassages.js";
import {escapeHtml as escapeText} from "../../search/html.js";
import axios from "axios";
import { cachedReader } from "../../../http/readerCache.js";
import * as cheerio from "cheerio";
import ContentMarkdown from "../../notebook/services/ContentMarkdown.js";
import Surahs from "./Surahs.js";
import Utils from "../../reader/services/Utils.js";
import Books from "../../library/services/Books.js";
import PaymentConfig from "../../account/services/PaymentConfig.js";
import debugModule from "../../reader/services/Debug.js";
import runtime from "../../../runtime.js";

const debug = debugModule('hadithdb:Tafsir');

const DEFAULT_TAFSIR_ALIAS = 'mokhtasar';

type Row = Omit<import("mysql2").RowDataPacket, "constructor">;
type Work = Row;
interface Range {surah:number; startAyah:number; endAyah:number}
interface Ayah {surah:number; ayah:number}
interface Options {editMode?:boolean; includeEmpty?:boolean; bracketedFootnotes?:boolean; quranBackticks?:boolean; footnoteIdPrefix?:string; englishQuotationMarks?:boolean; markArabicOnlyBlocks?:boolean; includeZero?:boolean}
interface Footnote {label:string; lines:string[]}
type Translation = ReturnType<typeof localCommentaryLanguageMetadata> & {text?:string; footnotes?:string};
let md: ReturnType<typeof ContentMarkdown.create>, quranBacktickMd: typeof md;
function rendererFor(backticks: boolean | undefined) {
  if (!backticks) return md ||= ContentMarkdown.create({propheticSpeech:true});
  if (!quranBacktickMd) {
    quranBacktickMd = ContentMarkdown.create({propheticSpeech:true});
    Object.assign(quranBacktickMd.renderer.rules, {code_inline:renderQuranBacktickToken, code_block:renderQuranBacktickBlock, fence:renderQuranBacktickBlock});
  }
  return quranBacktickMd;
}

function visibleTafsirsSync(): Work[] {
  if (Array.isArray(runtime.tafsirCarouselBooks))
    return runtime.tafsirCarouselBooks;
  runtime.tafsirCarouselBooks = expandBilingualLocalCommentaries((runtime.commentaries || [])
    .filter(row => Number(row.hidden) === 0 && commentaryCatalogRoles(row).includes('tafsir'))
    .map(({ hidden, ...row }) => commentaryCatalogBook(row, 'tafsir')))
    .map(row => ({ ...row, slug: tafsirSlug(row.alias) }));
  return runtime.tafsirCarouselBooks;
}

async function visibleTafsirs() {
  return visibleTafsirsSync();
}

function visibleTranslationsSync() {
  return (runtime.commentaries || [])
    .filter(row => Number(row.hidden) === 0 && commentaryCatalogRoles(row).includes('trans'))
    .map(({ hidden, ...row }) => commentaryCatalogBook(row, 'trans'))
    .sort((a, b) => (Number(a.published_year) || Infinity) - (Number(b.published_year) || Infinity) || a.alias.localeCompare(b.alias));
}

async function visibleTranslations() {
  return visibleTranslationsSync();
}

function invalidateMemoryCaches(alias: string) {
  runtime.tafsirCarouselBooks = null;
  if (!alias || !(runtime.tafsirFirstPassages instanceof Map)) {
    runtime.tafsirFirstPassages = null;
    return;
  }
  const prefix = `${alias}:`;
  for (const key of runtime.tafsirFirstPassages.keys()) {
    if (key.startsWith(prefix))
      runtime.tafsirFirstPassages.delete(key);
  }
}

function commentaryType(row: Row) {
  return (row && row.type ? row.type : 'tafsir').toString();
}

function commentaryCatalogRoles(row: Row) {
  const storedType = commentaryType(row);
  const roles = new Set(storedType === 'trans' || storedType === 'tafsir' ? [storedType] : []);
  const properties = commentaryProperties(row && row.properties);
  const displayAs = properties.quran && Array.isArray(properties.quran.display_as)
    ? properties.quran.display_as
    : [];
  displayAs.forEach(role => {
    role = (role || '').toString().toLowerCase();
    if (role === 'translation')
      role = 'trans';
    if (role === 'trans' || role === 'tafsir')
      roles.add(role);
  });
  return Array.from(roles);
}

function commentaryProperties(value: unknown) {
  return Books.normalizeBookProperties(value) as {quran?:{display_as?:string[]; translation_extract?:string;translation_split?:string;translationBibliography?:{deathLabel?:string;note?:string}}};
}

function commentaryCatalogBook(row: Row, role: string): Work {
  const storedType = commentaryType(row);
  return {
    ...row,
    type: role,
    ...(role === 'trans' ? { translationDeathLabel: commentaryProperties(row.properties).quran?.translationBibliography?.deathLabel, translationPublicationNote: commentaryProperties(row.properties).quran?.translationBibliography?.note } : {}),
    ...(storedType !== role ? {
      storedType: storedType,
      ...(role === 'trans' ? { quranBookSlug: row.alias } : {})
    } : {})
  };
}

async function withFirstPassages(tafsirs: Work[]) {
  const cache = runtime.tafsirFirstPassages ||= new Map();
  await Promise.all((tafsirs || []).map(async function (tafsir) {
    const key = `${tafsir.alias}:${Number(tafsir.surah_dir) || 0}`;
    if (!cache.has(key))
      cache.set(key, firstPassage(tafsir));
    debug(`tafsir first passage lookup start alias=${tafsir.alias} source=${tafsir.source} key=${key}`);
    const first = await cache.get(key);
    debug(`tafsir first passage lookup done alias=${tafsir.alias} key=${key} passage=${first?.surah || 1}:${first?.ayah || 1}`);
    tafsir.firstSurah = first?.surah || 1;
    tafsir.firstAyah = first?.ayah || 1;
  }));
  return tafsirs;
}

function expandBilingualLocalCommentaries(rows: Row[]) {
  const expanded: Work[] = [];
  rows.forEach(row => {
    const languages = commentaryLanguages(row);
    if (row.source === 'local' && languages.length > 1) {
      ['en', 'ar'].concat(languages).filter((lang, index, values) => languages.includes(lang) && values.indexOf(lang) === index)
        .forEach(lang => expanded.push({ ...row, languages: row.languages || row.lang, lang: lang }));
      return;
    }
    expanded.push(row);
    if (row.source === 'local' && row.lang === 'en' && hasCommentaryLanguageFormat(row.format, 'ar'))
      expanded.push({ ...row, lang: 'ar' });
  });
  return expanded;
}

function hasCommentaryLanguageFormat(format: string, lang: string) {
  return (format || '').split(',').map(value => value.trim()).some(value => value.startsWith(`${lang}:`));
}

function commentaryLanguages(book: Work) {
  return Array.from(new Set(String((book && (book.languages || book.lang) || '')).toLowerCase().split('-')
    .map(value => value.trim())
    .filter(value => /^[a-z][a-z0-9]{1,15}$/.test(value))));
}

function uniqueCarouselTafsirs<W extends Work>(tafsirs: W[]) {
  const unique: W[] = [];
  const indexes = new Map();
  (Array.isArray(tafsirs) ? tafsirs : []).forEach(tafsir => {
    const alias = (tafsir && tafsir.alias || '').toString();
    if (!alias || !indexes.has(alias)) {
      indexes.set(alias, unique.length);
      unique.push(tafsir);
      return;
    }
    const index = indexes.get(alias);
    if (carouselLanguageRank(tafsir && tafsir.lang) < carouselLanguageRank(unique[index] && unique[index].lang))
      unique[index] = tafsir;
  });
  return unique.sort((a, b) => Number(!isDefaultTafsir(a)) - Number(!isDefaultTafsir(b)));
}

function catalogOrder<W extends Work>(books: W[]) {
  const year = (value:unknown) => Number(String(value || '').match(/\d+/)?.[0]) || 0;
  const name = (book:Work) => book.shortName_en || book.name_en || book.shortName || book.title || book.alias || '';
  return uniqueCarouselTafsirs(books).sort((a, b) => {
    const priority = Number(isDefaultTafsir(b)) - Number(isDefaultTafsir(a));
    const aDeath = year(a.death);
    const bDeath = year(b.death);
    return priority || (aDeath || Infinity) - (bDeath || Infinity)
      || (!aDeath && !bDeath && year(b.published_year) - year(a.published_year))
      || name(a).localeCompare(name(b));
  });
}

function englishHighlights<W extends Work>(orderedBooks: W[]) {
  return orderedBooks.filter(book => carouselLanguage(book) === 'en');
}


function isDefaultTafsir(book: Work) {
  return (book && book.alias || '').toString() === DEFAULT_TAFSIR_ALIAS;
}

function carouselLanguageRank(lang: string) {
  if (lang === 'en')
    return 0;
  if (lang === 'ar')
    return 1;
  return 2;
}

function isBilingualTafsir(book: Work) {
  if (!book || book.source !== 'local')
    return false;
  if (commentaryLanguages(book).length > 1)
    return true;
  return hasCommentaryLanguageFormat(book.format, 'en') && hasCommentaryLanguageFormat(book.format, 'ar');
}

function carouselLanguage(book: Work) {
  const languages = commentaryLanguages(book);
  const bilingual = isBilingualTafsir(book) || languages.includes('ar') && languages.includes('en');
  return book && book.lang === 'ar' && !bilingual ? 'ar' : 'en';
}

function commentaryRowHasLanguage(row: Row, lang: string) {
  if (lang === 'en')
    return Utils.trimToEmpty(row && (row.text_en || row.footnotes_en)) !== '';
  if (lang === 'ar')
    return Utils.trimToEmpty(row && (row.text || row.footnotes)) !== '';
  return false;
}

function commentaryRowHasBothLanguages(row: Row) {
  return commentaryRowHasLanguage(row, 'ar') && commentaryRowHasLanguage(row, 'en');
}

function commentaryRowGeneratedTranslationCodes(row: Row) {
  const seen = new Set<string>();
  Object.keys(row || {}).forEach(key => {
    const match = key.match(/^(?:text|footnote)_([a-z][a-z0-9]{1,15})$/);
    const code = normalizeTranslationLanguageCode(match?.[1] || "");
    if (!code || code === 'ar' || code === 'en' || seen.has(code))
      return;
    if (Utils.trimToEmpty(row[`text_${code}`]) || Utils.trimToEmpty(row[`footnote_${code}`]))
      seen.add(code);
  });
  return Array.from(seen).sort();
}

function localCommentaryAvailableTranslation(row: Row, preferredLang: string) {
  const codes: string[] = [];
  const seen = new Set();
  const add = (code:string) => {
    code = normalizeTranslationLanguageCode(code);
    if (!code || code === 'ar' || seen.has(code))
      return;
    seen.add(code);
    codes.push(code);
  };
  add(preferredLang);
  add('en');
  commentaryRowGeneratedTranslationCodes(row).forEach(add);
  for (const code of codes) {
    const fields = localCommentaryLanguageFields(row, code);
    if (Utils.trimToEmpty(fields.text) || Utils.trimToEmpty(fields.footnotes))
      return {
        ...localCommentaryLanguageMetadata(code),
        text: fields.text,
        footnotes: fields.footnotes
      };
  }
  return null;
}

function localCommentaryLanguageFields(row: Row, code: string) {
  code = normalizeTranslationLanguageCode(code);
  if (code === 'en') {
    return {
      text: row && row.text_en,
      footnotes: row && row.footnotes_en
    };
  }
  return {
    text: row && row[`text_${code}`],
    footnotes: row && row[`footnote_${code}`]
  };
}

function localCommentaryLanguageMetadata(code: string) {
  code = normalizeTranslationLanguageCode(code);
  const language = PaymentConfig.languageMetadata(code);
  return {
    code: code,
    dir: language?.dir === 'rtl' ? 'rtl' : 'ltr',
    fontClass: language?.fontClass || ''
  };
}

function normalizeTranslationLanguageCode(code: string) {
  code = Utils.trimToEmpty(code).toLowerCase();
  return /^[a-z][a-z0-9]{1,15}$/.test(code) ? code : '';
}

function tafsirSlug(alias: string) {
  return (alias || '').toString().replace(/^(?:(?:en|ar)-)?(?:tafsir-)?/, '');
}

async function resolveTafsir(ref: string, lang: string = "") {
  ref = (ref || '').toString();
  lang = normalizeLanguage(lang);
  const rows = await visibleTafsirs();
  const candidates = rows.filter(row => {
    return row.alias === ref || row.slug === ref || row.alias === `tafsir-${ref}` || row.alias === `en-tafsir-${ref}` || row.alias === `en-${ref}` || row.alias === `ar-${ref}`;
  });
  if (lang) {
    const languageMatch = candidates.find(row => row.lang === lang);
    if (languageMatch)
      return languageMatch;
  }
  return candidates[0] || null;
}

function normalizeLanguage(lang: string) {
  lang = (lang || '').toString();
  return lang === 'ar' || lang === 'en' ? lang : '';
}

async function tafsirEntries(book: Work, surah: number, ayah: number, options: Options = {}) {
  if (book.source === 'local')
    return localTafsirEntries(book, surah, ayah, options);
  return remoteTafsirEntries(book, surah, ayah);
}

async function localTranslationEntry(book: Work, surah: number, ayah: number, options: Options = {}) {
  if (!book || book.type !== 'trans' || book.source !== 'local')
    return null;
  const rows = await commentaryRows(book.alias, surah, ayah, ayah);
  const storedRow = rows.find(row => commentaryRowHasLanguage(row, 'en'));
  const row = splitTranslationRowByAyah(storedRow, book).find(entry => Number(entry.ayahFrom) === Number(ayah));
  if (!row)
    return null;
  const html = renderLocalCommentaryLanguage(row, false, 'en', book.alias);
  if (!html)
    return null;
  return {
    alias: book.alias,
    surah: row.surah,
    startAyah: row.ayahFrom,
    endAyah: row.ayahTo,
    html: html
  };
}

// Related ayahs can span the whole Quran. Fetch only rows overlapping the
// requested references, and keep just one bounded search in flight per list.


function splitTranslationRowByAyah(row: Row | undefined, book: Work): Row[] {
  if (!row)
    return [];
  if (book && book.storedType === 'tafsir')
    row = { ...row, text: '', footnotes: '' };
  const properties = commentaryProperties(book && book.properties);
  const quranProperties = properties.quran || {};
  if (quranProperties.translation_extract === 'first_paragraph') {
    const firstParagraph = Utils.emptyIfNull(row.text_en).toString().trim().split(/\n\s*\n+/)[0] || '';
    row = { ...row, text_en: firstParagraph, footnotes_en: '' };
  }
  const ayahFrom = Number(row.ayahFrom);
  const ayahTo = Number(row.ayahTo);
  const ayahCount = ayahTo - ayahFrom + 1;
  if (!Number.isInteger(ayahFrom) || !Number.isInteger(ayahTo) || ayahCount <= 1)
    return [row];
  let paragraphs = String(row.text_en || '').trim().split(/\n\s*\n+/).filter(Boolean);
  if (paragraphs.length !== ayahCount) {
    const splitMode = quranProperties.translation_split;
    if (splitMode !== 'paragraphs' || paragraphs.length < ayahCount)
      return [row];
    const leadingParagraphCount = paragraphs.length - ayahCount + 1;
    paragraphs = [paragraphs.slice(0, leadingParagraphCount).join('\n\n')].concat(paragraphs.slice(leadingParagraphCount));
  }
  return paragraphs.map((text, index) => ({
    ...row,
    ayahFrom: ayahFrom + index,
    ayahTo: ayahFrom + index,
    text_en: text
  }));
}

async function localTafsirEntries(book: Work, surah: number, ayah: number, options: Options = {}) {
  debug(`local tafsir entries start alias=${book.alias} ref=${surah}:${ayah} editMode=${!!options.editMode}`);
  const rows = await commentaryRows(book.alias, surah, ayah, ayah);
  debug(`local tafsir entries index rows=${rows.length} alias=${book.alias} ref=${surah}:${ayah}`);
  if (!rows.length && options.editMode)
    addMissingEditableCommentaryRows(rows, book, surah, ayah, ayah);
  const renderLang = isBilingualTafsir(book) ? '' : book.lang;
  return rows.map(row => {
    const rendered = renderLocalCommentaryResult(row, options.editMode, renderLang, book.alias);
    return {
      surah: row.surah,
      startAyah: row.ayahFrom,
      endAyah: row.ayahTo,
      lastmod: row.lastmod,
      bilingual: rendered.bilingual,
      html: rendered.html,
      contentTranslationLanguage: rendered.contentTranslationLanguage,
      arabicHtml: rendered.arabicHtml,
      translationHtml: rendered.translationHtml
    };
  }).filter(entry => options.includeEmpty || entry.html);
}

async function remoteTafsirEntries(book: Work, surah: number, ayah: number) {
  const t0 = Date.now();
  debug(`remote tafsir.app start alias=${book.alias} ref=${surah}:${ayah}`);
  let response;
  try {
    response = await axios.get('https://tafsir.app/get.php', {
      params: {
        src: Books.normalizeBookProperties(book.properties).source_alias || book.alias,
        s: surah,
        a: ayah,
        ver: 1
      },
      timeout: 10000
    });
  } catch (err) {
    debug.error(`remote tafsir.app failed alias=${book.alias} ref=${surah}:${ayah} elapsedMs=${Date.now() - t0}: ${err instanceof Error ? err.stack : String(err)}`);
    throw err;
  }
  const elapsedMs = Date.now() - t0;
  debug(`remote tafsir.app done alias=${book.alias} ref=${surah}:${ayah} status=${response.status} elapsedMs=${elapsedMs}`);
  debug.slow('tafsir.app', elapsedMs, `alias=${book.alias} ref=${surah}:${ayah} status=${response.status}`);
  const payload = response.data || {};
  const text = payload.data || '';
  if (!text)
    return [];
  const startAyah = Number(payload.ayahs_start || ayah);
  const count = Number(payload.count || 0);
  const format = book.format || 'txt';
  const html = format === 'html'
    ? markArabicOnlyBlocks(namespaceFootnoteIds(text, commentaryFootnoteIdPrefix(book.alias, startAyah)))
    : renderCommentaryText(text, '', format, {
      bracketedFootnotes: book.lang === 'ar',
      footnoteIdPrefix: commentaryFootnoteIdPrefix(book.alias, startAyah),
      quranBackticks: book.lang === 'en'
    });
  return [{
    surah: surah,
    startAyah: startAyah,
    endAyah: startAyah + count,
    html: html
  }].filter(entry => entry.html);
}

async function adjacentPassage(book: Work, entries: Range[], direction: number, currentRef: Ayah) {
  if ((!entries || entries.length < 1) && currentRef)
    entries = remoteFallbackEntriesFromQuran(currentRef);
  if (!entries || entries.length < 1)
    return null;
  const current = currentPassageRange(entries);
  if (!current)
    return null;
  if (book.source === 'local')
    return localAdjacentPassage(book, current, direction);
  return remoteAdjacentPassage(book, current, direction);
}

function currentPassageRange(entries: Range[]) {
  const sorted = entries
    .filter(entry => Number.isInteger(Number(entry.surah)) && Number.isInteger(Number(entry.startAyah)) && Number.isInteger(Number(entry.endAyah)))
    .map(entry => ({
      surah: Number(entry.surah),
      startAyah: Number(entry.startAyah),
      endAyah: Number(entry.endAyah)
    }))
    .sort((a, b) => a.surah - b.surah || a.startAyah - b.startAyah || a.endAyah - b.endAyah);
  if (!sorted.length)
    return null;
  return {
    surah: sorted[0].surah,
    startAyah: Math.min(...sorted.map(entry => entry.startAyah)),
    endAyah: Math.max(...sorted.map(entry => entry.endAyah))
  };
}

function invocationBoundary(entries: Range[], surah: number, ayah: number, direction: number, introductionHref: string | undefined, book: Work) {
  // The standard Quran wraparound must not override a book's descending
  // chapter order; its adjacent-passage lookup still advances ayahs normally.
  if (isReverseSurahOrder(book))
    return null;
  const current = currentPassageRange(entries) || {surah, startAyah:ayah,endAyah:ayah};
  if (direction < 0 && introductionHref && current.surah === 1 && current.startAyah === 0)
    return { href: introductionHref, title: 'Introduction' };
  if (direction < 0 && current.surah === 1 && current.startAyah === 1)
    return { surah: 1, ayah: 0, endAyah: 0 };
  const lastSurah = (runtime.surahs || []).find(item => Number(item.num) === 114);
  if (direction > 0 && introductionHref && lastSurah && current.surah === 114 && current.endAyah === Number(lastSurah.ayahs))
    return { href: introductionHref, title: 'Introduction' };
  if (direction > 0 && lastSurah && current.surah === 114 && current.endAyah === Number(lastSurah.ayahs))
    return { surah: 1, ayah: 0, endAyah: 0 };
  return null;
}

function remoteFallbackEntriesFromQuran(currentRef: Ayah) {
  const ayah = quranAyahFromMemory(currentRef);
  if (!ayah)
    return [];
  return [{
    surah: ayah.surah,
    startAyah: ayah.ayah,
    endAyah: ayah.ayah
  }];
}

async function firstPassage(book: Work) {
  if (!book)
    return null;
  if (book.source !== 'local')
    return { surah: isReverseSurahOrder(book) ? 114 : 1, ayah: 1 };
  const rows = await localFirstPassageRowsFromDb(book);
  const row = rows[0];
  if (!row && typeof runtime.query === 'function') {
    const dbRows = await localFirstPassageRowsFromDb(book);
    const dbRow = dbRows[0];
    if (dbRow)
      return {
        surah: Number(dbRow.surah),
        ayah: Number(dbRow.ayahFrom),
        endAyah: Number(dbRow.ayahTo)
      };
  }
  if (!row)
    return { surah: 1, ayah: 1 };
  return {
    surah: Number(row.surah),
    ayah: Number(row.ayahFrom),
    endAyah: Number(row.ayahTo)
  };
}


async function sitemapPassages(book: Work) {
  if (!book)
    return [];
  if (book.source !== 'local') {
    const first = await firstPassage(book);
    return first ? [first] : [];
  }
  const rows = await localSitemapPassageRowsFromDb(book);
  const seen = new Set();
  return rows.map(row => ({
    surah: Number(row.surah),
    ayah: Number(row.ayahFrom),
    endAyah: Number(row.ayahTo)
  })).filter(passage => {
    const key = `${passage.surah}:${passage.ayah}`;
    if (!Number.isInteger(passage.surah) || !Number.isInteger(passage.ayah) || seen.has(key))
      return false;
    seen.add(key);
    return true;
  });
}

async function localAdjacentPassage(book: Work, current: Range, direction: number) {
  // A crawl through a chapter reuses the same small set of ranges in both
  // directions. Keep the database's distinct tie-breaks for overlapping ranges.
  const passages = await commentaryChapter(book.id, current.surah);
  const wrap = direction < 0 && current.surah === 1 && current.startAyah === 0;
  if (!wrap) {
    let nearest: readonly [number, number] | undefined;
    for (const {first:start, last:end} of passages) {
      if (start < 1 || end < 1) continue;
      if (direction > 0 && start > current.endAyah &&
          (!nearest || start < nearest[0] || (start === nearest[0] && end < nearest[1]))) nearest = [start, end];
      if (direction < 0 && end < current.startAyah &&
          (!nearest || end > nearest[1] || (end === nearest[1] && start > nearest[0]))) nearest = [start, end];
    }
    if (nearest) return { surah: current.surah, ayah: nearest[0], endAyah: nearest[1] };
  }
  // Once the same chapter has no qualifying row, the target depends only
  // on the chapter, direction, and invocation wrap, even for sparse works.
  return cachedReader(["tafsir-boundary", book.alias, current.surah, direction, wrap], async () => {
    const [row] = await localAdjacentPassageRowsFromDb(book, current, direction);
    return row ? { surah: Number(row.surah), ayah: Number(row.ayahFrom), endAyah: Number(row.ayahTo) } : null;
  });
}

async function remoteAdjacentPassage(book: Work, current: Range, direction: number) {
  if (direction > 0) {
    const candidate = nextQuranAyah(book, current.surah, current.endAyah);
    if (!candidate)
      return null;
    const entries = await remoteTafsirEntries(book, candidate.surah, candidate.ayah);
    const next = currentPassageRange(entries);
    if (next && isNextPassage(book, next, current))
      return { surah: next.surah, ayah: next.startAyah, endAyah: next.endAyah };
    return { ...candidate, endAyah: candidate.ayah };
  }

  const wrapsBackwardFromInvocation = current.surah === 1 && current.startAyah === 0;
  let candidate = wrapsBackwardFromInvocation
    ? lastQuranAyah()
    : previousQuranAyah(book, current.surah, current.startAyah);
  while (candidate) {
    const entries = await remoteTafsirEntries(book, candidate.surah, candidate.ayah);
    const previous = currentPassageRange(entries);
    if (!previous)
      return { ...candidate, endAyah: candidate.ayah };
    if (wrapsBackwardFromInvocation)
      return { surah: previous.surah, ayah: previous.startAyah, endAyah: previous.endAyah };
    if (isPreviousPassage(book, previous, current))
      return { surah: previous.surah, ayah: previous.startAyah, endAyah: previous.endAyah };
    candidate = previousQuranAyah(book, previous.surah, previous.startAyah);
  }
  return null;
}

function lastQuranAyah() {
  const surah = quranSurah(114);
  return surah ? { surah: 114, ayah: Number(surah.ayahs) } : null;
}

function quranSurah(surahNum: number) {
  return Surahs.find(surahNum)
    || (runtime.surahs || []).find(item => Number(item.num) === Number(surahNum))
    || null;
}

function isNextPassage(book: Work, next: Range, current: Range) {
  if (next.surah === current.surah)
    return next.startAyah > current.endAyah;
  return isReverseSurahOrder(book)
    ? next.surah < current.surah
    : next.surah > current.surah;
}

function quranAyahFromMemory(ref: Ayah) {
  const surahNum = Number(ref && ref.surah);
  const ayahNum = Number(ref && ref.ayah);
  if (!Number.isInteger(surahNum) || !Number.isInteger(ayahNum) || ayahNum < (surahNum === 1 ? 0 : 1))
    return null;
  const surah = quranSurah(surahNum);
  if (!surah || ayahNum > Number(surah.ayahs))
    return null;
  return {
    surah: surahNum,
    ayah: ayahNum
  };
}

function nextQuranAyah(book: Work, surahNum: number, ayahNum: number) {
  const surah = Surahs.find(surahNum);
  if (!surah)
    return null;
  if (Number(ayahNum) < Number(surah.ayahs))
    return { surah: Number(surahNum), ayah: Number(ayahNum) + 1 };
  const nextSurahNum = Number(surahNum) + (isReverseSurahOrder(book) ? -1 : 1);
  const nextSurah = Surahs.find(nextSurahNum);
  return nextSurah ? { surah: Number(nextSurah.num), ayah: 1 } : null;
}

function previousQuranAyah(book: Work, surahNum: number, ayahNum: number) {
  if (Number(ayahNum) > 1)
    return { surah: Number(surahNum), ayah: Number(ayahNum) - 1 };
  const previousSurahNum = Number(surahNum) + (isReverseSurahOrder(book) ? 1 : -1);
  const previousSurah = Surahs.find(previousSurahNum);
  return previousSurah ? { surah: Number(previousSurah.num), ayah: Number(previousSurah.ayahs) } : null;
}

function isReverseSurahOrder(book: Work) {
  return Number(book && book.surah_dir) === 1;
}


function isPreviousPassage(book: Work, previous: Range, current: Range) {
  if (previous.surah === current.surah)
    return previous.endAyah < current.startAyah;
  return isReverseSurahOrder(book)
    ? previous.surah > current.surah
    : previous.surah < current.surah;
}

async function commentaryRows(src: string, surah: number, ayahFrom: number, ayahTo: number): Promise<Row[]> {
  const size = Math.min(1000, Math.max(1, ayahTo - ayahFrom + 21));
  const rows = await localCommentaryRowsFromDb(src, surah, ayahFrom, ayahTo, size);
  return rows.map(row => ({
    ...row,
    format: row.format,
    id: row.id,
    surah: Number(row.surah),
    ayahFrom: Number(row.ayahFrom),
    ayahTo: Number(row.ayahTo),
    text: row.text,
    text_en: row.text_en,
    footnotes: row.footnotes,
    footnotes_en: row.footnotes_en
  }));
}

async function localFirstPassageRowsFromDb(book: Work) {
  const alias = runtime.dbPool.escape(book.alias);
  const commentaryJoin = await Books.commentaryJoin('bc', 'hc');
  return runtime.query(`
    SELECT hc.surah, hc.ayahFrom, hc.ayahTo
    FROM ${commentaryJoin.from}
    ${commentaryJoin.join}
    WHERE bc.source='local'
      AND bc.hidden=0
      AND ${commentaryJoin.typePredicate}
      AND bc.alias=${alias}
      AND hc.ayahFrom>=1
      AND hc.ayahTo>=1
    ORDER BY hc.surah ${isReverseSurahOrder(book) ? 'DESC' : 'ASC'}, hc.ayahFrom ASC, hc.ayahTo ASC
    LIMIT 1`);
}


// Only local, visible catalog entries have trustworthy stored revision dates.
async function recentUpdatedPassages() {
  const books = (await visibleTafsirs()).filter(book => book.source === 'local');
  if (!books.length) return [];
  const byAlias = new Map(books.map(book => [book.alias, book]));
  const aliases = [...byAlias.keys()].map(alias => runtime.dbPool.escape(alias)).join(',');
  const commentaryJoin = await Books.commentaryJoin('bc', 'hc');
  const rows = await runtime.query(`
    SELECT bc.alias, hc.surah, hc.ayahFrom, hc.ayahTo, MAX(hc.lastmod) AS lastmod
    FROM ${commentaryJoin.from}
    ${commentaryJoin.join}
    WHERE bc.source='local' AND bc.hidden=0
      AND ${commentaryJoin.typePredicate} AND bc.alias IN (${aliases})
      AND hc.ayahFrom>=1 AND hc.ayahTo>=hc.ayahFrom
      AND hc.lastmod IS NOT NULL AND hc.lastmod<=CURRENT_TIMESTAMP()
      AND (TRIM(COALESCE(hc.text, ''))<>'' OR TRIM(COALESCE(hc.text_en, ''))<>'')
    GROUP BY bc.alias, hc.surah, hc.ayahFrom, hc.ayahTo
    ORDER BY lastmod DESC, bc.alias, hc.surah, hc.ayahFrom, hc.ayahTo LIMIT 1000`);
  return rows.filter(row => byAlias.has(row.alias)).map(row => ({
    path: passageUrl(byAlias.get(row.alias)!, row.surah, row.ayahFrom, row.ayahTo),
    lastmod: row.lastmod
  }));
}

async function localSitemapPassageRowsFromDb(book: Work) {
  const alias = runtime.dbPool.escape(book.alias);
  const commentaryJoin = await Books.commentaryJoin('bc', 'hc');
  return runtime.query(`
    SELECT hc.surah, hc.ayahFrom, hc.ayahTo
    FROM ${commentaryJoin.from}
    ${commentaryJoin.join}
    WHERE bc.source='local'
      AND bc.hidden=0
      AND ${commentaryJoin.typePredicate}
      AND bc.alias=${alias}
      AND hc.ayahFrom>=1
      AND hc.ayahTo>=1
      AND (TRIM(COALESCE(hc.text, ''))<>'' OR TRIM(COALESCE(hc.text_en, ''))<>'')
    ORDER BY hc.surah ${isReverseSurahOrder(book) ? 'DESC' : 'ASC'}, hc.ayahFrom ASC, hc.ayahTo ASC
    LIMIT 10000`);
}

async function localAdjacentPassageRowsFromDb(book: Work, current: Range, direction: number) {
  const alias = runtime.dbPool.escape(book.alias);
  const commentaryJoin = await Books.commentaryJoin('bc', 'hc');
  const reverseSurahs = isReverseSurahOrder(book);
  const surahOperator = direction > 0
    ? (reverseSurahs ? '<' : '>')
    : (reverseSurahs ? '>' : '<');
  const sameSurahClause = direction > 0
    ? `hc.ayahFrom>${Number(current.endAyah)}`
    : `hc.ayahTo<${Number(current.startAyah)}`;
  const orderBy = direction > 0
    ? `hc.surah ${reverseSurahs ? 'DESC' : 'ASC'}, hc.ayahFrom ASC, hc.ayahTo ASC`
    : `hc.surah ${reverseSurahs ? 'ASC' : 'DESC'}, hc.ayahTo DESC, hc.ayahFrom DESC`;
  const adjacencyClause = direction < 0 && Number(current.surah) === 1 && Number(current.startAyah) === 0
    ? '1=1'
    : `(
        (hc.surah=${Number(current.surah)} AND ${sameSurahClause})
        OR hc.surah${surahOperator}${Number(current.surah)}
      )`;
  return runtime.query(`
    SELECT hc.surah, hc.ayahFrom, hc.ayahTo
    FROM ${commentaryJoin.from}
    ${commentaryJoin.join}
    WHERE bc.source='local'
      AND bc.hidden=0
      AND ${commentaryJoin.typePredicate}
      AND bc.alias=${alias}
      AND hc.ayahFrom>=1
      AND hc.ayahTo>=1
      AND ${adjacencyClause}
    ORDER BY ${orderBy}
    LIMIT 1`);
}

async function localCommentaryRowsFromDb(src: string, surah: number, ayahFrom: number, ayahTo: number, size: number) {
  const alias = runtime.dbPool.escape(src);
  const commentaryJoin = await Books.commentaryJoin('bc', 'hc');
  return runtime.query(`
    SELECT
      hc.id,
      hc.lastmod,
      bc.format,
      hc.surah,
      hc.ayahFrom,
      hc.ayahTo,
      hc.text,
      hc.text_en,
      hc.footnotes,
      hc.footnotes_en
    FROM ${commentaryJoin.from}
    ${commentaryJoin.join}
    WHERE bc.source='local'
      AND bc.hidden=0
      AND ${commentaryJoin.typePredicate}
      AND bc.alias=${alias}
      AND hc.surah=${Number(surah)}
      AND hc.ayahFrom<=${Number(ayahTo)}
      AND hc.ayahTo>=${Number(ayahFrom)}
    ORDER BY hc.ayahFrom ASC, hc.ayahTo ASC
    LIMIT ${Number(size)}`);
}


function addMissingEditableCommentaryRows(rows: Row[], book: Work, surah: number, ayahFrom: number, ayahTo: number) {
  if (!book || book.source !== 'local')
    return;
  const coveredAyahs = new Set();
  rows.forEach(row => {
    for (let ayah = row.ayahFrom; ayah <= row.ayahTo; ayah++)
      coveredAyahs.add(ayah);
  });
  for (let ayah = ayahFrom; ayah <= ayahTo; ayah++) {
    if (coveredAyahs.has(ayah))
      continue;
    rows.push({
      format: book.format || 'md',
      id: newCommentaryId(book.alias, surah, ayah, ayah),
      surah: surah,
      ayahFrom: ayah,
      ayahTo: ayah,
      text: '',
      text_en: '',
      footnotes: '',
      footnotes_en: ''
    });
  }
  rows.sort((a, b) => a.ayahFrom - b.ayahFrom || a.ayahTo - b.ayahTo);
}

function newCommentaryId(src: string, surah: number, ayahFrom: number, ayahTo: number) {
  return ['new-commentary', src, surah, ayahFrom, ayahTo].join(',');
}

function renderLocalCommentaryResult(row: Row, editMode: boolean | undefined, lang: string, src: string) {
  if (editMode) {
    const arabicHtml = renderEditableCommentaryLanguage(row, 'ar', src);
    const translationHtml = renderEditableCommentaryLanguage(row, 'en', src);
    return {
      html: renderLocalCommentaryPair(arabicHtml, translationHtml, localCommentaryLanguageMetadata('en')),
      bilingual: true,
      contentTranslationLanguage: 'en',
      arabicHtml: arabicHtml,
      translationHtml: translationHtml
    };
  }
  lang = normalizeTranslationLanguageCode(lang);
  if (lang === 'en' && !commentaryRowHasBothLanguages(row)) {
    const html = renderLocalCommentaryLanguage(row, editMode, 'en', src);
    return {
      html: html,
      bilingual: false,
      contentTranslationLanguage: html ? 'en' : '',
      translationHtml: html
    };
  }
  const translation = localCommentaryAvailableTranslation(row, lang === 'ar' ? 'en' : lang || 'en');
  if (commentaryRowHasLanguage(row, 'ar') && translation) {
    const arabicHtml = renderLocalCommentaryArabicContent(row, editMode, src);
    const translationHtml = renderLocalCommentaryTranslationContent(row, editMode, translation, src);
    if (arabicHtml && translationHtml) {
      return {
        html: renderLocalCommentaryPair(arabicHtml, translationHtml, translation),
        bilingual: true,
        contentTranslationLanguage: translation.code,
        arabicHtml: arabicHtml,
        translationHtml: translationHtml
      };
    }
  }
  if (lang === 'ar') {
    const html = renderLocalCommentaryLanguage(row, editMode, 'ar', src);
    return {
      html: html,
      bilingual: false,
      contentTranslationLanguage: html ? 'en' : '',
      arabicHtml: html ? renderLocalCommentaryArabicContent(row, editMode, src) : ''
    };
  }
  const footnoteIdPrefix = commentaryFootnoteIdPrefix(src, row.id);
  const arabic = renderLocalCommentaryArabicContent(row, editMode, src);
  const english = editMode
    ? renderEditableCommentaryLanguage(row, 'en', src)
    : renderCommentaryText(row.text_en, row.footnotes_en, commentaryFormat(row.format, 'en'), { footnoteIdPrefix: footnoteIdPrefix, quranBackticks: true });
  if (arabic && english) {
    return {
      html: renderLocalCommentaryPair(arabic, english, localCommentaryLanguageMetadata('en')),
      bilingual: true,
      contentTranslationLanguage: 'en',
      arabicHtml: arabic,
      translationHtml: english
    };
  }
  const sections = [];
  if (arabic)
    sections.push(`<section class="content-markdown" lang="ar" dir="rtl">${arabic}</section>`);
  if (english)
    sections.push(`<section class="content-markdown" lang="en">${english}</section>`);
  return {
    html: sections.join('\n'),
    bilingual: false,
    contentTranslationLanguage: english ? 'en' : (arabic ? 'en' : ''),
    arabicHtml: arabic || '',
    translationHtml: english || ''
  };
}

function renderLocalCommentaryLanguage(row: Row, editMode: boolean | undefined, lang: string, src: string) {
  const content = editMode
    ? renderEditableCommentaryLanguage(row, lang, src)
    : renderCommentaryText(
      lang === 'en' ? row.text_en : row.text,
      lang === 'en' ? row.footnotes_en : row.footnotes,
      commentaryFormat(row.format, lang),
      { bracketedFootnotes: lang === 'ar', footnoteIdPrefix: commentaryFootnoteIdPrefix(src, row.id), quranBackticks: lang === 'en' }
    );
  if (!content)
    return '';
  if (lang === 'ar') {
    const translation = editMode ? renderCollapsedEditableTranslation(row, src) : '';
    return `<section class="content-markdown" lang="ar" dir="rtl">${content}</section>${translation}`;
  }
  return `<section class="content-markdown" lang="en">${content}</section>`;
}

function renderLocalCommentaryArabicContent(row: Row, editMode: boolean | undefined, src: string) {
  return editMode
    ? renderEditableCommentaryLanguage(row, 'ar', src)
    : renderCommentaryText(
      row.text,
      row.footnotes,
      commentaryFormat(row.format, 'ar'),
      { bracketedFootnotes: true, footnoteIdPrefix: commentaryFootnoteIdPrefix(src, row.id) }
    );
}

function renderLocalCommentaryTranslationContent(row: Row, editMode: boolean | undefined, translation: Translation, src: string) {
  if (!translation)
    return '';
  if (translation.code === 'en' && editMode)
    return renderEditableCommentaryLanguage(row, 'en', src);
  return renderCommentaryText(
    translation.text || "",
    translation.footnotes || "",
    commentaryFormat(row.format, 'en'),
    {
      footnoteIdPrefix: commentaryFootnoteIdPrefix(src, `${row.id}-${translation.code}`),
      quranBackticks: true,
      markArabicOnlyBlocks: translation.code === 'en'
    }
  );
}

function renderLocalCommentaryPair(arabicHtml: string, translationHtml: string, translation: Translation) {
  const lang = escapeHtml((translation && translation.code) || 'en');
  const dir = translation && translation.dir === 'rtl' ? 'rtl' : 'ltr';
  const fontClass = Utils.trimToEmpty(translation && translation.fontClass).replace(/[^A-Za-z0-9_-]+/g, ' ');
  const classes = ['col-md-6 col-sm-12', fontClass].filter(Boolean).join(' ');
  return `<div class="row quran-tafsir-local-pair"><section class="${escapeHtml(classes)}" lang="${lang}" dir="${dir}">${translationHtml}</section><section class="col-md-6 col-sm-12" lang="ar" dir="rtl">${arabicHtml}</section></div>`;
}

function renderCollapsedEditableTranslation(row: Row, src: string) {
  const english = renderEditableCommentaryLanguage(row, 'en', src);
  if (!english)
    return '';
  return `<details class="quran-tafsir-translation-editor" lang="en" dir="ltr"><summary>English translation</summary>${english}</details>`;
}

function renderEditableCommentaryLanguage(row: Row, lang: string, src: string) {
  const suffix = lang === 'en' ? '_en' : '';
  const format = commentaryFormat(row.format, lang);
  const text = row[`text${suffix}`];
  const footnotes = row[`footnotes${suffix}`];
  return [
    renderEditableCommentaryField(row.id, `text${suffix}`, text, format, lang, src, footnotes),
    renderEditableCommentaryField(row.id, `footnotes${suffix}`, footnotes, format, lang, src)
  ].join('\n');
}

function renderEditableCommentaryField(id: string | number, column: string, text: string, format: string, lang: string, src: string, previewFootnotes = '') {
  const value = text || '';
  const placeholder = commentaryFieldPlaceholder(column, lang);
  const escapedPlaceholder = escapeHtml(placeholder);
  const attrs = `class="_e content-markdown quran-tafsir-editor${format === 'md' ? '' : ' form-control'}" data-id="${id}" data-prop="commentary.${column}" data-edit-format="${format}" data-edit-lang="${lang}" data-placeholder="${escapedPlaceholder}"`;
  if (format === 'md' && column.startsWith('footnotes')) {
    const count = Array.from(value.matchAll(/^\[\^[^\]]+\]:/gm)).length;
    const label = lang === 'ar' ? `تحرير الحواشي (${count})` : `Edit footnotes (${count})`;
    return `<div ${attrs} data-markdown-source="${escapeHtml(value)}" data-markdown-empty-html="${escapedPlaceholder}"><span class="quran-tafsir-footnotes-edit-label">${escapeHtml(label)}</span></div>`;
  }
  if (format === 'md')
    return `<div ${attrs} data-markdown-source="${escapeHtml(value)}" data-markdown-empty-html="${escapedPlaceholder}">${renderCommentaryText(value, previewFootnotes, format, { bracketedFootnotes: lang === 'ar', footnoteIdPrefix: commentaryFootnoteIdPrefix(src, id), quranBackticks: lang === 'en' }) || escapedPlaceholder}</div>`;
  return `<textarea ${attrs} rows="12" placeholder="${escapedPlaceholder}">${escapeHtml(value)}</textarea>`;
}

function commentaryFieldPlaceholder(column: string, lang: string) {
  const isFootnotes = column.startsWith('footnotes');
  if (lang === 'ar')
    return isFootnotes ? 'أدخل حواشي التفسير' : 'أدخل نص التفسير';
  return isFootnotes ? 'Enter tafsir footnotes' : 'Enter tafsir text';
}

export function commentaryFormat(format: string, lang: string) {
  const formats = (format || 'md').split(',').map(value => value.trim()).filter(Boolean);
  const languageFormat = formats.find(value => value.startsWith(`${lang}:`));
  if (languageFormat)
    return languageFormat.slice(lang.length + 1);
  const defaultFormat = formats.find(value => !value.includes(':'));
  return defaultFormat || 'md';
}

function renderCommentaryText(text: string, footnotes: string, format: string, options: Options = {}) {
  if (!text)
    return '';
  const renderedFootnotes = format === 'md' ? prepareMarkdownFootnotesForRendering(footnotes) : footnotes;
  let content = inlineFootnoteLinksToMarkdown([text, renderedFootnotes].filter(Boolean).map(stripPageMarkers).join('\n\n'));
  if (options.englishQuotationMarks)
    content = content.replace(/[«﴿]/g, '"').replace(/[»﴾]/g, '"');
  if (options.bracketedFootnotes)
    content = bracketedFootnotesToMarkdown(content);
  if (format === 'html')
    return maybeMarkArabicOnlyBlocks(namespaceFootnoteIds(content, options.footnoteIdPrefix), options);
  const renderer = rendererFor(options.quranBackticks);
  const html = ContentMarkdown.finish(renderer.render(content), content);
  return maybeMarkArabicOnlyBlocks(namespaceFootnoteIds(html, options.footnoteIdPrefix), options);
}

function inlineFootnoteLinksToMarkdown(text: string) {
  const link = String.raw`\[[^\]\n]+\]\([^\s)]+(?:\s+["'][^"'\n]*["'])?\)`;
  const linkedInlineFootnote = new RegExp(String.raw`\[\^((?:${link})(?:\s*[;,؛،]\s*${link})*)\]`, 'g');
  return Utils.emptyIfNull(text).toString().replace(linkedInlineFootnote, '^[$1]');
}


function prepareMarkdownFootnotesForRendering(footnotes: string) {
  let inDefinition = false;
  return String(footnotes || '').replace(/\r\n?/g, '\n').split('\n').map(line => {
    if (/^\[\^[^\]\n]+\]:/.test(line)) {
      inDefinition = true;
      return line;
    }
    if (!inDefinition || !line || /^(?: {4}|\t)/.test(line))
      return line;
    return `    ${line}`;
  }).join('\n');
}

function maybeMarkArabicOnlyBlocks(html: string, options: Options) {
  if (options && options.markArabicOnlyBlocks === false)
    return html;
  return markArabicOnlyBlocks(html);
}

function stripPageMarkers(text: string) {
  if (!text)
    return text;
  return text.toString()
    .replace(/\\?\(p\\?-[0-9\u0660-\u0669\u06F0-\u06F9]+\\?\)/gu, '')
    .replace(/<p[^>]*class=["']page-num["'][^>]*>\s*صفحة\s+[0-9\u0660-\u0669\u06F0-\u06F9]+\s*<\/p>/giu, '')
    .replace(/(?:^|\n)[ \t]*صفحة\s+[0-9\u0660-\u0669\u06F0-\u06F9]+[ \t]*(?=\n|$)/gu, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function renderQuranBacktickToken(tokens: import("markdown-it/lib/token.mjs").default[], idx: number) {
  return quranBacktickSpan(tokens[idx].content);
}

function renderQuranBacktickBlock(tokens: import("markdown-it/lib/token.mjs").default[], idx: number) {
  const content = (tokens[idx].content || '').replace(/\n+$/g, '');
  if (!content)
    return '';
  return `<p>${content.split(/\n+/).map(quranBacktickSpan).join('<br>')}</p>\n`;
}

function quranBacktickSpan(text: string) {
  return `<span class="quran-tafsir-backtick quran-hafs" lang="ar" dir="rtl">${rendererFor(false).utils.escapeHtml(text)}</span>`;
}

function bracketedFootnotesToMarkdown(content: string) {
  const notes: string[] = [];
  const text = (content || '').replace(/(?:\\\[|\[)(?:\\\[|\[)([\s\S]*?)(?:\\\]|\])(?:\\\]|\])/g, function (match, note) {
    note = note.trim();
    if (!note)
      return '';
    notes.push(note);
    return `[^${notes.length}]`;
  });
  if (!notes.length)
    return text;
  return [
    text.trimEnd(),
    notes.map((note, index) => `[^${index + 1}]: ${markdownFootnoteDefinition(note)}`).join('\n')
  ].join('\n\n');
}

function markdownFootnoteDefinition(note: string) {
  return note.replace(/\r\n?/g, '\n').split('\n').map((line, index) => {
    return index === 0 ? line : `    ${line}`;
  }).join('\n');
}

function commentaryFootnoteIdPrefix(alias: string, id: string | number) {
  const source = [alias, id].filter(Boolean).join('-');
  return `tafsir-${source}`.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

function namespaceFootnoteIds(html: string, prefix?: string) {
  if (!prefix)
    return html;
  const $ = cheerio.load(html, null, false);
  const namespaceId = (id:string) => {
    if (!id || id.startsWith(`${prefix}-`))
      return id;
    return `${prefix}-${id}`;
  };
  $('[id^="fn"]').each(function () {
    const element = $(this);
    element.attr('id', namespaceId(element.attr('id') || ''));
  });
  $('a[href^="#fn"]').each(function () {
    const element = $(this);
    const href = element.attr('href') || '';
    element.attr('href', `#${namespaceId(href.slice(1))}`);
  });
  return $.html();
}

function markArabicOnlyBlocks(html: string) {
  const $ = cheerio.load(html, null, false);
  $('p, li, blockquote, h1, h2, h3, h4, h5, h6').each(function () {
    const element = $(this);
    const text = element.text();
    if (/\p{Script=Arabic}/u.test(text) && !/[A-Za-z]/.test(text))
      element.addClass('quran-tafsir-arabic-only').attr({ lang: 'ar', dir: 'rtl' });
  });
  return $.html();
}

const escapeHtml = (value:unknown) => escapeText(String(value || ''));

function sourceLabel(source: string) {
  return source === 'local' ? 'Local' : 'Remote';
}

function languageLabel(lang: string) {
  return lang === 'ar' ? 'Arabic' : 'English';
}

function rawShortName(book: Work, lang = 'en') {
  const fallback = book?.shortName_en || book?.shortName || book?.name_en || book?.title || book?.alias || 'Tafsir';
  return lang === 'ar'
    ? (book?.shortName || book?.shortName_en || book?.title || book?.name_en || book?.alias || fallback)
    : fallback;
}

function displayShortName(book: Work, lang = 'en') {
  const value = rawShortName(book, lang);
  if (lang === 'ar') {
    if (/^التفسير(?:\s|$)/u.test(value))
      return value.replace(/^التفسير/u, 'تفسير');
    if (/^تفسير(?:\s|$)/u.test(value))
      return value;
    return `تفسير ${value}`;
  }
  if (/^tafs[īi]r\b/i.test(value))
    return value;
  return `Tafsir ${value}`;
}

function passageUrl(book: Work, surah = 1, startAyah = 1, endAyah = startAyah) {
  const slug = book.slug || tafsirSlug(book.alias);
  const range = Number(endAyah) > Number(startAyah) ? `${Number(startAyah)}-${Number(endAyah)}` : `${Number(startAyah)}`;
  return `/quran/tafsir/${encodeURIComponent(slug)}/quran:${Number(surah)}:${range}`;
}


function renumberMarkdownFootnotes(text: string, footnotes: string) {
  text = Utils.emptyIfNull(text).toString().replace(/\r\n?/g, '\n');
  footnotes = Utils.emptyIfNull(footnotes).toString().replace(/\r\n?/g, '\n');
  const embedded = splitEmbeddedMarkdownFootnotes(text);
  const definitions = embedded.hasDefinitions ? embedded.definitions : markdownFootnoteDefinitions(footnotes);
  const textBody = embedded.hasDefinitions ? embedded.text : text;
  let referenceNumber = 0;
  const renumberedText = textBody.replace(/(?<!\\)\[\^([^\[\]\n]+)\]/g, function (marker, label) {
    return `[^${++referenceNumber}]`;
  });
  const renumberedFootnotes = definitions.map((definition, index) => {
    return [`[^${index + 1}]:${definition.lines[0] ? ` ${definition.lines[0]}` : ''}`, ...definition.lines.slice(1)].join('\n').trimEnd();
  }).join('\n');
  if (embedded.hasDefinitions) {
    return {
      text: [renumberedText.trimEnd(), renumberedFootnotes].filter(Boolean).join('\n\n'),
      footnotes: ''
    };
  }
  return { text: renumberedText, footnotes: renumberedFootnotes };
}

function splitEmbeddedMarkdownFootnotes(text: string) {
  const definitions: Footnote[] = [];
  const body = [];
  let definition: Footnote | null = null;
  for (const line of text.split('\n')) {
    const match = /^\[\^([^\[\]\n]+)\]:[ \t]?(.*)$/.exec(line);
    if (match) {
      definition = { label: match[1].trim(), lines: [match[2]] };
      definitions.push(definition);
    } else if (definition !== null && (!line.trim() || /^[ \t]+/.test(line))) {
      definition.lines.push(line);
    } else {
      definition = null;
      body.push(line);
    }
  }
  for (const item of definitions)
    item.lines = item.lines.slice(0, lastNonemptyLine(item.lines) + 1);
  return {
    definitions,
    hasDefinitions: definitions.length > 0,
    text: body.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  };
}

function markdownFootnoteDefinitions(footnotes: string) {
  const definitions: Footnote[] = [];
  let definition: Footnote | null = null;
  for (const line of footnotes.split('\n')) {
    const match = /^\[\^([^\[\]\n]+)\]:[ \t]?(.*)$/.exec(line);
    if (match) {
      definition = { label: match[1].trim(), lines: [match[2]] };
      definitions.push(definition);
    } else if (definition !== null) {
      definition.lines.push(line);
    }
  }
  for (const item of definitions)
    item.lines = item.lines.slice(0, lastNonemptyLine(item.lines) + 1);
  return definitions;
}

function lastNonemptyLine(lines: string[]) {
  for (let index = lines.length - 1; index >= 0; index--) {
    if (lines[index].trim())
      return index;
  }
  return 0;
}

export default {
  carouselLanguage,
  commentaryCatalogRoles,
  commentaryLanguages,
  passageUrl,
  adjacentPassage,
  invocationBoundary,
  invalidateMemoryCaches,
  displayShortName,
  languageLabel,
  rawShortName,
  renumberMarkdownFootnotes,
  renderCommentaryText,
  renderLocalCommentaryLanguage,
  resolveTafsir,
  localTranslationEntry,
  sitemapPassages,
  recentUpdatedPassages,
  sourceLabel,
  splitTranslationRowByAyah,
  stripPageMarkers,
  tafsirEntries,
  tafsirSlug,
  catalogOrder,
  englishHighlights,
  visibleTafsirsSync,
  visibleTafsirs,
  visibleTranslationsSync,
  visibleTranslations,
  withFirstPassages
};
