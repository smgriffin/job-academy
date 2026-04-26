import { Button } from './Button';
import { db } from '../../storage/db';

interface Props {
  error: Error;
  onRetry: () => void;
}

// CLAUDE.md §4.2: on migration failure, halt and show a recovery UI offering
// raw JSON export of the data so the user is never trapped.
export function MigrationRecovery({ error, onRetry }: Props) {
  async function handleRawExport() {
    const tableNames = ['jobDescriptions', 'skills', 'skillMentions', 'jobTitles', 'industries', 'credentials', 'reviewQueue', 'settings'] as const;
    const dump: Record<string, unknown[]> = {};
    for (const name of tableNames) {
      try {
        dump[name] = await db.table(name).toArray();
      } catch (e) {
        dump[name] = [{ __error: e instanceof Error ? e.message : String(e) }];
      }
    }
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-academy-raw-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-100 p-8">
      <div className="max-w-xl w-full bg-zinc-900 border border-red-700/50 rounded-xl p-6 space-y-4">
        <h1 className="text-xl font-bold text-red-400">Schema migration failed</h1>
        <p className="text-sm text-zinc-300">
          Your stored data could not be migrated to the current app version. The app is paused
          to avoid corrupting your data. Export a raw dump below — it preserves everything in your
          IndexedDB exactly as it sits today, and can be inspected or restored manually.
        </p>
        <pre className="text-xs bg-zinc-950 border border-zinc-800 rounded p-3 overflow-auto max-h-40 text-red-300">
          {error.message}
        </pre>
        <div className="flex gap-2">
          <Button variant="primary" onClick={handleRawExport}>
            Export raw data (JSON)
          </Button>
          <Button variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        </div>
      </div>
    </div>
  );
}
