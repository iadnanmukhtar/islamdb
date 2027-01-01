import { canonicalModel } from "../library/canonicalModel.js";
import { visibleTranslation } from "../quran/translationAccess.js";
import mushafBooks from "../quran/services/QuranMushafBooks.js";
import { bookPath } from "../../../shared/book-path.js";
import BookAliases from "../library/services/BookAliases.js";

import Arabic from "../reader/services/Arabic.js";
import Books from "../library/services/Books.js";

import QuranMushaf from "../quran/services/QuranMushaf.js";
import Utils from "../reader/services/Utils.js";
import Surahs from "../quran/services/Surahs.js";
import { irabAliases } from "../quran/irab.js";
import Tafsir from "../quran/services/Tafsir.js";

import divisions from "../quran/services/QuranTocSubdivisions.js";

import runtime from "../../runtime.js";

import type { Surah } from "../quran/services/Surahs.js";
import { escapeHtml } from "./html.js";
import type { Suggestion } from "./searchService.js";

export const catalogResponseVersion = "catalog-references-v16-canonical";
export const searchRevision = () => catalogResponseVersion + "-" + canonicalModel().revision;

type Lang = "ar" | "en";
type CatalogRow = (typeof runtime.books)[number];
type Scope = ReturnType<typeof catalogScope>;

export function truncateQuery(qs: string) {
	qs = (qs || '').toString().trim();
	if (qs.length > 1024)
		qs = qs.substring(0, 1024);
	return qs;
}

export async function catalogSuggestions(query: string, allowed: Scope): Promise<Suggestion[]> {
	const lang = Arabic.isArabic(query) ? "ar" : "en";
	const text = Arabic.toLatinDigits(query).trim();
	const quran = allowed("quran", "quran");
	if (quran) {
		const target = text.replace(/^qur['’]?an[\s:]+/i, "");
		const division = target.match(/^(page|juz|siparah?|manzil)[\s:]+(\d+)$/i);
		if (division) return divisionSuggestions(division[1].toLowerCase(), Number(division[2]));

		const reference = target.match(/^(.+?)[\s:]+(\d+)(?:\s*-\s*(\d+))?$/u);
		if (reference) {
			const named = reference[1].match(/^(.+?)[\s:]+(\d+)$/u);
			const surah = Surahs.find(named ? named[1] : reference[1]);
			if (surah) {
				const from = Number(reference[2]);
				const to = Number(reference[3] ?? from);
				if ((named && Number(named[2]) !== surah.num) || from < 1 || to < from || to > surah.ayahs)
					return [];
				return [formatQuranReferenceSuggestion(surah, from, to, lang)];
			}
		}
	}
	const books = bookReferenceAutocompleteSuggestions(text, lang, allowed);
	if (books.length) return books;
	const suggestions: Suggestion[] = quran ? inMemorySurahMatches(query, lang)
		.slice(0, 3).map(surah => formatQuranSurahSuggestion(surah, lang)) : [];
	return suggestions.concat(quran ? mushafSuggestions(query, lang) : [], bookSuggestions(query, allowed));
}

export function mushafSuggestions(query: string, lang: Lang): Suggestion[] {
  const key = lookupKey(query, lang);
  if (key.length < 2 || key === "عن" || key === "an") return [];
  const tokens = autocompleteSearchTokens(query, lang).map(token => lookupKey(token, lang));
  return mushafBooks.catalog().flatMap(book => {
    const extra = mushafBooks.searchNames(book.reading)?.[lang] ?? "";
    const title = lang === "ar" ? book.name : book.name_en + " " + book.alias;
    const words = title + extra;
    if (key.length === 2 && !autocompleteSearchTokens(words, lang).some(word => lookupKey(word, lang).startsWith(key))) return [];
    const name = lookupKey(words, lang);
    if (!name.includes(key) && !tokens.every(token => name.includes(token))) return [];
    return [{ type: "Mushaf", label: book.name_en + " " + book.name,
      metadata_en: "Quran · Mushaf", url: book.href }];
  });
}

async function divisionSuggestions(kind: string, num: number): Promise<Suggestion[]> {
	if (!Number.isSafeInteger(num) || num < 1) return [];
	if (kind === "page") {
		if (num > (Number((await QuranMushaf.info())?.number_of_pages) || 604)) return [];
		return [{type: "Page", label: "Page " + num, url: "/quran/page/" + num, is_quran: true, mushaf_page: num}];
	}
	const manzil = kind === "manzil";
	if (num > (manzil ? 7 : 30)) return [];
	const rows = await (manzil ? divisions.manzilRows() : divisions.juzRows());
	const division = rows.find(row => Number(row.num) === num);
	const start = division?.start;
	if (!start) return [];
	const type = manzil ? "Manzil" : "Juz";
	const ref = "quran:" + start;
	return [{type, label: manzil ? division.title_en : type + " " + num, ref, url: "/" + ref, is_quran: true}];
}

export async function withQuranMushafPages(suggestions: Suggestion[]) {
	return Promise.all((suggestions || []).map(async function (suggestion) {
		if (suggestion.type === "Page" && suggestion.mushaf_page) {
			const page = suggestion.mushaf_page;
			for (const [ref, span] of await QuranMushaf.referenceMappings()) {
				if (span.first === page) return {...suggestion, ref: "quran:" + ref};
			}
		}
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

function bookReferenceAutocompleteSuggestions(qs: string, lang: Lang, allowed: Scope): Suggestion[] {
	const reference = Books.findReference(qs, runtime.books);
	if (!reference || Number(reference.book.hidden) ||
		!["hadith", "sirah"].includes(reference.book.type) ||
		!allowed(reference.book.alias, reference.book.type)) return [];
	// A digit after a variant letter can be an import artifact. Only suggest
	// such a number when the index confirms an actual placement.
	if (reference.book.type === "hadith" && /\d[a-z]+\d/.test(reference.num)) return [];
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

export function catalogScope(filters: Record<string, unknown>, books: string[], commentaries: string[]) {
  const catalog = runtime.books;
  const selectedAliases = new Set([...books, ...commentaries]);
  const specificTypes = new Set(
    catalog
      .filter((b) => b.alias !== b.type && selectedAliases.has(b.alias))
      .map((b) => (b.type === "trans" ? "translations" : b.type)),
  );
  function allowed(alias: string, type: string) {
    if (irabAliases.has(alias) || !visibleTranslation(alias)) return false;
    if (
      (filters.book && filters.book !== alias) ||
      (filters.corpus && filters.corpus !== type)
    )
      return false;
    if (!books.length && !commentaries.length) return true;
    const source = type === "translation" ? "translations" : type;
    return (
      books.includes(alias) ||
      commentaries.includes(alias) ||
      (books.includes(source) && !specificTypes.has(source))
    );
  }
  return allowed;
}

export function bookUrl(book: CatalogRow) {
	return bookPath(book.type, book.type === "trans" ? book.quranBookSlug || book.alias : book.alias);
}

function lookupKey(value: string, lang: Lang) {
	const normalized = autocompleteNameNormalize(value, lang);
	if (lang === "ar") return normalized.replace(/(^| )ال/g, "$1").replace(/\s/g, "");
	return normalized.replace(/\b(?:al|an|ar|as|ash|at|ad|adh|az) /g, "")
		.replace(/aa/g, "a").replace(/ee/g, "i").replace(/oo/g, "u")
		.replace(/y$/, "i").replace(/\s/g, "");
}

// Catalog refreshes replace book rows, so cached names expire with the old rows.
const nameCache = new WeakMap<CatalogRow, Map<Lang, string[]>>();
function bookNames(book: CatalogRow, lang: Lang) {
	let cache = nameCache.get(book);
	if (!cache) nameCache.set(book, cache = new Map());
	let names = cache.get(lang);
	if (!names) {
		const fields = [
			...Books.searchAliases(book, lang),
			...BookAliases.history({alias: book.alias, type: book.type, properties: book.properties}),
			book.name, book.name_en, book.title, book.title_en,
			book.author, book.author_en, book.authorShortName, book.authorShortName_en,
			book.book_author, book.book_author_en, book.quranBookSlug];
		names = uniqueStrings(fields).map(value => lookupKey(value, lang)).filter(Boolean);
		cache.set(lang, names);
	}
	return names;
}

export function matchingBooks(query: string, lang: Lang, allowed: Scope) {
	const key = lookupKey(query, lang);
	if (key.length < 2) return [];
	const tokens = autocompleteQueryTokenSets(query, lang)
		.map(set => set.map(token => lookupKey(token, lang)).filter(Boolean));
	const matches = [];
	for (const book of runtime.books) {
		if ((Number(book.hidden) && book.type !== "sharh") ||
			!allowed(book.alias, book.type === "trans" ? "translation" : book.type)) continue;
		const names = bookNames(book, lang);
		const rank = names.includes(key) ? 0 : names.some(name => name.startsWith(key)) ? 1 :
			names.some(name => name.includes(key)) ? 2 :
			tokens.some((set, i) => (i === 0 ? set.length > 1 : book.type === "tafsir" && set.length > 0) &&
				set.every(token => names.some(name => name.includes(token)))) ? 3 : -1;
		if (rank >= 0) matches.push({book, rank});
	}
	return matches.sort((a,b) => a.rank - b.rank ||
		(a.book.ordinal ?? Infinity) - (b.book.ordinal ?? Infinity)).map(match => match.book);
}

export function bookSuggestions(query: string, allowed: Scope) {
	const lang = Arabic.isArabic(query) ? "ar" : "en";
	return matchingBooks(query, lang, allowed).slice(0, 10).map(book =>
		book.type === "tafsir" ? commentarySuggestion(book, lang, "Tafsir") :
		book.type === "trans" ? commentarySuggestion(book, lang, "Translation") :
		formatBookAutocompleteSuggestion(book, lang));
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

function formatBookAutocompleteSuggestion(book: CatalogRow, lang: Lang) {
	const bookAlias = book.alias;
	let shortNameEn = Utils.trimToEmpty(book.name_en || book.shortName_en || book.title_en || bookAlias);
	let shortNameAr = Utils.trimToEmpty(book.name || book.title || book.shortName || bookAlias);
	let aliasAr = Utils.trimToEmpty(book.shortName || shortNameAr);
	let fullNameEn = Utils.trimToEmpty(book.title_en) || extractBookFullName(book.description, 'en');
	let fullNameAr = Utils.trimToEmpty(book.title) || extractBookFullName(book.description, 'ar');
	if (book.type === 'sharh') {
		shortNameAr = Utils.trimToEmpty(book.shortName || book.name || book.title || book.alias);
		fullNameAr = Utils.trimToEmpty(book.title || book.name);
		aliasAr = shortNameAr;
		shortNameEn = Utils.trimToEmpty(book.shortName_en || book.name_en || book.alias);
		fullNameEn = Utils.trimToEmpty(book.title_en || book.name_en);
	}
	var nameEn = Utils.trimToEmpty(fullNameEn || shortNameEn);
	var nameAr = Utils.trimToEmpty(fullNameAr || shortNameAr);
	const authorEn = Utils.trimToEmpty(book.author_en || book.authorShortName_en || book.author);
	const authorAr = Utils.trimToEmpty(book.author || book.authorShortName);
	const death = book.author_death || book.death;
	const chapterCount = firstPositiveInteger(book.chapter_count, book.chapters_count, book.numChapters, book.chapterCount);
	const hadithCount = firstPositiveInteger(book.hadith_count, book.hadiths_count, book.numHadiths, book.hadithCount);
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
		url: bookUrl(book),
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
		url: bookUrl(book),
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
