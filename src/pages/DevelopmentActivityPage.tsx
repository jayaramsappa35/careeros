import React, { useEffect, useState } from 'react';
import {
  Activity,
  Code2,
  Copy,
  FileCode2,
  GitCommitHorizontal,
  KeyRound,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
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
  const [data, setData] = useState<DevActivityPayload | null>(null);
  const [tokens, setTokens] = useState<DevTrackerTokenDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tokenLabel, setTokenLabel] = useState('VS Code Desktop');
  const [newToken, setNewToken] = useState('');
  const [activeTab, setActiveTab] = useState<'sessions' | 'events' | 'reports' | 'setup'>('sessions');

  const load = async () => {
    setLoading(true);
    try {
      const [aRes, tRes] = await Promise.all([
        authFetch('/api/v1/dev-activity'),
        authFetch('/api/v1/dev-tracker/tokens'),
      ]);
      if (
        aRes.headers.get('x-careeros-source') === 'local-db' ||
        tRes.headers.get('x-careeros-source') === 'local-db'
      ) {
        throw new Error('Unable to reach the CareerOS database right now. Please check your connection and retry.');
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
  }, []);

  const createToken = async (e: React.FormEvent) => {
    e.preventDefault();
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
          { id: 'setup', label: 'VS Code Connection', icon: Terminal },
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
              <SurfaceCard className="p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
                  <h3 className="text-base font-semibold">VS Code Companion Extension Setup</h3>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-sm text-[#4F5B51] dark:text-[#B0B9B1]">
                  <li>Generate a scoped tracker token below (stored hashed on the server — shown once).</li>
                  <li>Open the <code className="font-mono text-xs">vscode-extension/</code> folder in your repo, run <code className="font-mono text-xs">npm install && npm run build</code>, and press <strong>F5</strong> or install the packaged <code className="font-mono text-xs">.vsix</code>.</li>
                  <li>Set <code className="font-mono text-xs">careeros.apiBaseUrl</code> to <code className="font-mono text-xs">{window.location.origin}</code>.</li>
                  <li>In VS Code run <strong>CareerOS: Set Tracker Token</strong> and paste your token.</li>
                </ol>

                <form onSubmit={createToken} className="flex flex-wrap gap-2 pt-2">
                  <input className={`${inputClass} max-w-xs`} value={tokenLabel} onChange={(e) => setTokenLabel(e.target.value)} placeholder="Device / editor label" />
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

                <div className="pt-2 border-t border-[#EAEEE9] dark:border-[#202621] flex items-center gap-2 text-xs text-[#6E7A70]">
                  <ShieldCheck className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
                  <span>`.env*`, private keys, credentials, and `node_modules/` are excluded automatically. Secrets are redacted before storage or AI processing.</span>
                </div>
              </SurfaceCard>
            </div>
          )}
        </>
      )}
    </div>
  );
}
