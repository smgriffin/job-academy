import { useQueueStore } from '../../store/queue-store';
import { useTreeStore } from '../../store/tree-store';
import { Button } from '../shared/Button';
import {
  applySkillMerge,
  applyHierarchyProposal,
  applyIndustryGrouping,
  applyJobTitleMerge,
  applyCredentialWeight,
} from '../../utils/pipeline';
import { ReviewItemCard } from './ReviewItemCard';
import type {
  ReviewQueueItem,
  SkillMergePayload,
  HierarchyProposalPayload,
  IndustryGroupingPayload,
  JobTitleMergePayload,
  CredentialWeightPayload,
} from '../../types';

export function ReviewQueue() {
  const { reviewItems, acceptReviewItem, rejectReviewItem, clearCompletedReviewItems, reloadJDs } =
    useQueueStore();
  const { load: reloadTree } = useTreeStore();

  const pending = reviewItems.filter((i) => i.status === 'pending');
  const resolved = reviewItems.filter((i) => i.status !== 'pending');

  async function handleAccept(item: ReviewQueueItem) {
    try {
      switch (item.type) {
        case 'skill_extraction':
          // Informational only — extraction details are surfaced as merge proposals.
          break;
        case 'skill_merge':
          await applySkillMerge(item.payload as SkillMergePayload);
          break;
        case 'hierarchy_proposal':
          await applyHierarchyProposal(item.payload as HierarchyProposalPayload);
          break;
        case 'industry_grouping':
          await applyIndustryGrouping(item.payload as IndustryGroupingPayload);
          break;
        case 'job_title_merge':
          await applyJobTitleMerge(item.payload as JobTitleMergePayload);
          break;
        case 'credential_weight':
          await applyCredentialWeight(item.payload as CredentialWeightPayload);
          break;
      }
    } catch (err) {
      console.error(`Failed to apply ${item.type}:`, err);
    }
    await acceptReviewItem(item.id);
    await Promise.all([reloadTree(), reloadJDs()]);
  }

  async function handleReject(item: ReviewQueueItem) {
    await rejectReviewItem(item.id);
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-100">
          Review Queue
          {pending.length > 0 && (
            <span className="ml-2 text-sm font-normal text-zinc-400">
              ({pending.length} pending)
            </span>
          )}
        </h1>
        {resolved.length > 0 && (
          <Button variant="ghost" size="sm" onClick={clearCompletedReviewItems}>
            Clear resolved ({resolved.length})
          </Button>
        )}
      </div>

      {pending.length === 0 && resolved.length === 0 && (
        <div className="text-center py-20 text-zinc-500">
          <p className="text-lg mb-2">Queue is empty</p>
          <p className="text-sm">Parse job descriptions to generate review items.</p>
        </div>
      )}

      <div className="space-y-3">
        {pending.map((item) => (
          <ReviewItemCard
            key={item.id}
            item={item}
            onAccept={() => handleAccept(item)}
            onReject={() => handleReject(item)}
          />
        ))}
      </div>

      {resolved.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-zinc-500 uppercase tracking-wider mb-3">
            Resolved
          </h2>
          <div className="space-y-2">
            {resolved.map((item) => (
              <ReviewItemCard
                key={item.id}
                item={item}
                onAccept={() => {}}
                onReject={() => {}}
                readonly
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
