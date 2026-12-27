import {
  ACTIVITY_CATEGORIES,
  type ActivityCategory,
  type CategoryTotal,
  type DailyComparisonPoint,
  type HourlyTimeEntry,
  type HourSlotState,
  type HourSlotSummary,
  type LearningActivityCategory,
} from '../types/timeTracker.ts';
import { getLocalIsoDate } from './dateUtils.ts';

export const TIMEZONE_IST = 'Asia/Kolkata' as const;

export const LEARNING_CATEGORIES: readonly LearningActivityCategory[] = [
  'Communication',
  'Full-Stack Development',
  'AI Engineering',
  'DSA',
] as const;

export const CATEGORY_TO_GOAL_KEY: Record<ActivityCategory, string | null> = {
  Communication: 'goal-communication',
  'Full-Stack Development': 'goal-fullstack-dev',
  'AI Engineering': 'goal-ai-engineer',
  DSA: 'goal-dsa-cpp',
  Others: null,
};

export const GOAL_KEY_TO_CATEGORY: Record<string, LearningActivityCategory> = {
  'goal-communication': 'Communication',
  'goal-fullstack-dev': 'Full-Stack Development',
  'goal-ai-engineer': 'AI Engineering',
  'goal-dsa-cpp': 'DSA',
};

export const CATEGORY_EXAMPLES: Record<ActivityCategory, string[]> = {
  Communication: ['English speaking', 'Vocabulary', 'Group discussion', 'Presentation practice'],
  'Full-Stack Development': ['HTML/CSS/JS', 'React & Node.js', 'MongoDB / SQL', 'Web project work'],
  'AI Engineering': ['Python practice', 'Machine learning', 'Deep learning', 'RAG & AI agents', 'AI project'],
  DSA: ['C++ fundamentals', 'Arrays & strings', 'Algorithms', 'Problem-solving practice'],
  Others: ['College classes', 'Assignments', 'Exams', 'Personal activities', 'Breaks', 'Travel'],
};

export const CATEGORY_META: Record<
  ActivityCategory,
  { color: string; barClass: string; badgeClass: string; shortLabel: string }
> = {
  Communication: {
    color: '#38BDF8',
    barClass: 'bg-[#38BDF8]',
    badgeClass: 'bg-[#38BDF8]/15 text-[#0369A1] dark:text-[#7DD3FC] border-[#38BDF8]/35',
    shortLabel: 'Comm',
  },
  'Full-Stack Development': {
    color: '#A78BFA',
    barClass: 'bg-[#A78BFA]',
    badgeClass: 'bg-[#A78BFA]/15 text-[#6D28D9] dark:text-[#C4B5FD] border-[#A78BFA]/35',
    shortLabel: 'Full-Stack',
  },
  'AI Engineering': {
    color: '#B9FF62',
    barClass: 'bg-[#B9FF62]',
    badgeClass: 'bg-[#B9FF62]/15 text-[#365F00] dark:text-[#B9FF62] border-[#B9FF62]/40',
    shortLabel: 'AI Eng',
  },
  DSA: {
    color: '#FF7A3D',
    barClass: 'bg-[#FF7A3D]',
    badgeClass: 'bg-[#FF7A3D]/15 text-[#B43D06] dark:text-[#FF9D70] border-[#FF7A3D]/35',
    shortLabel: 'DSA',
  },
  Others: {
    color: '#8E9990',
    barClass: 'bg-[#8E9990]',
    badgeClass: 'bg-[#8E9990]/15 text-[#4D584F] dark:text-[#C5CFC7] border-[#8E9990]/35',
    shortLabel: 'Others',
  },
};

export function isValidActivityCategory(val: string): val is ActivityCategory {
  return (ACTIVITY_CATEGORIES as readonly string[]).includes(val);
}

export function isLearningCategory(cat: ActivityCategory): cat is LearningActivityCategory {
  return cat !== 'Others';
}

export function formatHourSlot(hour: number): string {
  const h = Math.max(0, Math.min(23, Math.floor(hour)));
  const start = String(h).padStart(2, '0');
  const end = h === 23 ? '23:59' : `${String(h + 1).padStart(2, '0')}:00`;
  return `${start}:00–${end}`;
}

export function formatShortHour(hour: number): string {
  const h = Math.max(0, Math.min(23, Math.floor(hour)));
  return `${String(h).padStart(2, '0')}:00`;
}

export function formatMinutes(total: number): string {
  const safe = Math.max(0, Math.round(total));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function getIstNowParts(now = new Date()): { date: string; hour: number; minute: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: TIMEZONE_IST,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const map: Record<string, string> = {};
    for (const p of parts) map[p.type] = p.value;
    const rawHour = Number(map.hour ?? '0');
    return {
      date: `${map.year}-${map.month}-${map.day}`,
      hour: rawHour === 24 ? 0 : rawHour,
      minute: Number(map.minute ?? '0'),
    };
  } catch {
    return {
      date: getLocalIsoDate(now),
      hour: now.getHours(),
      minute: now.getMinutes(),
    };
  }
}

export function shiftIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function getDateRangeForPeriod(
  period: 'daily' | 'weekly' | 'monthly',
  anchorDate: string,
): { start: string; end: string; dates: string[] } {
  if (period === 'daily') {
    return { start: anchorDate, end: anchorDate, dates: [anchorDate] };
  }
  if (period === 'weekly') {
    const [y, m, d] = anchorDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    const dow = dt.getUTCDay(); // 0=Sun..6=Sat
    const mondayOffset = dow === 0 ? -6 : 1 - dow;
    const start = shiftIsoDate(anchorDate, mondayOffset);
    const dates = Array.from({ length: 7 }, (_, i) => shiftIsoDate(start, i));
    return { start, end: dates[dates.length - 1], dates };
  }
  const [y, m] = anchorDate.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ym = `${y}-${String(m).padStart(2, '0')}`;
  const dates = Array.from({ length: daysInMonth }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  return { start: dates[0], end: dates[dates.length - 1], dates };
}

export function computeCategoryTotals(entries: HourlyTimeEntry[]): CategoryTotal[] {
  const minutesByCat = new Map<ActivityCategory, number>();
  const countByCat = new Map<ActivityCategory, number>();
  for (const cat of ACTIVITY_CATEGORIES) {
    minutesByCat.set(cat, 0);
    countByCat.set(cat, 0);
  }
  let totalLogged = 0;
  for (const e of entries) {
    if (e.entryStatus !== 'logged') continue;
    const mins = Math.max(0, e.durationMinutes);
    minutesByCat.set(e.category, (minutesByCat.get(e.category) || 0) + mins);
    countByCat.set(e.category, (countByCat.get(e.category) || 0) + 1);
    totalLogged += mins;
  }

  return ACTIVITY_CATEGORIES.map((cat) => {
    const minutes = minutesByCat.get(cat) || 0;
    return {
      category: cat,
      minutes,
      percentage: totalLogged > 0 ? Math.round((minutes / totalLogged) * 100) : 0,
      entryCount: countByCat.get(cat) || 0,
      isLearning: isLearningCategory(cat),
      goalKey: CATEGORY_TO_GOAL_KEY[cat],
    };
  });
}

export function build24HourSlots(
  date: string,
  entries: HourlyTimeEntry[],
  now = new Date(),
): {
  slots: HourSlotSummary[];
  accountedHoursCount: number;
  pendingHoursCount: number;
  unrecordedHoursCount: number;
  unavailableHoursCount: number;
} {
  const nowIst = getIstNowParts(now);
  const byHour = new Map<number, HourlyTimeEntry[]>();
  for (const e of entries) {
    if (e.entryDate !== date) continue;
    const list = byHour.get(e.hourSlot) || [];
    list.push(e);
    byHour.set(e.hourSlot, list);
  }

  let accountedHoursCount = 0;
  let pendingHoursCount = 0;
  let unrecordedHoursCount = 0;
  let unavailableHoursCount = 0;

  const slots: HourSlotSummary[] = [];
  for (let h = 0; h < 24; h++) {
    const slotEntries = (byHour.get(h) || []).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const loggedMinutes = slotEntries
      .filter((e) => e.entryStatus === 'logged')
      .reduce((sum, e) => sum + Math.max(0, e.durationMinutes), 0);
    const hasUnavailable = slotEntries.some((e) => e.entryStatus === 'unavailable');
    const hasUnrecorded = slotEntries.some((e) => e.entryStatus === 'unrecorded');

    let state: HourSlotState;
    if (loggedMinutes >= 60) {
      state = 'complete';
      accountedHoursCount++;
    } else if (loggedMinutes > 0) {
      state = 'partial';
      accountedHoursCount++;
    } else if (hasUnavailable) {
      state = 'unavailable';
      unavailableHoursCount++;
    } else if (hasUnrecorded) {
      state = 'unrecorded';
      unrecordedHoursCount++;
    } else if (date < nowIst.date) {
      state = 'pending';
      pendingHoursCount++;
    } else if (date > nowIst.date) {
      state = 'upcoming';
    } else if (h < nowIst.hour) {
      state = 'pending';
      pendingHoursCount++;
    } else if (h === nowIst.hour) {
      state = 'current';
    } else {
      state = 'upcoming';
    }

    slots.push({
      hourSlot: h,
      label: formatHourSlot(h),
      shortLabel: formatShortHour(h),
      state,
      loggedMinutes,
      remainingMinutes: Math.max(0, 60 - loggedMinutes),
      entries: slotEntries,
    });
  }

  return {
    slots,
    accountedHoursCount,
    pendingHoursCount,
    unrecordedHoursCount,
    unavailableHoursCount,
  };
}

export function buildDailyComparisonSeries(
  dates: string[],
  entries: HourlyTimeEntry[],
): DailyComparisonPoint[] {
  const byDate = new Map<string, DailyComparisonPoint>();
  for (const dt of dates) {
    const [, mm, dd] = dt.split('-');
    byDate.set(dt, {
      date: dt,
      label: `${mm}/${dd}`,
      Communication: 0,
      'Full-Stack Development': 0,
      'AI Engineering': 0,
      DSA: 0,
      Others: 0,
      totalMinutes: 0,
      learningMinutes: 0,
    });
  }
  for (const e of entries) {
    if (e.entryStatus !== 'logged') continue;
    const pt = byDate.get(e.entryDate);
    if (!pt) continue;
    const mins = Math.max(0, e.durationMinutes);
    pt[e.category] += mins;
    pt.totalMinutes += mins;
    if (isLearningCategory(e.category)) {
      pt.learningMinutes += mins;
    }
  }
  return dates.map((d) => byDate.get(d)!);
}
