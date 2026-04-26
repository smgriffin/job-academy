import type { LLMProvider, CostEstimate, LLMResponse, ProbeResult, Usage } from './types';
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

const FREE_USAGE: Usage = { inputTokens: 0, outputTokens: 0, usd: 0 };

interface OllamaCallResult {
  content: string;
  usage: Usage;
}

async function callOllama(baseUrl: string, model: string, prompt: string): Promise<OllamaCallResult> {
  const response = await fetch(`${baseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      format: 'json',
      stream: false,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new LLMError(`Ollama API error ${response.status}: ${body}`, 'ollama', false);
  }

  const data = (await response.json()) as {
    response: string;
    prompt_eval_count?: number;
    eval_count?: number;
  };
  return {
    content: data.response ?? '',
    usage: {
      inputTokens: data.prompt_eval_count ?? 0,
      outputTokens: data.eval_count ?? 0,
      usd: 0,
    },
  };
}

// For Ollama, the "apiKey" field is repurposed as "baseUrl:::modelName"
// since there's no real key — it's a local server.
function parseOllamaConfig(apiKey: string): { baseUrl: string; model: string } {
  const [baseUrl, model] = apiKey.split(':::');
  return {
    baseUrl: baseUrl || 'http://localhost:11434',
    model: model || 'llama3',
  };
}

export function createOllamaProvider(apiKey: string): LLMProvider {
  const { baseUrl, model } = parseOllamaConfig(apiKey);

  return {
    name: 'ollama',

    estimateCost(_prompt: string): CostEstimate {
      return { tokens: 0, usd: 0 };
    },

    async probe(): Promise<ProbeResult> {
      try {
        const r = await fetch(`${baseUrl}/api/tags`);
        if (!r.ok) return { ok: false, message: `HTTP ${r.status}` };
        const data = (await r.json()) as { models?: Array<{ name: string }> };
        const has = data.models?.some((m) => m.name.startsWith(model));
        return {
          ok: true,
          message: has
            ? `Reachable; model "${model}" present`
            : `Reachable; model "${model}" not pulled (run: ollama pull ${model})`,
        };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : String(err) };
      }
    },

    async extractSkills(jd: JobDescription): Promise<LLMResponse<ExtractionResult>> {
      const prompt = buildExtractionPrompt(jd);
      const { content, usage } = await callOllama(baseUrl, model, prompt);
      const parsed = parseLLMJSON(content, ExtractionResponseSchema, 'ollama');
      return {
        value: {
          jobDescriptionId: jd.id,
          rawSkills: parsed.skills,
          summary: parsed.summary ?? null,
        },
        usage: { ...FREE_USAGE, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
      };
    },

    async dedupeAndHierarchize(
      rawPhrases: string[],
      existingSkills: Skill[],
      jobTitles: string[],
    ): Promise<LLMResponse<DedupResult>> {
      const prompt = buildDedupePrompt(rawPhrases, existingSkills, jobTitles);
      const { content, usage } = await callOllama(baseUrl, model, prompt);
      const parsed = parseLLMJSON(content, DedupeResponseSchema, 'ollama');
      return { value: parsed, usage };
    },

    async proposeCredentialWeights(
      credential: Credential,
      skills: Skill[],
    ): Promise<LLMResponse<WeightProposal>> {
      const prompt = buildWeightProposalPrompt(credential, skills);
      const { content, usage } = await callOllama(baseUrl, model, prompt);
      const parsed = parseLLMJSON(content, WeightResponseSchema, 'ollama');
      return {
        value: {
          attachments: parsed.attachments.filter((a) => skills.some((s) => s.id === a.skillId)),
        },
        usage,
      };
    },

    async clusterJobTitles(sourceTitles: string[]): Promise<LLMResponse<JobTitleClusterResult>> {
      const prompt = buildClusterTitlesPrompt(sourceTitles);
      const { content, usage } = await callOllama(baseUrl, model, prompt);
      const parsed = parseLLMJSON(content, ClusterTitlesResponseSchema, 'ollama');
      return { value: parsed, usage };
    },
  };
}
