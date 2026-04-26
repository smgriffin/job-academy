import { v4 as uuidv4 } from 'uuid';
import { db } from './db';
import type { Credential } from '../types';

export const SCHEMA_VERSION = 1;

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
  await db.credentials.update(id, {
    completed,
    completedAt: completed ? Date.now() : null,
  });
}

export async function getCredentialsBySkill(skillId: string): Promise<Credential[]> {
  const all = await db.credentials.toArray();
  return all.filter((c) => c.attachments.some((a) => a.skillId === skillId));
}

export async function getChildCredentials(parentId: string): Promise<Credential[]> {
  return db.credentials.where('parentCredentialId').equals(parentId).toArray();
}
