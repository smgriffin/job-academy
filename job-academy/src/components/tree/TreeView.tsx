import { useCallback, useMemo } from 'react';
import {
  ReactFlow,
  Controls,
  Background,
  BackgroundVariant,
  type NodeTypes,
  type NodeMouseHandler,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { useTreeStore } from '../../store/tree-store';
import { useQueueStore } from '../../store/queue-store';
import { useUIStore } from '../../store/ui-store';
import { useSettingsStore } from '../../store/settings-store';
import { SidePanel } from './SidePanel';
import { SkillNode } from './SkillNode';
import { JobTitleNode } from './JobTitleNode';
import { IndustryNode } from './IndustryNode';
import { CredentialNode } from './CredentialNode';
import { buildTree } from '../../tree/layout';
import { Button } from '../shared/Button';
import type { CollapseLevel } from '../../store/ui-store';

const nodeTypes: NodeTypes = {
  skill: SkillNode,
  jobTitle: JobTitleNode,
  industry: IndustryNode,
  credential: CredentialNode,
};

const COLLAPSE_LEVEL_LABELS: Record<CollapseLevel, string> = {
  0: 'Industries only',
  1: '+ Job Titles',
  2: '+ Top-level Skills',
  3: '+ Sub-skills',
  4: '+ Credentials',
};

export function TreeView() {
  const { skills, skillMentions, credentials, jobTitles, industries, toggleComplete } = useTreeStore();
  const { jds } = useQueueStore();
  const { collapseLevel, collapsedNodes, setCollapseLevel, setSelectedNode } = useUIStore();
  const { settings } = useSettingsStore();

  const { nodes, edges } = useMemo(
    () =>
      buildTree({
        skills,
        skillMentions,
        jds,
        credentials,
        jobTitles,
        industries,
        collapseLevel,
        collapsedNodes,
        scaleFactor: settings.scaleFactor,
      }),
    [
      skills,
      skillMentions,
      jds,
      credentials,
      jobTitles,
      industries,
      collapseLevel,
      collapsedNodes,
      settings.scaleFactor,
    ],
  );

  const handleNodeClick: NodeMouseHandler = useCallback(
    (_event, node) => {
      const data = node.data as Record<string, unknown> | undefined;
      if (!data) return;
      if (node.type === 'skill') {
        const skillId = (data.skillId as string | undefined) ?? '';
        if (skillId) setSelectedNode({ id: skillId, type: 'skill' });
      } else if (node.type === 'jobTitle') {
        setSelectedNode({ id: node.id.replace(/^jt-/, ''), type: 'jobTitle' });
      } else if (node.type === 'industry') {
        const id = node.id.replace(/^ind-/, '');
        if (id !== '__ungrouped__') setSelectedNode({ id, type: 'industry' });
      } else if (node.type === 'credential') {
        const credentialId = (data.credentialId as string | undefined) ?? '';
        if (credentialId) setSelectedNode({ id: credentialId, type: 'credential' });
      }
    },
    [setSelectedNode],
  );

  const handleNodeDoubleClick: NodeMouseHandler = useCallback(
    (_event, node) => {
      const data = node.data as Record<string, unknown> | undefined;
      if (!data) return;
      if (node.type === 'credential') {
        const credentialId = (data.credentialId as string | undefined) ?? '';
        if (credentialId) void toggleComplete(credentialId);
      } else if (node.type === 'skill') {
        const skillId = (data.skillId as string | undefined) ?? '';
        if (!skillId) return;
        const skillCreds = credentials.filter((c) =>
          c.attachments.some((a) => a.skillId === skillId),
        );
        if (skillCreds.length === 0) return;
        const allCompleted = skillCreds.every((c) => c.completed);
        const verb = allCompleted ? 'mark all incomplete' : 'mark all complete';
        if (confirm(`This will ${verb} for ${skillCreds.length} credential(s) targeting this skill.`)) {
          for (const c of skillCreds) {
            if (c.completed === allCompleted) void toggleComplete(c.id);
          }
        }
      }
    },
    [credentials, toggleComplete],
  );

  const hasData =
    jds.some((jd) => jd.status === 'parsed' || jd.status === 'reviewed') || skills.length > 0;

  const collapseLevels: CollapseLevel[] = [0, 1, 2, 3, 4];

  if (!hasData) {
    return (
      <div className="flex-1 flex items-center justify-center bg-zinc-950 text-zinc-500">
        <div className="text-center space-y-3">
          <p className="text-xl">Your skill tree will appear here</p>
          <p className="text-sm">Add job descriptions and parse them to build your tree.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 relative bg-zinc-950">
      <div className="absolute top-4 left-4 z-10 flex gap-1 bg-zinc-900 border border-zinc-700 rounded-lg p-1">
        {collapseLevels.map((level) => (
          <Button
            key={level}
            variant={collapseLevel === level ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setCollapseLevel(level)}
            title={COLLAPSE_LEVEL_LABELS[level]}
          >
            L{level}
          </Button>
        ))}
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        fitView
        fitViewOptions={{ padding: 0.1 }}
        minZoom={0.1}
        maxZoom={3}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={true}
        proOptions={{ hideAttribution: false }}
      >
        <Controls className="bg-zinc-900 border border-zinc-700" />
        <Background variant={BackgroundVariant.Dots} color="#27272a" gap={20} />
      </ReactFlow>

      <SidePanel />
    </div>
  );
}
