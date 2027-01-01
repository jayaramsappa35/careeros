import type { ActivityCategory, DayPlanBlockItem, HourlyTimeEntry } from '../types/timeTracker.ts';

export type Plan24Category = DayPlanBlockItem['category'];

export interface HourPlanBlock extends DayPlanBlockItem {
  category: Plan24Category;
}

export type DayPresetKey = 'weekday' | 'sprint' | 'deepwork' | 'builder' | 'blank';

export const PLAN_CATEGORIES: Plan24Category[] = [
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

export const LEARNING_PLAN_CATEGORIES = new Set<Plan24Category>([
  'AI Engineering',
  'Full-Stack Development',
  'DSA',
  'Communication',
]);

export function mapPlanCategoryToTrackerCategory(cat: Plan24Category): ActivityCategory {
  if (cat === 'AI Engineering') return 'AI Engineering';
  if (cat === 'Full-Stack Development') return 'Full-Stack Development';
  if (cat === 'DSA') return 'DSA';
  if (cat === 'Communication') return 'Communication';
  return 'Others';
}

export interface BuiltInDayTemplateMeta {
  key: Exclude<DayPresetKey, 'blank'>;
  name: string;
  tagline: string;
  accentClass: string;
}

export const BUILT_IN_DAY_TEMPLATES: BuiltInDayTemplateMeta[] = [
  {
    key: 'weekday',
    name: 'Weekday',
    tagline: 'Work/college 9–6 + morning DSA & evening AI/FS build',
    accentClass: 'bg-[#3B82F6]',
  },
  {
    key: 'sprint',
    name: 'Sprint',
    tagline: 'High-output 10h learning & shipping sprint',
    accentClass: 'bg-[#B9FF62]',
  },
  {
    key: 'deepwork',
    name: 'Deep Work',
    tagline: 'Long uninterrupted 3h maker blocks + calm recovery',
    accentClass: 'bg-[#F59E0B]',
  },
  {
    key: 'builder',
    name: 'AI + FS Builder',
    tagline: 'Balanced full-day roadmap, coding & speaking',
    accentClass: 'bg-[#10B981]',
  },
];

export function buildPreset24hBlocks(preset: DayPresetKey | 'workday'): HourPlanBlock[] {
  const normalized: DayPresetKey = preset === 'workday' ? 'weekday' : preset;

  const make = (
    hourSlot: number,
    category: Plan24Category,
    title: string,
    plannedMinutes = 60,
  ): HourPlanBlock => ({
    hourSlot,
    title,
    category,
    plannedMinutes,
    done: false,
    loggedToTracker: false,
    linkedProjectId: null,
    linkedGoalId: null,
  });

  if (normalized === 'blank') {
    return Array.from({ length: 24 }, (_, h) => make(h, h < 6 ? 'Sleep / Rest' : 'Others', '', 60));
  }

  if (normalized === 'weekday') {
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

  if (normalized === 'sprint') {
    return Array.from({ length: 24 }, (_, h) => {
      if (h < 6 || h === 23) return make(h, 'Sleep / Rest', 'Sleep');
      if (h === 6) return make(h, 'Meals / Health', 'Morning exercise & hydration');
      if (h === 7) return make(h, 'Meals / Health', 'Breakfast & sprint plan review');
      if (h >= 8 && h <= 10) return make(h, 'AI Engineering', 'Deep AI Engineer sprint block');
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

  if (normalized === 'deepwork') {
    return Array.from({ length: 24 }, (_, h) => {
      if (h < 6 || h === 23) return make(h, 'Sleep / Rest', h === 23 ? 'Lights out & recovery sleep' : 'Deep sleep');
      if (h === 6) return make(h, 'Meals / Health', 'Morning walk, sunlight & hydration');
      if (h === 7) return make(h, 'Meals / Health', 'Breakfast & set 1 priority');
      if (h >= 8 && h <= 10) return make(h, 'AI Engineering', 'Deep Work Block 1 — AI Engineering (zero distractions)');
      if (h === 11) return make(h, 'Break / Buffer', 'NSDR / stretch / screen-free break');
      if (h >= 12 && h <= 13) return make(h, 'Meals / Health', h === 12 ? 'Lunch & slow reset' : 'Walk & mental recovery');
      if (h >= 14 && h <= 16) return make(h, 'Full-Stack Development', 'Deep Work Block 2 — Build & ship feature');
      if (h === 17) return make(h, 'Break / Buffer', 'Workout / gym & shower');
      if (h === 18) return make(h, 'DSA', 'Focused DSA pattern session');
      if (h === 19) return make(h, 'Communication', 'Write notes & explain today out loud');
      if (h === 20) return make(h, 'Meals / Health', 'Dinner & unwind');
      if (h === 21) return make(h, 'Break / Buffer', 'Light reading & analog reset');
      return make(h, 'Others', '5-minute wrap-up & prep tomorrow');
    });
  }

  // Balanced: AI + Full-Stack Builder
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

export function planCategoryBarClass(cat: Plan24Category): string {
  switch (cat) {
    case 'AI Engineering':
      return 'bg-[#63B000] dark:bg-[#B9FF62]';
    case 'Full-Stack Development':
      return 'bg-[#3B82F6]';
    case 'DSA':
      return 'bg-[#F59E0B]';
    case 'Communication':
      return 'bg-[#EC4899]';
    case 'Work / College':
      return 'bg-[#8B5CF6]';
    case 'Sleep / Rest':
      return 'bg-[#6366F1]/55';
    case 'Meals / Health':
      return 'bg-[#10B981]/65';
    default:
      return 'bg-[#94A39B]/45';
  }
}

export function summarizeTemplateBlocks(blocks: DayPlanBlockItem[]): {
  learningMinutes: number;
  sleepMinutes: number;
  workMinutes: number;
  otherMinutes: number;
  learningHoursLabel: string;
} {
  let learningMinutes = 0;
  let sleepMinutes = 0;
  let workMinutes = 0;
  let otherMinutes = 0;
  for (const b of blocks) {
    const mins = Math.max(0, Math.min(60, b.plannedMinutes || 60));
    if (LEARNING_PLAN_CATEGORIES.has(b.category)) learningMinutes += mins;
    else if (b.category === 'Sleep / Rest') sleepMinutes += mins;
    else if (b.category === 'Work / College') workMinutes += mins;
    else otherMinutes += mins;
  }
  const hrs = learningMinutes / 60;
  const learningHoursLabel = Number.isInteger(hrs) ? `${hrs}h` : `${hrs.toFixed(1)}h`;
  return { learningMinutes, sleepMinutes, workMinutes, otherMinutes, learningHoursLabel };
}

export interface BulkTemplateBatch {
  category: ActivityCategory;
  activityName: string;
  description: string;
  durationMinutes: number;
  linkedProjectId: string | null;
  linkedGoalId: string | null;
  hourSlots: number[];
}

export function groupBlocksForBulkApply(
  blocks: DayPlanBlockItem[],
  options: {
    rangeStart: number;
    rangeEnd: number;
    onlyOpenSlots: boolean;
    slotLoggedMinutes: Map<number, number>;
    includeNonLearning: boolean;
    templateName: string;
  },
): BulkTemplateBatch[] {
  const start = Math.max(0, Math.min(23, options.rangeStart));
  const end = Math.max(start, Math.min(23, options.rangeEnd));
  const map = new Map<string, BulkTemplateBatch>();

  for (const b of blocks) {
    if (b.hourSlot < start || b.hourSlot > end) continue;
    const isLearning = LEARNING_PLAN_CATEGORIES.has(b.category);
    if (!options.includeNonLearning && !isLearning) continue;
    const used = options.slotLoggedMinutes.get(b.hourSlot) || 0;
    if (options.onlyOpenSlots && used > 0) continue;
    if (used >= 60) continue;

    const category = mapPlanCategoryToTrackerCategory(b.category);
    const activityName = (b.title || b.category).trim().slice(0, 120);
    const durationMinutes = Math.max(5, Math.min(60, b.plannedMinutes || 60));
    const linkedProjectId = b.linkedProjectId || null;
    const linkedGoalId = b.linkedGoalId || null;
    const key = `${category}::${activityName.toLowerCase()}::${durationMinutes}::${linkedProjectId || ''}`;
    const existing = map.get(key);
    if (existing) {
      existing.hourSlots.push(b.hourSlot);
    } else {
      map.set(key, {
        category,
        activityName,
        description: `Applied from "${options.templateName}" template (${b.category})`,
        durationMinutes,
        linkedProjectId,
        linkedGoalId,
        hourSlots: [b.hourSlot],
      });
    }
  }

  return Array.from(map.values()).map((batch) => ({
    ...batch,
    hourSlots: batch.hourSlots.sort((a, b) => a - b),
  }));
}

export function blocksFromLoggedDay(entries: HourlyTimeEntry[]): HourPlanBlock[] {
  const byHour = new Map<number, HourlyTimeEntry[]>();
  for (const e of entries) {
    if (e.entryStatus !== 'logged') continue;
    const list = byHour.get(e.hourSlot) || [];
    list.push(e);
    byHour.set(e.hourSlot, list);
  }
  return Array.from({ length: 24 }, (_, hourSlot) => {
    const list = byHour.get(hourSlot) || [];
    if (list.length === 0) {
      return {
        hourSlot,
        title: hourSlot < 6 ? 'Sleep' : 'Unplanned',
        category: hourSlot < 6 ? 'Sleep / Rest' : 'Others',
        plannedMinutes: 60,
        done: false,
        loggedToTracker: false,
        linkedProjectId: null,
        linkedGoalId: null,
      };
    }
    const primary = [...list].sort((a, b) => b.durationMinutes - a.durationMinutes)[0];
    const totalMins = Math.min(60, list.reduce((s, e) => s + Math.max(0, e.durationMinutes), 0));
    const cat: Plan24Category =
      primary.category === 'AI Engineering' ||
      primary.category === 'Full-Stack Development' ||
      primary.category === 'DSA' ||
      primary.category === 'Communication'
        ? primary.category
        : 'Others';
    return {
      hourSlot,
      title: primary.activityName || cat,
      category: cat,
      plannedMinutes: Math.max(5, totalMins),
      done: false,
      loggedToTracker: false,
      linkedProjectId: primary.linkedProjectId || null,
      linkedGoalId: primary.linkedGoalId || null,
    };
  });
}
