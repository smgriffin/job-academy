import { useState } from 'react';
import { useTreeStore } from '../../store/tree-store';
import { Button } from '../shared/Button';
import { ReviewSessionModal } from './ReviewSessionModal';
import { isDue, daysUntilDue } from '../../utils/sm2';
import type { Credential } from '../../types';

export function ReviewsView() {
  const credentials = useTreeStore((s) => s.credentials);
  const skills = useTreeStore((s) => s.skills);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sessionQueue, setSessionQueue] = useState<string[] | null>(null);

  const enrolled = credentials.filter((c) => c.reviewState !== null);
  const due = enrolled
    .filter((c) => isDue(c.reviewState))
    // Most overdue first
    .sort((a, b) => (a.reviewState!.nextReviewAt ?? 0) - (b.reviewState!.nextReviewAt ?? 0));
  const upcoming = enrolled
    .filter((c) => !isDue(c.reviewState))
    .sort((a, b) => (a.reviewState!.nextReviewAt ?? 0) - (b.reviewState!.nextReviewAt ?? 0));

  function startSession() {
    if (due.length === 0) return;
    const ids = due.map((c) => c.id);
    setSessionQueue(ids);
    setActiveId(ids[0]);
  }

  function advanceSession() {
    if (!sessionQueue) {
      setActiveId(null);
      return;
    }
    const idx = sessionQueue.findIndex((id) => id === activeId);
    const next = sessionQueue[idx + 1];
    if (next) setActiveId(next);
    else {
      setSessionQueue(null);
      setActiveId(null);
    }
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-100">
          Reviews
          {due.length > 0 && (
            <span className="ml-2 text-sm font-normal text-amber-400">
              ({due.length} due)
            </span>
          )}
        </h1>
        {due.length > 0 && (
          <Button variant="primary" onClick={startSession}>
            Start session ({due.length})
          </Button>
        )}
      </div>

      {enrolled.length === 0 && (
        <div className="text-center py-20 text-zinc-500 space-y-2">
          <p className="text-lg">Nothing in review yet</p>
          <p className="text-sm">
            When you mark a credential complete, it's auto-enrolled in spaced review using SM-2.
          </p>
        </div>
      )}

      {due.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">
            Due now
          </h2>
          <div className="space-y-2">
            {due.map((c) => (
              <ReviewCard key={c.id} cred={c} skills={skills} onReview={() => setActiveId(c.id)} />
            ))}
          </div>
        </section>
      )}

      {upcoming.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-zinc-500 uppercase tracking-wider">
            Upcoming
          </h2>
          <div className="space-y-2">
            {upcoming.slice(0, 20).map((c) => (
              <ReviewCard key={c.id} cred={c} skills={skills} onReview={() => setActiveId(c.id)} />
            ))}
            {upcoming.length > 20 && (
              <p className="text-xs text-zinc-600">+{upcoming.length - 20} more</p>
            )}
          </div>
        </section>
      )}

      {activeId && (
        <ReviewSessionModal
          credentialId={activeId}
          onClose={() => {
            setActiveId(null);
            setSessionQueue(null);
          }}
          onGraded={() => {
            if (sessionQueue) advanceSession();
          }}
        />
      )}
    </div>
  );
}

function ReviewCard({
  cred,
  skills,
  onReview,
}: {
  cred: Credential;
  skills: Array<{ id: string; canonicalName: string }>;
  onReview: () => void;
}) {
  const days = daysUntilDue(cred.reviewState);
  const dueLabel =
    days <= 0 ? `Overdue ${Math.abs(days)}d` : days === 1 ? 'Tomorrow' : `In ${days}d`;
  const targetNames = cred.attachments
    .map((a) => skills.find((s) => s.id === a.skillId)?.canonicalName)
    .filter(Boolean)
    .slice(0, 3) as string[];

  return (
    <div className="bg-zinc-800 border border-zinc-700 rounded-lg p-3 flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-zinc-100 truncate">{cred.name}</p>
        {targetNames.length > 0 && (
          <p className="text-xs text-zinc-500 truncate">{targetNames.join(' · ')}</p>
        )}
      </div>
      <span
        className={`text-xs font-mono px-2 py-0.5 rounded ${
          days <= 0 ? 'bg-amber-500/15 text-amber-300' : 'bg-zinc-700 text-zinc-300'
        }`}
      >
        {dueLabel}
      </span>
      <Button variant="primary" size="sm" onClick={onReview}>
        Review
      </Button>
    </div>
  );
}
