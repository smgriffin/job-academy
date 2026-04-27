import { z } from 'zod';
import type { ExportSchema, ReviewQueueItem, Skill } from '../types';
import { db } from '../storage/db';

export const CURRENT_SCHEMA_VERSION = 4;

export async function exportData(settings: { apiProvider: string; scaleFactor: number; concurrency: number }): Promise<ExportSchema> {
  const [jobDescriptions, skills, skillMentions, jobTitles, industries, credentials, reviewQueue] =
    await Promise.all([
      db.jobDescriptions.toArray(),
      db.skills.toArray(),
      db.skillMentions.toArray(),
      db.jobTitles.toArray(),
      db.industries.toArray(),
      db.credentials.toArray(),
      db.reviewQueue.toArray(),
    ]);

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: Date.now(),
    jobDescriptions,
    skills,
    skillMentions,
    jobTitles,
    industries,
    credentials,
    reviewQueue,
    settings: {
      apiProvider: settings.apiProvider as ExportSchema['settings']['apiProvider'],
      scaleFactor: settings.scaleFactor,
      concurrency: settings.concurrency,
      costEstimates: { totalUsd: 0, totalTokens: 0 },
    },
  };
}

export function downloadJSON(data: ExportSchema): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `job-academy-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// Zod schema for import validation
const ExportSchemaValidator = z.object({
  schemaVersion: z.number(),
  exportedAt: z.number(),
  jobDescriptions: z.array(z.object({
    id: z.string(),
    rawText: z.string(),
    userMetadata: z.object({
      jobTitle: z.string(),
      industry: z.string().nullable(),
      company: z.string().nullable(),
      sourceUrl: z.string().nullable(),
    }),
    status: z.enum(['pending', 'parsing', 'parsed', 'failed', 'reviewed']),
    extractedSkillIds: z.array(z.string()),
    addedAt: z.number(),
    parsedAt: z.number().nullable(),
    schemaVersion: z.number(),
    summary: z.object({
      extractedTitle: z.string(),
      extractedCompany: z.string().nullable(),
      extractedSeniority: z.string().nullable(),
      keyResponsibilities: z.array(z.string()),
    }).nullable().optional(),
  })),
  skills: z.array(z.object({
    id: z.string(),
    canonicalName: z.string(),
    aliases: z.array(z.string()),
    parentSkillId: z.string().nullable(),
    description: z.string().nullable(),
    manuallyAdded: z.boolean(),
    // v4 fields are optional in import for back-compat; backfilled on load.
    reviewState: z
      .object({
        easeFactor: z.number(),
        interval: z.number(),
        repetitions: z.number(),
        consecutiveAgains: z.number().optional(),
        lastReviewedAt: z.number().nullable(),
        nextReviewAt: z.number().nullable(),
      })
      .nullable()
      .optional(),
    completed: z.boolean().optional(),
    completedAt: z.number().nullable().optional(),
    createdAt: z.number(),
    schemaVersion: z.number(),
  })),
  skillMentions: z.array(z.object({
    id: z.string(),
    jobDescriptionId: z.string(),
    skillId: z.string(),
    originalPhrase: z.string(),
  })),
  jobTitles: z.array(z.object({
    id: z.string(),
    name: z.string(),
    // aliases + schemaVersion are optional in import for v2-or-older exports;
    // the migration runner backfills on load.
    aliases: z.array(z.string()).optional(),
    industryId: z.string().nullable(),
    description: z.string().nullable(),
    manuallyAdded: z.boolean(),
    schemaVersion: z.number().optional(),
  })),
  industries: z.array(z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    manuallyAdded: z.boolean(),
  })),
  credentials: z.array(z.object({
    id: z.string(),
    name: z.string(),
    notes: z.string().nullable(),
    parentCredentialId: z.string().nullable(),
    attachments: z.array(z.object({
      skillId: z.string(),
      weight: z.number(),
    })),
    completed: z.boolean(),
    completedAt: z.number().nullable(),
    manuallyAdded: z.boolean(),
    // v3 had reviewState here; v4 strips it. Accept it on import for back-compat
    // but silently drop it (the migration runner does the same on load).
    reviewState: z.unknown().optional(),
    schemaVersion: z.number(),
  })),
  reviewQueue: z.array(z.object({
    id: z.string(),
    type: z.enum(['skill_extraction', 'skill_merge', 'hierarchy_proposal', 'industry_grouping', 'job_title_merge', 'credential_weight']),
    payload: z.record(z.string(), z.unknown()),
    sourceJobDescriptionIds: z.array(z.string()).nullable(),
    status: z.enum(['pending', 'accepted', 'rejected', 'edited']),
    createdAt: z.number(),
  })),
  settings: z.object({
    apiProvider: z.enum(['anthropic', 'openai', 'gemini', 'ollama']),
    concurrency: z.number(),
    scaleFactor: z.number(),
    costEstimates: z.object({
      totalUsd: z.number(),
      totalTokens: z.number(),
    }),
  }),
});

export async function importData(json: string): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Invalid JSON file');
  }

  const result = ExportSchemaValidator.safeParse(parsed);
  if (!result.success) {
    throw new Error(`Import validation failed: ${result.error.message}`);
  }

  const data = result.data;

  // Clear existing data and replace with imported data
  await db.transaction('rw', [
    db.jobDescriptions, db.skills, db.skillMentions,
    db.jobTitles, db.industries, db.credentials, db.reviewQueue,
  ], async () => {
    await Promise.all([
      db.jobDescriptions.clear(),
      db.skills.clear(),
      db.skillMentions.clear(),
      db.jobTitles.clear(),
      db.industries.clear(),
      db.credentials.clear(),
      db.reviewQueue.clear(),
    ]);

    await Promise.all([
      db.jobDescriptions.bulkAdd(data.jobDescriptions.map(jd => ({
        ...jd,
        summary: jd.summary ?? null,
      }))),
      db.skills.bulkAdd(
        data.skills.map((sk) => ({
          ...sk,
          reviewState: (sk.reviewState ?? null) as Skill['reviewState'],
          completed: sk.completed ?? false,
          completedAt: sk.completedAt ?? null,
        })),
      ),
      db.skillMentions.bulkAdd(data.skillMentions),
      db.jobTitles.bulkAdd(
        data.jobTitles.map((jt) => ({
          ...jt,
          aliases: jt.aliases ?? [],
          schemaVersion: jt.schemaVersion ?? 3,
        })),
      ),
      db.industries.bulkAdd(data.industries),
      // v3→v4 strips credential.reviewState — discard if present in the import.
      db.credentials.bulkAdd(
        data.credentials.map((c) => {
          const { reviewState: _drop, ...rest } = c as { reviewState?: unknown };
          return rest as unknown as import('../types').Credential;
        }),
      ),
      // Imported review-queue payloads are validated as Record<string, unknown>;
      // their concrete shape per type is re-validated at the accept site.
      db.reviewQueue.bulkAdd(data.reviewQueue as unknown as ReviewQueueItem[]),
    ]);
  });
}
