import Surahs from "./Surahs.js";

type Heading = Record<string, unknown>;

interface OutlineItem {
	key: string;
	level: number;
	surah: number;
	section: number;
	title: string;
	start: number;
	end: number;
}
interface Section extends OutlineItem {
	subsections: (OutlineItem & { subsection: number })[];
}
interface Outline {
	surah: number;
	nameEn: string;
	nameAr: string;
	previousH1: ReturnType<typeof h1NavigationItem>;
	nextH1: ReturnType<typeof h1NavigationItem>;
	sections: Section[];
}

function text(value: unknown) {
	return value === undefined || value === null ? '' : value.toString().trim();
}

function headingTitle(heading: Heading, level: number) {
	return text(heading[`h${level}_title_en`]) || text(heading.title_en) ||
		text(heading[`h${level}_title`]) || text(heading.title);
}

function headingRange(heading: Heading, level: number) {
	const startValue = heading[`h${level}_start`] ?? heading.start;
	const startParts = text(startValue).split(':').map(Number);
	const count = Number(heading[`h${level}_count`] ?? heading.count);
	if (startParts.length !== 2 || !Number.isInteger(startParts[0]) ||
		!Number.isInteger(startParts[1]) || !Number.isInteger(count) || count <= 0)
		return null;
	return {
		surah: startParts[0],
		start: startParts[1],
		end: startParts[1] + count - 1
	};
}

function h1NavigationItem(surah: number) {
	const info = Surahs.find(surah);
	return info ? {
		number: Number(info.num),
		title: info.name_en || '',
		titleAr: info.name_ar || ''
	} : null;
}

function buildOutlines(surahNumbers: number[], headings: Heading[]) {
	const outlines: Record<number, Outline> = {};
	const sectionsBySurah = new Map<number, Map<number, Section>>();
	const requestedSurahs = new Set(surahNumbers);

	surahNumbers.forEach(function (surah) {
		const surahInfo = Surahs.find(surah);
		outlines[surah] = {
			surah: surah,
			nameEn: surahInfo?.name_en || '',
			nameAr: surahInfo?.name_ar || '',
			previousH1: h1NavigationItem(surah - 1),
			nextH1: h1NavigationItem(surah + 1),
			sections: []
		};
		sectionsBySurah.set(surah, new Map());
	});

	(headings || []).forEach(function (heading) {
		if (Number(heading.level) !== 2)
			return;
		const range = headingRange(heading, 2);
		const surah = Number(heading.h1);
		const sectionNumber = Number(heading.h2);
		if (!range || range.surah !== surah || !requestedSurahs.has(surah) ||
			!Number.isInteger(sectionNumber) || sectionNumber <= 0)
			return;
		const sectionsByNumber = sectionsBySurah.get(surah);
		if (!sectionsByNumber || sectionsByNumber.has(sectionNumber))
			return;
		const section: Section = {
			key: `${surah}.${sectionNumber}`,
			level: 2,
			surah: surah,
			section: sectionNumber,
			title: headingTitle(heading, 2) || `Passage ${sectionNumber}`,
			start: range.start,
			end: range.end,
			subsections: []
		};
		sectionsByNumber.set(sectionNumber, section);
		outlines[surah].sections.push(section);
	});

	(headings || []).forEach(function (heading) {
		if (Number(heading.level) !== 3)
			return;
		const range = headingRange(heading, 3);
		const surah = Number(heading.h1);
		const sectionNumber = Number(heading.h2);
		const subsectionNumber = Number(heading.h3);
		const section = sectionsBySurah.get(surah)?.get(sectionNumber);
		if (!range || range.surah !== surah || !section ||
			!Number.isInteger(subsectionNumber) || subsectionNumber <= 0)
			return;
		section.subsections.push({
			key: `${surah}.${sectionNumber}.${subsectionNumber}`,
			level: 3,
			surah: surah,
			section: sectionNumber,
			subsection: subsectionNumber,
			title: headingTitle(heading, 3) || `Subsection ${subsectionNumber}`,
			start: range.start,
			end: range.end
		});
	});

	Object.values(outlines).forEach(function (outline) {
		outline.sections.sort(function (a, b) {
			return a.start - b.start || a.end - b.end || a.section - b.section;
		});
		outline.sections.forEach(function (section) {
			section.subsections.sort(function (a, b) {
				return a.start - b.start || a.end - b.end || a.subsection - b.subsection;
			});
		});
	});

	return outlines;
}

export default { buildOutlines, };
