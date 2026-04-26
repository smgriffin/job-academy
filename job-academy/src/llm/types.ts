import type { JobDescription, Skill, Credential, ExtractionResult, DedupResult, WeightProposal, JobTitleClusterResult } from '../types';

export interface CostEstimate {
  tokens: number;
  usd: number;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  usd: number;
}

export interface LLMResponse<T> {
  value: T;
  usage: Usage;
}

export interface ProbeResult {
  ok: boolean;
  message: string;
}

export interface LLMProvider {
  name: 'anthropic' | 'openai' | 'gemini' | 'ollama';
  estimateCost(prompt: string): CostEstimate;
  // CLAUDE.md §7.3 step 2: must do a small free test call against the real endpoint.
  probe(): Promise<ProbeResult>;
  extractSkills(jd: JobDescription): Promise<LLMResponse<ExtractionResult>>;
  dedupeAndHierarchize(
    rawPhrases: string[],
    existingSkills: Skill[],
    jobTitles: string[],
  ): Promise<LLMResponse<DedupResult>>;
  proposeCredentialWeights(
    credential: Credential,
    skills: Skill[],
  ): Promise<LLMResponse<WeightProposal>>;
  clusterJobTitles(
    sourceTitles: string[],
  ): Promise<LLMResponse<JobTitleClusterResult>>;
}

export class LLMError extends Error {
  readonly provider: string;
  readonly retryable: boolean;
  constructor(message: string, provider: string, retryable: boolean = false) {
    super(message);
    this.name = 'LLMError';
    this.provider = provider;
    this.retryable = retryable;
  }
}
