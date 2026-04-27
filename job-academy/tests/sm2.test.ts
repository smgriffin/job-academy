import { describe, it, expect } from 'vitest';
import {
  applySessionGrade,
  newReviewState,
  isDue,
  daysUntilDue,
  isLeeched,
  MIN_EF,
  DEFAULT_EF,
  MS_PER_DAY,
  LEECH_THRESHOLD,
} from '../src/utils/sm2';

const NOW = 1_700_000_000_000;

describe('newReviewState', () => {
  it('starts with default ease, zero interval, due immediately', () => {
    const s = newReviewState(NOW);
    expect(s.easeFactor).toBe(DEFAULT_EF);
    expect(s.interval).toBe(0);
    expect(s.repetitions).toBe(0);
    expect(s.consecutiveAgains).toBe(0);
    expect(s.nextReviewAt).toBe(NOW);
  });
});

describe('applySessionGrade — Pass progression', () => {
  it('first pass sets interval to 1 day', () => {
    const s = applySessionGrade(newReviewState(NOW), 'pass', NOW);
    expect(s.interval).toBe(1);
    expect(s.repetitions).toBe(1);
    expect(s.nextReviewAt).toBe(NOW + MS_PER_DAY);
  });

  it('second pass sets interval to 4 days (tighter than textbook 6)', () => {
    let s = applySessionGrade(newReviewState(NOW), 'pass', NOW);
    s = applySessionGrade(s, 'pass', NOW);
    expect(s.interval).toBe(4);
    expect(s.repetitions).toBe(2);
  });

  it('third+ pass uses interval × easeFactor', () => {
    let s = applySessionGrade(newReviewState(NOW), 'pass', NOW); // i=1
    s = applySessionGrade(s, 'pass', NOW); // i=4
    const ef = s.easeFactor;
    s = applySessionGrade(s, 'pass', NOW); // i=round(4 * ef)
    expect(s.interval).toBe(Math.round(4 * ef));
    expect(s.repetitions).toBe(3);
  });

  it('pass leaves easeFactor unchanged', () => {
    let s = applySessionGrade(newReviewState(NOW), 'pass', NOW);
    s = applySessionGrade(s, 'pass', NOW);
    expect(s.easeFactor).toBe(DEFAULT_EF);
  });

  it('pass resets consecutiveAgains to 0', () => {
    let s = applySessionGrade(newReviewState(NOW), 'again', NOW);
    s = applySessionGrade(s, 'again', NOW);
    expect(s.consecutiveAgains).toBe(2);
    s = applySessionGrade(s, 'pass', NOW);
    expect(s.consecutiveAgains).toBe(0);
  });
});

describe('applySessionGrade — Again behaviour', () => {
  it('halves the interval, does NOT reset to 1 day', () => {
    // Build up to a 30-day interval.
    let s = applySessionGrade(newReviewState(NOW), 'pass', NOW);
    s = applySessionGrade(s, 'pass', NOW); // i=4
    s = { ...s, interval: 30 };           // simulate further progression
    s = applySessionGrade(s, 'again', NOW);
    expect(s.interval).toBe(15);
  });

  it('floors interval at 1 day even when previous was tiny', () => {
    let s = applySessionGrade(newReviewState(NOW), 'pass', NOW); // i=1
    s = applySessionGrade(s, 'again', NOW);
    expect(s.interval).toBe(1);
  });

  it('decrements repetitions, floored at 0', () => {
    let s = applySessionGrade(newReviewState(NOW), 'pass', NOW);
    s = applySessionGrade(s, 'pass', NOW);
    expect(s.repetitions).toBe(2);
    s = applySessionGrade(s, 'again', NOW);
    expect(s.repetitions).toBe(1);
    s = applySessionGrade(s, 'again', NOW);
    s = applySessionGrade(s, 'again', NOW);
    expect(s.repetitions).toBe(0);
  });

  it('drops easeFactor by 0.15 per Again, floored at MIN_EF', () => {
    let s = applySessionGrade(newReviewState(NOW), 'again', NOW);
    expect(s.easeFactor).toBeCloseTo(DEFAULT_EF - 0.15, 5);
    for (let i = 0; i < 50; i++) s = applySessionGrade(s, 'again', NOW);
    expect(s.easeFactor).toBe(MIN_EF);
  });

  it('increments consecutiveAgains', () => {
    let s = applySessionGrade(newReviewState(NOW), 'again', NOW);
    expect(s.consecutiveAgains).toBe(1);
    s = applySessionGrade(s, 'again', NOW);
    expect(s.consecutiveAgains).toBe(2);
  });
});

describe('isDue / daysUntilDue', () => {
  it('null state is never due', () => {
    expect(isDue(null, NOW)).toBe(false);
    expect(daysUntilDue(null, NOW)).toBe(Infinity);
  });

  it('fresh state is due immediately', () => {
    expect(isDue(newReviewState(NOW), NOW)).toBe(true);
  });

  it('after a pass, not due until interval elapses', () => {
    const s = applySessionGrade(newReviewState(NOW), 'pass', NOW);
    expect(isDue(s, NOW)).toBe(false);
    expect(isDue(s, NOW + MS_PER_DAY)).toBe(true);
  });
});

describe('isLeeched', () => {
  it('false until consecutiveAgains hits LEECH_THRESHOLD', () => {
    let s: ReturnType<typeof newReviewState> = newReviewState(NOW);
    for (let i = 0; i < LEECH_THRESHOLD - 1; i++) s = applySessionGrade(s, 'again', NOW);
    expect(isLeeched(s)).toBe(false);
    s = applySessionGrade(s, 'again', NOW);
    expect(isLeeched(s)).toBe(true);
  });

  it('clears as soon as a Pass arrives', () => {
    let s: ReturnType<typeof newReviewState> = newReviewState(NOW);
    for (let i = 0; i < LEECH_THRESHOLD; i++) s = applySessionGrade(s, 'again', NOW);
    expect(isLeeched(s)).toBe(true);
    s = applySessionGrade(s, 'pass', NOW);
    expect(isLeeched(s)).toBe(false);
  });
});
