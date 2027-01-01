import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Code2, FolderKanban, GitCommitHorizontal, RefreshCw } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { ProgressBreakdownDTO } from '../../types/devIntelligence.ts';
import { SecondaryButton, SurfaceCard } from '../ui/Primitives.tsx';

interface SummaryProjectItem {
  projectId: string;
  title: string;
  status: string;
  progress: ProgressBreakdownDTO;
  workspaceConnected: boolean;
  isPaused: boolean;
}

interface DevActivitySummary {
  todayCodingMinutes: number;
  todayCommits: number;
  todayFilesTouched: number;
}

export function DevIntelligenceHomeStrip({ refreshKey }: { refreshKey: number }) {
  const [projects, setProjects] = useState<SummaryProjectItem[]>([]);
  const [activity, setActivity] = useState<DevActivitySummary>({
    todayCodingMinutes: 0,
    todayCommits: 0,
    todayFilesTouched: 0,
  });
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.allSettled([
      authFetch('/api/v1/projects/intelligence/summary').then(async (r) => {
        if (r.headers.get('x-careeros-source') === 'local-db') {
          throw new Error('Database unreachable (offline).');
        }
        if (!r.ok) {
          throw new Error(`Project summary failed (${r.status}).`);
        }
        return r.json();
      }),
      authFetch('/api/v1/dev-activity').then(async (r) => {
        if (r.headers.get('x-careeros-source') === 'local-db') {
          throw new Error('Database unreachable (offline).');
        }
        if (!r.ok) {
          throw new Error(`Dev activity failed (${r.status}).`);
        }
        return r.json();
      }),
    ])
      .then(([pRes, aRes]) => {
        if (!active) return;
        const errors: string[] = [];
        if (pRes.status === 'fulfilled' && Array.isArray(pRes.value?.items)) {
          setProjects(pRes.value.items);
        } else if (pRes.status === 'rejected') {
          errors.push(pRes.reason instanceof Error ? pRes.reason.message : 'Could not load project summary.');
        }
        if (aRes.status === 'fulfilled' && aRes.value) {
          setActivity({
            todayCodingMinutes: Number(aRes.value.todayCodingMinutes ?? 0),
            todayCommits: Number(aRes.value.todayCommits ?? 0),
            todayFilesTouched: Number(aRes.value.todayFilesTouched ?? 0),
          });
        } else if (aRes.status === 'rejected') {
          errors.push(aRes.reason instanceof Error ? aRes.reason.message : 'Could not load coding activity.');
        }
        if (errors.length > 0) {
          setError(errors[0]);
        }
      })
      .finally(() => {
        if (active) {
          setLoaded(true);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [refreshKey, retryKey]);

  const activeProjects = projects.filter((p) => p.status === 'Active' || p.status === 'Testing');
  const trackedProjects = projects.filter((p) => p.progress.totalFeatures > 0);
  const avgCompletion =
    trackedProjects.length > 0
      ? Math.round(
          trackedProjects.reduce((acc, p) => acc + p.progress.overallPct, 0) / trackedProjects.length,
        )
      : 0;
  const pendingFeatures = projects.reduce((acc, p) => acc + p.progress.pendingCount, 0);
  const linkedWorkspaces = projects.filter((p) => p.workspaceConnected).length;
  const codingHoursLabel =
    activity.todayCodingMinutes >= 60
      ? `${(activity.todayCodingMinutes / 60).toFixed(1)}h`
      : `${activity.todayCodingMinutes}m`;

  if (!loaded && loading) {
    return (
      <SurfaceCard className="p-4 sm:p-5">
        <div className="h-4 w-56 rounded bg-[#EAEEE9] dark:bg-[#202621] animate-pulse mb-3" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-xl bg-[#F6F8F5] dark:bg-[#101311] animate-pulse" />
          ))}
        </div>
      </SurfaceCard>
    );
  }

  return (
    <SurfaceCard className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Code2 className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
          <h2 className="text-sm font-bold">Software Development Activity (Separate from Learning)</h2>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <Link
            to="/projects"
            className="font-semibold text-[#58635A] dark:text-[#9AA39C] hover:text-[#101411] dark:hover:text-[#F4F6F4] inline-flex items-center gap-0.5"
          >
            Projects <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/dev-activity"
            className="font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline inline-flex items-center gap-0.5"
          >
            Dev Activity <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {error && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FF7A3D]/40 bg-[#FF7A3D]/10 px-3 py-2 text-xs text-[#9C3A0E] dark:text-[#FFB088]">
          <span>Unable to load live database metrics: {error}</span>
          <SecondaryButton
            type="button"
            className="min-h-[30px] py-1 px-2.5 text-xs"
            onClick={() => setRetryKey((k) => k + 1)}
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Retry
          </SecondaryButton>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#F6F8F5] dark:bg-[#101311] p-3">
          <div className="text-[11px] text-[#647066] dark:text-[#8E9890]">Coding today</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">{codingHoursLabel}</div>
          <div className="text-[11px] text-[#6E7A70] tabular-nums">
            {activity.todayFilesTouched} files touched
          </div>
        </div>

        <div className="rounded-xl bg-[#F6F8F5] dark:bg-[#101311] p-3">
          <div className="text-[11px] text-[#647066] dark:text-[#8E9890] flex items-center gap-1">
            <GitCommitHorizontal className="w-3.5 h-3.5" /> Commits today
          </div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">{activity.todayCommits}</div>
          <div className="text-[11px] text-[#6E7A70]">
            {linkedWorkspaces > 0 ? `${linkedWorkspaces} VS Code linked` : 'No VS Code linked yet'}
          </div>
        </div>

        <div className="rounded-xl bg-[#F6F8F5] dark:bg-[#101311] p-3">
          <div className="text-[11px] text-[#647066] dark:text-[#8E9890] flex items-center gap-1">
            <FolderKanban className="w-3.5 h-3.5" /> Active projects
          </div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">{activeProjects.length}</div>
          <div className="text-[11px] text-[#6E7A70] tabular-nums">
            {trackedProjects.length > 0 ? `${avgCompletion}% avg verified progress` : 'Add features to score'}
          </div>
        </div>

        <div className="rounded-xl bg-[#F6F8F5] dark:bg-[#101311] p-3">
          <div className="text-[11px] text-[#647066] dark:text-[#8E9890]">Pending features</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">{pendingFeatures}</div>
          <div className="text-[11px] text-[#6E7A70]">Across all requirements</div>
        </div>
      </div>
    </SurfaceCard>
  );
}
