import type { JobDescription } from '../types';

export const EXTRACT_PROMPT_VERSION = 2;

export function buildExtractionPrompt(jd: JobDescription): string {
  return `You are a skill-extraction assistant. From the job description below, return:
1. A list of skills the role requires.
2. A short structured summary of the JD itself.

For each skill, provide:
- The exact phrase used in the JD
- A suggested canonical name (normalised — title case, standard spellings; e.g. "JavaScript" not "javascript")
- A suggested parent skill (or null for top-level skills; e.g. "React" parent is "JavaScript")

For the summary, extract:
- extractedTitle: the role title as written in the JD
- extractedCompany: the hiring company, or null
- extractedSeniority: e.g. "Junior", "Mid", "Senior", "Staff", "Principal", or null if not stated
- keyResponsibilities: 2–5 short bullets of the role's core responsibilities

Return a JSON object with this exact structure:
{
  "summary": {
    "extractedTitle": "Senior Backend Engineer",
    "extractedCompany": "Acme",
    "extractedSeniority": "Senior",
    "keyResponsibilities": ["…", "…"]
  },
  "skills": [
    {
      "phrase": "exact phrase from JD",
      "suggestedCanonical": "Canonical Skill Name",
      "suggestedParent": "Parent Skill Name or null"
    }
  ]
}

Rules:
- Extract only skills explicitly mentioned in the JD.
- Do not duplicate skills.
- Focus on skills the role requires, not company perks or boilerplate.

Job Description:
---
${jd.rawText}
---

Return only the JSON object, no other text.`;
}
