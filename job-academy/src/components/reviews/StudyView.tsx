import { useMemo } from 'react';
import { useTreeStore } from '../../store/tree-store';
import { useQueueStore } from '../../store/queue-store';
import { useSettingsStore } from '../../store/settings-store';
import { Button } from '../shared/Button';
import { computeSize, isLeafSkill } from '../../tree/math';
import { isDue, isLeeched, daysUntilDue } from '../../utils/sm2';
import type { Skill } from '../../types';

interface DueRow {
  skill: Skill;
  importance: number; // max bubble size across job titles
  overdueDays: number;
  leeched: boolean;
  priority: number;
}

export function StudyView() {
  const skills = useTreeStore((s) => s.skills);
  const skillMentions = useTreeStore((s) => s.skillMentions);
  const gradeSkill = useTreeStore((s) => s.gradeSkill);
  const markSkillComplete = useTreeStore((s) => s.markSkillComplete);
  const { jds } = useQueueStore();
  const { settings } = useSettingsStore();

  const now = Date.now();

  const dueRows = useMemo<DueRow[]>(() => {
    const titles = Array.from(new Set(jds.map((jd) => jd.userMetadata.jobTitle)));
    const rows: DueRow[] = [];
    for (const sk of skills) {
      if (sk.completed) continue;
      if (!isLeafSkill(sk, skills)) continue;
      if (!isDue(sk.reviewState, now)) continue;
      // Importance = max size across job titles. Skills with no mentions in any
      // active title get importance 1 (manually-added default per §5.7).
      let importance = 0;
      for (const title of titles) {
        const size = computeSize(sk.id, title, skillMentions, jds, sk, settings.scaleFactor);
        if (size > importance) importance = size;
      }
      if (importance === 0) importance = 1;
      const overdueDays = Math.max(0, -daysUntilDue(sk.reviewState, now));
      const leeched = isLeeched(sk.reviewState);
      // Priority: overdueness × importance, with leeched items pushed to bottom
      // by a heavy negative offset (no badge — silent deprioritisation).
      const priority = (overdueDays + 1) * importance + (leeched ? -1_000_000 : 0);
      rows.push({ skill: sk, importance, overdueDays, leeched, priority });
    }
    rows.sort((a, b) => b.priority - a.priority);
    return rows;
  }, [skills, skillMentions, jds, settings.scaleFactor, now]);

  if (skills.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-zinc-500">
        <div className="text-center space-y-2">
          <p className="text-lg">Nothing to study yet</p>
          <p className="text-sm">Parse some JDs to populate the tree first.</p>
        </div>
      </div>
    );
  }

  if (dueRows.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-zinc-500">
        <div className="text-center space-y-2">
          <p className="text-lg">Caught up</p>
          <p className="text-sm">No leaf skills due right now.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-100">Study</h1>
        <p className="text-sm text-zinc-400 mt-1">
          {dueRows.length} leaf skill{dueRows.length === 1 ? '' : 's'} due. Sorted by importance ×
          overdue. Stuck items sink to the bottom.
        </p>
      </div>

      <div className="space-y-2">
        {dueRows.map(({ skill, importance, overdueDays, leeched }) => (
          <div
            key={skill.id}
            className={`bg-zinc-800 border rounded-lg p-3 flex items-center gap-3 ${
              leeched ? 'border-zinc-700 opacity-60' : 'border-zinc-700'
            }`}
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-zinc-100 truncate">
                  {skill.canonicalName}
                </span>
                <span className="text-xs text-zinc-500 font-mono shrink-0">
                  size {importance.toFixed(1)} ·{' '}
                  {overdueDays === 0 ? 'due now' : `${overdueDays}d overdue`}
                </span>
              </div>
              {skill.reviewState && (
                <p className="text-xs text-zinc-500 font-mono">
                  reps {skill.reviewState.repetitions} · ef{' '}
                  {skill.reviewState.easeFactor.toFixed(2)} · interval {skill.reviewState.interval}d
                </p>
              )}
            </div>
            <div className="flex gap-1.5 shrink-0">
              <Button variant="ghost" size="sm" onClick={() => void gradeSkill(skill.id, 'again')}>
                Again
              </Button>
              <Button variant="primary" size="sm" onClick={() => void gradeSkill(skill.id, 'pass')}>
                Pass
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (
                    confirm(
                      `Mark "${skill.canonicalName}" complete? It exits the study schedule. Sub-skills cascade down too.`,
                    )
                  ) {
                    void markSkillComplete(skill.id);
                  }
                }}
                title="Done with this — exit study schedule"
              >
                Done
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
