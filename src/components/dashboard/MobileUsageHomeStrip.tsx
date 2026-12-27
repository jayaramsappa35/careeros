import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Shield, ShieldAlert, Smartphone, Sparkles } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { formatMinutes, getIstNowParts } from '../../lib/timeTrackerUtils.ts';
import {
  computeFocusScore,
  normalizeGuardianConfig,
  triggerInAppRescue,
  type FocusGuardianConfig,
} from '../../lib/nativeGuardian.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

interface HomeMobileSummary {
  settings?: {
    dailyScreenLimitMinutes?: number;
    guardianConfig?: FocusGuardianConfig;
  };
  totals: {
    totalMinutes: number;
    learningMinutes: number;
    nonLearningMinutes: number;
    automaticMinutes: number;
    manualMinutes: number;
    learningPct: number;
  };
  byApp: Array<{ appName: string; minutes: number; isLearning: boolean }>;
}

export function MobileUsageHomeStrip({ refreshKey }: { refreshKey: number }) {
  const [summary, setSummary] = useState<HomeMobileSummary | null>(null);
  const [liveTick, setLiveTick] = useState(0);

  useEffect(() => {
    const onUpdated = () => setLiveTick((t) => t + 1);
    window.addEventListener('careeros-time-tracker-updated', onUpdated);
    window.addEventListener('careeros-sync-updated', onUpdated);
    window.addEventListener('careeros-mobile-usage-updated', onUpdated);
    return () => {
      window.removeEventListener('careeros-time-tracker-updated', onUpdated);
      window.removeEventListener('careeros-sync-updated', onUpdated);
      window.removeEventListener('careeros-mobile-usage-updated', onUpdated);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const today = getIstNowParts().date;
    authFetch(`/api/v1/mobile-usage/summary?period=daily&date=${today}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.totals) setSummary(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [refreshKey, liveTick]);

  const total = summary?.totals?.totalMinutes || 0;
  const learning = summary?.totals?.learningMinutes || 0;
  const nonLearning = summary?.totals?.nonLearningMinutes || 0;
  const guardian = normalizeGuardianConfig(summary?.settings?.guardianConfig, getIstNowParts().date);
  const focus = computeFocusScore({
    learningMinutes: learning,
    nonLearningMinutes: nonLearning,
    distractionBudgetMinutes: guardian.distractionBudgetMinutes,
    rescuesCount: guardian.rescuesCount,
    passesCount: guardian.passesCount,
  });
  const budgetLeft = Math.max(0, guardian.distractionBudgetMinutes - nonLearning);
  const overBudget = nonLearning > guardian.distractionBudgetMinutes;

  return (
    <SurfaceCard className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-1.5 min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#647066] dark:text-[#8E9890]">
          <Smartphone className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
          <span>Today’s Mobile Usage & Focus Shield</span>
          <span
            className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums ${
              focus.tone === 'coral'
                ? 'text-[#C24A10] dark:text-[#FF7A3D]'
                : focus.tone === 'amber'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-[#3B6B00] dark:text-[#B9FF62]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            {focus.score}/100 ({focus.grade})
          </span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-mono text-2xl font-semibold tabular-nums">
            {formatMinutes(total)}
          </span>
          <span className="text-sm text-[#3B6B00] dark:text-[#B9FF62] tabular-nums">
            {formatMinutes(learning)} learning
          </span>
          <span className="text-sm text-[#C24A10] dark:text-[#FF7A3D] tabular-nums">
            {formatMinutes(nonLearning)} distraction
          </span>
          <span className="text-xs text-[#647066] dark:text-[#8E9890] tabular-nums">
            {overBudget
              ? `${nonLearning - guardian.distractionBudgetMinutes}m over budget`
              : `${budgetLeft}m budget left`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#647066] dark:text-[#8E9890]">
          {(guardian.rescuesCount > 0 || guardian.mode !== 'off') && (
            <span className="inline-flex items-center gap-1 text-[#3B6B00] dark:text-[#B9FF62]">
              <Sparkles className="w-3.5 h-3.5" />
              {guardian.rescuesCount} rescues · {guardian.minutesSaved}m saved
              {guardian.mode !== 'off' ? ` · ${guardian.mode} armed` : ''}
            </span>
          )}
          {(summary?.byApp || []).length > 0 && (
            <span className="truncate">
              Top: {(summary?.byApp || []).slice(0, 3).map((a) => `${a.appName} (${formatMinutes(a.minutes)})`).join(' · ')}
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() =>
            triggerInAppRescue({
              appName: (summary?.byApp || []).find((a) => !a.isLearning)?.appName || 'Distraction impulse',
              mode: guardian.mode === 'off' ? 'shield' : guardian.mode,
              reason: 'dashboard_rescue',
            })
          }
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-[#FF7A3D] hover:bg-[#f06d30] text-[#0B0D0C] text-sm font-bold transition whitespace-nowrap cursor-pointer"
        >
          <ShieldAlert className="w-4 h-4" />
          <span>Save Me</span>
        </button>
        <Link
          to="/my-day?tab=mobile-usage"
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-sm font-medium hover:border-[#B9FF62] transition whitespace-nowrap"
        >
          <span>Shield Settings</span>
          <ArrowUpRight className="w-4 h-4" />
        </Link>
      </div>
    </SurfaceCard>
  );
}
