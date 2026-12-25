import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarClock, Check, Clock, Play, Target } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { useReminders } from '../../context/ReminderContext.tsx';
import {
  computeGoalInsights,
  computeResumeTarget,
  generateSmartDailyPlan,
  getTodayInTimezone,
} from '../../lib/personalGoalsEngine.ts';
import type { GoalDailyPlanItem, PersonalGoalsState } from '../../types/personalGoals.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

export function PersonalGoalsHomeStrip({ refreshKey }: { refreshKey: number }) {
  const { overdueCount, overdueSlots, openOverdueSlot } = useReminders();
  const [pgState, setPgState] = useState<PersonalGoalsState | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const today = getTodayInTimezone('Asia/Kolkata');

  useEffect(() => {
    let active = true;
    authFetch(`/api/v1/personal-goals/state?date=${encodeURIComponent(today)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PersonalGoalsState | null) => {
        if (active && d) setPgState(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [refreshKey, today]);

  const insights = useMemo(() => {
    if (!pgState) return [];
    return computeGoalInsights({
      goals: pgState.goals,
      stages: pgState.stages,
      concepts: pgState.concepts,
      dailyLogs: pgState.dailyLogs,
      todayStr: today,
    });
  }, [pgState, today]);

  const planItems: GoalDailyPlanItem[] = useMemo(() => {
    if (!pgState) return [];
    if (pgState.dailyPlan?.items && pgState.dailyPlan.items.length > 0) {
      return pgState.dailyPlan.items;
    }
    if (insights.length > 0) {
      return generateSmartDailyPlan({
        insights,
        availableMinutes: 180,
        previousLogs: pgState.dailyLogs,
      });
    }
    return [];
  }, [pgState, insights]);

  const weakItems = useMemo(
    () =>
      insights.flatMap((ins) =>
        ins.weakConcepts.map((c) => ({ goalTitle: ins.goal.title, concept: c })),
      ),
    [insights],
  );

  if (!pgState || insights.length === 0) return null;

  const togglePlanItem = async (id: string) => {
    const nextItems = planItems.map((it) => (it.id === id ? { ...it, done: !it.done } : it));
    const nextPlan = {
      planDate: today,
      availableMinutes: pgState.dailyPlan?.availableMinutes || 180,
      items: nextItems,
      notes: pgState.dailyPlan?.notes || '',
      updatedAt: new Date().toISOString(),
    };
    setPgState((prev) => (prev ? { ...prev, dailyPlan: nextPlan } : prev));
    setSavingId(id);
    try {
      await authFetch('/api/v1/personal-goals/daily-plan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextPlan),
      });
    } finally {
      setSavingId(null);
    }
  };

  const resumeTarget = computeResumeTarget(pgState.concepts);
  const plannedMinutes = planItems.reduce((s, it) => s + it.plannedMinutes, 0);
  const actualMinutesToday = insights.reduce((s, ins) => s + ins.todayMinutes, 0);
  const completedTasks = planItems.filter((it) => it.done).length;
  const pendingTasks = planItems.length - completedTasks;
  const nextScheduled = planItems.find((it) => !it.done) || null;

  return (
    <div className="space-y-5">
      {/* Strict Daily Accountability Snapshot Bar */}
      <SurfaceCard className="p-5">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 items-center">
          <button
            type="button"
            onClick={() => {
              if (overdueSlots.length > 0) {
                openOverdueSlot(overdueSlots[overdueSlots.length - 1]);
              }
            }}
            className={`text-left rounded-xl p-3.5 border transition ${
              overdueCount > 0
                ? 'bg-[#FF7A3D]/10 border-[#FF7A3D]/45 hover:border-[#FF7A3D] cursor-pointer'
                : 'bg-[#F4F6F3] dark:bg-[#0E110F] border-[#E2E7E1] dark:border-[#232924]'
            }`}
          >
            <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>Overdue Check-Ins</span>
            </div>
            <div
              className={`text-2xl font-bold font-display tabular-nums mt-1 ${
                overdueCount > 0 ? 'text-[#C2410C] dark:text-[#FF7A3D]' : 'text-[#3E6E00] dark:text-[#B9FF62]'
              }`}
            >
              {overdueCount}
            </div>
          </button>

          <div className="rounded-xl p-3.5 bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924]">
            <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">Actual / Planned</div>
            <div className="text-2xl font-bold font-display tabular-nums mt-1">
              {actualMinutesToday}m <span className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">/ {plannedMinutes}m</span>
            </div>
          </div>

          <div className="rounded-xl p-3.5 bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924]">
            <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">Today Tasks</div>
            <div className="text-2xl font-bold font-display tabular-nums mt-1">
              {completedTasks} <span className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">done · {pendingTasks} left</span>
            </div>
          </div>

          <div className="rounded-xl p-3.5 bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] min-w-0">
            <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">Next Scheduled</div>
            <div className="text-sm font-semibold truncate mt-1.5">
              {nextScheduled ? nextScheduled.title : 'All plan items checked'}
            </div>
          </div>

          {resumeTarget ? (
            <Link
              to={`/goals?concept=${encodeURIComponent(resumeTarget.id)}`}
              className="col-span-2 lg:col-span-1 inline-flex items-center justify-center gap-2 h-12 px-4 rounded-xl bg-[#B9FF62] text-[#0B0D0C] font-semibold text-sm hover:bg-[#a9f24e] transition"
            >
              <Play className="w-4 h-4 shrink-0" />
              <span className="truncate">Resume Last Concept</span>
            </Link>
          ) : (
            <Link
              to="/goals"
              className="col-span-2 lg:col-span-1 inline-flex items-center justify-center gap-2 h-12 px-4 rounded-xl bg-[#B9FF62] text-[#0B0D0C] font-semibold text-sm hover:bg-[#a9f24e] transition"
            >
              <span>Open Goals</span>
            </Link>
          )}
        </div>
      </SurfaceCard>

      {/* Five Personal Goals Grid */}
      <SurfaceCard className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Target className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
            <h2 className="text-lg font-display font-bold">My 5 Personal Goals</h2>
          </div>
          <Link
            to="/goals"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline"
          >
            <span>Open Goals Hub</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {insights.map((ins) => (
            <Link
              key={ins.goal.id}
              to="/goals"
              className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-4 hover:border-[#B9FF62] transition flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-base font-bold leading-snug">
                    {ins.goal.title}
                  </span>
                  <span className="font-mono text-base font-bold tabular-nums text-[#3E6E00] dark:text-[#B9FF62] shrink-0">
                    {ins.progressPct}%
                  </span>
                </div>
                <div className="mt-2.5 h-2 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
                  <div
                    className="h-full bg-[#B9FF62] rounded-full transition-all"
                    style={{ width: `${ins.progressPct}%` }}
                  />
                </div>
              </div>
              <div className="space-y-1 text-sm text-[#556157] dark:text-[#9AA39C]">
                <div className="truncate font-medium">
                  {ins.currentStage
                    ? `Stage ${ins.currentStage.stageNumber}: ${ins.currentStage.title}`
                    : 'Not started'}
                </div>
                <div className="tabular-nums text-xs">
                  {ins.completedConcepts}/{ins.totalConcepts} done · {ins.todayMinutes}m today
                </div>
              </div>
            </Link>
          ))}
        </div>
      </SurfaceCard>

      {/* Today's Smart Plan + Weak Areas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <SurfaceCard className="p-6 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
              <h2 className="text-base font-semibold">Today&apos;s Focus Plan</h2>
            </div>
            <Link to="/goals" className="text-sm font-medium text-[#3E6E00] dark:text-[#B9FF62] hover:underline">
              Edit plan
            </Link>
          </div>
          <div className="space-y-2.5">
            {planItems.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={savingId === item.id}
                onClick={() => togglePlanItem(item.id)}
                className="w-full text-left flex items-center justify-between gap-3 rounded-xl border border-[#E2E7E1] dark:border-[#232924] px-4 py-3 hover:bg-[#F8FAF7] dark:hover:bg-[#171B18] transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-5 h-5 rounded flex items-center justify-center border shrink-0 ${
                      item.done
                        ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                        : 'border-[#C9D2C8] dark:border-[#343E36]'
                    }`}
                  >
                    {item.done && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <div className={`text-sm font-semibold truncate ${item.done ? 'line-through opacity-60' : ''}`}>
                      {item.title}
                    </div>
                    <div className="text-xs text-[#58635A] dark:text-[#96A198] truncate mt-0.5">
                      {item.goalTitle}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-[#3E6E00] dark:text-[#B9FF62] shrink-0">
                  {item.plannedMinutes}m
                </span>
              </button>
            ))}
          </div>
        </SurfaceCard>

        <SurfaceCard className="p-6 lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle
                className={`w-5 h-5 ${
                  weakItems.length > 0 ? 'text-[#FF7A3D]' : 'text-[#4B8200] dark:text-[#B9FF62]'
                }`}
              />
              <h2 className="text-base font-semibold">
                Weak Areas &amp; Revisions ({weakItems.length})
              </h2>
            </div>
            <Link to="/goals" className="text-sm font-medium text-[#3E6E00] dark:text-[#B9FF62] hover:underline">
              Review
            </Link>
          </div>
          {weakItems.length === 0 ? (
            <p className="text-sm leading-relaxed text-[#58635A] dark:text-[#9AA39C] py-6">
              No concepts flagged for revision right now. Any missed verification checks or incomplete practice items will appear here automatically.
            </p>
          ) : (
            <div className="space-y-2.5">
              {weakItems.slice(0, 4).map(({ goalTitle, concept }) => (
                <Link
                  key={concept.id}
                  to="/goals"
                  className="block rounded-xl border border-[#FF7A3D]/30 bg-[#FF7A3D]/5 px-4 py-3 hover:border-[#FF7A3D]/60 transition"
                >
                  <div className="text-sm font-semibold truncate">{concept.title}</div>
                  <div className="text-xs text-[#C2410C] dark:text-[#FF9D70] mt-1 truncate font-medium">
                    {concept.status} · {goalTitle}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
