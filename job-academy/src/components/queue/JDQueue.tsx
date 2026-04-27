import { useState } from 'react';
import { useQueueStore } from '../../store/queue-store';
import { useSettingsStore } from '../../store/settings-store';
import { useTreeStore } from '../../store/tree-store';
import { useUIStore } from '../../store/ui-store';
import { Button } from '../shared/Button';
import { runPipeline, proposeJobTitleClustering } from '../../utils/pipeline';
import type { PipelineProgress } from '../../utils/pipeline';
import type { JobDescription } from '../../types';
import { MIN_JDS_FOR_BRANCH } from '../../tree/math';
import { ConfirmCostModal } from './ConfirmCostModal';
import { JDCard } from './JDCard';
import { AddJDModal } from './AddJDModal';

export function JDQueue() {
  const { jds, addJD, deleteJD, reloadJDs, reloadReviewItems, resetJDsForReparse } = useQueueStore();
  const { settings, addCost } = useSettingsStore();
  const { load: reloadTree } = useTreeStore();
  const { setActiveView } = useUIStore();

  const [showAddModal, setShowAddModal] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pipelineProgress, setPipelineProgress] = useState<PipelineProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [degradedIds, setDegradedIds] = useState<Set<string>>(new Set());
  const [clustering, setClustering] = useState(false);
  const [clusterStatus, setClusterStatus] = useState<string | null>(null);

  const byTitle = jds.reduce<Record<string, JobDescription[]>>((acc, jd) => {
    const title = jd.userMetadata.jobTitle;
    acc[title] = acc[title] ?? [];
    acc[title].push(jd);
    return acc;
  }, {});

  const pendingJDs = jds.filter((jd) => jd.status === 'pending');
  const pendingCount = pendingJDs.length;
  const reparseTargets = jds.filter(
    (jd) => jd.status === 'parsed' || jd.status === 'reviewed' || jd.status === 'failed',
  );
  const existingTitles = Array.from(new Set(jds.map((jd) => jd.userMetadata.jobTitle)));

  async function handleReparseAll() {
    if (reparseTargets.length === 0) return;
    if (
      !confirm(
        `Reset ${reparseTargets.length} JD${reparseTargets.length === 1 ? '' : 's'} to pending and re-run the pipeline?\n\n` +
          `This drops existing skill mentions for those JDs and any pending merge proposals — so existing skills lose those JDs as evidence — then re-extracts via the LLM (cost-confirmed). Use this to recover from a bad earlier run.`,
      )
    ) {
      return;
    }
    await resetJDsForReparse(reparseTargets.map((jd) => jd.id));
    // After reset they're pending; the user clicks Parse to actually run.
  }

  async function runActualParse() {
    setRunning(true);
    setShowConfirm(false);
    try {
      await runPipeline(pendingJDs, settings, {
        onProgress: (p) => {
          setPipelineProgress(p);
          if (p.degradedJDIds) setDegradedIds(new Set(p.degradedJDIds));
        },
        onUsage: (usage) => {
          void addCost(usage.usd, usage.inputTokens + usage.outputTokens);
        },
      });
      await Promise.all([reloadJDs(), reloadReviewItems(), reloadTree()]);
      setActiveView('review');
    } finally {
      setRunning(false);
    }
  }

  function handleParseClick() {
    if (!settings.apiKey) {
      alert('Please configure your API key in Settings first.');
      return;
    }
    setShowConfirm(true);
  }

  async function handleClusterTitles() {
    if (!settings.apiKey) {
      setClusterStatus('Configure an API key in Settings first.');
      return;
    }
    setClustering(true);
    setClusterStatus(null);
    try {
      const items = await proposeJobTitleClustering(settings, (u) =>
        void addCost(u.usd, u.inputTokens + u.outputTokens),
      );
      await Promise.all([reloadJDs(), reloadReviewItems()]);
      if (items.length === 0) {
        setClusterStatus('No clusters proposed — titles already look distinct.');
      } else {
        setActiveView('review');
      }
    } catch (err) {
      setClusterStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setClustering(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-100">Job Descriptions</h1>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => setShowAddModal(true)}>
            + Add JD
          </Button>
          <Button
            variant="secondary"
            onClick={handleParseClick}
            disabled={pendingCount === 0 || running || !settings.apiKey}
          >
            {running ? 'Parsing…' : `Parse ${pendingCount} pending`}
          </Button>
          <Button
            variant="ghost"
            onClick={() => void handleClusterTitles()}
            disabled={clustering || !settings.apiKey || jds.length < 2}
            title="Ask the LLM to group similar job titles (review-queued)"
          >
            {clustering ? 'Clustering…' : 'Cluster titles'}
          </Button>
          <Button
            variant="ghost"
            onClick={() => void handleReparseAll()}
            disabled={running || reparseTargets.length === 0}
            title="Reset all parsed JDs to pending (drops existing mentions). Then click Parse."
          >
            Re-parse all ({reparseTargets.length})
          </Button>
        </div>
      </div>

      {clusterStatus && (
        <p className="text-xs text-amber-300 bg-amber-400/10 border border-amber-400/30 rounded p-2">
          {clusterStatus}
        </p>
      )}

      {pipelineProgress && running && (
        <div className="bg-zinc-800 rounded-lg p-4 space-y-2">
          <p className="text-sm text-zinc-300 font-medium">
            {pipelineProgress.phase === 'extracting'
              ? `Extracting skills (${pipelineProgress.completed}/${pipelineProgress.total})…`
              : pipelineProgress.phase === 'deduping'
                ? 'Deduplicating and building hierarchy…'
                : pipelineProgress.phase === 'done'
                  ? 'Done!'
                  : `Error: ${pipelineProgress.error}`}
          </p>
          {pipelineProgress.phase === 'extracting' && (
            <div className="h-2 bg-zinc-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-500 transition-all"
                style={{ width: `${(pipelineProgress.completed / pipelineProgress.total) * 100}%` }}
              />
            </div>
          )}
          {pipelineProgress.error && (
            <p className="text-xs text-amber-400">{pipelineProgress.error}</p>
          )}
        </div>
      )}

      {Object.entries(byTitle).map(([title, titleJDs]) => {
        const parsedCount = titleJDs.filter(
          (jd) => jd.status === 'parsed' || jd.status === 'reviewed',
        ).length;
        const needsMore = parsedCount < MIN_JDS_FOR_BRANCH && parsedCount > 0;
        return needsMore ? (
          <div
            key={`hint-${title}`}
            className="text-xs text-amber-400 bg-amber-400/10 border border-amber-400/30 rounded px-3 py-2"
          >
            "{title}" has {parsedCount}/{MIN_JDS_FOR_BRANCH} parsed JDs — add{' '}
            {MIN_JDS_FOR_BRANCH - parsedCount} more to show this branch in the tree.
          </div>
        ) : null;
      })}

      {jds.length === 0 && (
        <div className="text-center py-20 text-zinc-500">
          <p className="text-lg mb-2">No job descriptions yet</p>
          <p className="text-sm mb-6">Add job descriptions for your target roles to get started.</p>
          <Button variant="primary" onClick={() => setShowAddModal(true)}>
            Add your first JD
          </Button>
        </div>
      )}

      {Object.entries(byTitle).map(([title, titleJDs]) => (
        <div key={title} className="space-y-2">
          <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">
            {title} ({titleJDs.length})
          </h2>
          <div className="space-y-2">
            {titleJDs.map((jd) => (
              <JDCard
                key={jd.id}
                jd={jd}
                onDelete={() => deleteJD(jd.id)}
                degraded={degradedIds.has(jd.id)}
              />
            ))}
          </div>
        </div>
      ))}

      {showAddModal && (
        <AddJDModal
          existingTitles={existingTitles}
          onClose={() => setShowAddModal(false)}
          onAdd={addJD}
        />
      )}

      {showConfirm && (
        <ConfirmCostModal
          jds={pendingJDs}
          settings={settings}
          onConfirm={() => void runActualParse()}
          onCancel={() => setShowConfirm(false)}
        />
      )}
    </div>
  );
}
