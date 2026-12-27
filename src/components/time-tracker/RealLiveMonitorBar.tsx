import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Eye,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import {
  checkNativeUsagePermission,
  fetchNativeDailyUsage,
  isNativeAndroid,
  openNativeUsageSettings,
} from '../../lib/mobileUsage.ts';
import { getNativeGuardianStatus } from '../../lib/nativeGuardian.ts';
import { formatHourSlot, formatMinutes, getIstNowParts } from '../../lib/timeTrackerUtils.ts';
import { SecondaryButton } from '../ui/Primitives.tsx';

export interface ActivePlanBlockInfo {
  hourSlot: number;
  title: string;
  category: string;
  plannedMinutes: number;
  done: boolean;
}

interface RealLiveMonitorBarProps {
  currentPlanBlock: ActivePlanBlockInfo | null;
  todayLoggedMinutes: number;
  todayPlannedMinutes: number;
  onSyncComplete?: () => void;
}

function formatClockIst(): { timeText: string; secsLeftInHour: number; hour: number; minute: number; date: string } {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const hh = Number(parts.find((p) => p.type === 'hour')?.value || '0');
  const mm = Number(parts.find((p) => p.type === 'minute')?.value || '0');
  const ss = Number(parts.find((p) => p.type === 'second')?.value || '0');
  const secsLeftInHour = Math.max(0, 3600 - (mm * 60 + ss));
  return {
    timeText: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`,
    secsLeftInHour,
    hour: hh,
    minute: mm,
    date: getIstNowParts().date,
  };
}

function formatCountdown(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function RealLiveMonitorBar({
  currentPlanBlock,
  todayLoggedMinutes,
  todayPlannedMinutes,
  onSyncComplete,
}: RealLiveMonitorBarProps) {
  const onAndroid = isNativeAndroid();
  const [clock, setClock] = useState(() => formatClockIst());
  const [monitoring, setMonitoring] = useState(true);
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true,
  );
  const [activeSessionSeconds, setActiveSessionSeconds] = useState(0);
  const [awaySeconds, setAwaySeconds] = useState(0);
  const [idleWarning, setIdleWarning] = useState(false);
  const lastActivityRef = useRef<number>(Date.now());

  // Real device/backend mobile usage telemetry
  const [phoneTotalMin, setPhoneTotalMin] = useState<number | null>(null);
  const [phoneLearningMin, setPhoneLearningMin] = useState<number>(0);
  const [phoneDistractionMin, setPhoneDistractionMin] = useState<number>(0);
  const [permissionState, setPermissionState] = useState<'granted' | 'not-granted' | 'unavailable-web'>(
    onAndroid ? 'not-granted' : 'unavailable-web',
  );
  const [guardianRunning, setGuardianRunning] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');

  // Load persisted daily foreground monitor seconds so refreshes don't wipe real tracking
  useEffect(() => {
    try {
      const savedKey = `careeros_live_monitor_${getIstNowParts().date}`;
      const raw = localStorage.getItem(savedKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { active?: number; away?: number };
        if (typeof parsed.active === 'number') setActiveSessionSeconds(parsed.active);
        if (typeof parsed.away === 'number') setAwaySeconds(parsed.away);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Track real browser/WebView presence + user interaction
  useEffect(() => {
    const bumpActivity = () => {
      lastActivityRef.current = Date.now();
      setIdleWarning(false);
    };
    const onVis = () => {
      const vis = document.visibilityState === 'visible';
      setTabVisible(vis);
      if (vis) lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', bumpActivity, { passive: true });
    window.addEventListener('keydown', bumpActivity, { passive: true });
    window.addEventListener('scroll', bumpActivity, { passive: true });
    window.addEventListener('touchstart', bumpActivity, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pointerdown', bumpActivity);
      window.removeEventListener('keydown', bumpActivity);
      window.removeEventListener('scroll', bumpActivity);
      window.removeEventListener('touchstart', bumpActivity);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Real 1-second ticking clock & active/away counter
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextClock = formatClockIst();
      setClock(nextClock);
      if (!monitoring) return;

      const idleMs = Date.now() - lastActivityRef.current;
      const isIdle = idleMs > 3 * 60 * 1000; // 3m real inactivity threshold
      setIdleWarning(tabVisible && isIdle);

      if (tabVisible && !isIdle) {
        setActiveSessionSeconds((prev) => {
          const val = prev + 1;
          if (val % 10 === 0) {
            try {
              localStorage.setItem(
                `careeros_live_monitor_${nextClock.date}`,
                JSON.stringify({ active: val, away: awaySeconds }),
              );
            } catch {
              // ignore
            }
          }
          return val;
        });
      } else {
        setAwaySeconds((prev) => {
          const val = prev + 1;
          if (val % 10 === 0) {
            try {
              localStorage.setItem(
                `careeros_live_monitor_${nextClock.date}`,
                JSON.stringify({ active: activeSessionSeconds, away: val }),
              );
            } catch {
              // ignore
            }
          }
          return val;
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [monitoring, tabVisible, activeSessionSeconds, awaySeconds]);

  const loadLiveUsageSummary = useCallback(async () => {
    try {
      const today = getIstNowParts().date;
      if (onAndroid) {
        const perm = await checkNativeUsagePermission();
        setPermissionState(perm);
        const gs = await getNativeGuardianStatus();
        setGuardianRunning(gs.running);
        if (perm === 'granted') {
          const native = await fetchNativeDailyUsage(today);
          const total = native.reduce((s, x) => s + x.durationMinutes, 0);
          const learning = native
            .filter((x) => /github|docs|youtube|cursor|code|termux|careeros|obsidian|notion/i.test(`${x.appName} ${x.packageName}`))
            .reduce((s, x) => s + x.durationMinutes, 0);
          setPhoneTotalMin(total);
          setPhoneLearningMin(learning);
          setPhoneDistractionMin(Math.max(0, total - learning));
          return;
        }
      }

      const res = await authFetch(`/api/v1/mobile-usage/summary?period=daily&date=${today}`);
      if (res.ok) {
        const json = (await res.json()) as {
          totals?: { totalMinutes?: number; learningMinutes?: number; nonLearningMinutes?: number };
          settings?: { permissionStatus?: 'granted' | 'not-granted' | 'unavailable-web' };
        };
        setPhoneTotalMin(json.totals?.totalMinutes ?? 0);
        setPhoneLearningMin(json.totals?.learningMinutes ?? 0);
        setPhoneDistractionMin(json.totals?.nonLearningMinutes ?? 0);
        if (json.settings?.permissionStatus) setPermissionState(json.settings.permissionStatus);
      }
    } catch {
      // keep existing state cleanly offline
    }
  }, [onAndroid]);

  useEffect(() => {
    loadLiveUsageSummary();
    const interval = window.setInterval(loadLiveUsageSummary, 60_000);
    return () => window.clearInterval(interval);
  }, [loadLiveUsageSummary]);

  const handleSyncNow = async () => {
    setSyncing(true);
    setSyncMsg('');
    try {
      if (onAndroid && permissionState !== 'granted') {
        await openNativeUsageSettings();
        setSyncMsg('Grant Usage Access in Android Settings, then tap Sync again.');
        return;
      }
      await loadLiveUsageSummary();
      onSyncComplete?.();
      setSyncMsg(`Synced at ${formatClockIst().timeText} IST`);
    } finally {
      setSyncing(false);
    }
  };

  const activeMin = Math.floor(activeSessionSeconds / 60);
  const awayMin = Math.floor(awaySeconds / 60);
  const isStudyBlock = Boolean(
    currentPlanBlock &&
      /ai|full-stack|dsa|communication|learning|study|coding|project/i.test(currentPlanBlock.category),
  );
  const driftDetected =
    (monitoring && (!tabVisible || idleWarning) && isStudyBlock && !currentPlanBlock?.done) ||
    (isStudyBlock && phoneDistractionMin >= 45);

  const adherencePct =
    todayPlannedMinutes > 0
      ? Math.min(100, Math.round((todayLoggedMinutes / todayPlannedMinutes) * 100))
      : 0;

  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition ${
        driftDetected
          ? 'border-[#FF7A3D]/60 bg-[#FF7A3D]/8'
          : 'border-[#6EA900]/45 bg-[#F4FAF0] dark:bg-[#111711]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              !monitoring
                ? 'bg-[#8E9890]'
                : driftDetected
                  ? 'bg-[#FF7A3D] animate-pulse'
                  : 'bg-[#63B000] dark:bg-[#B9FF62] animate-pulse'
            }`}
          />
          <div>
            <div className="text-sm font-bold flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>Real Live Monitor · {clock.timeText} IST</span>
            </div>
            <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
              {currentPlanBlock
                ? `Current hour (${formatHourSlot(currentPlanBlock.hourSlot)}): ${currentPlanBlock.title || currentPlanBlock.category} · ${formatCountdown(clock.secsLeftInHour)} left`
                : `Hour ${formatHourSlot(clock.hour)} · ${formatCountdown(clock.secsLeftInHour)} remaining`}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SecondaryButton
            type="button"
            className="min-h-[38px] text-xs px-3"
            onClick={() => setMonitoring((v) => !v)}
          >
            {monitoring ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{monitoring ? 'Pause Monitor' : 'Resume Monitor'}</span>
          </SecondaryButton>
          <SecondaryButton
            type="button"
            className="min-h-[38px] text-xs px-3"
            disabled={syncing}
            onClick={handleSyncNow}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{onAndroid && permissionState !== 'granted' ? 'Enable Usage Access' : 'Sync Usage'}</span>
          </SecondaryButton>
        </div>
      </div>

      {/* Real-time telemetry metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#58635A] dark:text-[#9AA39C]">
            <Eye className="w-3.5 h-3.5 text-[#3E6E00] dark:text-[#B9FF62]" />
            <span>Active In-App Today</span>
          </div>
          <div className="text-lg font-bold tabular-nums mt-1">{formatMinutes(activeMin)}</div>
          <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C] tabular-nums">
            {awayMin}m idle / background
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#58635A] dark:text-[#9AA39C]">
            <Smartphone className="w-3.5 h-3.5 text-[#3B82F6]" />
            <span>Real Phone Usage</span>
          </div>
          <div className="text-lg font-bold tabular-nums mt-1">
            {phoneTotalMin !== null ? formatMinutes(phoneTotalMin) : '—'}
          </div>
          <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C] tabular-nums">
            {phoneLearningMin}m learning · {phoneDistractionMin}m other
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#58635A] dark:text-[#9AA39C]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Plan Adherence</span>
          </div>
          <div className="text-lg font-bold tabular-nums mt-1">{adherencePct}%</div>
          <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C] tabular-nums">
            {formatMinutes(todayLoggedMinutes)} / {formatMinutes(todayPlannedMinutes)} logged
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-3">
          <div className="text-[11px] font-semibold text-[#58635A] dark:text-[#9AA39C]">
            Native Android Guard
          </div>
          <div className="text-sm font-bold mt-1.5">
            {onAndroid
              ? guardianRunning
                ? 'Active Guard ON'
                : permissionState === 'granted'
                  ? 'Usage Sync Ready'
                  : 'Needs Permission'
              : 'Web Presence Live'}
          </div>
          <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C] truncate">
            {syncMsg || (onAndroid ? 'Real UsageStats API' : 'Tab visibility + idle timer')}
          </div>
        </div>
      </div>

      {driftDetected && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FF7A3D]/15 border border-[#FF7A3D]/45 px-3.5 py-2 text-xs text-[#9A3412] dark:text-[#FFB08A]">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {idleWarning
                ? 'Idle over 3m during a planned study hour — refocus on your active block.'
                : !tabVisible
                  ? 'App moved to background during a planned focus hour.'
                  : `High distraction detected (${phoneDistractionMin}m non-learning phone usage today).`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              lastActivityRef.current = Date.now();
              setIdleWarning(false);
            }}
            className="font-bold underline cursor-pointer"
          >
            I&apos;m back on track
          </button>
        </div>
      )}
    </div>
  );
}
