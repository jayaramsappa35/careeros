import { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { formatHourSlot, formatMinutes, getIstNowParts, shiftIsoDate } from '../../lib/timeTrackerUtils.ts';
import { createTtMutationId } from '../../lib/timeTrackerOffline.ts';
import type { ActivityCategory } from '../../types/timeTracker.ts';
import { RealLiveMonitorBar } from './RealLiveMonitorBar.tsx';
import { SecondaryButton, SurfaceCard, inputClass } from '../ui/Primitives.tsx';

export type Plan24Category =
  | 'AI Engineering'
  | 'Full-Stack Development'
  | 'DSA'
  | 'Communication'
  | 'Work / College'
  | 'Sleep / Rest'
  | 'Meals / Health'
  | 'Break / Buffer'
  | 'Others';

export interface HourPlanBlock {
  hourSlot: number; // 0..23
  title: string;
  category: Plan24Category;
  plannedMinutes: number;
  done: boolean;
  loggedToTracker: boolean;
}

const PLAN_CATEGORIES: Plan24Category[] = [
  'AI Engineering',
  'Full-Stack Development',
  'DSA',
  'Communication',
  'Work / College',
  'Sleep / Rest',
  'Meals / Health',
  'Break / Buffer',
  'Others',
];

const LEARNING_CATEGORIES = new Set<Plan24Category>([
  'AI Engineering',
  'Full-Stack Development',
  'DSA',
  'Communication',
]);

function mapToTrackerCategory(cat: Plan24Category): ActivityCategory {
  if (cat === 'AI Engineering') return 'AI Engineering';
  if (cat === 'Full-Stack Development') return 'Full-Stack Development';
  if (cat === 'DSA') return 'DSA';
  if (cat === 'Communication') return 'Communication';
  return 'Others';
}

function buildTemplateBlocks(preset: 'builder' | 'workday' | 'sprint' | 'blank'): HourPlanBlock[] {
  const make = (hourSlot: number, category: Plan24Category, title: string, plannedMinutes = 60): HourPlanBlock => ({
    hourSlot,
    title,
    category,
    plannedMinutes,
    done: false,
    loggedToTracker: false,
  });

  if (preset === 'blank') {
    return Array.from({ length: 24 }, (_, h) => make(h, h < 6 ? 'Sleep / Rest' : 'Others', '', h < 6 ? 60 : 60));
  }

  if (preset === 'workday') {
    return Array.from({ length: 24 }, (_, h) => {
      if (h < 6 || h === 23) return make(h, 'Sleep / Rest', h === 23 ? 'Wind down & sleep' : 'Sleep');
      if (h === 6) return make(h, 'Meals / Health', 'Wake up, water & workout');
      if (h === 7) return make(h, 'DSA', 'Morning DSA problem (1–2 medium)');
      if (h === 8) return make(h, 'Meals / Health', 'Breakfast & commute prep');
      if (h >= 9 && h <= 12) return make(h, 'Work / College', 'Core work / college block');
      if (h === 13) return make(h, 'Meals / Health', 'Lunch & walk reset');
      if (h >= 14 && h <= 17) return make(h, 'Work / College', 'Afternoon work / delivery');
      if (h === 18) return make(h, 'Break / Buffer', 'Rest, snack & reset');
      if (h === 19) return make(h, 'AI Engineering', 'AI Engineer roadmap deep study');
      if (h === 20) return make(h, 'Full-Stack Development', 'Full-Stack build & hands-on coding');
      if (h === 21) return make(h, 'Meals / Health', 'Dinner & family time');
      return make(h, 'Communication', 'Speaking drill + daily review', 60);
    });
  }

  if (preset === 'sprint') {
    return Array.from({ length: 24 }, (_, h) => {
      if (h < 6 || h === 23) return make(h, 'Sleep / Rest', 'Sleep');
      if (h === 6) return make(h, 'Meals / Health', 'Morning exercise & hydration');
      if (h === 7) return make(h, 'Meals / Health', 'Breakfast & plan review');
      if (h >= 8 && h <= 10) return make(h, 'AI Engineering', 'Deep AI Engineer Master Curriculum sprint');
      if (h === 11) return make(h, 'DSA', 'Timed DSA problem solving');
      if (h === 12) return make(h, 'Break / Buffer', 'Reset & light walk');
      if (h === 13) return make(h, 'Meals / Health', 'Lunch & power nap', 60);
      if (h >= 14 && h <= 16) return make(h, 'Full-Stack Development', 'Ship real project milestone');
      if (h === 17) return make(h, 'Communication', 'Explain project / mock interview drill');
      if (h === 18) return make(h, 'Break / Buffer', 'Gym / evening walk');
      if (h === 19) return make(h, 'AI Engineering', 'Build AI/RAG/Agent experiment');
      if (h === 20) return make(h, 'Meals / Health', 'Dinner');
      if (h === 21) return make(h, 'DSA', 'Revision & weak-spot drill');
      return make(h, 'Others', 'Log progress, update tomorrow plan & sleep prep');
    });
  }

  // Default: AI + Full-Stack Builder Day
  return Array.from({ length: 24 }, (_, h) => {
    if (h < 6 || h === 23) return make(h, 'Sleep / Rest', h === 23 ? 'Sleep prep & rest' : 'Deep sleep');
    if (h === 6) return make(h, 'Meals / Health', 'Morning routine & movement');
    if (h === 7) return make(h, 'DSA', 'DSA pattern practice (C++)');
    if (h === 8) return make(h, 'Meals / Health', 'Breakfast & setup');
    if (h === 9 || h === 10) return make(h, 'AI Engineering', 'AI Engineer roadmap concepts + code');
    if (h === 11) return make(h, 'Break / Buffer', 'Short break & revision notes');
    if (h === 12) return make(h, 'Full-Stack Development', 'Full-Stack implementation block');
    if (h === 13) return make(h, 'Meals / Health', 'Lunch & recharge');
    if (h === 14 || h === 15) return make(h, 'Full-Stack Development', 'Project build & testing');
    if (h === 16) return make(h, 'AI Engineering', 'Hands-on AI/LLM mini-project');
    if (h === 17) return make(h, 'Break / Buffer', 'Walk / workout / snack');
    if (h === 18) return make(h, 'Communication', 'Speaking drill & tech explanation');
    if (h === 19) return make(h, 'DSA', 'Re-solve weak DSA problems');
    if (h === 20) return make(h, 'Meals / Health', 'Dinner & personal break');
    if (h === 21) return make(h, 'AI Engineering', 'Read paper / cheat-sheet revision');
    return make(h, 'Others', 'Daily review, checkboxes & tomorrow plan');
  });
}

function catBadgeClass(cat: Plan24Category): string {
  switch (cat) {
    case 'AI Engineering':
      return 'bg-[#B9FF62]/18 text-[#2F5700] dark:text-[#B9FF62] border-[#6EA900]/40';
    case 'Full-Stack Development':
      return 'bg-[#3B82F6]/15 text-[#1D4ED8] dark:text-[#93C5FD] border-[#3B82F6]/35';
    case 'DSA':
      return 'bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FCD34D] border-[#F59E0B]/35';
    case 'Communication':
      return 'bg-[#F472B6]/15 text-[#BE185D] dark:text-[#F9A8D4] border-[#F472B6]/35';
    case 'Sleep / Rest':
      return 'bg-[#6366F1]/12 text-[#4338CA] dark:text-[#A5B4FC] border-[#6366F1]/30';
    case 'Meals / Health':
      return 'bg-[#10B981]/12 text-[#047857] dark:text-[#6EE7B7] border-[#10B981]/30';
    default:
      return 'bg-[#EEF2ED] dark:bg-[#1C211D] text-[#556157] dark:text-[#9AA39C] border-[#DCE1DB] dark:border-[#2A312C]';
  }
}

export function Daily24HourPlanPanel({
  onLoggedEntry,
}: {
  onLoggedEntry?: () => void;
}) {
  const { user } = useAuth();
  const userId = user?.uid || 'local';
  const { toast } = useToast();
  const nowIst = getIstNowParts();
  const [date, setDate] = useState(nowIst.date);
  const [blocks, setBlocks] = useState<HourPlanBlock[]>([]);
  const [filterMode, setFilterMode] = useState<'all' | 'learning' | 'pending'>('all');
  const [loggingHour, setLoggingHour] = useState<number | null>(null);

  const storageKey = `careeros_24h_plan_${userId}_${date}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as HourPlanBlock[];
        if (Array.isArray(parsed) && parsed.length === 24) {
          setBlocks(parsed);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setBlocks(buildTemplateBlocks('builder'));
  }, [storageKey]);

  const persistBlocks = (next: HourPlanBlock[]) => {
    setBlocks(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const applyTemplate = (preset: 'builder' | 'workday' | 'sprint' | 'blank') => {
    const next = buildTemplateBlocks(preset);
    persistBlocks(next);
    toast.success(`Applied 24-hour template (${preset})`);
  };

  const updateBlock = (hourSlot: number, patch: Partial<HourPlanBlock>) => {
    const next = blocks.map((b) => (b.hourSlot === hourSlot ? { ...b, ...patch } : b));
    persistBlocks(next);
  };

  const handleLogToTimeTracker = async (block: HourPlanBlock) => {
    setLoggingHour(block.hourSlot);
    try {
      const startTime = `${String(block.hourSlot).padStart(2, '0')}:00`;
      const endTime = `${String((block.hourSlot + 1) % 24).padStart(2, '0')}:00`;
      const res = await authFetch('/api/v1/time-tracker/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryDate: date,
          hourSlot: block.hourSlot,
          category: mapToTrackerCategory(block.category),
          activityName: block.title.trim() || block.category,
          description: `Logged from 24-hour plan (${block.category})`,
          durationMinutes: Math.max(5, Math.min(60, block.plannedMinutes || 60)),
          startTime,
          endTime,
          clientMutationId: createTtMutationId('plan24'),
        }),
      });
      if (res.ok) {
        updateBlock(block.hourSlot, { done: true, loggedToTracker: true });
        window.dispatchEvent(new Event('careeros-time-tracker-updated'));
        onLoggedEntry?.();
        toast.success(`Logged ${formatHourSlot(block.hourSlot)} to 24h tracker`);
      } else {
        updateBlock(block.hourSlot, { done: true });
        toast.info('Marked done in plan (sync tracker when online)');
      }
    } catch {
      updateBlock(block.hourSlot, { done: true });
      toast.info('Marked done locally (offline)');
    } finally {
      setLoggingHour(null);
    }
  };

  const stats = useMemo(() => {
    const plannedTotal = blocks.reduce((s, b) => s + (b.plannedMinutes || 0), 0);
    const doneTotal = blocks.filter((b) => b.done).reduce((s, b) => s + (b.plannedMinutes || 0), 0);
    const learningPlanned = blocks
      .filter((b) => LEARNING_CATEGORIES.has(b.category))
      .reduce((s, b) => s + (b.plannedMinutes || 0), 0);
    const learningDone = blocks
      .filter((b) => LEARNING_CATEGORIES.has(b.category) && b.done)
      .reduce((s, b) => s + (b.plannedMinutes || 0), 0);
    const sleepPlanned = blocks
      .filter((b) => b.category === 'Sleep / Rest')
      .reduce((s, b) => s + (b.plannedMinutes || 0), 0);
    const doneCount = blocks.filter((b) => b.done).length;
    return {
      plannedTotal,
      doneTotal,
      learningPlanned,
      learningDone,
      sleepPlanned,
      doneCount,
      pct: plannedTotal > 0 ? Math.round((doneTotal / plannedTotal) * 100) : 0,
    };
  }, [blocks]);

  const currentIst = getIstNowParts();
  const isToday = date === currentIst.date;
  const currentBlock = blocks.find((b) => b.hourSlot === currentIst.hour) || null;

  const visibleBlocks = blocks.filter((b) => {
    if (filterMode === 'learning') return LEARNING_CATEGORIES.has(b.category);
    if (filterMode === 'pending') return !b.done;
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Live Real Monitoring Bar */}
      <RealLiveMonitorBar
        currentPlanBlock={currentBlock}
        todayLoggedMinutes={stats.doneTotal}
        todayPlannedMinutes={stats.plannedTotal}
        onSyncComplete={onLoggedEntry}
      />

      {/* Date Switcher + Template Bar */}
      <SurfaceCard className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SecondaryButton
              type="button"
              className="min-w-[40px] min-h-[40px] px-2.5"
              onClick={() => setDate(shiftIsoDate(date, -1))}
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </SecondaryButton>
            <input
              type="date"
              className={`${inputClass} w-auto`}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <SecondaryButton
              type="button"
              className="min-w-[40px] min-h-[40px] px-2.5"
              onClick={() => setDate(shiftIsoDate(date, 1))}
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </SecondaryButton>
            {!isToday && (
              <SecondaryButton type="button" className="min-h-[40px] text-xs" onClick={() => setDate(currentIst.date)}>
                Today
              </SecondaryButton>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-[#58635A] dark:text-[#9AA39C] mr-1 inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" /> Templates:
            </span>
            <button
              type="button"
              onClick={() => applyTemplate('builder')}
              className="px-2.5 py-1.5 rounded-lg border border-[#E2E7E1] dark:border-[#232924] text-xs font-semibold hover:border-[#6EA900] cursor-pointer"
            >
              AI + FS Builder
            </button>
            <button
              type="button"
              onClick={() => applyTemplate('workday')}
              className="px-2.5 py-1.5 rounded-lg border border-[#E2E7E1] dark:border-[#232924] text-xs font-semibold hover:border-[#6EA900] cursor-pointer"
            >
              Workday + Study
            </button>
            <button
              type="button"
              onClick={() => applyTemplate('sprint')}
              className="px-2.5 py-1.5 rounded-lg border border-[#E2E7E1] dark:border-[#232924] text-xs font-semibold hover:border-[#6EA900] cursor-pointer"
            >
              Deep Sprint
            </button>
            <button
              type="button"
              onClick={() => applyTemplate('blank')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E7E1] dark:border-[#232924] text-xs text-[#58635A] hover:text-red-500 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
        </div>

        {/* 24-Hour KPI Summary */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
              Day Completion
            </div>
            <div className="text-xl font-bold tabular-nums mt-0.5 text-[#3E6E00] dark:text-[#B9FF62]">
              {stats.doneCount}/24 hrs ({stats.pct}%)
            </div>
            <div className="h-1.5 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden mt-1.5">
              <div
                className="h-full rounded-full bg-[#63B000] dark:bg-[#B9FF62] transition-all duration-300"
                style={{ width: `${stats.pct}%` }}
              />
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
              Deep Study Plan
            </div>
            <div className="text-xl font-bold tabular-nums mt-0.5">
              {formatMinutes(stats.learningDone)} / {formatMinutes(stats.learningPlanned)}
            </div>
            <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C]">
              AI · Full-Stack · DSA · Comm
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
              Sleep &amp; Recovery
            </div>
            <div className="text-xl font-bold tabular-nums mt-0.5">
              {formatMinutes(stats.sleepPlanned)}
            </div>
            <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C]">
              Target: 7h–8h nightly
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
              Filter View
            </div>
            <div className="flex items-center gap-1 mt-1">
              {(['all', 'learning', 'pending'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFilterMode(m)}
                  className={`px-2 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                    filterMode === m
                      ? 'bg-[#B9FF62] text-[#0B0D0C]'
                      : 'text-[#556157] dark:text-[#9AA39C] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      </SurfaceCard>

      {/* Interactive 24-Hour Hour-by-Hour Rows */}
      <SurfaceCard className="p-4 sm:p-5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          <div className="flex items-center gap-2 text-base font-bold font-display">
            <CalendarClock className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Interactive 24-Hour Plan (00:00 – 23:59 IST)</span>
          </div>
          <span className="text-xs text-[#58635A] dark:text-[#9AA39C]">
            Edit any hour inline, check it off, or push directly to your Time Tracker.
          </span>
        </div>

        <div className="space-y-2">
          {visibleBlocks.map((block) => {
            const isNow = isToday && block.hourSlot === currentIst.hour;
            return (
              <div
                key={block.hourSlot}
                className={`rounded-xl border p-3 transition flex flex-col lg:flex-row lg:items-center gap-2.5 ${
                  isNow
                    ? 'border-[#6EA900] bg-[#B9FF62]/10'
                    : block.done
                      ? 'border-[#6EA900]/35 bg-[#F4FAF0]/70 dark:bg-[#111711]/70'
                      : 'border-[#E2E7E1] dark:border-[#232924] bg-[#FAFBF9] dark:bg-[#0E110F]'
                }`}
              >
                <div className="flex items-center gap-2.5 lg:w-44 shrink-0">
                  <button
                    type="button"
                    aria-label={`Toggle hour ${block.hourSlot} complete`}
                    onClick={() => updateBlock(block.hourSlot, { done: !block.done })}
                    className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition cursor-pointer ${
                      block.done
                        ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                        : 'border-[#C9D2C8] dark:border-[#3A433C] hover:border-[#6EA900]'
                    }`}
                  >
                    {block.done && <Check className="w-4 h-4" />}
                  </button>
                  <div className="flex items-center gap-1.5 font-mono text-xs sm:text-sm font-bold tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[#58635A] dark:text-[#9AA39C]" />
                    <span>{formatHourSlot(block.hourSlot)}</span>
                    {isNow && (
                      <span className="px-1.5 py-0.5 rounded bg-[#B9FF62] text-[#0B0D0C] text-[10px] font-sans font-bold">
                        NOW
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <select
                    aria-label={`Category for hour ${block.hourSlot}`}
                    value={block.category}
                    onChange={(e) =>
                      updateBlock(block.hourSlot, { category: e.target.value as Plan24Category })
                    }
                    className={`sm:col-span-4 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${catBadgeClass(
                      block.category,
                    )}`}
                  >
                    {PLAN_CATEGORIES.map((c) => (
                      <option key={c} value={c} className="bg-white dark:bg-[#141715] text-[#101411] dark:text-[#F4F6F4]">
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={block.title}
                    onChange={(e) => updateBlock(block.hourSlot, { title: e.target.value })}
                    placeholder="Planned task or focus block…"
                    className={`sm:col-span-6 ${inputClass} min-h-[36px] py-1.5 text-xs sm:text-sm ${
                      block.done ? 'line-through opacity-75' : ''
                    }`}
                  />
                  <input
                    type="number"
                    min={5}
                    max={60}
                    aria-label={`Planned minutes for hour ${block.hourSlot}`}
                    value={block.plannedMinutes}
                    onChange={(e) =>
                      updateBlock(block.hourSlot, {
                        plannedMinutes: Math.max(5, Math.min(60, Number(e.target.value) || 60)),
                      })
                    }
                    className={`sm:col-span-2 ${inputClass} min-h-[36px] py-1.5 text-xs tabular-nums text-center`}
                  />
                </div>

                <div className="flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={loggingHour === block.hourSlot}
                    onClick={() => handleLogToTimeTracker(block)}
                    className={`inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                      block.loggedToTracker
                        ? 'border-[#6EA900]/45 bg-[#B9FF62]/15 text-[#2F5700] dark:text-[#B9FF62]'
                        : 'border-[#DCE1DB] dark:border-[#2A312C] hover:border-[#6EA900] text-[#3F4A41] dark:text-[#C5CFC7]'
                    }`}
                  >
                    {block.loggedToTracker ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Logged
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" /> Log Hour
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </SurfaceCard>
    </div>
  );
}
