import { useQueueStore } from '../../store/queue-store';
import type {
  ReviewQueueItem,
  SkillExtractionPayload,
  SkillMergePayload,
  HierarchyProposalPayload,
  IndustryGroupingPayload,
  JobTitleMergePayload,
  CredentialWeightPayload,
} from '../../types';

interface Props {
  item: ReviewQueueItem;
}

export function ReviewPayloadPreview({ item }: Props) {
  switch (item.type) {
    case 'skill_extraction':
      return <ExtractionPreview itemId={item.id} payload={item.payload as SkillExtractionPayload} pending={item.status === 'pending'} />;
    case 'skill_merge':
      return <MergePreview payload={item.payload as SkillMergePayload} />;
    case 'hierarchy_proposal':
      return <HierarchyPreview payload={item.payload as HierarchyProposalPayload} />;
    case 'industry_grouping':
      return <IndustryPreview payload={item.payload as IndustryGroupingPayload} />;
    case 'job_title_merge':
      return <JobTitleMergePreview payload={item.payload as JobTitleMergePayload} />;
    case 'credential_weight':
      return <WeightPreview payload={item.payload as CredentialWeightPayload} />;
  }
}

function JobTitleMergePreview({ payload }: { payload: JobTitleMergePayload }) {
  const others = payload.sourceTitles.filter((t) => t !== payload.canonicalName);
  return (
    <div className="space-y-1">
      <p className="text-sm text-zinc-200">
        Cluster as{' '}
        <span className="font-semibold text-indigo-300">{payload.canonicalName}</span>
      </p>
      {others.length > 0 ? (
        <p className="text-xs text-zinc-400">
          Aliases: {others.map((t) => `"${t}"`).join(', ')}
        </p>
      ) : (
        <p className="text-xs text-zinc-500">(no aliases — single source)</p>
      )}
      <p className="text-xs text-zinc-500">
        Will retag {payload.sourceTitles.length} JD{payload.sourceTitles.length === 1 ? '' : 's'} worth of titles into one.
      </p>
    </div>
  );
}

function ExtractionPreview({
  itemId,
  payload,
  pending,
}: {
  itemId: string;
  payload: SkillExtractionPayload;
  pending: boolean;
}) {
  const removeRawSkill = useQueueStore((s) => s.removeRawSkill);
  const skills = payload.rawSkills;
  return (
    <div>
      <p className="text-xs text-zinc-400 mb-1">
        {skills.length} skill{skills.length === 1 ? '' : 's'} extracted from this JD
        {pending && skills.length > 0 ? ' — click × to drop one before accepting' : ''}:
      </p>
      <div className="flex flex-wrap gap-1">
        {skills.map((s, i) => (
          <span
            key={`${s.phrase}-${i}`}
            className="group inline-flex items-center gap-1 text-xs bg-zinc-700 text-zinc-300 rounded px-1.5 py-0.5"
            title={s.phrase}
          >
            {s.suggestedCanonical}
            {pending && (
              <button
                type="button"
                onClick={() => void removeRawSkill(itemId, s.phrase)}
                className="text-zinc-500 hover:text-red-400 cursor-pointer leading-none"
                aria-label={`Remove ${s.suggestedCanonical}`}
                title={`Drop "${s.suggestedCanonical}" — also scrubs from pending merges`}
              >
                ×
              </button>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

function MergePreview({ payload }: { payload: SkillMergePayload }) {
  return (
    <div className="space-y-1">
      <p className="text-sm text-zinc-200">
        Merge into: <span className="font-semibold text-indigo-300">{payload.newCanonicalName}</span>
      </p>
      {payload.phrasesToMerge.length > 0 && (
        <p className="text-xs text-zinc-400">
          Phrases: {payload.phrasesToMerge.slice(0, 5).map((p) => `"${p}"`).join(', ')}
          {payload.phrasesToMerge.length > 5 && ` +${payload.phrasesToMerge.length - 5} more`}
        </p>
      )}
      {payload.newAliases.length > 0 && (
        <p className="text-xs text-zinc-400">Aliases: {payload.newAliases.slice(0, 5).join(', ')}</p>
      )}
      <p className="text-xs text-zinc-500">
        Will create mentions in {Object.values(payload.phraseSources).flat().length} JD-phrase{' '}
        pair{Object.values(payload.phraseSources).flat().length === 1 ? '' : 's'}.
      </p>
    </div>
  );
}

function HierarchyPreview({ payload }: { payload: HierarchyProposalPayload }) {
  return (
    <p className="text-sm text-zinc-200">
      <span className="text-indigo-300">{payload.childName}</span>{' '}
      <span className="text-zinc-500">→ parent →</span>{' '}
      <span className="text-indigo-300">{payload.parentName}</span>
    </p>
  );
}

function IndustryPreview({ payload }: { payload: IndustryGroupingPayload }) {
  return (
    <p className="text-sm text-zinc-200">
      <span className="text-indigo-300">{payload.jobTitleName}</span>{' '}
      <span className="text-zinc-500">→ industry →</span>{' '}
      <span className="text-violet-300">{payload.industryName}</span>
    </p>
  );
}

function WeightPreview({ payload }: { payload: CredentialWeightPayload }) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-zinc-400">
        {payload.attachments.length} weight suggestion
        {payload.attachments.length === 1 ? '' : 's'}:
      </p>
      <div className="flex flex-wrap gap-1.5">
        {payload.attachments.slice(0, 12).map((a) => (
          <span
            key={a.skillId}
            className="text-xs bg-zinc-700 text-zinc-200 rounded px-1.5 py-0.5 font-mono"
            title={`skill ${a.skillId}`}
          >
            {a.skillId.slice(0, 6)}… → w {a.weight}
          </span>
        ))}
        {payload.attachments.length > 12 && (
          <span className="text-xs text-zinc-500">+{payload.attachments.length - 12} more</span>
        )}
      </div>
    </div>
  );
}
