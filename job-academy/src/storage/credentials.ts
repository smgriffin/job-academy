import { v4 as uuidv4 } from 'uuid';
import { db } from './db';
import type { Credential } from '../types';
import { applySM2, newReviewState, type QualityGrade } from '../utils/sm2';

export const SCHEMA_VERSION = 2;

export async function addCredential(
  name: string,
  options: Partial<
    Pick<Credential, 'notes' | 'parentCredentialId' | 'attachments' | 'manuallyAdded'>
  > = {}
): Promise<Credential> {
  const credential: Credential = {
    id: uuidv4(),
    name,
    notes: options.notes ?? null,
    parentCredentialId: options.parentCredentialId ?? null,
    attachments: options.attachments ?? [],
    completed: false,
    completedAt: null,
    manuallyAdded: options.manuallyAdded ?? true,
    reviewState: null,
    schemaVersion: SCHEMA_VERSION,
  };
  await db.credentials.add(credential);
  return credential;
}

export async function getAllCredentials(): Promise<Credential[]> {
  return db.credentials.toArray();
}

export async function getCredential(id: string): Promise<Credential | undefined> {
  return db.credentials.get(id);
}

export async function updateCredential(id: string, updates: Partial<Credential>): Promise<void> {
  await db.credentials.update(id, updates);
}

export async function deleteCredential(id: string): Promise<void> {
  await db.credentials.delete(id);
}

export async function toggleCredentialComplete(id: string): Promise<void> {
  const cred = await db.credentials.get(id);
  if (!cred) return;
  const completed = !cred.completed;
  // §12 SM-2: enrol in spaced review on first completion. Removing reviewState
  // is up to the user via the panel; toggling back to incomplete preserves it.
  const reviewState =
    completed && cred.reviewState === null ? newReviewState() : cred.reviewState;
  await db.credentials.update(id, {
    completed,
    completedAt: completed ? Date.now() : null,
    reviewState,
  });
}

export async function gradeReview(id: string, quality: QualityGrade | number): Promise<Credential | null> {
  const cred = await db.credentials.get(id);
  if (!cred) return null;
  const prev = cred.reviewState ?? newReviewState();
  const next = applySM2(prev, quality);
  await db.credentials.update(id, { reviewState: next });
  return { ...cred, reviewState: next };
}

export async function setReviewEnrolment(id: string, enrolled: boolean): Promise<void> {
  const cred = await db.credentials.get(id);
  if (!cred) return;
  const reviewState = enrolled ? cred.reviewState ?? newReviewState() : null;
  await db.credentials.update(id, { reviewState });
}

export async function getDueReviews(now: number = Date.now()): Promise<Credential[]> {
  const all = await db.credentials.toArray();
  return all.filter((c) => c.reviewState !== null && c.reviewState.nextReviewAt !== null && c.reviewState.nextReviewAt <= now);
}

export async function getCredentialsBySkill(skillId: string): Promise<Credential[]> {
  const all = await db.credentials.toArray();
  return all.filter((c) => c.attachments.some((a) => a.skillId === skillId));
}

export async function getChildCredentials(parentId: string): Promise<Credential[]> {
  return db.credentials.where('parentCredentialId').equals(parentId).toArray();
}
