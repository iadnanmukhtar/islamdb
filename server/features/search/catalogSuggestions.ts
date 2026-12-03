
import Arabic from "../reader/services/Arabic.js";
import Books from "../library/services/Books.js";

import QuranMushaf from "../quran/services/QuranMushaf.js";
import Utils from "../reader/services/Utils.js";
import Surahs from "../quran/services/Surahs.js";
import Tafsir from "../quran/services/Tafsir.js";

import BookGroups from "../library/services/BookGroups.js";

import runtime from "../../runtime.js";

import type { Surah } from "../quran/services/Surahs.js";
import { escapeHtml } from "./html.js";
import type { Suggestion } from "./searchService.js";

type Lang = "ar" | "en";
type CatalogRow = (typeof runtime.books)[number];
interface CatalogOptions {
	generalSearch: boolean;
	tafsirAliases: string[];
	excludeQuranAndTafsir?: boolean;
}

export function truncateQuery(qs: string) {
	qs = (qs || '').toString().trim();
	if (qs.length > 1024)
		qs = qs.substring(0, 1024);
	return qs;
}

export function catalogSuggestions(qs: string, filters: string[], options: CatalogOptions) {
	const selectedFilters = normalizeBookFilters(filters);
	const suggestionLang: Lang = Arabic.isArabic(qs) ? 'ar' : 'en';
	var generated = quranAutocompleteSuggestions(qs, suggestionLang, selectedFilters, options)
		.concat(quranSurahAutocompleteSuggestions(qs, suggestionLang, selectedFilters, options))
		.concat(bookReferenceAutocompleteSuggestions(qs, suggestionLang, selectedFilters, options))
		.concat(tafsirAutocompleteSuggestions(qs, suggestionLang, selectedFilters, options))
		.concat(translationAutocompleteSuggestions(qs, suggestionLang, selectedFilters, options))
		.concat(bookAutocompleteSuggestions(qs, suggestionLang, selectedFilters, options));
	return isSharhSearch(selectedFilters) ? [] : dedupeAutocompleteSuggestions(generated);
}

export async function withQuranMushafPages(suggestions: Suggestion[]) {
	return Promise.all((suggestions || []).map(async function (suggestion) {
		var ref = Utils.trimToEmpty(suggestion && suggestion.ref);
		var match = ref.match(/^quran:(\d+):(\d+)(?:-\d+)?$/);
		if (!suggestion || !suggestion.is_quran || !match)
			return suggestion;
		var page = await QuranMushaf.pageForRef(Number(match[1]), Number(match[2]));
		if (!Number.isInteger(page))
			return suggestion;
		return Object.assign({}, suggestion, { mushaf_page: page });
	}));
}

export function isExpressionQuery(qs: string) {
	return (qs || '').toString().trim().charAt(0) === '=';
}

function hadithContentFilters(filters: string[]) {
	const selected = normalizeBookFilters(filters);
	if (!selected.some(filter => ['hadith', 'sharh', 'toc'].includes(filter) || isSharhBookAlias(filter)))
		return ['hadith', 'sharh', ...selected];
	return selected;
}

export function generalContentFilters(filters: string[]): string[] {
	const selected = normalizeBookFilters(filters);
	if (!selected.length) return ['hadith', 'sharh', 'sirah', 'quran', 'commentaries', 'blog', 'community'];
	const articleSources = selected.filter(filter => ['blog', 'community'].includes(filter));
	if (articleSources.length) {
		const librarySources = selected.filter(filter => !articleSources.includes(filter));
		return librarySources.length ? [...generalContentFilters(librarySources), ...articleSources] : articleSources;
	}
	if (selected.some(isSirahBookAlias) && !selected.includes('sirah')) return ['sirah', ...selected];
	if (selected.some(filter => ['hadith', 'sharh', 'sirah', 'quran', 'commentaries', 'translations', 'toc', 'blog', 'community'].includes(filter) || isSharhBookAlias(filter))) return selected;
	return hadithContentFilters(selected);
}

function quranAutocompleteSuggestions(qs: string, lang: Lang, selectedFilters: string[], options: CatalogOptions): Suggestion[] {
	if (options.generalSearch && !selectedFilters.includes('quran')) return [];
	if (options.excludeQuranAndTafsir)
		return [];
	if (!allowsQuranSuggestions(selectedFilters))
		return [];
	var normalizedQuery = Arabic.toLatinDigits(qs).trim();
	var reference = normalizedQuery.match(/^(.+?)[\s:]+(\d+)(?:\s*-\s*(\d+))?$/u);
	if (reference) {
		var surah = Surahs.find(reference[1]);
		var ayahFrom = parseInt(reference[2], 10);
		var ayahTo = reference[3] ? parseInt(reference[3], 10) : ayahFrom;
		if (!surah || ayahFrom < 1 || ayahTo < ayahFrom || ayahTo > surah.ayahs)
			return [];
		return [formatQuranReferenceSuggestion(surah, ayahFrom, ayahTo, lang)];
	}
	return [];
}

function quranSurahAutocompleteSuggestions(qs: string, lang: Lang, selectedFilters: string[], options: CatalogOptions): Suggestion[] {
	if (options.generalSearch && !selectedFilters.includes('quran')) return [];
	if (options.excludeQuranAndTafsir)
		return [];
	if (!allowsQuranSuggestions(selectedFilters))
		return [];
	return inMemorySurahMatches(qs, lang)
		.slice(0, 3)
		.map(surah => formatQuranSurahSuggestion(surah, lang));
}

function allowsQuranSuggestions(selectedFilters: string[]) {
	if (selectedFilters && isSharhSearch(selectedFilters)) return false;
	if (!selectedFilters || selectedFilters.length < 1)
		return true;
	var bookFilters = expandBookFilters(selectedFilters.filter(filter => filter !== 'hadith' && filter !== 'toc' && filter !== 'commentaries' && filter !== 'translations' && filter !== 'sharh' && !isSharhBookAlias(filter)));
	if (bookFilters.length > 0)
		return bookFilters.indexOf('quran') >= 0;
	return selectedFilters.indexOf('commentaries') < 0 && selectedFilters.indexOf('translations') < 0;
}

function bookReferenceAutocompleteSuggestions(qs: string, lang: Lang, selectedFilters: string[], options: CatalogOptions): Suggestion[] {
	if (options.generalSearch) {
		if (!selectedFilters.includes('hadith') && !selectedFilters.includes('sirah')) return [];
		selectedFilters = selectedFilters.filter(filter => !['quran', 'commentaries', 'translations'].includes(filter));
		options = { ...options, excludeQuranAndTafsir: true };
	}
	var reference = Books.findReference(qs, runtime.books);
	if (!reference || !isVisibleBook(reference.book))
		return [];
	if (options.excludeQuranAndTafsir && reference.book.alias === 'quran')
		return [];
	if (!allowsBookReferenceSuggestion(reference.book.alias, selectedFilters))
		return [];
	var titleEn = Utils.trimToEmpty(reference.book.name_en || reference.book.shortName_en || reference.book.alias);
	var titleAr = Utils.trimToEmpty(reference.book.title || reference.book.shortName || reference.book.alias);
	var title = lang === 'ar' ? titleAr : titleEn;
	return [{
		label: `${title} ${lang === 'ar' ? Arabic.toArabicDigits(reference.num) : reference.num}`,
		value: reference.ref,
		url: `/${reference.ref}`,
		ref: reference.ref,
		type: 'Hadith',
		is_reference: true,
		is_quran: false,
		lang: lang,
		metadata_en: `${reference.ref} - ${titleEn}`,
		metadata_ar: titleAr,
		fragment: escapeHtml(`${title} ${lang === 'ar' ? Arabic.toArabicDigits(reference.num) : reference.num}`)
	}];
}

function allowsBookReferenceSuggestion(bookAlias: string, selectedFilters: string[]) {
	if (selectedFilters?.includes('hadith') && !selectedFilters.includes('sirah') && isSirahBookAlias(bookAlias)) return false;
	if (selectedFilters?.includes('sirah') && !selectedFilters.includes('hadith') && !isSirahBookAlias(bookAlias)) return false;
	if (!selectedFilters || selectedFilters.length < 1)
		return true;
	if (selectedFilters.indexOf('commentaries') >= 0 || selectedFilters.indexOf('translations') >= 0 || selectedFilters.indexOf('toc') >= 0)
		return false;
	var bookFilters = expandBookFilters(selectedFilters);
	return bookFilters.length < 1 || bookFilters.indexOf(bookAlias) >= 0;
}

function isVisibleBook(book: CatalogRow) {
	if (!book)
		return false;
	if (book.alias === 'quran')
		return true;
	return Number(book.hidden) !== 1;
}

function bookAutocompleteSuggestions(qs: string, lang: Lang, selectedFilters: string[], options: CatalogOptions): Suggestion[] {
	if (options.generalSearch) {
		if (!selectedFilters.includes('hadith') && !selectedFilters.includes('sirah')) return [];
		selectedFilters = selectedFilters.filter(filter => !['quran', 'commentaries', 'translations'].includes(filter));
		options = { ...options, excludeQuranAndTafsir: true };
	}
	if (!Array.isArray(runtime.books))
		return [];
	return runtime.books
		.filter(book => isVisibleBook(book))
		.filter(book => !(options.excludeQuranAndTafsir && book.alias === 'quran'))
		.filter(book => allowsBookAutocompleteSuggestion(book.alias, selectedFilters) && autocompleteNameMatches(book, qs, lang))
		.slice(0, 3)
		.map(book => formatBookAutocompleteSuggestion(book, lang));
}

function tafsirAutocompleteSuggestions(qs: string, lang: Lang, selectedFilters: string[], options: CatalogOptions): Suggestion[] {
	if (options.generalSearch && !selectedFilters.includes('commentaries')) return [];
	if (options.excludeQuranAndTafsir)
		return [];
	if (!allowsTafsirAutocompleteSuggestion(selectedFilters))
		return [];
	var tafsirAliases = options.tafsirAliases;
	return cachedTafsirsForAutocomplete()
		.filter(tafsir => !tafsirAliases.length || tafsirAliases.indexOf(tafsir.alias) >= 0)
		.filter(tafsir => autocompleteNameMatches(tafsir, qs, lang))
		.slice(0, 3)
		.map(tafsir => commentarySuggestion(tafsir, lang, "Tafsir"));
}

function translationAutocompleteSuggestions(qs: string, lang: Lang, selectedFilters: string[], options: CatalogOptions): Suggestion[] {
	if (options.generalSearch && !selectedFilters.includes('quran') && !selectedFilters.includes('translations') && !options.tafsirAliases.length) return [];
	if (options.excludeQuranAndTafsir)
		return [];
	if (!allowsTranslationAutocompleteSuggestion(selectedFilters) && !options.tafsirAliases.length)
		return [];
	var tafsirAliases = options.tafsirAliases;
	return cachedTranslationsForAutocomplete()
		.filter(translation => !tafsirAliases.length || tafsirAliases.indexOf(translation.alias) >= 0)
		.filter(translation => autocompleteNameMatches(translation, qs, lang))
		.slice(0, 3)
		.map(translation => commentarySuggestion(translation, lang, "Translation"));
}

function cachedTafsirsForAutocomplete(): CatalogRow[] {
	var rows = Tafsir.visibleTafsirsSync();
	if (rows.length > 0)
		return rows;
	return cachedCommentaryBooksForAutocomplete('tafsir').map(row => ({
		...row,
		slug: row.slug || Tafsir.tafsirSlug(row.alias)
	}));
}

function cachedTranslationsForAutocomplete(): CatalogRow[] {
	var rows = Tafsir.visibleTranslationsSync();
	if (rows.length > 0)
		return rows;
	return cachedCommentaryBooksForAutocomplete('trans');
}

function cachedCommentaryBooksForAutocomplete(type: string) {
	var source = Array.isArray(runtime.bookCatalog) && runtime.bookCatalog.length > 0 ? runtime.bookCatalog : runtime.books;
	if (!Array.isArray(source))
		return [];
	return source.filter(function (book) {
		return Number(book.hidden) === 0 && Utils.trimToEmpty(book.type || book.book_model || book.book_type) === type;
	});
}

function autocompleteNameMatches(data: CatalogRow, query: string, lang: Lang) {
	var queryTokens = autocompleteQueryTokenSets(query, lang);
	if (queryTokens.length < 1)
		return false;
	var aliases = autocompleteSearchAliases(data, lang);
	return queryTokens.some(tokens => autocompleteTokensMatchAliases(tokens, aliases, lang));
}

function autocompleteNameNormalize(value: string, lang: Lang) {
	value = Utils.trimToEmpty(value);
	if (lang === 'ar')
		return Arabic.normalize(Arabic.removeArabicDiacritics(value), false).replace(/[^\p{L}\d]+/gu, ' ').trim();
	return Arabic.removeLatinDiacritics(value)
		.replace(/[ʿʾ'’`]/g, '')
		.replace(/[^a-z0-9]+/gi, ' ')
		.toLowerCase()
		.trim();
}

function autocompleteQueryTokenSets(query: string, lang: Lang) {
	var tokens = autocompleteSearchTokens(query, lang);
	if (tokens.length < 1)
		return [];
	var sets = [tokens];
	var withoutTafsir = removeTafsirSearchTokens(tokens, lang);
	if (withoutTafsir.length > 0 && withoutTafsir.length !== tokens.length)
		sets.push(withoutTafsir);
	return sets;
}

function removeTafsirSearchTokens(tokens: string[], lang: Lang) {
	var tafsirTokens = lang === 'ar'
		? new Set(['تفسير', 'التفسير'])
		: new Set(['tafsir']);
	return tokens.filter(token => !tafsirTokens.has(token));
}

function autocompleteSearchAliases(data: CatalogRow, lang: Lang) {
	var aliases = Books.searchAliases(data, lang);
	if (lang === 'ar') {
		aliases = aliases.concat([
			data.book_author || data.author,
			data.book_author_en || data.author_en
		]);
	} else {
		aliases = aliases.concat([
			data.book_author_en || data.author_en,
			data.book_author || data.author
		]);
	}
	return uniqueStrings(aliases);
}

function autocompleteTokensMatchAliases(tokens: string[], aliases: string[], lang: Lang) {
	var normalizedAliases = aliases.map(alias => autocompleteNameNormalize(alias, lang)).filter(Boolean);
	var aliasTokens = normalizedAliases.flatMap(alias => alias.split(/\s+/).filter(Boolean));
	var joinedAliases = normalizedAliases.join(' ');
	return tokens.every(function (token) {
		if (!token)
			return true;
		if (joinedAliases.includes(token))
			return true;
		if (token.length < 2)
			return aliasTokens.some(aliasToken => aliasToken === token);
		return aliasTokens.some(aliasToken => aliasToken.includes(token) || (aliasToken.length >= 3 && token.includes(aliasToken)));
	});
}

function autocompleteSearchTokens(query: string, lang: Lang) {
	return autocompleteNameNormalize(query, lang).split(/\s+/).filter(Boolean);
}

function inMemorySurahMatches(query: string, lang: Lang) {
	var tokens = autocompleteSearchTokens(query, lang);
	if (tokens.length < 1)
		return [];
	const exactSurah = Surahs.find(query);
	var matches = Surahs.surahs.filter(function (surah) {
		var aliases = Surahs.searchAliases(surah, lang).concat(lang === 'ar' ? Surahs.searchAliases(surah, 'en') : Surahs.searchAliases(surah, 'ar'));
		return autocompleteTokensMatchAliases(tokens, aliases, lang);
	});
	if (!exactSurah)
		return matches;
	return [exactSurah].concat(matches.filter(surah => surah.num !== exactSurah.num));
}

function uniqueStrings(values: unknown[]) {
	return Array.from(new Set((values || []).filter((value): value is string => typeof value === 'string' && value.trim() !== '')));
}

function allowsTafsirAutocompleteSuggestion(selectedFilters: string[]) {
	if (selectedFilters && isSharhSearch(selectedFilters)) return false;
	if (!selectedFilters || selectedFilters.length < 1)
		return true;
	if (selectedFilters.indexOf('commentaries') >= 0)
		return true;
	return false;
}

function allowsTranslationAutocompleteSuggestion(selectedFilters: string[]) {
	if (selectedFilters && isSharhSearch(selectedFilters)) return false;
	if (!selectedFilters || selectedFilters.length < 1)
		return true;
	return selectedFilters.indexOf('quran') >= 0 || selectedFilters.indexOf('translations') >= 0;
}

function allowsBookAutocompleteSuggestion(bookAlias: string, selectedFilters: string[]) {
	if (selectedFilters?.includes('hadith') && !selectedFilters.includes('sirah') && isSirahBookAlias(bookAlias)) return false;
	if (selectedFilters?.includes('sirah') && !selectedFilters.includes('hadith') && !isSirahBookAlias(bookAlias)) return false;
	if (selectedFilters && isSharhSearch(selectedFilters)) return false;
	if (!selectedFilters || selectedFilters.length < 1)
		return true;
	if (selectedFilters.indexOf('commentaries') >= 0 || selectedFilters.indexOf('translations') >= 0)
		return false;
	var bookFilters = expandBookFilters(selectedFilters.filter(filter => filter !== 'toc'));
	return bookFilters.length < 1 || bookFilters.indexOf(bookAlias) >= 0;
}

function formatQuranReferenceSuggestion(surah: Surah, ayahFrom: number, ayahTo: number, lang: Lang) {
	var range = `${ayahFrom}${ayahTo > ayahFrom ? `-${ayahTo}` : ''}`;
	var ref = `${surah.num}:${range}`;
	var titleEn = `Sūrat ${surah.name_en} ${ref}`;
	var titleAr = `سُورَة ${surah.name_ar} ${Arabic.toArabicDigits(ref)}`;
	return {
		label: lang === 'ar' ? titleAr : titleEn,
		value: lang === 'ar' ? titleAr : titleEn,
		url: `/quran:${ref}`,
		ref: `quran:${ref}`,
		type: 'Ayah',
		is_quran: true,
		lang: lang,
		title_en: titleEn,
		title_ar: titleAr,
		metadata_en: `quran:${ref} - Surah ${surah.name_en}`,
		metadata_ar: `سورة ${surah.name_ar}`,
		fragment: escapeHtml(lang === 'ar' ? titleAr : titleEn)
	};
}

function formatQuranSurahSuggestion(surah: Surah, lang: Lang) {
	var titleEn = `Sūrat ${surah.name_en}`;
	var titleAr = `سُورَة ${surah.name_ar}`;
	var title = lang === 'ar' ? titleAr : titleEn;
	var ref = `quran:${surah.num}:1`;
	
	return {
		label: title,
		value: title,
		url: `/quran/${surah.num}`,
		ref: ref,
		alias: ref,
		type: 'Surah',
		is_quran: true,
		lang: lang,
		surah_name_en: surah.name_en,
		surah_name_ar: surah.name_ar,
		ayah_count: surah.ayahs,
		revelation_en: surah.revelation_en || "Makki",
		revelation_ar: surah.revelation_ar || "مكية",
		title_en: titleEn,
		title_ar: titleAr,
		metadata_en: `${ref} - ${titleEn}`,
		metadata_ar: titleAr,
		fragment: escapeHtml(title)
	};
}

function dedupeAutocompleteSuggestions(suggestions: Suggestion[]): Suggestion[] {
	var seen = new Set();
	return suggestions.filter(function (suggestion) {
		var key = suggestion?.url;
		if (!key || seen.has(key))
			return false;
		seen.add(key);
		return true;
	});
}

function formatBookAutocompleteSuggestion(doc: CatalogRow, lang: Lang) {
	var bookAlias = doc.book_alias || doc.alias;
	var book: CatalogRow = findLoadedBook(bookAlias) || {};
	var shortNameEn = Utils.trimToEmpty(doc.book_name_en || doc.name_en || book.name_en || doc.book_shortName_en || doc.shortName_en || book.shortName_en || bookAlias);
	var shortNameAr = Utils.trimToEmpty(doc.book_name || doc.title || book.title || doc.book_shortName || doc.shortName || book.shortName || bookAlias);
	var aliasAr = Utils.trimToEmpty(doc.book_shortName || doc.shortName || book.shortName || shortNameAr);
	var isLoadedBookDoc = Utils.trimToEmpty(doc.alias) === bookAlias && !doc.book_alias;
	var fullNameEn = Utils.trimToEmpty(doc.book_title_en || book.title_en || (isLoadedBookDoc ? doc.title_en : '')) || extractBookFullName(doc.book_description || doc.description || book.description, 'en');
	var fullNameAr = Utils.trimToEmpty(doc.book_title || book.title || (isLoadedBookDoc ? doc.title : '')) || extractBookFullName(doc.book_description || doc.description || book.description, 'ar');
	if (book.type === 'sharh') {
		shortNameAr = Utils.trimToEmpty(book.shortName || book.name || book.title || book.alias);
		fullNameAr = Utils.trimToEmpty(book.title || book.name);
		aliasAr = shortNameAr;
		shortNameEn = Utils.trimToEmpty(book.shortName_en || book.name_en || book.alias);
		fullNameEn = Utils.trimToEmpty(book.title_en || book.name_en);
	}
	var nameEn = Utils.trimToEmpty(fullNameEn || shortNameEn);
	var nameAr = Utils.trimToEmpty(fullNameAr || shortNameAr);
	var authorEn = Utils.trimToEmpty(doc.book_author_en || doc.author_en || doc.book_author || doc.author);
	var authorAr = Utils.trimToEmpty(doc.book_author || doc.author);
	var death = doc.book_author_death || doc.author_death || doc.death;
	var chapterCount = firstPositiveInteger(doc.book_chapter_count, doc.chapter_count, doc.chapters_count, doc.numChapters, doc.chapterCount, book.chapter_count, book.chapters_count, book.numChapters, book.chapterCount);
	var hadithCount = firstPositiveInteger(doc.book_hadith_count, doc.hadith_count, doc.hadiths_count, doc.numHadiths, doc.hadithCount, book.hadith_count, book.hadiths_count, book.numHadiths, book.hadithCount);
	var title = lang === 'ar' ? shortNameAr : shortNameEn;
	var metadata = bookSuggestionMetadata({
		lang,
		shortNameEn,
		nameEn,
		authorEn,
		shortNameAr,
		nameAr,
		authorAr,
		death
	});
	return {
		label: title,
		value: title,
		url: `/${bookAlias}`,
		ref: bookAlias,
		alias: bookAlias,
		type: 'Book',
		is_quran: bookAlias === 'quran',
		lang: lang,
		title_en: shortNameEn,
		title_ar: shortNameAr,
		shortName_en: shortNameEn,
		shortName: shortNameAr,
		alias_ar: aliasAr,
		fullName_en: fullNameEn,
		fullName: fullNameAr,
		name_en: nameEn,
		name: nameAr,
		author_en: authorEn,
		author: authorAr,
		death: death,
		chapter_count: chapterCount,
		hadith_count: hadithCount,
		metadata_en: metadata.en,
		metadata_ar: metadata.ar,
		metadata_lines: metadata.lines,
		fragment: escapeHtml(title)
	};
}

function findLoadedBook(alias: string) {
	if (!Array.isArray(runtime.books))
		return null;
	return runtime.books.find(book => book.alias === alias) || null;
}

function extractBookFullName(description: string, lang: Lang) {
	description = Utils.trimToEmpty(description);
	if (!description)
		return '';
	var match = description.match(/Full name:\s*\*([^*]+)\*\s*(?:\(([^)]+)\))?/iu);
	if (!match)
		return '';
	return Utils.trimToEmpty(lang === 'ar' ? match[2] : match[1]);
}

function firstPositiveInteger(...values: unknown[]) {
	for (var value of values) {
		var num = parseInt(String(value), 10);
		if (Number.isInteger(num) && num > 0)
			return num;
	}
	return null;
}

function commentarySuggestion(book: CatalogRow, lang: Lang, type: "Tafsir" | "Translation") {
	const tafsir = type === "Tafsir";
	const alias = tafsir ? book.slug || Tafsir.tafsirSlug(book.alias) : book.alias;
	const shortNameEn = tafsir ? Tafsir.displayShortName(book, "en") : Utils.trimToEmpty(book.shortName_en || book.name_en || book.alias);
	const shortNameAr = tafsir ? Tafsir.displayShortName(book, "ar") : Utils.trimToEmpty(book.shortName || book.title || shortNameEn);
	const nameEn = Utils.trimToEmpty(book.name_en || shortNameEn);
	const nameAr = Utils.trimToEmpty(book.title || shortNameAr);
	const authorEn = Utils.trimToEmpty(book.author_en);
	const authorAr = Utils.trimToEmpty(book.author || book.author_en);
	const title = lang === "ar" ? shortNameAr : shortNameEn;
	const metadata = bookSuggestionMetadata({ lang, shortNameEn, nameEn, authorEn, shortNameAr, nameAr, authorAr, death: book.death });
	return {
		label: title, value: title,
		url: `/quran/${tafsir ? "tafsir/" : ""}${encodeURIComponent(alias)}`,
		ref: `${tafsir ? "tafsir" : "translation"}:${alias}`, alias, type,
		is_quran: true, lang, title_en: shortNameEn, title_ar: shortNameAr,
		shortName_en: shortNameEn, shortName: shortNameAr, name_en: nameEn, name: nameAr,
		author_en: authorEn, author: authorAr, death: book.death,
		metadata_en: metadata.en, metadata_ar: metadata.ar, metadata_lines: metadata.lines,
		fragment: escapeHtml(title)
	};
}

function bookSuggestionMetadata(data: CatalogRow) {
	var deathEn = deathLabel(data.death, 'en');
	var deathAr = deathLabel(data.death, 'ar');
	var authorEn = [data.authorEn, deathEn].filter(Boolean).join(' ');
	var authorArLang = Arabic.isArabic(data.authorAr) ? 'ar' : 'en';
	var authorArDeath = authorArLang === 'ar' ? deathAr : deathEn;
	var authorAr = [data.authorAr, authorArDeath].filter(Boolean).join(' ');
	var bilingual = [data.shortNameEn, authorEn].filter(Boolean).join(' | ');
	if (data.lang === 'ar') {
		var arLines = [
			{ text: data.nameAr, lang: 'ar' },
			{ text: authorAr, lang: authorArLang },
			{ text: bilingual, lang: 'en' }
		].filter(line => line.text);
		return {
			ar: [data.nameAr, authorAr].filter(Boolean).join(' - '),
			en: bilingual,
			lines: arLines
		};
	}
	var enLines = [
		{ text: data.nameEn, lang: 'en' },
		{ text: authorEn, lang: 'en' }
	].filter(line => line.text);
	return {
		ar: data.nameAr,
		en: [data.nameEn, authorEn].filter(Boolean).join(' - '),
		lines: enLines
	};
}

function deathLabel(death: string | number, lang: Lang) {
	death = parseInt(String(death), 10);
	if (!Number.isInteger(death) || death <= 0)
		return '';
	return lang === 'ar'
		? `(ت ${Arabic.toArabicDigits(death)} هـ)`
		: `(d. ${death} AH)`;
}

function selectedSharhBooks(filters: string[]) {
	return (runtime.books || []).filter(book => book.type === 'sharh' && (filters || []).includes(book.alias));
}

function isSharhBookAlias(alias: string) {
	return selectedSharhBooks([alias]).length > 0;
}

function isSharhSearch(filters: string[]) {
	return !(filters || []).some(filter => ['hadith', 'sirah', 'quran', 'commentaries', 'translations'].includes(filter)) && ((filters || []).includes('sharh') || selectedSharhBooks(filters).length > 0);
}

function isSirahBookAlias(alias: string) {
	return (runtime.books || []).some(book => isHistoryBook(book) && book.alias === alias);
}

function isHistoryBook(book: CatalogRow) {
	return !!book && ['sirah', 'history'].includes(book.type);
}

function normalizeBookFilters(b: string[]) {
	if (!b)
		return [];
	
	return Array.from(new Set(b.map(normalizeBookFilter).filter(Boolean)));
}

function normalizeBookFilter(filter: string) {
	filter = Utils.trimToEmpty(filter);
	if (filter === 'tafsir')
		return 'commentaries';
	if (filter === 'translation')
		return 'translations';
	return filter;
}

function expandBookFilters(filters: string[]): string[] {
	var expanded: string[] = [];
	for (var i = 0; i < filters.length; i++) {
		var filter = filters[i];
		if (filter === 'hadith' || filter === 'sharh' || filter === 'sirah' || filter === 'translations' || isSharhBookAlias(filter)) continue;
		expanded.push(...BookGroups.expand([filter], 'hadith'));
	}
	return Array.from(new Set(expanded));
}

