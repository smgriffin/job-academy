import { useQueueStore } from '../../../store/queue-store';
import { useTreeStore } from '../../../store/tree-store';
import { Button } from '../../shared/Button';

interface Props {
  jdId: string;
  onClose: () => void;
}

export function JDPanel({ jdId, onClose }: Props) {
  const { jds, deleteJD } = useQueueStore();
  const { skills } = useTreeStore();
  const jd = jds.find((j) => j.id === jdId);
  if (!jd) return null;

  const extractedSkills = skills.filter((s) => jd.extractedSkillIds.includes(s.id));

  async function handleDelete() {
    if (confirm('Delete this job description? Skill mentions for this JD will also be removed.')) {
      await deleteJD(jdId);
      onClose();
    }
  }

  return (
    <div className="p-4 space-y-5">
      <div>
        <h3 className="text-lg font-bold text-zinc-100">{jd.userMetadata.jobTitle}</h3>
        {jd.userMetadata.company && (
          <p className="text-sm text-zinc-400">{jd.userMetadata.company}</p>
        )}
        <span className="text-xs font-mono uppercase text-indigo-400">{jd.status}</span>
      </div>

      {jd.summary && (
        <div className="space-y-1">
          <h4 className="text-xs text-zinc-500 uppercase tracking-wider">Summary</h4>
          <div className="bg-zinc-800 rounded p-2 text-sm text-zinc-300 space-y-1">
            <p><span className="text-zinc-500">Title:</span> {jd.summary.extractedTitle}</p>
            {jd.summary.extractedSeniority && (
              <p><span className="text-zinc-500">Seniority:</span> {jd.summary.extractedSeniority}</p>
            )}
            {jd.summary.keyResponsibilities.length > 0 && (
              <ul className="list-disc list-inside text-xs text-zinc-400 mt-1 space-y-0.5">
                {jd.summary.keyResponsibilities.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {extractedSkills.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-xs text-zinc-500 uppercase tracking-wider">
            Extracted Skills ({extractedSkills.length})
          </h4>
          <div className="flex flex-wrap gap-1">
            {extractedSkills.map((s) => (
              <span
                key={s.id}
                className="text-xs bg-zinc-800 border border-zinc-700 rounded px-2 py-0.5 text-zinc-200"
              >
                {s.canonicalName}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1">
        <h4 className="text-xs text-zinc-500 uppercase tracking-wider">Raw Text</h4>
        <pre className="text-xs text-zinc-400 bg-zinc-800 rounded p-3 overflow-auto max-h-64 whitespace-pre-wrap font-mono">
          {jd.rawText}
        </pre>
      </div>

      <Button variant="danger" size="sm" onClick={handleDelete}>
        Delete JD
      </Button>
    </div>
  );
}
