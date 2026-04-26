import { create } from 'zustand';

export type CollapseLevel = 0 | 1 | 2 | 3 | 4;
export type SelectedNodeType = 'industry' | 'jobTitle' | 'skill' | 'credential' | 'jd';

export interface SelectedNode {
  id: string;
  type: SelectedNodeType;
}

interface UIStore {
  selectedNode: SelectedNode | null;
  collapseLevel: CollapseLevel;
  sidePanelOpen: boolean;
  activeView: 'tree' | 'queue' | 'review' | 'reviews' | 'settings' | 'onboarding';
  collapsedNodes: Set<string>;

  setSelectedNode: (node: SelectedNode | null) => void;
  setCollapseLevel: (level: CollapseLevel) => void;
  setSidePanelOpen: (open: boolean) => void;
  setActiveView: (view: UIStore['activeView']) => void;
  toggleNodeCollapsed: (nodeId: string) => void;
  isNodeCollapsed: (nodeId: string) => boolean;
}

export const useUIStore = create<UIStore>((set, get) => ({
  selectedNode: null,
  collapseLevel: 4, // default: show everything
  sidePanelOpen: false,
  activeView: 'onboarding',
  collapsedNodes: new Set(),

  setSelectedNode(node) {
    set({ selectedNode: node, sidePanelOpen: node !== null });
  },

  setCollapseLevel(level) {
    set({ collapseLevel: level });
  },

  setSidePanelOpen(open) {
    set({ sidePanelOpen: open });
    if (!open) set({ selectedNode: null });
  },

  setActiveView(view) {
    set({ activeView: view });
  },

  toggleNodeCollapsed(nodeId) {
    const next = new Set(get().collapsedNodes);
    if (next.has(nodeId)) {
      next.delete(nodeId);
    } else {
      next.add(nodeId);
    }
    set({ collapsedNodes: next });
  },

  isNodeCollapsed(nodeId) {
    return get().collapsedNodes.has(nodeId);
  },
}));
