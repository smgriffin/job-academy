// SM-2 spaced-repetition — CLAUDE.md §12
//
// Pure functions. Given a current ReviewState and a recall-quality grade
// (0–5, classic SM-2), return the next ReviewState. The caller is responsible
// for persisting the result and surfacing nextReviewAt to the user.
//
// References:
//   Wozniak, P. A. (1990). The SuperMemo SM-2 algorithm.

export interface ReviewState {
  easeFactor: number;        // ≥ MIN_EF; default 2.5
  interval: number;          // days until next review
  repetitions: number;       // count of consecutive successful reviews
  lastReviewedAt: number | null;
  nextReviewAt: number | null;
}

export const MIN_EF = 1.3;
export const DEFAULT_EF = 2.5;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const PASS_THRESHOLD = 3;

export const QUALITY_GRADES = {
  forgot: 0,
  hard: 2,
  good: 4,
  easy: 5,
} as const satisfies Record<string, number>;

export type QualityGrade = (typeof QUALITY_GRADES)[keyof typeof QUALITY_GRADES];

export function newReviewState(now: number = Date.now()): ReviewState {
  return {
    easeFactor: DEFAULT_EF,
    interval: 0,
    repetitions: 0,
    lastReviewedAt: null,
    // Brand-new state is due immediately so the user sees it on first visit.
    nextReviewAt: now,
  };
}

/**
 * Apply SM-2 to a ReviewState given a recall quality grade.
 * Quality 0–5; <3 is a failure (reset interval); ≥3 progresses the schedule.
 */
export function applySM2(prev: ReviewState, quality: number, now: number = Date.now()): ReviewState {
  const q = Math.max(0, Math.min(5, Math.round(quality)));

  let { easeFactor, interval, repetitions } = prev;

  if (q < PASS_THRESHOLD) {
    repetitions = 0;
    interval = 1;
  } else {
    if (repetitions === 0) {
      interval = 1;
    } else if (repetitions === 1) {
      interval = 6;
    } else {
      interval = Math.round(interval * easeFactor);
    }
    repetitions += 1;
  }

  // Ease factor adjustment per SM-2 (applies on every grade, pass or fail).
  const efDelta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
  easeFactor = Math.max(MIN_EF, easeFactor + efDelta);

  return {
    easeFactor,
    interval,
    repetitions,
    lastReviewedAt: now,
    nextReviewAt: now + interval * MS_PER_DAY,
  };
}

export function isDue(state: ReviewState | null, now: number = Date.now()): boolean {
  if (!state || state.nextReviewAt === null) return false;
  return state.nextReviewAt <= now;
}

export function daysUntilDue(state: ReviewState | null, now: number = Date.now()): number {
  if (!state || state.nextReviewAt === null) return Infinity;
  return Math.ceil((state.nextReviewAt - now) / MS_PER_DAY);
}
