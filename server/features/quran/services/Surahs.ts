import Arabic from "../../reader/services/Arabic.js";
import debugModule from "../../reader/services/Debug.js";
import runtime from "../../../runtime.js";

const debug = debugModule('hadithdb:Surahs');

export interface Surah {
	num: number;
	alias: string;
	name_en: string;
	name_ar: string;
	ayahs: number;
	revelation: string | null;
	revelation_en: string;
	revelation_ar: string;
	aliases: string[];
}

// Callers keep references to this catalog across reloads.
const surahs = runtime.surahs;

const REVELATION_LABELS: Record<string, { en: string; ar: string }> = {
	makki: { en: 'Makki', ar: 'مكية' },
	madani: { en: 'Madani', ar: 'مدنية' }
};

function parseAliases(value: unknown): string[] {
	if (Array.isArray(value))
		return value.filter((alias): alias is string => typeof alias === 'string' && Boolean(alias));
	if (typeof value === 'string' && value.trim() !== '') {
		try {
			const parsed: unknown = JSON.parse(value);
			return Array.isArray(parsed) ? parseAliases(parsed) : [];
		} catch (err) {
			debug.error(`failed to parse surah_aliases JSON: ${err instanceof Error ? err.message : String(err)} value=${value}`);
			return [];
		}
	}
	return [];
}

function normalizeRevelation(value: string | null) {
	return Arabic.toLatinDigits(value || '').toString().trim().toLowerCase() || null;
}

/**
 * Load the surah cache from the toc table. Idempotent — safe to call repeatedly
 * (e.g. on book reload). Populates both the module-level array and runtime.surahs.
 * @returns {Promise<object[]>}
 */
async function load() {
	var rows = await runtime.query(`
		SELECT t.h1 AS num, t.title_en AS name_en, t.title AS name_ar,
			t.surah_ayahs AS ayahs, t.surah_revelation AS revelation, t.surah_aliases AS aliases
		FROM toc t
		JOIN books b ON b.id = t.bookId
		WHERE b.alias = 'quran' AND t.level = 1
		ORDER BY t.h1`);
	var mapped = rows.map(function (row) {
		var revelation = normalizeRevelation(row.revelation);
		var aliases = parseAliases(row.aliases);
		return {
			num: Number(row.num),
			alias: aliases[0] || '',
			name_en: row.name_en || '',
			name_ar: row.name_ar || '',
			ayahs: Number(row.ayahs) || 0,
			revelation: revelation,
			revelation_en: revelation && REVELATION_LABELS[revelation] ? REVELATION_LABELS[revelation].en : '',
			revelation_ar: revelation && REVELATION_LABELS[revelation] ? REVELATION_LABELS[revelation].ar : '',
			aliases: aliases
		};
	}).filter(function (surah) {
		return Number.isInteger(surah.num);
	});
	surahs.length = 0;
	surahs.push(...mapped);
	debug(`loaded ${surahs.length} surahs into cache`);
	return surahs;
}

function normalize(input: unknown) {
	let value = Arabic.toLatinDigits(String(input || '')).trim().toLowerCase();
	value = Arabic.normalize(Arabic.removeArabicDiacritics(value));
	value = value.replace(/^(?:surah|surat|sura|سورة)\s+/u, '');
	value = value.replace(/^(?:al[\s_-]+|ال)/u, '');
	return value.replace(/[\s_-]+/g, '');
}

function find(value: unknown) {
	var normalized = normalize(value);
	if (normalized === '')
		return null;
	return surahs.find(function (surah) {
		if (`${surah.num}` === normalized)
			return true;
		return (surah.aliases || [surah.alias]).some(alias => normalize(alias) === normalized);
	}) || null;
}

function matches(query: string) {
	var normalized = normalize(query);
	if (normalized === '')
		return [];
	return surahs.filter(function (surah) {
		return `${surah.num}` === normalized || (surah.aliases || [surah.alias]).some(function (alias) {
			return normalize(alias).indexOf(normalized) >= 0;
		});
	});
}

function searchAliases(surah: Surah, lang: string) {
	if (!surah)
		return [];
	var aliases = (surah.aliases || [surah.alias]).filter(function (alias) {
		return Arabic.isArabic(alias) === (lang === 'ar');
	});
	if (lang === 'ar')
		return unique(aliases.concat(aliases.map(alias => `سورة ${alias}`)));
	return unique(aliases.concat(
		aliases.map(alias => `surah ${alias}`),
		aliases.map(alias => `surat ${alias}`)
	));
}

function unique(values: string[]) {
	return Array.from(new Set(values.filter(Boolean)));
}

export default {
	load,
	find,
	matches,
	normalize,
	searchAliases,
	surahs
};
