import createError from "http-errors";
import Books from "./Books.js";
import { pool } from "../../../db.js";
import type { RowDataPacket } from "mysql2";
import utils from "../../reader/services/Utils.js";
import sharhBooks from "../../sharh/services/SharhBooks.js";
import hadith from "../../hadith/services/Hadith.js";
import runtimeRefresh from "../../reader/services/RuntimeRefresh.js";
import runtime from "../../../runtime.js";

export interface AliasBook {
	alias: string;
	type: string;
	properties?: unknown;
}
interface CatalogBook extends AliasBook {
	id: number;
	source: string;
}

// These names already own application routes or search scopes.
const RESERVED = new Set('quran hadith sharh entry heading toc tafsir tafsirs trans translations commentaries sirah books admin api static vendor blog about help terms settings login logout search recent highlights commented titled requests tag liked bookmarks notebook mcp mcp-server sitemap robots autocomplete sahihayn kutubarbaah sixbooks ninebooks juz manzil page pages study review memorization'.split(' '));
const slug = (alias: string) => String(alias || '').replace(/^(?:(?:en|ar)-)?(?:tafsir-)?/, '');
const key = (alias: string) => String(alias || '').toLowerCase().replace(/[-_]/g, '');
const properties = (book: AliasBook): Record<string, unknown> => Books.normalizeBookProperties(book.properties);
function history(book: AliasBook): string[] {
	const aliases = properties(book).url_aliases;
	return Array.isArray(aliases) ? aliases.filter((alias): alias is string => typeof alias === 'string') : [];
}

function validate(book: CatalogBook | undefined, alias: string, books: CatalogBook[]): asserts book is CatalogBook {
	if (!book) throw createError(404, 'Book not found');
	if (book.type === 'quran' || book.alias === 'quran') throw createError(400, 'The Quran alias is fixed because it owns the Quran application routes.');
	if (!/^[a-z][a-z0-9_-]{0,79}$/.test(alias)) throw createError(400, 'Use 1–80 lowercase letters, numbers, hyphens, or underscores, starting with a letter.');
	if (alias !== book.alias && RESERVED.has(alias)) throw createError(400, 'This alias is reserved for an application route.');
	const aliases = book.type === 'tafsir' ? [alias, slug(alias)] : [alias];
	if (aliases.some(value => !value)) throw createError(400, 'Use a nonempty book alias.');
	for (const other of books) {
		if (Number(other.id) === Number(book.id)) continue;
		const existing = [other.alias, ...history(other)];
		if (other.type === 'tafsir') existing.push(...existing.map(slug));
		if (aliases.some(value => existing.some(candidate => key(candidate) === key(value))))
			throw createError(409, 'This alias is already used by another book or one of its previous URLs.');
	}
}

async function save(bookId: number | string, newAlias: string) {
	const id = Number(bookId);
	if (!Number.isSafeInteger(id) || id < 0) throw createError(400, 'Invalid book ID');
	const alias = String(newAlias || '').trim();
	const connection = await pool.getConnection();
	try {
		await connection.beginTransaction();
		// Lock historical names as well as the current alias until commit.
		const [books] = await connection.query<(CatalogBook & RowDataPacket)[]>('SELECT * FROM books ORDER BY id FOR UPDATE');
		const before = books.find(book => Number(book.id) === id);
		validate(before, alias, books);
		const props = { ...properties(before) };
		props.url_aliases = [...new Set([...history(before), before.alias])].filter(value => value !== alias);
		if (before.source === 'tafsir.app' && !props.source_alias) props.source_alias = before.alias;
		props.alias_refresh_pending = true;
		await connection.execute('UPDATE books SET alias=?, properties=?, content_lastmod=CURRENT_TIMESTAMP() WHERE id=?', [alias, JSON.stringify(props), id]);
		await connection.commit();
		return { before, book: { ...before, alias, properties: props } };
	} catch (error) {
		await connection.rollback();
		throw error;
	} finally { connection.release(); }
}

function canonicalPath(requestPath: string, books: readonly AliasBook[]) {
	for (const book of books) {
		if (book.type === 'sharh') continue;
		for (const old of history(book)) {
			let pairs;
			if (book.type === 'tafsir') pairs = [[`/quran/tafsir/${slug(old)}`, `/quran/tafsir/${slug(book.alias)}`], [`/quran/tafsir/${old}`, `/quran/tafsir/${slug(book.alias)}`], [`/tafsir/${old}`, `/quran/tafsir/${slug(book.alias)}`], [`/${old}`, `/quran/tafsir/${slug(book.alias)}`]];
			else if (book.type === 'trans') pairs = [[`/quran/${old}`, `/quran/${book.alias}`]];
			else pairs = [[`/${old}`, `/${book.alias}`]];
			for (const [from, to] of pairs) {
				if (requestPath === from || requestPath.startsWith(from) && /^[:/.]/.test(requestPath.slice(from.length))) return to + requestPath.slice(from.length);
			}
		}
	}
	return '';
}

async function refresh(book: CatalogBook) {
	const Utils = utils;
	const aliases = [...new Set([book.alias, ...history(book)])];
	const affected = await runtime.query(`SELECT DISTINCT hv.bookId FROM hadiths_virtual hv JOIN hadiths h ON h.id=hv.hadithId WHERE h.bookId=${Number(book.id)} OR hv.bookId=${Number(book.id)}`);
	for (const row of affected) await runtime.query(`CALL refresh_v_hadiths_virtual_snapshot(${Number(row.bookId)})`);
	// catalogAdmin queues the book and affected records for Meilisearch.
	const ownerAliases = (runtime.books || []).filter(row => affected.some(owner => Number(owner.bookId) === Number(row.id))).map(row => row.alias);
	if (book.type === 'sharh') ownerAliases.push(...await sharhBooks.affectedBookAliases(book.id));
	for (const alias of new Set([...aliases, ...ownerAliases])) {
		await Utils.flushCacheContaining(alias);
		await Utils.flushBookDiskCache(alias, { strict: true });
	}
	for (const [name, type] of [['books', 'hadith'], ['tafsirs', 'tafsir'], ['translations', 'trans']]) {
		await Utils.flushCachedFile(Utils.cacheFileFromFilename(`_${name}`, 'html', name, type), { strict: true });
		await Utils.flushCacheContaining(name);
	}
	await hadith.a_reinit();
	await runtimeRefresh.publish();
	await runtime.query(`UPDATE books SET properties=JSON_REMOVE(properties, '$.alias_refresh_pending') WHERE id=${Number(book.id)}`);
}

async function list() {
	const rows = await runtime.query('SELECT id, type, alias, shortName, shortName_en, name_en, title, source, properties FROM books ORDER BY type, ordinal, id');
	return rows.map(({ properties: props, ...book }) => ({ ...book, refreshPending: !!Books.normalizeBookProperties(props).alias_refresh_pending }));
}

export default { save, refresh, list, validate, canonicalPath, history };
