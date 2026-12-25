import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchWithOfflineCache } from '../lib/syncEngine.ts';
import type { TimelineEntry } from '../types/career.ts';
import {
  EmptyState,
  ErrorBanner,
  formatShortDate,
  OfflineNotice,
  PageHeader,
  SkeletonRows,
  SurfaceCard,
} from '../components/ui/Primitives.tsx';

const FILTERS = ['all', 'Activity', 'Learning', 'Project', 'Achievement', 'Communication', 'Application', 'Networking'];

export function TimelinePage({ refreshKey }: { refreshKey: number }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const [items, setItems] = useState<TimelineEntry[]>([]);
  const [filter, setFilter] = useState('all');
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchWithOfflineCache<{ items: TimelineEntry[] }>(
      userId,
      `timeline:${filter}`,
      `/api/v1/timeline?type=${encodeURIComponent(filter)}`,
    )
      .then((res) => {
        if (!active) return;
        setItems(res.data.items ?? []);
        setFromCache(res.fromCache);
        setCachedAt(res.cachedAt);
        setError('');
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'Failed to load timeline.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, refreshKey, userId]);

  return (
    <div>
      <PageHeader
        title="Career Timeline"
        subtitle="Chronological historical record combining your activities, learning sessions, projects, achievements, and career outreach."
      />

      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-5">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
              filter === f
                ? 'bg-[#B9FF62] text-[#0B0D0C]'
                : 'bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] text-[#556157] dark:text-[#9AA39C]'
            }`}
          >
            {f === 'all' ? 'All Records' : f}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {loading ? (
        <SkeletonRows count={5} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No timeline events yet"
          description="As you log activities, study sessions, projects, and achievements, they appear here in chronological order."
        />
      ) : (
        <SurfaceCard className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
          {items.map((item) => (
            <Link
              key={item.id}
              to={item.route}
              className="block p-4 sm:p-5 hover:bg-[#F7FAF6] dark:hover:bg-[#181C19] transition"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <div className="text-sm font-semibold">{item.title}</div>
                <div className="font-mono text-xs text-[#6E7A70] tabular-nums shrink-0">
                  {formatShortDate(item.date)}
                </div>
              </div>
              <div className="mt-1 text-xs text-[#5E6A60] dark:text-[#9AA39C]">
                {item.kind} · {item.subtitle}
              </div>
              {item.detail && (
                <p className="mt-2 text-sm text-[#424D44] dark:text-[#C0C8C1] line-clamp-2">{item.detail}</p>
              )}
            </Link>
          ))}
        </SurfaceCard>
      )}
    </div>
  );
}
