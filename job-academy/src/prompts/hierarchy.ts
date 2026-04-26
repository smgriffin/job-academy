import type { Skill, Credential } from '../types';

export const WEIGHT_PROMPT_VERSION = 1;

export function buildWeightProposalPrompt(credential: Credential, skills: Skill[]): string {
  const skillList = skills
    .map((s) => `- id: ${s.id}, name: "${s.canonicalName}"`)
    .join('\n');

  return `You are a credential weight estimator. Given a credential and a list of skills, propose how much weight this credential provides toward each relevant skill.

Weight guidelines (these represent roughly "frequency-points worth of competence"):
- Beginner course: ~1.5
- Intermediate course: ~3
- Advanced course / certification: ~5
- Multi-month bootcamp or degree-level: ~8
- Real project demonstrating skill: ~2-4 depending on complexity
- Self-assessed milestone: ~1-2

Credential: "${credential.name}"
Notes: ${credential.notes ?? '(none)'}

Available skills:
${skillList}

Return a JSON object with this exact structure:
{
  "attachments": [
    {
      "skillId": "skill-id",
      "weight": 3.0
    }
  ]
}

Only include skills that this credential genuinely addresses. Return only the JSON object, no other text.`;
}
