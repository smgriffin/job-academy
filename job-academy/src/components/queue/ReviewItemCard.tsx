import { useState } from 'react';
import { Button } from '../shared/Button';
import { ReviewPayloadPreview } from './ReviewPayloadPreview';
import type { ReviewQueueItem } from '../../types';

interface Props {
  item: ReviewQueueItem;
  onAccept: () => void | Promise<void>;
  onReject: () => void | Promise<void>;
  readonly?: boolean;
}

const TYPE_LABELS: Record<ReviewQueueItem['type'], string> = {
  skill_extraction: 'Skill Extraction',
  skill_merge: 'Skill Merge',
  hierarchy_proposal: 'Hierarchy Proposal',
  industry_grouping: 'Industry Grouping',
  job_title_merge: 'Job Title Cluster',
  credential_weight: 'Credential Weight',
};

const STATUS_COLORS: Record<ReviewQueueItem['status'], string> = {
  pending: 'text-yellow-400',
  accepted: 'text-green-400',
  rejected: 'text-red-400',
  edited: 'text-blue-400',
};

export function ReviewItemCard({ item, onAccept, onReject, readonly }: Props) {
  const [accepting, setAccepting] = useState(false);

  async function handleAccept() {
    setAccepting(true);
    try {
      await onAccept();
    } finally {
      setAccepting(false);
    }
  }

  return (
    <div
      className={`bg-zinc-800 border rounded-lg p-4 space-y-3 ${
        item.status === 'pending' ? 'border-zinc-700' : 'border-zinc-800 opacity-60'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs bg-zinc-700 text-zinc-300 rounded px-2 py-0.5 font-mono">
            {TYPE_LABELS[item.type]}
          </span>
          {item.status !== 'pending' && (
            <span className={`text-xs font-mono uppercase ${STATUS_COLORS[item.status]}`}>
              {item.status}
            </span>
          )}
        </div>
        {!readonly && item.status === 'pending' && (
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => void onReject()}>
              Reject
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleAccept()}
              disabled={accepting}
            >
              {accepting ? 'Applying…' : 'Accept'}
            </Button>
          </div>
        )}
      </div>

      <ReviewPayloadPreview item={item} />
    </div>
  );
}
