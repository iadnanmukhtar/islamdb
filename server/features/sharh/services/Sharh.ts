import mysql from "mysql";
import SharhBooks from "./SharhBooks.js";
import Utils from "../../reader/services/Utils.js";


import sharhDisplayName from "./SharhDisplayName.js";
import runtime from "../../../runtime.js";

import type { RowDataPacket } from "mysql2";
type Book = typeof runtime.books[number];
type Passage = RowDataPacket & {reference: string; kind: string; source_alias: string; id: number};
type Entry = Omit<RowDataPacket,"constructor">;

const navigationBuilds = new Map<string,Promise<Passage[]>>();


function passageUrl(book: Book, reference: string | number, kind = 'hadith') {
	return `/sharh/${encodeURIComponent(book.alias)}/${kind === 'heading' ? 'heading/' : ''}${kind === 'heading' ? reference : String(reference).split(':').map(encodeURIComponent).join(':')}`;
}

function decorate(entry: Entry, kind = 'hadith') {
	const book = SharhBooks.bookForEntry(entry);
	return { ...entry, ...(book ? { title: book.shortName || book.title, title_en: book.shortName_en || book.name_en || book.title_en } : {}), sharh_book: book, full_page_url: book && (kind === 'heading' || entry.hadith_ref) ? passageUrl(book, kind === 'heading' ? entry.id : entry.hadith_ref, kind) : null };
}

async function entryById(id: unknown, kind = 'hadith') {
	if (!/^[1-9]\d*$/.test(String(id)) || !Number.isSafeInteger(Number(id))) return null;
	const table = kind === 'heading' ? 'hdith_toc_sharh' : 'hdith_hadith_sharh';
	const rows = await runtime.query(`SELECT hs.*, ss.source_book_id, hs.title AS source_title,
		sb.id AS book_id FROM ${table} hs JOIN hdith_sharh_sources ss ON ss.id=hs.source_id
		${SharhBooks.join()} WHERE hs.id=${Number(id)} LIMIT 1`);
	if (!rows.length) return null;
	const entry = rows[0];
	const book = (runtime.books || []).find(book => book.type === 'sharh' && Number(book.id) === Number(entry.book_id))
		|| (await runtime.query(`SELECT * FROM books WHERE id=${Number(entry.book_id)} AND type='sharh'`))[0];
	if (!book) return null;
	const owner = kind === 'heading'
		? (await runtime.query(`SELECT t.*, b.alias AS book_alias FROM toc t JOIN books b ON b.id=t.bookId WHERE t.id=${Number(entry.toc_id)} LIMIT 1`))[0]
		: (await runtime.query(`SELECT h.id, h.num, b.alias AS book_alias FROM hadiths h JOIN books b ON b.id=h.bookId WHERE h.id=${Number(entry.hadith_id)} LIMIT 1`))[0];
	if (!owner) return null;
	

	return { entry, book, owner, kind, canonical: passageUrl(book, kind === 'heading' ? entry.id : `${owner.book_alias}:${owner.num}`, kind) };
}

async function entryByReference(alias: string, reference: string) {
	if (!/^[a-z0-9][a-z0-9-]*:[A-Za-z0-9][A-Za-z0-9.:-]*$/.test(reference || '')) return null;
	const colon = reference.indexOf(':');
	const rows = await runtime.query(`SELECT hs.id FROM hdith_hadith_sharh hs
		JOIN hdith_sharh_sources ss ON ss.id=hs.source_id ${SharhBooks.join()}
		JOIN hadiths h ON h.id=hs.hadith_id JOIN books hb ON hb.id=h.bookId
		WHERE sb.alias=${mysql.escape(alias)} AND hb.alias=${mysql.escape(reference.slice(0, colon))}
		AND h.num=${mysql.escape(reference.slice(colon + 1))} ORDER BY COALESCE(hs.ordinal, 65535), hs.id LIMIT 1`);
	if (!rows.length) return null;
	return entryById(rows[0].id);
}

async function availableBooks({ owner, kind }: {owner: Entry; kind: string}) {
	if (!owner) return [];
	const table = kind === 'heading' ? 'hdith_toc_sharh' : 'hdith_hadith_sharh';
	const ownerKey = kind === 'heading' ? 'toc_id' : 'hadith_id';
	const rows = await runtime.query(`SELECT sb.*, MIN(hs.id) AS entry_id FROM ${table} hs
		JOIN hdith_sharh_sources ss ON ss.id=hs.source_id ${SharhBooks.join()}
		WHERE hs.${ownerKey}=${Number(owner.id)} AND (NULLIF(TRIM(hs.text), '') IS NOT NULL OR NULLIF(TRIM(hs.text_en), '') IS NOT NULL)
		GROUP BY sb.id ORDER BY sb.ordinal, sb.id`);
	const labels = sharhDisplayName.choiceLabels(rows);
	return rows.map((book, index) => ({ ...book, choiceLabel: labels[index], url: passageUrl(book, kind === 'heading' ? book.entry_id : `${owner.book_alias}:${owner.num}`, kind) }));
}

async function buildReaderSequence(book: Book) {
	// Follow the source collection's ordering, including explicit virtual ownership.
	// Multiple commentary passages on a narration share one reader page.
	// Select explicit and inherited ownership separately so MySQL can seek by
	// book_id or mapping source_id before visiting the passage text and links.
	const rows = await runtime.query<Passage>(`SELECT * FROM (SELECT h.id, 'hadith' AS kind, CONCAT(hb.alias, ':', h.num) AS reference,
		MIN(source.ordinal) AS book_order, MIN(source.id) AS source_id, MIN(source.alias) AS source_alias,
		MIN(h.bookId) AS physical_book_id, GROUP_CONCAT(DISTINCT source.id ORDER BY source.id) AS source_ids, NULL AS toc_id,
		MIN(COALESCE(hv.num0, h.num0)) AS number_order,
		MIN(t.h1) AS h1_order, MIN(COALESCE(t.h2,0)) AS h2_order, MIN(COALESCE(t.h3,0)) AS h3_order, 1 AS content_order
		FROM (${contentsEntries(book, 'hadith')}) hs JOIN hadiths h ON h.id=hs.hadith_id
		JOIN books hb ON hb.id=h.bookId
		LEFT JOIN hdith_virtual_sharh_links vl ON vl.sharh_id=hs.id
		LEFT JOIN hadiths_virtual hv ON hv.id=vl.virtual_id AND hv.hadithId=h.id
		JOIN books source ON source.id=COALESCE(hv.bookId,h.bookId)
		JOIN toc t ON t.id=COALESCE(hv.tocId,h.tocId)
		GROUP BY h.id, hb.alias, h.num
		UNION ALL
		SELECT hs.id, 'heading' AS kind, CAST(hs.id AS CHAR) AS reference,
		source.ordinal AS book_order, source.id AS source_id, source.alias AS source_alias,
		source.id AS physical_book_id, CAST(source.id AS CHAR) AS source_ids, t.id AS toc_id, COALESCE(hs.ordinal,0) AS number_order,
		t.h1 AS h1_order, COALESCE(t.h2,0) AS h2_order, COALESCE(t.h3,0) AS h3_order, 0 AS content_order
		FROM (${contentsEntries(book, 'heading')}) hs JOIN toc t ON t.id=hs.toc_id JOIN books source ON source.id=t.bookId
		) reader_entries WHERE EXISTS (SELECT 1 FROM books sb WHERE sb.id=${mysql.escape(book.id)} AND sb.type='sharh')
		ORDER BY book_order, source_id, h1_order, h2_order, h3_order, content_order, number_order, id`);
	return rows;
}

async function readerSequence(book: Book) {
	const cachedFile = Utils.cacheFileFromFilename('_reader-sequence', 'json', book.alias, 'sharh');
	const read = (): Passage[] | null => {
		if (!Utils.diskCacheEnabled()) return null;
		try {
			const value = JSON.parse(Utils.readCachedTextFile(cachedFile));
			return value.version === 1 && value.bookId === Number(book.id) && Array.isArray(value.rows) ? value.rows : null;
		} catch (_) { return null; }
	};
	const cached = read();
	if (cached) return cached;
	const inFlight = navigationBuilds.get(cachedFile);
	if (inFlight) return inFlight;
	
	const pending = (async () => {
		const rows = await buildReaderSequence(book);
		if (Utils.diskCacheEnabled()) {
			const aliases = new Set([book.alias, ...rows.map(row => row.source_alias),
				...rows.filter(row => row.kind === 'hadith').map(row => row.reference.split(':')[0])].filter(Boolean));
			await Utils.indexCachedItem([...aliases].flatMap(alias => [alias, `book:${alias}`]), cachedFile);
			Utils.writeCachedTextFile(cachedFile, JSON.stringify({ version: 1, bookId: Number(book.id), rows }));
		}
		return rows;
	})();
	navigationBuilds.set(cachedFile, pending);
	try { return await pending; }
	finally { if (navigationBuilds.get(cachedFile) === pending) navigationBuilds.delete(cachedFile); }
}

async function readerNavigation({ book, owner, entry, kind }: {book: Book; owner: Entry; entry: Entry; kind: string}) {
	if (!owner || !book.id) return {};
	const rows = await readerSequence(book);
	const position = rows.findIndex(row => (row.kind || 'hadith') === kind && Number(row.id) === Number(kind === 'heading' ? entry.id : owner.id));
	if (position < 0) return {};
	const navigation: Record<string,string> = {};
	for (const [direction, row] of [['prev', rows[position - 1]], ['next', rows[position + 1]]] as const) {
		if (!row) continue;
		navigation[direction] = passageUrl(book, row.reference, row.kind || 'hadith');
		navigation[`${direction}Title`] = `${direction === 'prev' ? 'Previous' : 'Next'}: ${row.reference}`;
	}
	return navigation;
}

async function catalog() {
	if (Array.isArray(runtime.books) && runtime.books.some(book => book.type === 'sharh'))
		return runtime.books.filter(book => book.type === 'sharh').slice().sort((a, b) => Number(a.ordinal) - Number(b.ordinal) || Number(a.id) - Number(b.id));
	return runtime.query("SELECT * FROM books WHERE type='sharh' ORDER BY ordinal, id");
}

async function recentUpdatedPassages() {
	const rows = await runtime.query(`SELECT * FROM (
		SELECT sb.alias, 'hadith' AS kind, CONCAT(hb.alias, ':', h.num) AS reference,
			MAX(hs.content_updated_at) AS modified
		FROM hdith_hadith_sharh hs JOIN hdith_sharh_sources ss ON ss.id=hs.source_id
		${SharhBooks.join()} JOIN hadiths h ON h.id=hs.hadith_id JOIN books hb ON hb.id=h.bookId
		WHERE hs.content_updated_at IS NOT NULL AND hs.content_updated_at<=CURRENT_TIMESTAMP()
		GROUP BY sb.alias, hb.alias, h.num
		UNION ALL
		SELECT sb.alias, 'heading' AS kind, CAST(hs.id AS CHAR) AS reference, hs.content_updated_at AS modified
		FROM hdith_toc_sharh hs JOIN hdith_sharh_sources ss ON ss.id=hs.source_id
		${SharhBooks.join()} JOIN toc t ON t.id=hs.toc_id
		WHERE hs.content_updated_at IS NOT NULL AND hs.content_updated_at<=CURRENT_TIMESTAMP()
	) revisions ORDER BY modified DESC, alias, kind, reference LIMIT 1000`);
	return rows.map(row => ({ path: passageUrl({ alias: row.alias }, row.reference, row.kind), modified: row.modified }));
}

// Start from the managed book or its mapped source IDs so the TOC can use
// the book_id and source_id indexes even for a commentary with few entries.
function contentsEntries(book: Book, kind: string) {
	const heading = kind === 'heading';
	const table = heading ? 'hdith_toc_sharh' : 'hdith_hadith_sharh';
	const fields = heading ? 'hs.id, hs.toc_id, hs.ordinal' : 'hs.id, hs.hadith_id, hs.ordinal';
	const id = mysql.escape(book.id);
	const readable = "(NULLIF(TRIM(hs.text),'') IS NOT NULL OR NULLIF(TRIM(hs.text_en),'') IS NOT NULL)";
	return `SELECT ${fields} FROM ${table} hs WHERE hs.book_id=${id} AND ${readable}
		UNION ALL
		SELECT ${fields} FROM sharh_book_mappings m JOIN hdith_sharh_sources ss ON ss.id=m.source_id
		JOIN ${table} hs ON hs.source_id=m.source_id
		WHERE m.book_id=${id} AND hs.book_id IS NULL AND ${readable}
		AND m.source_title=CASE WHEN ss.source_book_id=-1 THEN COALESCE(hs.title,'') ELSE '' END`;
}

// Count source entries once, even when several commentary passages cover them.
// Explicit virtual ownership takes precedence over the replacement's physical book.
async function coveredBooks(book: Book) {
	return runtime.query(`SELECT b.id, b.alias, b.shortName, b.shortName_en, b.name, b.name_en, b.title,
		COUNT(DISTINCT coverage.hadith_key) AS hadith_count
		FROM (
			SELECT COALESCE(hv.bookId, h.bookId) AS book_id,
				CONCAT(IF(hv.id IS NULL, 'h:', 'v:'), COALESCE(hv.id, h.id)) AS hadith_key
			FROM (${contentsEntries(book, 'hadith')}) hs
			JOIN hadiths h ON h.id=hs.hadith_id
			LEFT JOIN hdith_virtual_sharh_links vl ON vl.sharh_id=hs.id
			LEFT JOIN hadiths_virtual hv ON hv.id=vl.virtual_id
			UNION ALL
			SELECT t.bookId AS book_id, NULL AS hadith_key
			FROM (${contentsEntries(book, 'heading')}) hs JOIN toc t ON t.id=hs.toc_id
		) coverage JOIN books b ON b.id=coverage.book_id
		GROUP BY b.id, b.alias, b.shortName, b.shortName_en, b.name, b.name_en, b.title, b.ordinal
		ORDER BY b.ordinal, b.id`);
}

// The displayed outline follows virtual placement, while the reader URL identifies
// the physical hadith. Resolve each placement before grouping by heading.
async function sourceContents(book: Book, source: Book) {
	const [headings, passages] = await Promise.all([
		runtime.query(`SELECT id, level, h1, h2, h3, start, title, title_en FROM toc
			WHERE bookId=${mysql.escape(source.id)} ORDER BY h1, h2, h3, level, id`),
		runtime.query(`SELECT COALESCE(hv.tocId,h.tocId) AS toc_id, 'hadith' AS kind,
			CONCAT(b.alias, ':', h.num) AS reference, COALESCE(hv.num0,h.num0) AS position, hs.id
			FROM (${contentsEntries(book, 'hadith')}) hs JOIN hadiths h ON h.id=hs.hadith_id JOIN books b ON b.id=h.bookId
			LEFT JOIN hdith_virtual_sharh_links vl ON vl.sharh_id=hs.id
			LEFT JOIN hadiths_virtual hv ON hv.id=vl.virtual_id
			WHERE COALESCE(hv.bookId,h.bookId)=${mysql.escape(source.id)}
			UNION ALL
			SELECT t.id, 'heading', CAST(hs.id AS CHAR), COALESCE(hs.ordinal,65535), hs.id
			FROM (${contentsEntries(book, 'heading')}) hs JOIN toc t ON t.id=hs.toc_id
			WHERE t.bookId=${mysql.escape(source.id)}
			ORDER BY kind DESC, position, id`)
	]);
	const links = new Map();
	for (const passage of passages) {
		if (!links.has(passage.toc_id))
			links.set(passage.toc_id, passageUrl(book, passage.reference, passage.kind));
	}
	const chapters = new Map<number,RowDataPacket>();
	const sections = new Map<string,RowDataPacket>();
	for (const heading of headings) {
		heading.href = links.get(heading.id);
		if (heading.level === 1) {
			heading.sections = [];
			chapters.set(heading.h1, heading);
		} else if (heading.level === 2) {
			sections.set(`${heading.h1}.${heading.h2}`, heading);
		}
	}
	for (const heading of headings) {
		if (!heading.href || heading.level !== 3) continue;
		const section = sections.get(`${heading.h1}.${heading.h2}`);
		if (section) section.href ||= heading.href;
	}
	for (const heading of headings) {
		if (!heading.href || heading.level === 1) continue;
		const chapter = chapters.get(heading.h1);
		if (chapter) {
			chapter.sections.push(heading);
			chapter.href ||= heading.href;
		}
	}
	return [...chapters.values()].filter(chapter => chapter.href);
}

export default { recentUpdatedPassages, passageUrl, decorate, entryById, entryByReference, availableBooks, readerSequence, readerNavigation, catalog, coveredBooks, sourceContents };
