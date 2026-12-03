import { normalizeClassification } from "./normalizeClassification.js";

const ATTRIBUTIONS = Object.freeze([
	Object.freeze({ id: -1, key: 'unknown', title_en: 'No attribution', title: 'لا نعرف نسبته' }),
	Object.freeze({ id: 100, key: 'qudsi', title_en: 'Divine', title: 'قدسي' }),
	Object.freeze({ id: 200, key: 'marfu', title_en: 'Prophetic', title: 'مرفوع' }),
	Object.freeze({ id: 300, key: 'mawquf', title_en: 'Companion', title: 'موقوف' }),
	Object.freeze({ id: 400, key: 'maqtu', title_en: 'Successor', title: 'مقطوع' })
]);

function idForArabic(value: unknown) {
	const normalized = normalizeClassification(value);
	if (/^(?:حديث )?قدسي(?: |$)/u.test(normalized)) return 100;
	if (/^مرفوع(?: |$)/u.test(normalized)) return 200;
	if (/^موقوف(?: |$)/u.test(normalized)) return 300;
	if (/^مقطوع(?: |$)/u.test(normalized)) return 400;
	return -1;
}

function byId(id: unknown) {
	return ATTRIBUTIONS.find(attribution => attribution.id === Number(id)) || ATTRIBUTIONS[0];
}

export default { ATTRIBUTIONS, byId, idForArabic };
