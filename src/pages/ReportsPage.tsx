import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  HardDriveDownload,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useReminders } from '../context/ReminderContext.tsx';
import { useSync } from '../context/SyncContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  buildOfflineRollupFromCache,
  buildRollupCsv,
  buildRollupMarkdown,
  exportBackupOffline,
  exportBackupOnline,
  getOfflineCacheStats,
  triggerFileDownload,
} from '../lib/backupAndReports.ts';
import { LocalBackupRestoreCard } from '../components/LocalBackupRestoreCard.tsx';
import { authFetch } from '../lib/firebase.ts';
import { getZonedDateParts } from '../lib/notifications.ts';
import {
  fetchWithOfflineCache,
  getLocalKV,
  queueMutation,
  setLocalKV,
} from '../lib/syncEngine.ts';
import type {
  AccountabilityRollup,
  BackupImportResult,
  PeriodReportType,
  SavedAccountabilityReport,
} from '../types/career.ts';
import {
  EmptyState,
  ErrorBanner,
  Field,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SkeletonRows,
  SurfaceCard,
  inputClass,
  textareaClass,
} from '../components/ui/Primitives.tsx';

type TabMode = 'weekly' | 'monthly' | 'backups';

function shiftAnchorDate(isoDate: string, mode: PeriodReportType, dir: -1 | 1): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (mode === 'monthly') {
    const dt = new Date(Date.UTC(y, (m || 1) - 1 + dir, 1));
    return dt.toISOString().slice(0, 10);
  }
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + dir * 7));
  return dt.toISOString().slice(0, 10);
}

function formatHours(minutes: number): string {
  return `${(minutes / 60).toFixed(1)}h`;
}

export function ReportsPage({
  forcedTab,
  embedded = false,
}: {
  forcedTab?: TabMode;
  embedded?: boolean;
} = {}) {
  const { user } = useAuth();
  const userId = user?.uid || '';
  const reminders = useReminders();
  const sync = useSync();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const tz = reminders.preferences.timezone || 'Asia/Kolkata';
  const initialTab = forcedTab || (searchParams.get('tab') as TabMode) || 'weekly';
  const [tab, setTab] = useState<TabMode>(
    initialTab === 'monthly' || initialTab === 'backups' ? initialTab : 'weekly',
  );
  useEffect(() => {
    if (forcedTab && forcedTab !== tab) {
      setTab(forcedTab);
    }
  }, [forcedTab, tab]);
  const [anchorDate, setAnchorDate] = useState(() => getZonedDateParts(new Date(), tz).date);

  const [rollup, setRollup] = useState<AccountabilityRollup | null>(null);
  const [savedReports, setSavedReports] = useState<SavedAccountabilityReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [reflectionWins, setReflectionWins] = useState('');
  const [reflectionGaps, setReflectionGaps] = useState('');
  const [nextFocus, setNextFocus] = useState('');

  // Backup & import state
  const [cacheStats, setCacheStats] = useState({
    cachedCollections: 0,
    cachedRecords: 0,
    pendingMutations: 0,
    savedReportsLocal: 0,
  });
  const [backupBusy, setBackupBusy] = useState(false);
  const [warmingCache, setWarmingCache] = useState(false);
  const [pendingBackupJson, setPendingBackupJson] = useState<Record<string, unknown> | null>(null);
  const [importPreview, setImportPreview] = useState<BackupImportResult | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const switchTab = (next: TabMode) => {
    setTab(next);
    setError('');
    setSearchParams(next === 'weekly' ? {} : { tab: next }, { replace: true });
  };

  const refreshCacheStats = useCallback(async () => {
    if (!userId) return;
    const stats = await getOfflineCacheStats(userId);
    setCacheStats(stats);
  }, [userId]);

  const loadSavedReports = useCallback(async () => {
    if (!userId) return;
    const localSaved = (await getLocalKV<SavedAccountabilityReport[]>(userId, 'savedReports')) || [];
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        const res = await authFetch('/api/v1/reports/saved');
        if (res.ok) {
          const data = await res.json();
          const serverItems = (data.items ?? []) as SavedAccountabilityReport[];
          // Keep any local unsynced pending reports merged so offline saves stay visible
          const mergedMap = new Map<string, SavedAccountabilityReport>();
          for (const item of serverItems) {
            mergedMap.set(`${item.periodType}:${item.periodKey}`, item);
          }
          for (const item of localSaved) {
            const key = `${item.periodType}:${item.periodKey}`;
            if (item.pendingOfflineSync && !mergedMap.has(key)) {
              mergedMap.set(key, item);
            }
          }
          const merged = Array.from(mergedMap.values()).sort((a, b) =>
            b.rangeEnd.localeCompare(a.rangeEnd),
          );
          setSavedReports(merged);
          await setLocalKV(userId, 'savedReports', merged);
          return;
        }
      } catch {
        // Fallback to local saved reports
      }
    }
    setSavedReports(localSaved);
  }, [userId]);

  const loadRollup = useCallback(async () => {
    if (!userId || tab === 'backups') return;
    setLoading(true);
    setError('');
    const periodType: PeriodReportType = tab === 'monthly' ? 'monthly' : 'weekly';
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const res = await authFetch(`/api/v1/reports/rollup?period=${periodType}&date=${anchorDate}`);
          if (res.ok) {
            const data = (await res.json()) as AccountabilityRollup;
            setRollup(data);
            setReflectionWins(data.savedReport?.reflectionWins || '');
            setReflectionGaps(data.savedReport?.reflectionGaps || '');
            setNextFocus(data.savedReport?.nextFocus || '');
            await setLocalKV(userId, `rollup:${periodType}:${data.periodKey}`, data);
            setLoading(false);
            return;
          }
        } catch {
          // Offline fallback below
        }
      }

      const offlineData = await buildOfflineRollupFromCache(userId, periodType, anchorDate, tz);
      setRollup(offlineData);
      setReflectionWins(offlineData.savedReport?.reflectionWins || '');
      setReflectionGaps(offlineData.savedReport?.reflectionGaps || '');
      setNextFocus(offlineData.savedReport?.nextFocus || '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load accountability rollup.');
    } finally {
      setLoading(false);
    }
  }, [anchorDate, tab, tz, userId]);

  useEffect(() => {
    loadRollup();
  }, [loadRollup]);

  useEffect(() => {
    loadSavedReports();
    refreshCacheStats();
  }, [loadSavedReports, refreshCacheStats, sync.pendingCount]);

  const handleSaveSnapshot = async () => {
    if (!rollup || !userId) return;
    setSaving(true);
    setError('');

    const markdown = buildRollupMarkdown(rollup, {
      wins: reflectionWins,
      gaps: reflectionGaps,
      nextFocus,
    });

    const payload = {
      periodType: rollup.periodType,
      periodKey: rollup.periodKey,
      rangeStart: rollup.rangeStart,
      rangeEnd: rollup.rangeEnd,
      reflectionWins,
      reflectionGaps,
      nextFocus,
      reportMarkdown: markdown,
      snapshotJson: {
        metrics: rollup.metrics,
        source: rollup.source,
        savedAt: new Date().toISOString(),
      },
    };

    const saveLocal = async (savedObj: SavedAccountabilityReport) => {
      const existing = (await getLocalKV<SavedAccountabilityReport[]>(userId, 'savedReports')) || [];
      const next = [
        savedObj,
        ...existing.filter((r) => !(r.periodType === savedObj.periodType && r.periodKey === savedObj.periodKey)),
      ].sort((a, b) => b.rangeEnd.localeCompare(a.rangeEnd));
      await setLocalKV(userId, 'savedReports', next);
      setSavedReports(next);
      setRollup((prev) => (prev ? { ...prev, savedReport: savedObj } : prev));
      await setLocalKV(userId, `rollup:${rollup.periodType}:${rollup.periodKey}`, {
        ...rollup,
        savedReport: savedObj,
      });
      await refreshCacheStats();
    };

    try {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        const res = await authFetch('/api/v1/reports/saved', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const data = await res.json();
          const saved = data.report as SavedAccountabilityReport;
          await saveLocal({ ...saved, pendingOfflineSync: false });
          toast.success('Accountability report saved online & cached offline');
          setSaving(false);
          return;
        }
      }

      // Offline save + queue sync mutation
      const mut = await queueMutation({
        userId,
        entityType: 'accountability_report',
        method: 'POST',
        payload,
        label: `${rollup.periodType === 'weekly' ? 'Weekly' : 'Monthly'} report ${rollup.periodKey}`,
      });
      const nowIso = new Date().toISOString();
      await saveLocal({
        id: mut.clientMutationId,
        ...payload,
        createdAt: nowIso,
        updatedAt: nowIso,
        pendingOfflineSync: true,
      });
      await sync.refreshState();
      toast.success('Report saved offline — queued for cloud sync');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save report snapshot.');
      toast.error('Could not save report snapshot');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSaved = async (report: SavedAccountabilityReport) => {
    if (!userId) return;
    if (report.pendingOfflineSync || !navigator.onLine) {
      const next = savedReports.filter(
        (r) => !(r.periodType === report.periodType && r.periodKey === report.periodKey),
      );
      await setLocalKV(userId, 'savedReports', next);
      setSavedReports(next);
      toast.success('Removed local draft report');
      return;
    }
    const res = await authFetch(`/api/v1/reports/saved/${report.id}`, { method: 'DELETE' });
    if (!res.ok) {
      toast.error('Could not delete report');
      return;
    }
    const next = savedReports.filter((r) => r.id !== report.id);
    await setLocalKV(userId, 'savedReports', next);
    setSavedReports(next);
    toast.success('Saved report deleted');
  };

  const handleExportMarkdown = () => {
    if (!rollup) return;
    const md = buildRollupMarkdown(rollup, {
      wins: reflectionWins,
      gaps: reflectionGaps,
      nextFocus,
    });
    triggerFileDownload(md, `careeros-${rollup.periodType}-report-${rollup.periodKey}.md`, 'text/markdown');
    toast.success('Downloaded Markdown report');
  };

  const handleExportCsv = () => {
    if (!rollup) return;
    const csv = buildRollupCsv(rollup);
    triggerFileDownload(csv, `careeros-${rollup.periodType}-checkins-${rollup.periodKey}.csv`, 'text/csv;charset=utf-8');
    toast.success('Downloaded CSV audit sheet');
  };

  const handleDownloadOnlineBackup = async () => {
    if (!navigator.onLine) {
      toast.error('Connect to the internet for an online backup, or use Offline Backup.');
      return;
    }
    setBackupBusy(true);
    setError('');
    try {
      const result = await exportBackupOnline();
      toast.success(`Online backup downloaded (${result.recordCount} records)`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Online backup failed.');
      toast.error('Online backup failed');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleDownloadOfflineBackup = async () => {
    if (!userId) return;
    setBackupBusy(true);
    setError('');
    try {
      const result = await exportBackupOffline(userId);
      toast.success(`Offline device backup downloaded (${result.recordCount} records)`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Offline backup failed.');
      toast.error('Offline backup failed');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleWarmOfflineCache = async () => {
    if (!userId || !navigator.onLine) {
      toast.error('Connect to the internet to cache all modules offline.');
      return;
    }
    setWarmingCache(true);
    setError('');
    try {
      const endpoints: [string, string][] = [
        ['profile', '/api/v1/me'],
        ['activities', '/api/v1/activities'],
        ['learning', '/api/v1/learning'],
        ['skills', '/api/v1/skills'],
        ['projects', '/api/v1/projects'],
        ['goals', '/api/v1/goals'],
        ['achievements', '/api/v1/achievements'],
        ['opportunities', '/api/v1/opportunities'],
        ['communication', '/api/v1/communication'],
        ['contacts', '/api/v1/contacts'],
        ['knowledge', '/api/v1/knowledge'],
        ['resumes', '/api/v1/resumes'],
        ['evidence', '/api/v1/evidence'],
        ['dailyReviews', '/api/v1/daily-reviews'],
      ];
      await Promise.allSettled(
        endpoints.map(([col, url]) => fetchWithOfflineCache(userId, col, url)),
      );
      await loadSavedReports();
      await refreshCacheStats();
      toast.success('All CareerOS modules cached for offline access');
    } catch {
      toast.error('Some modules could not be cached.');
    } finally {
      setWarmingCache(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setImportPreview(null);
    setPendingBackupJson(null);

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Selected file is not a valid CareerOS JSON backup.');
      }
      setPendingBackupJson(parsed);

      if (navigator.onLine) {
        const res = await authFetch('/api/v1/export/import', {
          method: 'POST',
          body: JSON.stringify({ apply: false, backup: parsed }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || 'Backup validation failed.');
        }
        const preview = (await res.json()) as BackupImportResult;
        setImportPreview(preview);
      } else {
        const countArr = (k: string) => (Array.isArray(parsed[k]) ? parsed[k].length : 0);
        const totalDetected = {
          activities: countArr('activities'),
          learningRecords: countArr('learningRecords'),
          skills: countArr('skills'),
          careerGoals: countArr('careerGoals'),
          achievements: countArr('achievements'),
          knowledgeItems: countArr('knowledgeItems'),
          evidenceItems: countArr('evidenceItems'),
          accountabilityReports: countArr('accountabilityReports'),
        };
        setImportPreview({
          applied: false,
          imported: {
            activities: 0,
            learningRecords: 0,
            skills: 0,
            careerGoals: 0,
            achievements: 0,
            knowledgeItems: 0,
            evidenceItems: 0,
            accountabilityReports: 0,
          },
          skipped: {
            activities: 0,
            learningRecords: 0,
            skills: 0,
            careerGoals: 0,
            achievements: 0,
            knowledgeItems: 0,
            evidenceItems: 0,
            accountabilityReports: 0,
          },
          totalDetected,
          exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
          source: typeof parsed.source === 'string' ? parsed.source : 'local-file',
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read backup JSON file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyImport = async () => {
    if (!pendingBackupJson) return;
    if (!navigator.onLine) {
      toast.error('Connect to the internet to safely restore records into PostgreSQL.');
      return;
    }
    setImportBusy(true);
    setError('');
    try {
      const res = await authFetch('/api/v1/export/import', {
        method: 'POST',
        body: JSON.stringify({ apply: true, backup: pendingBackupJson }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Import failed.');
      }
      const result = (await res.json()) as BackupImportResult;
      setImportPreview(result);
      const totalAdded = Object.values(result.imported).reduce((a, b) => a + b, 0);
      const totalSkipped = Object.values(result.skipped).reduce((a, b) => a + b, 0);
      toast.success(`Imported ${totalAdded} new records (${totalSkipped} duplicates skipped)`);
      await loadSavedReports();
      await loadRollup();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed.');
      toast.error('Backup restore failed');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {!embedded && (
        <PageHeader
          title="Weekly & Monthly Reports"
          subtitle="Strict verified-only accountability rollups with separate unverified totals, plus full online and offline backup access."
          action={
            <Link
              to="/my-day?tab=check-ins"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] text-xs font-semibold hover:bg-[#EDF1EC] dark:hover:bg-[#191F1B] transition"
            >
              <span>Hourly Check-Ins</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          }
        />
      )}

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!forcedTab && (
          <div className="inline-grid grid-cols-3 rounded-xl bg-[#EAEEE9] dark:bg-[#121614] border border-[#DCE1DB] dark:border-[#232A24] p-1 gap-1 w-full sm:w-auto">
            {(
              [
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
                { id: 'backups', label: 'Backups & Sync' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`min-h-[44px] px-4 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#FFFFFF] dark:bg-[#1E2520] text-[#101411] dark:text-[#B9FF62] shadow-xs'
                    : 'text-[#647066] dark:text-[#8E9890] hover:text-[#101411] dark:hover:text-[#F4F6F4]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {tab !== 'backups' && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setAnchorDate((d) => shiftAnchorDate(d, tab, -1))}
              aria-label="Previous period"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] hover:bg-[#EDF1EC] dark:hover:bg-[#191F1B] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="date"
              className={`${inputClass} tabular-nums min-h-[44px] flex-1 sm:w-44`}
              value={anchorDate}
              onChange={(e) => setAnchorDate(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setAnchorDate((d) => shiftAnchorDate(d, tab, 1))}
              aria-label="Next period"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] hover:bg-[#EDF1EC] dark:hover:bg-[#191F1B] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {tab === 'backups' ? (
        <div className="space-y-5">
          <LocalBackupRestoreCard
            onRestored={() => {
              if (userId) {
                void getOfflineCacheStats(userId).then(setCacheStats);
              }
            }}
          />

          {/* Online vs Offline Backup Access */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SurfaceCard className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-[#B9FF62]" /> Online Cloud Backup (PostgreSQL)
                  </h2>
                  <p className="mt-1 text-xs text-[#647066] dark:text-[#8E9890]">
                    Downloads a complete v2.0 JSON backup straight from your server database: all 13 career modules, hourly check-ins, daily reviews, saved weekly/monthly reports, reminder settings, and file metadata.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <PrimaryButton
                  type="button"
                  onClick={handleDownloadOnlineBackup}
                  disabled={backupBusy || !sync.isOnline}
                  className="min-h-[44px]"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Online Backup (.json)</span>
                </PrimaryButton>
                <SecondaryButton
                  type="button"
                  onClick={handleWarmOfflineCache}
                  disabled={warmingCache || !sync.isOnline}
                  className="min-h-[44px]"
                >
                  <RefreshCw className={`w-4 h-4 ${warmingCache ? 'animate-spin' : ''}`} />
                  <span>Cache All Online Data Offline</span>
                </SecondaryButton>
              </div>
              {!sync.isOnline && (
                <p className="text-xs text-[#C24A10] dark:text-[#FF7A3D]">
                  You are currently offline. Use the Offline Device Backup on the right until connectivity returns.
                </p>
              )}
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <CloudOff className="w-4 h-4 text-[#FF7A3D]" /> Offline Device Backup (IndexedDB)
                </h2>
                <p className="mt-1 text-xs text-[#647066] dark:text-[#8E9890]">
                  Works with zero internet connection. Exports your cached records, saved reports, and unsynced offline mutations straight from this device.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0D100E] border border-[#E2E7E1] dark:border-[#232924] p-3">
                  <div className="text-[#647066] dark:text-[#8E9890]">Modules</div>
                  <div className="mt-1 text-lg font-bold tabular-nums">{cacheStats.cachedCollections}</div>
                </div>
                <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0D100E] border border-[#E2E7E1] dark:border-[#232924] p-3">
                  <div className="text-[#647066] dark:text-[#8E9890]">Cached</div>
                  <div className="mt-1 text-lg font-bold tabular-nums">{cacheStats.cachedRecords}</div>
                </div>
                <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0D100E] border border-[#E2E7E1] dark:border-[#232924] p-3">
                  <div className="text-[#647066] dark:text-[#8E9890]">Reports</div>
                  <div className="mt-1 text-lg font-bold tabular-nums">{cacheStats.savedReportsLocal}</div>
                </div>
                <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0D100E] border border-[#E2E7E1] dark:border-[#232924] p-3">
                  <div className="text-[#647066] dark:text-[#8E9890]">Unsynced</div>
                  <div className="mt-1 text-lg font-bold tabular-nums text-[#C24A10] dark:text-[#FF7A3D]">
                    {cacheStats.pendingMutations}
                  </div>
                </div>
              </div>

              <SecondaryButton
                type="button"
                onClick={handleDownloadOfflineBackup}
                disabled={backupBusy}
                className="min-h-[44px]"
              >
                <HardDriveDownload className="w-4 h-4" />
                <span>Download Offline Backup (.json)</span>
              </SecondaryButton>
            </SurfaceCard>
          </div>

          {/* Safe Backup Preview & Additive Restore */}
          <SurfaceCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#B9FF62]" /> Restore / Merge From Backup (.json)
                </h2>
                <p className="mt-1 text-xs text-[#647066] dark:text-[#8E9890]">
                  Safe additive restore: previews detected records first, skips duplicates, never deletes existing data, and never auto-verifies evidence without proof.
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleBackupFileSelected}
                  className="hidden"
                />
                <SecondaryButton
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px]"
                >
                  <Upload className="w-4 h-4" />
                  <span>Select Backup JSON</span>
                </SecondaryButton>
              </div>
            </div>

            {importPreview && (
              <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0D100E] border border-[#E2E7E1] dark:border-[#232924] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">
                    {importPreview.applied ? 'Restore Complete' : 'Backup Preview'} ({importPreview.source})
                  </span>
                  {importPreview.exportedAt && (
                    <span className="text-[#647066] dark:text-[#8E9890] tabular-nums">
                      Exported {importPreview.exportedAt.slice(0, 10)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  {Object.entries(importPreview.totalDetected).map(([key, count]) => (
                    <div
                      key={key}
                      className="rounded-lg bg-[#FFFFFF] dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-2.5"
                    >
                      <div className="text-[#647066] dark:text-[#8E9890] truncate">{key}</div>
                      <div className="mt-1 font-bold tabular-nums">
                        {importPreview.applied
                          ? `+${importPreview.imported[key as keyof typeof importPreview.imported]} (${importPreview.skipped[key as keyof typeof importPreview.skipped]} skipped)`
                          : `${count} found`}
                      </div>
                    </div>
                  ))}
                </div>

                {!importPreview.applied && (
                  <div className="flex flex-wrap items-center gap-2">
                    <PrimaryButton
                      type="button"
                      onClick={handleApplyImport}
                      disabled={importBusy || !sync.isOnline}
                      className="min-h-[44px]"
                    >
                      <span>{importBusy ? 'Importing…' : 'Import Missing Records'}</span>
                    </PrimaryButton>
                    <SecondaryButton
                      type="button"
                      onClick={() => {
                        setImportPreview(null);
                        setPendingBackupJson(null);
                      }}
                      className="min-h-[44px]"
                    >
                      <span>Cancel</span>
                    </SecondaryButton>
                  </div>
                )}
              </div>
            )}
          </SurfaceCard>

          {/* Saved Weekly & Monthly Reports Archive */}
          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Archive className="w-4 h-4 text-[#B9FF62]" /> Saved Accountability Reports ({savedReports.length})
            </h2>
            {savedReports.length === 0 ? (
              <EmptyState
                icon={Archive}
                title="No saved weekly or monthly reports yet"
                description="Open Weekly or Monthly tab, add your reflection, and click Save Snapshot to archive it online and offline."
              />
            ) : (
              <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                {savedReports.map((rep) => (
                  <div
                    key={`${rep.periodType}:${rep.periodKey}`}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold flex items-center gap-2">
                        <span>
                          {rep.periodType === 'weekly' ? 'Weekly' : 'Monthly'} · {rep.periodKey}
                        </span>
                        {rep.pendingOfflineSync && (
                          <span className="text-[11px] font-medium text-[#C24A10] dark:text-[#FF7A3D]">
                            Pending sync
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#647066] dark:text-[#8E9890] tabular-nums mt-0.5">
                        {rep.rangeStart} to {rep.rangeEnd}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <SecondaryButton
                        type="button"
                        className="min-h-[40px] text-xs"
                        onClick={() => {
                          triggerFileDownload(
                            rep.reportMarkdown || `# ${rep.periodKey}\n`,
                            `careeros-${rep.periodType}-${rep.periodKey}.md`,
                            'text/markdown',
                          );
                          toast.success('Downloaded saved Markdown report');
                        }}
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>.md</span>
                      </SecondaryButton>
                      <SecondaryButton
                        type="button"
                        className="min-h-[40px] text-xs"
                        onClick={() => {
                          setAnchorDate(rep.rangeStart);
                          switchTab(rep.periodType);
                        }}
                      >
                        <span>Open</span>
                      </SecondaryButton>
                      <button
                        type="button"
                        onClick={() => handleDeleteSaved(rep)}
                        aria-label={`Delete ${rep.periodKey}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] text-[#647066] dark:text-[#8E9890] hover:text-[#D15115] dark:hover:text-[#FF7A3D] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : loading ? (
        <SkeletonRows count={4} />
      ) : !rollup ? (
        <EmptyState
          icon={ShieldAlert}
          title="Could not build report"
          description="Try selecting another date or reconnecting to sync your accountability history."
        />
      ) : (
        <div className="space-y-6">
          {/* Period Header & Quick Export Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FFFFFF] dark:bg-[#141715] border border-[#DCE1DB] dark:border-[#232924] px-5 py-4">
            <div>
              <div className="text-lg font-display font-bold tracking-tight tabular-nums">
                {rollup.label}
              </div>
              <div className="text-xs text-[#647066] dark:text-[#8E9890] mt-0.5 flex flex-wrap items-center gap-2 tabular-nums">
                <span>{rollup.periodKey}</span>
                <span>·</span>
                <span>{rollup.rangeStart} to {rollup.rangeEnd}</span>
                <span>·</span>
                <span className={rollup.source === 'online' ? 'text-[#3E6E00] dark:text-[#B9FF62]' : 'text-[#C24A10] dark:text-[#FF7A3D]'}>
                  {rollup.source === 'online' ? 'Online (PostgreSQL)' : 'Offline (Device Cache)'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SecondaryButton type="button" onClick={handleExportCsv} className="min-h-[42px] text-xs">
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>CSV</span>
              </SecondaryButton>
              <SecondaryButton type="button" onClick={handleExportMarkdown} className="min-h-[42px] text-xs">
                <FileDown className="w-3.5 h-3.5" />
                <span>Markdown</span>
              </SecondaryButton>
              <PrimaryButton type="button" onClick={handleSaveSnapshot} disabled={saving} className="min-h-[42px] text-xs">
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving…' : 'Save Snapshot'}</span>
              </PrimaryButton>
            </div>
          </div>

          {/* STRICT VERIFIED-ONLY METRICS */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold flex items-center gap-2 text-[#2E5400] dark:text-[#B9FF62]">
                <ShieldCheck className="w-4 h-4" /> Verified-Only Metrics
              </h2>
              <span className="text-[11px] text-[#647066] dark:text-[#8E9890]">
                Excludes all unverified, pending, snoozed, and self-reported entries
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <SurfaceCard className="p-4">
                <div className="text-xs text-[#647066] dark:text-[#8E9890]">Verified Time</div>
                <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-[#2E5400] dark:text-[#B9FF62]">
                  {formatHours(rollup.metrics.verifiedMinutes)}
                </div>
                <div className="mt-1 text-[11px] text-[#647066] dark:text-[#8E9890] tabular-nums">
                  {rollup.metrics.verifiedMinutes} min · {rollup.metrics.verifiedCheckInsCount} check-ins
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-4">
                <div className="text-xs text-[#647066] dark:text-[#8E9890]">Verification Rate</div>
                <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-[#2E5400] dark:text-[#B9FF62]">
                  {rollup.metrics.verifiedRateOfReportedPct}%
                </div>
                <div className="mt-1 text-[11px] text-[#647066] dark:text-[#8E9890] tabular-nums">
                  {rollup.metrics.verifiedCheckInsCount} of {rollup.metrics.totalReportedCheckInsCount} reported
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-4">
                <div className="text-xs text-[#647066] dark:text-[#8E9890]">Verified Evidence</div>
                <div className="mt-1.5 text-2xl font-display font-bold tabular-nums">
                  {rollup.metrics.verifiedEvidenceCount}
                </div>
                <div className="mt-1 text-[11px] text-[#647066] dark:text-[#8E9890]">
                  Vault items marked Verified
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-4">
                <div className="text-xs text-[#647066] dark:text-[#8E9890]">Finalized Reviews</div>
                <div className="mt-1.5 text-2xl font-display font-bold tabular-nums">
                  {rollup.metrics.dailyReviewsCompleted}
                </div>
                <div className="mt-1 text-[11px] text-[#647066] dark:text-[#8E9890]">
                  9:30 PM daily reports closed
                </div>
              </SurfaceCard>
            </div>
          </div>

          {/* SEPARATE UNVERIFIED & PENDING TOTALS */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold flex items-center gap-2 text-[#C24A10] dark:text-[#FF7A3D]">
                <AlertTriangle className="w-4 h-4" /> Unverified & Pending Totals (Tracked Separately)
              </h2>
              <span className="text-[11px] text-[#647066] dark:text-[#8E9890]">
                Never counted inside Verified metrics above
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <SurfaceCard className="p-4">
                <div className="text-xs text-[#647066] dark:text-[#8E9890]">Unverified Time</div>
                <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-[#C24A10] dark:text-[#FF7A3D]">
                  {formatHours(rollup.metrics.unverifiedMinutes)}
                </div>
                <div className="mt-1 text-[11px] text-[#647066] dark:text-[#8E9890] tabular-nums">
                  {rollup.metrics.unverifiedMinutes} min · {rollup.metrics.unverifiedCheckInsCount} check-ins
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-4">
                <div className="text-xs text-[#647066] dark:text-[#8E9890]">Awaiting Verification</div>
                <div className="mt-1.5 text-2xl font-display font-bold tabular-nums">
                  {rollup.metrics.evidenceSubmittedAwaitingVerificationCount}
                </div>
                <div className="mt-1 text-[11px] text-[#647066] dark:text-[#8E9890]">
                  Submitted / under review
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-4">
                <div className="text-xs text-[#647066] dark:text-[#8E9890]">Missing Proof / Fix</div>
                <div className="mt-1.5 text-2xl font-display font-bold tabular-nums">
                  {rollup.metrics.evidenceRequiredOrNeedsCorrectionCount}
                </div>
                <div className="mt-1 text-[11px] text-[#647066] dark:text-[#8E9890]">
                  Needs evidence or correction
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-4">
                <div className="text-xs text-[#647066] dark:text-[#8E9890]">Snoozed / Hold / Open</div>
                <div className="mt-1.5 text-2xl font-display font-bold tabular-nums">
                  {rollup.metrics.snoozedOrHoldCount + rollup.metrics.awaitingResponseCount}
                </div>
                <div className="mt-1 text-[11px] text-[#647066] dark:text-[#8E9890] tabular-nums">
                  {rollup.metrics.snoozedOrHoldCount} postponed · {rollup.metrics.awaitingResponseCount} open
                </div>
              </SurfaceCard>
            </div>
            <p className="text-[11px] text-[#647066] dark:text-[#8E9890] tabular-nums">
              Reference self-logged module totals (unverified): {rollup.metrics.totalSelfLoggedActivityMinutes} min Daily Log · {rollup.metrics.totalSelfLoggedLearningMinutes} min Learning Sessions · {rollup.metrics.totalPlannedMinutes} min Planned Check-Ins.
            </p>
          </div>

          {/* Chart + Category Split */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <SurfaceCard className="p-5 lg:col-span-2">
              <h3 className="text-sm font-semibold mb-3">
                Verified vs Unverified Minutes ({tab === 'weekly' ? 'Daily' : 'Month by Day'})
              </h3>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rollup.dailySeries} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#232924" opacity={0.45} />
                    <XAxis dataKey="label" tick={{ fill: '#8E9890', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#8E9890', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141715',
                        borderColor: '#2A312C',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: '#F4F6F4',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="verifiedMinutes" name="Verified (min)" fill="#B9FF62" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="unverifiedMinutes" name="Unverified (min)" fill="#FF7A3D" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5">
              <h3 className="text-sm font-semibold mb-3">Category Split</h3>
              {rollup.categoryBreakdown.length === 0 ? (
                <p className="text-xs text-[#647066] dark:text-[#8E9890] py-8 text-center">
                  No reported check-ins in this period.
                </p>
              ) : (
                <div className="space-y-3">
                  {rollup.categoryBreakdown.map((cat) => (
                    <div key={cat.category} className="text-xs space-y-1">
                      <div className="flex items-center justify-between font-medium">
                        <span>{cat.category}</span>
                        <span className="tabular-nums text-[#647066] dark:text-[#8E9890]">
                          <strong className="text-[#2E5400] dark:text-[#B9FF62]">{cat.verifiedMinutes}m</strong>
                          {' / '}
                          <span className="text-[#C24A10] dark:text-[#FF7A3D]">{cat.unverifiedMinutes}m</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#EAEEE9] dark:bg-[#1E2520] overflow-hidden flex">
                        <div
                          className="h-full bg-[#B9FF62]"
                          style={{
                            width: `${
                              cat.verifiedMinutes + cat.unverifiedMinutes > 0
                                ? (cat.verifiedMinutes / (cat.verifiedMinutes + cat.unverifiedMinutes)) * 100
                                : 0
                            }%`,
                          }}
                        />
                        <div
                          className="h-full bg-[#FF7A3D]"
                          style={{
                            width: `${
                              cat.verifiedMinutes + cat.unverifiedMinutes > 0
                                ? (cat.unverifiedMinutes / (cat.verifiedMinutes + cat.unverifiedMinutes)) * 100
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="pt-2 text-[11px] text-[#647066] dark:text-[#8E9890]">
                    Green = Verified · Orange = Unverified
                  </div>
                </div>
              )}
            </SurfaceCard>
          </div>

          {/* Verified vs Unverified Item Lists */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SurfaceCard className="p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#2E5400] dark:text-[#B9FF62]">
                Verified Check-Ins ({rollup.verifiedItems.length})
              </h3>
              {rollup.verifiedItems.length === 0 ? (
                <p className="text-xs text-[#647066] dark:text-[#8E9890] py-4">
                  Zero verified check-ins in this period. Attach real evidence and verify in Progress Monitor.
                </p>
              ) : (
                <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                  {rollup.verifiedItems.map((item) => (
                    <div key={item.id} className="py-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">{item.activityPerformed || item.category}</span>
                        <span className="tabular-nums text-[#2E5400] dark:text-[#B9FF62] shrink-0">
                          {item.actualMinutes}m
                        </span>
                      </div>
                      <div className="text-[#647066] dark:text-[#8E9890] tabular-nums flex flex-wrap items-center gap-2">
                        <span>{item.date} {item.windowStart}–{item.windowEnd}</span>
                        <span>· {item.category}</span>
                        {item.evidenceUrl && (
                          <a
                            href={item.evidenceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#2E5400] dark:text-[#B9FF62] hover:underline"
                          >
                            <span>Proof</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#C24A10] dark:text-[#FF7A3D]">
                  Unverified & Pending ({rollup.unverifiedItems.length + rollup.pendingItems.filter((p) => !rollup.unverifiedItems.some((u) => u.id === p.id)).length})
                </h3>
                <Link to="/accountability" className="text-[11px] font-medium hover:underline">
                  Resolve →
                </Link>
              </div>
              {rollup.unverifiedItems.length === 0 && rollup.pendingItems.length === 0 ? (
                <p className="text-xs text-[#647066] dark:text-[#8E9890] py-4">
                  No unverified or pending check-ins in this period.
                </p>
              ) : (
                <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                  {[
                    ...rollup.unverifiedItems,
                    ...rollup.pendingItems.filter((p) => !rollup.unverifiedItems.some((u) => u.id === p.id)),
                  ].map((item) => (
                    <div key={item.id} className="py-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">{item.activityPerformed || '(No report submitted)'}</span>
                        <span className="tabular-nums text-[#C24A10] dark:text-[#FF7A3D] shrink-0">
                          {item.accountabilityStatus}
                        </span>
                      </div>
                      <div className="text-[#647066] dark:text-[#8E9890] tabular-nums">
                        {item.date} {item.windowStart}–{item.windowEnd} · {item.actualMinutes}m
                        {item.noEvidenceReason ? ` · No proof: ${item.noEvidenceReason}` : ''}
                        {item.holdReason ? ` · Hold: ${item.holdReason}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>

          {/* Period Reflection & Snapshot Save */}
          <SurfaceCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">
                {tab === 'weekly' ? 'Weekly' : 'Monthly'} Reflection Notes
              </h3>
              {rollup.savedReport && (
                <span className="text-[11px] text-[#647066] dark:text-[#8E9890]">
                  {rollup.savedReport.pendingOfflineSync
                    ? 'Saved offline (pending cloud sync)'
                    : `Last saved ${rollup.savedReport.updatedAt.slice(0, 10)}`}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="What Worked (Verified Wins)">
                <textarea
                  rows={4}
                  className={textareaClass}
                  placeholder="Summarize verified wins and evidence-backed output…"
                  value={reflectionWins}
                  onChange={(e) => setReflectionWins(e.target.value)}
                />
              </Field>
              <Field label="Gaps & Missing Evidence">
                <textarea
                  rows={4}
                  className={textareaClass}
                  placeholder="Note recurring snoozes, holds, or missing proof…"
                  value={reflectionGaps}
                  onChange={(e) => setReflectionGaps(e.target.value)}
                />
              </Field>
              <Field label="Focus for Next Period">
                <textarea
                  rows={4}
                  className={textareaClass}
                  placeholder="Concrete priorities for next week or month…"
                  value={nextFocus}
                  onChange={(e) => setNextFocus(e.target.value)}
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <PrimaryButton type="button" onClick={handleSaveSnapshot} disabled={saving} className="min-h-[44px]">
                <Save className="w-4 h-4" />
                <span>{saving ? 'Saving…' : 'Save Snapshot (Online / Offline)'}</span>
              </PrimaryButton>
              <SecondaryButton type="button" onClick={handleExportMarkdown} className="min-h-[44px]">
                <FileDown className="w-4 h-4" />
                <span>Export Markdown</span>
              </SecondaryButton>
              <SecondaryButton type="button" onClick={handleExportCsv} className="min-h-[44px]">
                <FileSpreadsheet className="w-4 h-4" />
                <span>Export CSV</span>
              </SecondaryButton>
            </div>
          </SurfaceCard>
        </div>
      )}
    </div>
  );
}
