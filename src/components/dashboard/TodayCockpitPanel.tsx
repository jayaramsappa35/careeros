import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  Mic,
  MoonStar,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { formatClock, useFocusTimer } from '../../context/FocusTimerContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import {
  DAILY_AUTOMATIONS_EVENT,
  loadDailyAutomationSettings,
  saveDailyAutomationSettings,
  type DailyAutomationSettings,
} from '../../lib/dailyAutomations.ts';
import { planCategoryBarClass, mapPlanCategoryToTrackerCategory } from '../../lib/dayTemplatePresets.ts';
import { getCachedTimeTrackerDay } from '../../lib/timeTrackerOffline.ts';
import { normalizeToFixedCategory } from '../../lib/timeTrackerSync.ts';
import { formatHourSlot, formatMinutes, getIstNowParts } from '../../lib/timeTrackerUtils.ts';
import type { DailyPlan24hRecord, DayPlanBlockItem, TimeTrackerDayResponse } from '../../types/timeTracker.ts';
import type { PersonalGoalsState } from '../../types/personalGoals.ts';
import { SurfaceCard, inputClass } from '../ui/Primitives.tsx';

interface ProjectSummary {
  id: string;
  title: string;
  status: string;
  category?: string;
}

export function TodayCockpitPanel({ refreshKey }: { refreshKey: number }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const timer = useFocusTimer();
  const userId = user?.uid || null;

  const istNow = getIstNowParts();
  const today = istNow.date;
  const currentHour = istNow.hour;

  const [dayData, setDayData] = useState<TimeTrackerDayResponse | null>(null);
  const [plan, setPlan] = useState<DailyPlan24hRecord | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [goalsState, setGoalsState] = useState<PersonalGoalsState | null>(null);
  const [automations, setAutomations] = useState<DailyAutomationSettings>(() =>
    loadDailyAutomationSettings(userId),
  );
  const [showAutomations, setShowAutomations] = useState(false);

  const loadCockpit = useCallback(async () => {
    try {
      const cachedDay = await getCachedTimeTrackerDay(userId, today);
      if (cachedDay) setDayData(cachedDay);
    } catch {
      // ignore cache read error
    }

    const [dayRes, planRes, projRes, goalRes] = await Promise.allSettled([
      authFetch(`/api/v1/time-tracker/day?date=${encodeURIComponent(today)}`).then(async (r) =>
        r.ok ? ((await r.json()) as TimeTrackerDayResponse) : null,
      ),
      authFetch(`/api/v1/time-tracker/plan-24h?date=${encodeURIComponent(today)}`).then(async (r) =>
        r.ok ? ((await r.json()) as { plan?: DailyPlan24hRecord | null }) : null,
      ),
      authFetch('/api/v1/projects').then(async (r) =>
        r.ok ? ((await r.json()) as { items?: ProjectSummary[] }) : null,
      ),
      authFetch('/api/v1/personal-goals/state').then(async (r) =>
        r.ok ? ((await r.json()) as PersonalGoalsState) : null,
      ),
    ]);

    if (dayRes.status === 'fulfilled' && dayRes.value) setDayData(dayRes.value);
    if (planRes.status === 'fulfilled' && planRes.value) setPlan(planRes.value.plan || null);
    if (projRes.status === 'fulfilled' && Array.isArray(projRes.value?.items)) {
      setProjects(projRes.value.items);
    }
    if (goalRes.status === 'fulfilled' && goalRes.value) setGoalsState(goalRes.value);
  }, [userId, today]);

  useEffect(() => {
    void loadCockpit();
  }, [loadCockpit, refreshKey]);

  useEffect(() => {
    const syncAuto = () => setAutomations(loadDailyAutomationSettings(userId));
    const onUpdated = () => void loadCockpit();
    window.addEventListener(DAILY_AUTOMATIONS_EVENT, syncAuto);
    window.addEventListener('careeros-time-tracker-updated', onUpdated);
    window.addEventListener('careeros-goals-updated', onUpdated);
    return () => {
      window.removeEventListener(DAILY_AUTOMATIONS_EVENT, syncAuto);
      window.removeEventListener('careeros-time-tracker-updated', onUpdated);
      window.removeEventListener('careeros-goals-updated', onUpdated);
    };
  }, [userId, loadCockpit]);

  const hoursList = useMemo(() => {
    const blocks = Array.isArray(plan?.blocks) ? plan!.blocks : [];
    const blockMap = new Map<number, DayPlanBlockItem>();
    for (const b of blocks) blockMap.set(b.hourSlot, b);

    const slotMap = new Map<number, { recordedMinutes: number; status: string; titles: string[] }>();
    if (Array.isArray(dayData?.slots)) {
      for (const h of dayData.slots) {
        slotMap.set(h.hourSlot, {
          recordedMinutes: h.loggedMinutes || 0,
          status: h.state || 'pending',
          titles: Array.isArray(h.entries)
            ? h.entries.map((e) => e.activityName).filter(Boolean)
            : [],
        });
      }
    }

    return Array.from({ length: 24 }, (_, hour) => {
      const planned = blockMap.get(hour) || null;
      const actual = slotMap.get(hour) || { recordedMinutes: 0, status: 'pending', titles: [] };
      return { hour, planned, actual };
    });
  }, [plan, dayData]);

  const currentBlock = hoursList[currentHour]?.planned || null;
  const currentActual = hoursList[currentHour]?.actual || { recordedMinutes: 0, status: 'pending', titles: [] };
  const nextPlanned = useMemo(() => {
    for (let h = currentHour + 1; h < 24; h++) {
      const blk = hoursList[h]?.planned;
      if (blk && (blk.title || '').trim()) {
        return { hour: h, block: blk };
      }
    }
    return null;
  }, [hoursList, currentHour]);

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status !== 'Completed' && p.status !== 'Archived').slice(0, 4),
    [projects],
  );
  const activeGoals = useMemo(
    () => (goalsState?.goals || []).filter((g) => g.status !== 'Completed' && g.status !== 'Archived').slice(0, 4),
    [goalsState],
  );

  const openVoiceModal = () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', altKey: true }));
  };

  const startBlockTimer = (blk: DayPlanBlockItem) => {
    timer.setLabel(blk.title || blk.category);
    timer.setCategory(mapPlanCategoryToTrackerCategory(blk.category));
    if (blk.linkedProjectId) timer.setLinkedProjectId(blk.linkedProjectId);
    if (blk.linkedGoalId) timer.setLinkedGoalId(blk.linkedGoalId);
    timer.start();
    toast.success(`Focus timer started for "${blk.title || blk.category}"`);
  };

  const startProjectTimer = (proj: ProjectSummary) => {
    timer.setLabel(proj.title);
    timer.setLinkedProjectId(proj.id);
    if (proj.category) timer.setCategory(normalizeToFixedCategory(proj.category));
    timer.start();
    toast.success(`Tracking project: ${proj.title}`);
  };

  const startGoalTimer = (goalId: string, title: string, category?: string) => {
    timer.setLabel(title);
    timer.setLinkedGoalId(goalId);
    if (category) timer.setCategory(normalizeToFixedCategory(category));
    timer.start();
    toast.success(`Tracking goal: ${title}`);
  };

  const updateAutomation = (patch: Partial<DailyAutomationSettings>, message?: string) => {
    const next = saveDailyAutomationSettings(userId, patch);
    setAutomations(next);
    if (message) toast.success(message);
  };

  const isRunning = timer.status === 'running';
  const totalRecorded = dayData?.totalRecordedMinutes || 0;
  const loggedHoursCount = hoursList.filter((h) => h.actual.recordedMinutes > 0).length;

  return (
    <div className="space-y-4">
      {/* 1. Action-First Now & Next Cockpit + Mobile Quick Capture */}
      <SurfaceCard className="p-4 sm:p-5 bg-gradient-to-br from-[#F7FAF5] via-white to-[#EFF5EA] dark:from-[#121713] dark:via-[#141715] dark:to-[#101611] border-[#DCE5D8] dark:border-[#243025]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Now + Next */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-w-0">
            <div className="rounded-xl bg-white/90 dark:bg-[#0E110F] border border-[#DCE5D8] dark:border-[#242C25] p-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#3E6E00] dark:text-[#B9FF62]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#6EA900] dark:bg-[#B9FF62] animate-pulse" />
                  Now · {formatHourSlot(currentHour)}
                </span>
                <span className="font-mono normal-case text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                  {formatMinutes(currentActual.recordedMinutes)} logged
                </span>
              </div>
              <div className="mt-1.5 text-sm sm:text-base font-bold text-[#101411] dark:text-[#F4F6F4] truncate">
                {currentActual.titles[0] || currentBlock?.title || 'Open hour — pick your focus'}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {currentBlock && currentBlock.title ? (
                  <button
                    type="button"
                    onClick={() => startBlockTimer(currentBlock)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#B9FF62] text-[#0B0D0C] text-xs font-bold cursor-pointer hover:bg-[#a9f24e] transition"
                  >
                    <Play className="w-3 h-3" /> Start Block
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => (isRunning ? timer.pause() : timer.start())}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#B9FF62] text-[#0B0D0C] text-xs font-bold cursor-pointer hover:bg-[#a9f24e] transition"
                  >
                    {isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    {isRunning ? formatClock(timer.displaySeconds) : 'Start Timer'}
                  </button>
                )}
                <Link
                  to="/my-day?tab=timeline"
                  className="text-xs font-semibold text-[#4D584F] dark:text-[#9AA39C] hover:text-[#3E6E00] dark:hover:text-[#B9FF62]"
                >
                  Edit hour
                </Link>
              </div>
            </div>

            <div className="rounded-xl bg-white/80 dark:bg-[#0E110F]/80 border border-[#E2E7E1] dark:border-[#232924] p-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#647066] dark:text-[#8E9890]">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-[#FF7A3D]" />
                  {nextPlanned ? `Next · ${formatHourSlot(nextPlanned.hour)}` : 'Next Planned Block'}
                </span>
                {plan?.templateName && (
                  <span className="truncate max-w-[110px] normal-case font-medium">{plan.templateName}</span>
                )}
              </div>
              <div className="mt-1.5 text-sm sm:text-base font-semibold text-[#101411] dark:text-[#F4F6F4] truncate">
                {nextPlanned ? nextPlanned.block.title : 'No upcoming block planned'}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#58635A] dark:text-[#9AA39C] truncate">
                  {nextPlanned ? `${nextPlanned.block.category} · ${nextPlanned.block.plannedMinutes}m` : 'Pick a template to fill today'}
                </span>
                <Link
                  to={nextPlanned ? '/my-day?tab=plan-24h' : '/my-day?tab=timeline'}
                  className="font-semibold text-[#3E6E00] dark:text-[#B9FF62] whitespace-nowrap inline-flex items-center gap-0.5 hover:underline"
                >
                  {nextPlanned ? 'Plan' : 'Templates'} <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>

          {/* Compact Quick-Capture Strip (ideal for mobile thumbs & desktop speed) */}
          <div className="grid grid-cols-4 lg:grid-cols-2 gap-2 lg:w-[230px] shrink-0">
            <button
              type="button"
              onClick={() => (isRunning ? timer.pause() : timer.start())}
              className="flex flex-col lg:flex-row items-center justify-center gap-1.5 min-h-[52px] lg:min-h-[42px] px-2.5 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-[11px] lg:text-xs font-bold active:scale-95 transition cursor-pointer"
            >
              {isRunning ? <Pause className="w-4 h-4 shrink-0" /> : <Play className="w-4 h-4 shrink-0" />}
              <span className="tabular-nums truncate">{isRunning ? formatClock(timer.displaySeconds) : 'Timer'}</span>
            </button>
            <button
              type="button"
              onClick={openVoiceModal}
              className="flex flex-col lg:flex-row items-center justify-center gap-1.5 min-h-[52px] lg:min-h-[42px] px-2.5 rounded-xl border border-[#6EA900]/50 bg-white dark:bg-[#161D17] text-[#2F5700] dark:text-[#B9FF62] text-[11px] lg:text-xs font-bold active:scale-95 transition cursor-pointer"
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span>Speak</span>
            </button>
            <Link
              to="/my-day?tab=timeline"
              className="flex flex-col lg:flex-row items-center justify-center gap-1.5 min-h-[52px] lg:min-h-[42px] px-2.5 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-[#101411] dark:text-[#F4F6F4] text-[11px] lg:text-xs font-semibold active:scale-95 transition"
            >
              <Clock className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
              <span>24h Log</span>
            </Link>
            <Link
              to="/my-day?wrapup=1"
              className="flex flex-col lg:flex-row items-center justify-center gap-1.5 min-h-[52px] lg:min-h-[42px] px-2.5 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-[#101411] dark:text-[#F4F6F4] text-[11px] lg:text-xs font-semibold active:scale-95 transition"
            >
              <MoonStar className="w-4 h-4 text-[#FF7A3D] shrink-0" />
              <span>Wrap-Up</span>
            </Link>
          </div>
        </div>

        {/* Inline Automations Toggle Row */}
        <div className="mt-3 pt-3 border-t border-[#E2E9DE] dark:border-[#222B23] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-[#4D584F] dark:text-[#9AA39C]">
            <span className="inline-flex items-center gap-1 font-medium">
              <Zap className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
              Morning auto-plan: <strong className="text-[#101411] dark:text-[#F4F6F4]">{automations.autoApplyMorningPlan ? automations.fallbackPresetKey : 'Off'}</strong>
            </span>
            <span>·</span>
            <span>
              Bedtime alert: <strong className="text-[#101411] dark:text-[#F4F6F4]">{automations.bedtimeReminderEnabled ? automations.bedtimeReminderTime : 'Off'}</strong>
            </span>
            <span>·</span>
            <span>
              Auto-link: <strong className="text-[#101411] dark:text-[#F4F6F4]">{automations.autoLinkSessions ? 'On' : 'Off'}</strong>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/progress?tab=weekly-visual"
              className="font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" /> Weekly Grid
            </Link>
            <button
              type="button"
              onClick={() => setShowAutomations((v) => !v)}
              className="inline-flex items-center gap-1 font-semibold text-[#4D584F] dark:text-[#C2CBC3] hover:text-[#3E6E00] dark:hover:text-[#B9FF62] cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{showAutomations ? 'Hide Automations' : 'Automations'}</span>
            </button>
          </div>
        </div>

        {showAutomations && (
          <div className="mt-3 pt-3 border-t border-[#E2E9DE] dark:border-[#222B23] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="rounded-xl bg-white dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242C25] p-3 space-y-2 cursor-pointer">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">Auto-apply morning plan</span>
                <input
                  type="checkbox"
                  checked={automations.autoApplyMorningPlan}
                  onChange={(e) =>
                    updateAutomation({ autoApplyMorningPlan: e.target.checked }, 'Morning auto-plan updated')
                  }
                />
              </div>
              <select
                className={`${inputClass} py-1.5 text-xs`}
                value={automations.fallbackPresetKey}
                onChange={(e) =>
                  updateAutomation(
                    { fallbackPresetKey: e.target.value as DailyAutomationSettings['fallbackPresetKey'] },
                    'Default morning preset updated',
                  )
                }
              >
                <option value="weekday">Weekday (4h)</option>
                <option value="deepwork">Deep Work (8h)</option>
                <option value="sprint">Sprint (10h)</option>
                <option value="builder">AI + FS Builder</option>
              </select>
            </label>

            <div className="rounded-xl bg-white dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242C25] p-3 space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="font-semibold">Bedtime wrap-up alert</span>
                <input
                  type="checkbox"
                  checked={automations.bedtimeReminderEnabled}
                  onChange={(e) =>
                    updateAutomation({ bedtimeReminderEnabled: e.target.checked }, 'Bedtime alert updated')
                  }
                />
              </label>
              <input
                type="time"
                className={`${inputClass} py-1.5 text-xs`}
                value={automations.bedtimeReminderTime}
                onChange={(e) =>
                  updateAutomation({ bedtimeReminderTime: e.target.value }, 'Bedtime reminder time saved')
                }
              />
            </div>

            <div className="rounded-xl bg-white dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242C25] p-3 space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="font-semibold">Auto-link default project</span>
                <input
                  type="checkbox"
                  checked={automations.autoLinkSessions}
                  onChange={(e) =>
                    updateAutomation({ autoLinkSessions: e.target.checked }, 'Auto-linking updated')
                  }
                />
              </label>
              <select
                className={`${inputClass} py-1.5 text-xs`}
                value={automations.defaultProjectId}
                onChange={(e) => updateAutomation({ defaultProjectId: e.target.value }, 'Default project saved')}
              >
                <option value="">Smart keyword match</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242C25] p-3 space-y-2">
              <span className="font-semibold block">Default goal target</span>
              <select
                className={`${inputClass} py-1.5 text-xs`}
                value={automations.defaultGoalId}
                onChange={(e) => updateAutomation({ defaultGoalId: e.target.value }, 'Default goal saved')}
              >
                <option value="">Smart category match</option>
                {(goalsState?.goals || []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </SurfaceCard>

      {/* 2. Side-by-Side 24-Hour Schedule & Project/Goal Momentum */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Interactive Compact 24h Schedule Strip */}
        <SurfaceCard className="lg:col-span-7 p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold font-display flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                <span>24-Hour Schedule</span>
              </h2>
              <p className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                {loggedHoursCount}/24 hours logged · {formatMinutes(totalRecorded)} total recorded
              </p>
            </div>
            <Link
              to="/my-day?tab=timeline"
              className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Open Full 24h <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-12 gap-1.5">
            {hoursList.map(({ hour, planned, actual }) => {
              const isNow = hour === currentHour;
              const isLogged = actual.recordedMinutes > 0;
              const hasPlan = Boolean(planned && (planned.title || '').trim());
              const barColor = planned ? planCategoryBarClass(planned.category) : 'bg-[#DDE3DC] dark:bg-[#2A322C]';
              return (
                <Link
                  key={hour}
                  to={`/my-day?tab=timeline&date=${encodeURIComponent(today)}`}
                  title={`${formatHourSlot(hour)} — ${isLogged ? `${actual.recordedMinutes}m logged` : hasPlan ? `Planned: ${planned?.title}` : 'Open'}`}
                  className={`rounded-lg p-1.5 border text-center transition hover:border-[#6EA900] ${
                    isNow
                      ? 'border-[#6EA900] dark:border-[#B9FF62] bg-[#B9FF62]/15 ring-1 ring-[#6EA900]/40'
                      : isLogged
                      ? 'border-[#A7CE7C] dark:border-[#3A5A22] bg-[#F1F8E9] dark:bg-[#172112]'
                      : hasPlan
                      ? 'border-[#DCE3DB] dark:border-[#262E28] bg-[#F8FAF7] dark:bg-[#111512]'
                      : 'border-[#EAEEE9] dark:border-[#1E241F] bg-white dark:bg-[#0E110F]'
                  }`}
                >
                  <div className="font-mono text-[10px] font-semibold tabular-nums text-[#4D584F] dark:text-[#B4BEB6]">
                    {String(hour).padStart(2, '0')}
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-[#E5EAE4] dark:bg-[#232924] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isLogged ? 'bg-[#6EA900] dark:bg-[#B9FF62]' : hasPlan ? barColor : 'bg-transparent'}`}
                      style={{ width: isLogged ? `${Math.min(100, Math.round((actual.recordedMinutes / 60) * 100))}%` : hasPlan ? '70%' : '0%' }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#58635A] dark:text-[#8E9890]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#6EA900] dark:bg-[#B9FF62]" /> Logged
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#60A5FA]" /> Planned
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm border border-[#6EA900] bg-[#B9FF62]/20" /> Now ({String(currentHour).padStart(2, '0')}:00)
            </span>
          </div>
        </SurfaceCard>

        {/* Right: Active Projects & Goals with 1-Tap Linked Timer */}
        <SurfaceCard className="lg:col-span-5 p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold font-display flex items-center gap-2">
              <Target className="w-4 h-4 text-[#FF7A3D]" />
              <span>Projects &amp; Goals Focus</span>
            </h2>
            <Link
              to="/goals"
              className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline whitespace-nowrap"
            >
              Manage
            </Link>
          </div>

          {activeGoals.length === 0 && activeProjects.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 gap-2">
              <CheckCircle2 className="w-6 h-6 text-[#8E9890]" />
              <p className="text-xs text-[#58635A] dark:text-[#9AA39C] max-w-xs">
                Add a project or goal to auto-link your timer and daily hours.
              </p>
              <Link
                to="/projects"
                className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline"
              >
                + Add Project
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeGoals.slice(0, 3).map((g) => (
                <div
                  key={g.id}
                  className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{g.title}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[11px] font-bold tabular-nums text-[#3E6E00] dark:text-[#B9FF62]">
                        {g.progressPct ?? 0}%
                      </span>
                      <button
                        type="button"
                        onClick={() => startGoalTimer(g.id, g.title, g.category)}
                        title="Start timer linked to this goal"
                        className="w-7 h-7 rounded-lg bg-[#B9FF62]/20 text-[#2F5700] dark:text-[#B9FF62] flex items-center justify-center hover:bg-[#B9FF62] hover:text-[#0B0D0C] transition cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-[#E3E8E2] dark:bg-[#232924] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#6EA900] dark:bg-[#B9FF62]"
                      style={{ width: `${Math.min(100, Math.max(0, g.progressPct ?? 0))}%` }}
                    />
                  </div>
                </div>
              ))}

              {activeProjects.slice(0, 2).map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderKanban className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{p.title}</div>
                      <div className="text-[10px] text-[#647066] dark:text-[#8E9890]">{p.status}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => startProjectTimer(p)}
                    title="Start timer linked to this project"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#161D17] border border-[#D4DBD3] dark:border-[#2C332D] text-[11px] font-semibold hover:border-[#B9FF62] cursor-pointer shrink-0"
                  >
                    <Play className="w-2.5 h-2.5" /> Focus
                  </button>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
