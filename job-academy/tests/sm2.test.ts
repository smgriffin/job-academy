import { describe, it, expect } from 'vitest';
import {
  applySM2,
  newReviewState,
  isDue,
  daysUntilDue,
  MIN_EF,
  DEFAULT_EF,
  MS_PER_DAY,
} from '../src/utils/sm2';

const NOW = 1_700_000_000_000;

describe('newReviewState', () => {
  it('starts with default ease, zero interval, due immediately', () => {
    const s = newReviewState(NOW);
    expect(s.easeFactor).toBe(DEFAULT_EF);
    expect(s.interval).toBe(0);
    expect(s.repetitions).toBe(0);
    expect(s.nextReviewAt).toBe(NOW);
  });
});

describe('applySM2 — pass progression', () => {
  it('first pass sets interval=1', () => {
    const s = applySM2(newReviewState(NOW), 4, NOW);
    expect(s.interval).toBe(1);
    expect(s.repetitions).toBe(1);
    expect(s.nextReviewAt).toBe(NOW + MS_PER_DAY);
  });

  it('second pass sets interval=6', () => {
    let s = applySM2(newReviewState(NOW), 4, NOW);
    s = applySM2(s, 4, NOW);
    expect(s.interval).toBe(6);
    expect(s.repetitions).toBe(2);
  });

  it('third+ pass uses interval × easeFactor', () => {
    let s = applySM2(newReviewState(NOW), 4, NOW); // i=1
    s = applySM2(s, 4, NOW); // i=6
    const beforeEf = s.easeFactor;
    s = applySM2(s, 4, NOW); // i=round(6 * ef)
    expect(s.interval).toBe(Math.round(6 * beforeEf));
    expect(s.repetitions).toBe(3);
  });
});

describe('applySM2 — fail behaviour', () => {
  it('resets repetitions and sets interval=1 on failure', () => {
    let s = applySM2(newReviewState(NOW), 5, NOW);
    s = applySM2(s, 5, NOW); // up to 6
    s = applySM2(s, 0, NOW); // forgot
    expect(s.interval).toBe(1);
    expect(s.repetitions).toBe(0);
  });

  it('still adjusts ease factor on failure', () => {
    const s = applySM2(newReviewState(NOW), 0, NOW);
    expect(s.easeFactor).toBeLessThan(DEFAULT_EF);
  });
});

describe('applySM2 — ease factor', () => {
  it('floors ease factor at MIN_EF', () => {
    let s = newReviewState(NOW);
    for (let i = 0; i < 50; i++) s = applySM2(s, 0, NOW);
    expect(s.easeFactor).toBe(MIN_EF);
  });

  it('quality 5 nudges ease factor up by 0.1', () => {
    const s = applySM2(newReviewState(NOW), 5, NOW);
    expect(s.easeFactor).toBeCloseTo(DEFAULT_EF + 0.1, 5);
  });

  it('quality 4 leaves ease factor unchanged (delta=0)', () => {
    const s = applySM2(newReviewState(NOW), 4, NOW);
    expect(s.easeFactor).toBeCloseTo(DEFAULT_EF, 5);
  });

  it('quality 3 lowers ease factor slightly', () => {
    const s = applySM2(newReviewState(NOW), 3, NOW);
    expect(s.easeFactor).toBeLessThan(DEFAULT_EF);
    expect(s.easeFactor).toBeGreaterThan(MIN_EF);
  });
});

describe('isDue / daysUntilDue', () => {
  it('null state is never due', () => {
    expect(isDue(null, NOW)).toBe(false);
    expect(daysUntilDue(null, NOW)).toBe(Infinity);
  });

  it('fresh state is due', () => {
    expect(isDue(newReviewState(NOW), NOW)).toBe(true);
    expect(daysUntilDue(newReviewState(NOW), NOW)).toBe(0);
  });

  it('after a pass, state is not due until interval elapses', () => {
    const s = applySM2(newReviewState(NOW), 4, NOW);
    expect(isDue(s, NOW)).toBe(false);
    expect(isDue(s, NOW + MS_PER_DAY)).toBe(true);
    expect(daysUntilDue(s, NOW)).toBe(1);
  });
});
