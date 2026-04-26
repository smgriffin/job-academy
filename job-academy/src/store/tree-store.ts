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
  gradeReview as gradeReviewRow,
  setReviewEnrolment as setReviewEnrolmentRow,
} from '../storage/credentials';
import type { QualityGrade } from '../utils/sm2';
import { useUndoStore } from './undo-store';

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

  addCredential: (
    name: string,
    options?: Partial<
      Pick<Credential, 'notes' | 'parentCredentialId' | 'attachments' | 'manuallyAdded'>
    >,
  ) => Promise<Credential>;
  updateCredential: (id: string, updates: Partial<Credential>) => Promise<void>;
  deleteCredential: (id: string) => Promise<void>;
  toggleComplete: (id: string) => Promise<void>;
  gradeReview: (id: string, quality: QualityGrade | number) => Promise<void>;
  setReviewEnrolment: (id: string, enrolled: boolean) => Promise<void>;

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
    set({ skills, skillMentions, credentials, jobTitles, industries, loaded: true });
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

  async gradeReview(id, quality) {
    const updated = await gradeReviewRow(id, quality);
    if (!updated) return;
    set((s) => ({
      credentials: s.credentials.map((c) => (c.id === id ? updated : c)),
    }));
  },

  async setReviewEnrolment(id, enrolled) {
    await setReviewEnrolmentRow(id, enrolled);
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
