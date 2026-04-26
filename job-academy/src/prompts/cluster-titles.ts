export const CLUSTER_TITLES_PROMPT_VERSION = 1;

export function buildClusterTitlesPrompt(sourceTitles: string[]): string {
  return `You are a job-title clustering assistant. Given a list of source titles
that the user has tagged on their job descriptions, group titles that refer to
the same role.

Source titles:
${sourceTitles.map((t) => `- "${t}"`).join('\n')}

Return a JSON object with this exact structure:
{
  "clusters": [
    {
      "canonicalName": "Senior Software Engineer",
      "aliases": ["Sr. Software Engineer", "Sr. SWE", "Senior Backend Engineer"]
    }
  ]
}

Rules:
- The canonicalName MUST be the most general / least company-specific phrasing.
- Each source title MUST appear in EXACTLY ONE cluster — either as the canonicalName itself or in aliases.
- Do not invent titles that aren't in the source list.
- Only group titles that actually refer to the same role (e.g. "Sr. SWE" and
  "Senior Software Engineer" → cluster; "Software Engineer" and "Engineering
  Manager" → separate clusters).
- A cluster of size 1 (canonicalName only, no aliases) is valid and means
  "this title doesn't merge with anything else."

Return only the JSON object, no other text.`;
}
