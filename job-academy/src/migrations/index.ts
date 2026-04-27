// Schema migrations — CLAUDE.md §4.2
//
// Each migration takes a record at version N and returns a record at version N+1.
// runMigrations walks every persisted table on app load, applying migrations until
// every record reaches CURRENT_SCHEMA_VERSION. Missing or unknown versions throw.

import { db } from '../storage/db';

export const CURRENT_SCHEMA_VERSION = 4;

export type Migration<T> = (record: T) => T;

const VERSIONED_TABLES = [
  'jobDescriptions',
  'skills',
  'credentials',
  'jobTitles',
] as const;

type VersionedTable = (typeof VERSIONED_TABLES)[number];

// Per-version-bump migration registry, keyed by the FROM version.
// migrations[table][N] = the migration that takes a vN record to v(N+1).
const migrations: Record<VersionedTable, Record<number, Migration<unknown>>> = {
  jobDescriptions: {
    // v1 → v2: no-op (schema unchanged when SM-2 was added)
    1: (record) => ({ ...(record as object), schemaVersion: 2 }) as unknown,
    // v2 → v3: no-op (schema unchanged when JobTitle.aliases was added)
    2: (record) => ({ ...(record as object), schemaVersion: 3 }) as unknown,
    // v3 → v4: no-op (schema unchanged when SRS moved from credentials to skills)
    3: (record) => ({ ...(record as object), schemaVersion: 4 }) as unknown,
  },
  skills: {
    1: (record) => ({ ...(record as object), schemaVersion: 2 }) as unknown,
    2: (record) => ({ ...(record as object), schemaVersion: 3 }) as unknown,
    // v3 → v4: SRS host moves from credentials to skills. Backfill the new
    // fields; auto-enrolment of leaf skills happens at runtime, not migration.
    3: (record) => ({
      ...(record as object),
      reviewState: null,
      completed: false,
      completedAt: null,
      schemaVersion: 4,
    }) as unknown,
  },
  credentials: {
    // v1 → v2: add reviewState (was a v1 mistake — see v4 migration)
    1: (record) => ({
      ...(record as object),
      reviewState: null,
      schemaVersion: 2,
    }) as unknown,
    2: (record) => ({ ...(record as object), schemaVersion: 3 }) as unknown,
    // v3 → v4: strip reviewState; credentials are evidence, not flashcards.
    3: (record) => {
      const { reviewState: _drop, ...rest } = record as { reviewState?: unknown };
      return { ...rest, schemaVersion: 4 } as unknown;
    },
  },
  jobTitles: {
    // JobTitle didn't carry schemaVersion until v3.
    2: (record) => ({
      ...(record as object),
      aliases: ((record as { aliases?: string[] }).aliases ?? []),
      schemaVersion: 3,
    }) as unknown,
    3: (record) => ({ ...(record as object), schemaVersion: 4 }) as unknown,
  },
};

export class MigrationError extends Error {
  readonly table: string;
  readonly recordId: string;
  readonly fromVersion: number;
  constructor(message: string, table: string, recordId: string, fromVersion: number) {
    super(message);
    this.name = 'MigrationError';
    this.table = table;
    this.recordId = recordId;
    this.fromVersion = fromVersion;
  }
}

interface VersionedRecord {
  id: string;
  schemaVersion: number;
}

function migrateRecord<T extends VersionedRecord>(
  record: T,
  table: VersionedTable,
): T {
  let current = record;
  while (current.schemaVersion < CURRENT_SCHEMA_VERSION) {
    const migration = migrations[table][current.schemaVersion];
    if (!migration) {
      throw new MigrationError(
        `No migration registered for ${table} v${current.schemaVersion} → v${current.schemaVersion + 1}`,
        table,
        current.id,
        current.schemaVersion,
      );
    }
    const next = migration(current) as T;
    if (next.schemaVersion <= current.schemaVersion) {
      throw new MigrationError(
        `Migration for ${table} did not advance schemaVersion`,
        table,
        current.id,
        current.schemaVersion,
      );
    }
    current = next;
  }
  if (current.schemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new MigrationError(
      `Record from a newer schema (v${current.schemaVersion}) than this build (v${CURRENT_SCHEMA_VERSION}) — refusing to downgrade`,
      table,
      current.id,
      current.schemaVersion,
    );
  }
  return current;
}

export async function runMigrations(): Promise<{ migrated: number }> {
  let migrated = 0;
  for (const table of VERSIONED_TABLES) {
    const all = await db.table<VersionedRecord>(table).toArray();
    for (const raw of all) {
      // jobTitles didn't carry a schemaVersion field before v3 — treat any
      // pre-existing row without one as v2 so the v2→v3 migration runs.
      const record =
        table === 'jobTitles' && typeof raw.schemaVersion !== 'number'
          ? { ...raw, schemaVersion: 2 }
          : raw;
      if (record.schemaVersion === CURRENT_SCHEMA_VERSION) continue;
      const next = migrateRecord(record, table);
      await db.table(table).put(next);
      migrated++;
    }
  }
  return { migrated };
}

// Public for tests: migrate a single record without touching the DB.
export function _migrateRecordForTest<T extends VersionedRecord>(
  record: T,
  table: VersionedTable,
): T {
  return migrateRecord(record, table);
}
