import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { HeatmapDay } from '../../types/career.ts';
import { SurfaceCard, formatShortDate } from '../ui/Primitives.tsx';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getLevelClass(level: 0 | 1 | 2 | 3 | 4): string {
  switch (level) {
    case 1:
      return 'bg-[#D8F6A8] dark:bg-[#2B4316] text-[#1E330B] dark:text-[#CBEF9C]';
    case 2:
      return 'bg-[#B9EC6F] dark:bg-[#49751F] text-[#182907] dark:text-[#E7F9CB]';
    case 3:
      return 'bg-[#94DA3B] dark:bg-[#7BB831] text-[#0B0D0C] dark:text-[#0B0D0C]';
    case 4:
      return 'bg-[#6FA61F] dark:bg-[#B9FF62] text-[#0B0D0C] dark:text-[#0B0D0C] font-semibold';
    default:
      return 'bg-[#EDF1EC] dark:bg-[#1C211D] text-[#6E7A70] dark:text-[#7E8980]';
  }
}

function getSwatchClass(level: 0 | 1 | 2 | 3 | 4): string {
  switch (level) {
    case 1:
      return 'bg-[#D8F6A8] dark:bg-[#2B4316]';
    case 2:
      return 'bg-[#B9EC6F] dark:bg-[#49751F]';
    case 3:
      return 'bg-[#94DA3B] dark:bg-[#7BB831]';
    case 4:
      return 'bg-[#6FA61F] dark:bg-[#B9FF62]';
    default:
      return 'bg-[#E5EAE4] dark:bg-[#1E241F]';
  }
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function MonthlyConsistencyHeatmap({
  days,
  monthlyHours,
  previousMonthHours,
}: {
  days: HeatmapDay[];
  monthlyHours?: number;
  previousMonthHours?: number;
}) {
  const [view, setView] = useState<'month' | 'quarter'>('month');
  const [selectedDay, setSelectedDay] = useState<HeatmapDay | null>(null);

  const dayMap = useMemo(() => {
    const map = new Map<string, HeatmapDay>();
    for (const d of days) map.set(d.date, d);
    return map;
  }, [days]);

  const availableMonths = useMemo(() => {
    const seen = new Set<string>();
    const list: { key: string; year: number; month: number; label: string }[] = [];
    for (const d of days) {
      const key = d.date.slice(0, 7);
      if (!seen.has(key)) {
        seen.add(key);
        const [y, m] = key.split('-').map(Number);
        const dt = new Date(y, m - 1, 1);
        list.push({
          key,
          year: y,
          month: m - 1,
          label: dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        });
      }
    }
    return list;
  }, [days]);

  const [monthIdx, setMonthIdx] = useState<number | null>(null);
  const safeMonthIdx =
    monthIdx === null
      ? Math.max(0, availableMonths.length - 1)
      : Math.min(Math.max(0, monthIdx), Math.max(0, availableMonths.length - 1));
  const currentMonth = availableMonths[safeMonthIdx] ?? {
    key: monthKey(new Date()),
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
    label: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
  };

  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const calendarCells = useMemo(() => {
    const first = new Date(currentMonth.year, currentMonth.month, 1);
    const daysInMonth = new Date(currentMonth.year, currentMonth.month + 1, 0).getDate();
    const startPad = first.getDay();

    const cells: ({ empty: true; key: string } | { empty: false; dayNum: number; date: string; data: HeatmapDay; isFuture: boolean; isToday: boolean })[] = [];
    for (let i = 0; i < startPad; i++) {
      cells.push({ empty: true, key: `pad-${i}` });
    }
    for (let dNum = 1; dNum <= daysInMonth; dNum++) {
      const dateStr = `${currentMonth.year}-${String(currentMonth.month + 1).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
      const existing = dayMap.get(dateStr) ?? {
        date: dateStr,
        activityMinutes: 0,
        learningMinutes: 0,
        commMinutes: 0,
        totalMinutes: 0,
        count: 0,
        level: 0 as const,
      };
      cells.push({
        empty: false,
        dayNum: dNum,
        date: dateStr,
        data: existing,
        isFuture: dateStr > todayStr,
        isToday: dateStr === todayStr,
      });
    }
    return cells;
  }, [currentMonth, dayMap, todayStr]);

  const monthStats = useMemo(() => {
    const realCells = calendarCells.filter((c): c is Extract<typeof c, { empty: false }> => !c.empty && !c.isFuture);
    const activeDays = realCells.filter((c) => c.data.totalMinutes > 0).length;
    const totalMinutes = realCells.reduce((s, c) => s + c.data.totalMinutes, 0);
    const bestCell = realCells.reduce<HeatmapDay | null>(
      (best, c) => (!best || c.data.totalMinutes > best.totalMinutes ? c.data : best),
      null,
    );
    return {
      activeDays,
      totalDays: realCells.length,
      totalHours: Number((totalMinutes / 60).toFixed(1)),
      bestMinutes: bestCell?.totalMinutes ?? 0,
      bestDate: bestCell && bestCell.totalMinutes > 0 ? bestCell.date : null,
    };
  }, [calendarCells]);

  const quarterDays = useMemo(() => days.slice(-84), [days]);
  const quarterWeeks = useMemo(() => {
    const weeks: HeatmapDay[][] = [];
    for (let i = 0; i < quarterDays.length; i += 7) {
      weeks.push(quarterDays.slice(i, i + 7));
    }
    return weeks;
  }, [quarterDays]);

  const quarterActiveDays = useMemo(
    () => quarterDays.filter((d) => d.totalMinutes > 0).length,
    [quarterDays],
  );

  const isLatestMonth = safeMonthIdx === availableMonths.length - 1;
  const momDiff =
    isLatestMonth && monthlyHours !== undefined && previousMonthHours !== undefined
      ? Number((monthlyHours - previousMonthHours).toFixed(1))
      : null;

  return (
    <SurfaceCard className="p-5 flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Monthly Consistency</h2>
            <p className="text-xs text-[#647066] dark:text-[#8E9890]">
              Daily effort intensity across activities, learning, and speaking practice
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-[#F4F6F3] dark:bg-[#0E110F] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setView('month')}
              className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                view === 'month'
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'text-[#556157] dark:text-[#9AA39C]'
              }`}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setView('quarter')}
              className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                view === 'quarter'
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'text-[#556157] dark:text-[#9AA39C]'
              }`}
            >
              12 Weeks
            </button>
          </div>
        </div>

        {view === 'month' ? (
          <>
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDay(null);
                    setMonthIdx(Math.max(0, safeMonthIdx - 1));
                  }}
                  disabled={safeMonthIdx <= 0}
                  aria-label="Previous month"
                  className="w-8 h-8 rounded-lg border border-[#D4DBD3] dark:border-[#2A312B] flex items-center justify-center hover:bg-[#EAEEE9] dark:hover:bg-[#1E241F] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-semibold min-w-[132px] text-center">
                  {currentMonth.label}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDay(null);
                    setMonthIdx(Math.min(availableMonths.length - 1, safeMonthIdx + 1));
                  }}
                  disabled={safeMonthIdx >= availableMonths.length - 1}
                  aria-label="Next month"
                  className="w-8 h-8 rounded-lg border border-[#D4DBD3] dark:border-[#2A312B] flex items-center justify-center hover:bg-[#EAEEE9] dark:hover:bg-[#1E241F] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="hidden sm:flex items-center gap-1 text-[11px] text-[#6E7A70]">
                <span>0m</span>
                {([0, 1, 2, 3, 4] as const).map((lvl) => (
                  <span key={lvl} className={`w-3 h-3 rounded-[3px] ${getSwatchClass(lvl)}`} />
                ))}
                <span>2h+</span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center pt-1">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="text-[11px] font-medium text-[#6E7A70] pb-1">
                  {wd}
                </div>
              ))}
              {calendarCells.map((cell) => {
                if (cell.empty) {
                  return <div key={cell.key} className="h-9 sm:h-10" />;
                }
                const isSelected = selectedDay?.date === cell.date;
                const levelClass = cell.isFuture
                  ? 'bg-transparent border border-dashed border-[#DCE2DB] dark:border-[#232924] text-[#9AA59C] dark:text-[#4D564F]'
                  : getLevelClass(cell.data.level);
                return (
                  <button
                    key={cell.date}
                    type="button"
                    disabled={cell.isFuture}
                    onClick={() => setSelectedDay(isSelected ? null : cell.data)}
                    title={`${formatShortDate(cell.date)} · ${cell.data.totalMinutes} min · ${cell.data.count} ${cell.data.count === 1 ? 'entry' : 'entries'}`}
                    aria-label={`${formatShortDate(cell.date)}: ${cell.data.totalMinutes} minutes`}
                    className={`h-9 sm:h-10 rounded-lg font-mono text-xs tabular-nums flex flex-col items-center justify-center transition ${
                      cell.isFuture ? 'cursor-default' : 'cursor-pointer hover:ring-2 hover:ring-[#B9FF62]/70'
                    } ${cell.isToday ? 'ring-2 ring-[#FF7A3D]' : ''} ${
                      isSelected ? 'ring-2 ring-[#101411] dark:ring-[#F4F6F4]' : ''
                    } ${levelClass}`}
                  >
                    <span>{cell.dayNum}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#EAEEE9] dark:border-[#202621] text-xs tabular-nums">
              <div>
                <div className="text-[#6E7A70] text-[11px]">Active days</div>
                <div className="font-mono font-semibold text-sm">
                  {monthStats.activeDays}
                  <span className="text-[#6E7A70] font-normal">/{monthStats.totalDays}</span>
                </div>
              </div>
              <div>
                <div className="text-[#6E7A70] text-[11px]">Month total</div>
                <div className="font-mono font-semibold text-sm">
                  {monthStats.totalHours}h
                  {momDiff !== null && (monthlyHours! > 0 || previousMonthHours! > 0) && (
                    <span className="ml-1 text-[11px] font-normal text-[#647066] dark:text-[#8A958C]">
                      ({momDiff > 0 ? `+${momDiff}` : momDiff}h)
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-[#6E7A70] text-[11px]">Best day</div>
                <div className="font-mono font-semibold text-sm">
                  {monthStats.bestMinutes > 0 ? `${monthStats.bestMinutes}m` : '—'}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-3 pt-1">
            <div className="overflow-x-auto pb-1">
              <div className="inline-grid grid-flow-col gap-1.5">
                {quarterWeeks.map((week, wIdx) => (
                  <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                    {week.map((day) => {
                      const isSelected = selectedDay?.date === day.date;
                      return (
                        <button
                          key={day.date}
                          type="button"
                          onClick={() => setSelectedDay(isSelected ? null : day)}
                          title={`${formatShortDate(day.date)} · ${day.totalMinutes} min · ${day.count} ${day.count === 1 ? 'entry' : 'entries'}`}
                          aria-label={`${formatShortDate(day.date)}: ${day.totalMinutes} minutes`}
                          className={`w-4 h-4 sm:w-5 sm:h-5 rounded-[4px] transition-transform hover:scale-110 cursor-pointer ${getSwatchClass(day.level)} ${
                            isSelected ? 'ring-2 ring-[#101411] dark:ring-[#F4F6F4]' : ''
                          }`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#647066] dark:text-[#8A958C] tabular-nums">
              <span>
                {quarterActiveDays === 0
                  ? 'No entries recorded in the last 84 days yet.'
                  : `${quarterActiveDays} active ${quarterActiveDays === 1 ? 'day' : 'days'} in last 84 days`}
              </span>
              <div className="flex items-center gap-1 text-[11px]">
                <span>Less</span>
                {([0, 1, 2, 3, 4] as const).map((lvl) => (
                  <span key={lvl} className={`w-3 h-3 rounded-[3px] ${getSwatchClass(lvl)}`} />
                ))}
                <span>More</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {selectedDay && (
        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
          <div className="font-medium text-[#101411] dark:text-[#F4F6F4]">
            {formatShortDate(selectedDay.date)} ·{' '}
            <span className="font-mono">{selectedDay.totalMinutes} min</span> · {selectedDay.count}{' '}
            {selectedDay.count === 1 ? 'entry' : 'entries'}
          </div>
          <div className="text-[#647066] dark:text-[#9AA39C]">
            Activities {selectedDay.activityMinutes}m · Learning {selectedDay.learningMinutes}m · Speaking{' '}
            {selectedDay.commMinutes}m
          </div>
        </div>
      )}
    </SurfaceCard>
  );
}
