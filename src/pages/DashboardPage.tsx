import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  Activity,
  ArrowUpRight,
  Award,
  BellRing,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Cpu,
  Flame,
  FolderKanban,
  ShieldAlert,
  Sparkles,
  Target,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useReminders } from '../context/ReminderContext.tsx';
import { fetchWithOfflineCache } from '../lib/syncEngine.ts';
import type { DashboardData, DailyReview } from '../types/career.ts';
import {
  EmptyState,
  ErrorBanner,
  formatShortDate,
  OfflineNotice,
  PageHeader,
  SkeletonRows,
  SurfaceCard,
  todayIso,
} from '../components/ui/Primitives.tsx';
import { MonthlyConsistencyHeatmap } from '../components/dashboard/MonthlyConsistencyHeatmap.tsx';
import { ProductivityTrendChart } from '../components/dashboard/ProductivityTrendChart.tsx';
import { PersonalGoalsHomeStrip } from '../components/dashboard/PersonalGoalsHomeStrip.tsx';
import { TimeTrackerHomeStrip } from '../components/dashboard/TimeTrackerHomeStrip.tsx';
import { MobileUsageHomeStrip } from '../components/dashboard/MobileUsageHomeStrip.tsx';

interface TodayReviewSummary {
  review: DailyReview | null;
  liveSnapshot?: {
    actualMinutesTotal: number;
    estimatedMinutesTotal: number;
    checkInsCompleted: number;
    checkInsMissed: number;
    unfinishedTasks: { id: string; kind: string; title: string; dueDate: string; status: string }[];
    missingEvidence: { id: string; kind: string; title: string; date: string; status: string }[];
  };
}

const DETAILS_STORAGE_KEY = 'careeros_dashboard_details_open';

export function DashboardPage({ refreshKey }: { refreshKey: number }) {
  const { user } = useAuth();
  const reminders = useReminders();
  const userId = user?.uid || null;

  const [data, setData] = useState<DashboardData | null>(null);
  const [reviewSummary, setReviewSummary] = useState<TodayReviewSummary | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [liveTick, setLiveTick] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DETAILS_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onUpdated = () => setLiveTick((t) => t + 1);
    window.addEventListener('careeros-time-tracker-updated', onUpdated);
    window.addEventListener('careeros-sync-updated', onUpdated);
    return () => {
      window.removeEventListener('careeros-time-tracker-updated', onUpdated);
      window.removeEventListener('careeros-sync-updated', onUpdated);
    };
  }, []);

  const toggleDetails = () => {
    setDetailsOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(DETAILS_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    let active = true;
    const today = todayIso();
    setLoading(true);

    Promise.allSettled([
      fetchWithOfflineCache<DashboardData>(userId, 'dashboard', '/api/v1/dashboard'),
      fetchWithOfflineCache<TodayReviewSummary>(
        userId,
        `daily-review:${today}`,
        `/api/v1/daily-reviews/${today}`,
      ),
    ])
      .then(([dashResult, reviewResult]) => {
        if (!active) return;
        if (dashResult.status === 'fulfilled') {
          setData(dashResult.value.data);
          setFromCache(dashResult.value.fromCache);
          setCachedAt(dashResult.value.cachedAt);
          setError('');
        } else {
          setError(
            dashResult.reason instanceof Error
              ? dashResult.reason.message
              : 'Unable to load dashboard.',
          );
        }
        if (reviewResult.status === 'fulfilled') {
          setReviewSummary(reviewResult.value.data);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshKey, liveTick, userId]);

  const weeklyGoalPct = data?.kpis.weeklyGoalHours
    ? Math.min(100, Math.round((data.kpis.weeklyHours / data.kpis.weeklyGoalHours) * 100))
    : 0;

  const hasChartData = data?.weeklyChart.some(
    (d) => d.activityMinutes > 0 || d.learningMinutes > 0 || d.commMinutes > 0,
  );

  return (
    <div>
      <PageHeader
        title="Today’s Overview"
        subtitle="Today-first summary of your 24-hour time tracker, hourly check-ins, and active goals."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={reminders.openCheckIn}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-sm font-semibold hover:bg-[#a9f24e] transition whitespace-nowrap cursor-pointer"
            >
              <BellRing className="w-4 h-4" />
              <span>Check In</span>
            </button>
            <Link
              to="/my-day?tab=timeline"
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-sm font-medium hover:border-[#B9FF62] transition whitespace-nowrap"
            >
              <Clock className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>24h Timeline</span>
            </Link>
            <Link
              to="/ai-assistant"
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-sm font-medium hover:border-[#B9FF62] transition whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>AI Summary</span>
            </Link>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {loading && !data ? (
        <SkeletonRows count={5} />
      ) : data ? (
        <div className="space-y-5">
          {/* Today-First Top Summary: 24-Hour Five-Category Snapshot */}
          <TimeTrackerHomeStrip refreshKey={refreshKey + liveTick} />

          {/* Today's Monitoring 3-Card Row */}
          {(() => {
            const completedCheckInsLocal = reminders.todayCheckIns.filter(
              (c) => c.status === 'completed',
            ).length;
            const live = reviewSummary?.liveSnapshot;
            const completedCheckIns = Math.max(completedCheckInsLocal, live?.checkInsCompleted ?? 0);
            const missedCheckIns = live?.checkInsMissed ?? 0;
            const reviewStatus = reviewSummary?.review?.status === 'finalized'
              ? 'Finalized'
              : reviewSummary?.review
              ? 'Draft saved'
              : 'Not started';
            const todayMins = live?.actualMinutesTotal ?? 0;
            const todayHrs = (todayMins / 60).toFixed(1);
            const missingEvidenceCount = live?.missingEvidence.length ?? 0;
            const openTasksCount = live?.unfinishedTasks.length ?? 0;

            return (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
                <SurfaceCard className="p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                    <span>Hourly check-ins today</span>
                    <BellRing
                      className={`w-4 h-4 ${
                        reminders.escalationLevel === 'escalated'
                          ? 'text-[#FF7A3D]'
                          : 'text-[#4B8200] dark:text-[#B9FF62]'
                      }`}
                    />
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-semibold tabular-nums">
                      {completedCheckIns}
                    </span>
                    <span className="text-xs text-[#6E7A70] tabular-nums">
                      reported{missedCheckIns > 0 ? ` · ${missedCheckIns} missed` : ''}
                      {reminders.overdueCount > 0 ? ` · ${reminders.overdueCount} overdue` : ''}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                    <Link
                      to="/my-day?tab=check-ins"
                      className="text-[#58635A] dark:text-[#9AA39C] hover:underline truncate"
                    >
                      Hourly Check-Ins
                    </Link>
                    <button
                      onClick={reminders.openCheckIn}
                      className="font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline whitespace-nowrap cursor-pointer min-h-[32px] px-1"
                    >
                      Check in
                    </button>
                  </div>
                </SurfaceCard>

                <SurfaceCard className="p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                    <span>Daily review</span>
                    <ClipboardCheck className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-xl font-semibold text-[#101411] dark:text-[#F4F6F4]">
                      {reviewStatus}
                    </span>
                    <span className="font-mono text-xs text-[#6E7A70] tabular-nums">
                      {todayHrs}h today
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#647066] dark:text-[#8A958C] truncate">
                      {reviewSummary?.review?.status === 'finalized'
                        ? 'Reflection locked for today'
                        : `Scheduled ${reminders.preferences.dailyReviewTime}`}
                    </span>
                    <Link
                      to="/progress?tab=daily"
                      className="font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline whitespace-nowrap inline-flex items-center gap-0.5"
                    >
                      Open <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </SurfaceCard>

                <SurfaceCard className="p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                    <span>Missing proof &amp; open tasks</span>
                    <ShieldAlert
                      className={`w-4 h-4 ${
                        missingEvidenceCount > 0 || openTasksCount > 0
                          ? 'text-[#FF7A3D]'
                          : 'text-[#4B8200] dark:text-[#B9FF62]'
                      }`}
                    />
                  </div>
                  <div className="mt-3 flex items-baseline gap-3">
                    <div>
                      <span className="font-mono text-2xl font-semibold tabular-nums">
                        {missingEvidenceCount}
                      </span>
                      <span className="ml-1 text-xs text-[#6E7A70]">unverified</span>
                    </div>
                    <div className="text-[#D4DBD3] dark:text-[#2E3630]">|</div>
                    <div>
                      <span className="font-mono text-2xl font-semibold tabular-nums">
                        {openTasksCount}
                      </span>
                      <span className="ml-1 text-xs text-[#6E7A70]">open</span>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 text-xs">
                    <Link
                      to="/evidence"
                      className="font-semibold text-[#C24A10] dark:text-[#FF7A3D] hover:underline whitespace-nowrap"
                    >
                      Evidence Vault
                    </Link>
                    <Link
                      to="/progress?tab=daily"
                      className="font-medium text-[#58635A] dark:text-[#9AA39C] hover:underline whitespace-nowrap"
                    >
                      Review tasks
                    </Link>
                  </div>
                </SurfaceCard>
              </div>
            );
          })()}

          {/* Today's Goals Snapshot, Focus Plan & Weak Areas (Goals grid tucked inside Expandable Details) */}
          <PersonalGoalsHomeStrip refreshKey={refreshKey + liveTick} showGoalsGrid={detailsOpen} />

          {/* Compact Mobile App Usage Snapshot */}
          <MobileUsageHomeStrip refreshKey={refreshKey + liveTick} />

          {/* Expandable Weekly Analytics, Heatmap & Career Portfolio Details */}
          <SurfaceCard className="p-4 sm:p-5">
            <button
              type="button"
              onClick={toggleDetails}
              aria-expanded={detailsOpen}
              className="w-full min-h-[44px] flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-base font-bold text-[#101411] dark:text-[#F4F6F4]">
                  Weekly Analytics, Consistency &amp; Career Portfolio
                </div>
                <div className="mt-1 text-xs sm:text-sm text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                  {data.kpis.weeklyHours}h / {data.kpis.weeklyGoalHours}h this week · {data.kpis.streakDays}d streak ·{' '}
                  {data.kpis.activeProjects} active projects · {data.kpis.totalSkills} skills
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-[#F4F6F3] dark:bg-[#0E110F] text-xs font-semibold text-[#2F5700] dark:text-[#B9FF62] whitespace-nowrap shrink-0">
                <span>{detailsOpen ? 'Hide Details' : 'Expand Details'}</span>
                {detailsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </button>
          </SurfaceCard>

          {detailsOpen && (
            <div className="space-y-6">
              {/* Primary KPI Row */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <SurfaceCard className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                <span>Hours this week</span>
                <Clock className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                  {data.kpis.weeklyHours}
                </span>
                <span className="text-xs text-[#6E7A70] tabular-nums">
                  / {data.kpis.weeklyGoalHours}h goal
                </span>
              </div>
              <div className="mt-3 h-1.5 w-full rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#B9FF62] transition-all"
                  style={{ width: `${weeklyGoalPct}%` }}
                />
              </div>
              <div className="mt-2 text-[11px] text-[#647066] dark:text-[#8A958C] tabular-nums">
                {(() => {
                  const diff = Number((data.kpis.weeklyHours - (data.kpis.previousWeekHours ?? 0)).toFixed(1));
                  if (data.kpis.weeklyHours === 0 && (data.kpis.previousWeekHours ?? 0) === 0) {
                    return 'No hours logged in prior 7d';
                  }
                  if (diff > 0) return `+${diff}h vs prior 7d`;
                  if (diff < 0) return `${diff}h vs prior 7d`;
                  return 'Same as prior 7d';
                })()}
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                <span>Active streak</span>
                <Flame className="w-4 h-4 text-[#FF7A3D]" />
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                  {data.kpis.streakDays}
                </span>
                <span className="text-xs text-[#6E7A70]">consecutive days</span>
              </div>
              <div className="mt-3 text-xs text-[#647066] dark:text-[#8A958C] tabular-nums">
                {data.kpis.totalActivities} logged activities total
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                <span>Projects</span>
                <FolderKanban className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                  {data.kpis.activeProjects}
                </span>
                <span className="text-xs text-[#6E7A70]">active</span>
              </div>
              <div className="mt-3 text-xs text-[#647066] dark:text-[#8A958C] tabular-nums">
                {data.kpis.completedProjects} completed · {data.kpis.totalProjects} total
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                <span>Verified skills</span>
                <Cpu className="w-4 h-4 text-[#FF7A3D]" />
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                  {data.kpis.totalSkills}
                </span>
                <span className="text-xs text-[#6E7A70] tabular-nums">
                  {data.kpis.proficientSkills} proficient+
                </span>
              </div>
              <div className="mt-3 text-xs text-[#647066] dark:text-[#8A958C] tabular-nums">
                {data.kpis.totalAchievements} achievements earned
              </div>
            </SurfaceCard>
          </div>

          {/* Today's Monitoring Cards */}
          {(() => {
            const completedCheckInsLocal = reminders.todayCheckIns.filter(
              (c) => c.status === 'completed',
            ).length;
            const live = reviewSummary?.liveSnapshot;
            const completedCheckIns = Math.max(completedCheckInsLocal, live?.checkInsCompleted ?? 0);
            const missedCheckIns = live?.checkInsMissed ?? 0;
            const reviewStatus = reviewSummary?.review?.status === 'finalized'
              ? 'Finalized'
              : reviewSummary?.review
              ? 'Draft saved'
              : 'Not started';
            const todayMins = live?.actualMinutesTotal ?? 0;
            const todayHrs = (todayMins / 60).toFixed(1);
            const missingEvidenceCount = live?.missingEvidence.length ?? 0;
            const openTasksCount = live?.unfinishedTasks.length ?? 0;

            return (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
                <SurfaceCard className="p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                    <span>Hourly check-ins today</span>
                    <BellRing className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-semibold tabular-nums">
                      {completedCheckIns}
                    </span>
                    <span className="text-xs text-[#6E7A70] tabular-nums">
                      reported{missedCheckIns > 0 ? ` · ${missedCheckIns} missed` : ''}
                      {reminders.pendingCheckIns.length > 0 ? ` · ${reminders.pendingCheckIns.length} open` : ''}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                    <Link
                      to="/accountability"
                      className="text-[#58635A] dark:text-[#9AA39C] hover:underline truncate"
                    >
                      Progress Monitor
                    </Link>
                    <button
                      onClick={reminders.openCheckIn}
                      className="font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline whitespace-nowrap cursor-pointer min-h-[32px] px-1"
                    >
                      Check in
                    </button>
                  </div>
                </SurfaceCard>

                <SurfaceCard className="p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                    <span>Daily review</span>
                    <ClipboardCheck className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-xl font-semibold text-[#101411] dark:text-[#F4F6F4]">
                      {reviewStatus}
                    </span>
                    <span className="font-mono text-xs text-[#6E7A70] tabular-nums">
                      {todayHrs}h today
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#647066] dark:text-[#8A958C] truncate">
                      {reviewSummary?.review?.status === 'finalized'
                        ? 'Reflection locked for today'
                        : `Scheduled ${reminders.preferences.dailyReviewTime}`}
                    </span>
                    <Link
                      to="/daily-review"
                      className="font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline whitespace-nowrap inline-flex items-center gap-0.5"
                    >
                      Open <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </SurfaceCard>

                <SurfaceCard className="p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                    <span>Missing proof & open tasks</span>
                    <ShieldAlert
                      className={`w-4 h-4 ${
                        missingEvidenceCount > 0 || openTasksCount > 0
                          ? 'text-[#FF7A3D]'
                          : 'text-[#4B8200] dark:text-[#B9FF62]'
                      }`}
                    />
                  </div>
                  <div className="mt-3 flex items-baseline gap-3">
                    <div>
                      <span className="font-mono text-2xl font-semibold tabular-nums">
                        {missingEvidenceCount}
                      </span>
                      <span className="ml-1 text-xs text-[#6E7A70]">unverified</span>
                    </div>
                    <div className="text-[#D4DBD3] dark:text-[#2E3630]">|</div>
                    <div>
                      <span className="font-mono text-2xl font-semibold tabular-nums">
                        {openTasksCount}
                      </span>
                      <span className="ml-1 text-xs text-[#6E7A70]">open</span>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 text-xs">
                    <Link
                      to="/evidence"
                      className="font-semibold text-[#C24A10] dark:text-[#FF7A3D] hover:underline whitespace-nowrap"
                    >
                      Evidence Vault
                    </Link>
                    <Link
                      to="/daily-review"
                      className="font-medium text-[#58635A] dark:text-[#9AA39C] hover:underline whitespace-nowrap"
                    >
                      Review tasks
                    </Link>
                  </div>
                </SurfaceCard>
              </div>
            );
          })()}

          {/* Featured: Monthly Consistency Heatmap & Recharts Productivity Trend */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <div className="xl:col-span-5 flex flex-col">
              <MonthlyConsistencyHeatmap
                days={data.heatmap ?? []}
                monthlyHours={data.kpis.monthlyHours}
                previousMonthHours={data.kpis.previousMonthHours}
              />
            </div>
            <div className="xl:col-span-7 flex flex-col">
              <ProductivityTrendChart days={data.heatmap ?? []} />
            </div>
          </div>

          {/* Weekly Effort + Category Split + Upcoming Deadlines */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
            <SurfaceCard className="p-5 flex flex-col">
              <div className="flex items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-base font-semibold">Last 7 Days Effort</h2>
                  <p className="text-xs text-[#647066] dark:text-[#8E9890]">
                    Daily minutes by effort type
                  </p>
                </div>
                <Link
                  to="/progress?tab=distribution"
                  className="text-xs font-medium text-[#3E6E00] dark:text-[#B9FF62] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  Report <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {hasChartData ? (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.weeklyChart} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(130,145,134,0.16)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#88948A' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#88948A' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#141715',
                          borderColor: '#2A322B',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#F4F6F4',
                        }}
                      />
                      <Bar dataKey="activityMinutes" name="Activities (min)" stackId="a" fill="#B9FF62" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="learningMinutes" name="Learning (min)" stackId="a" fill="#FF7A3D" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="commMinutes" name="Communication (min)" stackId="a" fill="#6E7B71" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center py-10 text-center">
                  <p className="text-sm text-[#6E7A70] max-w-xs">
                    Log an activity, study session, or communication practice to populate your real 7-day chart.
                  </p>
                </div>
              )}
            </SurfaceCard>

            <SurfaceCard className="p-5 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-semibold">Category Split</h2>
                  <p className="text-xs text-[#647066] dark:text-[#8E9890]">Hours by activity category</p>
                </div>
              </div>
              {data.categoryBreakdown.length === 0 ? (
                <div className="flex-1 flex items-center justify-center py-8 text-center">
                  <p className="text-sm text-[#6E7A70] max-w-xs">
                    Log daily activities to see where your effort goes.
                  </p>
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.categoryBreakdown.slice(0, 6)}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(130,145,134,0.14)" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#88948A' }} axisLine={false} tickLine={false} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={86}
                        tick={{ fontSize: 11, fill: '#88948A' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#141715',
                          borderColor: '#2A322B',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#F4F6F4',
                        }}
                      />
                      <Bar dataKey="hours" name="Hours" fill="#B9FF62" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SurfaceCard>

            <SurfaceCard className="p-5 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold">Upcoming Targets</h2>
                <Link to="/goals" className="text-xs text-[#3E6E00] dark:text-[#B9FF62]">
                  Manage
                </Link>
              </div>
              {data.upcomingDeadlines.length === 0 ? (
                <p className="text-sm text-[#6E7A70] py-8 text-center">
                  No upcoming opportunity deadlines, goal targets, or follow-ups scheduled.
                </p>
              ) : (
                <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                  {data.upcomingDeadlines.map((item) => (
                    <Link
                      key={`${item.type}-${item.id}`}
                      to={item.route}
                      className="block py-3 hover:opacity-80 transition"
                    >
                      <div className="text-sm font-medium truncate">{item.title}</div>
                      <div className="mt-0.5 text-xs text-[#6E7A70]">
                        {item.type} · {formatShortDate(item.date)}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>

          {/* Active Goals + Recent Activities + Achievements */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <SurfaceCard className="p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <Target className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                  Active Goals
                </h2>
                <Link to="/goals" className="text-xs text-[#3E6E00] dark:text-[#B9FF62]">View all</Link>
              </div>
              {data.activeGoals.length === 0 ? (
                <p className="text-sm text-[#6E7A70] py-6">No active goals yet. Create your first career roadmap goal.</p>
              ) : (
                <div className="space-y-4">
                  {data.activeGoals.map((g) => (
                    <div key={g.id}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium truncate">{g.title}</span>
                        <span className="font-mono text-xs tabular-nums text-[#6E7A70]">{g.progressPct}%</span>
                      </div>
                      <div className="mt-1 text-xs text-[#6E7A70]">
                        {g.priority} · {g.category}
                        {g.targetDate ? ` · Due ${formatShortDate(g.targetDate)}` : ''}
                      </div>
                      <div className="mt-2 h-1.5 rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                        <div className="h-full bg-[#B9FF62] rounded-full" style={{ width: `${g.progressPct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>

            <SurfaceCard className="p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#FF7A3D]" />
                  Recent Activities
                </h2>
                <Link to="/my-day?tab=activities" className="text-xs text-[#3E6E00] dark:text-[#B9FF62]">Journal</Link>
              </div>
              {data.recentActivities.length === 0 ? (
                <p className="text-sm text-[#6E7A70] py-6">No daily activities logged yet. Tap Log Entry to begin.</p>
              ) : (
                <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                  {data.recentActivities.map((a) => (
                    <div key={a.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium truncate">{a.title}</span>
                        <span className="font-mono text-xs text-[#6E7A70] tabular-nums shrink-0">{a.durationMinutes}m</span>
                      </div>
                      <div className="text-xs text-[#6E7A70] mt-0.5">
                        {a.category} · {formatShortDate(a.activityDate)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>

            <SurfaceCard className="p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                  Achievements
                </h2>
                <Link to="/achievements" className="text-xs text-[#3E6E00] dark:text-[#B9FF62]">View all</Link>
              </div>
              {data.recentAchievements.length === 0 ? (
                <p className="text-sm text-[#6E7A70] py-6">
                  Achievements stay separate from daily effort. Add certificates, hackathons, or awards as you earn them.
                </p>
              ) : (
                <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                  {data.recentAchievements.map((ach) => (
                    <div key={ach.id} className="py-2.5">
                      <div className="text-sm font-medium truncate">{ach.title}</div>
                      <div className="text-xs text-[#6E7A70] mt-0.5">
                        {ach.type}
                        {ach.issuer ? ` · ${ach.issuer}` : ''} · {formatShortDate(ach.achievedDate)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>
            </div>
          )}

          {data.kpis.totalActivities === 0 &&
            data.kpis.totalProjects === 0 &&
            data.kpis.totalSkills === 0 && (
              <EmptyState
                icon={Sparkles}
                title="Your CareerOS history starts clean"
                description="No sample data or simulated progress is preloaded. Use Log Entry in the top bar or explore Learning, Skills, and Projects to record your real journey."
              />
            )}
        </div>
      ) : null}
    </div>
  );
}
