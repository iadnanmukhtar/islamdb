export function normalizeClassification(value: unknown) {
	return String(value || '')
		.normalize('NFKC')
		.replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/gu, '')
		.replace(/[إأآٱ]/gu, 'ا')
		.replace(/\s+/g, ' ')
		.trim();
}
