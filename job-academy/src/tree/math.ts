// Pure tree math functions — no side effects, no I/O, no global reads.
// All formulas implement section 5 of CLAUDE.md.

import type { Skill, SkillMention, JobDescription, Credential } from '../types';

// Minimum JDs per job title before the branch is shown (§5.1)
export const MIN_JDS_FOR_BRANCH = 3;

export const DEFAULT_SCALE_FACTOR = 10;

// Default size for manually-added skills with no JD support (§5.7)
export const MANUAL_SKILL_DEFAULT_SIZE = 1;

/**
 * Compute frequency for a (skill, jobTitle) pair.
 * frequency = mentionCount / totalJDs  (§5.1)
 */
export function computeFrequency(
  skillId: string,
  jobTitle: string,
  mentions: SkillMention[],
  jds: JobDescription[]
): number {
  const titleJDs = jds.filter(
    (jd) =>
      jd.userMetadata.jobTitle === jobTitle &&
      (jd.status === 'parsed' || jd.status === 'reviewed')
  );
  const totalJDs = titleJDs.length;
  if (totalJDs === 0) return 0;

  const titleJDIds = new Set(titleJDs.map((jd) => jd.id));

  // Count distinct JDs that mention this skill
  const mentionedJDIds = new Set(
    mentions
      .filter((m) => m.skillId === skillId && titleJDIds.has(m.jobDescriptionId))
      .map((m) => m.jobDescriptionId)
  );

  return mentionedJDIds.size / totalJDs;
}

/**
 * Compute bubble size for a (skill, jobTitle) pair.
 * size = frequency × SCALE_FACTOR  (§5.2)
 */
export function computeSize(
  skillId: string,
  jobTitle: string,
  mentions: SkillMention[],
  jds: JobDescription[],
  skill: Skill,
  scaleFactor: number = DEFAULT_SCALE_FACTOR
): number {
  if (skill.manuallyAdded) {
    const freq = computeFrequency(skillId, jobTitle, mentions, jds);
    if (freq === 0) return MANUAL_SKILL_DEFAULT_SIZE;
    return freq * scaleFactor;
  }
  const freq = computeFrequency(skillId, jobTitle, mentions, jds);
  return freq * scaleFactor;
}

/**
 * Compute the total completed weight for a skill, given completed credentials.
 * completedWeight = sum of attachment.weight for completed credentials targeting skillId  (§5.4)
 */
export function computeCompletedWeight(skillId: string, credentials: Credential[]): number {
  return credentials
    .filter((c) => c.completed)
    .reduce((sum, cred) => {
      const attachment = cred.attachments.find((a) => a.skillId === skillId);
      return sum + (attachment?.weight ?? 0);
    }, 0);
}

/**
 * Compute fill percentage for a (skill, jobTitle) pair.
 * fill_pct = min(1, completedWeight / size)  (§5.4)
 */
export function computeFillPct(
  skillId: string,
  jobTitle: string,
  mentions: SkillMention[],
  jds: JobDescription[],
  skill: Skill,
  credentials: Credential[],
  scaleFactor: number = DEFAULT_SCALE_FACTOR
): number {
  const size = computeSize(skillId, jobTitle, mentions, jds, skill, scaleFactor);
  if (size === 0) return 0;
  const completedWeight = computeCompletedWeight(skillId, credentials);
  return Math.min(1, completedWeight / size);
}

/**
 * Compute weighted parent fill percentage.
 * fill_pct(parent) = sum(child.fill_pct × child.size) / sum(child.size)  (§5.5)
 */
export function computeParentFillPct(
  children: Array<{ fillPct: number; size: number }>
): number {
  const totalSize = children.reduce((sum, c) => sum + c.size, 0);
  if (totalSize === 0) return 0;
  const weightedSum = children.reduce((sum, c) => sum + c.fillPct * c.size, 0);
  return weightedSum / totalSize;
}

/**
 * Get all unique job titles from parsed/reviewed JDs.
 */
export function getJobTitles(jds: JobDescription[]): string[] {
  const titles = new Set<string>();
  for (const jd of jds) {
    if (jd.status === 'parsed' || jd.status === 'reviewed') {
      titles.add(jd.userMetadata.jobTitle);
    }
  }
  return Array.from(titles);
}

/**
 * Get JD count per job title.
 */
export function getJDCountByTitle(jds: JobDescription[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const jd of jds) {
    if (jd.status === 'parsed' || jd.status === 'reviewed') {
      counts[jd.userMetadata.jobTitle] = (counts[jd.userMetadata.jobTitle] ?? 0) + 1;
    }
  }
  return counts;
}

/**
 * Check if a job title branch should be displayed (needs MIN_JDS_FOR_BRANCH).
 */
export function isBranchVisible(jobTitle: string, jds: JobDescription[]): boolean {
  const counts = getJDCountByTitle(jds);
  return (counts[jobTitle] ?? 0) >= MIN_JDS_FOR_BRANCH;
}

/**
 * Get all skills relevant to a given job title (mentioned in at least one JD for that title).
 */
export function getSkillsForJobTitle(
  jobTitle: string,
  jds: JobDescription[],
  mentions: SkillMention[],
  skills: Skill[]
): Skill[] {
  const titleJDs = jds.filter((jd) => jd.userMetadata.jobTitle === jobTitle);
  const titleJDIds = new Set(titleJDs.map((jd) => jd.id));
  const mentionedSkillIds = new Set(
    mentions.filter((m) => titleJDIds.has(m.jobDescriptionId)).map((m) => m.skillId)
  );
  return skills.filter((s) => mentionedSkillIds.has(s.id));
}

/**
 * Leaf test: a skill is a leaf iff no other skill names it as parent.
 * SRS attaches only to leaves (CLAUDE.md §12).
 */
export function isLeafSkill(skill: Skill, allSkills: Skill[]): boolean {
  return !allSkills.some((s) => s.parentSkillId === skill.id);
}

/**
 * Compute fill percentage for a job title as the weighted average over its top-level skills.
 */
export function computeJobTitleFillPct(
  jobTitle: string,
  jds: JobDescription[],
  mentions: SkillMention[],
  skills: Skill[],
  credentials: Credential[],
  scaleFactor: number = DEFAULT_SCALE_FACTOR
): number {
  const titleSkills = getSkillsForJobTitle(jobTitle, jds, mentions, skills);
  const topLevel = titleSkills.filter((s) => s.parentSkillId === null);

  const children = topLevel.map((s) => ({
    fillPct: computeFillPct(s.id, jobTitle, mentions, jds, s, credentials, scaleFactor),
    size: computeSize(s.id, jobTitle, mentions, jds, s, scaleFactor),
  }));

  return computeParentFillPct(children);
}
