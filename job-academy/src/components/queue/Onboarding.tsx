import { useState } from 'react';
import { useSettingsStore } from '../../store/settings-store';
import { useUIStore } from '../../store/ui-store';
import { Button } from '../shared/Button';
import { createProvider } from '../../llm';
import type { Settings } from '../../types';

const PROVIDERS: Array<{ value: Settings['apiProvider']; label: string; placeholder: string }> = [
  { value: 'anthropic', label: 'Anthropic (Claude Haiku — cheapest)', placeholder: 'sk-ant-…' },
  { value: 'openai', label: 'OpenAI (GPT-4o mini)', placeholder: 'sk-…' },
  { value: 'gemini', label: 'Google Gemini Flash', placeholder: 'AIza…' },
  { value: 'ollama', label: 'Ollama (local, free)', placeholder: 'http://localhost:11434:::llama3' },
];

export function Onboarding() {
  const { settings, update } = useSettingsStore();
  const { setActiveView } = useUIStore();
  const [step, setStep] = useState(0);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const provider = PROVIDERS.find((p) => p.value === settings.apiProvider) ?? PROVIDERS[0];

  async function handleTest() {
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
    <div className="flex-1 flex items-center justify-center bg-zinc-950 p-8">
      <div className="max-w-xl w-full">
        <div className="flex gap-2 mb-8">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={`h-1.5 rounded-full transition-all ${
                i === step
                  ? 'w-8 bg-indigo-400'
                  : i < step
                    ? 'w-4 bg-indigo-600'
                    : 'w-4 bg-zinc-700'
              }`}
            />
          ))}
        </div>

        {step === 0 && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h1 className="text-3xl font-bold text-zinc-100">Welcome to Job Academy</h1>
              <p className="text-zinc-400 text-lg leading-relaxed">
                Job Academy maps your path from where you are today to your target job titles.
                You paste real job descriptions; it extracts the skills, weights them by frequency,
                and builds a visual skill tree you can fill in with credentials and milestones.
              </p>
              <p className="text-zinc-400">
                The tree is yours. You control every skill, every merge, every hierarchy.
                The LLM proposes; you decide.
              </p>
            </div>
            <Button variant="primary" size="lg" onClick={() => setStep(1)}>
              Get started →
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-zinc-100">Connect an LLM</h2>
              <p className="text-zinc-400 mt-2">
                Job Academy uses an LLM to extract skills from job descriptions. Your key is stored
                only in your browser — we never see it.
              </p>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="block text-sm text-zinc-300">Provider</label>
                <select
                  value={settings.apiProvider}
                  onChange={(e) =>
                    update({ apiProvider: e.target.value as Settings['apiProvider'] })
                  }
                  className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100"
                >
                  {PROVIDERS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="block text-sm text-zinc-300">API Key</label>
                <input
                  type="password"
                  value={settings.apiKey}
                  onChange={(e) => update({ apiKey: e.target.value })}
                  placeholder={provider.placeholder}
                  className="w-full bg-zinc-800 border border-zinc-600 rounded-md px-3 py-2 text-zinc-100 font-mono text-sm"
                />
                <p className="text-xs text-amber-400 bg-amber-400/10 border border-amber-400/30 rounded p-2">
                  Your API key is stored only in your browser. We never see it. Do not use this app
                  on a shared computer.
                </p>
              </div>

              <div className="flex gap-3 items-center flex-wrap">
                <Button
                  variant="secondary"
                  onClick={handleTest}
                  disabled={!settings.apiKey || testing}
                >
                  {testing ? 'Testing…' : 'Test key'}
                </Button>
                {testResult && (
                  <span className={`text-sm ${testResult.ok ? 'text-green-400' : 'text-red-400'}`}>
                    {testResult.ok ? '✓' : '✗'} {testResult.message}
                  </span>
                )}
              </div>
            </div>

            <div className="flex gap-3 flex-wrap">
              <Button variant="ghost" onClick={() => setStep(0)}>
                ← Back
              </Button>
              <Button
                variant="primary"
                size="lg"
                onClick={() => setStep(2)}
                disabled={!settings.apiKey}
              >
                Continue →
              </Button>
              <Button variant="ghost" onClick={() => setActiveView('queue')}>
                Skip (set up later)
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-zinc-100">You're ready!</h2>
              <p className="text-zinc-400 mt-2">Here's what to do next:</p>
            </div>
            <ol className="space-y-3 text-zinc-300">
              {[
                'Add job descriptions for your target roles (aim for 3+ per title).',
                'Click "Parse pending" to extract skills with the LLM.',
                'Review the extraction queue — accept, reject, or edit each proposal.',
                'Your skill tree appears. Click a skill to attach credentials and track progress.',
              ].map((text, i) => (
                <li key={i} className="flex gap-3">
                  <span className="text-indigo-400 font-bold">{i + 1}.</span>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
            <Button variant="primary" size="lg" onClick={() => setActiveView('queue')}>
              Add job descriptions →
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
