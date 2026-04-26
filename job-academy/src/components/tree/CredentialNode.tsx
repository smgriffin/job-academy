import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';

export interface CredentialNodeData {
  label: string;
  completed: boolean;
  weight: number;
  manuallyAdded: boolean;
  reviewDue: boolean;
  [key: string]: unknown;
}

export const CredentialNode = memo(function CredentialNode({ data, selected }: NodeProps) {
  const d = data as CredentialNodeData;
  return (
    <div
      className={`relative px-2 py-1 rounded-md border bg-zinc-900 min-w-[110px] max-w-[150px] text-center cursor-pointer transition-colors ${
        d.completed ? 'border-green-500/70' : 'border-zinc-600'
      } ${selected ? 'ring-2 ring-indigo-400' : ''}`}
    >
      <Handle type="target" position={Position.Top} className="opacity-0" />
      {d.reviewDue && (
        <span
          className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-zinc-900"
          title="Spaced-review due"
          aria-label="Review due"
        />
      )}
      <div className="flex items-center justify-center gap-1">
        <span
          className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${
            d.completed ? 'bg-green-400' : 'bg-zinc-700 border border-zinc-500'
          }`}
          aria-hidden
        />
        <span
          className={`text-[10px] leading-tight truncate ${
            d.completed ? 'text-green-300 line-through' : 'text-zinc-200'
          }`}
          title={d.label}
        >
          {d.label}
        </span>
      </div>
      <span className="block text-[9px] text-zinc-500 font-mono mt-0.5">w {d.weight}</span>
    </div>
  );
});
