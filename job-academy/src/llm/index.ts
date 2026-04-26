// Provider factory. The four adapters are dynamic-imported so only the active
// provider's code lands in the bundle the user actually downloads.

export type { LLMProvider, CostEstimate, LLMResponse, Usage, ProbeResult } from './types';
export { LLMError } from './types';

import type { Settings } from '../types';
import type { LLMProvider } from './types';

export async function createProvider(
  settings: Pick<Settings, 'apiProvider' | 'apiKey'>,
): Promise<LLMProvider> {
  switch (settings.apiProvider) {
    case 'anthropic': {
      const m = await import('./anthropic');
      return m.createAnthropicProvider(settings.apiKey);
    }
    case 'openai': {
      const m = await import('./openai');
      return m.createOpenAIProvider(settings.apiKey);
    }
    case 'gemini': {
      const m = await import('./gemini');
      return m.createGeminiProvider(settings.apiKey);
    }
    case 'ollama': {
      const m = await import('./ollama');
      return m.createOllamaProvider(settings.apiKey);
    }
  }
}
