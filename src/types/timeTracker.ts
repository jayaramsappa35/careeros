export const ACTIVITY_CATEGORIES = [
  'Communication',
  'Full-Stack Development',
  'AI Engineering',
  'DSA',
  'Others',
] as const;

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export type LearningActivityCategory = Exclude<ActivityCategory, 'Others'>;

export type HourEntryStatus = 'logged' | 'unavailable' | 'unrecorded';

export interface TimeEntryChangeLog {
  at: string;
  action: 'created' | 'updated' | 'marked';
  note?: string;
  previous?: {
    hourSlot: number;
    category: ActivityCategory;
    activityName: string;
    description: string;
    durationMinutes: number;
    entryStatus: HourEntryStatus;
    linkedConceptId: string | null;
  };
  next?: {
    hourSlot: number;
    category: ActivityCategory;
    activityName: string;
    description: string;
    durationMinutes: number;
    entryStatus: HourEntryStatus;
    linkedConceptId: string | null;
  };
}

export interface HourlyTimeEntry {
  id: string;
  entryDate: string; // YYYY-MM-DD in Asia/Kolkata
  hourSlot: number; // 0..23
  entryStatus: HourEntryStatus;
  category: ActivityCategory;
  activityName: string;
  description: string;
  durationMinutes: number; // 0..60
  startTime?: string;
  endTime?: string;
  source?: 'manual' | 'automatic';
  linkedGoalId: string | null;
  linkedConceptId: string | null;
  linkedProjectId?: string | null;
  linkedProjectTitle?: string | null;
  changeHistory: TimeEntryChangeLog[];
  clientMutationId: string | null;
  createdAt: string;
  updatedAt: string;
  pendingSync?: boolean;
}

export interface CategoryTotal {
  category: ActivityCategory;
  minutes: number;
  percentage: number; // % of total recorded logged minutes
  entryCount: number;
  isLearning: boolean;
  goalKey: string | null;
}

export type HourSlotState =
  | 'complete' // logged === 60m
  | 'partial' // 0 < logged < 60m
  | 'unavailable' // explicitly marked unavailable
  | 'unrecorded' // explicitly marked not recorded
  | 'pending' // elapsed hour in Asia/Kolkata with no entry
  | 'current' // currently active hour in Asia/Kolkata with no entry yet
  | 'upcoming'; // future hour

export interface HourSlotSummary {
  hourSlot: number;
  label: string; // e.g. "09:00–10:00"
  shortLabel: string; // e.g. "09:00"
  state: HourSlotState;
  loggedMinutes: number;
  remainingMinutes: number;
  entries: HourlyTimeEntry[];
}

export interface TimeTrackerDayConceptOption {
  id: string;
  goalId: string;
  goalKey: string;
  title: string;
  status: string;
}

export interface TimeTrackerDayResponse {
  date: string;
  timezone: 'Asia/Kolkata';
  nowDate: string;
  nowHour: number;
  slots: HourSlotSummary[];
  entries: HourlyTimeEntry[];
  categoryTotals: CategoryTotal[];
  totalRecordedMinutes: number;
  totalLearningMinutes: number;
  totalOthersMinutes: number;
  accountedHoursCount: number;
  pendingHoursCount: number;
  unrecordedHoursCount: number;
  unavailableHoursCount: number;
  concepts: TimeTrackerDayConceptOption[];
  goals: Array<{ id: string; goalKey: string; title: string }>;
  projects?: Array<{ id: string; title: string; status: string }>;
  weeklySummary?: {
    weekStart: string;
    weekEnd: string;
    targetHours: number;
    loggedLearningMinutes: number;
    loggedTotalMinutes: number;
    completionPct: number;
    projectsBreakdown: Array<{ projectId: string; title: string; minutes: number }>;
  };
  dailyPlan: {
    planDate: string;
    availableMinutes: number;
    plannedTotalMinutes: number;
    items: Array<{
      id: string;
      goalId: string;
      goalKey: string;
      goalTitle: string;
      conceptId: string | null;
      title: string;
      plannedMinutes: number;
      done: boolean;
    }>;
  } | null;
}

export interface DayPlanBlockItem {
  hourSlot: number;
  title: string;
  category:
    | 'AI Engineering'
    | 'Full-Stack Development'
    | 'DSA'
    | 'Communication'
    | 'Work / College'
    | 'Sleep / Rest'
    | 'Meals / Health'
    | 'Break / Buffer'
    | 'Others';
  plannedMinutes: number;
  done: boolean;
  loggedToTracker: boolean;
  linkedProjectId?: string | null;
  linkedGoalId?: string | null;
}

export interface DayTemplate {
  id: string;
  name: string;
  description: string;
  blocks: DayPlanBlockItem[];
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DailyPlan24hRecord {
  id: string;
  planDate: string;
  templateId: string | null;
  templateName: string;
  blocks: DayPlanBlockItem[];
  notes: string;
  updatedAt: string;
}

export interface WrapUpSummary {
  date: string;
  tomorrowDate: string;
  totalRecordedMinutes: number;
  totalLearningMinutes: number;
  totalOthersMinutes: number;
  accountedHoursCount: number;
  pendingHoursCount: number;
  pendingHourSlots: number[];
  categoryTotals: CategoryTotal[];
  topProjects: Array<{ projectId: string; title: string; minutes: number }>;
  weeklyTargetHours: number;
  weeklyLearningMinutes: number;
  weeklyCompletionPct: number;
  existingReview: {
    id: string;
    status: string;
    learnedText: string;
    builtText: string;
    completedText: string;
    struggledText: string;
    nextPlanText: string;
    finalizedAt: string | null;
  } | null;
  tomorrowPlanTemplateName: string;
  suggestedLearnedText: string;
  suggestedBuiltText: string;
}

export interface DailyComparisonPoint {
  date: string;
  label: string;
  Communication: number;
  'Full-Stack Development': number;
  'AI Engineering': number;
  DSA: number;
  Others: number;
  totalMinutes: number;
  learningMinutes: number;
}

export interface TimeTrackerReportResponse {
  period: 'daily' | 'weekly' | 'monthly';
  anchorDate: string;
  rangeStart: string;
  rangeEnd: string;
  timezone: 'Asia/Kolkata';
  categoryTotals: CategoryTotal[];
  totalRecordedMinutes: number;
  totalLearningMinutes: number;
  totalOthersMinutes: number;
  dailySeries: DailyComparisonPoint[];
  activeDaysCount: number;
  totalDaysInRange: number;
  consistencyPct: number;
  mostActiveLearningCategory: ActivityCategory | null;
  activitiesCount: number;
  missedHoursCount: number;
  missedHourLabels: string[];
  learningNotes: Array<{ date: string; title: string; detail: string }>;
  goalProgress: Array<{
    goalId: string;
    goalKey: string;
    category: LearningActivityCategory;
    title: string;
    recordedMinutes: number;
    completedConcepts: number;
    totalConcepts: number;
    progressPct: number;
  }>;
  unfinishedConcepts: Array<{
    id: string;
    goalTitle: string;
    title: string;
    status: string;
    actualMinutes: number;
  }>;
  recentEntries: HourlyTimeEntry[];
}
