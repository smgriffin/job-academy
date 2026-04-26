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

// claude-haiku-4-5 list pricing per 1M tokens
const INPUT_COST_PER_TOKEN = 1.0 / 1_000_000;
const OUTPUT_COST_PER_TOKEN = 5.0 / 1_000_000;
const AVG_CHARS_PER_TOKEN = 4;
const MODEL = 'claude-haiku-4-5-20251001';

interface ClaudeCallResult {
  content: string;
  usage: Usage;
}

async function callClaude(apiKey: string, prompt: string, maxTokens = 4096): Promise<ClaudeCallResult> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    const retryable = response.status === 429 || response.status >= 500;
    throw new LLMError(`Anthropic API error ${response.status}: ${body}`, 'anthropic', retryable);
  }

  const data = (await response.json()) as {
    content: Array<{ type: string; text: string }>;
    usage: { input_tokens: number; output_tokens: number };
  };

  const textBlock = data.content.find((b) => b.type === 'text');
  if (!textBlock) throw new LLMError('No text in response', 'anthropic', false);

  const inputTokens = data.usage.input_tokens;
  const outputTokens = data.usage.output_tokens;
  return {
    content: textBlock.text,
    usage: {
      inputTokens,
      outputTokens,
      usd: inputTokens * INPUT_COST_PER_TOKEN + outputTokens * OUTPUT_COST_PER_TOKEN,
    },
  };
}

export function createAnthropicProvider(apiKey: string): LLMProvider {
  return {
    name: 'anthropic',

    estimateCost(prompt: string): CostEstimate {
      const tokens = Math.ceil(prompt.length / AVG_CHARS_PER_TOKEN);
      const usd = tokens * INPUT_COST_PER_TOKEN + 500 * OUTPUT_COST_PER_TOKEN;
      return { tokens, usd };
    },

    async probe(): Promise<ProbeResult> {
      try {
        const { usage } = await callClaude(apiKey, 'Reply with only the word OK.', 16);
        return { ok: true, message: `Key valid · used ${usage.inputTokens + usage.outputTokens} tokens` };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : String(err) };
      }
    },

    async extractSkills(jd: JobDescription): Promise<LLMResponse<ExtractionResult>> {
      const prompt = buildExtractionPrompt(jd);
      const { content, usage } = await callClaude(apiKey, prompt);
      const parsed = parseLLMJSON(content, ExtractionResponseSchema, 'anthropic');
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
      const { content, usage } = await callClaude(apiKey, prompt);
      const parsed = parseLLMJSON(content, DedupeResponseSchema, 'anthropic');
      return { value: parsed, usage };
    },

    async proposeCredentialWeights(
      credential: Credential,
      skills: Skill[],
    ): Promise<LLMResponse<WeightProposal>> {
      const prompt = buildWeightProposalPrompt(credential, skills);
      const { content, usage } = await callClaude(apiKey, prompt);
      const parsed = parseLLMJSON(content, WeightResponseSchema, 'anthropic');
      return {
        value: {
          attachments: parsed.attachments.filter((a) => skills.some((s) => s.id === a.skillId)),
        },
        usage,
      };
    },

    async clusterJobTitles(sourceTitles: string[]): Promise<LLMResponse<JobTitleClusterResult>> {
      const prompt = buildClusterTitlesPrompt(sourceTitles);
      const { content, usage } = await callClaude(apiKey, prompt);
      const parsed = parseLLMJSON(content, ClusterTitlesResponseSchema, 'anthropic');
      return { value: parsed, usage };
    },
  };
}
