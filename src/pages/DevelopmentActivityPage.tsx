import React, { useEffect, useState } from 'react';
import {
  Activity,
  Code2,
  Copy,
  Download,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  KeyRound,
  Laptop,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { authFetch, resetBackendCircuitBreaker } from '../lib/firebase.ts';
import { useSync } from '../context/SyncContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { TRACKER_CATEGORIES } from '../lib/devIntelligenceConstants.ts';
import { SafeMarkdown } from '../components/SafeMarkdown.tsx';
import type {
  DevelopmentEventDTO,
  DevelopmentSessionDTO,
  DevTrackerTokenDTO,
  ProjectDailyReportDTO,
} from '../types/devIntelligence.ts';
import {
  ErrorBanner,
  formatShortDate,
  inputClass,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SkeletonRows,
  SurfaceCard,
} from '../components/ui/Primitives.tsx';

interface DevActivityPayload {
  todayDate: string;
  todayCodingMinutes: number;
  todayCommits: number;
  todayFilesTouched: number;
  workspaces: Array<{
    id: string;
    projectId: string;
    projectTitle: string;
    workspaceName: string;
    primaryLanguage: string;
    trackingEnabled: boolean;
    isPaused: boolean;
    aiCodeConsent: boolean;
    lastSeenAt: string | null;
  }>;
  events: DevelopmentEventDTO[];
  sessions: DevelopmentSessionDTO[];
  dailyReports: ProjectDailyReportDTO[];
}

export function DevelopmentActivityPage() {
  const { toast } = useToast();
  const { syncNow, lastSyncedAt, isOnline } = useSync();
  const [data, setData] = useState<DevActivityPayload | null>(null);
  const [tokens, setTokens] = useState<DevTrackerTokenDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tokenLabel, setTokenLabel] = useState('Laptop / VS Code');
  const [newToken, setNewToken] = useState('');
  const [downloadingWatcher, setDownloadingWatcher] = useState(false);
  const [activeTab, setActiveTab] = useState<'sessions' | 'events' | 'reports' | 'setup'>('sessions');

  const load = async () => {
    setLoading(true);
    resetBackendCircuitBreaker();
    try {
      const [aRes, tRes] = await Promise.all([
        authFetch('/api/v1/dev-activity'),
        authFetch('/api/v1/dev-tracker/tokens'),
      ]);
      if (
        aRes.headers.get('x-careeros-source') === 'local-db' ||
        tRes.headers.get('x-careeros-source') === 'local-db'
      ) {
        throw new Error('Could not reach the live CareerOS database right now. Make sure you are signed in online, then click Retry.');
      }
      const aJson = await aRes.json().catch(() => ({}));
      const tJson = await tRes.json().catch(() => ({}));
      if (!aRes.ok) throw new Error(aJson.error || 'Failed to load development activity.');
      setData(aJson as DevActivityPayload);
      setTokens(Array.isArray(tJson.items) ? tJson.items : []);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load development activity.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const onCrossDevice = () => {
      void load();
    };
    window.addEventListener('careeros-cross-device-sync', onCrossDevice);
    return () => window.removeEventListener('careeros-cross-device-sync', onCrossDevice);
  }, []);

  const createToken = async (e: React.FormEvent) => {
    e.preventDefault();
    resetBackendCircuitBreaker();
    try {
      const res = await authFetch('/api/v1/dev-tracker/tokens', {
        method: 'POST',
        body: JSON.stringify({ label: tokenLabel.trim() || 'VS Code Extension' }),
      });
      if (res.headers.get('x-careeros-source') === 'local-db') {
        toast.error('Database unreachable — token was not created.');
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Could not generate token');
        return;
      }
      setNewToken(json.plaintextToken || '');
      toast.success('Tracker token generated and stored — copy it now');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not generate token');
    }
  };

  const revokeToken = async (id: string) => {
    try {
      const res = await authFetch(`/api/v1/dev-tracker/tokens/${id}`, { method: 'DELETE' });
      if (res.headers.get('x-careeros-source') === 'local-db' || !res.ok) {
        toast.error('Could not revoke token in database');
        return;
      }
      toast.success('Token revoked');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not revoke token');
    }
  };

  const toggleWorkspacePause = async (projectId: string, nextPaused: boolean) => {
    try {
      const res = await authFetch(`/api/v1/projects/${projectId}/workspace-settings`, {
        method: 'PATCH',
        body: JSON.stringify({ isPaused: nextPaused }),
      });
      if (res.headers.get('x-careeros-source') === 'local-db' || !res.ok) {
        toast.error('Could not update workspace status in database');
        return;
      }
      toast.success(nextPaused ? 'Tracking paused' : 'Tracking resumed');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update workspace status');
    }
  };

  const updateSessionCategory = async (sessionId: string, mappedCategory: string) => {
    try {
      const res = await authFetch(`/api/v1/dev-activity/sessions/${sessionId}/category`, {
        method: 'PATCH',
        body: JSON.stringify({ mappedCategory }),
      });
      if (res.headers.get('x-careeros-source') === 'local-db' || !res.ok) {
        toast.error('Could not update category in database');
        return;
      }
      toast.success('Category updated in database (manual learning logs untouched)');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update category');
    }
  };

  const copyText = (val: string, label: string) => {
    navigator.clipboard?.writeText(val).then(() => toast.success(`${label} copied`)).catch(() => {});
  };

  const downloadWatcherScript = async () => {
    setDownloadingWatcher(true);
    try {
      const res = await authFetch('/api/v1/dev-tracker/watcher-script');
      if (!res.ok || res.headers.get('x-careeros-source') === 'local-db') {
        toast.error('Connect to CareerOS server once to download the watcher script.');
        return;
      }
      const text = await res.text();
      const blob = new Blob([text], { type: 'text/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'careeros-watcher.mjs';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Downloaded careeros-watcher.mjs');
    } catch {
      toast.error('Could not download watcher script.');
    } finally {
      setDownloadingWatcher(false);
    }
  };

  const handleSyncAllDevices = async () => {
    await syncNow();
    window.dispatchEvent(new Event('careeros-cross-device-sync'));
    window.dispatchEvent(new Event('careeros-time-tracker-updated'));
    window.dispatchEvent(new Event('careeros-goals-updated'));
    window.dispatchEvent(new Event('careeros-projects-updated'));
    await load();
    toast.success('Synced latest progress for your account across devices');
  };

  return (
    <div className="space-y-6 pb-20">
      <PageHeader
        title="Development Activity"
        subtitle="Automatic VS Code tracking, coding sessions, Git commits, daily project reports, and secure tracker tokens."
        action={
          <SecondaryButton type="button" onClick={load}>
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </SecondaryButton>
        }
      />

      {error && (
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <ErrorBanner message={error} onDismiss={() => setError('')} />
          </div>
          <SecondaryButton type="button" className="min-h-[40px] text-xs shrink-0" onClick={load}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Retry
          </SecondaryButton>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <SurfaceCard className="p-4">
          <div className="text-xs text-[#6E7A70]">Today&apos;s Coding Time</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{data?.todayCodingMinutes ?? 0}m</div>
        </SurfaceCard>
        <SurfaceCard className="p-4">
          <div className="text-xs text-[#6E7A70]">Commits Today</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{data?.todayCommits ?? 0}</div>
        </SurfaceCard>
        <SurfaceCard className="p-4">
          <div className="text-xs text-[#6E7A70]">Files Touched Today</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{data?.todayFilesTouched ?? 0}</div>
        </SurfaceCard>
        <SurfaceCard className="p-4">
          <div className="text-xs text-[#6E7A70]">Connected Workspaces</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{data?.workspaces.length ?? 0}</div>
        </SurfaceCard>
      </div>

      <div className="flex overflow-x-auto no-scrollbar gap-2 border-b border-[#EAEEE9] dark:border-[#202621] pb-3">
        {[
          { id: 'sessions', label: 'Coding Sessions', icon: Code2 },
          { id: 'events', label: 'Live Events', icon: Activity },
          { id: 'reports', label: 'Daily Reports', icon: FileCode2 },
          { id: 'setup', label: 'Laptop, VS Code & Apps', icon: Terminal },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as typeof activeTab)}
              className={`inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition ${
                active ? 'bg-[#B9FF62] text-[#0B0D0C]' : 'text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading && !data ? (
        <SkeletonRows />
      ) : (
        <>
          {activeTab === 'sessions' && (
            <div className="space-y-4">
              {data && data.workspaces.length > 0 && (
                <SurfaceCard className="p-4 space-y-2">
                  <h3 className="text-sm font-semibold">Connected VS Code Workspaces</h3>
                  {data.workspaces.map((w) => (
                    <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2 border-t border-[#EAEEE9] dark:border-[#202621] text-xs">
                      <div>
                        <span className="font-semibold text-sm">{w.projectTitle}</span>
                        <span className="ml-2 text-[#6E7A70]">{w.primaryLanguage || 'General'} · {w.isPaused ? 'Paused' : 'Tracking'}</span>
                      </div>
                      <SecondaryButton
                        type="button"
                        onClick={() => toggleWorkspacePause(w.projectId, !w.isPaused)}
                        className="text-xs min-h-[34px] py-1 px-3"
                      >
                        {w.isPaused ? <><Play className="w-3 h-3" /> Resume</> : <><Pause className="w-3 h-3" /> Pause</>}
                      </SecondaryButton>
                    </div>
                  ))}
                </SurfaceCard>
              )}

              <SurfaceCard className="p-4 space-y-3">
                <h3 className="text-sm font-semibold">Auto-Detected Coding Sessions</h3>
                <p className="text-xs text-[#6E7A70]">Synced automatically into your daily tracker without ever overwriting manually logged entries. Correct a category below whenever needed.</p>
                {!data?.sessions.length ? (
                  <div className="text-xs text-[#6E7A70] py-6 text-center">No coding sessions recorded yet. Connect the VS Code companion extension under the &ldquo;VS Code Connection&rdquo; tab.</div>
                ) : (
                  <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                    {data.sessions.map((s) => (
                      <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-semibold text-sm">{s.projectTitle || 'Workspace'} · {formatShortDate(s.sessionDate)}</div>
                          <div className="text-[#6E7A70] mt-0.5 tabular-nums">
                            {s.activeMinutes}m active · {s.idleMinutes}m idle · {s.filesTouchedCount} files · {s.commitsCount} commits
                          </div>
                        </div>
                        <select
                          className="rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] px-2.5 py-1.5 text-xs"
                          value={s.mappedCategory}
                          onChange={(e) => updateSessionCategory(s.id, e.target.value)}
                        >
                          {TRACKER_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                )}
              </SurfaceCard>
            </div>
          )}

          {activeTab === 'events' && (
            <SurfaceCard className="p-4">
              {!data?.events.length ? (
                <div className="text-xs text-[#6E7A70] py-8 text-center">No development events received yet.</div>
              ) : (
                <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                  {data.events.map((ev) => (
                    <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {ev.eventType === 'git_commit' ? (
                          <GitCommitHorizontal className="w-4 h-4 text-[#B9FF62] shrink-0 mt-0.5" />
                        ) : (
                          <FileCode2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium truncate">{ev.summary}</div>
                          <div className="text-[#6E7A70] mt-0.5">
                            {ev.projectTitle && `${ev.projectTitle} · `}{ev.eventType.replace(/_/g, ' ')}
                            {ev.commitSha && ` · ${ev.commitSha.slice(0, 7)}`}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[#6E7A70] shrink-0">{formatShortDate(ev.eventDate)}</span>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          )}

          {activeTab === 'reports' && (
            <div className="space-y-4">
              {!data?.dailyReports.length ? (
                <SurfaceCard className="p-6 text-center text-xs text-[#6E7A70]">
                  No automated daily development reports yet. Reports generate automatically from VS Code events or on demand inside any project&apos;s Intelligence modal.
                </SurfaceCard>
              ) : (
                data.dailyReports.map((r) => (
                  <SurfaceCard key={r.id} className="p-5">
                    <SafeMarkdown content={r.reportMarkdown} />
                  </SurfaceCard>
                ))
              )}
            </div>
          )}

          {activeTab === 'setup' && (
            <div className="space-y-4">
              {/* Cross-Device Account Sync Bar */}
              <SurfaceCard className="p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-sm font-semibold flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                    <span>Same Progress on Every Device</span>
                  </div>
                  <p className="text-xs text-[#6E7A70]">
                    {isOnline
                      ? 'Online — sign in with the same account on laptop, phone, or tablet to sync automatically.'
                      : 'Offline — changes stay queued on this device and auto-sync when internet returns.'}
                    {lastSyncedAt ? ` Last synced ${formatShortDate(lastSyncedAt)}.` : ''}
                  </p>
                </div>
                <SecondaryButton type="button" onClick={handleSyncAllDevices} className="min-h-[38px] text-xs">
                  <RefreshCw className="w-3.5 h-3.5" /> Sync All Devices Now
                </SecondaryButton>
              </SurfaceCard>

              {/* Step 1: Scoped Token */}
              <SurfaceCard className="p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
                  <h3 className="text-base font-semibold">1. Create Tracker Token (Shared by VS Code &amp; Laptop Watcher)</h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#58635A] dark:text-[#9AA39C]">
                  <span>Server URL:</span>
                  <code className="font-mono px-2 py-1 rounded bg-[#F1F5F0] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] break-all">
                    {window.location.origin}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(window.location.origin, 'Server URL')}
                    className="inline-flex items-center gap-1 font-semibold text-[#3B6B00] dark:text-[#B9FF62] hover:underline cursor-pointer"
                  >
                    <Copy className="w-3 h-3" /> Copy
                  </button>
                </div>

                <form onSubmit={createToken} className="flex flex-wrap gap-2">
                  <input className={`${inputClass} max-w-xs`} value={tokenLabel} onChange={(e) => setTokenLabel(e.target.value)} placeholder="Laptop / editor label" />
                  <PrimaryButton type="submit">
                    <Plus className="w-4 h-4" /> Generate Tracker Token
                  </PrimaryButton>
                </form>

                {newToken && (
                  <div className="p-3 rounded-xl bg-[#B9FF62]/15 border border-[#B9FF62]/40 space-y-2">
                    <div className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62]">Copy this token now — it will not be shown again:</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 text-xs font-mono break-all bg-black/10 dark:bg-black/30 p-2 rounded-lg">{newToken}</code>
                      <SecondaryButton type="button" onClick={() => copyText(newToken, 'Token')} className="min-h-[38px]">
                        <Copy className="w-3.5 h-3.5" /> Copy
                      </SecondaryButton>
                    </div>
                  </div>
                )}

                <div className="pt-2 space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[#6E7A70]">Issued Tokens</h4>
                  {tokens.length === 0 ? (
                    <div className="text-xs text-[#6E7A70]">No tracker tokens generated yet.</div>
                  ) : (
                    tokens.map((tok) => (
                      <div key={tok.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] text-xs">
                        <div>
                          <span className="font-semibold">{tok.label}</span>
                          <code className="ml-2 font-mono text-[#6E7A70]">{tok.tokenPrefix}…</code>
                          <span className="ml-2 text-[#6E7A70]">
                            {tok.isRevoked ? 'Revoked' : tok.lastUsedAt ? `Last used ${formatShortDate(tok.lastUsedAt)}` : 'Unused'}
                          </span>
                        </div>
                        {!tok.isRevoked && (
                          <button type="button" onClick={() => revokeToken(tok.id)} className="text-red-500 hover:underline inline-flex items-center gap-1 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" /> Revoke
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </SurfaceCard>

              {/* Step 2: Universal Laptop Coding Auto-Watcher */}
              <SurfaceCard className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Laptop className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
                    <h3 className="text-base font-semibold">2. Universal Laptop Auto-Watcher (Any Editor or App)</h3>
                  </div>
                  <PrimaryButton type="button" onClick={downloadWatcherScript} disabled={downloadingWatcher} className="min-h-[38px] text-xs">
                    <Download className="w-3.5 h-3.5" />
                    {downloadingWatcher ? 'Downloading…' : 'Download careeros-watcher.mjs'}
                  </PrimaryButton>
                </div>
                <p className="text-xs text-[#4F5B51] dark:text-[#B0B9B1]">
                  Zero dependencies. Automatically tracks coding edits, Git commits, branch switches, and active/idle minutes from <strong>VS Code, Cursor, PyCharm, IntelliJ, Android Studio, Windsurf, Neovim, or Terminal Git</strong>. Queues locally when offline and auto-syncs when online.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span>macOS / Linux</span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `CAREEROS_URL="${window.location.origin}" CAREEROS_TOKEN="${newToken || 'cos_trk_YOUR_TOKEN'}" node careeros-watcher.mjs ./your-project`,
                            'macOS/Linux command',
                          )
                        }
                        className="text-[#3B6B00] dark:text-[#B9FF62] hover:underline cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                    <code className="block font-mono text-[11px] break-all text-[#3F4A41] dark:text-[#C5CFC7]">
                      CAREEROS_URL=&quot;{window.location.origin}&quot; CAREEROS_TOKEN=&quot;{newToken ? `${newToken.slice(0, 14)}…` : 'cos_trk_YOUR_TOKEN'}&quot; node careeros-watcher.mjs ./your-project
                    </code>
                  </div>
                  <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span>Windows PowerShell</span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `$env:CAREEROS_URL="${window.location.origin}"; $env:CAREEROS_TOKEN="${newToken || 'cos_trk_YOUR_TOKEN'}"; node careeros-watcher.mjs .\\your-project`,
                            'PowerShell command',
                          )
                        }
                        className="text-[#3B6B00] dark:text-[#B9FF62] hover:underline cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                    <code className="block font-mono text-[11px] break-all text-[#3F4A41] dark:text-[#C5CFC7]">
                      $env:CAREEROS_URL=&quot;{window.location.origin}&quot;; $env:CAREEROS_TOKEN=&quot;{newToken ? `${newToken.slice(0, 14)}…` : 'cos_trk_YOUR_TOKEN'}&quot;; node careeros-watcher.mjs .\your-project
                    </code>
                  </div>
                </div>
              </SurfaceCard>

              {/* Step 3: VS Code Companion Extension */}
              <SurfaceCard className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Terminal className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
                  <h3 className="text-base font-semibold">3. VS Code Companion Extension</h3>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-sm text-[#4F5B51] dark:text-[#B0B9B1]">
                  <li>Open the <code className="font-mono text-xs">vscode-extension/</code> folder in your repo, run <code className="font-mono text-xs">npm install &amp;&amp; npm run build</code>, and press <strong>F5</strong> or install the packaged <code className="font-mono text-xs">.vsix</code>.</li>
                  <li>Set <code className="font-mono text-xs">careeros.apiBaseUrl</code> to <code className="font-mono text-xs">{window.location.origin}</code>.</li>
                  <li>In VS Code run <strong>CareerOS: Set Tracker Token</strong> and paste your token above.</li>
                </ol>
                <div className="pt-2 border-t border-[#EAEEE9] dark:border-[#202621] flex items-center gap-2 text-xs text-[#6E7A70]">
                  <ShieldCheck className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
                  <span><code className="font-mono">.env*</code>, private keys, credentials, and <code className="font-mono">node_modules/</code> are excluded automatically. Secrets are redacted before storage.</span>
                </div>
              </SurfaceCard>

              {/* Step 4: Other Connected Applications */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SurfaceCard className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold flex items-center gap-1.5">
                      <GitBranch className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                      <span>GitHub Repos &amp; Builds</span>
                    </div>
                    <p className="text-xs text-[#6E7A70]">Auto-sync commits, branches, and CI workflow status via webhooks or polling.</p>
                  </div>
                  <Link
                    to="/settings"
                    className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#EEF2ED] dark:bg-[#1E241F] hover:border-[#B9FF62] border border-transparent"
                  >
                    Configure
                  </Link>
                </SurfaceCard>
                <SurfaceCard className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                      <span>Phone &amp; Other App Usage</span>
                    </div>
                    <p className="text-xs text-[#6E7A70]">Track learning vs non-learning app screen time and sync with the floating timer.</p>
                  </div>
                  <Link
                    to="/mobile-usage"
                    className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#EEF2ED] dark:bg-[#1E241F] hover:border-[#B9FF62] border border-transparent"
                  >
                    Open
                  </Link>
                </SurfaceCard>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
