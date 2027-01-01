import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Flame,
  FolderKanban,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { getWeekDatesFromAnchor, shiftIsoDate } from '../../lib/dailyAutomations.ts';
import { getCachedTimeTrackerDay } from '../../lib/timeTrackerOffline.ts';
import { CATEGORY_META, formatHourSlot, formatMinutes, getIstNowParts } from '../../lib/timeTrackerUtils.ts';
import { planCategoryBarClass } from '../../lib/dayTemplatePresets.ts';
import type { ActivityCategory, DailyPlan24hRecord, TimeTrackerDayResponse } from '../../types/timeTracker.ts';
import type { PersonalGoalsState } from '../../types/personalGoals.ts';
import { SkeletonRows, SurfaceCard } from '../ui/Primitives.tsx';

interface DayBundle {
  date: string;
  label: string;
  shortNum: string;
  day: TimeTrackerDayResponse | null;
  plan: DailyPlan24hRecord | null;
}

interface ProjectRow {
  id: string;
  title: string;
  status: string;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const VISIBLE_HOURS = Array.from({ length: 24 }, (_, i) => i);

export function WeeklyScheduleGoalReview({ refreshKey = 0 }: { refreshKey?: number }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const today = getIstNowParts().date;

  const [anchorDate, setAnchorDate] = useState(today);
  const [bundles, setBundles] = useState<DayBundle[]>([]);
  const [goalsState, setGoalsState] = useState<PersonalGoalsState | null>(null);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCell, setSelectedCell] = useState<{ date: string; hour: number } | null>(null);

  const weekDates = useMemo(() => getWeekDatesFromAnchor(anchorDate), [anchorDate]);

  const loadWeek = useCallback(async () => {
    setLoading(true);
    try {
      const [dayResults, goalsRes, projRes] = await Promise.all([
        Promise.all(
          weekDates.map(async (d) => {
            const [y, m, dayNum] = d.split('-').map(Number);
            const dt = new Date(Date.UTC(y, (m || 1) - 1, dayNum || 1));
            const label = DAY_NAMES[dt.getUTCDay()];
            const shortNum = String(dayNum);

            let cachedDay: TimeTrackerDayResponse | null = null;
            try {
              cachedDay = await getCachedTimeTrackerDay(userId, d);
            } catch {
              // ignore cache errors
            }

            const [dayR, planR] = await Promise.allSettled([
              authFetch(`/api/v1/time-tracker/day?date=${encodeURIComponent(d)}`).then(async (r) =>
                r.ok ? ((await r.json()) as TimeTrackerDayResponse) : null,
              ),
              authFetch(`/api/v1/time-tracker/plan-24h?date=${encodeURIComponent(d)}`).then(async (r) =>
                r.ok ? ((await r.json()) as { plan?: DailyPlan24hRecord | null }) : null,
              ),
            ]);

            return {
              date: d,
              label,
              shortNum,
              day: (dayR.status === 'fulfilled' && dayR.value) || cachedDay,
              plan: planR.status === 'fulfilled' && planR.value ? planR.value.plan || null : null,
            } satisfies DayBundle;
          }),
        ),
        authFetch('/api/v1/personal-goals/state')
          .then(async (r) => (r.ok ? ((await r.json()) as PersonalGoalsState) : null))
          .catch(() => null),
        authFetch('/api/v1/projects')
          .then(async (r) => (r.ok ? ((await r.json()) as { items?: ProjectRow[] }) : null))
          .catch(() => null),
      ]);

      setBundles(dayResults);
      if (goalsRes) setGoalsState(goalsRes);
      if (Array.isArray(projRes?.items)) setProjects(projRes.items);
    } finally {
      setLoading(false);
    }
  }, [weekDates, userId]);

  useEffect(() => {
    void loadWeek();
  }, [loadWeek, refreshKey]);

  useEffect(() => {
    const onUpdated = () => void loadWeek();
    window.addEventListener('careeros-time-tracker-updated', onUpdated);
    window.addEventListener('careeros-goals-updated', onUpdated);
    return () => {
      window.removeEventListener('careeros-time-tracker-updated', onUpdated);
      window.removeEventListener('careeros-goals-updated', onUpdated);
    };
  }, [loadWeek]);

  const metrics = useMemo(() => {
    let totalMinutes = 0;
    let learningMinutes = 0;
    let activeDays = 0;
    const catTotals = new Map<ActivityCategory, number>();
    const projectMinutes = new Map<string, number>();
    const goalMinutes = new Map<string, number>();

    let bestDay = { label: '—', minutes: 0 };

    for (const b of bundles) {
      const dayMins = b.day?.totalRecordedMinutes || 0;
      totalMinutes += dayMins;
      if (dayMins > 0) activeDays++;
      if (dayMins > bestDay.minutes) {
        bestDay = { label: `${b.label} ${b.shortNum}`, minutes: dayMins };
      }

      if (Array.isArray(b.day?.slots)) {
        for (const h of b.day.slots) {
          for (const entry of h.entries || []) {
            const mins = entry.durationMinutes || 0;
            if (entry.category !== 'Others') {
              learningMinutes += mins;
            }
            catTotals.set(entry.category, (catTotals.get(entry.category) || 0) + mins);
            if (entry.linkedProjectId) {
              projectMinutes.set(entry.linkedProjectId, (projectMinutes.get(entry.linkedProjectId) || 0) + mins);
            }
            if (entry.linkedGoalId) {
              goalMinutes.set(entry.linkedGoalId, (goalMinutes.get(entry.linkedGoalId) || 0) + mins);
            }
          }
        }
      }
    }

    const topCat = Array.from(catTotals.entries()).sort((a, b) => b[1] - a[1])[0] || null;

    return {
      totalMinutes,
      learningMinutes,
      activeDays,
      bestDay,
      topCat,
      catTotals: Array.from(catTotals.entries()).sort((a, b) => b[1] - a[1]),
      projectMinutes,
      goalMinutes,
    };
  }, [bundles]);

  const selectedDetail = useMemo(() => {
    if (!selectedCell) return null;
    const b = bundles.find((x) => x.date === selectedCell.date);
    if (!b) return null;
    const hourData = b.day?.slots?.find((h) => h.hourSlot === selectedCell.hour) || null;
    const planBlock = b.plan?.blocks?.find((bl) => bl.hourSlot === selectedCell.hour) || null;
    return { bundle: b, hour: selectedCell.hour, hourData, planBlock };
  }, [selectedCell, bundles]);

  const rangeLabel = `${weekDates[0]} → ${weekDates[6]}`;
  const isCurrentWeek = weekDates.includes(today);

  return (
    <div className="space-y-5">
      {/* Header & Week Switcher */}
      <SurfaceCard className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold font-display flex items-center gap-2">
            <CalendarRange className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Visual Weekly Schedule &amp; Goal Review</span>
          </h2>
          <p className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums mt-0.5">
            {rangeLabel} · Planned vs logged hours across your 7-day grid
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAnchorDate((d) => shiftIsoDate(d, -7))}
            aria-label="Previous week"
            className="w-10 h-10 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] flex items-center justify-center hover:border-[#B9FF62] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate(today)}
            disabled={isCurrentWeek}
            className="min-h-[40px] px-3 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-xs font-semibold hover:border-[#B9FF62] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            This Week
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate((d) => shiftIsoDate(d, 7))}
            aria-label="Next week"
            className="w-10 h-10 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] flex items-center justify-center hover:border-[#B9FF62] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </SurfaceCard>

      {loading && bundles.length === 0 ? (
        <SkeletonRows count={4} />
      ) : (
        <>
          {/* Weekly KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SurfaceCard className="p-4">
              <div className="text-xs text-[#647066] dark:text-[#8E9890]">Total logged</div>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums">
                {formatMinutes(metrics.totalMinutes)}
              </div>
              <div className="mt-1 text-[11px] text-[#58635A] dark:text-[#9AA39C]">
                Best day: {metrics.bestDay.label} ({formatMinutes(metrics.bestDay.minutes)})
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-4">
              <div className="text-xs text-[#647066] dark:text-[#8E9890] flex items-center justify-between">
                <span>Core learning</span>
                <TrendingUp className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#3E6E00] dark:text-[#B9FF62]">
                {formatMinutes(metrics.learningMinutes)}
              </div>
              <div className="mt-1 text-[11px] text-[#58635A] dark:text-[#9AA39C]">
                AI · Full-Stack · DSA · Comm
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-4">
              <div className="text-xs text-[#647066] dark:text-[#8E9890] flex items-center justify-between">
                <span>Consistency</span>
                <Flame className="w-3.5 h-3.5 text-[#FF7A3D]" />
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums">
                {metrics.activeDays}/7
              </div>
              <div className="mt-1 text-[11px] text-[#58635A] dark:text-[#9AA39C]">days with logged time</div>
            </SurfaceCard>

            <SurfaceCard className="p-4">
              <div className="text-xs text-[#647066] dark:text-[#8E9890]">Top category</div>
              <div className="mt-1.5 text-base sm:text-lg font-bold truncate">
                {metrics.topCat ? metrics.topCat[0] : 'None yet'}
              </div>
              <div className="mt-1 text-[11px] text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                {metrics.topCat ? `${formatMinutes(metrics.topCat[1])} this week` : 'Log hours to track'}
              </div>
            </SurfaceCard>
          </div>

          {/* 7-Day x 24h Interactive Visual Schedule Grid */}
          <SurfaceCard className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#101411] dark:text-[#F4F6F4]">
                7-Day × 24h Heatmap Grid (tap any cell for details)
              </span>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#58635A] dark:text-[#9AA39C]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#6EA900] dark:bg-[#B9FF62]" /> Logged
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm border border-dashed border-[#60A5FA] bg-[#60A5FA]/20" /> Planned only
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#EAEEE9] dark:bg-[#1C211D]" /> Open
                </span>
              </div>
            </div>

            <div className="overflow-x-auto -mx-2 px-2">
              <div className="min-w-[540px]">
                {/* Day Column Headers */}
                <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1 mb-1">
                  <div className="text-[10px] font-mono text-[#6E7A70] self-end pb-1">IST</div>
                  {bundles.map((b) => {
                    const isToday = b.date === today;
                    const dayMins = b.day?.totalRecordedMinutes || 0;
                    return (
                      <Link
                        key={b.date}
                        to={`/my-day?tab=timeline&date=${encodeURIComponent(b.date)}`}
                        className={`rounded-lg px-1.5 py-1.5 text-center transition border ${
                          isToday
                            ? 'bg-[#B9FF62]/18 border-[#6EA900] dark:border-[#B9FF62]'
                            : 'bg-[#F4F6F3] dark:bg-[#0E110F] border-transparent hover:border-[#6EA900]/50'
                        }`}
                      >
                        <div className="text-[11px] font-bold">
                          {b.label} {b.shortNum}
                        </div>
                        <div className="text-[10px] font-mono text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                          {dayMins > 0 ? formatMinutes(dayMins) : '—'}
                        </div>
                      </Link>
                    );
                  })}
                </div>

                {/* 24 Hour Rows */}
                <div className="space-y-1">
                  {VISIBLE_HOURS.map((hour) => (
                    <div key={hour} className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1 items-center">
                      <div className="font-mono text-[10px] text-[#6E7A70] tabular-nums">
                        {String(hour).padStart(2, '0')}:00
                      </div>
                      {bundles.map((b) => {
                        const slot = b.day?.slots?.find((h) => h.hourSlot === hour);
                        const mins = slot?.loggedMinutes || 0;
                        const firstEntry = slot?.entries?.[0];
                        const planBlk = b.plan?.blocks?.find((bl) => bl.hourSlot === hour && (bl.title || '').trim());
                        const isSelected = selectedCell?.date === b.date && selectedCell?.hour === hour;

                        const bgClass = firstEntry
                          ? CATEGORY_META[firstEntry.category]?.barClass || 'bg-[#6EA900]'
                          : planBlk
                          ? `${planCategoryBarClass(planBlk.category)} opacity-30 border border-dashed border-[#60A5FA]/70`
                          : 'bg-[#EEF2ED] dark:bg-[#181D19]';

                        return (
                          <button
                            key={`${b.date}-${hour}`}
                            type="button"
                            onClick={() => setSelectedCell({ date: b.date, hour })}
                            title={`${b.label} ${b.shortNum} · ${formatHourSlot(hour)} — ${
                              firstEntry
                                ? `${firstEntry.activityName} (${mins}m)`
                                : planBlk
                                ? `Planned: ${planBlk.title}`
                                : 'Open'
                            }`}
                            className={`h-5 rounded-md transition cursor-pointer relative overflow-hidden ${bgClass} ${
                              isSelected ? 'ring-2 ring-[#0B0D0C] dark:ring-white' : 'hover:opacity-85'
                            }`}
                          >
                            {mins > 0 && (
                              <span className="sr-only">
                                {mins}m {firstEntry?.activityName}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {selectedDetail && (
              <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#DCE3DB] dark:border-[#242C25] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-bold">
                    {selectedDetail.bundle.label} {selectedDetail.bundle.shortNum} · {formatHourSlot(selectedDetail.hour)}
                  </div>
                  <div className="text-[#58635A] dark:text-[#9AA39C] mt-0.5 truncate">
                    {selectedDetail.hourData && selectedDetail.hourData.entries?.length > 0
                      ? selectedDetail.hourData.entries.map((e) => `${e.activityName} (${e.durationMinutes}m)`).join(', ')
                      : selectedDetail.planBlock
                      ? `Planned: ${selectedDetail.planBlock.title} (${selectedDetail.planBlock.category})`
                      : 'Open hour — nothing logged or planned.'}
                  </div>
                </div>
                <Link
                  to={`/my-day?tab=timeline&date=${encodeURIComponent(selectedDetail.bundle.date)}`}
                  className="inline-flex items-center gap-1 font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline whitespace-nowrap"
                >
                  Open Day <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </SurfaceCard>

          {/* Side-by-Side Weekly Goal Review & Project Time */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SurfaceCard className="p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm sm:text-base font-bold font-display flex items-center gap-2">
                  <Target className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                  <span>Goal Progress This Week</span>
                </h3>
                <Link to="/goals" className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline">
                  View Goals
                </Link>
              </div>
              {!goalsState || goalsState.goals.length === 0 ? (
                <p className="text-xs text-[#58635A] dark:text-[#9AA39C] py-4">
                  No personal goals created yet. Add goals to see weekly linked hours here.
                </p>
              ) : (
                <div className="space-y-3">
                  {goalsState.goals.map((g) => {
                    const mins = metrics.goalMinutes.get(g.id) || 0;
                    return (
                      <div key={g.id} className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold truncate">{g.title}</span>
                          <span className="font-mono tabular-nums text-[#3E6E00] dark:text-[#B9FF62] shrink-0">
                            {formatMinutes(mins)} · {g.progressPct ?? 0}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#E3E8E2] dark:bg-[#232924] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#6EA900] dark:bg-[#B9FF62]"
                            style={{ width: `${Math.min(100, Math.max(0, g.progressPct ?? 0))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SurfaceCard>

            <SurfaceCard className="p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm sm:text-base font-bold font-display flex items-center gap-2">
                  <FolderKanban className="w-4 h-4 text-[#FF7A3D]" />
                  <span>Project Hours This Week</span>
                </h3>
                <Link to="/projects" className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline">
                  View Projects
                </Link>
              </div>
              {projects.length === 0 ? (
                <p className="text-xs text-[#58635A] dark:text-[#9AA39C] py-4">
                  No projects linked yet. Track time on a project to roll it up weekly.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {projects.slice(0, 6).map((p) => {
                    const mins = metrics.projectMinutes.get(p.id) || 0;
                    const share =
                      metrics.totalMinutes > 0 ? Math.min(100, Math.round((mins / metrics.totalMinutes) * 100)) : 0;
                    return (
                      <div key={p.id} className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold truncate">{p.title}</span>
                          <span className="font-mono tabular-nums text-[#58635A] dark:text-[#B4BEB6] shrink-0">
                            {formatMinutes(mins)} {share > 0 ? `(${share}%)` : ''}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#E3E8E2] dark:bg-[#232924] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#FF7A3D]"
                            style={{ width: `${share}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SurfaceCard>
          </div>
        </>
      )}
    </div>
  );
}
