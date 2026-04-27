import { v4 as uuidv4 } from 'uuid';
import { db } from './db';
import type { Skill, SkillMention } from '../types';

export const SCHEMA_VERSION = 4;

export async function addSkill(
  canonicalName: string,
  options: Partial<Pick<Skill, 'aliases' | 'parentSkillId' | 'description' | 'manuallyAdded'>> = {}
): Promise<Skill> {
  const skill: Skill = {
    id: uuidv4(),
    canonicalName,
    aliases: options.aliases ?? [],
    parentSkillId: options.parentSkillId ?? null,
    description: options.description ?? null,
    manuallyAdded: options.manuallyAdded ?? false,
    // SRS auto-enrolment is decided at the store layer based on leaf-ness;
    // a brand-new skill defaults to no review state until it's confirmed leaf.
    reviewState: null,
    completed: false,
    completedAt: null,
    createdAt: Date.now(),
    schemaVersion: SCHEMA_VERSION,
  };
  await db.skills.add(skill);
  return skill;
}

export async function getAllSkills(): Promise<Skill[]> {
  return db.skills.toArray();
}

export async function getSkill(id: string): Promise<Skill | undefined> {
  return db.skills.get(id);
}

export async function updateSkill(id: string, updates: Partial<Skill>): Promise<void> {
  await db.skills.update(id, updates);
}

export async function deleteSkill(id: string): Promise<void> {
  await db.skills.delete(id);
}

// SkillMention CRUD
export async function addSkillMention(
  jobDescriptionId: string,
  skillId: string,
  originalPhrase: string
): Promise<SkillMention> {
  const mention: SkillMention = {
    id: uuidv4(),
    jobDescriptionId,
    skillId,
    originalPhrase,
  };
  await db.skillMentions.add(mention);
  return mention;
}

export async function getAllSkillMentions(): Promise<SkillMention[]> {
  return db.skillMentions.toArray();
}

export async function getMentionsBySkill(skillId: string): Promise<SkillMention[]> {
  return db.skillMentions.where('skillId').equals(skillId).toArray();
}

export async function getMentionsByJD(jobDescriptionId: string): Promise<SkillMention[]> {
  return db.skillMentions.where('jobDescriptionId').equals(jobDescriptionId).toArray();
}

export async function deleteSkillMentionsForSkill(skillId: string): Promise<void> {
  await db.skillMentions.where('skillId').equals(skillId).delete();
}
