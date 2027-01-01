import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3, CalendarCheck2, CalendarRange, HardDriveDownload, PieChart } from 'lucide-react';
import { PageHeader } from '../components/ui/Primitives.tsx';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import { DailyReviewPage } from './DailyReviewPage.tsx';
import { ReportsPage } from './ReportsPage.tsx';
import { AnalyticsPage } from './AnalyticsPage.tsx';
import { WeeklyScheduleGoalReview } from '../components/reports/WeeklyScheduleGoalReview.tsx';

export type ProgressTab = 'daily' | 'weekly-visual' | 'weekly' | 'monthly' | 'distribution';

function normalizeProgressTab(raw: string | null): ProgressTab {
  if (raw === 'weekly-visual' || raw === 'weekly' || raw === 'monthly' || raw === 'distribution') {
    return raw;
  }
  return 'daily';
}

const TABS: Array<{ id: ProgressTab; label: string; icon: typeof CalendarCheck2 }> = [
  { id: 'daily', label: 'Daily Reports', icon: CalendarCheck2 },
  { id: 'weekly-visual', label: 'Weekly Grid & Goals', icon: CalendarRange },
  { id: 'weekly', label: 'Weekly Reports', icon: CalendarRange },
  { id: 'monthly', label: 'Monthly Reports', icon: BarChart3 },
  { id: 'distribution', label: 'Time Distribution', icon: PieChart },
];

export function ProgressPage({
  refreshKey,
  onDataChanged,
}: {
  refreshKey: number;
  onDataChanged: () => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<ProgressTab>(() => normalizeProgressTab(searchParams.get('tab')));

  useEffect(() => {
    setTab(normalizeProgressTab(searchParams.get('tab')));
  }, [searchParams]);

  const selectTab = (next: ProgressTab) => {
    setTab(next);
    const params = new URLSearchParams(searchParams);
    if (next === 'daily') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  return (
    <div className="space-y-6 pb-20">
      <PageHeader
        title="Progress & Reports"
        subtitle="Review verified daily reports, weekly and monthly rollups, and category time distribution."
        action={
          <Link
            to="/reports?tab=backups"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] bg-white dark:bg-[#141715] text-xs font-semibold hover:bg-[#EDF1EC] dark:hover:bg-[#191F1B] transition whitespace-nowrap"
          >
            <HardDriveDownload className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Backups &amp; Sync</span>
          </Link>
        }
      />

      <div className="flex overflow-x-auto no-scrollbar snap-x flex-nowrap sm:flex-wrap gap-2 border-b border-[#EAEEE9] dark:border-[#202621] pb-3.5 -mx-1 px-1">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`snap-start inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                active
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <ErrorBoundary resetKey={tab} compact fallbackTitle="Could not display this report tab">
        {tab === 'daily' && <DailyReviewPage onDataChanged={onDataChanged} embedded />}
        {tab === 'weekly-visual' && <WeeklyScheduleGoalReview refreshKey={refreshKey} />}
        {tab === 'weekly' && <ReportsPage forcedTab="weekly" embedded />}
        {tab === 'monthly' && <ReportsPage forcedTab="monthly" embedded />}
        {tab === 'distribution' && <AnalyticsPage refreshKey={refreshKey} embedded />}
      </ErrorBoundary>
    </div>
  );
}
