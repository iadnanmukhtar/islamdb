import {
  Rating, State, checkParameters, clipParameters, createEmptyCard, default_w as DEFAULT_WEIGHTS,
  fsrs, generatorParameters, type Card
} from 'ts-fsrs';
import type { ReviewGrade } from '@hadithdb/quran-review-core';

type Grade = Exclude<ReviewGrade, 'skip'>;
type DateInput = Date | number | string | null | undefined;
type Count = string | number | null;
interface Progress {
  lifecycle_state: string;
  fsrs_state?: Count;
  stability?: Count;
  difficulty?: Count;
  review_count?: Count;
  fsrs_scheduled_days?: Count;
  fsrs_learning_steps?: Count;
  lapse_count?: Count;
  consecutive_successes?: Count;
  learning_progress?: string;
  last_reviewed_at?: DateInput;
  learning_last_worked_at?: DateInput;
  fully_memorized_at?: DateInput;
  next_review_at?: DateInput;
  updated_at?: DateInput;
}
interface GradedReview {
  surah_number: number;
  ayah_number: number;
  reviewed_at: Date | string;
  grade: Grade;
}
type Preferences = Record<string, unknown>;

const FSRS_VERSION = 6;
// FSRS difficulty is a 1-10 recall-difficulty score. Above 6, keep the
// user-facing lifecycle in Weak while FSRS continues scheduling the card.
const WEAK_DIFFICULTY_THRESHOLD = 6;
const CORE_STABILITY_THRESHOLD_DAYS = 730;
const CORE_DIFFICULTY_MAXIMUM = 2;
const GRADE_RATINGS = Object.freeze({
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy
});

export function clamp(minimum: number, maximum: number, value: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function normalizeTargetRetention(value: unknown) {
  const parsed = Number(value);
  return [0.8, 0.85, 0.9, 0.92, 0.95].includes(parsed) ? parsed : 0.9;
}

function choice<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const normalized = (value || '').toString().trim().toLowerCase();
  return allowed.find(item => item === normalized) ?? fallback;
}

function normalizeWeights(value: unknown) {
  if (!Array.isArray(value) || value.length !== 21) return null;
  const weights = value.map(Number);
  if (weights.some(weight => !Number.isFinite(weight))) return null;
  try {
    return Array.from(checkParameters(clipParameters(weights, 0, true)));
  } catch (err) {
    return null;
  }
}

function normalizeSettings(value?: Preferences | null) {
  const settings = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    targetRetention: normalizeTargetRetention(settings.targetRetention),
    learningSpeed: choice(settings.learningSpeed, ['slow', 'normal', 'fast'], 'normal'),
    intervalGrowth: choice(settings.intervalGrowth, ['conservative', 'standard', 'aggressive'], 'standard'),
    lapseRecovery: choice(settings.lapseRecovery, ['mild', 'standard', 'strict'], 'standard'),
    parameters: normalizeWeights(settings.parameters),
    optimizedAt: /^\d{4}-\d{2}-\d{2}T/.test((settings.optimizedAt || '').toString())
      ? String(settings.optimizedAt)
      : null
  };
}

function effectiveWeights(value?: Preferences) {
  const settings = normalizeSettings(value);
  const weights = Array.from(settings.parameters || DEFAULT_WEIGHTS);
  const initialStrength = {
    slow: [0.45, 1.1, 2.7, 6],
    normal: [0.75, 1.6, 3.5, 7],
    fast: [1, 2, 4.25, 9]
  }[settings.learningSpeed];
  initialStrength.forEach((weight, index) => { weights[index] = weight; });
  const growthMultiplier = { conservative: 0.78, standard: 1, aggressive: 1.25 }[settings.intervalGrowth];
  weights[8] += Math.log(growthMultiplier);
  const lapseMultiplier = { strict: 0.72, standard: 1, mild: 1.28 }[settings.lapseRecovery];
  weights[11] *= lapseMultiplier;
  return Array.from(checkParameters(clipParameters(weights, 0, true)));
}

function parameters(value?: Preferences) {
  const settings = normalizeSettings(value);
  return generatorParameters({
    request_retention: settings.targetRetention,
    w: effectiveWeights(settings),
    maximum_interval: 36500,
    enable_fuzz: false,
    enable_short_term: true,
    // Quran reviews use the FSRS 6 short-term model directly. This avoids a
    // second, fixed learning-step algorithm competing with the trained model.
    learning_steps: [],
    relearning_steps: []
  });
}

function intervalModifier(settings?: Preferences) {
  return fsrs(parameters(settings)).interval_modifier;
}

function validDate(value: DateInput, fallback: Date) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : fallback;
}

function inferredState(row: Progress): State {
  if (Number.isInteger(Number(row.fsrs_state)) && Number(row.fsrs_state) >= State.New
    && Number(row.fsrs_state) <= State.Relearning) return Number(row.fsrs_state);
  if (row.lifecycle_state === 'relearning') return State.Relearning;
  if (row.lifecycle_state === 'learning') return Number(row.review_count) > 0 ? State.Learning : State.New;
  return State.Review;
}

function cardFromRow(row: Progress | null, now: DateInput): Card {
  const current = validDate(now, new Date());
  const initialized = row && [State.Learning, State.Review, State.Relearning].includes(Number(row.fsrs_state))
    && Number(row.stability) > 0;
  if (!row || (!initialized && !row.last_reviewed_at && Number(row.review_count || 0) === 0)) return createEmptyCard(current);
  const lastReview = validDate(row.last_reviewed_at || row.learning_last_worked_at
    || row.fully_memorized_at || row.updated_at, current);
  return {
    due: validDate(row.next_review_at, current),
    stability: Math.max(0.001, Number(row.stability) || 0.001),
    difficulty: clamp(1, 10, Number(row.difficulty) || 5),
    elapsed_days: Math.max(0, Math.round((current.getTime() - lastReview.getTime()) / 86400000)),
    scheduled_days: Math.max(0, Number(row.fsrs_scheduled_days) || 0),
    learning_steps: Math.max(0, Number(row.fsrs_learning_steps) || 0),
    reps: Math.max(0, Number(row.review_count) || 0),
    lapses: Math.max(0, Number(row.lapse_count) || 0),
    state: inferredState(row),
    last_review: lastReview
  };
}

function lifecycleAfter(existing: Progress, grade: Grade, card: Card) {
  const coreEligible = ['review', 'weak', 'core'].includes(existing.lifecycle_state)
    && ['good', 'easy'].includes(grade)
    && Number(card.stability) > CORE_STABILITY_THRESHOLD_DAYS
    && Number(card.difficulty) < CORE_DIFFICULTY_MAXIMUM;
  if (coreEligible) return 'core';
  if (existing.lifecycle_state === 'weak') {
    return Number(card.difficulty) <= WEAK_DIFFICULTY_THRESHOLD
      && (grade === 'easy' || (grade === 'good' && Number(existing.consecutive_successes || 0) >= 1))
      ? 'review'
      : 'weak';
  }
  if (existing.lifecycle_state === 'learning') {
    return grade === 'easy' || (grade === 'good' && Number(existing.consecutive_successes || 0) >= 1)
      ? 'review'
      : 'learning';
  }
  if (grade === 'again' && existing.lifecycle_state !== 'learning') return 'relearning';
  if (Number(card.difficulty) > WEAK_DIFFICULTY_THRESHOLD) return 'weak';
  if (card.state === State.New || card.state === State.Learning) return 'learning';
  if (card.state === State.Relearning) return 'relearning';
  return 'review';
}

function schedule(existing: Progress, grade: Grade, settings?: Preferences, nowValue?: DateInput) {
  if (!GRADE_RATINGS[grade]) throw new TypeError('A schedulable review grade is required.');
  const now = validDate(nowValue, new Date());
  const before = cardFromRow(existing, now);
  const result = fsrs(parameters(settings)).next(before, now, GRADE_RATINGS[grade]);
  const card = result.card;
  const dueMs = Math.max(0, card.due.getTime() - now.getTime());
  const lifecycleState = lifecycleAfter(existing, grade, card);
  const scheduled = lifecycleState !== 'core';
  const graduated = ['learning', 'weak'].includes(existing.lifecycle_state) && lifecycleState === 'review';
  return {
    lifecycle_state: lifecycleState,
    learning_progress: graduated ? 'nearly_memorized'
      : existing.lifecycle_state === 'learning' && grade === 'again' ? 'started'
        : existing.lifecycle_state === 'learning' && grade === 'good' ? 'partial'
          : existing.lifecycle_state === 'learning' ? existing.learning_progress || 'started' : undefined,
    graduated,
    stability: card.stability,
    difficulty: card.difficulty,
    due: scheduled ? card.due : null,
    interval: scheduled ? Math.max(0, Math.round(dueMs / 86400000)) : 0,
    scheduled_days: scheduled ? Math.max(0, Number(card.scheduled_days) || Math.round(dueMs / 86400000)) : 0,
    learning_steps: Math.max(0, Number(card.learning_steps) || 0),
    fsrs_state: card.state,
    lapse_count: card.lapses,
    consecutive_successes: grade === 'again' || grade === 'hard' ? 0 : Number(existing.consecutive_successes || 0) + 1,
    relearning_step: card.state === State.Relearning ? 1 : 0,
    elapsed_days: result.log.elapsed_days,
    retrievability: before.stability > 0 ? fsrs(parameters(settings)).get_retrievability(before, now, false) : null
  };
}

function initialAssessment(lifecycleState: "weak" | "review" | "core", settings?: Preferences, nowValue?: DateInput) {
  const grade = ({ weak: 'hard', review: 'good', core: 'easy' } as const)[lifecycleState];
  if (!grade) throw new TypeError('Weak, Good, or Easy is required for an initial FSRS assessment.');
  const result = schedule({ lifecycle_state: 'learning', review_count: 0, consecutive_successes: 0 }, grade, settings, nowValue);
  return {
    stability: result.stability,
    difficulty: result.difficulty,
    next_review_at: lifecycleState === 'core' ? null : result.due,
    fsrs_state: result.fsrs_state,
    fsrs_scheduled_days: lifecycleState === 'core' ? 0 : result.scheduled_days,
    fsrs_learning_steps: result.learning_steps,
    fsrs_version: FSRS_VERSION
  };
}

async function optimize(reviewRows: GradedReview[]) {
  const { computeParameters, FSRSBindingItem, FSRSBindingReview } = await import("@open-spaced-repetition/binding");
  const byCard = new Map<string, GradedReview[]>();
  (reviewRows || []).forEach(row => {
    const key = `${Number(row.surah_number)}:${Number(row.ayah_number)}`;
    if (!byCard.has(key)) byCard.set(key, []);
    byCard.get(key)!.push(row);
  });
  const items: InstanceType<typeof FSRSBindingItem>[] = [];
  byCard.forEach(rows => {
    rows.sort((left, right) => new Date(left.reviewed_at).getTime() - new Date(right.reviewed_at).getTime());
    let previous: Date | null = null;
    const reviews = rows.map(row => {
      const reviewedAt = new Date(row.reviewed_at);
      const delta = previous ? Math.max(0, Math.round((reviewedAt.getTime() - previous.getTime()) / 86400000)) : 0;
      previous = reviewedAt;
      return new FSRSBindingReview(GRADE_RATINGS[row.grade], delta);
    });
    // The optimizer expects one training item for every outcome after the
    // first review, with that card's history included up to that outcome.
    for (let length = 2; length <= reviews.length; length += 1)
      items.push(new FSRSBindingItem(reviews.slice(0, length)));
  });
  const reviewCount = Array.from(byCard.values()).reduce((total, rows) => total + rows.length, 0);
  if (reviewCount < 100) {
    const err = new Error(`Personalization needs at least 100 graded reviews. You currently have ${reviewCount}.`);
    throw Object.assign(err, { status: 409 });
  }
  const optimized = await computeParameters(items, {
    enableShortTerm: true,
    numRelearningSteps: 0,
    timeout: 15000
  });
  return { parameters: normalizeWeights(optimized), reviewCount };
}

export default {
  CORE_DIFFICULTY_MAXIMUM,
  CORE_STABILITY_THRESHOLD_DAYS,
  FSRS_VERSION,
  WEAK_DIFFICULTY_THRESHOLD,
  effectiveWeights,
  initialAssessment,
  intervalModifier,
  normalizeSettings,
  optimize,
  parameters,
  schedule
};
