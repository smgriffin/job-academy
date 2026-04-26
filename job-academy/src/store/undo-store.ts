import { create } from 'zustand';

// CLAUDE.md §6.6: in-memory action log of last 50 mutations. Lost on refresh
// (intentional). Each entry is a label + an inverse-action thunk.

const MAX_ENTRIES = 50;

export interface UndoEntry {
  label: string;
  invert: () => Promise<void> | void;
}

interface UndoStore {
  entries: UndoEntry[];
  push: (entry: UndoEntry) => void;
  undo: () => Promise<void>;
  clear: () => void;
}

export const useUndoStore = create<UndoStore>((set, get) => ({
  entries: [],

  push(entry) {
    set((s) => {
      const next = [...s.entries, entry];
      if (next.length > MAX_ENTRIES) next.shift();
      return { entries: next };
    });
  },

  async undo() {
    const last = get().entries.at(-1);
    if (!last) return;
    set((s) => ({ entries: s.entries.slice(0, -1) }));
    try {
      await last.invert();
    } catch (err) {
      console.error('Undo failed:', err);
    }
  },

  clear() {
    set({ entries: [] });
  },
}));
