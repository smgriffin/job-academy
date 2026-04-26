import { useState } from 'react';
import { Button } from '../shared/Button';
import type { JobDescription } from '../../types';

interface Props {
  jd: JobDescription;
  onDelete: () => void;
  degraded?: boolean;
}

const STATUS_COLORS: Record<JobDescription['status'], string> = {
  pending: 'text-yellow-400',
  parsing: 'text-blue-400',
  parsed: 'text-green-400',
  failed: 'text-red-400',
  reviewed: 'text-indigo-400',
};

export function JDCard({ jd, onDelete, degraded }: Props) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="bg-zinc-800 border border-zinc-700 rounded-lg p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-xs font-mono uppercase ${STATUS_COLORS[jd.status]}`}>
              {jd.status}
            </span>
            {degraded && (
              <span
                className="text-xs font-mono uppercase text-amber-400 bg-amber-400/10 border border-amber-400/40 rounded px-1.5"
                title="LLM extraction failed for this JD; keyword fallback was used and quality may be lower"
              >
                degraded
              </span>
            )}
            {jd.userMetadata.company && (
              <span className="text-xs text-zinc-500">{jd.userMetadata.company}</span>
            )}
          </div>
          <p className="text-sm text-zinc-200 mt-1 truncate">
            {jd.rawText.slice(0, 120)}
            {jd.rawText.length > 120 ? '...' : ''}
          </p>
        </div>
        <div className="flex gap-1 shrink-0">
          <Button variant="ghost" size="sm" onClick={() => setExpanded((e) => !e)}>
            {expanded ? 'Collapse' : 'Expand'}
          </Button>
          <Button variant="danger" size="sm" onClick={onDelete}>
            Delete
          </Button>
        </div>
      </div>
      {expanded && (
        <pre className="text-xs text-zinc-400 bg-zinc-900 rounded p-3 overflow-auto max-h-64 whitespace-pre-wrap">
          {jd.rawText}
        </pre>
      )}
      {jd.extractedSkillIds.length > 0 && (
        <p className="text-xs text-zinc-500">
          {jd.extractedSkillIds.length} skill{jd.extractedSkillIds.length === 1 ? '' : 's'} extracted
        </p>
      )}
    </div>
  );
}
