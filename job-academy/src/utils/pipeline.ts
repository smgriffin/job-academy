// LLM extraction pipeline — CLAUDE.md §6.4
//
// Phase 1 (per JD, concurrent): extractSkills → ExtractionResult.
//   The full ExtractionResult is persisted as a `skill_extraction` review item
//   so the user can see exactly what came out of each JD before any merging.
//
// Phase 2 (single call): dedupeAndHierarchize → DedupResult.
//   Merges, hierarchy proposals, and industry groupings all become review items.
//   Merge payloads carry `phraseSources` ({phrase: jdId[]}) so accepting a merge
//   knows which JDs to attach SkillMention rows to — without re-scanning JD text.

import { v4 as uuidv4 } from 'uuid';
import type {
  JobDescription,
  Skill,
  Credential,
  JobTitle,
  ReviewQueueItem,
  ExtractionResult,
  SkillMergePayload,
  SkillExtractionPayload,
  HierarchyProposalPayload,
  IndustryGroupingPayload,
  JobTitleMergePayload,
  CredentialWeightPayload,
} from '../types';
import { createProvider } from '../llm';
import type { Settings } from '../types';
import type { Usage } from '../llm/types';
import { LLMError } from '../llm/types';
import { db } from '../storage/db';
import {
  addSkill,
  addSkillMention,
  getAllSkills,
  updateSkill,
} from '../storage/skills';
import { updateJobDescription } from '../storage/jds';
import { ensureJobTitleByName, ensureIndustryByName, linkJobTitleToIndustry } from '../storage/taxonomy';
import { extractKeywordSkills } from './keyword-fallback';

export interface PipelineProgress {
  phase: 'extracting' | 'deduping' | 'done' | 'failed';
  completed: number;
  total: number;
  currentJDId?: string;
  error?: string;
  degradedJDIds?: string[];
}

export interface PipelineHooks {
  onProgress: (p: PipelineProgress) => void;
  // Called once per LLM call so the settings store can update the running total.
  onUsage: (usage: Usage) => void;
}

export async function runPipeline(
  jds: JobDescription[],
  settings: Settings,
  hooks: PipelineHooks,
): Promise<ReviewQueueItem[]> {
  const provider = await createProvider(settings);
  const pending = jds.filter((jd) => jd.status === 'pending');
  if (pending.length === 0) return [];

  hooks.onProgress({ phase: 'extracting', completed: 0, total: pending.length });

  const extractionResults: ExtractionResult[] = [];
  const degradedJDIds: string[] = [];
  let completed = 0;

  for (let i = 0; i < pending.length; i += settings.concurrency) {
    const batch = pending.slice(i, i + settings.concurrency);
    await Promise.all(
      batch.map(async (jd) => {
        await updateJobDescription(jd.id, { status: 'parsing' });
        try {
          const { value, usage } = await retryLLM(() => provider.extractSkills(jd), 2);
          hooks.onUsage(usage);
          extractionResults.push(value);
          await updateJobDescription(jd.id, {
            status: 'parsed',
            parsedAt: Date.now(),
            summary: value.summary ?? null,
          });
        } catch (err) {
          // §3.7 graceful degradation: fall back to keyword extraction with a flag.
          const fallback = extractKeywordSkills(jd);
          extractionResults.push(fallback);
          degradedJDIds.push(jd.id);
          await updateJobDescription(jd.id, {
            status: 'parsed',
            parsedAt: Date.now(),
          });
          hooks.onProgress({
            phase: 'extracting',
            completed,
            total: pending.length,
            currentJDId: jd.id,
            error: `LLM failed for JD ${jd.id}: ${err instanceof Error ? err.message : String(err)}. Used keyword fallback.`,
            degradedJDIds: [...degradedJDIds],
          });
        } finally {
          completed++;
          hooks.onProgress({
            phase: 'extracting',
            completed,
            total: pending.length,
            currentJDId: jd.id,
            degradedJDIds: degradedJDIds.length ? [...degradedJDIds] : undefined,
          });
        }
      }),
    );
  }

  // One skill_extraction review item per JD, so the user can audit per-JD output.
  const now = Date.now();
  const extractionReviewItems: ReviewQueueItem[] = extractionResults.map((r) => ({
    id: uuidv4(),
    type: 'skill_extraction',
    payload: { jobDescriptionId: r.jobDescriptionId, rawSkills: r.rawSkills } satisfies SkillExtractionPayload,
    sourceJobDescriptionIds: [r.jobDescriptionId],
    status: 'pending',
    createdAt: now,
  }));

  // phrase → list of jdIds that produced it.
  const phraseSources = new Map<string, Set<string>>();
  for (const r of extractionResults) {
    for (const s of r.rawSkills) {
      const set = phraseSources.get(s.phrase) ?? new Set<string>();
      set.add(r.jobDescriptionId);
      phraseSources.set(s.phrase, set);
    }
  }
  const allRawPhrases = Array.from(phraseSources.keys());
  const jobTitleNames = Array.from(new Set(pending.map((jd) => jd.userMetadata.jobTitle)));

  hooks.onProgress({ phase: 'deduping', completed: 0, total: 1 });

  let dedupReviewItems: ReviewQueueItem[] = [];

  if (allRawPhrases.length > 0) {
    try {
      const existing = await getAllSkills();
      const { value: dedup, usage } = await retryLLM(
        () => provider.dedupeAndHierarchize(allRawPhrases, existing, jobTitleNames),
        2,
      );
      hooks.onUsage(usage);

      dedupReviewItems = [
        ...dedup.merges.map<ReviewQueueItem>((m) => {
          const sources: Record<string, string[]> = {};
          for (const phrase of m.phrasesToMerge) {
            const ids = phraseSources.get(phrase);
            if (ids) sources[phrase] = Array.from(ids);
          }
          const payload: SkillMergePayload = {
            keepId: m.keepId,
            newCanonicalName: m.newCanonicalName,
            newAliases: m.newAliases,
            phrasesToMerge: m.phrasesToMerge,
            phraseSources: sources,
          };
          return {
            id: uuidv4(),
            type: 'skill_merge',
            payload,
            sourceJobDescriptionIds: Array.from(
              new Set(m.phrasesToMerge.flatMap((p) => Array.from(phraseSources.get(p) ?? []))),
            ),
            status: 'pending',
            createdAt: now,
          };
        }),
        ...dedup.hierarchyProposals.map<ReviewQueueItem>((h) => ({
          id: uuidv4(),
          type: 'hierarchy_proposal',
          payload: { childName: h.childName, parentName: h.parentName } satisfies HierarchyProposalPayload,
          sourceJobDescriptionIds: null,
          status: 'pending',
          createdAt: now,
        })),
        ...dedup.industryGroupings.map<ReviewQueueItem>((g) => ({
          id: uuidv4(),
          type: 'industry_grouping',
          payload: { jobTitleName: g.jobTitleName, industryName: g.industryName } satisfies IndustryGroupingPayload,
          sourceJobDescriptionIds: null,
          status: 'pending',
          createdAt: now,
        })),
      ];
    } catch (err) {
      hooks.onProgress({
        phase: 'failed',
        completed: 0,
        total: 1,
        error: err instanceof Error ? err.message : String(err),
        degradedJDIds: degradedJDIds.length ? [...degradedJDIds] : undefined,
      });
      // Persist extraction review items even if dedupe failed — the user can still
      // inspect what came out of each JD.
      await db.reviewQueue.bulkAdd(extractionReviewItems);
      return extractionReviewItems;
    }
  }

  const allItems = [...extractionReviewItems, ...dedupReviewItems];
  if (allItems.length > 0) {
    await db.reviewQueue.bulkAdd(allItems);
  }

  hooks.onProgress({
    phase: 'done',
    completed: 1,
    total: 1,
    degradedJDIds: degradedJDIds.length ? [...degradedJDIds] : undefined,
  });
  return allItems;
}

// ─── Accept handlers ─────────────────────────────────────────────────────────

export async function applySkillMerge(payload: SkillMergePayload): Promise<Skill> {
  const existing = payload.keepId ? await db.skills.get(payload.keepId) : undefined;

  let skill: Skill;
  if (existing) {
    const newAliases = Array.from(
      new Set([...existing.aliases, ...payload.newAliases, ...payload.phrasesToMerge]),
    );
    await db.skills.update(existing.id, {
      canonicalName: payload.newCanonicalName,
      aliases: newAliases,
    });
    skill = { ...existing, canonicalName: payload.newCanonicalName, aliases: newAliases };
  } else {
    // Try to find any existing skill that already covers one of these phrases
    // (alias match) — that's the real "merge with no keepId" case.
    const all = await getAllSkills();
    const target = all.find((s) =>
      payload.phrasesToMerge.some(
        (p) =>
          s.canonicalName.toLowerCase() === p.toLowerCase() ||
          s.aliases.some((a) => a.toLowerCase() === p.toLowerCase()),
      ),
    );
    if (target) {
      const newAliases = Array.from(
        new Set([...target.aliases, ...payload.newAliases, ...payload.phrasesToMerge]),
      );
      await db.skills.update(target.id, {
        canonicalName: payload.newCanonicalName,
        aliases: newAliases,
      });
      skill = { ...target, canonicalName: payload.newCanonicalName, aliases: newAliases };
    } else {
      skill = await addSkill(payload.newCanonicalName, {
        aliases: Array.from(new Set([...payload.newAliases, ...payload.phrasesToMerge])),
        manuallyAdded: false,
      });
    }
  }

  // Create SkillMention rows for every (jdId, phrase) pair the dedup phase
  // attributed to this merge. Idempotent: skip if a mention for this (jd, skill)
  // pair already exists.
  const seen = new Set<string>();
  for (const [phrase, jdIds] of Object.entries(payload.phraseSources)) {
    for (const jdId of jdIds) {
      const key = `${jdId}::${skill.id}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const exists = await db.skillMentions
        .where('jobDescriptionId')
        .equals(jdId)
        .and((m) => m.skillId === skill.id)
        .first();
      if (!exists) {
        await addSkillMention(jdId, skill.id, phrase);
      }

      const jd = await db.jobDescriptions.get(jdId);
      if (jd && !jd.extractedSkillIds.includes(skill.id)) {
        await db.jobDescriptions.update(jdId, {
          extractedSkillIds: [...jd.extractedSkillIds, skill.id],
          status: 'reviewed',
        });
      }
    }
  }

  return skill;
}

export async function applyHierarchyProposal(
  payload: HierarchyProposalPayload,
): Promise<{ childId: string; parentId: string } | null> {
  const all = await getAllSkills();
  const norm = (s: string) => s.trim().toLowerCase();
  const child = all.find(
    (s) =>
      norm(s.canonicalName) === norm(payload.childName) ||
      s.aliases.some((a) => norm(a) === norm(payload.childName)),
  );
  const parent = all.find(
    (s) =>
      norm(s.canonicalName) === norm(payload.parentName) ||
      s.aliases.some((a) => norm(a) === norm(payload.parentName)),
  );
  if (!child || !parent || child.id === parent.id) return null;
  // Avoid creating a cycle: walk parent ancestry.
  let cursor: string | null = parent.parentSkillId;
  while (cursor) {
    if (cursor === child.id) return null;
    cursor = all.find((s) => s.id === cursor)?.parentSkillId ?? null;
  }
  await updateSkill(child.id, { parentSkillId: parent.id });
  return { childId: child.id, parentId: parent.id };
}

export async function applyIndustryGrouping(
  payload: IndustryGroupingPayload,
): Promise<{ jobTitleId: string; industryId: string }> {
  const industry = await ensureIndustryByName(payload.industryName);
  const jobTitle = await ensureJobTitleByName(payload.jobTitleName);
  await linkJobTitleToIndustry(jobTitle.id, industry.id);
  return { jobTitleId: jobTitle.id, industryId: industry.id };
}

// Cluster all current source titles (from JobTitle rows + any orphan strings
// in jd.userMetadata.jobTitle) into review-queued merge proposals.
export async function proposeJobTitleClustering(
  settings: import('../types').Settings,
  onUsage: (usage: import('../llm/types').Usage) => void,
): Promise<ReviewQueueItem[]> {
  const provider = await createProvider(settings);

  const [jobTitles, jds] = await Promise.all([
    db.jobTitles.toArray(),
    db.jobDescriptions.toArray(),
  ]);
  const titleSet = new Set<string>();
  for (const jt of jobTitles) titleSet.add(jt.name.trim());
  for (const jd of jds) titleSet.add(jd.userMetadata.jobTitle.trim());
  const sourceTitles = Array.from(titleSet).filter((t) => t.length > 0);
  if (sourceTitles.length < 2) return [];

  const { value, usage } = await retryLLM(() => provider.clusterJobTitles(sourceTitles), 2);
  onUsage(usage);

  const now = Date.now();
  const items: ReviewQueueItem[] = value.clusters
    // Skip clusters that wouldn't change anything: a single source title that
    // already matches the canonical name and has no proposed aliases.
    .filter((c) => c.aliases.length > 0 || !sourceTitles.includes(c.canonicalName) || true)
    .map<ReviewQueueItem>((c) => {
      const sources = Array.from(new Set([c.canonicalName, ...c.aliases]))
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      return {
        id: uuidv4(),
        type: 'job_title_merge',
        payload: { canonicalName: c.canonicalName.trim(), sourceTitles: sources } satisfies JobTitleMergePayload,
        sourceJobDescriptionIds: null,
        status: 'pending',
        createdAt: now,
      };
    })
    // Drop trivial single-source clusters where canonical equals the only source.
    .filter((item) => {
      const p = item.payload as JobTitleMergePayload;
      return p.sourceTitles.length > 1 || p.sourceTitles[0] !== p.canonicalName;
    });

  if (items.length > 0) await db.reviewQueue.bulkAdd(items);
  return items;
}

// Apply an accepted job_title_merge: ensure one canonical JobTitle row, fold
// alias names into it, retag every JD whose userMetadata.jobTitle matches a
// source title, and delete orphaned JobTitle rows.
export async function applyJobTitleMerge(payload: JobTitleMergePayload): Promise<JobTitle> {
  const allTitles = await db.jobTitles.toArray();
  const norm = (s: string) => s.trim().toLowerCase();
  const sourceSet = new Set(payload.sourceTitles.map(norm));

  // Pick the canonical JobTitle row: prefer an existing one whose name matches
  // payload.canonicalName; otherwise any existing source row; otherwise create.
  const matchByCanonical = allTitles.find((jt) => norm(jt.name) === norm(payload.canonicalName));
  const matchBySource = allTitles.find((jt) => sourceSet.has(norm(jt.name)));
  let canonical: JobTitle;
  if (matchByCanonical) {
    canonical = matchByCanonical;
  } else if (matchBySource) {
    canonical = matchBySource;
    await db.jobTitles.update(canonical.id, { name: payload.canonicalName });
    canonical = { ...canonical, name: payload.canonicalName };
  } else {
    canonical = await ensureJobTitleByName(payload.canonicalName);
  }

  // Merge aliases: union of existing aliases + every source title (except the
  // canonical name itself).
  const aliasSet = new Set<string>(canonical.aliases ?? []);
  for (const src of payload.sourceTitles) {
    if (norm(src) !== norm(canonical.name)) aliasSet.add(src);
  }
  const aliases = Array.from(aliasSet);
  await db.jobTitles.update(canonical.id, { aliases });
  canonical = { ...canonical, aliases };

  // Retag every JD whose userMetadata.jobTitle is one of the source titles.
  const jds = await db.jobDescriptions.toArray();
  for (const jd of jds) {
    if (sourceSet.has(norm(jd.userMetadata.jobTitle)) && jd.userMetadata.jobTitle !== canonical.name) {
      await db.jobDescriptions.update(jd.id, {
        userMetadata: { ...jd.userMetadata, jobTitle: canonical.name },
      });
    }
  }

  // Delete orphan JobTitle rows for the non-canonical sources.
  for (const jt of allTitles) {
    if (jt.id === canonical.id) continue;
    if (sourceSet.has(norm(jt.name))) {
      await db.jobTitles.delete(jt.id);
    }
  }

  return canonical;
}

export async function applyCredentialWeight(
  payload: CredentialWeightPayload,
): Promise<Credential | null> {
  const cred = await db.credentials.get(payload.credentialId);
  if (!cred) return null;
  // Merge proposed weights with existing attachments — proposed weights win for
  // skills the LLM mentioned; other existing attachments are preserved.
  const proposedById = new Map(payload.attachments.map((a) => [a.skillId, a]));
  const merged = [
    ...payload.attachments,
    ...cred.attachments.filter((a) => !proposedById.has(a.skillId)),
  ];
  await db.credentials.update(cred.id, { attachments: merged });
  return { ...cred, attachments: merged };
}

// Generate a credential_weight review item by calling the LLM. The user must
// accept it through the review queue; CLAUDE.md §3.1 forbids auto-applying.
export async function proposeCredentialWeightsAsReview(
  credential: Credential,
  skills: Skill[],
  settings: import('../types').Settings,
  onUsage: (usage: import('../llm/types').Usage) => void,
): Promise<ReviewQueueItem | null> {
  if (skills.length === 0) return null;
  const provider = await createProvider(settings);
  const { value, usage } = await retryLLM(
    () => provider.proposeCredentialWeights(credential, skills),
    2,
  );
  onUsage(usage);
  if (value.attachments.length === 0) return null;

  const item: ReviewQueueItem = {
    id: uuidv4(),
    type: 'credential_weight',
    payload: {
      credentialId: credential.id,
      attachments: value.attachments,
    } satisfies CredentialWeightPayload,
    sourceJobDescriptionIds: null,
    status: 'pending',
    createdAt: Date.now(),
  };
  await db.reviewQueue.add(item);
  return item;
}

// ─── Retry helper ────────────────────────────────────────────────────────────

async function retryLLM<T>(fn: () => Promise<T>, maxRetries: number): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i <= maxRetries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const isRetryable = err instanceof LLMError && err.retryable;
      if (!isRetryable) throw err;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  throw lastErr;
}
