import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { useUIStore } from '../../store/ui-store';

export interface JobTitleNodeData {
  nodeId: string;
  label: string;
  fillPct: number;
  jdCount: number;
  hasParent: boolean;
  hasChildren: boolean;
  [key: string]: unknown;
}

export const JobTitleNode = memo(function JobTitleNode({ data, selected }: NodeProps) {
  const d = data as JobTitleNodeData;
  const toggleCollapsed = useUIStore((s) => s.toggleNodeCollapsed);
  const isCollapsed = useUIStore((s) => s.collapsedNodes.has(d.nodeId));
  const pct = Math.round(d.fillPct * 100);

  return (
    <div
      className={`relative px-4 py-3 rounded-xl border-2 bg-zinc-800 min-w-[140px] text-center cursor-pointer transition-all ${
        selected
          ? 'border-indigo-400 shadow-lg shadow-indigo-500/20'
          : 'border-indigo-600 hover:border-indigo-400'
      }`}
    >
      {d.hasParent && <Handle type="target" position={Position.Top} className="opacity-0" />}

      <p className="text-sm font-bold text-zinc-100 leading-tight">{d.label}</p>
      <p className="text-xs text-zinc-400 mt-0.5">{d.jdCount} JDs</p>

      <div className="mt-2 h-1.5 bg-zinc-700 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: `${pct}%`,
            background: `hsl(${240 + pct * 0.5}, ${40 + pct * 0.5}%, ${50 + pct * 0.1}%)`,
          }}
        />
      </div>
      <p className="text-xs text-zinc-500 mt-1">{pct}% complete</p>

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
