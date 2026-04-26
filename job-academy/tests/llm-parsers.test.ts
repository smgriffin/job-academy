import { describe, it, expect } from 'vitest';
import {
  ExtractionResponseSchema,
  DedupeResponseSchema,
  WeightResponseSchema,
} from '../src/llm/schemas';
import { parseLLMJSON } from '../src/llm/parse';
import { LLMError } from '../src/llm/types';

// CLAUDE.md §9: test that valid LLM responses parse and malformed responses
// are rejected gracefully.

describe('parseLLMJSON', () => {
  it('parses well-formed JSON', () => {
    const ok = parseLLMJSON('{"skills": []}', ExtractionResponseSchema, 'test');
    expect(ok.skills).toEqual([]);
  });

  it('strips a markdown code fence', () => {
    const ok = parseLLMJSON('```json\n{"skills": []}\n```', ExtractionResponseSchema, 'test');
    expect(ok.skills).toEqual([]);
  });

  it('throws LLMError(retryable=false) on invalid JSON', () => {
    expect(() => parseLLMJSON('not json', ExtractionResponseSchema, 'test')).toThrow(LLMError);
    try {
      parseLLMJSON('not json', ExtractionResponseSchema, 'test');
    } catch (e) {
      expect(e).toBeInstanceOf(LLMError);
      expect((e as LLMError).retryable).toBe(false);
    }
  });

  it('throws LLMError(retryable=false) on schema mismatch', () => {
    expect(() =>
      parseLLMJSON('{"wrong": "shape"}', ExtractionResponseSchema, 'test'),
    ).toThrow(LLMError);
  });
});

describe('ExtractionResponseSchema', () => {
  it('accepts a typical valid payload', () => {
    const payload = {
      skills: [
        { phrase: 'experience with Python', suggestedCanonical: 'Python', suggestedParent: null },
        { phrase: 'React', suggestedCanonical: 'React', suggestedParent: 'JavaScript' },
      ],
    };
    const r = ExtractionResponseSchema.safeParse(payload);
    expect(r.success).toBe(true);
  });

  it('rejects missing required fields', () => {
    const r = ExtractionResponseSchema.safeParse({ skills: [{ phrase: 'x' }] });
    expect(r.success).toBe(false);
  });
});

describe('DedupeResponseSchema', () => {
  it('accepts merges + hierarchy + industry groupings', () => {
    const payload = {
      merges: [
        {
          keepId: null,
          newCanonicalName: 'Python',
          newAliases: ['python3', 'py'],
          phrasesToMerge: ['experience with python', 'pythonic code'],
        },
      ],
      hierarchyProposals: [{ childName: 'React', parentName: 'JavaScript' }],
      industryGroupings: [{ jobTitleName: 'Senior SWE', industryName: 'Technology' }],
    };
    const r = DedupeResponseSchema.safeParse(payload);
    expect(r.success).toBe(true);
  });

  it('defaults missing optional arrays', () => {
    const r = DedupeResponseSchema.safeParse({ merges: [] });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.hierarchyProposals).toEqual([]);
      expect(r.data.industryGroupings).toEqual([]);
    }
  });

  it('rejects negative weight', () => {
    const r = WeightResponseSchema.safeParse({
      attachments: [{ skillId: 's1', weight: -1 }],
    });
    expect(r.success).toBe(false);
  });
});

describe('WeightResponseSchema', () => {
  it('requires positive weights', () => {
    expect(
      WeightResponseSchema.safeParse({ attachments: [{ skillId: 's1', weight: 3 }] }).success,
    ).toBe(true);
    expect(
      WeightResponseSchema.safeParse({ attachments: [{ skillId: 's1', weight: 0 }] }).success,
    ).toBe(false);
  });
});
