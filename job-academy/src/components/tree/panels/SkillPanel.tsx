import { useState } from 'react';
import { useTreeStore } from '../../../store/tree-store';
import { useQueueStore } from '../../../store/queue-store';
import { useSettingsStore } from '../../../store/settings-store';
import { Button } from '../../shared/Button';
import { computeSize, computeFillPct } from '../../../tree/math';
import { AddCredentialModal } from '../AddCredentialModal';
import type { Credential } from '../../../types';

interface Props {
  skillId: string;
  onClose: () => void;
}

export function SkillPanel({ skillId, onClose }: Props) {
  const {
    skills,
    credentials,
    skillMentions,
    toggleComplete,
    updateSkill,
    deleteSkill,
    markSkillComplete,
    unmarkSkillComplete,
  } = useTreeStore();
  const { jds } = useQueueStore();
  const { settings } = useSettingsStore();
  const [showAddCred, setShowAddCred] = useState(false);

  const skill = skills.find((s) => s.id === skillId);
  if (!skill) return null;

  const descendantCount = skills.filter((s) => {
    let cur = s.parentSkillId;
    while (cur) {
      if (cur === skillId) return true;
      cur = skills.find((p) => p.id === cur)?.parentSkillId ?? null;
    }
    return false;
  }).length;

  const attachedCreds = credentials.filter((c) =>
    c.attachments.some((a) => a.skillId === skillId),
  );
  const jobTitleNames = Array.from(
    new Set(
      jds
        .filter((jd) => jd.extractedSkillIds.includes(skillId))
        .map((jd) => jd.userMetadata.jobTitle),
    ),
  );

  async function handleDelete() {
    if (confirm(`Delete skill "${skill?.canonicalName}"? Attached credentials remain.`)) {
      await deleteSkill(skillId);
      onClose();
    }
  }

  return (
    <div className="p-4 space-y-5">
      <div>
        <h3 className="text-lg font-bold text-zinc-100">{skill.canonicalName}</h3>
        {skill.aliases.length > 0 && (
          <p className="text-xs text-zinc-500 mt-1">Also: {skill.aliases.join(', ')}</p>
        )}
        {skill.manuallyAdded && (
          <span className="text-xs text-amber-400 bg-amber-400/10 rounded px-1.5 py-0.5">
            Manually added
          </span>
        )}
      </div>

      {jobTitleNames.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs text-zinc-500 uppercase tracking-wider">By Job Title</h4>
          {jobTitleNames.map((title) => {
            const size = computeSize(skillId, title, skillMentions, jds, skill, settings.scaleFactor);
            const fill = computeFillPct(
              skillId,
              title,
              skillMentions,
              jds,
              skill,
              credentials,
              settings.scaleFactor,
            );
            return (
              <div key={title} className="bg-zinc-800 rounded p-2 text-sm">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-zinc-300">{title}</span>
                  <span className="text-zinc-400 font-mono text-xs">{Math.round(fill * 100)}%</span>
                </div>
                <div className="h-1.5 bg-zinc-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 transition-all"
                    style={{ width: `${fill * 100}%` }}
                  />
                </div>
                <p className="text-xs text-zinc-500 mt-1">
                  Size {size.toFixed(1)} / {settings.scaleFactor}
                </p>
              </div>
            );
          })}
        </div>
      )}

      <div className="space-y-1">
        <h4 className="text-xs text-zinc-500 uppercase tracking-wider">Notes</h4>
        <textarea
          value={skill.description ?? ''}
          onChange={(e) => updateSkill(skillId, { description: e.target.value || null })}
          placeholder="Add notes..."
          rows={3}
          className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-300 resize-none"
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs text-zinc-500 uppercase tracking-wider">
            Credentials ({attachedCreds.length})
          </h4>
          <Button variant="ghost" size="sm" onClick={() => setShowAddCred(true)}>
            + Add
          </Button>
        </div>

        {attachedCreds.map((cred) => (
          <CredentialRow
            key={cred.id}
            cred={cred}
            skillId={skillId}
            onToggle={() => toggleComplete(cred.id)}
          />
        ))}

        {attachedCreds.length === 0 && (
          <p className="text-xs text-zinc-600">No credentials attached yet.</p>
        )}
      </div>

      <div className="space-y-2 bg-zinc-800/50 border border-zinc-700 rounded p-3">
        <h4 className="text-xs text-zinc-400 uppercase tracking-wider">Mastery</h4>
        {skill.completed ? (
          <>
            <p className="text-sm text-emerald-300">
              Marked complete{skill.completedAt ? ` on ${new Date(skill.completedAt).toLocaleDateString()}` : ''}.
            </p>
            <Button variant="secondary" size="sm" onClick={() => void unmarkSkillComplete(skillId)}>
              Un-mark complete
            </Button>
          </>
        ) : (
          <>
            <p className="text-xs text-zinc-500">
              Marks this skill complete and removes it from spaced review.
              {descendantCount > 0 && ` Cascades down to ${descendantCount} descendant skill${descendantCount === 1 ? '' : 's'}.`}
            </p>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                if (descendantCount === 0 || confirm(`This will mark ${descendantCount} descendant skill${descendantCount === 1 ? '' : 's'} complete too. Continue?`)) {
                  void markSkillComplete(skillId);
                }
              }}
            >
              Mark complete
            </Button>
          </>
        )}
      </div>

      <Button variant="danger" size="sm" onClick={handleDelete}>
        Delete skill
      </Button>

      {showAddCred && (
        <AddCredentialModal
          initialSkillId={skillId}
          onClose={() => setShowAddCred(false)}
        />
      )}
    </div>
  );
}

function CredentialRow({
  cred,
  skillId,
  onToggle,
}: {
  cred: Credential;
  skillId: string;
  onToggle: () => void;
}) {
  const attachment = cred.attachments.find((a) => a.skillId === skillId);
  return (
    <div
      className={`flex items-center gap-2 bg-zinc-800 rounded p-2 cursor-pointer hover:bg-zinc-700 transition-colors ${
        cred.completed ? 'opacity-60' : ''
      }`}
      onClick={onToggle}
      title="Click to toggle completion"
    >
      <div
        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
          cred.completed ? 'border-green-400 bg-green-400' : 'border-zinc-500'
        }`}
      >
        {cred.completed && <span className="text-zinc-900 text-xs">✓</span>}
      </div>
      <span
        className={`text-sm flex-1 ${cred.completed ? 'line-through text-zinc-500' : 'text-zinc-200'}`}
      >
        {cred.name}
      </span>
      {attachment && (
        <span className="text-xs text-zinc-500 font-mono">w:{attachment.weight}</span>
      )}
    </div>
  );
}
