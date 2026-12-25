import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  Clock,
  ExternalLink,
  PauseCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useReminders } from '../context/ReminderContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { getZonedDateParts } from '../lib/notifications.ts';
import { fetchWithOfflineCache } from '../lib/syncEngine.ts';
import type { AccountabilityStatus, AccountabilitySummary, HourlyCheckIn } from '../types/career.ts';
import {
  EmptyState,
  ErrorBanner,
  OfflineNotice,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SkeletonRows,
  SurfaceCard,
  inputClass,
} from '../components/ui/Primitives.tsx';

const ALL_STATUSES: AccountabilityStatus[] = [
  'Awaiting response',
  'Evidence required',
  'Evidence submitted',
  'Under review',
  'Verified',
  'Needs correction',
  'Snoozed',
  'On hold',
];

function statusTone(status: AccountabilityStatus): string {
  switch (status) {
    case 'Verified':
      return 'text-[#3E6E00] dark:text-[#B9FF62]';
    case 'Evidence submitted':
    case 'Under review':
      return 'text-[#2D6E48] dark:text-[#7CE59B]';
    case 'Evidence required':
    case 'Needs correction':
      return 'text-[#C24A10] dark:text-[#FF7A3D]';
    case 'Snoozed':
    case 'On hold':
      return 'text-[#9A6300] dark:text-[#F5B942]';
    default:
      return 'text-[#647066] dark:text-[#8E9890]';
  }
}

function hasProofAttached(c: HourlyCheckIn): boolean {
  return Boolean(c.evidenceUrl?.trim() || c.evidenceId || c.hasUploadedFile);
}

export function AccountabilityPage({ onDataChanged, embedded = false }: { onDataChanged?: () => void; embedded?: boolean }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const reminders = useReminders();
  const userId = user?.uid || null;

  const tz = reminders.preferences.timezone || 'Asia/Kolkata';
  const [selectedDate, setSelectedDate] = useState(() => getZonedDateParts(new Date(), tz).date);
  const [period, setPeriod] = useState<'daily' | 'weekly'>('weekly');
  const [summary, setSummary] = useState<AccountabilitySummary | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSummary = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchWithOfflineCache<AccountabilitySummary>(
        userId,
        `accountability:${period}:${selectedDate}`,
        `/api/v1/accountability/summary?period=${period}&date=${selectedDate}`,
      );
      const raw = res.data;
      setSummary(
        raw
          ? {
              ...raw,
              progressSeries: Array.isArray(raw.progressSeries) ? raw.progressSeries : [],
              timeline: Array.isArray(raw.timeline) ? raw.timeline : [],
              statusBreakdown: raw.statusBreakdown || ({} as AccountabilitySummary['statusBreakdown']),
              pendingCheckIns: Array.isArray(raw.pendingCheckIns) ? raw.pendingCheckIns : [],
              recentCheckIns: Array.isArray(raw.recentCheckIns) ? raw.recentCheckIns : [],
              repeatedlyPostponed: Array.isArray(raw.repeatedlyPostponed) ? raw.repeatedlyPostponed : [],
              overdueReportDates: Array.isArray(raw.overdueReportDates) ? raw.overdueReportDates : [],
            }
          : null,
      );
      setFromCache(res.fromCache);
      setCachedAt(res.cachedAt);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load accountability summary.');
    } finally {
      setLoading(false);
    }
  }, [userId, period, selectedDate]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, reminders.todayCheckIns.length, reminders.pendingCheckIns.length]);

  const handleOpenSlot = (windowStart: string, windowEnd: string, existing: HourlyCheckIn | null) => {
    if (existing) {
      reminders.openCheckInFor(existing);
      return;
    }
    reminders.openCheckInFor({
      id: `local-slot-${selectedDate}-${windowStart}`,
      checkInDate: selectedDate,
      windowStart,
      windowEnd,
      status: 'awaiting',
      accountabilityStatus: 'Awaiting response',
      category: 'Coding',
      summary: '',
      activityPerformed: '',
      workCompleted: '',
      actualMinutes: reminders.preferences.intervalMinutes || 60,
      estimatedMinutes: reminders.preferences.intervalMinutes || 60,
      linkedSkillId: null,
      linkedProjectId: null,
      linkedGoalId: null,
      evidenceType: 'GitHub Link',
      evidenceUrl: '',
      evidenceId: null,
      noEvidenceReason: '',
      completionStatus: 'Planned',
      snoozeCount: 0,
      holdReason: '',
      rescheduledFor: null,
      historyJson: [],
      isSelfReported: true,
      snoozedUntil: null,
      createdAt: new Date().toISOString(),
    });
  };

  const handleStatusAction = async (
    c: HourlyCheckIn,
    action: 'verify' | 'needs_correction' | 'mark_under_review',
  ) => {
    if (action === 'verify' && !hasProofAttached(c)) {
      toast.error('Attach supporting evidence (URL, Evidence Vault item, or file) before verifying.');
      return;
    }
    const ok = await reminders.updateCheckInStatus(c.id, action);
    if (ok) {
      await loadSummary();
      onDataChanged?.();
    }
  };

  const m = summary?.metrics;

  return (
    <div className="space-y-6">
      {!embedded ? (
        <PageHeader
          title="Progress Monitor"
          subtitle={`Strict hourly accountability (${tz}). Planned, reported, evidence-submitted, and verified work are tracked separately.`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                className={`${inputClass} w-auto tabular-nums`}
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
              <div className="inline-flex rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] p-0.5">
                {(['daily', 'weekly'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`min-h-[44px] sm:min-h-[38px] px-3.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                      period === p
                        ? 'bg-[#B9FF62] text-[#0B0D0C]'
                        : 'text-[#5A665C] dark:text-[#9AA39C]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <SecondaryButton type="button" onClick={loadSummary} className="min-h-[44px]">
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </SecondaryButton>
              <Link
                to="/progress?tab=weekly"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-xs font-semibold hover:bg-[#EDF1EC] dark:hover:bg-[#191F1B] transition"
              >
                <span>Reports</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
              <PrimaryButton type="button" onClick={reminders.openCheckIn} className="min-h-[44px]">
                <BellRing className="w-4 h-4" />
                <span>Check In</span>
              </PrimaryButton>
            </div>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#58635A] dark:text-[#96A198]">
            Strict hourly check-ins ({tz}). Planned, reported, evidence-submitted, and verified work stay separate.
          </p>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <input
              type="date"
              className={`${inputClass} flex-1 sm:w-auto tabular-nums`}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
            <div className="inline-flex rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] p-0.5">
              {(['daily', 'weekly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`min-h-[44px] sm:min-h-[38px] px-3.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    period === p
                      ? 'bg-[#B9FF62] text-[#0B0D0C]'
                      : 'text-[#5A665C] dark:text-[#9AA39C]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <SecondaryButton type="button" onClick={loadSummary} className="min-h-[44px]">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </SecondaryButton>
            <PrimaryButton type="button" onClick={reminders.openCheckIn} className="min-h-[44px] flex-1 sm:flex-none">
              <BellRing className="w-4 h-4" />
              <span>Check In</span>
            </PrimaryButton>
          </div>
        </div>
      )}

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {loading && !summary ? (
        <SkeletonRows count={5} />
      ) : summary && m ? (
        <div className="space-y-6">
          {/* 4 Core KPI Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <SurfaceCard className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                <span>Response rate</span>
                <Clock className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                  {m.responseRatePct}%
                </span>
              </div>
              <div className="mt-2 text-xs text-[#647066] dark:text-[#8A958C] tabular-nums">
                {m.respondedSlotsToday} of {m.expectedSlotsToday} elapsed slots
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                <span>Evidence submission</span>
                <ShieldCheck className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                  {m.evidenceSubmissionRatePct}%
                </span>
              </div>
              <div className="mt-2 text-xs text-[#647066] dark:text-[#8A958C] tabular-nums">
                {m.evidenceSubmittedCount} submitted · {m.evidenceRequiredCount} required
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                <span>Verified accomplishments</span>
                <CheckCircle2 className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                  {m.verifiedCount}
                </span>
                <span className="text-xs text-[#6E7A70] tabular-nums">
                  / {m.unverifiedReportedCount} unverified
                </span>
              </div>
              <div className="mt-2 text-xs text-[#647066] dark:text-[#8A958C] tabular-nums">
                {(m.verifiedMinutesPeriod / 60).toFixed(1)}h verified · {(m.reportedMinutesPeriod / 60).toFixed(1)}h reported
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-[#647066] dark:text-[#8E9890]">
                <span>Pending & overdue</span>
                <ShieldAlert
                  className={`w-4 h-4 ${
                    m.pendingCheckInsCount > 0 || m.overdueReportsCount > 0
                      ? 'text-[#FF7A3D]'
                      : 'text-[#4B8200] dark:text-[#B9FF62]'
                  }`}
                />
              </div>
              <div className="mt-3 flex items-baseline gap-3">
                <div>
                  <span className="font-mono text-2xl font-semibold tabular-nums">
                    {m.pendingCheckInsCount}
                  </span>
                  <span className="ml-1 text-xs text-[#6E7A70]">open</span>
                </div>
                <span className="text-[#D4DBD3] dark:text-[#2E3630]">|</span>
                <div>
                  <span className="font-mono text-2xl font-semibold tabular-nums text-[#C24A10] dark:text-[#FF7A3D]">
                    {m.overdueReportsCount}
                  </span>
                  <span className="ml-1 text-xs text-[#6E7A70]">reports</span>
                </div>
              </div>
              <div className="mt-2 text-xs text-[#647066] dark:text-[#8A958C] tabular-nums">
                {m.postponedCount} repeatedly postponed
              </div>
            </SurfaceCard>
          </div>

          {/* Honest Distinction Bar: Planned vs Reported vs Evidence vs Verified */}
          <SurfaceCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">
                  Planned vs Reported vs Evidence-Backed vs Verified (7 Days)
                </h2>
                <p className="text-xs text-[#647066] dark:text-[#8E9890]">
                  Only records with attached proof and explicit verification count as verified work.
                </p>
              </div>
              <div className="text-xs text-[#647066] dark:text-[#8A958C] tabular-nums">
                {period === 'daily' ? `Selected: ${summary.date}` : `${summary.rangeStart} – ${summary.rangeEnd}`}
              </div>
            </div>

            {summary.progressSeries.some(
              (d) =>
                d.plannedMinutes > 0 ||
                d.reportedMinutes > 0 ||
                d.evidenceBackedMinutes > 0 ||
                d.verifiedMinutes > 0,
            ) ? (
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.progressSeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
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
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="plannedMinutes" name="Planned (min)" fill="#58635A" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="reportedMinutes" name="Reported (min)" fill="#FF7A3D" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="evidenceBackedMinutes" name="Evidence Submitted (min)" fill="#68B880" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="verifiedMinutes" name="Verified (min)" fill="#B9FF62" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs text-[#6E7A70] py-6 text-center">
                No hourly check-ins recorded in this 7-day window yet. Submit your first hourly report to populate this comparison chart.
              </p>
            )}
          </SurfaceCard>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Hourly Accountability Timeline */}
            <div className="xl:col-span-7 space-y-5">
              <SurfaceCard className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold">Hourly Accountability Timeline</h2>
                    <p className="text-xs text-[#647066] dark:text-[#8E9890]">
                      {selectedDate} · Every active-hour slot preserved with exact status
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                  {summary.timeline.map((slot) => {
                    const ci = slot.checkIn;
                    const statusLabel: string = ci
                      ? ci.accountabilityStatus
                      : slot.state === 'missed'
                      ? 'Awaiting response'
                      : slot.state === 'current'
                      ? 'Current interval'
                      : 'Upcoming';

                    return (
                      <div
                        key={slot.windowStart}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2.5 text-sm">
                            <span className="font-mono text-xs font-semibold tabular-nums text-[#647066] dark:text-[#8E9890]">
                              {slot.label}
                            </span>
                            <span
                              className={`text-xs font-semibold ${
                                ci
                                  ? statusTone(ci.accountabilityStatus)
                                  : slot.state === 'missed'
                                  ? 'text-[#C24A10] dark:text-[#FF7A3D]'
                                  : slot.state === 'current'
                                  ? 'text-[#3E6E00] dark:text-[#B9FF62]'
                                  : 'text-[#88948A]'
                              }`}
                            >
                              {statusLabel}
                            </span>
                            {ci && ci.snoozeCount > 0 && (
                              <span className="text-[11px] text-[#9A6300] dark:text-[#F5B942] tabular-nums">
                                · Snoozed {ci.snoozeCount}×
                              </span>
                            )}
                          </div>
                          {ci ? (
                            <div className="mt-1 text-xs text-[#4D584F] dark:text-[#A4AEA6] truncate">
                              {ci.activityPerformed || ci.summary || 'No description entered yet'}
                              {ci.actualMinutes > 0 ? ` · ${ci.actualMinutes} min` : ''}
                              {ci.noEvidenceReason && !hasProofAttached(ci)
                                ? ` · Reason: ${ci.noEvidenceReason}`
                                : ''}
                            </div>
                          ) : slot.state === 'missed' ? (
                            <div className="mt-0.5 text-xs text-[#6E7A70]">
                              Unanswered — overdue check-in is never silently closed.
                            </div>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {ci?.evidenceUrl && (
                            <a
                              href={ci.evidenceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] text-xs hover:border-[#B9FF62]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Proof</span>
                            </a>
                          )}
                          {slot.state !== 'future' && (
                            <button
                              type="button"
                              onClick={() => handleOpenSlot(slot.windowStart, slot.windowEnd, ci)}
                              className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl bg-[#EEF2ED] dark:bg-[#1B211C] text-xs font-semibold hover:bg-[#B9FF62] hover:text-[#0B0D0C] transition cursor-pointer whitespace-nowrap"
                            >
                              {ci ? 'Open / Update' : 'Report Hour'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </SurfaceCard>

              {/* 8-Status Distribution */}
              <SurfaceCard className="p-5 space-y-3">
                <h2 className="text-base font-semibold">Exact Accountability Status Breakdown</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {ALL_STATUSES.map((st) => (
                    <div
                      key={st}
                      className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3"
                    >
                      <div className="font-mono text-xl font-semibold tabular-nums">
                        {summary.statusBreakdown[st] ?? 0}
                      </div>
                      <div className={`mt-1 text-[11px] font-medium ${statusTone(st)}`}>{st}</div>
                    </div>
                  ))}
                </div>
              </SurfaceCard>
            </div>

            {/* Right Rail: Pending Queue, Postponed, Overdue Reports */}
            <div className="xl:col-span-5 space-y-5">
              {/* Pending Check-Ins */}
              <SurfaceCard className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">
                    Pending Check-Ins ({summary.pendingCheckIns.length})
                  </h2>
                </div>
                {summary.pendingCheckIns.length === 0 ? (
                  <p className="text-xs text-[#6E7A70]">
                    No pending, snoozed, on-hold, or evidence-required check-ins right now.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {summary.pendingCheckIns.map((ci) => {
                      const proof = hasProofAttached(ci);
                      return (
                        <div
                          key={ci.id}
                          className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-mono tabular-nums text-[#647066] dark:text-[#8E9890]">
                                {ci.checkInDate} · {ci.windowStart}–{ci.windowEnd}
                              </div>
                              <div className="text-sm font-medium truncate">
                                {ci.activityPerformed || ci.summary || 'Unreported interval'}
                              </div>
                            </div>
                            <span className={`text-[11px] font-semibold shrink-0 ${statusTone(ci.accountabilityStatus)}`}>
                              {ci.accountabilityStatus}
                            </span>
                          </div>
                          {ci.holdReason && (
                            <div className="text-xs text-[#647066] dark:text-[#8E9890]">
                              Hold reason: {ci.holdReason}
                            </div>
                          )}
                          {ci.rescheduledFor && ci.accountabilityStatus === 'Snoozed' && (
                            <div className="text-xs text-[#9A6300] dark:text-[#F5B942] tabular-nums">
                              Rescheduled for{' '}
                              {new Date(ci.rescheduledFor).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => reminders.openCheckInFor(ci)}
                              className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-xs font-semibold cursor-pointer"
                            >
                              Resume & Submit
                            </button>
                            <button
                              type="button"
                              onClick={() => reminders.snoozeCheckIn(30, ci)}
                              className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] text-xs cursor-pointer"
                            >
                              +30m
                            </button>
                            {proof && (
                              <button
                                type="button"
                                onClick={() => handleStatusAction(ci, 'verify')}
                                className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl border border-[#B9FF62]/50 text-[#3E6E00] dark:text-[#B9FF62] text-xs font-semibold cursor-pointer"
                              >
                                Verify
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </SurfaceCard>

              {/* Review Evidence-Submitted Check-Ins */}
              {summary.recentCheckIns.some(
                (c) => c.accountabilityStatus === 'Evidence submitted' || c.accountabilityStatus === 'Under review',
              ) && (
                <SurfaceCard className="p-5 space-y-3">
                  <h2 className="text-base font-semibold">Awaiting Evidence Verification</h2>
                  <div className="space-y-2.5">
                    {summary.recentCheckIns
                      .filter(
                        (c) =>
                          c.accountabilityStatus === 'Evidence submitted' ||
                          c.accountabilityStatus === 'Under review',
                      )
                      .slice(0, 6)
                      .map((ci) => (
                        <div
                          key={`rev-${ci.id}`}
                          className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-mono tabular-nums text-[#6E7A70]">
                                {ci.checkInDate} · {ci.windowStart}–{ci.windowEnd}
                              </div>
                              <div className="text-sm font-medium truncate">
                                {ci.activityPerformed || ci.summary}
                              </div>
                            </div>
                            <span className={`text-[11px] font-semibold shrink-0 ${statusTone(ci.accountabilityStatus)}`}>
                              {ci.accountabilityStatus}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {ci.evidenceUrl && (
                              <a
                                href={ci.evidenceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] text-xs"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Inspect Evidence</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleStatusAction(ci, 'mark_under_review')}
                              className="min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] text-xs cursor-pointer"
                            >
                              Under review
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStatusAction(ci, 'needs_correction')}
                              className="min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-[#FF7A3D]/40 text-[#C24A10] dark:text-[#FF7A3D] text-xs cursor-pointer"
                            >
                              Needs correction
                            </button>
                            <button
                              type="button"
                              disabled={!hasProofAttached(ci)}
                              onClick={() => handleStatusAction(ci, 'verify')}
                              className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-xs font-semibold cursor-pointer disabled:opacity-40"
                            >
                              Verify
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </SurfaceCard>
              )}

              {/* Repeatedly Postponed */}
              <SurfaceCard className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <PauseCircle className="w-4 h-4 text-[#FF7A3D]" />
                  <h2 className="text-base font-semibold">
                    Repeatedly Postponed ({summary.repeatedlyPostponed.length})
                  </h2>
                </div>
                {summary.repeatedlyPostponed.length === 0 ? (
                  <p className="text-xs text-[#6E7A70]">
                    No check-ins snoozed 2+ times or left on hold.
                  </p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {summary.repeatedlyPostponed.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3 py-2.5"
                      >
                        <div className="font-medium truncate">{item.activityPerformed}</div>
                        <div className="mt-0.5 text-[#C24A10] dark:text-[#FF7A3D] tabular-nums">
                          {item.checkInDate} · {item.windowStart}–{item.windowEnd} · {item.accountabilityStatus} · Snoozed {item.snoozeCount}×
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </SurfaceCard>

              {/* Overdue Daily Reports */}
              <SurfaceCard className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#FF7A3D]" />
                  <h2 className="text-base font-semibold">
                    Overdue Daily Reports ({summary.overdueReportDates.length})
                  </h2>
                </div>
                {summary.overdueReportDates.length === 0 ? (
                  <p className="text-xs text-[#6E7A70]">
                    All recent accountability days with activity are finalized.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {summary.overdueReportDates.map((d) => (
                      <Link
                        key={d}
                        to={`/daily-review?date=${d}`}
                        className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] text-xs font-medium hover:border-[#B9FF62]"
                      >
                        <span className="tabular-nums">{d} — Not finalized</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#3E6E00] dark:text-[#B9FF62]" />
                      </Link>
                    ))}
                  </div>
                )}
              </SurfaceCard>
            </div>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={BellRing}
          title="No accountability records yet"
          description="Submit your first hourly check-in to start tracking response rate, evidence submission, and verified work."
          actionLabel="Check In Now"
          onAction={reminders.openCheckIn}
        />
      )}
    </div>
  );
}
