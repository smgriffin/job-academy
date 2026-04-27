import { v4 as uuidv4 } from 'uuid';
import { db } from './db';
import type { JobDescription } from '../types';

export const SCHEMA_VERSION = 4;

export async function addJobDescription(
  rawText: string,
  userMetadata: JobDescription['userMetadata']
): Promise<JobDescription> {
  const jd: JobDescription = {
    id: uuidv4(),
    rawText,
    summary: null,
    userMetadata,
    status: 'pending',
    extractedSkillIds: [],
    addedAt: Date.now(),
    parsedAt: null,
    schemaVersion: SCHEMA_VERSION,
  };
  await db.jobDescriptions.add(jd);
  return jd;
}

export async function getAllJobDescriptions(): Promise<JobDescription[]> {
  return db.jobDescriptions.orderBy('addedAt').toArray();
}

export async function getJobDescription(id: string): Promise<JobDescription | undefined> {
  return db.jobDescriptions.get(id);
}

export async function updateJobDescription(
  id: string,
  updates: Partial<JobDescription>
): Promise<void> {
  await db.jobDescriptions.update(id, updates);
}

export async function deleteJobDescription(id: string): Promise<void> {
  await db.jobDescriptions.delete(id);
  // Also delete skill mentions for this JD
  await db.skillMentions.where('jobDescriptionId').equals(id).delete();
}

export async function getJobDescriptionsByTitle(jobTitle: string): Promise<JobDescription[]> {
  return db.jobDescriptions
    .filter((jd) => jd.userMetadata.jobTitle === jobTitle)
    .toArray();
}

export async function getParsedJobDescriptions(): Promise<JobDescription[]> {
  return db.jobDescriptions
    .filter((jd) => jd.status === 'parsed' || jd.status === 'reviewed')
    .toArray();
}
