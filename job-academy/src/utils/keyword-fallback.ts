// Heuristic skill extractor used when an LLM call fails (CLAUDE.md §3.7).
//
// The extractor MUST NOT carry a curated skill taxonomy (§3.9 "no skill slop").
// It only pulls candidate phrases from the JD text itself; the review queue is
// the safety net for false positives.

import type { JobDescription, ExtractionResult, RawSkill } from '../types';

const TRIGGER_PATTERNS: RegExp[] = [
  /(?:experience|expertise|background|familiarity|fluency)\s+(?:with|in)\s+([A-Za-z0-9.+#/\-\s]{2,60})/gi,
  /(?:proficient|skilled|competent|fluent|comfortable)\s+(?:with|in)\s+([A-Za-z0-9.+#/\-\s]{2,60})/gi,
  /(?:knowledge|understanding|grasp|command)\s+of\s+([A-Za-z0-9.+#/\-\s]{2,60})/gi,
  /(?:using|use|leveraging|leverage|building\s+with)\s+([A-Za-z0-9.+#/\-\s]{2,60})/gi,
];

const ACRONYM_RE = /\b[A-Z]{2,5}(?:\.[A-Z]+)?\b/g;
const PROPER_PHRASE_RE = /\b[A-Z][A-Za-z0-9.+#-]+(?:\s+[A-Z][A-Za-z0-9.+#-]+){0,3}\b/g;

const STOPWORDS = new Set(
  [
    'I', 'We', 'You', 'They', 'The', 'A', 'An', 'And', 'Or', 'But', 'If', 'Then', 'For', 'Of',
    'On', 'In', 'At', 'To', 'By', 'With', 'From', 'As', 'Is', 'Are', 'Be', 'Been', 'Being',
    'Will', 'Would', 'Should', 'Could', 'May', 'Must', 'Can', 'Job', 'Role', 'Team', 'Company',
    'Position', 'Description', 'Requirements', 'Responsibilities', 'About', 'Us',
  ].map((s) => s.toLowerCase()),
);

function clean(phrase: string): string {
  return phrase
    .replace(/[‘’“”]/g, '')
    .replace(/[,.;:!?()\[\]"']+$/g, '')
    .replace(/^[,.;:!?()\[\]"']+/g, '')
    .trim();
}

function isInteresting(phrase: string): boolean {
  if (phrase.length < 2 || phrase.length > 60) return false;
  if (STOPWORDS.has(phrase.toLowerCase())) return false;
  if (/^\d+$/.test(phrase)) return false;
  return true;
}

export function extractKeywordSkills(jd: JobDescription): ExtractionResult {
  const text = jd.rawText;
  const phrases = new Set<string>();

  for (const pattern of TRIGGER_PATTERNS) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      // Each capture may chain further skills via "and/or/,". Split.
      const captured = match[1] ?? '';
      for (const part of captured.split(/(?:,|\band\b|\bor\b|\/)/i)) {
        const cleaned = clean(part);
        if (isInteresting(cleaned)) phrases.add(cleaned);
      }
    }
  }

  for (const m of text.matchAll(ACRONYM_RE)) {
    const cleaned = clean(m[0]);
    if (isInteresting(cleaned)) phrases.add(cleaned);
  }

  for (const m of text.matchAll(PROPER_PHRASE_RE)) {
    const cleaned = clean(m[0]);
    if (isInteresting(cleaned) && cleaned.split(/\s+/).length <= 4) phrases.add(cleaned);
  }

  const rawSkills: RawSkill[] = Array.from(phrases).map((phrase) => ({
    phrase,
    suggestedCanonical: phrase,
    suggestedParent: null,
  }));

  return { jobDescriptionId: jd.id, rawSkills };
}
