import Dexie, { type Table } from 'dexie';
import type {
  JobDescription,
  Skill,
  SkillMention,
  JobTitle,
  Industry,
  Credential,
  ReviewQueueItem,
  Settings,
} from '../types';
import { LocalStorageDB } from './local-storage-db';

// CLAUDE.md §3.7: if IndexedDB fails (e.g. private browsing), fall back to a
// localStorage-backed shim so the user is never locked out of their data.

export class JobAcademyDB extends Dexie {
  jobDescriptions!: Table<JobDescription>;
  skills!: Table<Skill>;
  skillMentions!: Table<SkillMention>;
  jobTitles!: Table<JobTitle>;
  industries!: Table<Industry>;
  credentials!: Table<Credential>;
  reviewQueue!: Table<ReviewQueueItem>;
  settings!: Table<Settings & { id: string }>;

  constructor() {
    super('JobAcademyDB');

    this.version(1).stores({
      jobDescriptions: 'id, status, addedAt, [userMetadata.jobTitle]',
      skills: 'id, canonicalName, parentSkillId',
      skillMentions: 'id, jobDescriptionId, skillId',
      jobTitles: 'id, name',
      industries: 'id, name',
      credentials: 'id, parentCredentialId, completed',
      reviewQueue: 'id, type, status, createdAt',
      settings: 'id',
    });
  }
}

function indexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

interface DBStatus {
  backend: 'indexeddb' | 'localstorage';
  fallbackReason: string | null;
}

let _status: DBStatus = { backend: 'indexeddb', fallbackReason: null };

function buildDB(): JobAcademyDB | LocalStorageDB {
  if (!indexedDbAvailable()) {
    _status = { backend: 'localstorage', fallbackReason: 'IndexedDB unavailable in this browser' };
    return new LocalStorageDB();
  }
  try {
    return new JobAcademyDB();
  } catch (err) {
    _status = {
      backend: 'localstorage',
      fallbackReason: err instanceof Error ? err.message : String(err),
    };
    return new LocalStorageDB();
  }
}

// The two backends share the same surface for the methods our storage helpers
// use. The structural type below is what the rest of the app sees.
export const db = buildDB() as JobAcademyDB;

export function getDBStatus(): DBStatus {
  return _status;
}

const SETTINGS_ID = 'singleton';

export const defaultSettings: Settings = {
  apiProvider: 'anthropic',
  apiKey: '',
  concurrency: 3,
  scaleFactor: 10,
  costEstimates: {
    totalUsd: 0,
    totalTokens: 0,
  },
};

export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get(SETTINGS_ID);
  if (!row) return { ...defaultSettings };
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _id, ...settings } = row;
  return settings;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await db.settings.put({ id: SETTINGS_ID, ...settings });
}
