import { useState } from 'react';
import { useSettingsStore } from '../../store/settings-store';
import { Button } from '../shared/Button';
import { exportData, downloadJSON, importData } from '../../utils/export';
import { createProvider } from '../../llm';
import { getDBStatus } from '../../storage/db';
import type { Settings } from '../../types';

const PROVIDERS: Array<{ value: Settings['apiProvider']; label: string; placeholder: string }> = [
  { value: 'anthropic', label: 'Anthropic (Claude)', placeholder: 'sk-ant-…' },
  { value: 'openai', label: 'OpenAI', placeholder: 'sk-…' },
  { value: 'gemini', label: 'Google Gemini', placeholder: 'AIza…' },
  { value: 'ollama', label: 'Ollama (local)', placeholder: 'http://localhost:11434:::llama3' },
];

export function SettingsPanel() {
  const { settings, update, loaded } = useSettingsStore();
  const [revealKey, setRevealKey] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const dbStatus = getDBStatus();

  if (!loaded) return null;

  const provider = PROVIDERS.find((p) => p.value === settings.apiProvider) ?? PROVIDERS[0];

  async function handleExport() {
    const data = await exportData(settings);
    downloadJSON(data);
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportSuccess(false);
    try {
      const text = await file.text();
      await importData(text);
      setImportSuccess(true);
      setTimeout(() => window.location.reload(), 1500);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
    e.target.value = '';
  }

  async function handleTestKey() {
    setTesting(true);
    setTestResult(null);
    try {
      const probe = await (await createProvider(settings)).probe();
      setTestResult(probe);
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-8">
      <h1 className="text-2xl font-bold text-zinc-100">Settings</h1>

      {dbStatus.backend === 'localstorage' && (
        <div className="bg-amber-400/10 border border-amber-400/40 rounded p-3 text-sm text-amber-200">
          <p className="font-semibold">Storage degraded</p>
          <p className="text-xs mt-1">
            IndexedDB is unavailable; data is being stored in localStorage.{' '}
            {dbStatus.fallbackReason && (
              <span className="text-amber-400">({dbStatus.fallbackReason})</span>
            )}
          </p>
        </div>
      )}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-zinc-200">LLM Provider</h2>
        <div className="space-y-2">
          <label className="block text-sm text-zinc-400">Provider</label>
          <select
            value={settings.apiProvider}
            onChange={(e) => update({ apiProvider: e.target.value as Settings['apiProvider'] })}
            className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm"
          >
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <label className="block text-sm text-zinc-400">API Key</label>
          <div className="flex gap-2">
            <input
              type={revealKey ? 'text' : 'password'}
              value={settings.apiKey}
              onChange={(e) => update({ apiKey: e.target.value })}
              placeholder={provider.placeholder}
              className="flex-1 bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm font-mono"
            />
            <Button variant="ghost" size="sm" onClick={() => setRevealKey((r) => !r)}>
              {revealKey ? 'Hide' : 'Show'}
            </Button>
          </div>
          <p className="text-xs text-amber-400 bg-amber-400/10 border border-amber-400/30 rounded p-2">
            Your API key is stored only in your browser. We never see it. Anyone with access to this
            browser can see it. Do not use this app on a shared computer.
          </p>
        </div>

        <div className="flex gap-2 items-center">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleTestKey}
            disabled={!settings.apiKey || testing}
          >
            {testing ? 'Testing…' : 'Test key'}
          </Button>
          {testResult && (
            <span
              className={`text-xs self-center ${testResult.ok ? 'text-green-400' : 'text-red-400'}`}
            >
              {testResult.ok ? '✓' : '✗'} {testResult.message}
            </span>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-zinc-200">Pipeline</h2>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="block text-sm text-zinc-400">Concurrency</label>
            <input
              type="number"
              min={1}
              max={10}
              value={settings.concurrency}
              onChange={(e) => update({ concurrency: parseInt(e.target.value) || 3 })}
              className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm"
            />
            <p className="text-xs text-zinc-500">Parallel JD extractions (default: 3)</p>
          </div>
          <div className="space-y-2">
            <label className="block text-sm text-zinc-400">Scale Factor</label>
            <input
              type="number"
              min={1}
              max={20}
              value={settings.scaleFactor}
              onChange={(e) => update({ scaleFactor: parseInt(e.target.value) || 10 })}
              className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 text-sm"
            />
            <p className="text-xs text-zinc-500">Max bubble size (default: 10)</p>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-zinc-200">Session Cost</h2>
        <div className="bg-zinc-800 rounded-lg p-4 grid grid-cols-2 gap-4">
          <div>
            <p className="text-sm text-zinc-400">Total Cost</p>
            <p className="text-xl font-mono font-bold text-zinc-100">
              ${settings.costEstimates.totalUsd.toFixed(4)}
            </p>
          </div>
          <div>
            <p className="text-sm text-zinc-400">Total Tokens</p>
            <p className="text-xl font-mono font-bold text-zinc-100">
              {settings.costEstimates.totalTokens.toLocaleString()}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => update({ costEstimates: { totalUsd: 0, totalTokens: 0 } })}
        >
          Reset cost counter
        </Button>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-zinc-200">Data Portability</h2>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={handleExport}>
            Export to JSON
          </Button>
          <label className="cursor-pointer">
            <input type="file" accept=".json" onChange={handleImport} className="hidden" />
            <span className="inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors cursor-pointer px-3.5 py-1.5 text-sm bg-zinc-700 text-zinc-100 hover:bg-zinc-600">
              Import from JSON
            </span>
          </label>
        </div>
        {importError && (
          <p className="text-sm text-red-400 bg-red-400/10 border border-red-400/30 rounded p-2">
            Import failed: {importError}
          </p>
        )}
        {importSuccess && (
          <p className="text-sm text-green-400 bg-green-400/10 border border-green-400/30 rounded p-2">
            Import successful! Reloading…
          </p>
        )}
        <p className="text-xs text-zinc-500">
          Full export of all your JDs, skills, credentials, and review queue. API key is never
          exported. Import replaces all existing data.
        </p>
      </section>
    </div>
  );
}
