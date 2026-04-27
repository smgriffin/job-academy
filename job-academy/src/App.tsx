import { lazy, Suspense, useEffect, useState } from 'react';
import { useSettingsStore } from './store/settings-store';
import { useQueueStore } from './store/queue-store';
import { useTreeStore } from './store/tree-store';
import { useUIStore } from './store/ui-store';
import { JDQueue } from './components/queue/JDQueue';
import { Onboarding } from './components/queue/Onboarding';
import { MigrationRecovery } from './components/shared/MigrationRecovery';
import { runMigrations } from './migrations';
import { Button } from './components/shared/Button';
import { useUndoStore } from './store/undo-store';

// Code-split the heavy / rarely-used routes. React Flow alone is ~200 kB.
const TreeView = lazy(() =>
  import('./components/tree/TreeView').then((m) => ({ default: m.TreeView })),
);
const ReviewQueue = lazy(() =>
  import('./components/queue/ReviewQueue').then((m) => ({ default: m.ReviewQueue })),
);
const SettingsPanel = lazy(() =>
  import('./components/settings/SettingsPanel').then((m) => ({ default: m.SettingsPanel })),
);
const StudyView = lazy(() =>
  import('./components/reviews/StudyView').then((m) => ({ default: m.StudyView })),
);

function RouteFallback() {
  return (
    <div className="flex-1 flex items-center justify-center text-zinc-500 text-sm">Loading…</div>
  );
}

const NAV_ITEMS = [
  { id: 'tree', label: 'Tree' },
  { id: 'queue', label: 'JDs' },
  { id: 'review', label: 'Review' },
  { id: 'reviews', label: 'Study' },
  { id: 'settings', label: 'Settings' },
] as const;

type BootState =
  | { status: 'booting' }
  | { status: 'recovery'; error: Error }
  | { status: 'ready' };

export function App() {
  const { load: loadSettings, settings, loaded: settingsLoaded } = useSettingsStore();
  const { load: loadQueue, reviewItems, jds } = useQueueStore();
  const { load: loadTree } = useTreeStore();
  const skills = useTreeStore((s) => s.skills);
  const { activeView, setActiveView } = useUIStore();
  const undo = useUndoStore((s) => s.undo);
  const undoSize = useUndoStore((s) => s.entries.length);

  const [boot, setBoot] = useState<BootState>({ status: 'booting' });

  async function bootstrap() {
    setBoot({ status: 'booting' });
    try {
      await runMigrations();
      await Promise.all([loadSettings(), loadQueue(), loadTree()]);
      setBoot({ status: 'ready' });
    } catch (err) {
      setBoot({
        status: 'recovery',
        error: err instanceof Error ? err : new Error(String(err)),
      });
    }
  }

  useEffect(() => {
    void bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cmd/Ctrl-Z global undo
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        void undo();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);

  useEffect(() => {
    if (!settingsLoaded || boot.status !== 'ready') return;
    if (!settings.apiKey) {
      setActiveView('onboarding');
    } else if (jds.length === 0) {
      setActiveView('queue');
    } else {
      setActiveView('tree');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsLoaded, boot.status]);

  if (boot.status === 'recovery') {
    return <MigrationRecovery error={boot.error} onRetry={bootstrap} />;
  }

  if (boot.status === 'booting') {
    return (
      <div className="h-screen flex items-center justify-center bg-zinc-950 text-zinc-500 text-sm">
        Loading…
      </div>
    );
  }

  const pendingReview = reviewItems.filter((i) => i.status === 'pending').length;
  const pendingParse = jds.filter((jd) => jd.status === 'pending').length;
  // Due leaves: skills not completed, with reviewState whose nextReviewAt has passed.
  const now = Date.now();
  const dueReviews = skills.filter(
    (s) =>
      !s.completed &&
      s.reviewState !== null &&
      s.reviewState.nextReviewAt !== null &&
      s.reviewState.nextReviewAt <= now,
  ).length;

  return (
    <div className="h-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      <nav className="h-12 border-b border-zinc-800 flex items-center px-4 shrink-0 gap-1">
        <span className="text-sm font-bold text-indigo-400 mr-4">Job Academy</span>
        {NAV_ITEMS.map(({ id, label }) => {
          const badge =
            id === 'review'
              ? pendingReview
              : id === 'queue'
                ? pendingParse
                : id === 'reviews'
                  ? dueReviews
                  : 0;
          return (
            <button
              key={id}
              onClick={() => setActiveView(id)}
              className={`relative px-3 py-1.5 text-sm rounded-md transition-colors cursor-pointer ${
                activeView === id
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              {label}
              {badge > 0 && (
                <span className="absolute -top-1 -right-1 bg-indigo-500 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center font-mono">
                  {badge > 9 ? '9+' : badge}
                </span>
              )}
            </button>
          );
        })}

        <div className="ml-auto flex items-center gap-3">
          {undoSize > 0 && (
            <Button variant="ghost" size="sm" onClick={() => void undo()} title="Undo (⌘Z)">
              ↶ Undo ({undoSize})
            </Button>
          )}
          <div className="text-xs text-zinc-600 font-mono">
            ${settings.costEstimates.totalUsd.toFixed(4)}
          </div>
        </div>
      </nav>

      <main className="flex-1 overflow-hidden flex flex-col">
        <Suspense fallback={<RouteFallback />}>
          {activeView === 'onboarding' && <Onboarding />}
          {activeView === 'tree' && <TreeView />}
          {activeView === 'queue' && (
            <div className="flex-1 overflow-y-auto">
              <JDQueue />
            </div>
          )}
          {activeView === 'review' && (
            <div className="flex-1 overflow-y-auto">
              <ReviewQueue />
            </div>
          )}
          {activeView === 'reviews' && (
            <div className="flex-1 overflow-y-auto">
              <StudyView />
            </div>
          )}
          {activeView === 'settings' && (
            <div className="flex-1 overflow-y-auto">
              <SettingsPanel />
            </div>
          )}
        </Suspense>
      </main>
    </div>
  );
}
