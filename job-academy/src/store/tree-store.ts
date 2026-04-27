import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import type { Skill, SkillMention, Credential, JobTitle, Industry } from '../types';
import { db } from '../storage/db';
import {
  getAllSkills,
  getAllSkillMentions,
  addSkill as addSkillRow,
  updateSkill as updateSkillRow,
  deleteSkill as deleteSkillRow,
} from '../storage/skills';
import {
  getAllCredentials,
  addCredential as addCredentialRow,
  updateCredential as updateCredentialRow,
  deleteCredential as deleteCredentialRow,
  toggleCredentialComplete,
} from '../storage/credentials';
import { useUndoStore } from './undo-store';
import { isLeafSkill } from '../tree/math';
import { applySessionGrade, newReviewState, type SessionGrade } from '../utils/sm2';

interface TreeStore {
  skills: Skill[];
  skillMentions: SkillMention[];
  credentials: Credential[];
  jobTitles: JobTitle[];
  industries: Industry[];
  loaded: boolean;

  load: () => Promise<void>;

  addSkill: (
    canonicalName: string,
    options?: Partial<Pick<Skill, 'aliases' | 'parentSkillId' | 'description' | 'manuallyAdded'>>,
  ) => Promise<Skill>;
  updateSkill: (id: string, updates: Partial<Skill>) => Promise<void>;
  deleteSkill: (id: string) => Promise<void>;
  // Skill-level SRS (CLAUDE.md §12 v2). Auto-enrolment is handled by load().
  gradeSkill: (id: string, grade: SessionGrade) => Promise<void>;
  markSkillComplete: (id: string) => Promise<void>;
  unmarkSkillComplete: (id: string) => Promise<void>;

  addCredential: (
    name: string,
    options?: Partial<
      Pick<Credential, 'notes' | 'parentCredentialId' | 'attachments' | 'manuallyAdded'>
    >,
  ) => Promise<Credential>;
  updateCredential: (id: string, updates: Partial<Credential>) => Promise<void>;
  deleteCredential: (id: string) => Promise<void>;
  toggleComplete: (id: string) => Promise<void>;

  addJobTitle: (name: string, industryId?: string | null) => Promise<JobTitle>;
  updateJobTitle: (id: string, updates: Partial<JobTitle>) => Promise<void>;
  deleteJobTitle: (id: string) => Promise<void>;
  addIndustry: (name: string) => Promise<Industry>;
  updateIndustry: (id: string, updates: Partial<Industry>) => Promise<void>;
  deleteIndustry: (id: string) => Promise<void>;

  bulkAddSkillMentions: (mentions: Omit<SkillMention, 'id'>[]) => Promise<void>;
}

function newId(): string {
  return uuidv4();
}

// BFS down the parentSkillId graph to find every descendant of a skill.
function collectDescendantIds(rootId: string, allSkills: Skill[]): string[] {
  const out: string[] = [];
  const queue = [rootId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const child of allSkills) {
      if (child.parentSkillId === cur) {
        out.push(child.id);
        queue.push(child.id);
      }
    }
  }
  return out;
}

export const useTreeStore = create<TreeStore>((set, get) => ({
  skills: [],
  skillMentions: [],
  credentials: [],
  jobTitles: [],
  industries: [],
  loaded: false,

  async load() {
    const [skills, skillMentions, credentials, jobTitles, industries] = await Promise.all([
      getAllSkills(),
      getAllSkillMentions(),
      getAllCredentials(),
      db.jobTitles.toArray(),
      db.industries.toArray(),
    ]);

    // Auto-enrol leaf skills in SRS (§12 v2). A leaf is a skill no other skill
    // names as parent. Non-leaves and completed skills don't need a reviewState.
    // Idempotent: only adds when one doesn't exist.
    const enrolUpdates: Skill[] = [];
    for (const sk of skills) {
      if (sk.completed) continue;
      const isLeaf = isLeafSkill(sk, skills);
      if (isLeaf && sk.reviewState === null) {
        const next = { ...sk, reviewState: newReviewState() };
        await db.skills.update(sk.id, { reviewState: next.reviewState });
        enrolUpdates.push(next);
      } else if (!isLeaf && sk.reviewState !== null) {
        // Stopped being a leaf (someone parented to it) — drop the schedule.
        const next = { ...sk, reviewState: null };
        await db.skills.update(sk.id, { reviewState: null });
        enrolUpdates.push(next);
      }
    }
    const reconciled = enrolUpdates.length
      ? skills.map((sk) => enrolUpdates.find((u) => u.id === sk.id) ?? sk)
      : skills;

    set({ skills: reconciled, skillMentions, credentials, jobTitles, industries, loaded: true });
  },

  async addSkill(canonicalName, options = {}) {
    const skill = await addSkillRow(canonicalName, options);
    set((s) => ({ skills: [...s.skills, skill] }));
    return skill;
  },

  async updateSkill(id, updates) {
    await updateSkillRow(id, updates);
    set((s) => ({
      skills: s.skills.map((sk) => (sk.id === id ? { ...sk, ...updates } : sk)),
    }));
  },

  async deleteSkill(id) {
    const skill = get().skills.find((s) => s.id === id);
    const mentions = get().skillMentions.filter((m) => m.skillId === id);
    if (skill) {
      useUndoStore.getState().push({
        label: `Delete skill "${skill.canonicalName}"`,
        invert: async () => {
          await db.skills.put(skill);
          if (mentions.length) await db.skillMentions.bulkAdd(mentions);
          set((s) => ({
            skills: [...s.skills, skill],
            skillMentions: [...s.skillMentions, ...mentions],
          }));
        },
      });
    }
    await deleteSkillRow(id);
    await db.skillMentions.where('skillId').equals(id).delete();
    set((s) => ({
      skills: s.skills.filter((sk) => sk.id !== id),
      skillMentions: s.skillMentions.filter((m) => m.skillId !== id),
    }));
  },

  async gradeSkill(id, grade) {
    const before = get().skills.find((s) => s.id === id);
    if (!before || !before.reviewState) return;
    const nextState = applySessionGrade(before.reviewState, grade);
    await updateSkillRow(id, { reviewState: nextState });
    set((s) => ({
      skills: s.skills.map((sk) => (sk.id === id ? { ...sk, reviewState: nextState } : sk)),
    }));
    // Undo: restore the prior review state
    useUndoStore.getState().push({
      label: `Grade "${before.canonicalName}" ${grade}`,
      invert: async () => {
        await updateSkillRow(id, { reviewState: before.reviewState });
        set((s) => ({
          skills: s.skills.map((sk) =>
            sk.id === id ? { ...sk, reviewState: before.reviewState } : sk,
          ),
        }));
      },
    });
  },

  async markSkillComplete(id) {
    const all = get().skills;
    const target = all.find((s) => s.id === id);
    if (!target) return;
    // Cascade: BFS over descendants by parentSkillId.
    const descendants = collectDescendantIds(id, all);
    const affected = [target, ...descendants.map((did) => all.find((s) => s.id === did)!).filter(Boolean)];
    const completedAt = Date.now();
    const previous = affected.map((s) => ({ id: s.id, completed: s.completed, completedAt: s.completedAt, reviewState: s.reviewState }));

    for (const s of affected) {
      await updateSkillRow(s.id, { completed: true, completedAt, reviewState: null });
    }
    set((state) => ({
      skills: state.skills.map((sk) =>
        affected.some((a) => a.id === sk.id)
          ? { ...sk, completed: true, completedAt, reviewState: null }
          : sk,
      ),
    }));

    useUndoStore.getState().push({
      label: `Mark "${target.canonicalName}" complete${descendants.length ? ` (+${descendants.length} descendants)` : ''}`,
      invert: async () => {
        for (const p of previous) {
          await updateSkillRow(p.id, {
            completed: p.completed,
            completedAt: p.completedAt,
            reviewState: p.reviewState,
          });
        }
        set((state) => ({
          skills: state.skills.map((sk) => {
            const p = previous.find((pp) => pp.id === sk.id);
            return p ? { ...sk, ...p } : sk;
          }),
        }));
      },
    });
  },

  async unmarkSkillComplete(id) {
    const all = get().skills;
    const target = all.find((s) => s.id === id);
    if (!target) return;
    // Only un-mark the target itself — don't auto-uncomplete descendants the
    // user may have separately confirmed.
    const isLeaf = isLeafSkill(target, all);
    const fresh = isLeaf ? newReviewState() : null;
    await updateSkillRow(id, { completed: false, completedAt: null, reviewState: fresh });
    set((state) => ({
      skills: state.skills.map((sk) =>
        sk.id === id ? { ...sk, completed: false, completedAt: null, reviewState: fresh } : sk,
      ),
    }));
  },

  async addCredential(name, options = {}) {
    const cred = await addCredentialRow(name, options);
    set((s) => ({ credentials: [...s.credentials, cred] }));
    return cred;
  },

  async updateCredential(id, updates) {
    const previous = get().credentials.find((c) => c.id === id);
    if (previous && 'attachments' in updates) {
      useUndoStore.getState().push({
        label: `Edit credential "${previous.name}"`,
        invert: async () => {
          await updateCredentialRow(id, { attachments: previous.attachments });
          set((s) => ({
            credentials: s.credentials.map((c) =>
              c.id === id ? { ...c, attachments: previous.attachments } : c,
            ),
          }));
        },
      });
    }
    await updateCredentialRow(id, updates);
    set((s) => ({
      credentials: s.credentials.map((c) => (c.id === id ? { ...c, ...updates } : c)),
    }));
  },

  async deleteCredential(id) {
    const cred = get().credentials.find((c) => c.id === id);
    if (cred) {
      useUndoStore.getState().push({
        label: `Delete credential "${cred.name}"`,
        invert: async () => {
          await db.credentials.put(cred);
          set((s) => ({ credentials: [...s.credentials, cred] }));
        },
      });
    }
    await deleteCredentialRow(id);
    set((s) => ({ credentials: s.credentials.filter((c) => c.id !== id) }));
  },

  async toggleComplete(id) {
    const before = get().credentials.find((c) => c.id === id);
    if (before) {
      useUndoStore.getState().push({
        label: before.completed
          ? `Mark "${before.name}" incomplete`
          : `Mark "${before.name}" complete`,
        invert: async () => {
          await toggleCredentialComplete(id);
          // Re-read to capture the post-undo reviewState (auto-enrol may have set it)
          const fresh = await db.credentials.get(id);
          if (fresh) {
            set((s) => ({
              credentials: s.credentials.map((c) => (c.id === id ? fresh : c)),
            }));
          }
        },
      });
    }
    await toggleCredentialComplete(id);
    const fresh = await db.credentials.get(id);
    if (fresh) {
      set((s) => ({
        credentials: s.credentials.map((c) => (c.id === id ? fresh : c)),
      }));
    }
  },


  async addJobTitle(name, industryId = null) {
    const jt: JobTitle = {
      id: newId(),
      name,
      aliases: [],
      industryId,
      description: null,
      manuallyAdded: true,
      schemaVersion: 3,
    };
    await db.jobTitles.add(jt);
    set((s) => ({ jobTitles: [...s.jobTitles, jt] }));
    return jt;
  },

  async updateJobTitle(id, updates) {
    await db.jobTitles.update(id, updates);
    set((s) => ({
      jobTitles: s.jobTitles.map((jt) => (jt.id === id ? { ...jt, ...updates } : jt)),
    }));
  },

  async deleteJobTitle(id) {
    const jt = get().jobTitles.find((j) => j.id === id);
    if (jt) {
      useUndoStore.getState().push({
        label: `Delete job title "${jt.name}"`,
        invert: async () => {
          await db.jobTitles.put(jt);
          set((s) => ({ jobTitles: [...s.jobTitles, jt] }));
        },
      });
    }
    await db.jobTitles.delete(id);
    set((s) => ({ jobTitles: s.jobTitles.filter((j) => j.id !== id) }));
  },

  async addIndustry(name) {
    const ind: Industry = { id: newId(), name, description: null, manuallyAdded: true };
    await db.industries.add(ind);
    set((s) => ({ industries: [...s.industries, ind] }));
    return ind;
  },

  async updateIndustry(id, updates) {
    await db.industries.update(id, updates);
    set((s) => ({
      industries: s.industries.map((ind) => (ind.id === id ? { ...ind, ...updates } : ind)),
    }));
  },

  async deleteIndustry(id) {
    const ind = get().industries.find((i) => i.id === id);
    if (ind) {
      useUndoStore.getState().push({
        label: `Delete industry "${ind.name}"`,
        invert: async () => {
          await db.industries.put(ind);
          set((s) => ({ industries: [...s.industries, ind] }));
        },
      });
    }
    await db.industries.delete(id);
    set((s) => ({ industries: s.industries.filter((i) => i.id !== id) }));
  },

  async bulkAddSkillMentions(mentions) {
    const full: SkillMention[] = mentions.map((m) => ({ ...m, id: newId() }));
    await db.skillMentions.bulkAdd(full);
    set((s) => ({ skillMentions: [...s.skillMentions, ...full] }));
    const skills = await getAllSkills();
    set({ skills });
  },
}));
