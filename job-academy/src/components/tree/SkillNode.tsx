import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { sizeToRadius } from '../../tree/sizing';
import { useUIStore } from '../../store/ui-store';

export interface SkillNodeData {
  nodeId: string;
  label: string;
  size: number;      // 0–10
  fillPct: number;   // 0–1
  manuallyAdded: boolean;
  hasChildren: boolean;
  scaleFactor: number;
  // §12 v2 — review pass count (0 for non-leaf or completed); drives the faint
  // outer ring whose opacity scales with log10(1 + passes) / log10(50).
  passes: number;
  completed: boolean;
  [key: string]: unknown;
}

// Color saturation increases with fill — §5.6
function fillToColor(fillPct: number): string {
  // From muted indigo to vivid indigo
  const l = Math.round(55 - fillPct * 20); // 55% → 35% lightness
  const s = Math.round(30 + fillPct * 60); // 30% → 90% saturation
  return `hsl(240, ${s}%, ${l}%)`;
}

// Faint review-pass ring opacity. Logarithmic scale so 1→5 passes is visibly
// meaningful and 50+ passes still looks distinct without ever maxing out.
function passRingOpacity(passes: number): number {
  if (passes <= 0) return 0;
  return Math.min(1, Math.log10(1 + passes) / Math.log10(50));
}

export const SkillNode = memo(function SkillNode({
  data,
  selected,
}: NodeProps) {
  const d = data as SkillNodeData;
  const toggleCollapsed = useUIStore((s) => s.toggleNodeCollapsed);
  const isCollapsed = useUIStore((s) => s.collapsedNodes.has(d.nodeId));

  const radius = sizeToRadius(d.size, d.scaleFactor);
  const diameter = radius * 2;
  const circumference = 2 * Math.PI * (radius - 4);
  const fillColor = fillToColor(d.fillPct);
  const fontSize = Math.max(9, Math.min(13, radius * 0.35));

  return (
    <div
      style={{ width: diameter, height: diameter }}
      className="relative flex items-center justify-center"
    >
      <Handle type="target" position={Position.Top} className="opacity-0" />

      <svg
        width={diameter}
        height={diameter}
        className="absolute inset-0"
        style={{ overflow: 'visible' }}
      >
        {/* Review-pass ring — faint outer halo whose opacity grows with reps */}
        {!d.completed && d.passes > 0 && (
          <circle
            cx={radius}
            cy={radius}
            r={radius + 3}
            fill="none"
            stroke="#a5b4fc"
            strokeWidth={1.5}
            opacity={0.15 + passRingOpacity(d.passes) * 0.55}
          />
        )}
        {/* Background circle */}
        <circle
          cx={radius}
          cy={radius}
          r={radius - 2}
          fill={fillColor}
          stroke={selected ? '#818cf8' : d.manuallyAdded ? '#6b7280' : '#4f46e5'}
          strokeWidth={selected ? 3 : 2}
          strokeDasharray={d.manuallyAdded ? '4 3' : undefined}
          opacity={0.9}
        />

        {/* Fill arc (pie fill from 12 o'clock clockwise) */}
        {d.fillPct > 0 && d.fillPct < 1 && (
          <circle
            cx={radius}
            cy={radius}
            r={radius - 4}
            fill="none"
            stroke="rgba(255,255,255,0.25)"
            strokeWidth={6}
            strokeDasharray={`${circumference * d.fillPct} ${circumference}`}
            strokeDashoffset={circumference * 0.25} // start at 12 o'clock
            strokeLinecap="round"
          />
        )}

        {/* Completion check */}
        {d.fillPct >= 1 && (
          <text
            x={radius}
            y={radius - fontSize + 2}
            textAnchor="middle"
            fontSize={fontSize * 0.8}
            fill="white"
            fontWeight="bold"
          >
            ✓
          </text>
        )}
      </svg>

      {/* Label */}
      <span
        className="absolute text-center text-white font-medium leading-tight pointer-events-none select-none px-1"
        style={{
          fontSize,
          maxWidth: diameter - 8,
          wordBreak: 'break-word',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          textShadow: '0 1px 2px rgba(0,0,0,0.6)',
        }}
      >
        {d.label}
      </span>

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
