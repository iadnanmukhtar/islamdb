import { defaultTranslationAlias } from "../../../../shared/quran-translation.js";
import Books from "./Books.js";
type Book = (typeof runtime.books)[number];
interface Group {
 id: string; scope: string; value?: string; label: string; ordinal: number; aliases: string[];
}
import runtime from "../../../runtime.js";

// Use the author's death year when known, otherwise the publication year.
function sortYear(book: Book) {
	for (const value of [book.death, book.published_year]) {
		const match = String(value || '').match(/\d+/);
		if (match && Number(match[0]) > 0) return Number(match[0]);
	}
	return Infinity;
}

function compareDates(a: Book, b: Book) {
	return sortYear(a) - sortYear(b) || 0;
}

function translationCentury(book: Book) {
	return Math.ceil(Number(book.published_year) / 100);
}

function translationGroups(books: Book[]) {
	return [20, 21].map(century => ({
		id: `trans-${century}${century === 21 ? 'st' : 'th'}-century`, scope: 'trans', label: `${century}${century === 21 ? 'st' : 'th'} Century`, ordinal: century,
		aliases: books.filter(book => Number(book.hidden) !== 1 && translationCentury(book) === century)
			.slice().sort((a, b) => compareDates(a, b) || a.alias.localeCompare(b.alias)).map(book => book.alias)
	})).filter(group => group.aliases.length);
}

function modernTranslationShelf<T extends Book>(visibleBooks: T[]) {
	// The featured shelf starts with the default even when its publication predates 2001.
	return visibleBooks.filter(book => book.alias === defaultTranslationAlias || translationCentury(book) === 21)
		.sort((a, b) => Number(b.alias === defaultTranslationAlias) - Number(a.alias === defaultTranslationAlias)
			|| a.ordinal - b.ordinal || a.id - b.id);
}

// Group metadata belongs to each books row in properties.searchGroups.
function list(scope: string, books = runtime.books || [], { membershipOrder = false } = {}) {
	const groups = new Map<string, Group & { memberOrdinals: Record<string, number> }>();
	const byAlias = new Map(books.filter(Boolean).map(book => [book.alias, book]));
	for (const book of books) {
		if (!book || (Number(book.hidden) === 1 && !(scope === 'sharh' && book.type === 'sharh'))) continue;
		let memberships = Books.normalizeBookProperties(book.properties).searchGroups;
		if (typeof memberships === 'string' || Buffer.isBuffer(memberships)) {
			try { memberships = JSON.parse(memberships.toString()); } catch (_) { continue; }
		}
		for (const membership of Array.isArray(memberships) ? memberships : []) {
			if (!membership || typeof membership.id !== 'string' || typeof membership.label !== 'string' || (scope && membership.scope !== scope)) continue;
			if (!groups.has(membership.id)) groups.set(membership.id, { ...membership, value: membership.id, label: membership.scope === 'sharh' ? (byAlias.get(membership.hadithBookAlias)?.shortName_en || membership.label) : membership.label.replace(/\b[a-z]/g, (letter: string) => letter.toUpperCase()), aliases: [], memberOrdinals: {} });
			const group = groups.get(membership.id)!;
			if (!group.aliases.includes(book.alias)) group.aliases.push(book.alias);
			group.memberOrdinals[book.alias] = membership.memberOrdinal || 0;
		}
	}
	return Array.from(groups.values()).map(({ memberOrdinals, ...group }) => ({ ...group, aliases: group.aliases.sort((a, b) => (membershipOrder ? 0 : compareDates(byAlias.get(a)!, byAlias.get(b)!)) || memberOrdinals[a] - memberOrdinals[b]) })).sort((a, b) => (a.ordinal || 0) - (b.ordinal || 0) || a.label.localeCompare(b.label));
}

function expand(values: string[], scope: string, books?: Book[]) {
	const groups = new Map(list(scope, books).map(group => [group.id, group.aliases]));
	return Array.from(new Set((values || []).flatMap(value => groups.get(value) || [value])));
}

export default { list, expand, translationGroups, modernTranslationShelf, sortYear, compareDates };
