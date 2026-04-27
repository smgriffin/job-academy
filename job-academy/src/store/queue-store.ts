import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import type { JobDescription, ReviewQueueItem } from '../types';
import { db } from '../storage/db';
import {
  addJobDescription,
  getAllJobDescriptions,
  updateJobDescription,
  deleteJobDescription,
} from '../storage/jds';
import { ensureJobTitleByName, ensureIndustryByName, linkJobTitleToIndustry } from '../storage/taxonomy';
import { useUndoStore } from './undo-store';

interface QueueStore {
  jds: JobDescription[];
  reviewItems: ReviewQueueItem[];
  loaded: boolean;

  load: () => Promise<void>;
  reloadJDs: () => Promise<void>;
  reloadReviewItems: () => Promise<void>;

  addJD: (rawText: string, metadata: JobDescription['userMetadata']) => Promise<JobDescription>;
  updateJDStatus: (id: string, status: JobDescription['status']) => Promise<void>;
  updateJD: (id: string, updates: Partial<JobDescription>) => Promise<void>;
  deleteJD: (id: string) => Promise<void>;

  // Reset already-parsed JDs back to 'pending' so the pipeline picks them up
  // again. Clears their SkillMentions, extractedSkillIds, and any pending
  // review items that referenced them.
  resetJDsForReparse: (ids: string[]) => Promise<void>;

  addReviewItems: (items: Omit<ReviewQueueItem, 'id' | 'createdAt' | 'status'>[]) => Promise<void>;
  acceptReviewItem: (id: string) => Promise<void>;
  rejectReviewItem: (id: string) => Promise<void>;
  editReviewItem: (id: string, payload: ReviewQueueItem['payload']) => Promise<void>;
  // Drop a single phrase from a skill_extraction item AND scrub it from any
  // pending skill_merge items so the phrase doesn't leak through accept.
  removeRawSkill: (extractionItemId: string, phrase: string) => Promise<void>;
  clearCompletedReviewItems: () => Promise<void>;
}

export const useQueueStore = create<QueueStore>((set, get) => ({
  jds: [],
  reviewItems: [],
  loaded: false,

  async load() {
    const [jds, reviewItems] = await Promise.all([
      getAllJobDescriptions(),
      db.reviewQueue.orderBy('createdAt').toArray(),
    ]);
    set({ jds, reviewItems, loaded: true });
  },

  async reloadJDs() {
    set({ jds: await getAllJobDescriptions() });
  },

  async reloadReviewItems() {
    set({ reviewItems: await db.reviewQueue.orderBy('createdAt').toArray() });
  },

  async addJD(rawText, metadata) {
    const jd = await addJobDescription(rawText, metadata);
    // §4.1: JobTitle and Industry are derived. Auto-create rows on JD add so the
    // tree's taxonomy stays in sync without an explicit step.
    const jt = await ensureJobTitleByName(metadata.jobTitle);
    if (metadata.industry) {
      const ind = await ensureIndustryByName(metadata.industry);
      if (jt.industryId !== ind.id) {
        await linkJobTitleToIndustry(jt.id, ind.id);
      }
    }
    set((s) => ({ jds: [...s.jds, jd] }));
    return jd;
  },

  async updateJDStatus(id, status) {
    await updateJobDescription(id, { status });
    set((s) => ({
      jds: s.jds.map((jd) => (jd.id === id ? { ...jd, status } : jd)),
    }));
  },

  async updateJD(id, updates) {
    await updateJobDescription(id, updates);
    set((s) => ({
      jds: s.jds.map((jd) => (jd.id === id ? { ...jd, ...updates } : jd)),
    }));
  },

  async deleteJD(id) {
    const jd = get().jds.find((j) => j.id === id);
    const mentions = jd ? await db.skillMentions.where('jobDescriptionId').equals(id).toArray() : [];
    if (jd) {
      useUndoStore.getState().push({
        label: `Delete JD "${jd.userMetadata.jobTitle}"`,
        invert: async () => {
          await db.jobDescriptions.put(jd);
          if (mentions.length > 0) await db.skillMentions.bulkAdd(mentions);
          set((s) => ({ jds: [...s.jds, jd] }));
        },
      });
    }
    await deleteJobDescription(id);
    set((s) => ({ jds: s.jds.filter((j) => j.id !== id) }));
  },

  async resetJDsForReparse(ids) {
    const idSet = new Set(ids);
    if (idSet.size === 0) return;

    // 1. Reset JD records: status → 'pending', clear extractedSkillIds, drop summary.
    for (const id of idSet) {
      await db.jobDescriptions.update(id, {
        status: 'pending',
        extractedSkillIds: [],
        parsedAt: null,
        summary: null,
      });
    }

    // 2. Drop SkillMentions for those JDs.
    for (const id of idSet) {
      await db.skillMentions.where('jobDescriptionId').equals(id).delete();
    }

    // 3. Clear any pending review items that referenced these JDs. Other
    //    items (hierarchy_proposal, industry_grouping, job_title_merge, accepted
    //    items) are left alone.
    const pending = await db.reviewQueue.toArray();
    const stale = pending.filter(
      (item) =>
        item.status === 'pending' &&
        (item.type === 'skill_extraction' || item.type === 'skill_merge') &&
        (item.sourceJobDescriptionIds?.some((jdId) => idSet.has(jdId)) ?? false),
    );
    if (stale.length > 0) {
      await db.reviewQueue.bulkDelete(stale.map((s) => s.id));
    }

    // 4. Sync stores.
    set((s) => ({
      jds: s.jds.map((jd) =>
        idSet.has(jd.id)
          ? { ...jd, status: 'pending' as const, extractedSkillIds: [], parsedAt: null, summary: null }
          : jd,
      ),
      reviewItems: s.reviewItems.filter((item) => !stale.some((st) => st.id === item.id)),
    }));
  },

  async addReviewItems(items) {
    const now = Date.now();
    const full: ReviewQueueItem[] = items.map((item) => ({
      ...item,
      id: uuidv4(),
      status: 'pending' as const,
      createdAt: now,
    }));
    await db.reviewQueue.bulkAdd(full);
    set((s) => ({ reviewItems: [...s.reviewItems, ...full] }));
  },

  async acceptReviewItem(id) {
    const before = get().reviewItems.find((i) => i.id === id);
    if (before) {
      useUndoStore.getState().push({
        label: `Accept ${before.type.replace(/_/g, ' ')}`,
        invert: async () => {
          await db.reviewQueue.update(id, { status: before.status });
          set((s) => ({
            reviewItems: s.reviewItems.map((item) =>
              item.id === id ? { ...item, status: before.status } : item,
            ),
          }));
        },
      });
    }
    await db.reviewQueue.update(id, { status: 'accepted' });
    set((s) => ({
      reviewItems: s.reviewItems.map((item) =>
        item.id === id ? { ...item, status: 'accepted' as const } : item,
      ),
    }));
  },

  async rejectReviewItem(id) {
    const before = get().reviewItems.find((i) => i.id === id);
    if (before) {
      useUndoStore.getState().push({
        label: `Reject ${before.type.replace(/_/g, ' ')}`,
        invert: async () => {
          await db.reviewQueue.update(id, { status: before.status });
          set((s) => ({
            reviewItems: s.reviewItems.map((item) =>
              item.id === id ? { ...item, status: before.status } : item,
            ),
          }));
        },
      });
    }
    await db.reviewQueue.update(id, { status: 'rejected' });
    set((s) => ({
      reviewItems: s.reviewItems.map((item) =>
        item.id === id ? { ...item, status: 'rejected' as const } : item,
      ),
    }));
  },

  async editReviewItem(id, payload) {
    await db.reviewQueue.update(id, { payload, status: 'edited' });
    set((s) => ({
      reviewItems: s.reviewItems.map((item) =>
        item.id === id ? { ...item, payload, status: 'edited' as const } : item,
      ),
    }));
  },

  async removeRawSkill(extractionItemId, phrase) {
    const items = get().reviewItems;
    const target = items.find((i) => i.id === extractionItemId);
    if (!target || target.type !== 'skill_extraction') return;

    const payload = target.payload as import('../types').SkillExtractionPayload;
    const filteredRaw = payload.rawSkills.filter((s) => s.phrase !== phrase);
    const newExtractionPayload: import('../types').SkillExtractionPayload = {
      ...payload,
      rawSkills: filteredRaw,
    };
    await db.reviewQueue.update(extractionItemId, { payload: newExtractionPayload });

    // Scrub the phrase from every pending skill_merge item that referenced it.
    // If a merge ends up with no phrases left, mark it rejected.
    const pendingMerges = items.filter(
      (i) => i.type === 'skill_merge' && i.status === 'pending',
    );
    const scrubbedMerges: ReviewQueueItem[] = [];
    for (const m of pendingMerges) {
      const mp = m.payload as import('../types').SkillMergePayload;
      if (!mp.phrasesToMerge.includes(phrase)) continue;
      const phrasesToMerge = mp.phrasesToMerge.filter((p) => p !== phrase);
      const phraseSources = { ...mp.phraseSources };
      delete phraseSources[phrase];
      if (phrasesToMerge.length === 0) {
        await db.reviewQueue.update(m.id, { status: 'rejected' });
        scrubbedMerges.push({ ...m, status: 'rejected' });
      } else {
        const newPayload = { ...mp, phrasesToMerge, phraseSources };
        await db.reviewQueue.update(m.id, { payload: newPayload });
        scrubbedMerges.push({ ...m, payload: newPayload });
      }
    }

    set((s) => ({
      reviewItems: s.reviewItems.map((item) => {
        if (item.id === extractionItemId) return { ...item, payload: newExtractionPayload };
        const scrubbed = scrubbedMerges.find((sm) => sm.id === item.id);
        return scrubbed ?? item;
      }),
    }));
  },

  async clearCompletedReviewItems() {
    const { reviewItems } = get();
    const toDelete = reviewItems.filter((i) => i.status !== 'pending').map((i) => i.id);
    await db.reviewQueue.bulkDelete(toDelete);
    set((s) => ({
      reviewItems: s.reviewItems.filter((i) => i.status === 'pending'),
    }));
  },
}));
