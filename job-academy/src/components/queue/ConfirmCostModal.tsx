import { useEffect, useState } from 'react';
import { Modal } from '../shared/Modal';
import { Button } from '../shared/Button';
import { createProvider } from '../../llm';
import { buildExtractionPrompt } from '../../prompts/extract';
import type { JobDescription, Settings } from '../../types';

interface Props {
  jds: JobDescription[];
  settings: Settings;
  onConfirm: () => void;
  onCancel: () => void;
}

interface Estimate {
  totalUsd: number;
  totalTokens: number;
}

// CLAUDE.md §3.5: every LLM call shows a cost estimate before execution and
// requires user confirmation. The estimate sums the per-JD extraction prompts
// plus an approximation for the dedupe pass.
export function ConfirmCostModal({ jds, settings, onConfirm, onCancel }: Props) {
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const provider = await createProvider(settings);
        let totalUsd = 0;
        let totalTokens = 0;
        for (const jd of jds) {
          const { tokens, usd } = provider.estimateCost(buildExtractionPrompt(jd));
          totalUsd += usd;
          totalTokens += tokens;
        }
        if (jds.length > 0) {
          const sample = provider.estimateCost(buildExtractionPrompt(jds[0]));
          totalUsd += sample.usd * 3;
          totalTokens += sample.tokens * 3;
        }
        if (!cancelled) setEstimate({ totalUsd, totalTokens });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jds, settings]);

  return (
    <Modal
      title="Confirm parse"
      onClose={onCancel}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onConfirm} disabled={!estimate}>
            Run pipeline
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-zinc-300">
        <p>
          About to run extraction on{' '}
          <span className="font-bold text-zinc-100">
            {jds.length} job description{jds.length === 1 ? '' : 's'}
          </span>{' '}
          using <span className="font-mono text-indigo-300">{settings.apiProvider}</span>.
        </p>
        {error && (
          <p className="text-xs text-red-400 bg-red-400/10 border border-red-400/30 rounded p-2">
            {error}
          </p>
        )}
        <div className="bg-zinc-800 rounded p-3 grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs text-zinc-500 uppercase">Estimated cost</p>
            <p className="text-xl font-mono font-bold text-zinc-100">
              {estimate ? `$${estimate.totalUsd.toFixed(4)}` : '…'}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500 uppercase">Estimated tokens</p>
            <p className="text-xl font-mono font-bold text-zinc-100">
              {estimate ? estimate.totalTokens.toLocaleString() : '…'}
            </p>
          </div>
        </div>
        <p className="text-xs text-zinc-500">
          Estimates are approximate; actual usage will be recorded against your running total.
        </p>
      </div>
    </Modal>
  );
}
