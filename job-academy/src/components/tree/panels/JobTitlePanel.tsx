import { useTreeStore } from '../../../store/tree-store';
import { useQueueStore } from '../../../store/queue-store';
import { Button } from '../../shared/Button';

interface Props {
  jobTitleId: string;
  onClose: () => void;
}

export function JobTitlePanel({ jobTitleId, onClose }: Props) {
  const { jobTitles, industries, updateJobTitle, deleteJobTitle } = useTreeStore();
  const { jds } = useQueueStore();
  const jt = jobTitles.find((j) => j.id === jobTitleId);
  if (!jt) return null;

  const titleJDs = jds.filter((jd) => jd.userMetadata.jobTitle === jt.name);
  const parsedCount = titleJDs.filter(
    (jd) => jd.status === 'parsed' || jd.status === 'reviewed',
  ).length;
  const industry = industries.find((i) => i.id === jt.industryId) ?? null;

  async function handleDelete() {
    if (confirm(`Delete "${jt?.name}"? JDs and skills are not deleted.`)) {
      await deleteJobTitle(jobTitleId);
      onClose();
    }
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
