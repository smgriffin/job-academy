import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { Button } from '../shared/Button';
import { useTreeStore } from '../../store/tree-store';
import type { Skill, CredentialAttachment } from '../../types';

interface Props {
  // The skill the form is opened from — pre-attaches as the first target.
  initialSkillId?: string | null;
  onClose: () => void;
  onCreated?: (credentialId: string) => void;
}

interface DraftAttachment {
  skillId: string;
  weight: string;
}

const WEIGHT_HINT = 'beginner ~1.5 · intermediate ~3 · advanced ~5 · bootcamp ~8';

export function AddCredentialModal({ initialSkillId, onClose, onCreated }: Props) {
  const { skills, addCredential } = useTreeStore();
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<DraftAttachment[]>(() =>
    initialSkillId ? [{ skillId: initialSkillId, weight: '3' }] : [{ skillId: '', weight: '3' }],
  );
  const [saving, setSaving] = useState(false);

  const skillOptions: Skill[] = [...skills].sort((a, b) =>
    a.canonicalName.localeCompare(b.canonicalName),
  );

  function update(idx: number, patch: Partial<DraftAttachment>) {
    setAttachments((prev) => prev.map((a, i) => (i === idx ? { ...a, ...patch } : a)));
  }

  function add() {
    setAttachments((prev) => [...prev, { skillId: '', weight: '3' }]);
  }

  function remove(idx: number) {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  }

  const valid =
    name.trim().length > 0 &&
    attachments.some((a) => a.skillId && Number(a.weight) > 0);

  async function handleSave() {
    if (!valid) return;
    setSaving(true);
    try {
      const concrete: CredentialAttachment[] = attachments
        .filter((a) => a.skillId)
        .map((a) => ({ skillId: a.skillId, weight: Math.max(0.1, Number(a.weight) || 0) }));
      const cred = await addCredential(name.trim(), {
        notes: notes.trim() || null,
        attachments: concrete,
        manuallyAdded: true,
      });
      onCreated?.(cred.id);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Add Credential"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void handleSave()} disabled={!valid || saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-1">
          <label className="block text-sm text-zinc-300">
            Name <span className="text-red-400">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. DataCamp: Python Programmer Track"
            className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-sm text-zinc-300">Notes</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Optional"
            className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm resize-none"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="block text-sm text-zinc-300">
              Skill targets <span className="text-red-400">*</span>
            </label>
            <Button variant="ghost" size="sm" onClick={add}>
              + Add another skill
            </Button>
          </div>

          {attachments.length === 0 && (
            <p className="text-xs text-zinc-500">Add at least one skill target.</p>
          )}

          {attachments.map((a, idx) => (
            <div
              key={idx}
              className="bg-zinc-800 border border-zinc-700 rounded-md p-2 flex gap-2 items-center"
            >
              <select
                value={a.skillId}
                onChange={(e) => update(idx, { skillId: e.target.value })}
                className="flex-1 bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-100"
              >
                <option value="">— select skill —</option>
                {skillOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.canonicalName}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0.5}
                max={10}
                step={0.5}
                value={a.weight}
                onChange={(e) => update(idx, { weight: e.target.value })}
                className="w-20 bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-100 font-mono"
                title="Weight"
              />
              {attachments.length > 1 && (
                <Button variant="ghost" size="sm" onClick={() => remove(idx)} title="Remove target">
                  ✕
                </Button>
              )}
            </div>
          ))}

          <p className="text-xs text-zinc-500">{WEIGHT_HINT}</p>
        </div>
      </div>
    </Modal>
  );
}
