import type {
  ReviewQueueItem,
  SkillExtractionPayload,
  SkillMergePayload,
  HierarchyProposalPayload,
  IndustryGroupingPayload,
  CredentialWeightPayload,
} from '../../types';

interface Props {
  item: ReviewQueueItem;
}

export function ReviewPayloadPreview({ item }: Props) {
  switch (item.type) {
    case 'skill_extraction':
      return <ExtractionPreview payload={item.payload as SkillExtractionPayload} />;
    case 'skill_merge':
      return <MergePreview payload={item.payload as SkillMergePayload} />;
    case 'hierarchy_proposal':
      return <HierarchyPreview payload={item.payload as HierarchyProposalPayload} />;
    case 'industry_grouping':
      return <IndustryPreview payload={item.payload as IndustryGroupingPayload} />;
    case 'credential_weight':
      return <WeightPreview payload={item.payload as CredentialWeightPayload} />;
  }
}

function ExtractionPreview({ payload }: { payload: SkillExtractionPayload }) {
  const skills = payload.rawSkills;
  return (
    <div>
      <p className="text-xs text-zinc-400 mb-1">{skills.length} skills extracted from this JD:</p>
      <div className="flex flex-wrap gap-1">
        {skills.slice(0, 12).map((s, i) => (
          <span key={i} className="text-xs bg-zinc-700 text-zinc-300 rounded px-1.5 py-0.5">
            {s.suggestedCanonical}
          </span>
        ))}
        {skills.length > 12 && (
          <span className="text-xs text-zinc-500">+{skills.length - 12} more</span>
        )}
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
