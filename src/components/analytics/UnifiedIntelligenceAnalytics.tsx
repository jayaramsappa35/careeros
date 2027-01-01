import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BookOpen, Briefcase, Code2, RefreshCw } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { UnifiedAnalyticsPayload } from '../../types/devIntelligence.ts';
import {
  ErrorBanner,
  inputClass,
  SecondaryButton,
  SkeletonRows,
  SurfaceCard,
  todayIso,
} from '../ui/Primitives.tsx';

type RangePeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'custom';

function subtractDaysIso(endIso: string, days: number): string {
  const d = new Date(`${endIso}T00:00:00`);
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function UnifiedIntelligenceAnalytics({ refreshKey }: { refreshKey: number }) {
  const [period, setPeriod] = useState<RangePeriod>('weekly');
  const [customStart, setCustomStart] = useState(() => subtractDaysIso(todayIso(), 13));
  const [customEnd, setCustomEnd] = useState(() => todayIso());
  const [data, setData] = useState<UnifiedAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({ period });
    if (period === 'custom' && customStart && customEnd) {
      params.set('start', customStart);
      params.set('end', customEnd);
    }

    authFetch(`/api/v1/analytics/unified?${params.toString()}`)
      .then(async (res) => {
        if (res.headers.get('x-careeros-source') === 'local-db') {
          throw new Error('Database unreachable while loading analytics. Reconnect and retry.');
        }
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Failed to load unified intelligence analytics.');
        return json as UnifiedAnalyticsPayload;
      })
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load unified analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [period, customStart, customEnd, refreshKey, retryKey]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Learning · Development · Career Intelligence</h2>
          <p className="text-xs text-[#647066] dark:text-[#8E9890]">
            Three distinct tracks reported separately — coding hours, learning hours, and career milestones are never blended into misleading scores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25]">
            {(['daily', 'weekly', 'monthly', 'quarterly', 'custom'] as RangePeriod[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition cursor-pointer ${
                  period === p
                    ? 'bg-[#B9FF62] text-[#0B0D0C]'
                    : 'text-[#556157] dark:text-[#9AA39C]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          {period === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                className={`${inputClass} h-9 py-1 text-xs w-[138px]`}
                value={customStart}
                max={customEnd}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="Start date"
              />
              <span className="text-xs text-[#6E7A70]">to</span>
              <input
                type="date"
                className={`${inputClass} h-9 py-1 text-xs w-[138px]`}
                value={customEnd}
                min={customStart}
                max={todayIso()}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="End date"
              />
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <ErrorBanner message={error} onDismiss={() => setError('')} />
          </div>
          <SecondaryButton
            type="button"
            className="min-h-[40px] text-xs shrink-0"
            onClick={() => setRetryKey((k) => k + 1)}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Retry
          </SecondaryButton>
        </div>
      )}

      {loading && !data ? (
        <SkeletonRows count={3} />
      ) : data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Learning Track */}
            <SurfaceCard className="p-5 space-y-4 border-t-2 border-t-[#FF7A3D]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#FF7A3D]" />
                  <h3 className="text-sm font-bold">Learning Track</h3>
                </div>
                <span className="font-mono text-[11px] text-[#6E7A70]">
                  {data.rangeStart} → {data.rangeEnd}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Learning hours</div>
                  <div className="font-mono text-2xl font-semibold tabular-nums">{data.learning.totalHours}h</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Active study days</div>
                  <div className="font-mono text-2xl font-semibold tabular-nums">{data.learning.consistencyDays}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Completed topics</div>
                  <div className="font-mono text-lg font-semibold tabular-nums">{data.learning.completedTopics}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Practised concepts</div>
                  <div className="font-mono text-lg font-semibold tabular-nums">{data.learning.practisedConcepts}</div>
                </div>
              </div>
              {data.learning.categoryBreakdown.length > 0 && (
                <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621] space-y-1.5">
                  {data.learning.categoryBreakdown.slice(0, 5).map((cat) => (
                    <div key={cat.category} className="flex items-center justify-between text-xs">
                      <span className="truncate">{cat.category}</span>
                      <span className="font-mono tabular-nums text-[#6E7A70]">{cat.hours}h</span>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>

            {/* Software Development Track */}
            <SurfaceCard className="p-5 space-y-4 border-t-2 border-t-[#B9FF62]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                  <h3 className="text-sm font-bold">Development Track</h3>
                </div>
                {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#6E7A70]" />}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Coding hours</div>
                  <div className="font-mono text-2xl font-semibold tabular-nums">{data.development.totalCodingHours}h</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Coding days</div>
                  <div className="font-mono text-2xl font-semibold tabular-nums">{data.development.activeCodingDays}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Commits / Files</div>
                  <div className="font-mono text-lg font-semibold tabular-nums">
                    {data.development.commitsCount} / {data.development.filesModifiedCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Features (Impl / Ver)</div>
                  <div className="font-mono text-lg font-semibold tabular-nums">
                    {data.development.featuresImplemented} / {data.development.featuresVerified}
                  </div>
                </div>
              </div>
              <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621] text-xs text-[#6E7A70] flex items-center justify-between">
                <span>{data.development.sessionsCount} auto sessions detected</span>
                <span>{data.development.projectsWorkedOn} active project{data.development.projectsWorkedOn === 1 ? '' : 's'}</span>
              </div>
            </SurfaceCard>

            {/* Career Track */}
            <SurfaceCard className="p-5 space-y-4 border-t-2 border-t-[#6E7B71]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[#58635A] dark:text-[#A4AEA6]" />
                  <h3 className="text-sm font-bold">Career Overview</h3>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Active goals</div>
                  <div className="font-mono text-2xl font-semibold tabular-nums">{data.career.activeGoalsCount}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Concepts applied</div>
                  <div className="font-mono text-2xl font-semibold tabular-nums">{data.career.linkedConceptsApplied}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Portfolio projects</div>
                  <div className="font-mono text-lg font-semibold tabular-nums">
                    {data.career.activeProjectsCount} / {data.career.portfolioProjectsCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E7A70]">Skills applied</div>
                  <div className="font-mono text-lg font-semibold tabular-nums">
                    {data.career.skillsAppliedInProjects} / {data.career.technicalSkillsCount}
                  </div>
                </div>
              </div>
              <p className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621] text-[11px] text-[#6E7A70]">
                Shows concepts and skills linked directly to persisted projects and verified coding evidence.
              </p>
            </SurfaceCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SurfaceCard className="p-5 min-w-0">
              <h3 className="text-sm font-bold mb-1">Daily Coding Hours</h3>
              <p className="text-xs text-[#6E7A70] mb-3">Detected development sessions in selected range</p>
              {data.development.dailyCodingHours.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#6E7A70]">
                  No coding sessions recorded in this date range.
                </div>
              ) : (
                <div className="h-56 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.development.dailyCodingHours} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(130,145,134,0.16)" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={(v: string) => v.slice(5)} tick={{ fontSize: 11, fill: '#88948A' }} axisLine={false} tickLine={false} />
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
                      <Bar dataKey="hours" name="Coding (h)" fill="#B9FF62" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SurfaceCard>

            <SurfaceCard className="p-5 min-w-0">
              <h3 className="text-sm font-bold mb-1">Daily Learning Hours</h3>
              <p className="text-xs text-[#6E7A70] mb-3">Separate from coding sessions for accurate tracking</p>
              {data.learning.dailyLearningHours.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#6E7A70]">
                  No learning sessions recorded in this date range.
                </div>
              ) : (
                <div className="h-56 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.learning.dailyLearningHours} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(130,145,134,0.16)" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={(v: string) => v.slice(5)} tick={{ fontSize: 11, fill: '#88948A' }} axisLine={false} tickLine={false} />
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
                      <Bar dataKey="hours" name="Learning (h)" fill="#FF7A3D" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SurfaceCard>
          </div>

          {data.development.projectProgressTrends.length > 0 && (
            <SurfaceCard className="p-5">
              <h3 className="text-sm font-bold mb-3">Weighted Project Completion Breakdown</h3>
              <div className="space-y-3">
                {data.development.projectProgressTrends.map((proj) => (
                  <div key={proj.projectId} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold">{proj.title}</span>
                      <span className="font-mono tabular-nums text-[#6E7A70]">
                        Overall {proj.overallPct}% · Impl {proj.implementationPct}% · Test {proj.testingPct}% · Verify {proj.verificationPct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                      <div className="h-full rounded-full bg-[#B9FF62] transition-all" style={{ width: `${proj.overallPct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          )}
        </div>
      ) : null}
    </div>
  );
}
