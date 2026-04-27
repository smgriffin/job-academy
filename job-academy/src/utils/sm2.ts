// Modified SM-2 — CLAUDE.md §12, refined for skill-level "study session" grading.
//
// Differs from textbook SM-2:
// - Two grades only: Pass and Again (not 0–5).
// - Again halves the interval and decrements reps; it does NOT reset to 1 day.
//   A struggling skill should slide back gracefully, not annihilate the
//   schedule a user spent days building.
// - EF drop on Again is gentler (-0.15 vs -0.32) and floored at 1.5
//   (vs textbook 1.3) so intervals stay reasonable for long study sessions.
// - Tracks consecutiveAgains so the Study list can quietly bottom-sort
//   leeched items (no badge — that's deliberate UX, not the algorithm).

export interface ReviewState {
  easeFactor: number;
  interval: number;
  repetitions: number;
  consecutiveAgains: number;
  lastReviewedAt: number | null;
  nextReviewAt: number | null;
}

export const MIN_EF = 1.5;
export const DEFAULT_EF = 2.5;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

// First and second pass intervals are fixed; subsequent passes scale by EF.
const FIRST_PASS_INTERVAL_DAYS = 1;
const SECOND_PASS_INTERVAL_DAYS = 4;

// Threshold for the "stuck" deprioritisation. No UI badge is shown — items
// past this threshold simply sort to the bottom of the Study list.
export const LEECH_THRESHOLD = 3;

export type SessionGrade = 'pass' | 'again';

export function newReviewState(now: number = Date.now()): ReviewState {
  return {
    easeFactor: DEFAULT_EF,
    interval: 0,
    repetitions: 0,
    consecutiveAgains: 0,
    lastReviewedAt: null,
    // Fresh leaves are due immediately so they show up in Study on first visit.
    nextReviewAt: now,
  };
}

/**
 * Apply a Pass/Again session grade to a ReviewState. Returns a new state.
 *
 * Pass:    interval × EF (or fixed for first/second pass), EF unchanged,
 *          repetitions += 1, consecutiveAgains reset to 0.
 * Again:   interval × 0.5 (min 1 day), repetitions = max(0, reps - 1),
 *          EF -= 0.15 (floor MIN_EF), consecutiveAgains += 1.
 */
export function applySessionGrade(
  prev: ReviewState,
  grade: SessionGrade,
  now: number = Date.now(),
): ReviewState {
  let { easeFactor, interval, repetitions, consecutiveAgains } = prev;

  if (grade === 'pass') {
    if (repetitions === 0) interval = FIRST_PASS_INTERVAL_DAYS;
    else if (repetitions === 1) interval = SECOND_PASS_INTERVAL_DAYS;
    else interval = Math.round(interval * easeFactor);
    repetitions += 1;
    consecutiveAgains = 0;
  } else {
    // Again: gentle pull-back, not a reset.
    interval = Math.max(1, Math.round(interval * 0.5));
    repetitions = Math.max(0, repetitions - 1);
    easeFactor = Math.max(MIN_EF, easeFactor - 0.15);
    consecutiveAgains += 1;
  }

  return {
    easeFactor,
    interval,
    repetitions,
    consecutiveAgains,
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

export function isLeeched(state: ReviewState | null): boolean {
  return state !== null && state.consecutiveAgains >= LEECH_THRESHOLD;
}
