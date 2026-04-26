import { useState } from 'react';
import { useTreeStore } from '../../../store/tree-store';
import { useQueueStore } from '../../../store/queue-store';
import { Button } from '../../shared/Button';

interface Props {
  jobTitleId: string;
  onClose: () => void;
}

export function JobTitlePanel({ jobTitleId, onClose }: Props) {
  const { jobTitles, industries, updateJobTitle, deleteJobTitle } = useTreeStore();
  const { jds, reloadJDs } = useQueueStore();
  const jt = jobTitles.find((j) => j.id === jobTitleId);
  const [aliasDraft, setAliasDraft] = useState('');
  if (!jt) return null;

  const titleJDs = jds.filter((jd) => jd.userMetadata.jobTitle === jt.name);
  const parsedCount = titleJDs.filter(
    (jd) => jd.status === 'parsed' || jd.status === 'reviewed',
  ).length;
  const industry = industries.find((i) => i.id === jt.industryId) ?? null;
  const aliases = jt.aliases ?? [];

  async function handleDelete() {
    if (confirm(`Delete "${jt?.name}"? JDs and skills are not deleted.`)) {
      await deleteJobTitle(jobTitleId);
      onClose();
    }
  }

  async function addAlias() {
    const trimmed = aliasDraft.trim();
    if (!trimmed || aliases.includes(trimmed) || trimmed === jt?.name) {
      setAliasDraft('');
      return;
    }
    await updateJobTitle(jobTitleId, { aliases: [...aliases, trimmed] });
    setAliasDraft('');
  }

  async function removeAlias(alias: string) {
    await updateJobTitle(jobTitleId, { aliases: aliases.filter((a) => a !== alias) });
  }

  // Adopt an alias as the canonical name — retag any JDs that referenced the
  // old name and demote it to an alias.
  async function promoteAlias(alias: string) {
    if (!jt) return;
    const oldName = jt.name;
    const newAliases = [oldName, ...aliases.filter((a) => a !== alias)];
    await updateJobTitle(jobTitleId, { name: alias, aliases: newAliases });
    // Retag JDs
    for (const jd of jds) {
      if (jd.userMetadata.jobTitle === oldName) {
        await useQueueStore
          .getState()
          .updateJD(jd.id, { userMetadata: { ...jd.userMetadata, jobTitle: alias } });
      }
    }
    await reloadJDs();
  }

  return (
    <div className="p-4 space-y-5">
      <div>
        <h3 className="text-lg font-bold text-zinc-100">{jt.name}</h3>
        <p className="text-sm text-zinc-400">
          {parsedCount} JD{parsedCount !== 1 ? 's' : ''} parsed
        </p>
        {industry && <p className="text-xs text-zinc-500">Industry: {industry.name}</p>}
      </div>

      <div className="space-y-2">
        <h4 className="text-xs text-zinc-500 uppercase tracking-wider">Also known as</h4>
        {aliases.length === 0 && (
          <p className="text-xs text-zinc-600">No aliases. Cluster titles to fold variants in.</p>
        )}
        {aliases.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {aliases.map((a) => (
              <span
                key={a}
                className="inline-flex items-center gap-1 text-xs bg-zinc-800 border border-zinc-700 rounded px-2 py-0.5 text-zinc-200"
                title={`Promote "${a}" to canonical or remove`}
              >
                {a}
                <button
                  type="button"
                  onClick={() => void promoteAlias(a)}
                  className="text-zinc-500 hover:text-indigo-300 cursor-pointer leading-none"
                  aria-label={`Promote ${a}`}
                  title="Make this the canonical name"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => void removeAlias(a)}
                  className="text-zinc-500 hover:text-red-400 cursor-pointer leading-none"
                  aria-label={`Remove ${a}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex gap-1">
          <input
            type="text"
            value={aliasDraft}
            onChange={(e) => setAliasDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void addAlias();
              }
            }}
            placeholder="Add alias…"
            className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-sm text-zinc-100"
          />
          <Button variant="ghost" size="sm" onClick={() => void addAlias()} disabled={!aliasDraft.trim()}>
            Add
          </Button>
        </div>
      </div>

      <div className="space-y-1">
        <h4 className="text-xs text-zinc-500 uppercase tracking-wider">Industry</h4>
        <select
          value={jt.industryId ?? ''}
          onChange={(e) => updateJobTitle(jobTitleId, { industryId: e.target.value || null })}
          className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-200"
        >
          <option value="">(ungrouped)</option>
          {industries.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <h4 className="text-xs text-zinc-500 uppercase tracking-wider">Notes</h4>
        <textarea
          value={jt.description ?? ''}
          onChange={(e) => updateJobTitle(jobTitleId, { description: e.target.value || null })}
          placeholder="Add notes..."
          rows={3}
          className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-300 resize-none"
        />
      </div>

      <Button variant="danger" size="sm" onClick={handleDelete}>
        Delete job title
      </Button>
    </div>
  );
}
