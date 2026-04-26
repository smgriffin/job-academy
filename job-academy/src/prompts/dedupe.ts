import type { Skill } from '../types';

export const DEDUPE_PROMPT_VERSION = 2;

export function buildDedupePrompt(
  rawPhrases: string[],
  existingSkills: Skill[],
  jobTitles: string[],
): string {
  const existingList = existingSkills
    .map(
      (s) =>
        `- id: ${s.id}, name: "${s.canonicalName}", aliases: [${s.aliases.map((a) => `"${a}"`).join(', ')}]`,
    )
    .join('\n');

  const titleList = jobTitles.map((t) => `- "${t}"`).join('\n');

  return `You are a skill deduplication assistant. You will be given:
- a list of raw skill phrases extracted from job descriptions
- a list of existing canonical skills (may be empty)
- a list of job titles the user is targeting

Your job:
1. Identify skills in the raw phrases that should be merged together (same skill, different phrasing).
2. Propose a parent–child hierarchy for skills that have clear sub-skill relationships.
3. Propose an industry grouping for each job title.

Raw phrases:
${rawPhrases.map((p) => `- "${p}"`).join('\n')}

Existing canonical skills:
${existingList || '(none yet)'}

Job titles:
${titleList || '(none yet)'}

Return a JSON object with this exact structure:
{
  "merges": [
    {
      "keepId": "existing-skill-id or null if this is a new skill",
      "newCanonicalName": "Canonical Name",
      "newAliases": ["alias1", "alias2"],
      "phrasesToMerge": ["phrase1", "phrase2"]
    }
  ],
  "hierarchyProposals": [
    {
      "childName": "Sub-skill Canonical Name",
      "parentName": "Parent Canonical Name"
    }
  ],
  "industryGroupings": [
    {
      "jobTitleName": "Senior Software Engineer",
      "industryName": "Technology"
    }
  ]
}

Rules:
- Use the EXACT canonical name (from "newCanonicalName" above) in hierarchyProposals — not a phrase.
- Only merge skills that are genuinely the same skill with different phrasing.
- Do not create overly deep hierarchies — max 2 levels deep.
- Only propose hierarchy if the relationship is clear and universally understood.
- Industry groupings should be broad (e.g. "Technology", "Healthcare", "Finance"), not company-specific.
- Cover EVERY raw phrase exactly once across the merges (each phrase appears in exactly one merge's phrasesToMerge).

Return only the JSON object, no other text.`;
}
