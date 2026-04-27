// Core domain types for Job Academy

export interface JobDescription {
  id: string;
  rawText: string;
  summary: {
    extractedTitle: string;
    extractedCompany: string | null;
    extractedSeniority: string | null;
    keyResponsibilities: string[];
  } | null;
  userMetadata: {
    jobTitle: string;
    industry: string | null;
    company: string | null;
    sourceUrl: string | null;
  };
  status: 'pending' | 'parsing' | 'parsed' | 'failed' | 'reviewed';
  extractedSkillIds: string[];
  addedAt: number;
  parsedAt: number | null;
  schemaVersion: number;
}

export interface Skill {
  id: string;
  canonicalName: string;
  aliases: string[];
  parentSkillId: string | null;
  description: string | null;
  manuallyAdded: boolean;
  // Spaced-review state. Null when the skill is non-leaf or marked complete
  // (graduated from the schedule). Backfilled on auto-enrolment.
  reviewState: ReviewState | null;
  // Manual mastery flag. Cascades down to descendant skills when set.
  // Completed skills exit the review schedule.
  completed: boolean;
  completedAt: number | null;
  createdAt: number;
  schemaVersion: number;
}

export interface SkillMention {
  id: string;
  jobDescriptionId: string;
  skillId: string;
  originalPhrase: string;
}

export interface JobTitle {
  id: string;
  name: string;
  // Source titles that map to this canonical (e.g. "Sr. SWE", "Senior Backend
  // Engineer"). Populated by the LLM clustering action or manually edited.
  aliases: string[];
  industryId: string | null;
  description: string | null;
  manuallyAdded: boolean;
  schemaVersion: number;
}

export interface Industry {
  id: string;
  name: string;
  description: string | null;
  manuallyAdded: boolean;
}

export interface CredentialAttachment {
  skillId: string;
  weight: number;
}

export interface ReviewState {
  easeFactor: number;
  interval: number;
  repetitions: number;
  // Count of consecutive "Again" grades since last "Pass". Used to silently
  // deprioritise stuck items in the Study list (no badge, just sorts last).
  consecutiveAgains: number;
  lastReviewedAt: number | null;
  nextReviewAt: number | null;
}

export interface Credential {
  id: string;
  name: string;
  notes: string | null;
  parentCredentialId: string | null;
  attachments: CredentialAttachment[];
  completed: boolean;
  completedAt: number | null;
  manuallyAdded: boolean;
  // v3 had reviewState here as a v1 mistake (credentials are evidence, not
  // flashcards). v4 migration strips it; SRS lives on Skill now.
  schemaVersion: number;
}

export interface SkillExtractionPayload {
  jobDescriptionId: string;
  rawSkills: RawSkill[];
}

export interface SkillMergePayload {
  // null when this is a brand-new canonical skill rather than a merge
  // into an existing one.
  keepId: string | null;
  newCanonicalName: string;
  newAliases: string[];
  phrasesToMerge: string[];
  // For each phrase: the JD ids that produced it. Carried through from the
  // extraction phase so accepting the merge can write SkillMention rows
  // without re-scanning JD text. (Fixes review #10.)
  phraseSources: Record<string, string[]>;
}

export interface HierarchyProposalPayload {
  childName: string;
  parentName: string;
}

export interface IndustryGroupingPayload {
  jobTitleName: string;
  industryName: string;
}

export interface JobTitleMergePayload {
  // The user-facing canonical title. Either an existing JobTitle's name or a
  // newly-proposed name from the LLM.
  canonicalName: string;
  // Source titles that should fold into the canonical. Includes the canonical
  // name itself if it appeared in the JD set.
  sourceTitles: string[];
}

export interface CredentialWeightPayload {
  credentialId: string;
  attachments: CredentialAttachment[];
}

export type ReviewQueueItemPayload =
  | { type: 'skill_extraction'; data: SkillExtractionPayload }
  | { type: 'skill_merge'; data: SkillMergePayload }
  | { type: 'hierarchy_proposal'; data: HierarchyProposalPayload }
  | { type: 'industry_grouping'; data: IndustryGroupingPayload }
  | { type: 'job_title_merge'; data: JobTitleMergePayload }
  | { type: 'credential_weight'; data: CredentialWeightPayload };

export type ReviewQueueItemType = ReviewQueueItemPayload['type'];

export interface ReviewQueueItem {
  id: string;
  type: ReviewQueueItemType;
  payload:
    | SkillExtractionPayload
    | SkillMergePayload
    | HierarchyProposalPayload
    | IndustryGroupingPayload
    | JobTitleMergePayload
    | CredentialWeightPayload;
  sourceJobDescriptionIds: string[] | null;
  status: 'pending' | 'accepted' | 'rejected' | 'edited';
  createdAt: number;
}

export interface Settings {
  apiProvider: 'anthropic' | 'openai' | 'gemini' | 'ollama';
  apiKey: string;
  concurrency: number;
  scaleFactor: number;
  costEstimates: {
    totalUsd: number;
    totalTokens: number;
  };
}

// LLM pipeline types
export interface RawSkill {
  phrase: string;
  suggestedCanonical: string;
  suggestedParent: string | null;
}

export interface ExtractionResult {
  rawSkills: RawSkill[];
  jobDescriptionId: string;
  summary?: JobDescription['summary'];
}

export interface DedupResult {
  merges: Array<{
    keepId: string | null;
    newCanonicalName: string;
    newAliases: string[];
    phrasesToMerge: string[];
  }>;
  hierarchyProposals: Array<{
    childName: string;
    parentName: string;
  }>;
  industryGroupings: Array<{
    jobTitleName: string;
    industryName: string;
  }>;
}

export interface WeightProposal {
  attachments: CredentialAttachment[];
}

export interface JobTitleClusterResult {
  clusters: Array<{
    canonicalName: string;
    aliases: string[];
  }>;
}

// Tree computed types
export interface SkillTreeNode {
  skillId: string;
  jobTitleId: string;
  size: number;       // frequency × SCALE_FACTOR
  frequency: number;  // [0, 1]
  fillPct: number;    // [0, 1]
  children: SkillTreeNode[];
}

export interface JobTitleTreeNode {
  jobTitleId: string;
  industryId: string | null;
  skillNodes: SkillTreeNode[];
  fillPct: number;
  jdCount: number;
}

// Export/import schema
export interface ExportSchema {
  schemaVersion: number;
  exportedAt: number;
  jobDescriptions: JobDescription[];
  skills: Skill[];
  skillMentions: SkillMention[];
  jobTitles: JobTitle[];
  industries: Industry[];
  credentials: Credential[];
  reviewQueue: ReviewQueueItem[];
  settings: Omit<Settings, 'apiKey'>; // never export the API key
}
