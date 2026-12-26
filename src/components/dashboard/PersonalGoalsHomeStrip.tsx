import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, BookOpen, CalendarClock, Check, CheckCircle2, Clock, Play, Target } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { useReminders } from '../../context/ReminderContext.tsx';
import { handleLocalPersonalGoalsRequest } from '../../lib/localPersonalGoalsApi.ts';
import { enqueuePgMutation, mirrorPersonalGoalsSnapshot } from '../../lib/personalGoalsOfflineSync.ts';
import {
  computeGoalInsights,
  computeLastCompletedConcept,
  computeResumeTarget,
  generateSmartDailyPlan,
  getTodayInTimezone,
} from '../../lib/personalGoalsEngine.ts';
import type { GoalDailyPlanItem, PersonalGoalsState } from '../../types/personalGoals.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

export function PersonalGoalsHomeStrip({
  refreshKey,
  showGoalsGrid = true,
}: {
  refreshKey: number;
  showGoalsGrid?: boolean;
}) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { overdueCount, overdueSlots, openOverdueSlot } = useReminders();
  const [pgState, setPgState] = useState<PersonalGoalsState | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [liveTick, setLiveTick] = useState(0);
  const today = getTodayInTimezone('Asia/Kolkata');

  useEffect(() => {
    const onUpdated = () => setLiveTick((t) => t + 1);
    window.addEventListener('careeros-time-tracker-updated', onUpdated);
    window.addEventListener('careeros-sync-updated', onUpdated);
    return () => {
      window.removeEventListener('careeros-time-tracker-updated', onUpdated);
      window.removeEventListener('careeros-sync-updated', onUpdated);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadFallback = async () => {
      try {
        const localRes = await handleLocalPersonalGoalsRequest(
          userId || 'local-device-user',
          'GET',
          '/api/v1/personal-goals/state',
          {},
        );
        if (localRes && localRes.ok) {
          const localData = (await localRes.json()) as PersonalGoalsState;
          if (active && Array.isArray(localData.goals)) setPgState(localData);
        }
      } catch {
        // ignore fallback failure
      }
    };

    authFetch(`/api/v1/personal-goals/state?date=${encodeURIComponent(today)}`)
      .then(async (r) => {
        if (!r.ok) return null;
        const source = r.headers.get('x-careeros-source');
        const data = (await r.json()) as Partial<PersonalGoalsState>;
        if (!data || !Array.isArray(data.goals)) return null;
        const normalized: PersonalGoalsState = {
          goals: data.goals,
          archivedGoals: Array.isArray(data.archivedGoals) ? data.archivedGoals : [],
          customGoals: Array.isArray(data.customGoals) ? data.customGoals : [],
          stages: Array.isArray(data.stages) ? data.stages : [],
          concepts: Array.isArray(data.concepts) ? data.concepts : [],
          verifications: Array.isArray(data.verifications) ? data.verifications : [],
          dailyLogs: Array.isArray(data.dailyLogs) ? data.dailyLogs : [],
          dailyPlan: data.dailyPlan ?? null,
          source: data.source || 'postgres',
        };
        if (source !== 'local-db') {
          mirrorPersonalGoalsSnapshot(userId, normalized).catch(() => {});
        }
        return normalized;
      })
      .then(async (d: PersonalGoalsState | null) => {
        if (active && d) {
          setPgState(d);
        } else if (active) {
          await loadFallback();
        }
      })
      .catch(() => {
        if (active) loadFallback();
      });
    return () => {
      active = false;
    };
  }, [refreshKey, liveTick, today, userId]);

  const insights = useMemo(() => {
    if (!pgState) return [];
    return computeGoalInsights({
      goals: Array.isArray(pgState.goals) ? pgState.goals : [],
      stages: Array.isArray(pgState.stages) ? pgState.stages : [],
      concepts: Array.isArray(pgState.concepts) ? pgState.concepts : [],
      dailyLogs: Array.isArray(pgState.dailyLogs) ? pgState.dailyLogs : [],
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
        availableMinutes: 120,
        previousLogs: Array.isArray(pgState.dailyLogs) ? pgState.dailyLogs : [],
        concepts: Array.isArray(pgState.concepts) ? pgState.concepts : [],
        stages: Array.isArray(pgState.stages) ? pgState.stages : [],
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

  if (!pgState || insights.length === 0) {
    return (
      <SurfaceCard className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-sm font-bold text-[#101411] dark:text-[#F4F6F4]">
            <Target className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Learning Goals &amp; Daily Plan</span>
          </div>
          <p className="text-xs sm:text-sm text-[#58635A] dark:text-[#9AA39C]">
            {!pgState
              ? 'Loading your active learning goals and focus plan…'
              : 'No active learning goals yet. Add or unarchive a goal to generate your daily focus plan.'}
          </p>
        </div>
        <Link
          to="/goals"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-sm font-semibold hover:bg-[#a9f24e] transition whitespace-nowrap"
        >
          <span>Open Goals Hub</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </SurfaceCard>
    );
  }

  const togglePlanItem = async (id: string) => {
    const nextItems = planItems.map((it) => (it.id === id ? { ...it, done: !it.done } : it));
    const nextPlan = {
      planDate: today,
      availableMinutes: pgState.dailyPlan?.availableMinutes || 120,
      items: nextItems,
      notes: pgState.dailyPlan?.notes || '',
      missedReasons: pgState.dailyPlan?.missedReasons,
      confirmedAt: pgState.dailyPlan?.confirmedAt,
      updatedAt: new Date().toISOString(),
    };
    setPgState((prev) => (prev ? { ...prev, dailyPlan: nextPlan } : prev));
    setSavingId(id);
    try {
      const res = await authFetch('/api/v1/personal-goals/daily-plan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextPlan),
      });
      if (res.headers.get('x-careeros-source') === 'local-db') {
        await enqueuePgMutation(userId, {
          method: 'PUT',
          path: '/api/v1/personal-goals/daily-plan',
          body: nextPlan,
          label: `Daily plan (${today})`,
        });
      }
    } catch {
      await enqueuePgMutation(userId, {
        method: 'PUT',
        path: '/api/v1/personal-goals/daily-plan',
        body: nextPlan,
        label: `Daily plan (${today})`,
      });
    } finally {
      setSavingId(null);
    }
  };

  const resumeTarget = computeResumeTarget(pgState.concepts);
  const lastCompleted = computeLastCompletedConcept(pgState.concepts);
  const savedNotePreview =
    resumeTarget?.learningNotes?.whatILearned?.trim() ||
    resumeTarget?.learningNotes?.nextAction?.trim() ||
    resumeTarget?.expectedOutcome?.trim() ||
    '';
  const plannedMinutes = planItems.reduce((s, it) => s + it.plannedMinutes, 0);
  const actualMinutesToday = insights.reduce((s, ins) => s + ins.todayMinutes, 0);
  const completedTasks = planItems.filter((it) => it.done).length;
  const pendingTasks = planItems.length - completedTasks;
  const nextScheduled = planItems.find((it) => !it.done) || null;

  return (
    <div className="space-y-5">
      {/* Where You Left Off + Daily Accountability Snapshot */}
      <SurfaceCard className="p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5 sm:gap-4 items-stretch">
          <button
            type="button"
            onClick={() => {
              if (overdueSlots.length > 0) {
                openOverdueSlot(overdueSlots[overdueSlots.length - 1]);
              }
            }}
            className={`text-left rounded-xl p-4 border transition ${
              overdueCount > 0
                ? 'bg-[#FF7A3D]/10 border-[#FF7A3D]/45 hover:border-[#FF7A3D] cursor-pointer'
                : 'bg-[#F4F6F3] dark:bg-[#0E110F] border-[#E2E7E1] dark:border-[#232924]'
            }`}
          >
            <div className="text-sm font-medium text-[#58635A] dark:text-[#A4AEA6] flex items-center gap-1.5">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Overdue Check-Ins</span>
            </div>
            <div
              className={`text-3xl font-bold font-display tabular-nums mt-1.5 ${
                overdueCount > 0 ? 'text-[#C2410C] dark:text-[#FF7A3D]' : 'text-[#3E6E00] dark:text-[#B9FF62]'
              }`}
            >
              {overdueCount}
            </div>
          </button>

          <div className="rounded-xl p-4 bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924]">
            <div className="text-sm font-medium text-[#58635A] dark:text-[#A4AEA6]">Actual / Planned</div>
            <div className="text-2xl sm:text-3xl font-bold font-display tabular-nums mt-1.5">
              {actualMinutesToday}m <span className="text-sm font-medium text-[#58635A] dark:text-[#A4AEA6]">/ {plannedMinutes}m</span>
            </div>
          </div>

          <div className="rounded-xl p-4 bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924]">
            <div className="text-sm font-medium text-[#58635A] dark:text-[#A4AEA6]">Today Tasks</div>
            <div className="text-2xl sm:text-3xl font-bold font-display tabular-nums mt-1.5">
              {completedTasks} <span className="text-sm font-medium text-[#58635A] dark:text-[#A4AEA6]">done · {pendingTasks} left</span>
            </div>
          </div>

          <div className="rounded-xl p-4 bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] min-w-0">
            <div className="text-sm font-medium text-[#58635A] dark:text-[#A4AEA6]">Next Scheduled</div>
            <div className="text-[15px] font-semibold line-clamp-2 leading-snug mt-1.5">
              {nextScheduled ? nextScheduled.title : 'All plan items checked'}
            </div>
          </div>

          {resumeTarget ? (
            <Link
              to={`/goals?concept=${encodeURIComponent(resumeTarget.id)}`}
              className="col-span-2 lg:col-span-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl bg-[#B9FF62] text-[#0B0D0C] font-semibold text-[15px] hover:bg-[#a9f24e] transition"
            >
              <Play className="w-4 h-4 shrink-0" />
              <span className="truncate">Resume Last Concept</span>
            </Link>
          ) : (
            <Link
              to="/goals"
              className="col-span-2 lg:col-span-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl bg-[#B9FF62] text-[#0B0D0C] font-semibold text-[15px] hover:bg-[#a9f24e] transition"
            >
              <span>Open Goals</span>
            </Link>
          )}
        </div>

        {(lastCompleted || resumeTarget) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-[#EAEEE9] dark:border-[#202621]">
            <div className="flex items-start gap-3 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#58635A] dark:text-[#A4AEA6]">Last Completed Concept</div>
                <div className="text-[15px] font-semibold leading-snug mt-0.5">
                  {lastCompleted ? lastCompleted.title : 'None verified yet'}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 min-w-0">
              <BookOpen className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#58635A] dark:text-[#A4AEA6]">
                  Current Concept{resumeTarget ? ` · ${resumeTarget.status}` : ''}
                </div>
                <div className="text-[15px] font-semibold leading-snug mt-0.5">
                  {resumeTarget ? resumeTarget.title : 'All caught up'}
                </div>
                {savedNotePreview && (
                  <div className="text-sm text-[#58635A] dark:text-[#A4AEA6] line-clamp-2 leading-relaxed mt-1">
                    Note: {savedNotePreview}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </SurfaceCard>

      {/* Learning Goals Grid (expandable on Dashboard) */}
      {showGoalsGrid && (
        <SurfaceCard className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Target className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
              <h2 className="text-xl font-display font-bold">My Learning Goals ({insights.length})</h2>
            </div>
            <Link
              to="/goals"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-[15px] font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline"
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
                className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-5 hover:border-[#B9FF62] transition flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[17px] font-bold leading-snug">
                      {ins.goal.title}
                    </span>
                    <span className="font-mono text-lg font-bold tabular-nums text-[#3E6E00] dark:text-[#B9FF62] shrink-0">
                      {ins.progressPct}%
                    </span>
                  </div>
                  <div className="mt-3 h-2.5 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
                    <div
                      className="h-full bg-[#B9FF62] rounded-full transition-all"
                      style={{ width: `${ins.progressPct}%` }}
                    />
                  </div>
                </div>
                <div className="space-y-1.5 text-[15px] text-[#4D584F] dark:text-[#B4BEB6]">
                  <div className="line-clamp-2 font-medium leading-snug">
                    {ins.currentStage
                      ? `Stage ${ins.currentStage.stageNumber}: ${ins.currentStage.title}`
                      : 'Not started'}
                  </div>
                  <div className="tabular-nums text-sm text-[#58635A] dark:text-[#9AA39C]">
                    {ins.completedConcepts}/{ins.totalConcepts} done · {ins.todayMinutes}m today
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </SurfaceCard>
      )}

      {/* Today's Smart Plan + Weak Areas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <SurfaceCard className="p-5 sm:p-6 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <CalendarClock className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
              <h2 className="text-lg font-bold">Today&apos;s Focus Plan</h2>
            </div>
            <Link to="/goals?tab=daily-plan" className="min-h-[44px] inline-flex items-center px-2 text-[15px] font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline">
              Edit plan
            </Link>
          </div>
          <div className="space-y-3">
            {planItems.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={savingId === item.id}
                onClick={() => togglePlanItem(item.id)}
                className="w-full min-h-[64px] text-left flex items-center justify-between gap-3.5 rounded-xl border border-[#E2E7E1] dark:border-[#232924] px-4 py-3.5 hover:bg-[#F8FAF7] dark:hover:bg-[#171B18] transition cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-md flex items-center justify-center border shrink-0 ${
                      item.done
                        ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                        : 'border-[#C9D2C8] dark:border-[#343E36]'
                    }`}
                  >
                    {item.done && <Check className="w-4 h-4" />}
                  </span>
                  <div className="min-w-0">
                    <div className={`text-[15px] font-semibold leading-snug ${item.done ? 'line-through opacity-60' : ''}`}>
                      {item.title}
                    </div>
                    <div className="text-sm text-[#58635A] dark:text-[#9AA39C] mt-0.5">
                      {item.goalTitle}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold tabular-nums text-[#3E6E00] dark:text-[#B9FF62] shrink-0">
                  {item.plannedMinutes}m
                </span>
              </button>
            ))}
          </div>
        </SurfaceCard>

        <SurfaceCard className="p-5 sm:p-6 lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <AlertTriangle
                className={`w-5 h-5 ${
                  weakItems.length > 0 ? 'text-[#FF7A3D]' : 'text-[#4B8200] dark:text-[#B9FF62]'
                }`}
              />
              <h2 className="text-lg font-bold">
                Weak Areas ({weakItems.length})
              </h2>
            </div>
            <Link to="/goals" className="min-h-[44px] inline-flex items-center px-2 text-[15px] font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline">
              Review
            </Link>
          </div>
          {weakItems.length === 0 ? (
            <p className="text-[15px] leading-relaxed text-[#58635A] dark:text-[#A4AEA6] py-6">
              No concepts flagged for revision right now. Any missed verification checks or incomplete practice items will appear here automatically.
            </p>
          ) : (
            <div className="space-y-3">
              {weakItems.slice(0, 4).map(({ goalTitle, concept }) => (
                <Link
                  key={concept.id}
                  to={`/goals?concept=${encodeURIComponent(concept.id)}`}
                  className="block rounded-xl border border-[#FF7A3D]/30 bg-[#FF7A3D]/5 px-4 py-4 hover:border-[#FF7A3D]/60 transition"
                >
                  <div className="text-[15px] font-semibold leading-snug">{concept.title}</div>
                  <div className="text-sm text-[#C2410C] dark:text-[#FF9D70] mt-1 font-medium">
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
