import { describe, it, expect, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { db } from '../src/storage/db';
import { addJobDescription, getAllJobDescriptions, deleteJobDescription } from '../src/storage/jds';
import { addSkill, getAllSkills, addSkillMention, getMentionsBySkill } from '../src/storage/skills';
import { addCredential, toggleCredentialComplete, getAllCredentials } from '../src/storage/credentials';
import { ensureJobTitleByName, ensureIndustryByName } from '../src/storage/taxonomy';

// CLAUDE.md §9: smoke tests for round-tripping objects through Dexie.

beforeEach(async () => {
  await Promise.all([
    db.jobDescriptions.clear(),
    db.skills.clear(),
    db.skillMentions.clear(),
    db.jobTitles.clear(),
    db.industries.clear(),
    db.credentials.clear(),
    db.reviewQueue.clear(),
  ]);
});

describe('jobDescriptions storage', () => {
  it('round-trips through add → getAll → delete', async () => {
    const jd = await addJobDescription('text', {
      jobTitle: 'Engineer',
      industry: null,
      company: null,
      sourceUrl: null,
    });
    const all = await getAllJobDescriptions();
    expect(all).toHaveLength(1);
    expect(all[0]?.id).toBe(jd.id);
    await deleteJobDescription(jd.id);
    expect(await getAllJobDescriptions()).toHaveLength(0);
  });

  it('cascade-deletes skill mentions for a JD', async () => {
    const jd = await addJobDescription('t', {
      jobTitle: 'Engineer',
      industry: null,
      company: null,
      sourceUrl: null,
    });
    const skill = await addSkill('Python');
    await addSkillMention(jd.id, skill.id, 'python');
    await deleteJobDescription(jd.id);
    expect(await getMentionsBySkill(skill.id)).toHaveLength(0);
  });
});

describe('skills storage', () => {
  it('persists skill with default options', async () => {
    const s = await addSkill('Python');
    const all = await getAllSkills();
    expect(all[0]?.canonicalName).toBe('Python');
    expect(all[0]?.id).toBe(s.id);
    expect(all[0]?.aliases).toEqual([]);
    expect(all[0]?.manuallyAdded).toBe(false);
  });
});

describe('credentials storage', () => {
  it('toggles completion idempotently', async () => {
    const c = await addCredential('Course');
    expect(c.completed).toBe(false);
    await toggleCredentialComplete(c.id);
    const after = (await getAllCredentials())[0];
    expect(after?.completed).toBe(true);
    expect(after?.completedAt).toBeTypeOf('number');
    await toggleCredentialComplete(c.id);
    const reverted = (await getAllCredentials())[0];
    expect(reverted?.completed).toBe(false);
    expect(reverted?.completedAt).toBeNull();
  });
});

describe('taxonomy', () => {
  it('ensureJobTitleByName is idempotent', async () => {
    const a = await ensureJobTitleByName('Engineer');
    const b = await ensureJobTitleByName('Engineer');
    expect(a.id).toBe(b.id);
  });

  it('ensureIndustryByName is case-insensitive', async () => {
    const a = await ensureIndustryByName('Technology');
    const b = await ensureIndustryByName('technology');
    expect(a.id).toBe(b.id);
  });
});
