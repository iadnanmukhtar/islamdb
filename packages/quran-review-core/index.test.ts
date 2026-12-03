import test from "node:test";
import assert from "node:assert/strict";
import core from "./index.js";

test('validates canonical Quran references', () => {
  assert.deepStrictEqual(core.parseRefString('quran:2:286'), { surah: 2, ayah: 286 });
  assert.equal(core.parseRefString('2:287'), null);
});

test('normalizes native and web session request fields', () => {
  assert.deepStrictEqual(core.sessionRequestBody({ mode: 'page', pageNumber: 529, reviewUnit: 'passage', continueForward: true }), {
    mode: 'page', review_unit: 'passage', page_number: 529, continue_forward: true
  });
  assert.deepStrictEqual(core.sessionRequestBody({ mode: 'passage', start_ref: '1:1' }), {
    mode: 'passage', review_unit: 'ayah', surah_number: 1, start_ref: '1:1'
  });
});

test('builds idempotent grade payloads', () => {
  const body = core.gradeRequestBody({ grade: 'good', sessionId: 's1', attemptToken: 'a1', dayStart: '2026-08-11T05:00:00.000Z', durationSeconds: 4.6 });
  assert.deepStrictEqual(body, { grade: 'good', session_id: 's1', attempt_token: 'a1', day_start: '2026-08-11T05:00:00.000Z', duration_seconds: 5 });
});

test('normalizes the next remote item for local content lookup', () => {
  assert.partialDeepStrictEqual(core.nextItemTarget({ ayah: { surah_number: 2, ayah_number: 255, page_number: 42 } }), { complete: false, ref: '2:255', pageNumber: 42 });
  assert.deepStrictEqual(core.nextItemTarget({ complete: true }), { complete: true });
});

test('normalizes Quran Arabic with the web search rules', () => {
  assert.deepStrictEqual(core.quranSearchNormalizeArabic('ذَٰلِكَ الْكِتَابُ'), 'ذلك الكتاب');
  assert.deepStrictEqual(core.quranSearchNormalizeArabic('رَحْمَةٌ'), 'رحمت');
  assert.deepStrictEqual(core.quranSearchMatches(core.quranSearchNormalizeArabic('بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ'), 'الرحمن'), true);
});

test('builds canonical Quran Study paths', () => {
  assert.deepStrictEqual(core.quranStudyPath('2:255'), '/quran:2:255');
  assert.deepStrictEqual(core.quranStudyPath({ surah: 1, ayah: 7 }), '/quran:1:7');
  assert.deepStrictEqual(core.quranStudyPath('2:999'), '');
});

test('shares the four initial assessment stages', () => {
  assert.deepStrictEqual(core.INITIAL_ASSESSMENT_STAGES, [
    { state: 'learning', label: 'Learn' },
    { state: 'weak', label: 'Hard' },
    { state: 'review', label: 'Good' },
    { state: 'core', label: 'Easy' }
  ]);
});
