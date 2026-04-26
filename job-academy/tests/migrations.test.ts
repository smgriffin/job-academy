import { describe, it, expect } from 'vitest';
import { _migrateRecordForTest, CURRENT_SCHEMA_VERSION, MigrationError } from '../src/migrations';

// CLAUDE.md §9: every migration tested with fixtures of old data.
// v1 ships with no migrations; these tests exercise the framework so future
// version bumps inherit a working test bed.

describe('migrations framework', () => {
  it('passes through records already at the current version', () => {
    const skill = {
      id: 's1',
      canonicalName: 'Python',
      aliases: [],
      parentSkillId: null,
      description: null,
      manuallyAdded: false,
      createdAt: 0,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };
    expect(_migrateRecordForTest(skill, 'skills')).toEqual(skill);
  });

  it('throws MigrationError for records with no registered migration', () => {
    const skill = {
      id: 's1',
      canonicalName: 'Python',
      aliases: [],
      parentSkillId: null,
      description: null,
      manuallyAdded: false,
      createdAt: 0,
      schemaVersion: 0, // no v0→v1 migration registered
    };
    expect(() => _migrateRecordForTest(skill, 'skills')).toThrow(MigrationError);
  });

  it('throws MigrationError for records from a newer schema', () => {
    const skill = {
      id: 's1',
      canonicalName: 'Python',
      aliases: [],
      parentSkillId: null,
      description: null,
      manuallyAdded: false,
      createdAt: 0,
      schemaVersion: CURRENT_SCHEMA_VERSION + 5,
    };
    expect(() => _migrateRecordForTest(skill, 'skills')).toThrow(/newer schema/);
  });
});
