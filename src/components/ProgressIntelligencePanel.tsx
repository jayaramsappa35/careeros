import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ArrowRight, CheckCircle2, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchWithOfflineCache } from '../lib/syncEngine.ts';
import type { ProgressIntelligenceData } from '../types/career.ts';
import { SurfaceCard } from './ui/Primitives.tsx';

export function ProgressIntelligencePanel({ refreshKey }: { refreshKey: number }) {
  const { user } = useAuth();
  const userId = user?.uid || '';
  const [period, setPeriod] = useState<'hourly' | 'daily' | 'weekly' | 'monthly'>('daily');
  const [data, setData] = useState<ProgressIntelligenceData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    fetchWithOfflineCache<ProgressIntelligenceData>(
      userId,
      `intelligence:${period}`,
      `/api/v1/progress-intelligence?period=${period}`,
    )
      .then((res) => {
        if (!active) return;
        const raw = res.data;
        if (raw) {
          setData({
            ...raw,
            totals: {
              actualMinutes: raw.totals?.actualMinutes ?? 0,
              estimatedMinutes: raw.totals?.estimatedMinutes ?? 0,
              varianceMinutes: raw.totals?.varianceMinutes ?? 0,
              completedCheckIns: raw.totals?.completedCheckIns ?? 0,
              missedCheckIns: raw.totals?.missedCheckIns ?? 0,
              incompleteActivities: raw.totals?.incompleteActivities ?? 0,
              completedActivities: raw.totals?.completedActivities ?? 0,
              overdueMilestones: raw.totals?.overdueMilestones ?? 0,
              missingEvidenceCount: raw.totals?.missingEvidenceCount ?? 0,
            },
            series: Array.isArray(raw.series) ? raw.series : [],
            recommendations: Array.isArray(raw.recommendations) ? raw.recommendations : [],
            incompleteItems: Array.isArray(raw.incompleteItems) ? raw.incompleteItems : [],
            overdueMilestones: Array.isArray(raw.overdueMilestones) ? raw.overdueMilestones : [],
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId, period, refreshKey]);

  return (
    <div className="space-y-4 mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Progress Intelligence</h2>
          <p className="text-xs text-[#6E7A70]">
            Actual vs estimated duration, missed check-ins, open tasks, and overdue milestones from real records.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25]">
          {(['hourly', 'daily', 'weekly', 'monthly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition cursor-pointer ${
                period === p
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'text-[#556157] dark:text-[#9AA39C]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {loading && !data ? (
        <SurfaceCard className="p-6 text-center text-xs text-[#6E7A70]">
          Computing progress intelligence…
        </SurfaceCard>
      ) : data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SurfaceCard className="p-4">
              <div className="text-xs text-[#6E7A70]">Actual vs Estimated</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums">
                {data.totals.actualMinutes}m / {data.totals.estimatedMinutes || 0}m
              </div>
              <div className="text-[11px] text-[#6E7A70] tabular-nums">
                {data.totals.estimatedMinutes > 0
                  ? `${data.totals.varianceMinutes >= 0 ? '+' : ''}${data.totals.varianceMinutes}m variance`
                  : 'Add estimates to compare'}
              </div>
            </SurfaceCard>
            <SurfaceCard className="p-4">
              <div className="text-xs text-[#6E7A70]">Check-Ins</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums">
                {data.totals.completedCheckIns}
              </div>
              <div className="text-[11px] text-[#D15115] dark:text-[#FF7A3D] tabular-nums">
                {data.totals.missedCheckIns} missed today
              </div>
            </SurfaceCard>
            <SurfaceCard className="p-4">
              <div className="text-xs text-[#6E7A70]">Incomplete Activities</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums">
                {data.totals.incompleteActivities}
              </div>
              <div className="text-[11px] text-[#6E7A70] tabular-nums">
                {data.totals.completedActivities} completed in range
              </div>
            </SurfaceCard>
            <SurfaceCard className="p-4">
              <div className="text-xs text-[#6E7A70]">Overdue & Evidence</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#D15115] dark:text-[#FF7A3D]">
                {data.totals.overdueMilestones} / {data.totals.missingEvidenceCount}
              </div>
              <div className="text-[11px] text-[#6E7A70]">
                milestones / missing proof
              </div>
            </SurfaceCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <SurfaceCard className="p-5 lg:col-span-2 min-w-0">
              <h3 className="text-sm font-semibold mb-1">Actual vs Estimated Minutes</h3>
              <p className="text-xs text-[#6E7A70] mb-4">
                Neon lime = actual logged duration, orange = estimated duration
              </p>
              <div className="h-60 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.series} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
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
                    <Bar dataKey="actualMinutes" name="Actual (min)" fill="#B9FF62" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="estimatedMinutes" name="Estimated (min)" fill="#FF7A3D" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-3">
              <h3 className="text-sm font-semibold">Recommendations</h3>
              {data.recommendations.length === 0 ? (
                <div className="text-xs text-[#6E7A70] flex items-center gap-2 py-4">
                  <CheckCircle2 className="w-4 h-4 text-[#B9FF62] shrink-0" />
                  <span>Log activities or check-ins to surface personalized next steps from real data.</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.recommendations.map((rec) => (
                    <Link
                      key={rec.id}
                      to={rec.route}
                      className="block rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3 hover:border-[#B9FF62]/50 transition"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span>{rec.title}</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[#6E7A70]" />
                      </div>
                      <p className="mt-1 text-[11px] text-[#6E7A70]">{rec.reason}</p>
                    </Link>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>

          {(data.incompleteItems.length > 0 || data.overdueMilestones.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.incompleteItems.length > 0 && (
                <SurfaceCard className="p-5 space-y-2.5">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#FF7A3D]" /> Open Activities ({data.incompleteItems.length})
                  </h3>
                  {data.incompleteItems.slice(0, 6).map((item) => (
                    <Link
                      key={item.id}
                      to={item.route}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-[#EAEEE9] dark:border-[#202621] last:border-0"
                    >
                      <span className="truncate font-medium">{item.title}</span>
                      <span className="text-[#6E7A70] tabular-nums shrink-0 ml-2">{item.status}</span>
                    </Link>
                  ))}
                </SurfaceCard>
              )}

              {data.overdueMilestones.length > 0 && (
                <SurfaceCard className="p-5 space-y-2.5">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-[#FF7A3D]" /> Overdue Milestones ({data.overdueMilestones.length})
                  </h3>
                  {data.overdueMilestones.slice(0, 6).map((item) => (
                    <Link
                      key={item.id}
                      to={item.route}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-[#EAEEE9] dark:border-[#202621] last:border-0"
                    >
                      <span className="truncate font-medium">{item.title}</span>
                      <span className="text-[#D15115] dark:text-[#FF7A3D] tabular-nums shrink-0 ml-2">{item.dueDate}</span>
                    </Link>
                  ))}
                </SurfaceCard>
              )}
            </div>
          )}
        </div>
      ) : (
        <SurfaceCard className="p-6 text-center text-xs text-[#6E7A70]">
          Progress intelligence will appear here once your records load.
        </SurfaceCard>
      )}
    </div>
  );
}
