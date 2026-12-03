import MySQL from "mysql";
import { pool } from "../../../db.js";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import runtime from "../../../runtime.js";

function number(input: unknown) {
	const value = Number(input);
	return Number.isInteger(value) ? value : null;
}

async function book(value: unknown) {
	const bookId = number(value);
	if (!bookId || bookId <= 0)
		return null;
	return (await runtime.query(`SELECT id, alias, type, source, hidden
		FROM books WHERE id=${bookId} AND type IN ('tafsir', 'trans') LIMIT 1`))[0] || null;
}

async function introductionBook(value: unknown) {
	const bookId = number(value);
	if (!bookId || bookId <= 0)
		return null;
	return (await runtime.query(`SELECT id, alias, type, source, hidden
		FROM books WHERE id=${bookId} AND type IN ('hadith', 'tafsir', 'trans') LIMIT 1`))[0] || null;
}

async function chapter(value: unknown, surahValue: unknown) {
	const bookId = number(value);
	const surah = number(surahValue);
	if (!bookId || surah === null || surah < 0 || surah > 114)
		return null;
	return (await runtime.query<RowDataPacket & {id: number}>(`SELECT * FROM toc
		WHERE bookId=${bookId} AND level=1 AND h1=${surah}
		ORDER BY id LIMIT 1`))[0] || null;
}

// An empty section after the reports begin is a chapter introduction, not a book article.
async function introductionArticles(value: unknown, includeHadithSections = false) {
	const bookId = number(value);
	if (!bookId)
		return [];
	return runtime.query(`SELECT * FROM toc
		WHERE bookId=${bookId} AND level=2 AND h1=0
		${includeHadithSections ? '' : `AND NOT EXISTS (SELECT 1 FROM hadiths WHERE tocId=toc.id)
		AND NOT EXISTS (SELECT 1 FROM hadiths_virtual WHERE tocId=toc.id)
		AND NOT EXISTS (SELECT 1 FROM toc earlier JOIN hadiths h ON h.tocId=earlier.id
			WHERE earlier.bookId=toc.bookId AND earlier.ordinal<toc.ordinal)
		AND NOT EXISTS (SELECT 1 FROM toc earlier JOIN hadiths_virtual h ON h.tocId=earlier.id
			WHERE earlier.bookId=toc.bookId AND earlier.ordinal<toc.ordinal)`}
		ORDER BY h2, ordinal, id`);
}

async function ensureChapter(bookId: unknown, surahValue: unknown, userId: string) {
	const commentaryBook = await book(bookId);
	const surah = number(surahValue);
	if (!commentaryBook)
		throw new ReferenceError('Commentary book not found');
	if (surah === null || surah < 0 || surah > 114)
		throw new RangeError('Invalid commentary surah');
	let row = await chapter(commentaryBook.id, surah);
	if (row)
		return row;
	const surahMetadata = surah > 0
		? (runtime.surahs || []).find(item => Number(item.num) === surah)
		: null;
	const titleEn = surah === 0 ? 'Introduction' : (surahMetadata && surahMetadata.name_en) || `Surah ${surah}`;
	const titleAr = surah === 0 ? 'المقدمة' : (surahMetadata && surahMetadata.name_ar) || `السورة ${surah}`;
	const [result] = await pool.query<ResultSetHeader>(`INSERT INTO toc
		(ordinal, bookId, level, h1, h2, h3, title_en, title, lastmod_user, lastfixed)
		VALUES (${surah * 1000}, ${commentaryBook.id}, 1, ${surah}, NULL, NULL,
			${MySQL.escape(titleEn)}, ${MySQL.escape(titleAr)}, ${MySQL.escape(userId || '')}, CURRENT_TIMESTAMP())`);
	return await chapter(commentaryBook.id, surah) || { id: result.insertId, bookId: commentaryBook.id, level: 1, h1: surah, title_en: titleEn, title: titleAr };
}

async function addIntroductionArticle(bookId: unknown, value: {title?: string; title_en?: string}, userId: string) {
	const contentBook = await introductionBook(bookId);
	if (!contentBook)
		throw new ReferenceError('Book not found');
	let introductionChapter: { id: number } | null = await chapter(contentBook.id, 0);
	if (!introductionChapter) {
		if (contentBook.type === 'hadith') {
			const [chapterResult] = await pool.query<ResultSetHeader>(`INSERT INTO toc
				(ordinal, bookId, level, h1, h2, h3, title_en, title, lastmod_user, lastfixed)
				VALUES (0, ${contentBook.id}, 1, 0, NULL, NULL,
					'Introduction', 'المقدمة', ${MySQL.escape(userId || '')}, CURRENT_TIMESTAMP())`);
			introductionChapter = { id: chapterResult.insertId };
		} else {
			introductionChapter = await ensureChapter(contentBook.id, 0, userId);
		}
	}
	const existing = await introductionArticles(contentBook.id, true);
	const h2 = Math.max(0, ...existing.map(row => Number(row.h2)).filter(Number.isInteger)) + 1;
	value = value && typeof value === 'object' ? value : {};
	const titleEn = value.title_en?.trim() || `Introduction ${h2}`;
	const titleAr = value.title?.trim() || '';
	const [result] = await pool.query<ResultSetHeader>(`INSERT INTO toc
		(ordinal, bookId, level, h1, h2, h3, title_en, title, intro_en, intro, lastmod_user, lastfixed)
		VALUES (${h2}, ${contentBook.id}, 2, 0, ${h2}, NULL,
			${MySQL.escape(titleEn)}, ${MySQL.escape(titleAr)}, '', '', ${MySQL.escape(userId || '')}, CURRENT_TIMESTAMP())`);
	return {
		message: result.info,
		value: { id: result.insertId, chapterId: introductionChapter.id, h1: 0, h2: h2, title_en: titleEn, title: titleAr }
	};
}

async function deleteIntroductionArticle(input: unknown) {
	const articleId = number(input);
	if (!articleId || articleId <= 0)
		throw new RangeError('Invalid introduction article id');
	const article = (await runtime.query(`SELECT * FROM toc WHERE id=${articleId} AND level=2 AND h1=0`))[0];
	if (!article || !await introductionBook(article.bookId))
		throw new ReferenceError('Introduction article not found');
	const linked = await runtime.query(`SELECT id FROM hadiths WHERE tocId=${articleId}
		UNION ALL SELECT id FROM hadiths_virtual WHERE tocId=${articleId} LIMIT 1`);
	if (linked.length)
		throw new RangeError('This heading contains hadiths and cannot be deleted as an introduction article');
	const [result] = await pool.query<ResultSetHeader>(`DELETE FROM toc WHERE id=${articleId} AND level=2 AND h1=0`);
	return { message: 'Introduction article deleted', value: { id: articleId, bookId: article.bookId, deleted: result.affectedRows === 1 } };
}

export default {
	deleteIntroductionArticle,
	addIntroductionArticle,
	book,
	chapter,
	ensureChapter,
	introductionBook,
	introductionArticles
};
