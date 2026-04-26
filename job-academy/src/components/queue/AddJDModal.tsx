import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { Button } from '../shared/Button';
import type { JobDescription } from '../../types';

interface Props {
  existingTitles: string[];
  onClose: () => void;
  onAdd: (rawText: string, metadata: JobDescription['userMetadata']) => Promise<JobDescription>;
}

export function AddJDModal({ existingTitles, onClose, onAdd }: Props) {
  const [rawText, setRawText] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [company, setCompany] = useState('');
  const [industry, setIndustry] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    if (!rawText.trim() || !jobTitle.trim()) return;
    setSaving(true);
    try {
      await onAdd(rawText.trim(), {
        jobTitle: jobTitle.trim(),
        company: company.trim() || null,
        industry: industry.trim() || null,
        sourceUrl: sourceUrl.trim() || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Add Job Description"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleSubmit}
            disabled={!rawText.trim() || !jobTitle.trim() || saving}
          >
            {saving ? 'Adding…' : 'Add JD'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-1">
          <label className="block text-sm text-zinc-300">
            Job Title <span className="text-red-400">*</span>
          </label>
          <input
            type="text"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            placeholder="e.g. Senior Software Engineer"
            list="existing-titles"
            className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm"
          />
          <datalist id="existing-titles">
            {existingTitles.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <p className="text-xs text-zinc-500">
            The role you're targeting. Used to group skills in the tree.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="block text-sm text-zinc-300">Company</label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Optional"
              className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-sm text-zinc-300">Industry</label>
            <input
              type="text"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              placeholder="Optional"
              className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="block text-sm text-zinc-300">Source URL</label>
          <input
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="Optional"
            className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-sm text-zinc-300">
            Job Description Text <span className="text-red-400">*</span>
          </label>
          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste the full job description here…"
            rows={12}
            className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm font-mono resize-none"
          />
        </div>
      </div>
    </Modal>
  );
}
