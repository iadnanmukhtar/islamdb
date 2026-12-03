import UserPoints from "../../account/services/UserPoints.js";
import runtime from "../../../runtime.js";

function buildSelectSql(id: number | number[], tocId: number | number[]) {
	const predicate = (column: string, values: number | number[]) => Array.isArray(values) ? `${column} IN (${values.join(',')})` : `${column}=${values}`;
	const selectColumns = [
		'h.id AS id',
		'h.id AS hId',
		't.tId AS tId',
		"CASE WHEN b.type IN ('sirah','history') THEN 'sirah' ELSE 'hadith' END AS doctype",
		'b.type AS book_type',
		't.path AS path',
		"CONCAT(t.book_alias, ':', h.num) AS ref",
		't.book_id AS book_id',
		't.book_ordinal AS book_ordinal',
		't.book_alias AS book_alias',
		't.book_shortName_en AS book_shortName_en',
		't.book_shortName AS book_shortName',
		't.book_name_en AS book_name_en',
		't.book_name AS book_name',
		't.book_author AS book_author',
		't.book_virtual AS book_virtual',
		't.level AS level',
		't.h1_id AS h1_id',
		't.h1 AS h1',
		't.h1_title_en AS h1_title_en',
		't.h1_title AS h1_title',
		't.h1_intro_en AS h1_intro_en',
		't.h1_intro AS h1_intro',
		't.h1_start AS h1_start',
		't.h1_count AS h1_count',
		't.h2_id AS h2_id',
		't.h2 AS h2',
		't.h2_title_en AS h2_title_en',
		't.h2_title AS h2_title',
		't.h2_intro_en AS h2_intro_en',
		't.h2_intro AS h2_intro',
		't.h2_start AS h2_start',
		't.h2_count AS h2_count',
		't.h3_id AS h3_id',
		't.h3 AS h3',
		't.h3_title_en AS h3_title_en',
		't.h3_title AS h3_title',
		't.h3_intro_en AS h3_intro_en',
		't.h3_intro AS h3_intro',
		't.h3_start AS h3_start',
		't.h3_count AS h3_count',
		'h.ordinal AS ordinal',
		'h.numInChapter AS numInChapter',
		'g.id AS grade_id',
		'g.grade_en AS grade_grade_en',
		'g.grade AS grade_grade',
		'p.id AS grader_id',
		'p.shortName_en AS grader_shortName_en',
		'p.shortName AS grader_shortName',
		'p.name_en AS grader_name_en',
		'p.name AS grader_name',
		'hg.grade_ids AS grade_grade_ids',
		'hg.grades AS grade_grades',
		'h.verified AS verified',
		'h.remark AS remark',
		'h.numActual AS numActual',
		'h.num AS num',
		'h.num0 AS num0',
		'h.title_en AS title_en',
		'h.title AS title',
		'h.part_en AS part_en',
		'h.part AS part',
		'h.chain_en AS chain_en',
		'h.body_en AS body_en',
		'h.footnote_en AS footnote_en',
		'h.chain AS chain',
		'h.body AS body',
		'h.body_ar_alt AS body_ar_alt',
		'h.body_indopak AS body_indopak',
		'h.body_warsh AS body_warsh',
		'h.sajda AS sajda',
		'h.footnote AS footnote',
		'h.text_en AS text',
		'h.text AS text_en',
		'h.tags AS tags',
		'h.books AS books',
		'h.lastmod AS lastmod',
		'h.lastfixed AS lastfixed',
		'h.highlight AS highlight',
		'h.commented AS commented',
		'h.available_translation_languages AS available_translation_languages'
	];
	return `SELECT
	${selectColumns.join(',\n\t')}
FROM hadiths h
JOIN books b ON b.id=h.bookId
JOIN grades g ON h.gradeId=g.id
JOIN graders p ON h.graderId=p.id
JOIN (SELECT * FROM v_toc WHERE ${predicate('tId', tocId)}) t ON h.tocId=t.tId AND t.book_virtual=0
JOIN (SELECT * FROM v_hadiths_grades WHERE ${predicate('id', id)}) hg ON h.id=hg.id WHERE ${predicate('h.id', id)}${Array.isArray(id) ? ' ORDER BY h.ordinal' : ' LIMIT 1'}`;
}

// Keep the full view projection, but push constants into both materialized
// dependencies. Filtering only the outer hId can build the entire corpus.
function pointLookupSql(id: number, tocId: number) {
	if (![id, tocId].every(value => Number.isSafeInteger(Number(value)) && Number(value) > 0))
		throw new TypeError('Invalid hadith or heading ID');
	return buildSelectSql(Number(id), Number(tocId));
}

async function byId(value: unknown) {
	const id = Number(value);
	if (!Number.isSafeInteger(id) || id < 1) return null;
	const current = (await runtime.query(`SELECT id,tocId FROM hadiths WHERE id=${id} LIMIT 1`))[0];
	if (!current || !Number.isSafeInteger(Number(current.tocId)) || Number(current.tocId) < 1) return null;
	return (await runtime.query(pointLookupSql(id, current.tocId)))[0] || null;
}

// Bound each materialized dependency to this batch, retaining the same full
// projection as byId/the view without issuing one query per affected hadith.
async function byIds(values: unknown[]) {
	const selected = [...new Set(values.map(Number).filter(id => Number.isSafeInteger(id) && id > 0))];
	const rows = [];
	for (let offset = 0; offset < selected.length; offset += 100) {
		const batch = selected.slice(offset, offset + 100);
		const current = await runtime.query(`SELECT id,tocId FROM hadiths WHERE id IN (${batch.join(',')})`);
		const tocIds = [...new Set(current.map(row => Number(row.tocId)).filter(id => Number.isSafeInteger(id) && id > 0))];
		if (tocIds.length) rows.push(...await runtime.query(buildSelectSql(batch, tocIds)));
	}
	return rows;
}

async function ensureAvailabilityColumn() {
	await UserPoints.ensureTables();
	const rows = await runtime.query(`
		SELECT COLUMN_NAME
		FROM information_schema.COLUMNS
		WHERE TABLE_SCHEMA=DATABASE()
			AND TABLE_NAME='hadiths'
			AND COLUMN_NAME='available_translation_languages'
		LIMIT 1
	`);
	if (rows && rows.length)
		return;
	await runtime.query(`
		ALTER TABLE hadiths
		ADD COLUMN available_translation_languages json NULL AFTER commented
	`);
}

async function refreshAvailability(hadithId: string | number) {
    const id = Number(hadithId);
    if (!Number.isSafeInteger(id) || id <= 0) throw new TypeError("Invalid hadith ID");
    await ensureAvailabilityColumn();
    await runtime.query(`UPDATE hadiths SET available_translation_languages=NULL WHERE id=${id}`);
    await runtime.query(`
		UPDATE hadiths h
		JOIN (
			SELECT
				CAST(item_id AS UNSIGNED) AS hadith_id,
				JSON_ARRAYAGG(target_language) AS languages
			FROM (
				SELECT
					item_id,
					target_language,
					content_json,
					ROW_NUMBER() OVER (
						PARTITION BY item_id, target_language
						ORDER BY updatedAt DESC, id DESC
					) AS row_num
				FROM user_content_translations
				WHERE item_type='hadith'
					AND mode='translate'
					AND target_language NOT IN ('ar', 'en')
					AND item_id REGEXP '^[0-9]+$'
					AND item_id='${id}'
			) ranked_translations
			WHERE row_num=1
				AND JSON_LENGTH(content_json) > 0
			GROUP BY item_id
		) available ON available.hadith_id=h.id
		SET h.available_translation_languages=available.languages
	`);
}

export default { byId, byIds, ensureAvailabilityColumn, refreshAvailability };
