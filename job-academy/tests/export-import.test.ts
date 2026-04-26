import { describe, it, expect, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { db } from '../src/storage/db';
import { addJobDescription } from '../src/storage/jds';
import { addSkill } from '../src/storage/skills';
import { addCredential } from '../src/storage/credentials';
import { exportData, importData } from '../src/utils/export';
import { defaultSettings } from '../src/storage/db';

// CLAUDE.md §9 + §11.10: export → JSON → import produces identical state.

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

describe('export → import round trip', () => {
  it('preserves jds, skills, credentials', async () => {
    const jd = await addJobDescription('JD body', {
      jobTitle: 'Engineer',
      industry: null,
      company: 'Acme',
      sourceUrl: null,
    });
    const skill = await addSkill('Python', { aliases: ['py'] });
    const cred = await addCredential('DataCamp', {
      attachments: [{ skillId: skill.id, weight: 3 }],
    });

    const exported = await exportData(defaultSettings);
    const json = JSON.stringify(exported);

    // Wipe everything
    await Promise.all([
      db.jobDescriptions.clear(),
      db.skills.clear(),
      db.credentials.clear(),
    ]);

    await importData(json);

    const jds = await db.jobDescriptions.toArray();
    const skills = await db.skills.toArray();
    const creds = await db.credentials.toArray();

    expect(jds).toHaveLength(1);
    expect(jds[0]?.id).toBe(jd.id);
    expect(jds[0]?.userMetadata.company).toBe('Acme');
    expect(skills).toHaveLength(1);
    expect(skills[0]?.id).toBe(skill.id);
    expect(skills[0]?.aliases).toEqual(['py']);
    expect(creds).toHaveLength(1);
    expect(creds[0]?.id).toBe(cred.id);
    expect(creds[0]?.attachments).toEqual([{ skillId: skill.id, weight: 3 }]);
  });

  it('rejects malformed import JSON', async () => {
    await expect(importData('{"not": "valid"}')).rejects.toThrow(/validation/i);
    await expect(importData('not even json')).rejects.toThrow(/Invalid JSON/);
  });
});
