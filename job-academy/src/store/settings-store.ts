import { create } from 'zustand';
import type { Settings } from '../types';
import { getSettings, saveSettings, defaultSettings } from '../storage/db';

interface SettingsStore {
  settings: Settings;
  loaded: boolean;
  load: () => Promise<void>;
  update: (updates: Partial<Settings>) => Promise<void>;
  addCost: (usd: number, tokens: number) => Promise<void>;
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  settings: { ...defaultSettings },
  loaded: false,

  async load() {
    const settings = await getSettings();
    set({ settings, loaded: true });
  },

  async update(updates) {
    const next = { ...get().settings, ...updates };
    await saveSettings(next);
    set({ settings: next });
  },

  async addCost(usd, tokens) {
    const s = get().settings;
    const next: Settings = {
      ...s,
      costEstimates: {
        totalUsd: s.costEstimates.totalUsd + usd,
        totalTokens: s.costEstimates.totalTokens + tokens,
      },
    };
    await saveSettings(next);
    set({ settings: next });
  },
}));
