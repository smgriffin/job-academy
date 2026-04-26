import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { Button } from '../shared/Button';
import { useTreeStore } from '../../store/tree-store';
import { applySM2, QUALITY_GRADES, daysUntilDue, type QualityGrade } from '../../utils/sm2';
import type { Credential, ReviewState } from '../../types';

interface Props {
  credentialId: string;
  onClose: () => void;
  // Optional: called after each grade so a multi-card session can advance.
  onGraded?: (next: { state: ReviewState; quality: QualityGrade }) => void;
}

const GRADES: Array<{ label: string; quality: QualityGrade; tone: string; hint: string }> = [
  { label: 'Forgot',  quality: QUALITY_GRADES.forgot, tone: 'bg-red-700/80 hover:bg-red-700',     hint: '< 1 day' },
  { label: 'Hard',    quality: QUALITY_GRADES.hard,   tone: 'bg-amber-600/80 hover:bg-amber-600', hint: 'restart short' },
  { label: 'Good',    quality: QUALITY_GRADES.good,   tone: 'bg-emerald-700/80 hover:bg-emerald-700', hint: 'on schedule' },
  { label: 'Easy',    quality: QUALITY_GRADES.easy,   tone: 'bg-indigo-700/80 hover:bg-indigo-700',  hint: 'longer interval' },
];

export function ReviewSessionModal({ credentialId, onClose, onGraded }: Props) {
  const credentials = useTreeStore((s) => s.credentials);
  const skills = useTreeStore((s) => s.skills);
  const grade = useTreeStore((s) => s.gradeReview);
  const [feedback, setFeedback] = useState<{ days: number; quality: QualityGrade } | null>(null);

  const cred = credentials.find((c) => c.id === credentialId);
  if (!cred) return null;

  const targetSkills = cred.attachments
    .map((a) => skills.find((s) => s.id === a.skillId)?.canonicalName)
    .filter(Boolean) as string[];

  async function handleGrade(quality: QualityGrade) {
    if (!cred) return;
    const previewState = applySM2(
      cred.reviewState ?? {
        easeFactor: 2.5,
        interval: 0,
        repetitions: 0,
        lastReviewedAt: null,
        nextReviewAt: null,
      },
      quality,
    );
    await grade(cred.id, quality);
    const days = daysUntilDue(previewState);
    setFeedback({ days, quality });
    onGraded?.({ state: previewState, quality });
  }

  return (
    <Modal
      title="Review"
      onClose={onClose}
      footer={
        <Button variant="ghost" onClick={onClose}>
          {feedback ? 'Done' : 'Cancel'}
        </Button>
      }
    >
      <div className="space-y-5">
        <div>
          <h3 className="text-lg font-bold text-zinc-100">{cred.name}</h3>
          {targetSkills.length > 0 && (
            <p className="text-xs text-zinc-500 mt-1">
              Targets: {targetSkills.join(', ')}
            </p>
          )}
          {cred.notes && (
            <p className="text-sm text-zinc-300 mt-2 bg-zinc-800 rounded p-2 whitespace-pre-wrap">
              {cred.notes}
            </p>
          )}
        </div>

        {cred.reviewState && (
          <div className="text-xs text-zinc-500 font-mono space-y-0.5">
            <div>Repetitions: {cred.reviewState.repetitions}</div>
            <div>Ease factor: {cred.reviewState.easeFactor.toFixed(2)}</div>
            {cred.reviewState.lastReviewedAt && (
              <div>
                Last reviewed:{' '}
                {new Date(cred.reviewState.lastReviewedAt).toLocaleDateString()}
              </div>
            )}
          </div>
        )}

        {!feedback ? (
          <div>
            <p className="text-sm text-zinc-300 mb-2">How well did you recall this?</p>
            <div className="grid grid-cols-2 gap-2">
              {GRADES.map((g) => (
                <button
                  key={g.label}
                  onClick={() => void handleGrade(g.quality)}
                  className={`${g.tone} text-white rounded-md px-3 py-3 text-sm font-medium cursor-pointer transition-colors`}
                  title={g.hint}
                >
                  <div>{g.label}</div>
                  <div className="text-[10px] opacity-80 mt-0.5">{g.hint}</div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="bg-emerald-900/30 border border-emerald-700 rounded p-3 text-sm text-emerald-200">
            Graded. Next review in{' '}
            <span className="font-bold">
              {feedback.days <= 0 ? 'today' : `${feedback.days} day${feedback.days === 1 ? '' : 's'}`}
            </span>
            .
          </div>
        )}
      </div>
    </Modal>
  );
}

// Tiny helper for showing summary stats on a credential's review state.
export function reviewLabel(cred: Credential, now: number = Date.now()): string {
  if (!cred.reviewState || !cred.reviewState.nextReviewAt) return 'Not in review';
  const days = Math.ceil((cred.reviewState.nextReviewAt - now) / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'Due now';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}
