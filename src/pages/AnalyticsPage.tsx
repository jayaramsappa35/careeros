import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchWithOfflineCache } from '../lib/syncEngine.ts';
import {
  EmptyState,
  ErrorBanner,
  OfflineNotice,
  PageHeader,
  SkeletonRows,
  SurfaceCard,
} from '../components/ui/Primitives.tsx';
import { ProgressIntelligencePanel } from '../components/ProgressIntelligencePanel.tsx';
import { SkillProficiencyPanel } from '../components/analytics/SkillProficiencyPanel.tsx';
import { UnifiedIntelligenceAnalytics } from '../components/analytics/UnifiedIntelligenceAnalytics.tsx';

interface AnalyticsPayload {
  period: string;
  cutoffDate: string;
  summary: {
    totalHours: number;
    activityHours: number;
    learningHours: number;
    commHours: number;
    activitiesLogged: number;
    studySessionsLogged: number;
    commSessionsLogged: number;
    achievementsEarned: number;
    applicationsSubmitted: number;
    avgCommConfidence: number;
    activeProjects: number;
    completedProjects: number;
  };
  series: { label: string; activityHours: number; learningHours: number; commHours: number }[];
  categories: { name: string; hours: number; minutes: number }[];
  skillStages: { stage: string; count: number }[];
}

export function AnalyticsPage({ refreshKey, embedded = false }: { refreshKey: number; embedded?: boolean }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const [period, setPeriod] = useState<'weekly' | 'monthly' | 'quarterly' | 'annual'>('weekly');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchWithOfflineCache<AnalyticsPayload>(
      userId,
      `analytics:${period}`,
      `/api/v1/analytics?period=${period}`,
    )
      .then((res) => {
        if (!active) return;
        const raw = res.data;
        if (raw) {
          setData({
            period: raw.period || period,
            cutoffDate: raw.cutoffDate || '',
            summary: {
              totalHours: raw.summary?.totalHours ?? 0,
              activityHours: raw.summary?.activityHours ?? 0,
              learningHours: raw.summary?.learningHours ?? 0,
              commHours: raw.summary?.commHours ?? 0,
              activitiesLogged: raw.summary?.activitiesLogged ?? 0,
              studySessionsLogged: raw.summary?.studySessionsLogged ?? 0,
              commSessionsLogged: raw.summary?.commSessionsLogged ?? 0,
              achievementsEarned: raw.summary?.achievementsEarned ?? 0,
              applicationsSubmitted: raw.summary?.applicationsSubmitted ?? 0,
              avgCommConfidence: raw.summary?.avgCommConfidence ?? 0,
              activeProjects: raw.summary?.activeProjects ?? 0,
              completedProjects: raw.summary?.completedProjects ?? 0,
            },
            series: Array.isArray(raw.series) ? raw.series : [],
            categories: Array.isArray(raw.categories) ? raw.categories : [],
            skillStages: Array.isArray(raw.skillStages) ? raw.skillStages : [],
          });
        }
        setFromCache(res.fromCache);
        setCachedAt(res.cachedAt);
        setError('');
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'Failed to load analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period, refreshKey, userId]);

  return (
    <div className="space-y-5">
      {!embedded ? (
        <PageHeader
          title="Insights & Analytics"
          subtitle="Real-time weekly, monthly, quarterly, and annual reports calculated from persisted records."
          action={
            <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25]">
              {(['weekly', 'monthly', 'quarterly', 'annual'] as const).map((p) => (
                <button
                  key={p}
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
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#58635A] dark:text-[#96A198]">
            Category &amp; goal time distribution across weekly, monthly, quarterly, and annual windows.
          </p>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25]">
            {(['weekly', 'monthly', 'quarterly', 'annual'] as const).map((p) => (
              <button
                key={p}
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
      )}

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {loading && !data ? (
        <SkeletonRows count={4} />
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              { label: 'Total hours', value: `${data.summary.totalHours}h`, sub: `Since ${data.cutoffDate}` },
              { label: 'Learning hours', value: `${data.summary.learningHours}h`, sub: `${data.summary.studySessionsLogged} sessions` },
              { label: 'Achievements', value: `${data.summary.achievementsEarned}`, sub: 'Distinct from activities' },
              { label: 'Applications', value: `${data.summary.applicationsSubmitted}`, sub: `${data.summary.completedProjects} completed projects` },
            ].map((stat) => (
              <SurfaceCard key={stat.label} className="p-5">
                <div className="text-xs text-[#647066] dark:text-[#8E9890]">{stat.label}</div>
                <div className="mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums">{stat.value}</div>
                <div className="mt-1.5 text-xs text-[#6E7A70]">{stat.sub}</div>
              </SurfaceCard>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <SurfaceCard className="p-5 lg:col-span-2 min-w-0">
              <h2 className="text-base font-semibold mb-1">Hours Trend</h2>
              <p className="text-xs text-[#6E7A70] mb-4">Activities (lime), learning (orange), communication (graphite)</p>
              {data.series.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="No records in this timeframe"
                  description="Switch to a longer window or log activities and study sessions to generate charts."
                />
              ) : (
                <div className="h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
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
                      <Bar dataKey="activityHours" name="Activities (h)" stackId="t" fill="#B9FF62" />
                      <Bar dataKey="learningHours" name="Learning (h)" stackId="t" fill="#FF7A3D" />
                      <Bar dataKey="commHours" name="Communication (h)" stackId="t" fill="#6E7B71" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SurfaceCard>

            <div className="space-y-4">
              <SurfaceCard className="p-5">
                <h2 className="text-base font-semibold mb-3">By Activity Category</h2>
                {data.categories.length === 0 ? (
                  <p className="text-sm text-[#6E7A70]">No categorized activity hours in this period.</p>
                ) : (
                  <div className="space-y-3">
                    {data.categories.map((c) => (
                      <div key={c.name} className="flex items-center justify-between text-sm">
                        <span>{c.name}</span>
                        <span className="font-mono text-xs tabular-nums text-[#6E7A70]">{c.hours}h</span>
                      </div>
                    ))}
                  </div>
                )}
              </SurfaceCard>

              <SurfaceCard className="p-5">
                <h2 className="text-base font-semibold mb-3">Skills by Stage</h2>
                {data.skillStages.length === 0 ? (
                  <p className="text-sm text-[#6E7A70]">Add skills to see competency stage distribution.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.skillStages.map((s) => (
                      <div key={s.stage} className="flex items-center justify-between text-sm">
                        <span>{s.stage}</span>
                        <span className="font-mono text-xs tabular-nums text-[#4B8200] dark:text-[#B9FF62]">{s.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </SurfaceCard>
            </div>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={BarChart3}
          title="Analytics unavailable"
          description="No analytics data could be loaded yet. Log activities or study sessions and refresh."
        />
      )}

      <UnifiedIntelligenceAnalytics refreshKey={refreshKey} />
      <SkillProficiencyPanel refreshKey={refreshKey} />
      <ProgressIntelligencePanel refreshKey={refreshKey} />
    </div>
  );
}
