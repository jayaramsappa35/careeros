import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { TimeTrackerDayResponse } from '../../types/timeTracker.ts';
import { CATEGORY_META, formatMinutes, getIstNowParts } from '../../lib/timeTrackerUtils.ts';
import { getCachedTimeTrackerDay, rebuildDaySnapshotWithEntries } from '../../lib/timeTrackerOffline.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

export function TimeTrackerHomeStrip({ refreshKey }: { refreshKey: number }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const today = getIstNowParts().date;
  const [data, setData] = useState<TimeTrackerDayResponse>(() =>
    rebuildDaySnapshotWithEntries(null, today, []),
  );
  const [liveTick, setLiveTick] = useState(0);

  useEffect(() => {
    const onUpdated = () => setLiveTick((t) => t + 1);
    const onVisible = () => {
      if (document.visibilityState === 'visible') setLiveTick((t) => t + 1);
    };
    window.addEventListener('careeros-time-tracker-updated', onUpdated);
    window.addEventListener('careeros-sync-updated', onUpdated);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('careeros-time-tracker-updated', onUpdated);
      window.removeEventListener('careeros-sync-updated', onUpdated);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    let active = true;
    getCachedTimeTrackerDay(userId, today)
      .then((cached) => {
        if (active && cached && Array.isArray(cached.categoryTotals)) {
          setData(cached);
        }
      })
      .catch(() => {});

    authFetch(`/api/v1/time-tracker/day?date=${encodeURIComponent(today)}`)
      .then(async (r) => {
        if (!r.ok || r.headers.get('x-careeros-source') === 'local-db') return null;
        const json = (await r.json()) as Partial<TimeTrackerDayResponse>;
        return json && Array.isArray(json.categoryTotals) ? (json as TimeTrackerDayResponse) : null;
      })
      .then((d) => {
        if (active && d) setData(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [refreshKey, liveTick, today, userId]);

  const categoryTotals = Array.isArray(data.categoryTotals)
    ? data.categoryTotals
    : rebuildDaySnapshotWithEntries(null, today, []).categoryTotals;

  return (
    <SurfaceCard className="p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
          <h2 className="text-base font-bold font-display">24-Hour Day Snapshot</h2>
          <span className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
            ({formatMinutes(data.totalRecordedMinutes || 0)} recorded · {data.pendingHoursCount || 0} pending)
          </span>
        </div>
        <Link
          to="/my-day?tab=timeline"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline whitespace-nowrap"
        >
          <span>Open 24h Timeline</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-sm">
        {categoryTotals.map((ct) => {
          const meta = CATEGORY_META[ct.category];
          if (!meta) return null;
          return (
            <div
              key={ct.category}
              className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold truncate">{meta.shortLabel}</span>
                <span className="font-mono text-xs tabular-nums text-[#58635A] dark:text-[#9AA39C]">
                  {ct.percentage}%
                </span>
              </div>
              <div className="font-mono text-base font-bold tabular-nums">{formatMinutes(ct.minutes)}</div>
              <div className="h-1.5 rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                <div
                  className={`h-full rounded-full ${meta.barClass}`}
                  style={{ width: `${ct.percentage}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </SurfaceCard>
  );
}
