import { hasDatabaseCode } from "../../../dbErrors.js";
type CatalogRow = (typeof runtime.books)[number];
type Properties = Record<string, unknown>;
function isProperties(value: unknown): value is Properties {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
import Arabic from "../../reader/services/Arabic.js";
import { catalogChanged } from "../../quran/editionStore.js";
import runtime from "../../../runtime.js";

/* jslint node:true, esversion:9 */

const UNIFIED_COMMENTARY_SOURCE = 'books';
let contentLastmodColumnEnsured = false;
let authorShortNameColumnsPromise: Promise<void> | null = null;

const UNIFIED_COMMENTARY_BOOK_COLUMNS = [
	'id',
	'ordinal',
	'alias',
	'type',
	'shortName_en',
	'shortName',
	'name_en',
	'name',
	'title_en',
	'title',
	'authorShortName_en',
	'authorShortName',
	'author_en',
	'author',
	'death',
	'published_year',
	'publisher',
	'description',
	'aqidah',
	'size',
	'lang',
	'source',
	'format',
	'surah_dir',
	'hidden',
	'properties',
	'content_lastmod',
	'lastmod'
];

function searchAliases(data: CatalogRow, lang: string) {
	var values;
	if (lang === 'ar') {
		values = [data.book_name || data.title, data.book_shortName || data.shortName];
		return unique(values.concat(values.map(removeArabicDiacritics)));
	}
	values = [data.book_alias || data.alias, data.book_name_en || data.name_en, data.book_shortName_en || data.shortName_en];
	var folded = values.map(removeLatinDiacritics);
	return unique(values.concat(
		folded,
		folded.map(removeLatinArticles),
		aliasSeparators(data.book_alias || data.alias)
	));
}

// Existing editions and importers already publish revisions through these dates.
function bookVersion(row: CatalogRow) {
	return Math.max(1, Number(new Date(row.content_lastmod)) || 0, Number(new Date(row.lastmod)) || 0);
}

function normalizeBook(row: CatalogRow, sourceTable: string) {
	row = row || {};
	var book = { ...row };
	book.version = bookVersion(row);
	book.properties = normalizeBookProperties(row.properties);
	book.source_table = sourceTable;
	book.source_id = row.id;
	if (isCommentaryBook(book)) {
		book.book_model = commentaryType(row);
		book.book_type = book.book_model;
		return book;
	}
	book.book_model = book.alias === 'quran' ? 'quran' : (book.type === 'sirah' ? 'sirah' : 'hadith');
	book.book_type = book.book_model;
	book.legacyBookId = row.id;
	return book;
}

function normalizeBookProperties(value: unknown): Properties {
	if (Buffer.isBuffer(value))
		value = value.toString();
	if (typeof value === 'string') {
		try {
			value = JSON.parse(value);
		} catch (_err) {
			return {};
		}
	}
	return isProperties(value) ? value : {};
}

function commentaryType(row: CatalogRow) {
	return (row && row.type ? row.type : 'tafsir').toString();
}

function isCommentaryBook(row: CatalogRow) {
	var type = row && row.type ? row.type.toString() : '';
	return type === 'tafsir' || type === 'trans' || type === 'sharh';
}

async function allCommentaryBooks() {
	await ensureBookContentLastmodColumn();
	await ensureAuthorShortNameColumns();
	var unifiedRows = await runtime.query(`
		SELECT ${UNIFIED_COMMENTARY_BOOK_COLUMNS.join(', ')}
		FROM books
		WHERE type IN ('tafsir', 'trans')
		ORDER BY type, lang, ordinal, id`);
	return unifiedRows.map(row => normalizeBook(row, UNIFIED_COMMENTARY_SOURCE));
}

function ensureAuthorShortNameColumns() {
	if (!authorShortNameColumnsPromise) {
		authorShortNameColumnsPromise = (async () => {
			const rows = await runtime.query("SHOW COLUMNS FROM books LIKE 'authorShortName%'");
			const existing = new Set(rows.map(row => row.Field));
			for (const column of ['authorShortName', 'authorShortName_en']) {
				if (existing.has(column)) continue;
				try {
					await runtime.query(`ALTER TABLE books ADD COLUMN ${column} VARCHAR(255) NULL`);
				} catch (error) {
					// Multiple workers can initialize against the same schema concurrently.
					if (!hasDatabaseCode(error, 'ER_DUP_FIELDNAME')) throw error;
				}
			}
		})().catch(error => {
			authorShortNameColumnsPromise = null;
			throw error;
		});
	}
	return authorShortNameColumnsPromise;
}

async function refreshUnifiedCatalog() {
	const catalogByKey = new Map<string, CatalogRow>();
	(runtime.books || []).forEach(row => {
		var book = normalizeBook(row, UNIFIED_COMMENTARY_SOURCE);
		catalogByKey.set(bookKey(book), book);
	});
	(runtime.commentaries || []).forEach(row => {
		var book = normalizeBook(row, UNIFIED_COMMENTARY_SOURCE);
		var key = bookKey(book);
		if (!catalogByKey.has(key))
			catalogByKey.set(key, book);
	});
	runtime.bookCatalog = Array.from(catalogByKey.values());
	runtime.booksByModel = new Map();
	runtime.bookCatalog.forEach(book => {
		var type = book.book_model || book.book_type || 'unknown';
		if (!runtime.booksByModel.has(type))
			runtime.booksByModel.set(type, []);
		runtime.booksByModel.get(type)!.push(book);
	});
	return runtime.bookCatalog;
}

async function ensureBookContentLastmodColumn() {
	if (contentLastmodColumnEnsured)
		return;
	var rows = await runtime.query(`SHOW COLUMNS FROM books LIKE 'content_lastmod'`);
	if (!rows.length) {
		var lastmodRows = await runtime.query(`SHOW COLUMNS FROM books LIKE 'lastmod'`);
		await runtime.query(`
			ALTER TABLE books
			ADD COLUMN content_lastmod datetime DEFAULT CURRENT_TIMESTAMP${lastmodRows.length ? ' AFTER lastmod' : ''}`);
	}
	contentLastmodColumnEnsured = true;
}

async function refreshReaderDownloads(book: CatalogRow | undefined) {
	if (book && (book.alias === 'quran' || book.type === 'trans' || book.type === 'tafsir'))
		await catalogChanged();
}

export const nextBookRevision = "GREATEST(CURRENT_TIMESTAMP(), COALESCE(content_lastmod, '1970-01-01') + INTERVAL 1 SECOND)";

async function touchBookContentLastmodById(bookId: number | string) {
	await ensureBookContentLastmodColumn();
	if (!Number.isInteger(Number(bookId)))
		return;
	await runtime.query(`UPDATE books SET content_lastmod=${nextBookRevision} WHERE id=${Number(bookId)}`);
	await refreshReaderDownloads(Number(bookId) === 0 ? { alias: 'quran' } :
		(runtime.books || []).concat(runtime.commentaries || []).find(book => Number(book.id) === Number(bookId)));
}

async function touchBookContentLastmodByAlias(alias: string) {
	await ensureBookContentLastmodColumn();
	if (!alias)
		return;
	await runtime.query(`UPDATE books SET content_lastmod=${nextBookRevision} WHERE alias=${runtime.dbPool.escape(alias)}`);
	await refreshReaderDownloads(alias === 'quran' ? { alias } :
		(runtime.books || []).concat(runtime.commentaries || []).find(book => book.alias === alias));
}

function bookKey(book: CatalogRow) {
	return `${book.id}:${book.alias}:${book.type || book.book_type || book.book_model || ''}`;
}

async function commentaryJoin(alias = 'bc', passageAlias = 'hc') {
	return {
		passageBookColumn: 'bookId',
		from: `books ${alias}`,
		join: `JOIN hadiths_commentary ${passageAlias} ON ${passageAlias}.bookId=${alias}.id`,
		bookIdSelect: `${alias}.id AS bookId`,
		typePredicate: `${alias}.type IN ('tafsir', 'trans')`
	};
}

async function commentaryBookByAlias(alias: string) {
	var rows = await runtime.query(`
		SELECT id, alias, type, source, hidden, content_lastmod, lastmod
		FROM books
		WHERE alias=${runtime.dbPool.escape(alias)}
			AND source='local'
			AND hidden=0
			AND type IN ('tafsir', 'trans')
		LIMIT 1`);
	return rows[0] ? normalizeBook(rows[0], UNIFIED_COMMENTARY_SOURCE) : null;
}

function matchesQuery(data: CatalogRow, query: string, lang: string) {
	var normalizedQuery = normalize(query, lang);
	if (normalizedQuery === '')
		return false;
	return searchAliases(data, lang).some(alias => normalize(alias, lang).startsWith(normalizedQuery));
}

// Includes introduction numbers (i001), variants (264b) and multipart numbers (1-373b-2).
export function referenceParts(query: string) {
	return Arabic.toLatinDigits(query || '').trim().match(/^(.+?)[\s:]+((?:ir?)?\d[\da-z-]*)$/iu);
}

function findReference(query: string, books: CatalogRow[]) {
	var reference = referenceParts(query);
	if (!reference || !Array.isArray(books))
		return null;
	var bookQuery = reference[1];
	var lang = Arabic.isArabic(bookQuery) ? 'ar' : 'en';
	var normalizedQuery = normalize(bookQuery, lang);
	var book = books.find(candidate => candidate?.alias === bookQuery.toLowerCase() && candidate.alias !== 'quran') || books.find(function (candidate) {
		return candidate?.alias !== 'quran' && searchAliases(candidate, lang).some(alias => normalize(alias, lang) === normalizedQuery);
	});
	if (!book)
		return null;
	var num = reference[2].toLowerCase();
	return {
		book: book,
		num: num,
		ref: `${book.alias}:${num}`
	};
}

function normalize(value: string, lang: string) {
	value = (value || '').toString();
	if (lang === 'ar')
		return Arabic.normalize(Arabic.removeArabicDiacritics(value)).replace(/[^\p{L}\d]+/gu, '');
	return removeLatinDiacritics(value).toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function removeLatinArticles(value: string) {
	return (value || '').replace(/\b(?:al|an|ar|as|ash|at|ad|adh|az)\b/gi, '').replace(/\s+/g, ' ').trim();
}

function aliasSeparators(alias: string) {
	alias = (alias || '').toString().trim();
	if (alias === '')
		return [];
	return [
		alias.replace(/[-_]+/g, ' '),
		alias.replace(/[-_]+/g, ''),
		alias.replace(/[-_]+/g, '-')
	];
}

function removeArabicDiacritics(value: string) {
	return Arabic.removeArabicDiacritics(value || '');
}

function removeLatinDiacritics(value: string) {
	return Arabic.removeLatinDiacritics(value || '')
		.replace(/[ʿʾ'’`]/g, '')
		.replace(/[-_]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function unique(values: unknown[]) {
	return Array.from(new Set(values.filter((value): value is string => typeof value === 'string' && value.trim() !== '')));
}

export default {
	bookVersion,
	refreshReaderDownloads,
	ensureAuthorShortNameColumns,
	allCommentaryBooks,
	commentaryBookByAlias,
	commentaryJoin,
	ensureBookContentLastmodColumn,
	findReference,
	matchesQuery,
	normalizeBook,
	normalizeBookProperties,
	refreshUnifiedCatalog,
	searchAliases,
	touchBookContentLastmodByAlias,
	touchBookContentLastmodById
};
