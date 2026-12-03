export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy' | 'skip';
export type ReviewMode = 'regular' | 'surah' | 'page' | 'passage';
export interface QuranRef { surah: number; ayah: number }
interface NextReviewItem {
  complete?: boolean;
  ayah?: { surah_number?: unknown; ayah_number?: unknown; page_number?: unknown; retry?: unknown };
  passage?: { refs?: unknown[] };
}
interface GradeRequest {
  grade: ReviewGrade;
  sessionId: string;
  attemptToken: string;
  dayStart?: string;
  durationSeconds?: number;
}

export const CANONICAL_AYAH_COUNTS = Object.freeze([
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128,
  111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73,
  54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60,
  49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52,
  44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19,
  26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7,
  3, 6, 3, 5, 4, 5, 6
]);
export const REVIEW_GRADES = Object.freeze(['again', 'hard', 'good', 'easy', 'skip']);
export const LIFECYCLE_STATE_LABELS: Readonly<Record<string, string>> = Object.freeze({ later: 'Later', learning: 'Learning', weak: 'Hard', review: 'Good', core: 'Easy', relearning: 'Hard', suspended: 'Paused' });
export const USER_SELECTABLE_LIFECYCLE_STATES = Object.freeze(['later', 'learning', 'weak', 'review', 'core', 'suspended']);
export const INITIAL_ASSESSMENT_STAGES = Object.freeze([
  Object.freeze({ state: 'learning', label: 'Learn' }),
  Object.freeze({ state: 'weak', label: 'Hard' }),
  Object.freeze({ state: 'review', label: 'Good' }),
  Object.freeze({ state: 'core', label: 'Easy' })
]);
const QURAN_DAGGER_ALIF_FIXED_WORDS = Object.freeze([
  ['هاذا', 'هذا'], ['هاذه', 'هذه'], ['ذالك', 'ذلك'], ['ذالكم', 'ذلكم'],
  ['اولايك', 'اولئك'], ['اوليك', 'اولئك'], ['هاولا', 'هولا']
]);
const ARABIC_DIACRITICS = /[\u0600-\u061f\u064b-\u0652\u0657-\u065f\u066b-\u066d\u06d6-\u06ed\u08d3-\u08ff]/g;

function reviewError(message: string, status?: number) {
  return Object.assign(new Error(message), { status: status || 400 });
}

export function strictInteger(value: unknown) {
  if (typeof value === 'number') return Number.isSafeInteger(value) ? value : null;
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  if (!/^(0|[1-9]\d*)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function parseRef(surahValue: unknown, ayahValue: unknown) {
  const surah = strictInteger(surahValue);
  const ayah = strictInteger(ayahValue);
  if (!surah || !ayah || surah > CANONICAL_AYAH_COUNTS.length || ayah > CANONICAL_AYAH_COUNTS[surah - 1]) return null;
  return { surah, ayah };
}

export function parseRefString(value: unknown) {
  const parts = (value || '').toString().replace(/^quran:/i, '').split(':');
  return parts.length === 2 ? parseRef(parts[0], parts[1]) : null;
}

export function normalizeArabic(value: unknown, keepHamzah = false) {
  let text = (value || '').toString();
  text = text.replace(/ى\u0670/g, 'ا').replace(/ي\u0670/g, 'ا').replace(/\u0670/g, 'ا').replace(/ا+/g, 'ا').replace(/\u0656/g, 'ي');
  text = text.replace(ARABIC_DIACRITICS, '').replace(/ـ/g, '')
    .replace(/\u0675/g, 'ءا').replace(/\u0676/g, 'ءو').replace(/\u0678/g, 'ءى')
    .replace(/ٱ/g, 'ا').replace(/ى(?=$|[^\p{L}\p{M}\d])/gu, 'ا').replace(/ى/g, 'ي');
  if (keepHamzah) {
    return text.replace(/([آ]|ا\u0653)/g, 'ءا').replace(/[أإؤئ]/g, 'ء').replace(/[اوي][\u0654\u0655\u0674]/g, 'ء');
  }
  return text.replace(/ء/g, '').replace(/[\u0654\u0655\u0674]/g, '')
    .replace(/([آأإٲٳٵ]|ا[\u0653\u0654\u0655\u0674]|\u0654?ا)/g, 'ا')
    .replace(/(ؤ|و[\u0653\u0654\u0655\u0674])/g, 'و').replace(/(ئ|ي[\u0653\u0654\u0655\u0674])/g, 'ي');
}

export function quranSearchNormalizeArabic(value: unknown) {
  let text = normalizeArabic((value || '').toString().trim(), false);
  QURAN_DAGGER_ALIF_FIXED_WORDS.forEach(pair => {
    const re = new RegExp(`(^|[^\\p{L}\\p{M}\\d])${pair[0]}(?=$|[^\\p{L}\\p{M}\\d])`, 'gu');
    text = text.replace(re, `$1${pair[1]}`);
  });
  return text.replace(/ة(?=$|[^\p{L}\p{M}\d])/gu, 'ت').replace(/يي/g, 'ي');
}

function arabicTokens(value: string) {
  return (value || '').toString().split(/[^\p{L}\p{M}\d]+/gu).filter(Boolean);
}

function stripArabicAffixes(value: string) {
  let text = value || '';
  if (text.length > 3) text = text.replace(/^(ا|ال|ف|ب|و|س|ت|ن|ء|أ|إ|ي|ك|ل)/, '');
  if (text.length > 3) text = text.replace(/(ة|ه|هم|هما|كم|ك|كما|تم|ن|نا|ي|تما|وا|ا|ون|ين|و)$/, '');
  return text;
}

function disemvowelArabic(value: string) {
  return normalizeArabic((value || '').toString().replace(/[^ \p{L}\p{M}\d]+/gu, ''), true)
    .replace(/( |^)ال([^\s]{3,})( |$)/gu, '$1$2$3').replace(/( |^)وال([^\s]{3,})( |$)/gu, '$1$2$3')
    .replace(/( |^)فال([^\s]{3,})( |$)/gu, '$1$2$3').replace(/( |^)و([^\s]{3,})( |$)/gu, '$1$2$3')
    .replace(/( |^)ف([^\s]{3,})( |$)/gu, '$1$2$3').replace(/( |^)([^\s]{2,})(ات|ان|ين|ون)( |$)/gu, '$1$2$4')
    .replace(/[ة]/g, 'ت').replace(/[ايو]/g, '').replace(/ +/gu, ' ').trim();
}

function quranArabicTokenVariants(token: string) {
  const variants = new Set<string>();
  token = (token || '').toString().trim();
  if (!token) return [];
  variants.add(token);
  const stripped = stripArabicAffixes(token);
  if (stripped.length >= 3) variants.add(stripped);
  const disemvoweled = disemvowelArabic(token);
  if (disemvoweled.length >= 3) variants.add(disemvoweled);
  return Array.from(variants);
}

function quranArabicTokenMatches(normalizedText: string, token: string) {
  if (normalizedText.includes(token)) return true;
  if (token.length < 3) return false;
  const tokenVariants = quranArabicTokenVariants(token);
  return arabicTokens(normalizedText).some(word => {
    const wordVariants = quranArabicTokenVariants(word);
    return tokenVariants.some(left => wordVariants.some(right => right.includes(left)));
  });
}

export function quranSearchMatches(normalizedText: string, query: string) {
  const normalizedQuery = quranSearchNormalizeArabic(query);
  if (!normalizedQuery) return false;
  if (normalizedText.includes(normalizedQuery)) return true;
  return arabicTokens(normalizedQuery).every(token => quranArabicTokenMatches(normalizedText, token));
}

export function quranStudyPath(value: string | QuranRef) {
  const ref = typeof value === 'object' && value
    ? parseRef(value.surah, value.ayah)
    : parseRefString(value);
  return ref ? `/quran:${ref.surah}:${ref.ayah}` : '';
}

export function localDayStart(dateValue?: Date | string | number) {
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue === undefined ? Date.now() : dateValue);
  if (!Number.isFinite(date.getTime())) throw reviewError('A valid review date is required.');
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).toISOString();
}

export function reviewSessionRequest(options?: Record<string, unknown>) {
  const source = options || {};
  const rawMode = source.mode === undefined ? 'regular' : (source.mode || '').toString().trim().toLowerCase();
  if (!['regular', 'surah', 'page', 'passage'].includes(rawMode))
    throw reviewError('Mudhakkir mode must be regular, surah, page, or passage.');
  if (rawMode === 'regular')
    return { mode: 'regular', reviewUnit: 'ayah', surahNumber: null, pageLimit: null, pageNumber: null, startRef: null, continueForward: false };
  const reviewUnit = (source.reviewUnit || source.review_unit || 'ayah').toString().trim().toLowerCase();
  if (!['ayah', 'passage'].includes(reviewUnit))
    throw reviewError('Choose āyah-by-āyah or passage-by-passage review.');
  const continueForward = source.continueForward === true || source.continue_forward === true;
  if (rawMode === 'passage') {
    const startRef = parseRefString(source.startRef || source.start_ref);
    if (!startRef) throw reviewError('A valid Quran ayah is required for a passage review.');
    return { mode: 'passage', reviewUnit, surahNumber: startRef.surah, pageLimit: null, pageNumber: null, startRef: `${startRef.surah}:${startRef.ayah}`, continueForward };
  }
  if (rawMode === 'page') {
    const pageNumber = strictInteger(source.pageNumber === undefined ? source.page_number : source.pageNumber);
    if (!pageNumber || pageNumber > 604) throw reviewError('A valid Mushaf page from 1 through 604 is required for a page review.');
    return { mode: 'page', reviewUnit, surahNumber: null, pageLimit: null, pageNumber, startRef: null, continueForward };
  }
  const ref = parseRef(source.surahNumber === undefined ? source.surah_number : source.surahNumber, 1);
  if (!ref) throw reviewError('A valid surah is required for a surah review.');
  const reviewType = (source.reviewType || source.review_type || '').toString().trim().toLowerCase();
  if (!['all', 'regular'].includes(reviewType)) throw reviewError('Choose all āyāt or regular review for this surah review.');
  return { mode: 'surah', reviewUnit, surahNumber: ref.surah, reviewType, pageLimit: reviewType === 'all' ? null : 0, pageNumber: null, startRef: null, continueForward };
}

export function sessionRequestBody(options?: Record<string, unknown>) {
  const request = reviewSessionRequest(options);
  const body: Record<string, string | number | boolean> = { mode: request.mode };
  if (request.reviewUnit) body.review_unit = request.reviewUnit;
  if (request.surahNumber) body.surah_number = request.surahNumber;
  if (request.reviewType) body.review_type = request.reviewType;
  if (request.pageNumber) body.page_number = request.pageNumber;
  if (request.startRef) body.start_ref = request.startRef;
  if (request.continueForward) body.continue_forward = true;
  return body;
}

export function gradeRequestBody(options: GradeRequest) {
  const source: Partial<GradeRequest> = options || {};
  const grade = (source.grade || '').toString().toLowerCase();
  if (!REVIEW_GRADES.some(value => value === grade)) throw reviewError('A valid review grade is required.');
  if (!source.sessionId || !source.attemptToken) throw reviewError('The active review attempt is required.', 409);
  return {
    grade,
    session_id: source.sessionId,
    attempt_token: source.attemptToken,
    day_start: source.dayStart || localDayStart(),
    duration_seconds: Math.max(0, Math.round(Number(source.durationSeconds) || 0))
  };
}

export function nextItemTarget(result?: NextReviewItem | null) {
  if (!result || result.complete || !result.ayah) return { complete: true };
  const ayah = result.ayah;
  const ref = parseRef(ayah.surah_number, ayah.ayah_number);
  if (!ref) throw reviewError('The server returned an invalid Quran reference.', 502);
  const pageNumber = strictInteger(ayah.page_number) || 1;
  return {
    complete: false,
    ref: `${ref.surah}:${ref.ayah}`,
    surah: ref.surah,
    ayah: ref.ayah,
    pageNumber,
    retry: ayah.retry === true || ayah.retry === 1,
    passageRefs: result.passage && Array.isArray(result.passage.refs) ? result.passage.refs.filter(value => parseRefString(value)) : []
  };
}


const reviewCore = { CANONICAL_AYAH_COUNTS, REVIEW_GRADES, LIFECYCLE_STATE_LABELS, USER_SELECTABLE_LIFECYCLE_STATES, INITIAL_ASSESSMENT_STAGES, strictInteger, parseRef, parseRefString, normalizeArabic, quranSearchNormalizeArabic, quranSearchMatches, quranStudyPath, localDayStart, reviewSessionRequest, sessionRequestBody, gradeRequestBody, nextItemTarget };
Object.assign(globalThis, { HadithDbQuranReview: reviewCore });
export default reviewCore;
