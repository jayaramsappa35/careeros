import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, Bell, BellRing, CalendarClock, Clock, MoonStar, Smartphone } from 'lucide-react';
import { useReminders } from '../context/ReminderContext.tsx';
import { PageHeader, PrimaryButton, SecondaryButton } from '../components/ui/Primitives.tsx';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import { TimeTrackerPage } from './TimeTrackerPage.tsx';
import { AccountabilityPage } from './AccountabilityPage.tsx';
import { MobileUsagePage } from './MobileUsagePage.tsx';
import { ActivitiesPage } from './ActivitiesPage.tsx';
import { Daily24HourPlanPanel } from '../components/time-tracker/Daily24HourPlanPanel.tsx';
import { EveningWrapUpModal } from '../components/time-tracker/EveningWrapUpModal.tsx';
import { getIstNowParts } from '../lib/timeTrackerUtils.ts';

export type MyDayTab = 'plan-24h' | 'timeline' | 'check-ins' | 'mobile-usage' | 'activities';

function normalizeMyDayTab(raw: string | null): MyDayTab {
  if (raw === 'plan-24h' || raw === 'check-ins' || raw === 'mobile-usage' || raw === 'activities') {
    return raw;
  }
  return 'timeline';
}

const TABS: Array<{ id: MyDayTab; label: string; icon: typeof Clock }> = [
  { id: 'plan-24h', label: '24-Hour Plan & Templates', icon: CalendarClock },
  { id: 'timeline', label: '24-hour timeline', icon: Clock },
  { id: 'check-ins', label: 'Hourly check-ins', icon: BellRing },
  { id: 'mobile-usage', label: 'Mobile app usage', icon: Smartphone },
  { id: 'activities', label: 'Daily activity records', icon: Activity },
];

export function MyDayPage({ onDataChanged }: { onDataChanged: () => void }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const reminders = useReminders();
  const [tab, setTab] = useState<MyDayTab>(() => normalizeMyDayTab(searchParams.get('tab')));
  const [wrapUpOpen, setWrapUpOpen] = useState(false);
  const [wrapUpDate, setWrapUpDate] = useState(() => getIstNowParts().date);

  useEffect(() => {
    setTab(normalizeMyDayTab(searchParams.get('tab')));
    if (searchParams.get('wrapup') === '1') {
      setWrapUpDate(getIstNowParts().date);
      setWrapUpOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('wrapup');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const selectTab = (next: MyDayTab) => {
    setTab(next);
    const params = new URLSearchParams(searchParams);
    if (next === 'timeline') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  const openWrapUp = (targetDate?: string) => {
    setWrapUpDate(targetDate || getIstNowParts().date);
    setWrapUpOpen(true);
  };

  return (
    <div className="space-y-6 pb-20">
      <PageHeader
        title="Today"
        subtitle="Plan your 24 hours with reusable templates, log linked project work fast, and wrap up your day in 5 minutes."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <PrimaryButton type="button" onClick={() => openWrapUp()} className="min-h-[44px] text-xs">
              <MoonStar className="w-3.5 h-3.5" />
              <span>5-Min Wrap-Up</span>
            </PrimaryButton>
            <SecondaryButton type="button" onClick={reminders.openCheckIn} className="min-h-[44px] text-xs">
              <BellRing className="w-3.5 h-3.5 text-[#FF7A3D]" />
              <span>Quick Check-In</span>
            </SecondaryButton>
            <Link
              to="/settings#notifications"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] bg-white dark:bg-[#141715] text-xs font-semibold hover:bg-[#EDF1EC] dark:hover:bg-[#191F1B] transition whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>Alerts</span>
            </Link>
          </div>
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
              {item.id === 'check-ins' && reminders.overdueCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-[#FF7A3D] text-[#0B0D0C] text-[11px] font-bold tabular-nums">
                  {reminders.overdueCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <ErrorBoundary resetKey={tab} compact fallbackTitle="Could not display this Today section">
        {tab === 'plan-24h' && (
          <Daily24HourPlanPanel onLoggedEntry={onDataChanged} onOpenWrapUp={openWrapUp} />
        )}
        {tab === 'timeline' && <TimeTrackerPage onDataChanged={onDataChanged} embedded />}
        {tab === 'check-ins' && <AccountabilityPage onDataChanged={onDataChanged} embedded />}
        {tab === 'mobile-usage' && <MobileUsagePage onDataChanged={onDataChanged} embedded />}
        {tab === 'activities' && <ActivitiesPage onDataChanged={onDataChanged} embedded />}
      </ErrorBoundary>

      <EveningWrapUpModal
        open={wrapUpOpen}
        onClose={() => setWrapUpOpen(false)}
        date={wrapUpDate}
        onComplete={onDataChanged}
      />
    </div>
  );
}
