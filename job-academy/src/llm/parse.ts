import type { z } from 'zod';
import { LLMError } from './types';

// Strip a markdown code fence if the model wrapped its JSON in one.
function stripFence(text: string): string {
  return text.replace(/^```(?:json)?\s*/m, '').replace(/\s*```\s*$/m, '').trim();
}

export function parseLLMJSON<T>(
  text: string,
  schema: z.ZodType<T>,
  provider: string,
): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFence(text));
  } catch {
    throw new LLMError(
      `Failed to parse ${provider} JSON response: ${text.slice(0, 200)}`,
      provider,
      false,
    );
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new LLMError(
      `${provider} response failed validation: ${result.error.message}`,
      provider,
      false,
    );
  }
  return result.data;
}
