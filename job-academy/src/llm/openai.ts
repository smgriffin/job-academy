import type { LLMProvider, CostEstimate, LLMResponse, Usage, ProbeResult } from './types';
import { LLMError } from './types';
import type {
  JobDescription,
  Skill,
  Credential,
  ExtractionResult,
  DedupResult,
  WeightProposal,
  JobTitleClusterResult,
} from '../types';
import { buildExtractionPrompt } from '../prompts/extract';
import { buildDedupePrompt } from '../prompts/dedupe';
import { buildWeightProposalPrompt } from '../prompts/hierarchy';
import { buildClusterTitlesPrompt } from '../prompts/cluster-titles';
import {
  ExtractionResponseSchema,
  DedupeResponseSchema,
  WeightResponseSchema,
  ClusterTitlesResponseSchema,
} from './schemas';
import { parseLLMJSON } from './parse';

const INPUT_COST_PER_TOKEN = 0.15 / 1_000_000;
const OUTPUT_COST_PER_TOKEN = 0.6 / 1_000_000;
const AVG_CHARS_PER_TOKEN = 4;
const MODEL = 'gpt-4o-mini';

interface OpenAICallResult {
  content: string;
  usage: Usage;
}

async function callOpenAI(apiKey: string, prompt: string): Promise<OpenAICallResult> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    const retryable = response.status === 429 || response.status >= 500;
    throw new LLMError(`OpenAI API error ${response.status}: ${body}`, 'openai', retryable);
  }

  const data = (await response.json()) as {
    choices: Array<{ message: { content: string } }>;
    usage?: { prompt_tokens: number; completion_tokens: number };
  };

  const inputTokens = data.usage?.prompt_tokens ?? 0;
  const outputTokens = data.usage?.completion_tokens ?? 0;
  return {
    content: data.choices[0]?.message?.content ?? '',
    usage: {
      inputTokens,
      outputTokens,
      usd: inputTokens * INPUT_COST_PER_TOKEN + outputTokens * OUTPUT_COST_PER_TOKEN,
    },
  };
}

export function createOpenAIProvider(apiKey: string): LLMProvider {
  return {
    name: 'openai',

    estimateCost(prompt: string): CostEstimate {
      const tokens = Math.ceil(prompt.length / AVG_CHARS_PER_TOKEN);
      const usd = tokens * INPUT_COST_PER_TOKEN + 500 * OUTPUT_COST_PER_TOKEN;
      return { tokens, usd };
    },

    async probe(): Promise<ProbeResult> {
      try {
        // Listing models is a free, minimal authenticated GET.
        const r = await fetch('https://api.openai.com/v1/models', {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        if (!r.ok) return { ok: false, message: `HTTP ${r.status}` };
        return { ok: true, message: 'Key valid' };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : String(err) };
      }
    },

    async extractSkills(jd: JobDescription): Promise<LLMResponse<ExtractionResult>> {
      const prompt = buildExtractionPrompt(jd);
      const { content, usage } = await callOpenAI(apiKey, prompt);
      const parsed = parseLLMJSON(content, ExtractionResponseSchema, 'openai');
      return {
        value: {
          jobDescriptionId: jd.id,
          rawSkills: parsed.skills,
          summary: parsed.summary ?? null,
        },
        usage,
      };
    },

    async dedupeAndHierarchize(
      rawPhrases: string[],
      existingSkills: Skill[],
      jobTitles: string[],
    ): Promise<LLMResponse<DedupResult>> {
      const prompt = buildDedupePrompt(rawPhrases, existingSkills, jobTitles);
      const { content, usage } = await callOpenAI(apiKey, prompt);
      const parsed = parseLLMJSON(content, DedupeResponseSchema, 'openai');
      return { value: parsed, usage };
    },

    async proposeCredentialWeights(
      credential: Credential,
      skills: Skill[],
    ): Promise<LLMResponse<WeightProposal>> {
      const prompt = buildWeightProposalPrompt(credential, skills);
      const { content, usage } = await callOpenAI(apiKey, prompt);
      const parsed = parseLLMJSON(content, WeightResponseSchema, 'openai');
      return {
        value: {
          attachments: parsed.attachments.filter((a) => skills.some((s) => s.id === a.skillId)),
        },
        usage,
      };
    },

    async clusterJobTitles(sourceTitles: string[]): Promise<LLMResponse<JobTitleClusterResult>> {
      const prompt = buildClusterTitlesPrompt(sourceTitles);
      const { content, usage } = await callOpenAI(apiKey, prompt);
      const parsed = parseLLMJSON(content, ClusterTitlesResponseSchema, 'openai');
      return { value: parsed, usage };
    },
  };
}
