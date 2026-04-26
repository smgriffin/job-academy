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

const INPUT_COST_PER_TOKEN = 0.075 / 1_000_000;
const OUTPUT_COST_PER_TOKEN = 0.3 / 1_000_000;
const AVG_CHARS_PER_TOKEN = 4;
const MODEL = 'gemini-1.5-flash';

interface GeminiCallResult {
  content: string;
  usage: Usage;
}

// Gemini's documented browser auth uses `?key=` in the URL. This means the key
// can land in proxy / browser-extension network logs. Acceptable per CLAUDE.md
// §3.2 (local-first) since the only requesting origin is the user's own machine.
async function callGemini(apiKey: string, prompt: string): Promise<GeminiCallResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    const retryable = response.status === 429 || response.status >= 500;
    throw new LLMError(`Gemini API error ${response.status}: ${body}`, 'gemini', retryable);
  }

  const data = (await response.json()) as {
    candidates: Array<{ content: { parts: Array<{ text: string }> } }>;
    usageMetadata?: { promptTokenCount: number; candidatesTokenCount: number };
  };

  const inputTokens = data.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens = data.usageMetadata?.candidatesTokenCount ?? 0;
  return {
    content: data.candidates[0]?.content?.parts[0]?.text ?? '',
    usage: {
      inputTokens,
      outputTokens,
      usd: inputTokens * INPUT_COST_PER_TOKEN + outputTokens * OUTPUT_COST_PER_TOKEN,
    },
  };
}

export function createGeminiProvider(apiKey: string): LLMProvider {
  return {
    name: 'gemini',

    estimateCost(prompt: string): CostEstimate {
      const tokens = Math.ceil(prompt.length / AVG_CHARS_PER_TOKEN);
      const usd = tokens * INPUT_COST_PER_TOKEN + 500 * OUTPUT_COST_PER_TOKEN;
      return { tokens, usd };
    },

    async probe(): Promise<ProbeResult> {
      try {
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
        );
        if (!r.ok) return { ok: false, message: `HTTP ${r.status}` };
        return { ok: true, message: 'Key valid' };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : String(err) };
      }
    },

    async extractSkills(jd: JobDescription): Promise<LLMResponse<ExtractionResult>> {
      const prompt = buildExtractionPrompt(jd);
      const { content, usage } = await callGemini(apiKey, prompt);
      const parsed = parseLLMJSON(content, ExtractionResponseSchema, 'gemini');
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
      const { content, usage } = await callGemini(apiKey, prompt);
      const parsed = parseLLMJSON(content, DedupeResponseSchema, 'gemini');
      return { value: parsed, usage };
    },

    async proposeCredentialWeights(
      credential: Credential,
      skills: Skill[],
    ): Promise<LLMResponse<WeightProposal>> {
      const prompt = buildWeightProposalPrompt(credential, skills);
      const { content, usage } = await callGemini(apiKey, prompt);
      const parsed = parseLLMJSON(content, WeightResponseSchema, 'gemini');
      return {
        value: {
          attachments: parsed.attachments.filter((a) => skills.some((s) => s.id === a.skillId)),
        },
        usage,
      };
    },

    async clusterJobTitles(sourceTitles: string[]): Promise<LLMResponse<JobTitleClusterResult>> {
      const prompt = buildClusterTitlesPrompt(sourceTitles);
      const { content, usage } = await callGemini(apiKey, prompt);
      const parsed = parseLLMJSON(content, ClusterTitlesResponseSchema, 'gemini');
      return { value: parsed, usage };
    },
  };
}
