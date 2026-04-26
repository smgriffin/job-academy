import { useTreeStore } from '../../../store/tree-store';
import { Button } from '../../shared/Button';

interface Props {
  industryId: string;
  onClose: () => void;
}

export function IndustryPanel({ industryId, onClose }: Props) {
  const { industries, jobTitles, updateIndustry, deleteIndustry } = useTreeStore();
  const industry = industries.find((i) => i.id === industryId);
  if (!industry) return null;

  const titlesInIndustry = jobTitles.filter((jt) => jt.industryId === industryId);

  async function handleDelete() {
    if (
      confirm(
        `Delete industry "${industry?.name}"? Job titles inside it will become ungrouped, not deleted.`,
      )
    ) {
      await deleteIndustry(industryId);
      onClose();
    }
  }

  return (
    <div className="p-4 space-y-5">
      <div>
        <h3 className="text-lg font-bold text-zinc-100">{industry.name}</h3>
        {industry.manuallyAdded && (
          <span className="text-xs text-zinc-500">Manually added</span>
        )}
      </div>

      <div className="space-y-1">
        <h4 className="text-xs text-zinc-500 uppercase tracking-wider">
          Job Titles ({titlesInIndustry.length})
        </h4>
        <ul className="space-y-1 text-sm text-zinc-300">
          {titlesInIndustry.map((jt) => (
            <li key={jt.id} className="bg-zinc-800 rounded px-2 py-1">
              {jt.name}
            </li>
          ))}
          {titlesInIndustry.length === 0 && (
            <p className="text-xs text-zinc-600">No job titles linked yet.</p>
          )}
        </ul>
      </div>

      <div className="space-y-1">
        <h4 className="text-xs text-zinc-500 uppercase tracking-wider">Notes</h4>
        <textarea
          value={industry.description ?? ''}
          onChange={(e) =>
            updateIndustry(industryId, { description: e.target.value || null })
          }
          placeholder="Add notes..."
          rows={3}
          className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-300 resize-none"
        />
      </div>

      <Button variant="danger" size="sm" onClick={handleDelete}>
        Delete industry
      </Button>
    </div>
  );
}
