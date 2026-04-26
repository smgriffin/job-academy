import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { useUIStore } from '../../store/ui-store';

export interface IndustryNodeData {
  nodeId: string;
  label: string;
  fillPct: number;
  hasChildren: boolean;
  [key: string]: unknown;
}

export const IndustryNode = memo(function IndustryNode({ data, selected }: NodeProps) {
  const d = data as IndustryNodeData;
  const toggleCollapsed = useUIStore((s) => s.toggleNodeCollapsed);
  const isCollapsed = useUIStore((s) => s.collapsedNodes.has(d.nodeId));
  const pct = Math.round(d.fillPct * 100);

  return (
    <div
      className={`relative px-5 py-3 rounded-2xl border-2 bg-zinc-900 text-center cursor-pointer transition-all min-w-[160px] ${
        selected
          ? 'border-violet-400 shadow-lg shadow-violet-500/20'
          : 'border-violet-700 hover:border-violet-500'
      }`}
    >
      <p className="text-base font-bold text-zinc-100">{d.label}</p>
      <p className="text-xs text-zinc-400 mt-0.5">{pct}% complete</p>

      {d.hasChildren && (
        <>
          <Handle type="source" position={Position.Bottom} className="opacity-0" />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleCollapsed(d.nodeId);
            }}
            className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-zinc-800 border border-zinc-600 text-zinc-300 text-xs leading-none flex items-center justify-center hover:bg-zinc-700 cursor-pointer"
            title={isCollapsed ? 'Expand subtree' : 'Collapse subtree'}
          >
            {isCollapsed ? '+' : '–'}
          </button>
        </>
      )}
    </div>
  );
});
