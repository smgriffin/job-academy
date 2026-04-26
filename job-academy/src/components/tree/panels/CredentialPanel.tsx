import { useState } from 'react';
import { useTreeStore } from '../../../store/tree-store';
import { useQueueStore } from '../../../store/queue-store';
import { useSettingsStore } from '../../../store/settings-store';
import { useUIStore } from '../../../store/ui-store';
import { Button } from '../../shared/Button';
import { proposeCredentialWeightsAsReview } from '../../../utils/pipeline';
import { ReviewSessionModal, reviewLabel } from '../../reviews/ReviewSessionModal';
import { isDue } from '../../../utils/sm2';

interface Props {
  credentialId: string;
  onClose: () => void;
}

export function CredentialPanel({ credentialId, onClose }: Props) {
  const { credentials, skills, toggleComplete, updateCredential, deleteCredential, setReviewEnrolment } = useTreeStore();
  const { reloadReviewItems } = useQueueStore();
  const { settings, addCost } = useSettingsStore();
  const { setActiveView } = useUIStore();
  const [proposing, setProposing] = useState(false);
  const [proposeErr, setProposeErr] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);

  const cred = credentials.find((c) => c.id === credentialId);
  if (!cred) return null;

  async function handleProposeWeights() {
    if (!settings.apiKey) {
      setProposeErr('Configure an API key in Settings first.');
      return;
    }
    if (!cred) return;
    setProposing(true);
    setProposeErr(null);
    try {
      const item = await proposeCredentialWeightsAsReview(cred, skills, settings, (u) =>
        void addCost(u.usd, u.inputTokens + u.outputTokens),
      );
      await reloadReviewItems();
      if (item) {
        setActiveView('review');
      } else {
        setProposeErr('LLM did not return any weight suggestions.');
      }
    } catch (err) {
      setProposeErr(err instanceof Error ? err.message : String(err));
    } finally {
      setProposing(false);
    }
  }

  const attachedSkills = cred.attachments
    .map((a) => ({ ...a, skill: skills.find((s) => s.id === a.skillId) }))
    .filter((a) => a.skill);

  const subCreds = credentials.filter((c) => c.parentCredentialId === credentialId);

  async function handleDelete() {
    if (confirm(`Delete "${cred?.name}"?`)) {
      await deleteCredential(credentialId);
      onClose();
    }
  }

  return (
    <div className="p-4 space-y-5">
      <div>
        <h3 className="text-lg font-bold text-zinc-100">{cred.name}</h3>
        {cred.manuallyAdded && <span className="text-xs text-zinc-500">Manually added</span>}
      </div>

      <div
        className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer ${
          cred.completed ? 'bg-green-900/30 border border-green-700' : 'bg-zinc-800'
        }`}
        onClick={() => toggleComplete(credentialId)}
      >
        <div
          className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
            cred.completed ? 'border-green-400 bg-green-400' : 'border-zinc-500'
          }`}
        >
          {cred.completed && <span className="text-zinc-900 font-bold">✓</span>}
        </div>
        <span className="text-sm text-zinc-200">
          {cred.completed ? 'Completed' : 'Mark as complete'}
        </span>
        {cred.completedAt && (
          <span className="text-xs text-zinc-500 ml-auto">
            {new Date(cred.completedAt).toLocaleDateString()}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void handleProposeWeights()}
          disabled={proposing || skills.length === 0}
          title="Ask the LLM to suggest weights for relevant skills (review-queued)"
        >
          {proposing ? 'Asking LLM…' : '✨ Suggest weights with LLM'}
        </Button>
        {proposeErr && <span className="text-xs text-red-400">{proposeErr}</span>}
      </div>

      {/* §12 SM-2 spaced review */}
      <div className="space-y-2 bg-zinc-800/50 border border-zinc-700 rounded p-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs text-zinc-400 uppercase tracking-wider">Spaced Review</h4>
          <label className="flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer">
            <input
              type="checkbox"
              checked={cred.reviewState !== null}
              onChange={(e) => void setReviewEnrolment(credentialId, e.target.checked)}
            />
            <span>{cred.reviewState !== null ? 'Enrolled' : 'Not enrolled'}</span>
          </label>
        </div>
        {cred.reviewState && (
          <>
            <div
              className={`text-sm ${
                isDue(cred.reviewState) ? 'text-amber-300' : 'text-zinc-300'
              }`}
            >
              {reviewLabel(cred)}
            </div>
            <p className="text-xs text-zinc-500 font-mono">
              ef {cred.reviewState.easeFactor.toFixed(2)} · reps {cred.reviewState.repetitions} · interval {cred.reviewState.interval}d
            </p>
            <Button variant="primary" size="sm" onClick={() => setReviewing(true)}>
              Review now
            </Button>
          </>
        )}
        {cred.reviewState === null && (
          <p className="text-xs text-zinc-500">
            Mark this credential complete (or tick "Enrolled") to start spaced review.
          </p>
        )}
      </div>

      {reviewing && (
        <ReviewSessionModal
          credentialId={credentialId}
          onClose={() => setReviewing(false)}
        />
      )}

      {attachedSkills.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs text-zinc-500 uppercase tracking-wider">Targets</h4>
          {attachedSkills.map(({ skillId, weight, skill }) => (
            <div
              key={skillId}
              className="flex justify-between items-center bg-zinc-800 rounded p-2 text-sm"
            >
              <span className="text-zinc-300">{skill?.canonicalName}</span>
              <span className="text-zinc-500 font-mono text-xs">weight: {weight}</span>
            </div>
          ))}
        </div>
      )}

      {subCreds.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs text-zinc-500 uppercase tracking-wider">
            Sub-credentials ({subCreds.length})
          </h4>
          {subCreds.map((sc) => (
            <div
              key={sc.id}
              className={`flex items-center gap-2 bg-zinc-800 rounded p-2 cursor-pointer hover:bg-zinc-700 ${
                sc.completed ? 'opacity-60' : ''
              }`}
              onClick={() => toggleComplete(sc.id)}
            >
              <div
                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  sc.completed ? 'border-green-400 bg-green-400' : 'border-zinc-500'
                }`}
              >
                {sc.completed && <span className="text-zinc-900 text-xs">✓</span>}
              </div>
              <span
                className={`text-sm flex-1 ${sc.completed ? 'line-through text-zinc-500' : 'text-zinc-200'}`}
              >
                {sc.name}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1">
        <h4 className="text-xs text-zinc-500 uppercase tracking-wider">Notes</h4>
        <textarea
          value={cred.notes ?? ''}
          onChange={(e) => updateCredential(credentialId, { notes: e.target.value || null })}
          placeholder="Add notes..."
          rows={3}
          className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-300 resize-none"
        />
      </div>

      <Button variant="danger" size="sm" onClick={handleDelete}>
        Delete credential
      </Button>
    </div>
  );
}
