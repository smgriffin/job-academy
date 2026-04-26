import { v4 as uuidv4 } from 'uuid';
import { db } from './db';
import type { JobTitle, Industry } from '../types';

// Idempotent create-by-name: returns the existing record if one exists with a
// matching (case-insensitive) name, otherwise creates and returns a new one.

export async function ensureJobTitleByName(name: string): Promise<JobTitle> {
  const trimmed = name.trim();
  const all = await db.jobTitles.toArray();
  const existing = all.find((jt) => jt.name.toLowerCase() === trimmed.toLowerCase());
  if (existing) return existing;
  const created: JobTitle = {
    id: uuidv4(),
    name: trimmed,
    aliases: [],
    industryId: null,
    description: null,
    manuallyAdded: false,
    schemaVersion: 3,
  };
  await db.jobTitles.add(created);
  return created;
}

export async function ensureIndustryByName(name: string): Promise<Industry> {
  const trimmed = name.trim();
  const all = await db.industries.toArray();
  const existing = all.find((ind) => ind.name.toLowerCase() === trimmed.toLowerCase());
  if (existing) return existing;
  const created: Industry = {
    id: uuidv4(),
    name: trimmed,
    description: null,
    manuallyAdded: false,
  };
  await db.industries.add(created);
  return created;
}

export async function linkJobTitleToIndustry(jobTitleId: string, industryId: string): Promise<void> {
  await db.jobTitles.update(jobTitleId, { industryId });
}
