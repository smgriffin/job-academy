import { z } from 'zod';

// Shared response schemas — every adapter parses provider output through these
// before returning. Per CLAUDE.md §8: never trust LLM output without Zod validation.

export const ExtractionResponseSchema = z.object({
  // Summary is optional for back-compat: older prompts and lightweight models
  // may omit it. Skill list is the load-bearing field.
  summary: z
    .object({
      extractedTitle: z.string(),
      extractedCompany: z.string().nullable(),
      extractedSeniority: z.string().nullable(),
      keyResponsibilities: z.array(z.string()),
    })
    .nullable()
    .optional(),
  skills: z.array(
    z.object({
      phrase: z.string(),
      suggestedCanonical: z.string(),
      suggestedParent: z.string().nullable(),
    }),
  ),
});

export const DedupeResponseSchema = z.object({
  merges: z.array(
    z.object({
      keepId: z.string().nullable(),
      newCanonicalName: z.string(),
      newAliases: z.array(z.string()),
      phrasesToMerge: z.array(z.string()),
    }),
  ),
  hierarchyProposals: z
    .array(
      z.object({
        childName: z.string(),
        parentName: z.string(),
      }),
    )
    .default([]),
  industryGroupings: z
    .array(
      z.object({
        jobTitleName: z.string(),
        industryName: z.string(),
      }),
    )
    .default([]),
});

export const WeightResponseSchema = z.object({
  attachments: z.array(
    z.object({
      skillId: z.string(),
      weight: z.number().positive(),
    }),
  ),
});

export const ClusterTitlesResponseSchema = z.object({
  clusters: z.array(
    z.object({
      canonicalName: z.string(),
      aliases: z.array(z.string()).default([]),
    }),
  ),
});

export type ExtractionResponse = z.infer<typeof ExtractionResponseSchema>;
export type DedupeResponse = z.infer<typeof DedupeResponseSchema>;
export type WeightResponse = z.infer<typeof WeightResponseSchema>;
export type ClusterTitlesResponse = z.infer<typeof ClusterTitlesResponseSchema>;
