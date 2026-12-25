import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  Settings,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { fetchWithOfflineCache } from '../../lib/syncEngine.ts';
import {
  formatBuildTimestamp,
  formatDurationCompact,
  safeGithubExternalUrl,
  type GithubBuildEvent,
  type GithubBuildStep,
  type GithubSyncStatusResponse,
} from '../../types/githubSync.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

function StatusBadgeIcon({ status, conclusion }: { status: string; conclusion: string }) {
  const outcome = (conclusion || status || '').toLowerCase();
  if (outcome === 'success' || outcome === 'pushed') {
    return <CheckCircle2 className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />;
  }
  if (outcome === 'failure' || outcome === 'timed_out' || outcome === 'cancelled') {
    return <XCircle className="w-4 h-4 text-[#C24A10] dark:text-[#FF7A3D] shrink-0" />;
  }
  if (outcome === 'in_progress' || outcome === 'queued' || outcome === 'requested') {
    return <Loader2 className="w-4 h-4 text-[#D15115] dark:text-[#FF9D70] animate-spin shrink-0" />;
  }
  return <Clock className="w-4 h-4 text-[#647066] dark:text-[#8E9890] shrink-0" />;
}

export function GitHubBuildStatusCard({ refreshKey }: { refreshKey: number }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();

  const [data, setData] = useState<GithubSyncStatusResponse | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [stepsByRunId, setStepsByRunId] = useState<Record<string, GithubBuildStep[]>>({});
  const [loadingLogsFor, setLoadingLogsFor] = useState<string | null>(null);
  const [liveTick, setLiveTick] = useState(0);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetchWithOfflineCache<GithubSyncStatusResponse>(
        userId,
        'github-sync-status',
        '/api/v1/github-sync/status',
      );
      if (res.data?.config) {
        setData(res.data);
      }
    } catch {
      // ignore offline misses
    }
  }, [userId]);

  useEffect(() => {
    const onUpdated = () => setLiveTick((t) => t + 1);
    window.addEventListener('careeros-github-sync-updated', onUpdated);
    return () => window.removeEventListener('careeros-github-sync-updated', onUpdated);
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus, refreshKey, liveTick]);

  const handleSyncNow = useCallback(async (silent = false) => {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      const res = await authFetch('/api/v1/github-sync/sync', { method: 'POST' });
      const body = (await res.json().catch(() => ({}))) as GithubSyncStatusResponse;
      if (res.ok && body.config) {
        setData(body);
        if (!silent) {
          if (body.syncWarning || body.config.lastError) {
            toast.info(body.syncWarning || body.config.lastError);
          } else {
            toast.success('GitHub status synced');
          }
        }
      }
    } catch {
      if (!silent) toast.error('Could not reach GitHub sync.');
    } finally {
      setSyncing(false);
    }
  }, [toast]);

  // Automatic background polling while Dashboard is open
  useEffect(() => {
    const cfg = data?.config;
    if (!cfg?.autoSyncEnabled || !cfg.repoOwner || !cfg.repoName) return;
    const intervalMs = Math.max(1, cfg.pollIntervalMinutes || 5) * 60 * 1000;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        handleSyncNow(true);
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [data?.config?.autoSyncEnabled, data?.config?.pollIntervalMinutes, data?.config?.repoOwner, data?.config?.repoName, handleSyncNow]);

  const toggleEventLogs = async (ev: GithubBuildEvent) => {
    if (expandedEventId === ev.id) {
      setExpandedEventId(null);
      return;
    }
    setExpandedEventId(ev.id);

    const existingSteps = stepsByRunId[ev.runId] || ev.steps;
    if (ev.runId && (!existingSteps || existingSteps.length === 0) && navigator.onLine) {
      setLoadingLogsFor(ev.id);
      try {
        const res = await authFetch(`/api/v1/github-sync/runs/${encodeURIComponent(ev.runId)}/logs`);
        if (res.ok) {
          const body = (await res.json()) as { steps?: GithubBuildStep[] };
          if (Array.isArray(body.steps)) {
            setStepsByRunId((prev) => ({ ...prev, [ev.runId]: body.steps! }));
          }
        }
      } catch {
        // non-blocking
      } finally {
        setLoadingLogsFor(null);
      }
    }
  };

  if (!data) {
    return (
      <SurfaceCard className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <GitBranch className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
          <div className="text-sm text-[#4D584F] dark:text-[#A4AEA6] truncate">
            <strong className="text-[#101411] dark:text-[#F4F6F4]">GitHub Sync &amp; Build Logs:</strong>{' '}
            Connect your repo in Settings to watch commits and Android APK builds here.
          </div>
        </div>
        <Link
          to="/settings#github-sync"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-xs font-semibold text-[#2F5700] dark:text-[#B9FF62] hover:border-[#B9FF62] transition whitespace-nowrap shrink-0"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Configure GitHub Sync</span>
        </Link>
      </SurfaceCard>
    );
  }

  const config = data.config;
  const events = Array.isArray(data.events) ? data.events : [];
  const isConfigured = Boolean(config.repoOwner && config.repoName);

  if (!isConfigured && events.length === 0) {
    return (
      <SurfaceCard className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <GitBranch className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
          <div className="text-sm text-[#4D584F] dark:text-[#A4AEA6] truncate">
            <strong className="text-[#101411] dark:text-[#F4F6F4]">GitHub Sync &amp; Build Logs:</strong>{' '}
            Connect your repo in Settings to watch commits and Android APK builds here.
          </div>
        </div>
        <Link
          to="/settings#github-sync"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-xs font-semibold text-[#2F5700] dark:text-[#B9FF62] hover:border-[#B9FF62] transition whitespace-nowrap shrink-0"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Configure GitHub Sync</span>
        </Link>
      </SurfaceCard>
    );
  }

  const safeCommitUrl = safeGithubExternalUrl(config.lastCommitUrl);
  const safeBuildUrl = safeGithubExternalUrl(config.lastBuildUrl);

  return (
    <SurfaceCard className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <GitBranch className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
            <h2 className="text-base font-bold font-display">
              GitHub Sync &amp; Recent Build Logs
            </h2>
            {isConfigured && (
              <span className="text-xs font-mono text-[#58635A] dark:text-[#9AA39C]">
                {config.repoOwner}/{config.repoName} @ {config.branch}
              </span>
            )}
          </div>
          <div className="text-xs text-[#647066] dark:text-[#8E9890] tabular-nums">
            {config.autoSyncEnabled
              ? `Auto-sync every ${config.pollIntervalMinutes}m`
              : 'Manual & webhook sync'}
            {config.lastSyncedAt ? ` · Last synced ${formatBuildTimestamp(config.lastSyncedAt)}` : ''}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isConfigured && (
            <button
              type="button"
              onClick={() => handleSyncNow(false)}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-xs font-semibold hover:border-[#B9FF62] transition whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing…' : 'Sync'}</span>
            </button>
          )}
          <Link
            to="/settings#github-sync"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-xs font-semibold text-[#2F5700] dark:text-[#B9FF62] hover:border-[#B9FF62] transition whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </Link>
        </div>
      </div>

      {/* Latest Commit & Overall Build Banner */}
      {(config.lastCommitSha || config.lastBuildStatus) && (
        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 min-w-0">
            <GitCommitHorizontal className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold text-[#101411] dark:text-[#F4F6F4] flex flex-wrap items-center gap-2">
                <span className="font-mono">{config.lastCommitSha ? config.lastCommitSha.slice(0, 7) : '—'}</span>
                <span className="truncate">{config.lastCommitMessage || 'No commit message'}</span>
              </div>
              <div className="text-[#58635A] dark:text-[#9AA39C]">
                {config.lastCommitAuthor ? `by ${config.lastCommitAuthor}` : 'Author unknown'}
                {config.lastCommitAt ? ` · ${formatBuildTimestamp(config.lastCommitAt)}` : ''}
                {config.lastBuildName ? ` · Build: ${config.lastBuildName} (${config.lastBuildStatus || 'pending'})` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {safeCommitUrl && (
              <a
                href={safeCommitUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline whitespace-nowrap"
              >
                <span>Commit</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {safeBuildUrl && (
              <a
                href={safeBuildUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline whitespace-nowrap"
              >
                <span>Artifacts</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {config.lastError && (
        <div className="rounded-xl bg-[#FF7A3D]/10 border border-[#FF7A3D]/35 px-3.5 py-2.5 text-xs text-[#C24A10] dark:text-[#FF9D70]">
          {config.lastError}
        </div>
      )}

      {/* Recent Build Logs Stream */}
      {events.length === 0 ? (
        <p className="text-xs text-[#647066] dark:text-[#8E9890] py-2">
          No build events recorded yet. Click Sync or push a commit to GitHub to view build logs.
        </p>
      ) : (
        <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621] border border-[#EAEEE9] dark:border-[#202621] rounded-xl overflow-hidden">
          {events.slice(0, 5).map((ev) => {
            const expanded = expandedEventId === ev.id;
            const steps = (ev.runId && stepsByRunId[ev.runId]) || ev.steps || [];
            const outcome = ev.conclusion || ev.status || 'completed';
            const duration = formatDurationCompact(ev.durationSeconds);
            const safeEvUrl = safeGithubExternalUrl(ev.htmlUrl);

            return (
              <div key={ev.id} className="bg-white dark:bg-[#141715]">
                <button
                  type="button"
                  onClick={() => toggleEventLogs(ev)}
                  className="w-full px-3.5 py-3 min-h-[48px] flex items-center justify-between gap-3 text-left hover:bg-[#F7F9F6] dark:hover:bg-[#191D1A] transition cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StatusBadgeIcon status={ev.status} conclusion={ev.conclusion} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#101411] dark:text-[#F4F6F4] truncate">
                        {ev.workflowName || ev.eventType}
                        {ev.runNumber ? ` #${ev.runNumber}` : ''}
                      </div>
                      <div className="text-xs text-[#58635A] dark:text-[#9AA39C] truncate">
                        {ev.commitSha ? `${ev.commitSha.slice(0, 7)} · ` : ''}
                        {ev.commitMessage || ev.branch || ev.repoFullName}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 text-xs tabular-nums text-[#58635A] dark:text-[#9AA39C]">
                    <span className="hidden sm:inline capitalize">{ev.source}</span>
                    {duration && <span>{duration}</span>}
                    <span className="font-semibold text-[#101411] dark:text-[#F4F6F4] capitalize">
                      {outcome}
                    </span>
                    {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </div>
                </button>

                {expanded && (
                  <div className="px-4 py-3 bg-[#F6F8F5] dark:bg-[#0E110F] border-t border-[#EAEEE9] dark:border-[#202621] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#58635A] dark:text-[#9AA39C]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#101411] dark:text-[#F4F6F4]">
                        <Terminal className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
                        <span>Build Steps Log ({formatBuildTimestamp(ev.createdAt)})</span>
                      </span>
                      {safeEvUrl && (
                        <a
                          href={safeEvUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline"
                        >
                          <span>Open on GitHub</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    {loadingLogsFor === ev.id ? (
                      <div className="flex items-center gap-2 text-xs text-[#647066] py-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Fetching step logs from GitHub Actions…</span>
                      </div>
                    ) : steps.length === 0 ? (
                      <p className="text-xs text-[#647066] dark:text-[#8E9890]">
                        No granular workflow steps recorded for this {ev.eventType} event.
                      </p>
                    ) : (
                      <div className="space-y-1 font-mono text-xs">
                        {steps.map((step, idx) => (
                          <div
                            key={`${ev.id}-step-${idx}`}
                            className="flex items-center justify-between gap-3 py-1 px-2 rounded-lg bg-white dark:bg-[#141715] border border-[#EAEEE9] dark:border-[#202621]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <StatusBadgeIcon status={step.status} conclusion={step.conclusion} />
                              <span className="truncate text-[#101411] dark:text-[#E7ECE8]">
                                {step.number}. {step.name}
                              </span>
                            </div>
                            <span className="text-[#647066] dark:text-[#8E9890] shrink-0 tabular-nums">
                              {formatDurationCompact(step.durationSeconds) || step.conclusion || step.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </SurfaceCard>
  );
}
