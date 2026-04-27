// Tree layout — produces React Flow nodes + edges with positions.
//
// Hierarchy (per CLAUDE.md §7.1):
//   L0: Industries
//   L1: + Job Titles (under their Industry)
//   L2: + Top-level Skills (under each Job Title)
//   L3: + Sub-skills (recursive)
//   L4: + Credentials (attached under their target Skill)
//
// Spacing uses sizeToRadius() (the same function SkillNode uses for its visual
// radius), so visual size and spacing are consistent.

import type { Node, Edge } from '@xyflow/react';
import type {
  Skill,
  SkillMention,
  JobDescription,
  Credential,
  JobTitle,
  Industry,
} from '../types';
import {
  computeSize,
  computeFillPct,
  computeParentFillPct,
  getJDCountByTitle,
  isBranchVisible,
  getSkillsForJobTitle,
} from './math';
import { sizeToRadius, MIN_SKILL_RADIUS } from './sizing';

const LEVEL_GAP_Y = 140;
const NODE_GAP_X = 24;
const INDUSTRY_GAP_X = 80;
const TITLE_BOX_HALF_WIDTH = 80;
const INDUSTRY_BOX_HALF_WIDTH = 90;
const UNGROUPED_INDUSTRY_LABEL = 'Other';
const UNGROUPED_INDUSTRY_NODE_ID = 'ind-__ungrouped__';

export interface TreeBuildOptions {
  skills: Skill[];
  skillMentions: SkillMention[];
  jds: JobDescription[];
  credentials: Credential[];
  jobTitles: JobTitle[];
  industries: Industry[];
  collapseLevel: number; // 0–4
  collapsedNodes: Set<string>;
  scaleFactor: number;
}

interface TreeBuildState {
  nodes: Node[];
  edges: Edge[];
  collapseLevel: number;
  collapsedNodes: Set<string>;
}

export function buildTree(opts: TreeBuildOptions): { nodes: Node[]; edges: Edge[] } {
  const state: TreeBuildState = {
    nodes: [],
    edges: [],
    collapseLevel: opts.collapseLevel,
    collapsedNodes: opts.collapsedNodes,
  };

  const visibleTitles = opts.jobTitles.filter((jt) => isBranchVisible(jt.name, opts.jds));
  if (visibleTitles.length === 0) return { nodes: [], edges: [] };

  // Group visible titles by industry
  const groups = new Map<string | null, JobTitle[]>();
  for (const jt of visibleTitles) {
    const key = jt.industryId ?? null;
    const arr = groups.get(key) ?? [];
    arr.push(jt);
    groups.set(key, arr);
  }

  let cursorX = 0;
  for (const [industryId, titlesInGroup] of groups) {
    const industry = industryId
      ? opts.industries.find((i) => i.id === industryId) ?? null
      : null;
    const industryNodeId = industry ? `ind-${industry.id}` : UNGROUPED_INDUSTRY_NODE_ID;

    // Layout titles first (and their subtrees) so we know how wide the group is
    const titlesStartX = cursorX;
    const titleResults = renderTitleGroup(
      industryNodeId,
      titlesInGroup,
      titlesStartX,
      LEVEL_GAP_Y,
      opts,
      state,
    );
    const groupWidth = Math.max(titleResults.width, INDUSTRY_BOX_HALF_WIDTH * 2);

    // Compute industry fill from its visible titles
    const industryChildren = titleResults.titleFills.map((tf) => ({
      fillPct: tf.fillPct,
      size: tf.totalSize,
    }));
    const industryFill = computeParentFillPct(industryChildren);

    // Place the industry node at horizontal centre of its group
    if (state.collapseLevel >= 0) {
      state.nodes.push({
        id: industryNodeId,
        type: 'industry',
        position: { x: titlesStartX + groupWidth / 2 - INDUSTRY_BOX_HALF_WIDTH, y: 0 },
        data: {
          nodeId: industryNodeId,
          label: industry?.name ?? UNGROUPED_INDUSTRY_LABEL,
          fillPct: industryFill,
          hasChildren: state.collapseLevel >= 1 && titlesInGroup.length > 0,
        },
      });

      // Link industry → titles (if visible)
      if (state.collapseLevel >= 1) {
        for (const childTitle of titleResults.titleNodeIds) {
          state.edges.push({
            id: `e-${industryNodeId}-${childTitle}`,
            source: industryNodeId,
            target: childTitle,
            type: 'smoothstep',
            style: { stroke: '#7c3aed', strokeWidth: 1.5, opacity: 0.6 },
          });
        }
      }
    }

    cursorX = titlesStartX + groupWidth + INDUSTRY_GAP_X;
  }

  return { nodes: state.nodes, edges: state.edges };
}

interface TitleGroupResult {
  width: number;
  titleNodeIds: string[];
  titleFills: { fillPct: number; totalSize: number }[];
}

function renderTitleGroup(
  industryNodeId: string,
  titles: JobTitle[],
  startX: number,
  startY: number,
  opts: TreeBuildOptions,
  state: TreeBuildState,
): TitleGroupResult {
  const result: TitleGroupResult = { width: 0, titleNodeIds: [], titleFills: [] };
  let x = startX;
  const industryCollapsed = state.collapsedNodes.has(industryNodeId);

  for (const jt of titles) {
    const titleNodeId = `jt-${jt.id}`;
    const jdCount = getJDCountByTitle(opts.jds)[jt.name] ?? 0;
    const skillsForTitle = getSkillsForJobTitle(jt.name, opts.jds, opts.skillMentions, opts.skills);
    const topLevel = skillsForTitle.filter((s) => s.parentSkillId === null);

    const titleChildren = topLevel.map((s) => ({
      fillPct: computeFillPct(
        s.id,
        jt.name,
        opts.skillMentions,
        opts.jds,
        s,
        opts.credentials,
        opts.scaleFactor,
      ),
      size: computeSize(s.id, jt.name, opts.skillMentions, opts.jds, s, opts.scaleFactor),
    }));
    const titleFill = computeParentFillPct(titleChildren);
    const totalSize = titleChildren.reduce((sum, c) => sum + c.size, 0);
    result.titleFills.push({ fillPct: titleFill, totalSize: Math.max(totalSize, 1) });

    // If industry is collapsed at L0+, skip rendering descendants entirely
    const titleVisible = state.collapseLevel >= 1 && !industryCollapsed;
    const titleCollapsed = state.collapsedNodes.has(titleNodeId);

    let subtreeWidth = TITLE_BOX_HALF_WIDTH * 2;

    if (titleVisible && state.collapseLevel >= 2 && !titleCollapsed && topLevel.length > 0) {
      const sub = renderSkillRow(
        titleNodeId,
        topLevel,
        skillsForTitle,
        jt.name,
        x,
        startY + LEVEL_GAP_Y,
        2,
        opts,
        state,
      );
      subtreeWidth = Math.max(subtreeWidth, sub.width);
    }

    if (titleVisible) {
      result.titleNodeIds.push(titleNodeId);
      state.nodes.push({
        id: titleNodeId,
        type: 'jobTitle',
        position: { x: x + subtreeWidth / 2 - TITLE_BOX_HALF_WIDTH, y: startY },
        data: {
          nodeId: titleNodeId,
          label: jt.name,
          fillPct: titleFill,
          jdCount,
          hasParent: true,
          hasChildren: state.collapseLevel >= 2 && topLevel.length > 0,
        },
      });
    }

    x += subtreeWidth + NODE_GAP_X;
    result.width += subtreeWidth + NODE_GAP_X;
  }

  // Drop trailing gap from total width
  if (result.width > 0) result.width -= NODE_GAP_X;
  return result;
}

interface SkillRowResult {
  width: number;
}

function renderSkillRow(
  parentNodeId: string,
  skillsAtLevel: Skill[],
  allSkillsForTitle: Skill[],
  jobTitle: string,
  startX: number,
  y: number,
  currentLevel: number,
  opts: TreeBuildOptions,
  state: TreeBuildState,
): SkillRowResult {
  let x = startX;
  let totalWidth = 0;

  for (const skill of skillsAtLevel) {
    const size = computeSize(
      skill.id,
      jobTitle,
      opts.skillMentions,
      opts.jds,
      skill,
      opts.scaleFactor,
    );
    const fill = computeFillPct(
      skill.id,
      jobTitle,
      opts.skillMentions,
      opts.jds,
      skill,
      opts.credentials,
      opts.scaleFactor,
    );
    const radius = sizeToRadius(size, opts.scaleFactor);
    const diameter = radius * 2;

    // Node id is namespaced to (skill, jobTitle) because the same skill renders
    // in multiple title branches with different sizes.
    const skillNodeId = `skill-${skill.id}-${jobTitle.replace(/\s/g, '_')}`;
    const subSkills = allSkillsForTitle.filter((s) => s.parentSkillId === skill.id);
    const credentialsForSkill = opts.credentials.filter((c) =>
      c.attachments.some((a) => a.skillId === skill.id),
    );

    const showSubSkills =
      state.collapseLevel >= 3 &&
      !state.collapsedNodes.has(skillNodeId) &&
      subSkills.length > 0;
    const showCredentials =
      state.collapseLevel >= 4 &&
      !state.collapsedNodes.has(skillNodeId) &&
      credentialsForSkill.length > 0;
    const hasChildren = subSkills.length > 0 || credentialsForSkill.length > 0;

    let subtreeWidth = diameter;

    if (showSubSkills) {
      const sub = renderSkillRow(
        skillNodeId,
        subSkills,
        allSkillsForTitle,
        jobTitle,
        x,
        y + LEVEL_GAP_Y,
        currentLevel + 1,
        opts,
        state,
      );
      subtreeWidth = Math.max(subtreeWidth, sub.width);
    }

    if (showCredentials) {
      const credY = showSubSkills ? y + LEVEL_GAP_Y * 2 : y + LEVEL_GAP_Y;
      const credSub = renderCredentialRow(
        skillNodeId,
        credentialsForSkill,
        skill.id,
        x,
        credY,
        state,
      );
      subtreeWidth = Math.max(subtreeWidth, credSub.width);
    }

    state.nodes.push({
      id: skillNodeId,
      type: 'skill',
      position: { x: x + subtreeWidth / 2 - radius, y },
      data: {
        nodeId: skillNodeId,
        skillId: skill.id,
        jobTitle,
        label: skill.canonicalName,
        size,
        fillPct: fill,
        manuallyAdded: skill.manuallyAdded,
        hasChildren,
        scaleFactor: opts.scaleFactor,
        // Review-pass ring inputs (CLAUDE.md §12 v2). Non-leaves and completed
        // skills get 0 / false respectively so the ring doesn't render for them.
        passes: skill.reviewState?.repetitions ?? 0,
        completed: skill.completed,
      },
    });

    state.edges.push({
      id: `e-${parentNodeId}-${skillNodeId}`,
      source: parentNodeId,
      target: skillNodeId,
      type: 'smoothstep',
      style: { stroke: '#4f46e5', strokeWidth: 1.5, opacity: 0.5 },
    });

    x += subtreeWidth + NODE_GAP_X;
    totalWidth += subtreeWidth + NODE_GAP_X;
  }

  if (totalWidth > 0) totalWidth -= NODE_GAP_X;
  return { width: Math.max(totalWidth, MIN_SKILL_RADIUS * 2) };
}

function renderCredentialRow(
  parentNodeId: string,
  credentials: Credential[],
  skillId: string,
  startX: number,
  y: number,
  state: TreeBuildState,
): SkillRowResult {
  const CRED_WIDTH = 140;
  let x = startX;
  for (const cred of credentials) {
    const credNodeId = `cred-${cred.id}-${skillId}`;
    const attachment = cred.attachments.find((a) => a.skillId === skillId);
    state.nodes.push({
      id: credNodeId,
      type: 'credential',
      position: { x, y },
      data: {
        nodeId: credNodeId,
        credentialId: cred.id,
        label: cred.name,
        completed: cred.completed,
        weight: attachment?.weight ?? 0,
        manuallyAdded: cred.manuallyAdded,
      },
    });
    state.edges.push({
      id: `e-${parentNodeId}-${credNodeId}`,
      source: parentNodeId,
      target: credNodeId,
      type: 'smoothstep',
      style: { stroke: '#10b981', strokeWidth: 1, opacity: 0.4 },
    });
    x += CRED_WIDTH + NODE_GAP_X;
  }
  return { width: Math.max(credentials.length * (CRED_WIDTH + NODE_GAP_X) - NODE_GAP_X, 0) };
}
