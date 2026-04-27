import { describe, it, expect } from 'vitest';
import {
  computeFrequency,
  computeSize,
  computeCompletedWeight,
  computeFillPct,
  computeParentFillPct,
  getJDCountByTitle,
  isBranchVisible,
  getSkillsForJobTitle,
  MIN_JDS_FOR_BRANCH,
  DEFAULT_SCALE_FACTOR,
  MANUAL_SKILL_DEFAULT_SIZE,
} from '../src/tree/math';
import type { Skill, SkillMention, JobDescription, Credential } from '../src/types';

// ─── Fixtures ───────────────────────────────────────────────────────────────

function makeJD(id: string, jobTitle: string, status: JobDescription['status'] = 'parsed'): JobDescription {
  return {
    id,
    rawText: 'job description text',
    summary: null,
    userMetadata: { jobTitle, industry: null, company: null, sourceUrl: null },
    status,
    extractedSkillIds: [],
    addedAt: 0,
    parsedAt: 0,
    schemaVersion: 1,
  };
}

function makeSkill(id: string, options: Partial<Skill> = {}): Skill {
  const base: Skill = {
    id,
    canonicalName: id,
    aliases: [],
    parentSkillId: null,
    description: null,
    manuallyAdded: false,
    reviewState: null,
    completed: false,
    completedAt: null,
    createdAt: 0,
    schemaVersion: 4,
  };
  return { ...base, ...options };
}

function makeMention(skillId: string, jobDescriptionId: string): SkillMention {
  return { id: `m-${skillId}-${jobDescriptionId}`, jobDescriptionId, skillId, originalPhrase: skillId };
}

function makeCredential(
  id: string,
  skillId: string,
  weight: number,
  completed = true
): Credential {
  return {
    id,
    name: id,
    notes: null,
    parentCredentialId: null,
    attachments: [{ skillId, weight }],
    completed,
    completedAt: completed ? Date.now() : null,
    manuallyAdded: true,
    schemaVersion: 4,
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('computeFrequency', () => {
  it('returns 0 when no JDs for the job title', () => {
    expect(computeFrequency('s1', 'Engineer', [], [])).toBe(0);
  });

  it('returns 1 when skill is in all JDs', () => {
    const jds = [makeJD('j1', 'Engineer'), makeJD('j2', 'Engineer')];
    const mentions = [makeMention('s1', 'j1'), makeMention('s1', 'j2')];
    expect(computeFrequency('s1', 'Engineer', mentions, jds)).toBe(1);
  });

  it('returns 0.5 when skill is in half the JDs', () => {
    const jds = [makeJD('j1', 'Engineer'), makeJD('j2', 'Engineer')];
    const mentions = [makeMention('s1', 'j1')];
    expect(computeFrequency('s1', 'Engineer', mentions, jds)).toBe(0.5);
  });

  it('counts multiple mentions in same JD only once (§5.1)', () => {
    const jds = [makeJD('j1', 'Engineer'), makeJD('j2', 'Engineer')];
    // Two mentions in same JD — should count as 1
    const mentions = [
      makeMention('s1', 'j1'),
      { ...makeMention('s1', 'j1'), id: 'm-dup' }, // duplicate JD reference
    ];
    expect(computeFrequency('s1', 'Engineer', mentions, jds)).toBe(0.5);
  });

  it('ignores JDs with non-parsed status', () => {
    const jds = [
      makeJD('j1', 'Engineer', 'parsed'),
      makeJD('j2', 'Engineer', 'pending'), // not counted
    ];
    const mentions = [makeMention('s1', 'j1')];
    expect(computeFrequency('s1', 'Engineer', mentions, jds)).toBe(1); // 1/1 parsed JDs
  });

  it('ignores JDs with different job title', () => {
    const jds = [makeJD('j1', 'Engineer'), makeJD('j2', 'Manager')];
    const mentions = [makeMention('s1', 'j1'), makeMention('s1', 'j2')];
    expect(computeFrequency('s1', 'Engineer', mentions, jds)).toBe(1); // only j1 counts for Engineer
  });
});

describe('computeSize', () => {
  it('equals frequency × scaleFactor (§5.2)', () => {
    const jds = [makeJD('j1', 'Engineer'), makeJD('j2', 'Engineer')];
    const mentions = [makeMention('s1', 'j1')]; // freq = 0.5
    const skill = makeSkill('s1');
    expect(computeSize('s1', 'Engineer', mentions, jds, skill, 10)).toBe(5);
  });

  it('returns MANUAL_SKILL_DEFAULT_SIZE for manually added skill with no JD support (§5.7)', () => {
    const jds = [makeJD('j1', 'Engineer')];
    const skill = makeSkill('s1', { manuallyAdded: true });
    expect(computeSize('s1', 'Engineer', [], jds, skill, 10)).toBe(MANUAL_SKILL_DEFAULT_SIZE);
  });

  it('uses custom scale factor', () => {
    const jds = [makeJD('j1', 'Engineer')];
    const mentions = [makeMention('s1', 'j1')]; // freq = 1.0
    const skill = makeSkill('s1');
    expect(computeSize('s1', 'Engineer', mentions, jds, skill, 5)).toBe(5);
  });
});

describe('computeCompletedWeight', () => {
  it('sums weights of completed credentials targeting the skill', () => {
    const creds = [
      makeCredential('c1', 's1', 3, true),
      makeCredential('c2', 's1', 2, true),
      makeCredential('c3', 's1', 5, false), // not completed
    ];
    expect(computeCompletedWeight('s1', creds)).toBe(5);
  });

  it('returns 0 when no completed credentials', () => {
    expect(computeCompletedWeight('s1', [])).toBe(0);
  });

  it('ignores credentials targeting other skills', () => {
    const creds = [
      makeCredential('c1', 's2', 4, true), // targets different skill
    ];
    expect(computeCompletedWeight('s1', creds)).toBe(0);
  });
});

describe('computeFillPct', () => {
  it('returns 0 when no completed credentials', () => {
    const jds = [makeJD('j1', 'Engineer')];
    const mentions = [makeMention('s1', 'j1')];
    const skill = makeSkill('s1');
    expect(computeFillPct('s1', 'Engineer', mentions, jds, skill, [], 10)).toBe(0);
  });

  it('returns correct fill percentage', () => {
    const jds = [makeJD('j1', 'Engineer'), makeJD('j2', 'Engineer')];
    const mentions = [makeMention('s1', 'j1'), makeMention('s1', 'j2')]; // freq = 1.0, size = 10
    const skill = makeSkill('s1');
    const creds = [makeCredential('c1', 's1', 5, true)]; // weight 5 out of size 10
    expect(computeFillPct('s1', 'Engineer', mentions, jds, skill, creds, 10)).toBe(0.5);
  });

  it('caps fill at 100% when credential weight exceeds size (§5.7)', () => {
    const jds = [makeJD('j1', 'Engineer')];
    const mentions = [makeMention('s1', 'j1')]; // freq = 1.0, size = 10
    const skill = makeSkill('s1');
    const creds = [makeCredential('c1', 's1', 15, true)]; // weight 15 > size 10
    expect(computeFillPct('s1', 'Engineer', mentions, jds, skill, creds, 10)).toBe(1);
  });

  it('returns 0 when size is 0', () => {
    const jds = [makeJD('j1', 'Engineer')];
    const skill = makeSkill('s1');
    const creds = [makeCredential('c1', 's1', 5, true)];
    // No mentions → freq = 0 → size = 0
    expect(computeFillPct('s1', 'Engineer', [], jds, skill, creds, 10)).toBe(0);
  });
});

describe('computeParentFillPct', () => {
  it('returns weighted average of children (§5.5)', () => {
    const children = [
      { fillPct: 1.0, size: 8 },
      { fillPct: 0.0, size: 2 },
    ];
    // (1.0 × 8 + 0.0 × 2) / 10 = 0.8
    expect(computeParentFillPct(children)).toBe(0.8);
  });

  it('returns 0 for empty children', () => {
    expect(computeParentFillPct([])).toBe(0);
  });

  it('equal-weight children produce simple average', () => {
    const children = [
      { fillPct: 0.4, size: 5 },
      { fillPct: 0.8, size: 5 },
    ];
    expect(computeParentFillPct(children)).toBe(0.6);
  });

  it('bigger children contribute more (§5.5)', () => {
    const children = [
      { fillPct: 1.0, size: 9 }, // big, fully done
      { fillPct: 0.0, size: 1 }, // small, empty
    ];
    const result = computeParentFillPct(children);
    expect(result).toBeGreaterThan(0.8);
    expect(result).toBe(0.9);
  });
});

describe('getJDCountByTitle', () => {
  it('counts only parsed/reviewed JDs', () => {
    const jds = [
      makeJD('j1', 'Engineer', 'parsed'),
      makeJD('j2', 'Engineer', 'reviewed'),
      makeJD('j3', 'Engineer', 'pending'), // not counted
      makeJD('j4', 'Manager', 'parsed'),
    ];
    const counts = getJDCountByTitle(jds);
    expect(counts['Engineer']).toBe(2);
    expect(counts['Manager']).toBe(1);
    expect(counts['pending']).toBeUndefined();
  });
});

describe('isBranchVisible', () => {
  it(`requires ${MIN_JDS_FOR_BRANCH} parsed JDs to be visible (§5.1)`, () => {
    const makeN = (n: number) =>
      Array.from({ length: n }, (_, i) => makeJD(`j${i}`, 'Engineer'));

    expect(isBranchVisible('Engineer', makeN(2))).toBe(false);
    expect(isBranchVisible('Engineer', makeN(3))).toBe(true);
    expect(isBranchVisible('Engineer', makeN(10))).toBe(true);
  });
});

describe('getSkillsForJobTitle', () => {
  it('returns only skills mentioned in JDs for that title', () => {
    const jds = [makeJD('j1', 'Engineer'), makeJD('j2', 'Manager')];
    const skills = [makeSkill('s1'), makeSkill('s2')];
    const mentions = [
      makeMention('s1', 'j1'),
      makeMention('s2', 'j2'),
    ];
    const result = getSkillsForJobTitle('Engineer', jds, mentions, skills);
    expect(result.map((s) => s.id)).toEqual(['s1']);
  });
});

describe('DEFAULT_SCALE_FACTOR', () => {
  it('is 10 (§5.2)', () => {
    expect(DEFAULT_SCALE_FACTOR).toBe(10);
  });
});
