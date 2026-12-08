import { indexedReaderPart } from "../../reader/detailIndex.js";
import u from "../../reader/services/Utils.js";

import Arabic from "../../reader/services/Arabic.js";
import Books from "./Books.js";
import Surahs from "../../quran/services/Surahs.js";
import PaymentConfig from "../../account/services/PaymentConfig.js";
import translationRecords from "../../hadith/services/translationRecords.js";
import debugModule from "../../reader/services/Debug.js";
import virtualHadithReference from "../../hadith/services/VirtualHadithReference.js";

import runtime from "../../../runtime.js";

const debug = debugModule('hadithdb:Model');

type Columns = { [column: string]: unknown };
type Localized = { [field: string]: unknown; actual?: Columns };

class CorpusRecord {
	[column: string]: unknown;
	declare bookId?: number;
	declare book_alias?: string;


	book_id!: number;

	constructor() { }

	get book() {
		return Library.instance.findBook(this.book_id ?? this.bookId ?? this.book_alias);
	}

}

class Item extends CorpusRecord {
	en: Localized;
	ar: Localized;
	declare actual?: Columns;
	declare contentTranslations: ReturnType<typeof contentTranslationsFromIndexedFields>;



	prev!: Item;
	next!: Item;
	chapter!: Chapter;
	section!: Section;
	subsection!: Subsection;

	_id!: number;
	id!: number;
	hId!: number;
	ref!: string;
	path!: string;
	ref_ref!: string;
	prevId!: number;
	nextId!: number;
	grade_id!: number;
	grader_id!: number;
	level!: number;
	h1!: number;
	h1_id!: number;
	h2!: number;
	h2_id!: number;
	h3!: number;
	h3_id!: number;
	book_virtual!: number;

	book_shortName_en!: string;
	book_shortName!: string;
	book_name_en!: string;
	book_name!: string;
	h1_title_en!: string;
	h1_title!: string;
	h1_intro_en!: string;
	h1_intro!: string;
	h2_title_en!: string;
	h2_title!: string;
	h2_intro_en!: string;
	h2_intro!: string;
	h3_title_en!: string;
	h3_title!: string;
	h3_intro_en!: string;
	h3_intro!: string;
	num!: string;
	num0!: number;
	grade_grade_en!: string;
	grade_grade!: string;
	grader_shortName_en!: string;
	grader_shortName!: string;
	grader_name_en!: string;
	grader_name!: string;
	title_en!: string;
	title!: string;
	part_en!: string;
	part!: string;
	chain_en!: string;
	chain!: string;
	body_en!: string;
	body!: string;
	body_ar_alt!: string;
	body_indopak!: string;
	body_warsh!: string;
	sajda!: number;
	footnote_en!: string;
	footnote!: string;
	note_en!: string;
	note!: string;

	hId_ref!: number;
	book_alias_ref!: string;
	book_shortName_en_ref!: string;
	book_shortName_ref!: string;
	book_name_en_ref!: string;
	book_name_ref!: string;
	book_author_ref!: string;
	level_ref!: number;
	path_ref!: string;
	ordinal_ref!: number;
	numInChapter_ref!: number;
	num_ref!: string;
	num0_ref!: number;
	h1_id_ref!: number;
	h1_ref!: string;
	h1_title_en_ref!: string;
	h1_title_ref!: string;
	h1_intro_en_ref!: string;
	h1_intro_ref!: string;
	h1_start_ref!: number;
	h1_count_ref!: number;
	h2_id_ref!: number;
	h2_ref!: string;
	h2_title_en_ref!: string;
	h2_title_ref!: string;
	h2_intro_en_ref!: string;
	h2_intro_ref!: string;
	h2_start_ref!: number;
	h2_count_ref!: number;
	h3_id_ref!: number;
	h3_ref!: string;
	h3_title_en_ref!: string;
	h3_title_ref!: string;
	h3_intro_en_ref!: string;
	h3_intro_ref!: string;
	h3_start_ref!: number;
	h3_count_ref!: number;
	pubdate!: Date | string | null;
	highlight!: Date | string | null;
	lastmod!: Date | string | null;
	lastfixed!: Date | string | null;

	constructor(item: Columns = {}) {
		super();
		Object.assign(this, item);
		this.id = this.hId;
		if (this.bookId === undefined)
			this.bookId = this.book_id;
		var bookAlias = this.book_alias || this.book?.alias || '';
		var h1PathNumber = bookAlias === 'quran' ? this.h1 : u.formatHadithHeadingNumber(this.h1);
		var h2PathNumber = bookAlias === 'quran' ? this.h2 : u.formatHadithHeadingNumber(this.h2);
		var h3PathNumber = bookAlias === 'quran' ? this.h3 : u.formatHadithHeadingNumber(this.h3);
		if (!this.book_alias && bookAlias)
			this.book_alias = bookAlias;
		applyQuranSurahMetadata(this);
		this.pubdate = this.highlight || this.lastmod;

		const clone: Columns = {};
			if (u.isTruthy(this.h3)) {
				// generate subsection from item
				Object.assign(clone, item);
				clone.level = this.level = 3;
				clone.id = clone._id = clone.hId = clone.tId = clone.h3_id;
				clone.path = clone.ref = `${bookAlias}/${h1PathNumber}/${h2PathNumber}/${h3PathNumber}`;
				clone.prevId = clone.nextId = null;
				this.subsection = new Subsection(clone);
			}
			if (u.isTruthy(this.h2)) {
				// generate section from item
				Object.assign(clone, item);
				clone.level = this.level = 2;
				clone.id = clone._id = clone.hId = clone.tId = clone.h2_id;
				clone.path = clone.ref = `${bookAlias}/${h1PathNumber}/${h2PathNumber}`;
				clone.h3 = clone.prevId = clone.nextId = null;
				this.section = new Section(clone);
			}
			if (u.isTruthy(this.h1) || (this.h1 === 0 && this.h1_id > 0)) {
				// generate chapter from item
				Object.assign(clone, item);
				clone.level = this.level = 1;
				clone.id = clone._id = clone.hId = clone.tId = clone.h1_id;
				clone.path = clone.ref = `${bookAlias}/${h1PathNumber}`;
				clone.h2 = clone.h3 = clone.prevId = clone.nextId = null;
				this.chapter = new Chapter(clone);
			}

		this.en = {};
		this.ar = {};

		if (this.book_virtual === 1) {
			this.actual = {};
			this.en.actual = {};
			this.ar.actual = {};
			this.actual.id = this.actual.hId = this.hId_ref;
			this.actual.book_alias = this.book_alias_ref;
			this.en.actual.book_shortName = this.book_alias_ref; // intentional
			this.ar.actual.book_shortName = this.book_shortName_ref;
			this.en.actual.book_name = this.book_name_en_ref;
			this.ar.actual.book_name = this.book_name_ref;
			this.actual.book_author = this.book_author_ref;
			this.actual.level = this.level_ref;
			this.actual.path = this.path_ref;
			this.actual.ordinal = this.ordinal_ref;
			this.actual.numInChapter = this.numInChapter_ref;
			this.en.actual.num = this.num_ref;
			this.ar.actual.num = Arabic.toArabicDigits(this.num_ref);
			this.actual.num0 = this.num0_ref;
			this.actual.h1_id = this.h1_id_ref;
			this.actual.h1 = this.h1_ref;
			this.en.actual.h1_title = this.h1_title_en_ref;
			this.ar.actual.h1_title = this.h1_title_ref;
			this.en.actual.h1_intro = this.h1_intro_en_ref;
			this.ar.actual.h1_intro = this.h1_intro_ref;
			this.actual.h1_start = this.h1_start_ref;
			this.actual.h1_count = this.h1_count_ref;
			this.actual.h2_id = this.h2_id_ref;
			this.actual.h2 = this.h2_ref;
			this.en.actual.h2_title = this.h2_title_en_ref;
			this.ar.actual.h2_title = this.h2_title_ref;
			this.en.actual.h2_intro = this.h2_intro_en_ref;
			this.ar.actual.h2_intro = this.h2_intro_ref;
			this.actual.h2_start = this.h2_start_ref;
			this.actual.h2_count = this.h2_count_ref;
			this.actual.h3_id = this.h3_id_ref;
			this.actual.h3 = this.h3_ref;
			this.en.actual.h3_title = this.h3_title_en_ref;
			this.ar.actual.h3_title = this.h3_title_ref;
			this.en.actual.h3_intro = this.h3_intro_en_ref;
			this.ar.actual.h3_intro = this.h3_intro_ref;
			this.actual.h3_start = this.h3_start_ref;
			this.actual.h3_count = this.h3_count_ref;
		}
			this.en.book_shortName = bookAlias; // intentional
		this.ar.book_shortName = this.book_shortName;
		this.en.book_name = this.book_name_en;
		this.ar.book_name = this.book_name;
		this.en.h1_title = this.h1_title_en;
		this.ar.h1_title = this.h1_title;
		this.en.h1_intro = this.h1_intro_en;
		this.ar.h1_intro = this.h1_intro;
		this.en.h2_title = this.h2_title_en;
		this.ar.h2_title = this.h2_title;
		this.en.h2_intro = this.h2_intro_en;
		this.ar.h2_intro = this.h2_intro;
		this.en.h3_title = this.h3_title_en;
		this.ar.h3_title = this.h3_title;
		this.en.h3_intro = this.h3_intro_en;
		this.ar.h3_intro = this.h3_intro;
		this.en.num = this.num;
		this.ar.num = Arabic.toArabicDigits(this.num);
		this.en.grade_grade = this.grade_grade_en;
		this.ar.grade_grade = this.grade_grade;
		this.en.grader_shortName = this.grader_shortName_en;
		this.ar.grader_shortName = this.grader_shortName;
		this.en.grader_name = this.grader_name_en;
		this.ar.grader_name = this.grader_name;
		this.en.title = this.title_en;
		this.ar.title = this.title;
		this.en.part = this.part_en;
		this.ar.part = this.part;
		this.en.chain = this.chain_en;
		this.ar.chain = this.chain;
		this.en.body = this.body_en;
		this.ar.body = this.body;
		this.ar.body_alt = this.body_ar_alt;
		this.en.footnote = this.footnote_en;
		this.ar.footnote = this.footnote;
		this.en.note = this.note_en;
		this.ar.note = this.note;
		this.contentTranslations = contentTranslationsFromIndexedFields(this);
	}

	get grade() {
		return Library.instance.findGrade(this.grade_id);
	}

	get grader() {
		return Library.instance.findGrader(this.grader_id);
	}

	get heading() {
		return this.subsection || this.section || this.chapter;
	}

	toString() {
		return this.book_virtual ? `Virtual Item ${this.ref_ref}` : `Item ${this.ref}`;
	}

	static async itemFromRef(ref: number | string) {
		if (typeof ref === 'number') {
			const record = await translationRecords.byId(ref);
			if (!record) throw new ReferenceError(`Not found: Item ${ref}`);
			return new Item(record);
		}
		const colon = ref.indexOf(':');
		const book = runtime.books?.find(row => row.alias === ref.slice(0, colon));
		if (colon < 1 || !book) throw new ReferenceError(`Not found: Item ${ref}`);
		const number = ref.slice(colon + 1);
		const load = async () => {
			if (Number(book.virtual) === 1) {
				const [row] = await virtualHadithReference.getReference(book, number);
				if (row?.ref === ref) return row;
			} else {
				const [row] = await runtime.query(`SELECT id FROM hadiths WHERE bookId=${Number(book.id)}
					AND num=${runtime.dbPool.escape(number)} ORDER BY ordinal,id LIMIT 1`);
				const record = row && await translationRecords.byId(row.id);
				if (record) return record;
			}
			throw new ReferenceError(`Not found: Item ${ref}`);
		};
		const record = ["hadith", "sirah", "history"].includes(book.type) && !Number(book.hidden)
			? await indexedReaderPart("item:" + book.alias, number, "projection", load)
			: await load();
		return new Item(record);
	}

}

function contentTranslationsFromIndexedFields(item: Columns) {
	const translations: {[code: string]: Columns & {label: string}} = {};
	var fields = ['title', 'chain', 'body', 'footnote'];
	for (var key in item) {
		var match = key.match(/^(title|chain|body|footnote)_([a-z][a-z0-9]{1,15})$/);
		if (!match)
			continue;
		var field = match[1];
		var code = match[2];
		if (code === 'en' || code === 'ar' || fields.indexOf(field) < 0)
			continue;
		if (!translations[code])
			translations[code] = {
				code: code,
				label: languageLabel(code),
				lang: code,
				dir: languageDirection(code),
				fontClass: languageFontClass(code)
			};
		translations[code][field] = item[key];
	}
	return Object.keys(translations).sort((a, b) => translations[a].label.localeCompare(translations[b].label) || a.localeCompare(b)).map(code => translations[code]);
}

function languageMetadata(code: string) {
	return PaymentConfig.supportedLanguage(code);
}

function languageLabel(code: string) {
	return languageMetadata(code)?.label || code.toUpperCase();
}

function languageDirection(code: string) {
	return languageMetadata(code)?.dir || (isRtlLanguageCode(code) ? 'rtl' : 'ltr');
}

function languageFontClass(code: string) {
	return languageMetadata(code)?.fontClass || '';
}

function isRtlLanguageCode(code: string) {
	return ['ar', 'fa', 'he', 'ur'].indexOf((code || '').toLowerCase()) >= 0;
}

class Heading extends CorpusRecord {


	prev!: Heading;
	next!: Heading;
	page?: {hasNext: boolean; offset: number; number: number; prevOffset: number; nextOffset: number; hasPrev: boolean};

	_id!: number;
	id!: number;
	tId!: number;
	ordinal!: number;
	prevId!: number;
	nextId!: number;
	path!: string;
	level!: number;
	title_en!: string;
	title!: string;
	intro_en!: string;
	intro!: string;
	declare book_alias: string;
	h1!: number;
	h1_id!: number;
	h2!: number;
	h2_id!: number;
	h3!: number;
	h3_id!: number;
	incomplete!: boolean;
	_parent!: Heading;
	_children!: Heading[];

	constructor(heading: Columns = {}) {
		super();
		Object.assign(this, heading);
		this.id = this.tId;
		applyQuranSurahMetadata(this);
		normalizeHeadingAttributes(this);
		if (this.book_alias !== 'quran' && this.path)
			this.path = u.canonicalHadithHeadingPath(this.path);
		if (this.prevId !== null)
			this.incomplete = false;
	}

	get previous() {
		return this.prev;
	}

	toString() {
		return `Heading ${this.path}`;
	}

}

class Subsection extends Heading {

	chapter!: Chapter;
	section!: Section;

	toString() {
		return `Subsection ${this.path}`;
	}

}

class Section extends Heading {

	chapter!: Chapter;
	subsections!: Subsection[];

	toString() {
		return `Section ${this.path}`;
	}

}

class Chapter extends Heading {

	firstSection!: Section | null;
	sections!: Section[];

	toString() {
		return `Chapter ${this.path}`;
	}

}

class Book {
	[column: string]: unknown;

	id!: number;
	alias!: string;
	virtual!: number;
	title_en!: string;
	title!: string;
	chapters?: Chapter[];

	constructor(row: Columns) { Object.assign(this, row); }

	async getChapters() {
		if (this.chapters === undefined) {
			const chapters = await headingSummariesForBook(this.alias, 1, this.virtual);
			const sections = await headingSummariesForBook(this.alias, 2, this.virtual);
			const subsectionsBySection = new Map<string, Subsection[]>();
			for (const row of await headingSummariesForBook(this.alias, 3, this.virtual)) {
				const key = `${row.h1}:${row.h2}`;
				const group = subsectionsBySection.get(key) || [];
				group.push(new Subsection(row));
				subsectionsBySection.set(key, group);
			}
			const sectionsByChapter = new Map<string, Section[]>();
			for (const row of sections) {
				const section = new Section(row);
				const children = subsectionsBySection.get(`${section.h1}:${section.h2}`);
				if (children) section.subsections = children;
				const group = sectionsByChapter.get(String(section.h1)) || [];
				group.push(section);
				sectionsByChapter.set(String(section.h1), group);
			}
			this.chapters = chapters.map(row => {
				const chapter = new Chapter(row);
				chapter.sections = sectionsByChapter.get(String(chapter.h1)) || [];
				chapter.firstSection = chapter.sections[0] || null;
				return chapter;
			});
		}
		return this.chapters;
	}

}

const BOOK_TOC_HEADING_FIELDS = [
	'book_id', 'book_alias', 'tId', 'ordinal', 'prevId', 'nextId', 'path', 'level',
	'h1', 'h1_id', 'h2', 'h2_id', 'h3', 'h3_id',
	'h1_title_en', 'h1_title', 'h1_start', 'h1_count',
	'h2_title_en', 'h2_title', 'h2_start', 'h2_count',
	'h3_title_en', 'h3_title', 'h3_start', 'h3_count'
];

async function headingSummariesForBook(bookAlias: string, level: number, virtual: number) {
	var orderBy = bookAlias === 'quran' || Number(virtual) === 1 ? (level === 1 ? 'h1, ordinal' : 'h1, h2, ordinal') : 'ordinal, tId';
	return runtime.query(`SELECT ${BOOK_TOC_HEADING_FIELDS.join(',')} FROM v_toc
			WHERE book_alias=${runtime.dbPool.escape(bookAlias)} AND level=${Number(level)} ORDER BY ${orderBy}`);
}

import type { RowDataPacket } from "mysql2";

class Library {

	static _singleton = new Library();

	_initialized = false;
	_books!: Book[];
	_grades!: RowDataPacket[];
	_graders!: RowDataPacket[];

	constructor() {
		if (!Library._singleton)
			Library._singleton = this;
	}

	findBook(ref: unknown) {
		if (ref === undefined || ref === null)
			return undefined;
		var refStr = `${ref}`;
		var refNum = Number(ref);
		return this._books.find(function (book) {
			return (book.alias === refStr || book.id === ref || (Number.isFinite(refNum) && book.id === refNum));
		});
	}

	findGrade(id: number) {
		return this._grades.find(function (grade) {
			return (grade.id === id);
		});
	}

	findGrader(id: number) {
		return this._graders.find(function (grader) {
			return (grader.id === id);
		});
	}

	static async init(forceReload = false) {
		var library = Library._singleton;
		if (forceReload || library._books === undefined) {
			runtime.library = library;
			library._books = runtime.books = await Library._allBooks();
			await Books.refreshUnifiedCatalog();
			library._grades = runtime.grades = await Library._allGrades();
			library._graders = runtime.graders = await Library._allGraders();
			await Surahs.load();
			library._initialized = true;
			debug(`initialized library`);
		}
		return library;
	}

	static get instance() {
		if (Library._singleton && !Library._singleton._initialized)
			throw new ReferenceError(`Library is not initialized`);
		return Library._singleton;
	}

	static async _allBooks() {
		await Books.ensureBookContentLastmodColumn();
		await Books.ensureAuthorShortNameColumns();
		// Count physical rows/chapters from the covering book/chapter index, then
		// subtract remarks through the remark index. Filtering every book's count
		// by remark instead forces reads of the wide hadith rows across the corpus.
		var rows = await runtime.query(`
			SELECT b.*,
				COALESCE(physical.chapter_count, 0) AS chapter_count,
				CASE WHEN b.virtual=1 THEN COALESCE(virtual_counts.hadith_count, 0)
					ELSE COALESCE(physical.total_count, 0) - COALESCE(remarks.remark_count, 0)
				END AS hadith_count
			FROM books b
			LEFT JOIN (
				SELECT bookId, COUNT(DISTINCT CASE WHEN h1 > 0 THEN h1 END) AS chapter_count,
					COUNT(*) AS total_count
				FROM hadiths GROUP BY bookId
			) physical ON physical.bookId=b.id
			LEFT JOIN (
				SELECT bookId, COUNT(*) AS remark_count
				FROM hadiths WHERE remark<>0 GROUP BY bookId
			) remarks ON remarks.bookId=b.id
			LEFT JOIN (
				SELECT book_id, COUNT(*) AS hadith_count
				FROM v_hadiths_virtual_snapshot
				WHERE COALESCE(remark, 0)=0 GROUP BY book_id
			) virtual_counts ON virtual_counts.book_id=b.id
			ORDER BY b.ordinal`);
		var books = [];
		for (var row of rows)
			books.push(new Book(Books.normalizeBook(row, 'books')));
		return books;
	}

	static async reloadBooks() {
		var library = Library._singleton;
		var books = await Library._allBooks();
		library._books = runtime.books = books;
		await Books.refreshUnifiedCatalog();
		await Surahs.load();
		if (library._initialized === false)
			library._initialized = true;
		if (runtime.library === undefined)
			runtime.library = library;
		return books;
	}

	static _allGrades() {
		return runtime.query("SELECT * FROM grades ORDER BY id");
	}

	static _allGraders() {
		return runtime.query("SELECT * FROM graders ORDER BY id");
	}

}

function normalizeHeadingAttributes(h: Heading) {
	normalizeOneHeadingAttribute(h, 'id');
	normalizeOneHeadingAttribute(h, 'title_en');
	normalizeOneHeadingAttribute(h, 'title');
	normalizeOneHeadingAttribute(h, 'intro_en');
	normalizeOneHeadingAttribute(h, 'intro');
	normalizeOneHeadingAttribute(h, 'start');
	normalizeOneHeadingAttribute(h, 'count');
}

function applyQuranSurahMetadata(h: CorpusRecord) {
	var bookAlias = h.book_alias || '';
	if (bookAlias !== 'quran' || h.h1 === undefined || h.h1 === null)
		return;
	var surah = Surahs.surahs.find(function (item) {
		return Number(item.num) === Number(h.h1);
	});
	if (!surah)
		return;
	h.h1_title_en = surah.name_en || h.h1_title_en;
	h.h1_title = surah.name_ar || h.h1_title;
	h.surah_ayahs = surah.ayahs || h.surah_ayahs;
	h.surah_revelation = surah.revelation || h.surah_revelation;
	h.surah_aliases = surah.aliases || h.surah_aliases;
}

function normalizeOneHeadingAttribute(h: Heading, attr: string) {
	h[attr] = h[`h${h.level}_${attr}`];
}

export default {
	Record: CorpusRecord,
	Item,
	Heading,
	Subsection,
	Section,
	Chapter,
	Library,
	Book
};

export { CorpusRecord as Record, Item, Heading, Subsection, Section, Chapter, Library, Book };
