import { pool } from "../../../db.js";
import { hasDatabaseCode } from "../../../dbErrors.js";
import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import runtime from "../../../runtime.js";

interface PageInfo extends RowDataPacket { number_of_pages: number }
interface PageWord extends RowDataPacket {
	line_number: number;
	surah: number;
	ayah: number;
	word: number | null;
	is_ayah_marker: number;
}
interface PageLine extends RowDataPacket {
	line_number: number;
	line_type: string;
	words: PageWord[];
}
interface WordMapping extends RowDataPacket { global_word_id: number; surah: number; ayah: number }
interface PageRange extends RowDataPacket { first_word_id: number; last_word_id: number; page_number: number }
type ReferencePages = Map<string, {first: number; last: number}>;
type Page = Awaited<ReturnType<typeof QuranMushaf.loadPage>>;
let infoCache: PageInfo | null | undefined;
let sectionTableReady: Promise<unknown> | null;
let pageCacheGeneration = 0;
const pageCache = new Map<number, Page>();
const pageLoading = new Map<number, Promise<Page>>();
let refMappings: ReferencePages | null;
let refMappingsLoading: Promise<ReferencePages> | null;
let mappingGeneration = 0;

function clone<T>(value: T): T {
	return value == null ? value : JSON.parse(JSON.stringify(value));
}

class QuranMushaf {

	static async ensureTables() {
		await runtime.query(`
			CREATE TABLE IF NOT EXISTS quran_mushaf_info (
				id SMALLINT NOT NULL DEFAULT 1,
				name VARCHAR(255) NOT NULL,
				number_of_pages SMALLINT NOT NULL,
				lines_per_page SMALLINT NOT NULL,
				font_name VARCHAR(128) NOT NULL,
				updated TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
				PRIMARY KEY (id)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
		await runtime.query(`
			CREATE TABLE IF NOT EXISTS quran_mushaf_pages (
				page_number SMALLINT NOT NULL,
				line_number SMALLINT NOT NULL,
				line_type VARCHAR(16) NOT NULL,
				is_centered TINYINT(1) NOT NULL DEFAULT 0,
				first_word_id INT DEFAULT NULL,
				last_word_id INT DEFAULT NULL,
				surah_number SMALLINT DEFAULT NULL,
				PRIMARY KEY (page_number, line_number),
				KEY ndx_quran_mushaf_word_range (first_word_id, last_word_id)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
		await runtime.query(`
			CREATE TABLE IF NOT EXISTS quran_mushaf_words (
				global_word_id INT NOT NULL,
				surah SMALLINT NOT NULL,
				ayah SMALLINT NOT NULL,
				word SMALLINT DEFAULT NULL,
				corpus_word_id INT DEFAULT NULL,
				source_text VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
				source_meaning_en VARCHAR(128) DEFAULT NULL,
				source_grammar VARCHAR(128) DEFAULT NULL,
				is_ayah_marker TINYINT(1) NOT NULL DEFAULT 0,
				PRIMARY KEY (global_word_id),
				KEY ndx_quran_mushaf_ref (surah, ayah, word)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
		await QuranMushaf.ensureSectionTable();
		const columns = new Set((await runtime.query('SHOW COLUMNS FROM quran_mushaf_words')).map(column => column.Field));
		for (const [name, definition] of [
			['source_text', 'source_text VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER corpus_word_id'],
			['source_meaning_en', 'source_meaning_en VARCHAR(128) DEFAULT NULL AFTER source_text'],
			['source_grammar', 'source_grammar VARCHAR(128) DEFAULT NULL AFTER source_meaning_en']
		]) {
			if (!columns.has(name))
				await runtime.query(`ALTER TABLE quran_mushaf_words ADD COLUMN ${definition}`);
		}
	}

	static async ensureSectionTable() {
		if (sectionTableReady) return sectionTableReady;
		sectionTableReady = runtime.query(`
			CREATE TABLE IF NOT EXISTS quran_mushaf_sections (
				surah SMALLINT NOT NULL,
				h2 SMALLINT NOT NULL,
				start_ayah SMALLINT NOT NULL,
				page_number SMALLINT NOT NULL,
				updated TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
				PRIMARY KEY (surah, h2),
				KEY ndx_quran_mushaf_section_page (page_number)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`).catch(error => {
			sectionTableReady = null;
			throw error;
		});
		return sectionTableReady;
	}

	static async info() {
		if (infoCache !== undefined)
			return clone(infoCache);
		try {
			infoCache = (await runtime.query<PageInfo>('SELECT * FROM quran_mushaf_info WHERE id=1 LIMIT 1'))[0] || null;
			return clone(infoCache);
		} catch (err) {
			if (hasDatabaseCode(err, 'ER_NO_SUCH_TABLE'))
				return null;
			throw err;
		}
	}

	static async page(input: number | string) {
		const number = Number(input);
		if (!Number.isInteger(number) || number < 1)
			return null;
		const info = await QuranMushaf.info();
		if (!info || number > Number(info.number_of_pages))
			return null;
		const cached = pageCache.get(number);
		if (cached) return clone(cached);
		const pending = pageLoading.get(number);
		if (pending) return clone(await pending);
		const loading = QuranMushaf.loadPage(number, info);
		const loadingGeneration = pageCacheGeneration;
		pageLoading.set(number, loading);
		try {
			const page = await loading;
			if (loadingGeneration === pageCacheGeneration)
				pageCache.set(number, page);
			return clone(page);
		} finally {
			if (pageLoading.get(number) === loading) pageLoading.delete(number);
		}
	}

	static async loadPage(number: number, info: PageInfo) {
		const lines = await runtime.query<PageLine>(`
			SELECT page_number, line_number, line_type, is_centered,
				first_word_id, last_word_id, surah_number
			FROM quran_mushaf_pages
			WHERE page_number=${number}
			ORDER BY line_number`);
		const words = await runtime.query<PageWord>(`
			SELECT line.line_number, map.global_word_id, map.surah, map.ayah, map.word,
				map.is_ayah_marker, COALESCE(map.source_text, corpus.text) AS text,
				COALESCE(map.source_meaning_en, corpus.meaning_en) AS meaning_en,
				corpus.parts_of_speech,
				COALESCE(map.source_grammar, corpus.grammar_parts_of_speech) AS grammar_parts_of_speech
			FROM quran_mushaf_pages line
			JOIN quran_mushaf_words map
			  ON map.global_word_id BETWEEN line.first_word_id AND line.last_word_id
			LEFT JOIN quran_corpus_words corpus ON corpus.id=map.corpus_word_id
			WHERE line.page_number=${number} AND line.line_type='ayah'
			ORDER BY line.line_number, map.global_word_id`);
		const wordsByLine = new Map<number, PageWord[]>();
		words.forEach(word => {
			if (!wordsByLine.has(Number(word.line_number)))
				wordsByLine.set(Number(word.line_number), []);
			wordsByLine.get(Number(word.line_number))!.push(word);
		});
		lines.forEach(line => {
			line.words = wordsByLine.get(Number(line.line_number)) || [];
		});
		let basmallahWords: RowDataPacket[] = [];
		if (lines.some(line => line.line_type === 'basmallah')) {
			basmallahWords = await runtime.query(`
				SELECT map.surah, map.ayah, map.word,
					COALESCE(map.source_text, corpus.text) AS text,
					COALESCE(map.source_meaning_en, corpus.meaning_en) AS meaning_en,
					corpus.parts_of_speech,
					COALESCE(map.source_grammar, corpus.grammar_parts_of_speech) AS grammar_parts_of_speech
				FROM quran_mushaf_words map
				LEFT JOIN quran_corpus_words corpus ON corpus.id=map.corpus_word_id
				WHERE map.surah=1 AND map.ayah=1 AND map.is_ayah_marker=0
				ORDER BY map.global_word_id`);
		}
		return { info, number, lines, basmallahWords };
	}

	static async referenceMappings() {
		if (refMappings) return refMappings;
		if (refMappingsLoading) return refMappingsLoading;
		const generation = mappingGeneration;
		const pending = (async () => {
			// Two bounded corpus reads replace a range join for every ayah. No
			// text/body columns are fetched; all readers share this worker snapshot.
			const [words, ranges] = await Promise.all([
				runtime.query<WordMapping>('SELECT global_word_id, surah, ayah FROM quran_mushaf_words ORDER BY global_word_id'),
				runtime.query<PageRange>('SELECT page_number, first_word_id, last_word_id FROM quran_mushaf_pages WHERE first_word_id IS NOT NULL ORDER BY first_word_id')
			]);
			const result = QuranMushaf.buildReferenceMappings(words, ranges);
			if (mappingGeneration === generation) refMappings = result;
			return result;
		})();
		refMappingsLoading = pending;
		try { return await pending; }
		finally { if (refMappingsLoading === pending) refMappingsLoading = null; }
	}

	static buildReferenceMappings(words: WordMapping[], ranges: PageRange[]) {
		const result: ReferencePages = new Map();
		let cursor = 0;
		let active: PageRange[] = [];
		for (const word of words) {
			const id = Number(word.global_word_id);
			while (cursor < ranges.length && Number(ranges[cursor].first_word_id) <= id)
				active.push(ranges[cursor++]);
			active = active.filter(range => Number(range.last_word_id) >= id);
			const key = `${Number(word.surah)}:${Number(word.ayah)}`;
			for (const range of active) {
				const page = Number(range.page_number);
				const current = result.get(key);
				if (current) { current.first = Math.min(current.first, page); current.last = Math.max(current.last, page); }
				else result.set(key, { first: page, last: page });
			}
		}
		return result;
	}

	static async pageForRef(surah: string | number, ayah: string | number, options: {last?: boolean} = {}) {
		surah = Number(surah);
		ayah = Number(ayah);
		if (!Number.isInteger(surah) || !Number.isInteger(ayah) || surah < 1 || surah > 114 || ayah < 1 || ayah > 286)
			return null;
		const mapping = (await QuranMushaf.referenceMappings()).get(`${surah}:${ayah}`);
		return mapping ? mapping[options.last ? 'last' : 'first'] : null;
	}

	static async syncSectionMappings(input?: number | string) {
		const surah = Number(input);
		const scope = Number.isInteger(surah) && surah >= 1 && surah <= 114 ? [surah] : undefined;
		await QuranMushaf.ensureSectionTable();
		const connection = await pool.getConnection();
		try {
			await connection.beginTransaction();
			const count = await QuranMushaf.writeSectionMappings(connection, scope);
			await connection.commit();
			QuranMushaf.invalidateMappings();
			return count;
		} catch (error) {
			await connection.rollback();
			throw error;
		} finally {
			connection.release();
		}
	}

	// Read the uncommitted heading boundaries on the same connection as the editor.
	static async writeSectionMappings(connection: PoolConnection, scope?: number[]) {
		const params = scope ? [scope] : [];
		const [headings] = await connection.query<RowDataPacket[]>(`
			SELECT heading.h1 AS surah, heading.h2,
				GREATEST(1, CAST(SUBSTRING_INDEX(heading.start, ':', -1) AS UNSIGNED)) AS start_ayah,
				MIN(word.global_word_id) AS global_word_id
			FROM toc heading
			JOIN books book ON book.id=heading.bookId AND book.alias='quran'
			LEFT JOIN quran_mushaf_words word
			  ON word.surah=heading.h1
			 AND word.ayah=GREATEST(1, CAST(SUBSTRING_INDEX(heading.start, ':', -1) AS UNSIGNED))
			WHERE heading.level=2 AND heading.h1>0 AND heading.quran_subdivision IS NULL${scope ? " AND heading.h1 IN (?)" : ""}
			GROUP BY heading.h1, heading.h2, start_ayah
			ORDER BY heading.h1, heading.h2`, params);
		const [pageRanges] = await connection.query<PageRange[]>(`
			SELECT page_number, first_word_id, last_word_id
			FROM quran_mushaf_pages
			WHERE line_type='ayah'
			ORDER BY first_word_id`);
		const mappings = headings.map(heading => {
			const word = Number(heading.global_word_id);
			const lines = pageRanges.filter(range => word >= Number(range.first_word_id) && word <= Number(range.last_word_id));
			if (!word || lines.length !== 1)
				throw Error("Expected one Mushaf line for passage " + heading.surah + "/" + heading.h2);
			return [heading.surah, heading.h2, heading.start_ayah, lines[0].page_number].map(Number);
		});
		const where = scope ? " WHERE surah IN (?)" : "";
		const matches = async () => {
			const [stored] = await connection.query<RowDataPacket[]>(
				"SELECT surah,h2,start_ayah,page_number FROM quran_mushaf_sections" + where + " ORDER BY surah,h2 FOR UPDATE", params);
			return stored.length === mappings.length && stored.every((row, i) =>
				[row.surah, row.h2, row.start_ayah, row.page_number].every((n, j) => Number(n) === mappings[i][j]));
		};
		if (!await matches()) {
			await connection.query("DELETE FROM quran_mushaf_sections" + where, params);
			for (let offset = 0; offset < mappings.length; offset += 500) {
				await connection.query("INSERT INTO quran_mushaf_sections (surah,h2,start_ayah,page_number) VALUES ?", [mappings.slice(offset, offset + 500)]);
			}
			if (!await matches()) throw Error("Could not verify Mushaf passage mappings.");
		}
		return mappings.length;
	}

	static invalidateMappings() {
		mappingGeneration++;
		refMappings = null;
		refMappingsLoading = null;
	}

	static invalidatePage(number: number) {
		number = Number(number);
		if (!Number.isInteger(number) || number < 1)
			return;
		pageCacheGeneration++;
		pageCache.delete(number);
		pageLoading.delete(number);
	}

	static invalidateAll() {
		pageCacheGeneration++;
		infoCache = undefined;
		pageCache.clear();
		pageLoading.clear();
		QuranMushaf.invalidateMappings();
	}

}

export default QuranMushaf;
