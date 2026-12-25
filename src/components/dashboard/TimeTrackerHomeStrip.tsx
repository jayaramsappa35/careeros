import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { TimeTrackerDayResponse } from '../../types/timeTracker.ts';
import { CATEGORY_META, formatMinutes, getIstNowParts } from '../../lib/timeTrackerUtils.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

export function TimeTrackerHomeStrip({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<TimeTrackerDayResponse | null>(null);
  const [liveTick, setLiveTick] = useState(0);
  const today = getIstNowParts().date;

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
    authFetch(`/api/v1/time-tracker/day?date=${encodeURIComponent(today)}`)
      .then((r) => (r.ok && r.headers.get('x-careeros-source') !== 'local-db' ? r.json() : null))
      .then((d: TimeTrackerDayResponse | null) => {
        if (active && d) setData(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [refreshKey, liveTick, today]);

  if (!data) return null;

  return (
    <SurfaceCard className="p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
          <h2 className="text-base font-bold font-display">24-Hour Day Snapshot</h2>
          <span className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
            ({formatMinutes(data.totalRecordedMinutes)} recorded · {data.pendingHoursCount} pending)
          </span>
        </div>
        <Link
          to="/my-day?tab=timeline"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline"
        >
          <span>Open 24h Timeline</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-sm">
        {data.categoryTotals.map((ct) => (
          <div
            key={ct.category}
            className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold truncate">{CATEGORY_META[ct.category].shortLabel}</span>
              <span className="font-mono text-xs tabular-nums text-[#58635A] dark:text-[#9AA39C]">
                {ct.percentage}%
              </span>
            </div>
            <div className="font-mono text-base font-bold tabular-nums">{formatMinutes(ct.minutes)}</div>
            <div className="h-1.5 rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
              <div
                className={`h-full rounded-full ${CATEGORY_META[ct.category].barClass}`}
                style={{ width: `${ct.percentage}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </SurfaceCard>
  );
}
