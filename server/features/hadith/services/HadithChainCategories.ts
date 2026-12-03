import { normalizeClassification } from "./normalizeClassification.js";

const CATEGORIES = Object.freeze([
	Object.freeze({ key: 'muttasil', title_en: 'Muttaṣil', title: 'متصل' }),
	Object.freeze({ key: 'muallaq', title_en: 'Muʿallaq', title: 'معلق' }),
	Object.freeze({ key: 'mursal', title_en: 'Mursal', title: 'مرسل' }),
	Object.freeze({ key: 'munqati', title_en: 'Munqaṭiʿ', title: 'منقطع' })
]);

function parse(value: unknown) {
	const seen = new Set<string>();
	return String(value || '').split(/[,،·]/u).map(normalizeClassification).filter(Boolean).map(title => {
		const category = CATEGORIES.find(item => normalizeClassification(item.title) === title);
		return category || { key: title, title_en: title, title };
	}).filter(category => !seen.has(category.key) && seen.add(category.key));
}

export default { CATEGORIES, parse };
