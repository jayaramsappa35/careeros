import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import type { HeatmapDay } from '../../types/career.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

interface TrendPoint {
  label: string;
  fullLabel: string;
  totalHours: number;
  movingAvg: number;
  activityHours: number;
  learningHours: number;
  commHours: number;
  totalMinutes: number;
  entries: number;
}

function formatAxisDate(iso: string): string {
  const dt = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function CustomTrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: TrendPoint }[];
}) {
  if (!active || !payload?.length) return null;
  const pt = payload[0].payload;
  return (
    <div className="rounded-xl bg-[#141715] border border-[#2A322B] px-3.5 py-2.5 shadow-xl text-xs text-[#F4F6F4] space-y-1.5 tabular-nums">
      <div className="font-semibold text-[#F4F6F4]">{pt.fullLabel}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#B9FF62]">Total</span>
        <span className="font-mono font-semibold">
          {pt.totalHours}h ({pt.totalMinutes}m)
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#FF7A3D]">Rolling avg</span>
        <span className="font-mono">{pt.movingAvg}h</span>
      </div>
      <div className="pt-1 border-t border-[#242A25] space-y-0.5 text-[11px] text-[#A4AEA6]">
        <div className="flex justify-between gap-4">
          <span>Activities</span>
          <span className="font-mono">{pt.activityHours}h</span>
        </div>
        <div className="flex justify-between gap-4">
          <span>Learning</span>
          <span className="font-mono">{pt.learningHours}h</span>
        </div>
        <div className="flex justify-between gap-4">
          <span>Communication</span>
          <span className="font-mono">{pt.commHours}h</span>
        </div>
        <div className="flex justify-between gap-4">
          <span>Records</span>
          <span className="font-mono">{pt.entries}</span>
        </div>
      </div>
    </div>
  );
}

export function ProductivityTrendChart({ days }: { days: HeatmapDay[] }) {
  const [range, setRange] = useState<'30d' | '12w'>('30d');
  const [chartType, setChartType] = useState<'trend' | 'stacked'>('trend');

  const series = useMemo<TrendPoint[]>(() => {
    if (range === '30d') {
      const slice = days.slice(-30);
      return slice.map((d, idx) => {
        const windowStart = Math.max(0, idx - 6);
        const windowSlice = slice.slice(windowStart, idx + 1);
        const avgMins =
          windowSlice.reduce((sum, x) => sum + x.totalMinutes, 0) / Math.max(1, windowSlice.length);
        return {
          label: formatAxisDate(d.date),
          fullLabel: formatAxisDate(d.date),
          totalHours: Number((d.totalMinutes / 60).toFixed(2)),
          movingAvg: Number((avgMins / 60).toFixed(2)),
          activityHours: Number((d.activityMinutes / 60).toFixed(2)),
          learningHours: Number((d.learningMinutes / 60).toFixed(2)),
          commHours: Number((d.commMinutes / 60).toFixed(2)),
          totalMinutes: d.totalMinutes,
          entries: d.count,
        };
      });
    }

    // 12-week weekly buckets
    const slice = days.slice(-84);
    const buckets: HeatmapDay[][] = [];
    for (let i = 0; i < slice.length; i += 7) {
      buckets.push(slice.slice(i, i + 7));
    }
    return buckets.map((week, idx) => {
      const activityMinutes = week.reduce((s, d) => s + d.activityMinutes, 0);
      const learningMinutes = week.reduce((s, d) => s + d.learningMinutes, 0);
      const commMinutes = week.reduce((s, d) => s + d.commMinutes, 0);
      const totalMinutes = activityMinutes + learningMinutes + commMinutes;
      const entries = week.reduce((s, d) => s + d.count, 0);

      const startLabel = week[0] ? formatAxisDate(week[0].date) : `W${idx + 1}`;
      const endLabel = week[week.length - 1] ? formatAxisDate(week[week.length - 1].date) : '';

      const windowStart = Math.max(0, idx - 3);
      const prevWeeks = buckets.slice(windowStart, idx + 1);
      const avgWeekMins =
        prevWeeks.reduce((s, w) => s + w.reduce((ws, d) => ws + d.totalMinutes, 0), 0) /
        Math.max(1, prevWeeks.length);

      return {
        label: startLabel,
        fullLabel: endLabel ? `${startLabel} – ${endLabel}` : startLabel,
        totalHours: Number((totalMinutes / 60).toFixed(1)),
        movingAvg: Number((avgWeekMins / 60).toFixed(1)),
        activityHours: Number((activityMinutes / 60).toFixed(1)),
        learningHours: Number((learningMinutes / 60).toFixed(1)),
        commHours: Number((commMinutes / 60).toFixed(1)),
        totalMinutes,
        entries,
      };
    });
  }, [days, range]);

  const stats = useMemo(() => {
    const totalMinutes = series.reduce((s, pt) => s + pt.totalMinutes, 0);
    const totalHours = Number((totalMinutes / 60).toFixed(1));
    const avgHours = series.length ? Number((totalHours / series.length).toFixed(1)) : 0;
    const peak = series.reduce<TrendPoint | null>(
      (best, pt) => (!best || pt.totalMinutes > best.totalMinutes ? pt : best),
      null,
    );
    const hasData = totalMinutes > 0;
    return { totalHours, avgHours, peak, hasData };
  }, [series]);

  return (
    <SurfaceCard className="p-5 flex flex-col justify-between gap-4 min-w-0">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              Productivity Trend
            </h2>
            <p className="text-xs text-[#647066] dark:text-[#8E9890]">
              {range === '30d'
                ? 'Daily hours logged with 7-day rolling average'
                : 'Weekly hours logged with 4-week rolling average'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-[#F4F6F3] dark:bg-[#0E110F] p-0.5">
              <button
                type="button"
                onClick={() => setRange('30d')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  range === '30d'
                    ? 'bg-[#B9FF62] text-[#0B0D0C]'
                    : 'text-[#556157] dark:text-[#9AA39C]'
                }`}
              >
                30 Days
              </button>
              <button
                type="button"
                onClick={() => setRange('12w')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  range === '12w'
                    ? 'bg-[#B9FF62] text-[#0B0D0C]'
                    : 'text-[#556157] dark:text-[#9AA39C]'
                }`}
              >
                12 Weeks
              </button>
            </div>

            <div className="inline-flex rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-[#F4F6F3] dark:bg-[#0E110F] p-0.5">
              <button
                type="button"
                onClick={() => setChartType('trend')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  chartType === 'trend'
                    ? 'bg-white dark:bg-[#1E241F] text-[#101411] dark:text-[#F4F6F4]'
                    : 'text-[#556157] dark:text-[#9AA39C]'
                }`}
              >
                Area
              </button>
              <button
                type="button"
                onClick={() => setChartType('stacked')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  chartType === 'stacked'
                    ? 'bg-white dark:bg-[#1E241F] text-[#101411] dark:text-[#F4F6F4]'
                    : 'text-[#556157] dark:text-[#9AA39C]'
                }`}
              >
                Split
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 pb-2 border-b border-[#EAEEE9] dark:border-[#202621] tabular-nums">
          <div>
            <div className="text-[11px] text-[#6E7A70]">{range === '30d' ? '30d total' : '12w total'}</div>
            <div className="font-mono text-sm font-semibold">{stats.totalHours}h</div>
          </div>
          <div>
            <div className="text-[11px] text-[#6E7A70]">{range === '30d' ? 'Daily avg' : 'Weekly avg'}</div>
            <div className="font-mono text-sm font-semibold">{stats.avgHours}h</div>
          </div>
          <div>
            <div className="text-[11px] text-[#6E7A70]">{range === '30d' ? 'Peak day' : 'Peak week'}</div>
            <div className="font-mono text-sm font-semibold">
              {stats.peak && stats.peak.totalMinutes > 0 ? `${stats.peak.totalHours}h` : '—'}
            </div>
          </div>
        </div>
      </div>

      {stats.hasData ? (
        <div className="h-64 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="careerosTrendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#B9FF62" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#B9FF62" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(130,145,134,0.16)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#88948A' }}
                axisLine={false}
                tickLine={false}
                minTickGap={22}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#88948A' }}
                axisLine={false}
                tickLine={false}
                unit="h"
              />
              <Tooltip content={<CustomTrendTooltip />} />
              {chartType === 'trend' ? (
                <Area
                  type="monotone"
                  dataKey="totalHours"
                  name="Total (hrs)"
                  stroke="#B9FF62"
                  strokeWidth={2}
                  fill="url(#careerosTrendFill)"
                  activeDot={{ r: 4, fill: '#B9FF62', stroke: '#0B0D0C', strokeWidth: 2 }}
                />
              ) : (
                <>
                  <Bar dataKey="activityHours" name="Activities" stackId="p" fill="#B9FF62" />
                  <Bar dataKey="learningHours" name="Learning" stackId="p" fill="#FF7A3D" />
                  <Bar dataKey="commHours" name="Communication" stackId="p" fill="#6E7B71" radius={[4, 4, 0, 0]} />
                </>
              )}
              <Line
                type="monotone"
                dataKey="movingAvg"
                name="Rolling avg"
                stroke="#FF7A3D"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="h-64 flex flex-col items-center justify-center text-center px-4">
          <p className="text-sm text-[#6E7A70] max-w-xs">
            Log an activity, learning session, or speaking practice to chart your real {range === '30d' ? '30-day' : '12-week'} productivity trend.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#647066] dark:text-[#8A958C]">
        {chartType === 'trend' ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#B9FF62]" /> Total hours
          </span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#B9FF62]" /> Activities
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#FF7A3D]" /> Learning
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#6E7B71]" /> Speaking
            </span>
          </>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-[#FF7A3D]" />{' '}
          {range === '30d' ? '7-day moving avg' : '4-week moving avg'}
        </span>
      </div>
    </SurfaceCard>
  );
}
