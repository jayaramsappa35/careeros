import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Clock,
  Flame,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import {
  buildAutoUsageMutationId,
  checkNativeUsagePermission,
  fetchNativeDailyUsage,
  inferAppCategory,
  isNativeAndroid,
  openNativeUsageSettings,
  parseUsageImportText,
  USAGE_PRIVACY_POINTS,
} from '../lib/mobileUsage.ts';
import {
  computeFocusScore,
  DEFAULT_GUARDIAN_CONFIG,
  getNativeGuardianStatus,
  normalizeGuardianConfig,
  POPULAR_DISTRACTION_PRESETS,
  syncNativeGuardianConfig,
  triggerInAppRescue,
  triggerNativeRescueTest,
  type FocusGuardianConfig,
  type GuardianMode,
} from '../lib/nativeGuardian.ts';
import { formatMinutes, getIstNowParts, shiftIsoDate } from '../lib/timeTrackerUtils.ts';
import { ACTIVITY_CATEGORIES } from '../types/timeTracker.ts';
import {
  ConfirmModal,
  ErrorBanner,
  Field,
  Modal,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SurfaceCard,
  inputClass,
  textareaClass,
} from '../components/ui/Primitives.tsx';

interface MobileUsageSummary {
  period: 'daily' | 'weekly';
  anchorDate: string;
  rangeStart: string;
  rangeEnd: string;
  settings: {
    trackingEnabled: boolean;
    permissionStatus: 'granted' | 'not-granted' | 'unavailable-web';
    autoSyncEnabled: boolean;
    dailyScreenLimitMinutes: number;
    appCategoryRules: Record<string, { category: string; isLearning: boolean }>;
    guardianConfig?: FocusGuardianConfig;
    lastSyncedAt: string | null;
  };
  totals: {
    totalMinutes: number;
    learningMinutes: number;
    nonLearningMinutes: number;
    automaticMinutes: number;
    manualMinutes: number;
    learningPct: number;
  };
  byApp: Array<{
    appName: string;
    packageName: string;
    category: string;
    isLearning: boolean;
    minutes: number;
    automaticMinutes: number;
    manualMinutes: number;
  }>;
  byCategory: Array<{ category: string; minutes: number; isLearning: boolean }>;
  hourlySeries: Array<{ hourSlot: number; learningMinutes: number; nonLearningMinutes: number; totalMinutes: number }>;
  dailySeries: Array<{ date: string; label: string; learningMinutes: number; nonLearningMinutes: number; totalMinutes: number }>;
  records: Array<{
    id: string;
    usageDate: string;
    hourSlot: number | null;
    packageName: string;
    appName: string;
    category: string;
    isLearning: boolean;
    durationMinutes: number;
    startTime: string;
    endTime: string;
    source: 'automatic' | 'manual';
    notes: string;
  }>;
}

export function MobileUsagePage({ onDataChanged, embedded = false }: { onDataChanged?: () => void; embedded?: boolean }) {
  const { toast } = useToast();
  const [period, setPeriod] = useState<'daily' | 'weekly'>('daily');
  const [date, setDate] = useState(() => getIstNowParts().date);
  const [data, setData] = useState<MobileUsageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncingNative, setSyncingNative] = useState(false);

  // Manual entry modal
  const [addOpen, setAddOpen] = useState(false);
  const [appName, setAppName] = useState('');
  const [category, setCategory] = useState<string>('Others');
  const [isLearning, setIsLearning] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [hourSlot, setHourSlot] = useState('');
  const [notes, setNotes] = useState('');

  // Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; appName: string } | null>(null);

  // Focus Guardian state
  const [guardianDraft, setGuardianDraft] = useState<FocusGuardianConfig>(DEFAULT_GUARDIAN_CONFIG);
  const [dailyLimitDraft, setDailyLimitDraft] = useState(180);
  const [savingGuardian, setSavingGuardian] = useState(false);
  const [customAppName, setCustomAppName] = useState('');
  const [customAppPkg, setCustomAppPkg] = useState('');
  const [nativeGuardianState, setNativeGuardianState] = useState<{
    available: boolean;
    running: boolean;
    canDrawOverlays: boolean;
  }>({ available: false, running: false, canDrawOverlays: false });

  const onAndroid = isNativeAndroid();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/v1/mobile-usage/summary?period=${period}&date=${date}`);
      if (!res.ok) {
        setError(`Could not load mobile usage summary (HTTP ${res.status}).`);
        return;
      }
      const raw = (await res.json()) as Partial<MobileUsageSummary> | null;
      const defaultSettings: MobileUsageSummary['settings'] = {
        trackingEnabled: false,
        permissionStatus: onAndroid ? 'not-granted' : 'unavailable-web',
        autoSyncEnabled: false,
        dailyScreenLimitMinutes: 180,
        appCategoryRules: {},
        lastSyncedAt: null,
      };
      const defaultTotals: MobileUsageSummary['totals'] = {
        totalMinutes: 0,
        learningMinutes: 0,
        nonLearningMinutes: 0,
        automaticMinutes: 0,
        manualMinutes: 0,
        learningPct: 0,
      };
      const normalizedGuardian = normalizeGuardianConfig(raw?.settings?.guardianConfig, getIstNowParts().date);
      const nextLimit = raw?.settings?.dailyScreenLimitMinutes ?? 180;
      setGuardianDraft(normalizedGuardian);
      setDailyLimitDraft(nextLimit);
      setData({
        period: raw?.period || period,
        anchorDate: raw?.anchorDate || date,
        rangeStart: raw?.rangeStart || date,
        rangeEnd: raw?.rangeEnd || date,
        settings: { ...defaultSettings, ...(raw?.settings || {}), guardianConfig: normalizedGuardian },
        totals: { ...defaultTotals, ...(raw?.totals || {}) },
        byApp: Array.isArray(raw?.byApp) ? raw.byApp : [],
        byCategory: Array.isArray(raw?.byCategory) ? raw.byCategory : [],
        hourlySeries: Array.isArray(raw?.hourlySeries) ? raw.hourlySeries : [],
        dailySeries: Array.isArray(raw?.dailySeries) ? raw.dailySeries : [],
        records: Array.isArray(raw?.records) ? raw.records : [],
      });
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load mobile usage summary.');
    } finally {
      setLoading(false);
    }
  }, [period, date, onAndroid]);

  useEffect(() => {
    if (!onAndroid) return;
    getNativeGuardianStatus().then((st) => {
      setNativeGuardianState({
        available: st.available,
        running: st.running,
        canDrawOverlays: st.canDrawOverlays,
      });
    });
  }, [onAndroid]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onRefresh = () => {
      load();
    };
    window.addEventListener('careeros-mobile-usage-updated', onRefresh);
    return () => window.removeEventListener('careeros-mobile-usage-updated', onRefresh);
  }, [load]);

  const toggleTracking = async (next: boolean) => {
    let permissionStatus: 'granted' | 'not-granted' | 'unavailable-web' = onAndroid
      ? await checkNativeUsagePermission()
      : 'unavailable-web';
    const res = await authFetch('/api/v1/mobile-usage/settings', {
      method: 'PUT',
      body: JSON.stringify({ trackingEnabled: next, permissionStatus }),
    });
    if (res.ok) {
      toast.success(next ? 'Mobile tracking preference enabled' : 'Mobile tracking disabled');
      await load();
    }
  };

  const handleOpenAndroidSettings = async () => {
    const opened = await openNativeUsageSettings();
    if (!opened) {
      toast.info('Open Android Settings → Privacy / Apps → Special access → Usage access → CareerOS.');
    }
  };

  const handleSyncAndroidUsage = async () => {
    if (!onAndroid) {
      toast.info('Automatic UsageStats reading works inside the installed CareerOS Android APK.');
      return;
    }
    setSyncingNative(true);
    try {
      const perm = await checkNativeUsagePermission();
      await authFetch('/api/v1/mobile-usage/settings', {
        method: 'PUT',
        body: JSON.stringify({ permissionStatus: perm }),
      });
      if (perm !== 'granted') {
        toast.error('Grant Usage Access permission first to read measured Android screen time.');
        await load();
        return;
      }
      const items = await fetchNativeDailyUsage(date);
      if (items.length === 0) {
        toast.info('No foreground app usage returned for this date.');
        return;
      }
      const payload = items.map((it) => {
        const inferred = inferAppCategory(it.appName, it.packageName);
        const hSlot = typeof it.hourSlot === 'number' ? it.hourSlot : null;
        return {
          usageDate: it.usageDate || date,
          hourSlot: hSlot,
          packageName: it.packageName,
          appName: it.appName,
          category: inferred.category,
          isLearning: inferred.isLearning,
          durationMinutes: Math.max(1, Math.round(it.durationMinutes)),
          startTime: it.startTime || '',
          endTime: it.endTime || '',
          source: 'automatic' as const,
          clientMutationId: buildAutoUsageMutationId(it.usageDate || date, it.packageName, it.appName, hSlot),
        };
      });
      const res = await authFetch('/api/v1/mobile-usage/sync-batch', {
        method: 'POST',
        body: JSON.stringify({ records: payload }),
      });
      if (res.ok) {
        const j = await res.json();
        toast.success(`Synced ${j.inserted || 0} new · ${j.updated || 0} updated app records`);
        onDataChanged?.();
        await load();
      }
    } finally {
      setSyncingNative(false);
    }
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/v1/mobile-usage/records', {
      method: 'POST',
      body: JSON.stringify({
        usageDate: date,
        hourSlot: hourSlot === '' ? null : Number(hourSlot),
        appName: appName.trim(),
        category,
        isLearning,
        durationMinutes: Math.max(1, Math.min(1440, Number(durationMinutes) || 1)),
        source: 'manual',
        notes: notes.trim(),
      }),
    });
    if (res.ok) {
      toast.success('Manual app usage saved');
      setAddOpen(false);
      setAppName('');
      setNotes('');
      setHourSlot('');
      onDataChanged?.();
      await load();
    } else {
      const j = await res.json().catch(() => ({}));
      toast.error(j.error || 'Could not save entry');
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = parseUsageImportText(importText, date);
      if (parsed.length === 0) {
        toast.error('No valid rows found. Expected CSV: date,appName,minutes,category,hourSlot or JSON array.');
        return;
      }
      const res = await authFetch('/api/v1/mobile-usage/sync-batch', {
        method: 'POST',
        body: JSON.stringify({ records: parsed }),
      });
      if (res.ok) {
        const j = await res.json();
        toast.success(`Imported ${j.inserted} records (${j.skipped} duplicates skipped)`);
        setImportOpen(false);
        setImportText('');
        onDataChanged?.();
        await load();
      }
    } catch {
      toast.error('Could not parse import text. Check JSON/CSV formatting.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await authFetch(`/api/v1/mobile-usage/records/${deleteTarget.id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('Usage record deleted');
      setDeleteTarget(null);
      onDataChanged?.();
      await load();
    }
  };

  const saveGuardianRules = async (override?: Partial<FocusGuardianConfig>) => {
    setSavingGuardian(true);
    try {
      const nextGuardian = normalizeGuardianConfig(
        { ...guardianDraft, ...(override || {}) },
        getIstNowParts().date,
      );
      const nextLimit = Math.max(15, Math.min(1440, Math.round(Number(dailyLimitDraft) || 180)));
      const res = await authFetch('/api/v1/mobile-usage/settings', {
        method: 'PUT',
        body: JSON.stringify({
          dailyScreenLimitMinutes: nextLimit,
          guardianConfig: nextGuardian,
        }),
      });
      if (!res.ok) {
        toast.error('Could not save Focus Guardian rules.');
        return;
      }
      setGuardianDraft(nextGuardian);
      setDailyLimitDraft(nextLimit);
      const syncedNative = await syncNativeGuardianConfig(nextGuardian, nextLimit);
      if (onAndroid && syncedNative) {
        const st = await getNativeGuardianStatus();
        setNativeGuardianState({
          available: st.available,
          running: st.running,
          canDrawOverlays: st.canDrawOverlays,
        });
      }
      toast.success(
        nextGuardian.mode === 'off'
          ? 'Focus Guardian paused.'
          : onAndroid && syncedNative
            ? `Focus Guardian armed (${nextGuardian.mode} mode)`
            : 'Focus Guardian rules saved.',
      );
      window.dispatchEvent(new CustomEvent('careeros-mobile-usage-updated'));
      await load();
    } finally {
      setSavingGuardian(false);
    }
  };

  const quickGuardApp = async (targetAppName: string, targetPkg: string) => {
    const keyPkg = (targetPkg || '').trim().toLowerCase();
    const keyName = targetAppName.trim().toLowerCase();
    const existing = guardianDraft.guardedApps.find(
      (g) => (keyPkg && g.packageName.toLowerCase() === keyPkg) || g.appName.toLowerCase() === keyName,
    );
    let nextApps = guardianDraft.guardedApps;
    if (existing) {
      if (existing.enabled) {
        toast.info(`${targetAppName} is already guarded.`);
        return;
      }
      nextApps = guardianDraft.guardedApps.map((g) => (g.id === existing.id ? { ...g, enabled: true } : g));
    } else {
      nextApps = [
        ...guardianDraft.guardedApps,
        {
          id: `quick-${Date.now().toString(36)}-${keyName.replace(/[^a-z0-9]/g, '').slice(0, 12)}`,
          appName: targetAppName.slice(0, 60),
          packageName: targetPkg.slice(0, 140),
          enabled: true,
        },
      ];
    }
    const nextMode: GuardianMode = guardianDraft.mode === 'off' ? 'shield' : guardianDraft.mode;
    await saveGuardianRules({ guardedApps: nextApps, mode: nextMode });
  };

  const toggleGuardedApp = (id: string) => {
    setGuardianDraft((prev) => ({
      ...prev,
      guardedApps: prev.guardedApps.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
    }));
  };

  const removeGuardedApp = (id: string) => {
    setGuardianDraft((prev) => ({
      ...prev,
      guardedApps: prev.guardedApps.filter((a) => a.id !== id),
    }));
  };

  const addCustomGuardedApp = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customAppName.trim();
    if (!name) return;
    const preset = POPULAR_DISTRACTION_PRESETS.find((p) => p.appName.toLowerCase() === name.toLowerCase());
    const pkg = customAppPkg.trim() || preset?.packageName || '';
    const id = `custom-${Date.now().toString(36)}`;
    setGuardianDraft((prev) => ({
      ...prev,
      guardedApps: [
        ...prev.guardedApps,
        { id, appName: name.slice(0, 60), packageName: pkg.slice(0, 140), enabled: true },
      ],
    }));
    setCustomAppName('');
    setCustomAppPkg('');
  };

  const handleTestRescue = async () => {
    if (onAndroid && nativeGuardianState.available) {
      const ok = await triggerNativeRescueTest('Instagram', 2);
      if (ok) {
        toast.info('Rescue shield test triggered — opening in 2 seconds.');
        return;
      }
    }
    triggerInAppRescue({
      appName: guardianDraft.guardedApps.find((a) => a.enabled)?.appName || 'Instagram',
      continuousMinutes: guardianDraft.graceMinutes,
      mode: guardianDraft.mode === 'off' ? 'shield' : guardianDraft.mode,
      reason: 'manual_test',
    });
  };

  const focusMetrics = computeFocusScore({
    learningMinutes: data?.totals?.learningMinutes || 0,
    nonLearningMinutes: data?.totals?.nonLearningMinutes || 0,
    distractionBudgetMinutes: guardianDraft.distractionBudgetMinutes,
    rescuesCount: guardianDraft.rescuesCount,
    passesCount: guardianDraft.passesCount,
  });
  const scoreRingRadius = 38;
  const scoreCircumference = 2 * Math.PI * scoreRingRadius;
  const scoreOffset = scoreCircumference * (1 - focusMetrics.score / 100);
  const distractionUsed = data?.totals?.nonLearningMinutes || 0;
  const budgetLeft = Math.max(0, guardianDraft.distractionBudgetMinutes - distractionUsed);
  const overBudget = distractionUsed > guardianDraft.distractionBudgetMinutes;
  const screenPct = Math.min(100, Math.round(((data?.totals?.totalMinutes || 0) / Math.max(1, dailyLimitDraft)) * 100));

  const chartData =
    period === 'daily'
      ? (data?.hourlySeries || []).map((h) => ({
          label: `${String(h.hourSlot).padStart(2, '0')}h`,
          Learning: h.learningMinutes,
          'Non-Learning': h.nonLearningMinutes,
        }))
      : (data?.dailySeries || []).map((d) => ({
          label: d.label,
          Learning: d.learningMinutes,
          'Non-Learning': d.nonLearningMinutes,
        }));

  return (
    <div className="space-y-6">
      {!embedded ? (
        <PageHeader
          title="Mobile Usage & Screen Time"
          subtitle="Track learning vs non-learning phone time transparently with opt-in Android UsageStats or manual entry."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <SecondaryButton onClick={() => setImportOpen(true)}>
                <Upload className="w-4 h-4" /> Import CSV/JSON
              </SecondaryButton>
              <PrimaryButton onClick={() => setAddOpen(true)}>
                <Plus className="w-4 h-4" /> Log App Usage
              </PrimaryButton>
            </div>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#58635A] dark:text-[#96A198]">
            Screen time and per-app learning vs non-learning breakdown with opt-in Android UsageStats or manual log.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton onClick={() => setImportOpen(true)}>
              <Upload className="w-4 h-4" /> Import CSV/JSON
            </SecondaryButton>
            <PrimaryButton onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4" /> Log App Usage
            </PrimaryButton>
          </div>
        </div>
      )}

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* Focus Guardian & Distraction Rescue Command Center */}
      <SurfaceCard className="p-5 sm:p-6 space-y-5 border border-[#B9FF62]/25 bg-gradient-to-br from-white to-[#F5F9F1] dark:from-[#121613] dark:to-[#0C0F0D]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
                <circle cx="48" cy="48" r={scoreRingRadius} fill="none" stroke="currentColor" strokeWidth="7" className="text-[#E3E9E1] dark:text-[#212722]" />
                <circle
                  cx="48"
                  cy="48"
                  r={scoreRingRadius}
                  fill="none"
                  stroke={focusMetrics.tone === 'coral' ? '#FF7A3D' : focusMetrics.tone === 'amber' ? '#F59E0B' : '#B9FF62'}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={scoreCircumference}
                  strokeDashoffset={scoreOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-xl font-bold tabular-nums">{focusMetrics.score}</span>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#5A665C] dark:text-[#8E9890]">
                  Focus
                </span>
              </div>
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Shield className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                <h2 className="text-base sm:text-lg font-bold tracking-tight">Focus Guardian & Rescue Shield</h2>
              </div>
              <p className="text-xs sm:text-sm text-[#58635A] dark:text-[#98A39A]">
                {focusMetrics.grade} ·{' '}
                {overBudget
                  ? `${distractionUsed - guardianDraft.distractionBudgetMinutes}m over daily distraction budget`
                  : `${budgetLeft}m distraction budget left today`}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-mono tabular-nums">
                <span className="text-[#3B6B00] dark:text-[#B9FF62] flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  {guardianDraft.rescuesCount} rescues
                </span>
                <span className="text-[#4D584F] dark:text-[#B0BAB2]">
                  {guardianDraft.minutesSaved}m saved
                </span>
                <span className="text-[#C24A10] dark:text-[#FF7A3D] flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5" />
                  {guardianDraft.passesCount} passes
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                triggerInAppRescue({
                  appName: 'Distraction impulse',
                  mode: guardianDraft.mode === 'off' ? 'shield' : guardianDraft.mode,
                  reason: 'panic_button',
                })
              }
              className="min-h-[46px] px-4 rounded-2xl bg-[#FF7A3D] hover:bg-[#f06d30] text-[#0B0D0C] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition shadow-sm"
            >
              <ShieldAlert className="w-4 h-4" />
              Save Me Now
            </button>
            <SecondaryButton onClick={handleTestRescue} className="text-sm">
              Test Shield
            </SecondaryButton>
          </div>
        </div>

        {/* Daily Screen Limit Progress */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#5A665C] dark:text-[#98A39A]">
            <span>Daily Screen Limit</span>
            <span className="font-mono tabular-nums">
              {formatMinutes(data?.totals?.totalMinutes || 0)} / {formatMinutes(dailyLimitDraft)} ({screenPct}%)
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-[#E3E9E1] dark:bg-[#222823] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                screenPct >= 100 ? 'bg-[#FF7A3D]' : screenPct >= 80 ? 'bg-amber-400' : 'bg-[#B9FF62]'
              }`}
              style={{ width: `${screenPct}%` }}
            />
          </div>
        </div>

        {/* Shield Strictness Mode */}
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#5A665C] dark:text-[#8E9890]">
            Protection Mode
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {(
              [
                { id: 'off', label: 'Off', desc: 'Manual rescue only' },
                { id: 'nudge', label: 'Gentle Nudge', desc: 'High-priority alert' },
                { id: 'shield', label: 'Rescue Shield', desc: 'Breathing screen popup' },
                { id: 'lockdown', label: 'Lockdown', desc: '1m limit on distractions' },
              ] as Array<{ id: GuardianMode; label: string; desc: string }>
            ).map((opt) => {
              const active = guardianDraft.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGuardianDraft((p) => ({ ...p, mode: opt.id }))}
                  className={`min-h-[58px] p-3 rounded-2xl border text-left transition cursor-pointer ${
                    active
                      ? 'bg-[#B9FF62] border-[#B9FF62] text-[#0B0D0C]'
                      : 'bg-white/70 dark:bg-[#161A17] border-[#DCE2DB] dark:border-[#242B25] hover:border-[#B9FF62]/50'
                  }`}
                >
                  <div className="text-sm font-bold">{opt.label}</div>
                  <div className={`text-[11px] ${active ? 'text-[#1E2A0F]' : 'text-[#647066] dark:text-[#8E9890]'}`}>
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Budgets & Grace Timer */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Grace timer (minutes before rescue)">
            <select
              className={inputClass}
              value={guardianDraft.graceMinutes}
              onChange={(e) => setGuardianDraft((p) => ({ ...p, graceMinutes: Number(e.target.value) }))}
            >
              {[1, 2, 3, 5, 10, 15].map((m) => (
                <option key={m} value={m}>
                  {m} min{m === 1 ? '' : 's'}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Daily distraction budget (min)">
            <input
              type="number"
              min={10}
              max={480}
              className={inputClass}
              value={guardianDraft.distractionBudgetMinutes}
              onChange={(e) =>
                setGuardianDraft((p) => ({
                  ...p,
                  distractionBudgetMinutes: Math.max(10, Math.min(480, Number(e.target.value) || 45)),
                }))
              }
            />
          </Field>
          <Field label="Daily total screen limit (min)">
            <input
              type="number"
              min={15}
              max={1440}
              className={inputClass}
              value={dailyLimitDraft}
              onChange={(e) => setDailyLimitDraft(Math.max(15, Math.min(1440, Number(e.target.value) || 180)))}
            />
          </Field>
        </div>

        {/* Guarded Apps Chips */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#5A665C] dark:text-[#8E9890]">
              Guarded Distracting Apps ({guardianDraft.guardedApps.filter((a) => a.enabled).length} active)
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {guardianDraft.guardedApps.map((app) => (
              <div
                key={app.id}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  app.enabled
                    ? 'bg-[#0B0D0C] text-[#B9FF62] border-[#B9FF62]/50 dark:bg-[#B9FF62]/15 dark:text-[#B9FF62]'
                    : 'bg-white/60 dark:bg-[#161A17] text-[#647066] dark:text-[#8E9890] border-[#DCE2DB] dark:border-[#242B25]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleGuardedApp(app.id)}
                  className="cursor-pointer flex items-center gap-1.5"
                >
                  <span>{app.enabled ? '●' : '○'}</span>
                  <span>{app.appName}</span>
                </button>
                <button
                  type="button"
                  onClick={() => removeGuardedApp(app.id)}
                  aria-label={`Remove ${app.appName}`}
                  className="ml-1 opacity-60 hover:opacity-100 cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={addCustomGuardedApp} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 pt-1">
            <input
              type="text"
              value={customAppName}
              onChange={(e) => setCustomAppName(e.target.value)}
              placeholder="Add app name (e.g. Discord)"
              className={inputClass}
            />
            <input
              type="text"
              value={customAppPkg}
              onChange={(e) => setCustomAppPkg(e.target.value)}
              placeholder="Android pkg (optional, e.g. com.discord)"
              className={inputClass}
            />
            <SecondaryButton type="submit">Add App</SecondaryButton>
          </form>
        </div>

        {/* Save Bar & Native Status */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#E2E7E1] dark:border-[#222823]">
          <p className="text-xs text-[#5A665C] dark:text-[#98A39A] max-w-xl">
            {onAndroid
              ? nativeGuardianState.available
                ? nativeGuardianState.running
                  ? 'Background Android shield is running right now.'
                  : 'Native shield ready. Select a mode and tap Save Shield Rules to arm it.'
                : 'To enable automatic background app blocking on this phone, install the updated APK from GitHub Actions once (in-app rescue & roadmaps update automatically via OTA).'
              : 'On web, use Save Me Now or Test Shield anytime. Install the Android APK for automatic background app watching.'}
          </p>
          <PrimaryButton onClick={() => saveGuardianRules()} disabled={savingGuardian}>
            {savingGuardian ? 'Saving…' : 'Save Shield Rules'}
          </PrimaryButton>
        </div>
      </SurfaceCard>

      {/* Explicit Permission & Privacy Control */}
      <SurfaceCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
              Permission & Privacy Disclosure
            </h2>
            <p className="text-sm text-[#5A665C] dark:text-[#98A39A]">
              {onAndroid
                ? `Android UsageStats status: ${data?.settings?.permissionStatus || 'checking…'}`
                : 'Running on Web — browsers cannot monitor other mobile apps automatically. Use manual entry or import a real export.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton
              onClick={() => toggleTracking(!(data?.settings?.trackingEnabled))}
              className="text-sm"
            >
              {data?.settings?.trackingEnabled ? 'Disable Tracking' : 'Enable Opt-In Tracking'}
            </SecondaryButton>
            {onAndroid && (
              <>
                <SecondaryButton onClick={handleOpenAndroidSettings} className="text-sm">
                  Grant Usage Access
                </SecondaryButton>
                <PrimaryButton onClick={handleSyncAndroidUsage} disabled={syncingNative} className="text-sm">
                  <RefreshCw className={`w-4 h-4 ${syncingNative ? 'animate-spin' : ''}`} />
                  Sync Today
                </PrimaryButton>
              </>
            )}
          </div>
        </div>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm text-[#4D584F] dark:text-[#A4AEA6]">
          {USAGE_PRIVACY_POINTS.map((pt) => (
            <li key={pt} className="flex items-start gap-2">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#B9FF62] shrink-0" />
              <span>{pt}</span>
            </li>
          ))}
        </ul>
      </SurfaceCard>

      {/* Date & Period Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#E2E7E1] dark:border-[#242A25] bg-white dark:bg-[#141715] p-1">
          {(['daily', 'weekly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`min-h-[44px] px-4 py-1.5 rounded-lg text-sm font-semibold capitalize cursor-pointer transition ${
                period === p
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'text-[#5A665C] dark:text-[#98A39A]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <SecondaryButton onClick={() => setDate((d) => shiftIsoDate(d, period === 'daily' ? -1 : -7))}>
            Prev
          </SecondaryButton>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={`${inputClass} flex-1 sm:w-44`}
          />
          <SecondaryButton onClick={() => setDate((d) => shiftIsoDate(d, period === 'daily' ? 1 : 7))}>
            Next
          </SecondaryButton>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <SurfaceCard className="p-4 sm:p-5">
          <div className="text-xs text-[#647066] dark:text-[#8E9890] flex items-center justify-between">
            <span>Total Screen Time</span>
            <Smartphone className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {formatMinutes(data?.totals?.totalMinutes || 0)}
          </div>
          <div className="mt-1 text-xs text-[#647066] dark:text-[#8E9890]">
            {data ? `${data.rangeStart} – ${data.rangeEnd}` : ''}
          </div>
        </SurfaceCard>

        <SurfaceCard className="p-4 sm:p-5">
          <div className="text-xs text-[#647066] dark:text-[#8E9890]">Learning Usage</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#3B6B00] dark:text-[#B9FF62] tabular-nums">
            {formatMinutes(data?.totals?.learningMinutes || 0)}
          </div>
          <div className="mt-1 text-xs text-[#647066] dark:text-[#8E9890]">
            {data?.totals?.learningPct || 0}% of total
          </div>
        </SurfaceCard>

        <SurfaceCard className="p-4 sm:p-5">
          <div className="text-xs text-[#647066] dark:text-[#8E9890]">Non-Learning</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#C24A10] dark:text-[#FF7A3D] tabular-nums">
            {formatMinutes(data?.totals?.nonLearningMinutes || 0)}
          </div>
          <div className="mt-1 text-xs text-[#647066] dark:text-[#8E9890]">
            Social, entertainment & others
          </div>
        </SurfaceCard>

        <SurfaceCard className="p-4 sm:p-5">
          <div className="text-xs text-[#647066] dark:text-[#8E9890] flex items-center justify-between">
            <span>Measured vs Manual</span>
            <Clock className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
          </div>
          <div className="mt-2 text-sm font-mono tabular-nums space-y-1">
            <div>Auto: {formatMinutes(data?.totals?.automaticMinutes || 0)}</div>
            <div className="text-[#647066] dark:text-[#8E9890]">
              Manual: {formatMinutes(data?.totals?.manualMinutes || 0)}
            </div>
          </div>
        </SurfaceCard>
      </div>

      {/* Chart */}
      <SurfaceCard className="p-5 min-w-0">
        <h3 className="text-base font-semibold mb-4">
          {period === 'daily' ? 'Hour-by-Hour Phone Usage' : 'Weekly Daily Comparison'}
        </h3>
        {loading && !data ? (
          <p className="text-sm text-[#6E7A70]">Loading usage chart…</p>
        ) : (data?.totals?.totalMinutes || 0) === 0 ? (
          <p className="text-sm text-[#6E7A70] py-8 text-center">
            No mobile usage records saved for this period yet. Log an app manually or sync from Android.
          </p>
        ) : (
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#262E27" opacity={0.25} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#8E9890' }} />
                <YAxis tick={{ fontSize: 12, fill: '#8E9890' }} unit="m" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141715',
                    borderColor: '#2A312C',
                    borderRadius: 12,
                    color: '#F4F6F4',
                  }}
                />
                <Bar dataKey="Learning" stackId="a" fill="#B9FF62" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Non-Learning" stackId="a" fill="#FF7A3D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </SurfaceCard>

      {/* App Breakdown + Recent Records */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SurfaceCard className="p-5 space-y-3">
          <h3 className="text-base font-semibold">By Application</h3>
          {(data?.byApp || []).length === 0 ? (
            <p className="text-sm text-[#6E7A70]">No app totals yet.</p>
          ) : (
            <div className="space-y-3">
              {(data?.byApp || []).map((a) => {
                const totalMins = data?.totals?.totalMinutes || 0;
                const pct = totalMins ? Math.round((a.minutes / totalMins) * 100) : 0;
                const isGuarded = guardianDraft.guardedApps.some(
                  (g) =>
                    g.enabled &&
                    ((a.packageName && g.packageName.toLowerCase() === a.packageName.toLowerCase()) ||
                      g.appName.toLowerCase() === a.appName.toLowerCase()),
                );
                return (
                  <div key={`${a.appName}-${a.packageName}`} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm gap-2">
                      <span className="font-medium truncate">
                        {a.appName}{' '}
                        <span className="text-xs text-[#647066] dark:text-[#8E9890]">
                          · {a.category} · {a.isLearning ? 'Learning' : 'Non-Learning'}
                        </span>
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {!a.isLearning && (
                          <button
                            type="button"
                            onClick={() => quickGuardApp(a.appName, a.packageName)}
                            disabled={isGuarded || savingGuardian}
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                              isGuarded
                                ? 'bg-[#B9FF62]/15 text-[#3B6B00] dark:text-[#B9FF62] cursor-default'
                                : 'bg-[#FF7A3D]/15 text-[#C24A10] dark:text-[#FF7A3D] hover:bg-[#FF7A3D]/25'
                            }`}
                          >
                            {isGuarded ? 'Guarded' : 'Guard'}
                          </button>
                        )}
                        <span className="font-mono tabular-nums">
                          {formatMinutes(a.minutes)} ({pct}%)
                        </span>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${a.isLearning ? 'bg-[#B9FF62]' : 'bg-[#FF7A3D]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard className="p-5 space-y-3">
          <h3 className="text-base font-semibold">Recorded Entries</h3>
          {(data?.records || []).length === 0 ? (
            <p className="text-sm text-[#6E7A70]">No entries logged for this range.</p>
          ) : (
            <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621] max-h-80 overflow-y-auto">
              {(data?.records || []).map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium flex flex-wrap items-center gap-2">
                      <span className="truncate">{r.appName}</span>
                      <span
                        className={`text-xs font-semibold ${
                          r.source === 'automatic'
                            ? 'text-[#3B6B00] dark:text-[#B9FF62]'
                            : 'text-[#647066] dark:text-[#9AA39C]'
                        }`}
                      >
                        {r.source === 'automatic' ? 'Measured' : 'Manual'}
                      </span>
                    </div>
                    <div className="text-xs text-[#647066] dark:text-[#8E9890]">
                      {r.usageDate}
                      {r.hourSlot !== null ? ` · ${String(r.hourSlot).padStart(2, '0')}:00` : ''} · {r.category}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums">{formatMinutes(r.durationMinutes)}</span>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ id: r.id, appName: r.appName })}
                      aria-label={`Delete ${r.appName}`}
                      className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#7A857C] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      </div>

      {/* Manual Entry Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Log Manual App Usage">
        <form onSubmit={handleAddManual} className="space-y-4">
          <Field label="Application Name">
            <input
              className={inputClass}
              value={appName}
              onChange={(e) => {
                setAppName(e.target.value);
                const inferred = inferAppCategory(e.target.value);
                if (e.target.value.trim().length >= 3) {
                  setCategory(inferred.category);
                  setIsLearning(inferred.isLearning);
                }
              }}
              placeholder="e.g. LeetCode, YouTube, Instagram, GitHub"
              required
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Duration (minutes)">
              <input
                type="number"
                min={1}
                max={1440}
                className={inputClass}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                required
              />
            </Field>
            <Field label="Hour (optional 0–23)">
              <input
                type="number"
                min={0}
                max={23}
                className={inputClass}
                value={hourSlot}
                onChange={(e) => setHourSlot(e.target.value)}
                placeholder="All day"
              />
            </Field>
          </div>
          <Field label="Category">
            <select
              className={inputClass}
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setIsLearning(e.target.value !== 'Others');
              }}
            >
              {ACTIVITY_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
              <option value="System Design">System Design</option>
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={isLearning}
              onChange={(e) => setIsLearning(e.target.checked)}
              className="accent-[#B9FF62]"
            />
            Count as learning-related screen time
          </label>
          <Field label="Notes (optional)">
            <textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setAddOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Save Manual Entry</PrimaryButton>
          </div>
        </form>
      </Modal>

      {/* CSV/JSON Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Usage Export (CSV / JSON)"
        subtitle="Paste rows from Digital Wellbeing or your own export. Duplicates are skipped safely."
      >
        <form onSubmit={handleImport} className="space-y-4">
          <Field label="CSV (date,appName,minutes,category,hourSlot) or JSON">
            <textarea
              className={`${textareaClass} font-mono text-xs min-h-[160px]`}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={`2026-12-25,GitHub,45,Full-Stack Development,10\n2026-12-25,Instagram,30,Others,21`}
              required
            />
          </Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setImportOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Import Records</PrimaryButton>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete App Usage Record?"
        message={`Remove "${deleteTarget?.appName || ''}" from your mobile usage history?`}
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
