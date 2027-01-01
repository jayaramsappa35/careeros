import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { authFetch } from '../../lib/firebase.ts';
import type { TimeTrackerReportResponse } from '../../types/timeTracker.ts';
import { ACTIVITY_CATEGORIES } from '../../types/timeTracker.ts';
import { CATEGORY_META, formatMinutes } from '../../lib/timeTrackerUtils.ts';
import { RefreshCw } from 'lucide-react';
import { SecondaryButton, SkeletonRows, SurfaceCard, inputClass } from '../ui/Primitives.tsx';

export function TimeTrackerReportsTab({
  defaultDate,
  refreshKey,
}: {
  defaultDate: string;
  refreshKey: number;
}) {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [anchorDate, setAnchorDate] = useState(defaultDate);
  const [report, setReport] = useState<TimeTrackerReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    setAnchorDate(defaultDate);
  }, [defaultDate]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    authFetch(`/api/v1/time-tracker/report?period=${period}&date=${encodeURIComponent(anchorDate)}`)
      .then(async (r) => {
        if (r.headers.get('x-careeros-source') === 'local-db') {
          throw new Error('Database unreachable while loading report. Reconnect and retry.');
        }
        if (!r.ok) throw new Error('Unable to load report right now.');
        return (await r.json()) as TimeTrackerReportResponse;
      })
      .then((data) => {
        if (!active) return;
        setReport(
          data
            ? {
                ...data,
                categoryTotals: Array.isArray(data.categoryTotals) ? data.categoryTotals : [],
                dailySeries: Array.isArray(data.dailySeries) ? data.dailySeries : [],
                goalProgress: Array.isArray(data.goalProgress) ? data.goalProgress : [],
                missedHourLabels: Array.isArray(data.missedHourLabels) ? data.missedHourLabels : [],
                learningNotes: Array.isArray(data.learningNotes) ? data.learningNotes : [],
                unfinishedConcepts: Array.isArray(data.unfinishedConcepts) ? data.unfinishedConcepts : [],
              }
            : null,
        );
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Report unavailable offline.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period, anchorDate, refreshKey, retryKey]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['daily', 'weekly', 'monthly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`h-10 px-4 rounded-xl text-sm font-semibold capitalize cursor-pointer transition ${
                period === p
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'border border-[#D4DBD3] dark:border-[#2C332D] text-[#4D584F] dark:text-[#A4AEA6]'
              }`}
            >
              {p} Report
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2.5 text-sm text-[#58635A] dark:text-[#9AA39C]">
          {report && (
            <span className="tabular-nums">
              {report.rangeStart === report.rangeEnd ? report.rangeStart : `${report.rangeStart} → ${report.rangeEnd}`}
            </span>
          )}
          <input
            type="date"
            className={`${inputClass} w-auto`}
            value={anchorDate}
            onChange={(e) => setAnchorDate(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <SkeletonRows />
      ) : error ? (
        <SurfaceCard className="p-6 text-sm text-[#C2410C] dark:text-[#FF9D70] flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          <SecondaryButton type="button" className="min-h-[36px] text-xs" onClick={() => setRetryKey((k) => k + 1)}>
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </SecondaryButton>
        </SurfaceCard>
      ) : !report ? (
        <SurfaceCard className="p-6 text-sm text-[#58635A] dark:text-[#9AA39C]">
          No time tracker report data available for this period yet.
        </SurfaceCard>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <SurfaceCard className="p-5">
              <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">Total Recorded</div>
              <div className="text-2xl font-bold font-display tabular-nums mt-1">
                {formatMinutes(report.totalRecordedMinutes || 0)}
              </div>
              <div className="text-xs text-[#58635A] dark:text-[#9AA39C] mt-0.5 tabular-nums">
                {report.activitiesCount || 0} activity record(s)
              </div>
            </SurfaceCard>
            <SurfaceCard className="p-5">
              <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">Learning (4 Categories)</div>
              <div className="text-2xl font-bold font-display tabular-nums mt-1 text-[#4B8200] dark:text-[#B9FF62]">
                {formatMinutes(report.totalLearningMinutes || 0)}
              </div>
              <div className="text-xs text-[#58635A] dark:text-[#9AA39C] mt-0.5 tabular-nums">
                Others: {formatMinutes(report.totalOthersMinutes || 0)}
              </div>
            </SurfaceCard>
            <SurfaceCard className="p-5">
              <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">
                {period === 'daily' ? 'Pending / Missed Hours' : 'Learning Consistency'}
              </div>
              <div className="text-2xl font-bold font-display tabular-nums mt-1">
                {period === 'daily' ? (report.missedHoursCount ?? 0) : `${report.consistencyPct ?? 0}%`}
              </div>
              <div className="text-xs text-[#58635A] dark:text-[#9AA39C] mt-0.5 tabular-nums">
                {period === 'daily'
                  ? 'Never auto-filled'
                  : `${report.activeDaysCount ?? 0} active day(s)`}
              </div>
            </SurfaceCard>
            <SurfaceCard className="p-5">
              <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">Most Active Learning</div>
              <div className="text-lg font-bold font-display mt-1.5 truncate">
                {report.mostActiveLearningCategory || 'No learning logged'}
              </div>
            </SurfaceCard>
          </div>

          {/* 5 Category Totals Chart */}
          <SurfaceCard className="p-5 space-y-3 min-w-0">
            <div className="text-base font-semibold">Time Spent by Category</div>
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.categoryTotals} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="category" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(val) => [`${val} min`, 'Recorded']} />
                  <Bar dataKey="minutes" radius={[6, 6, 0, 0]}>
                    {report.categoryTotals.map((ct) => (
                      <Cell key={ct.category} fill={(CATEGORY_META[ct.category] || CATEGORY_META.Others).color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-sm">
              {report.categoryTotals.map((ct) => (
                <div
                  key={ct.category}
                  className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3"
                >
                  <div className="text-xs font-semibold truncate">{ct.category}</div>
                  <div className="font-mono text-base font-bold tabular-nums mt-0.5">
                    {formatMinutes(ct.minutes)}
                  </div>
                  <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                    {ct.percentage}% · {ct.entryCount} log(s)
                  </div>
                </div>
              ))}
            </div>
          </SurfaceCard>

          {/* Daily Comparison / Monthly Trend Chart */}
          {period !== 'daily' && (
            <SurfaceCard className="p-5 space-y-3 min-w-0">
              <div className="text-base font-semibold">
                {period === 'weekly' ? 'Daily Comparison (Minutes)' : 'Monthly Category Trend (Minutes)'}
              </div>
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.dailySeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {ACTIVITY_CATEGORIES.map((cat) => (
                      <Bar
                        key={cat}
                        dataKey={cat}
                        stackId="a"
                        fill={CATEGORY_META[cat].color}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfaceCard>
          )}

          {/* Progress by Learning Goal */}
          <SurfaceCard className="p-5 space-y-3 overflow-x-auto">
            <div className="text-base font-semibold">Progress by Learning Goal (4 Learning Categories)</div>
            <table className="w-full text-left border-collapse text-sm min-w-[520px]">
              <thead>
                <tr className="border-b border-[#EAEEE9] dark:border-[#202621] text-[#58635A] dark:text-[#9AA39C]">
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Goal</th>
                  <th className="py-2 pr-4">Recorded</th>
                  <th className="py-2 pr-4">Verified Concepts</th>
                  <th className="py-2">Progress</th>
                </tr>
              </thead>
              <tbody>
                {report.goalProgress.map((gp) => (
                  <tr key={gp.category} className="border-b border-[#F1F4F0] dark:border-[#1B201C] last:border-0">
                    <td className="py-2.5 pr-4 font-semibold">{gp.category}</td>
                    <td className="py-2.5 pr-4">{gp.title}</td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">{formatMinutes(gp.recordedMinutes)}</td>
                    <td className="py-2.5 pr-4 tabular-nums">
                      {gp.completedConcepts}/{gp.totalConcepts}
                    </td>
                    <td className="py-2.5 font-mono font-semibold tabular-nums text-[#4B8200] dark:text-[#B9FF62]">
                      {gp.progressPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </SurfaceCard>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {period === 'daily' && (
              <SurfaceCard className="p-5 space-y-2.5">
                <div className="text-base font-semibold">
                  Missed / Pending Hours ({report.missedHourLabels.length})
                </div>
                {report.missedHourLabels.length === 0 ? (
                  <p className="text-sm text-[#58635A] dark:text-[#9AA39C]">No pending elapsed hours for this date.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {report.missedHourLabels.map((lbl) => (
                      <span
                        key={lbl}
                        className="px-2.5 py-1 rounded-lg bg-[#FF7A3D]/15 text-[#A83C09] dark:text-[#FF9D70] text-xs font-mono font-semibold"
                      >
                        {lbl}
                      </span>
                    ))}
                  </div>
                )}
              </SurfaceCard>
            )}

            <SurfaceCard className="p-5 space-y-2.5">
              <div className="text-base font-semibold">Learning Notes ({report.learningNotes.length})</div>
              {report.learningNotes.length === 0 ? (
                <p className="text-sm text-[#58635A] dark:text-[#9AA39C]">No learning descriptions recorded in this range.</p>
              ) : (
                <ul className="space-y-2 text-sm max-h-60 overflow-y-auto pr-1">
                  {report.learningNotes.map((n, i) => (
                    <li key={i} className="border-b border-[#F1F4F0] dark:border-[#1B201C] pb-2 last:border-0 last:pb-0">
                      <div className="font-semibold text-xs">
                        {n.date} · {n.title}
                      </div>
                      <div className="text-xs text-[#4D584F] dark:text-[#B4BEB6] mt-0.5 leading-relaxed">
                        {n.detail}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            {period !== 'daily' && (
              <SurfaceCard className="p-5 space-y-2.5">
                <div className="text-base font-semibold">
                  Unfinished Concepts ({report.unfinishedConcepts.length})
                </div>
                {report.unfinishedConcepts.length === 0 ? (
                  <p className="text-sm text-[#58635A] dark:text-[#9AA39C]">All roadmap concepts verified.</p>
                ) : (
                  <ul className="space-y-2 text-sm max-h-60 overflow-y-auto pr-1">
                    {report.unfinishedConcepts.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{c.title}</div>
                          <div className="text-[#58635A] dark:text-[#9AA39C] truncate">
                            {c.goalTitle} · {c.status}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums shrink-0">{formatMinutes(c.actualMinutes)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </SurfaceCard>
            )}
          </div>
        </>
      )}
    </div>
  );
}
