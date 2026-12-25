import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Smartphone } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { formatMinutes, getIstNowParts } from '../../lib/timeTrackerUtils.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

interface HomeMobileSummary {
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
    return () => {
      window.removeEventListener('careeros-time-tracker-updated', onUpdated);
      window.removeEventListener('careeros-sync-updated', onUpdated);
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

  return (
    <SurfaceCard className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 text-xs text-[#647066] dark:text-[#8E9890]">
          <Smartphone className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
          <span>Today’s Mobile Usage</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-3">
          <span className="font-mono text-2xl font-semibold tabular-nums">
            {formatMinutes(total)}
          </span>
          <span className="text-sm text-[#3B6B00] dark:text-[#B9FF62] tabular-nums">
            {formatMinutes(learning)} learning
          </span>
          <span className="text-sm text-[#C24A10] dark:text-[#FF7A3D] tabular-nums">
            {formatMinutes(nonLearning)} non-learning
          </span>
        </div>
        {(summary?.byApp || []).length > 0 && (
          <div className="text-xs text-[#647066] dark:text-[#8E9890] truncate">
            Top apps: {(summary?.byApp || []).slice(0, 3).map((a) => `${a.appName} (${formatMinutes(a.minutes)})`).join(' · ')}
          </div>
        )}
      </div>
      <Link
        to="/my-day?tab=mobile-usage"
        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-sm font-medium hover:border-[#B9FF62] transition whitespace-nowrap"
      >
        <span>Open Mobile Usage</span>
        <ArrowUpRight className="w-4 h-4" />
      </Link>
    </SurfaceCard>
  );
}
