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
  Briefcase,
  Cpu,
  Flame,
  FolderKanban,
  MessageSquare,
  Sparkles,
  Target,
  Users,
  Vault,
  FileText,
  Clock,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { DashboardData } from '../types/career.ts';
import {
  EmptyState,
  ErrorBanner,
  formatShortDate,
  PageHeader,
  SkeletonRows,
  SurfaceCard,
} from '../components/ui/Primitives.tsx';
import { MonthlyConsistencyHeatmap } from '../components/dashboard/MonthlyConsistencyHeatmap.tsx';
import { ProductivityTrendChart } from '../components/dashboard/ProductivityTrendChart.tsx';

export function DashboardPage({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    authFetch('/api/v1/dashboard')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load dashboard metrics.');
        return res.json();
      })
      .then((json: DashboardData) => {
        if (active) {
          setData(json);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const weeklyGoalPct = data?.kpis.weeklyGoalHours
    ? Math.min(100, Math.round((data.kpis.weeklyHours / data.kpis.weeklyGoalHours) * 100))
    : 0;

  const hasChartData = data?.weeklyChart.some(
    (d) => d.activityMinutes > 0 || d.learningMinutes > 0 || d.commMinutes > 0,
  );

  return (
    <div>
      <PageHeader
        title="Career Overview"
        subtitle="Every metric below is derived strictly from your persisted CareerOS records."
        action={
          <Link
            to="/ai-assistant"
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-sm font-medium hover:border-[#B9FF62] transition whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>AI Summary</span>
          </Link>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {loading && !data ? (
        <SkeletonRows count={5} />
      ) : data ? (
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

          {/* Mobile Quick Module Hub */}
          <div className="lg:hidden grid grid-cols-4 gap-2">
            {[
              { to: '/activities', label: 'Daily Log', icon: Activity },
              { to: '/skills', label: 'Skills', icon: Cpu },
              { to: '/achievements', label: 'Awards', icon: Award },
              { to: '/opportunities', label: 'Jobs', icon: Briefcase },
              { to: '/communication', label: 'Speaking', icon: MessageSquare },
              { to: '/networking', label: 'Network', icon: Users },
              { to: '/knowledge', label: 'Vault', icon: Vault },
              { to: '/resumes', label: 'Resumes', icon: FileText },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <Link
                  key={m.to}
                  to={m.to}
                  className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] text-[11px] font-medium min-h-[68px]"
                >
                  <Icon className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                  <span className="truncate">{m.label}</span>
                </Link>
              );
            })}
          </div>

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
                  to="/analytics"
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
                <Link to="/activities" className="text-xs text-[#3E6E00] dark:text-[#B9FF62]">Journal</Link>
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
