import { getIstNowParts } from './timeTrackerUtils.ts';
import type { DayPlanBlockItem, DayTemplate } from '../types/timeTracker.ts';
import { buildPreset24hBlocks, type DayPresetKey } from './dayTemplatePresets.ts';

export interface DailyAutomationSettings {
  autoApplyMorningPlan: boolean;
  fallbackPresetKey: Exclude<DayPresetKey, 'blank'>;
  lastAutoAppliedDate: string;
  bedtimeReminderEnabled: boolean;
  bedtimeReminderTime: string; // HH:MM (24h, IST)
  lastBedtimeDismissedDate: string;
  bedtimeSnoozedUntilMs: number;
  autoLinkSessions: boolean;
  defaultProjectId: string;
  defaultGoalId: string;
}

const STORAGE_PREFIX = 'careeros_daily_automations_v1:';
export const DAILY_AUTOMATIONS_EVENT = 'careeros-daily-automations-updated';

export const DEFAULT_AUTOMATION_SETTINGS: DailyAutomationSettings = {
  autoApplyMorningPlan: true,
  fallbackPresetKey: 'weekday',
  lastAutoAppliedDate: '',
  bedtimeReminderEnabled: true,
  bedtimeReminderTime: '22:00',
  lastBedtimeDismissedDate: '',
  bedtimeSnoozedUntilMs: 0,
  autoLinkSessions: true,
  defaultProjectId: '',
  defaultGoalId: '',
};

function getStorageKey(userId?: string | null): string {
  return `${STORAGE_PREFIX}${userId || 'anon'}`;
}

export function loadDailyAutomationSettings(userId?: string | null): DailyAutomationSettings {
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return { ...DEFAULT_AUTOMATION_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<DailyAutomationSettings>;
    const preset: DailyAutomationSettings['fallbackPresetKey'] =
      parsed.fallbackPresetKey === 'sprint' ||
      parsed.fallbackPresetKey === 'deepwork' ||
      parsed.fallbackPresetKey === 'builder'
        ? parsed.fallbackPresetKey
        : 'weekday';
    const timeOk =
      typeof parsed.bedtimeReminderTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.bedtimeReminderTime);
    return {
      autoApplyMorningPlan: parsed.autoApplyMorningPlan !== false,
      fallbackPresetKey: preset,
      lastAutoAppliedDate: typeof parsed.lastAutoAppliedDate === 'string' ? parsed.lastAutoAppliedDate : '',
      bedtimeReminderEnabled: parsed.bedtimeReminderEnabled !== false,
      bedtimeReminderTime: timeOk ? parsed.bedtimeReminderTime! : '22:00',
      lastBedtimeDismissedDate:
        typeof parsed.lastBedtimeDismissedDate === 'string' ? parsed.lastBedtimeDismissedDate : '',
      bedtimeSnoozedUntilMs:
        typeof parsed.bedtimeSnoozedUntilMs === 'number' && Number.isFinite(parsed.bedtimeSnoozedUntilMs)
          ? parsed.bedtimeSnoozedUntilMs
          : 0,
      autoLinkSessions: parsed.autoLinkSessions !== false,
      defaultProjectId: typeof parsed.defaultProjectId === 'string' ? parsed.defaultProjectId : '',
      defaultGoalId: typeof parsed.defaultGoalId === 'string' ? parsed.defaultGoalId : '',
    };
  } catch {
    return { ...DEFAULT_AUTOMATION_SETTINGS };
  }
}

export function saveDailyAutomationSettings(
  userId: string | null | undefined,
  patch: Partial<DailyAutomationSettings>,
): DailyAutomationSettings {
  const next = { ...loadDailyAutomationSettings(userId), ...patch };
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(next));
    window.dispatchEvent(new Event(DAILY_AUTOMATIONS_EVENT));
  } catch {
    // ignore storage errors
  }
  return next;
}

/**
 * Checks whether the morning auto-apply rule should run for `todayDate`.
 * Never overwrites a day that already has planned blocks or was already auto-applied today.
 */
export function shouldAutoApplyMorningPlan(params: {
  settings: DailyAutomationSettings;
  todayDate: string;
  hasExistingPlan: boolean;
  existingPlannedCount?: number;
}): boolean {
  if (!params.settings.autoApplyMorningPlan) return false;
  if (params.settings.lastAutoAppliedDate === params.todayDate) return false;
  if (params.hasExistingPlan || (params.existingPlannedCount ?? 0) > 0) return false;
  return true;
}

export function pickMorningPlanTemplate(params: {
  templates: DayTemplate[];
  fallbackPresetKey: Exclude<DayPresetKey, 'blank'>;
}): { name: string; blocks: DayPlanBlockItem[]; templateId: string | null } {
  const def = params.templates.find((t) => t.isDefault && Array.isArray(t.blocks) && t.blocks.length > 0);
  if (def) {
    return {
      name: def.name,
      blocks: def.blocks,
      templateId: def.id,
    };
  }
  const labels: Record<Exclude<DayPresetKey, 'blank'>, string> = {
    weekday: 'Weekday',
    sprint: 'Sprint',
    deepwork: 'Deep Work',
    builder: 'AI + FS Builder',
  };
  return {
    name: labels[params.fallbackPresetKey],
    blocks: buildPreset24hBlocks(params.fallbackPresetKey),
    templateId: null,
  };
}

/**
 * Parses HH:MM into minutes since midnight.
 */
export function parseTimeToMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return 22 * 60;
  const h = Math.max(0, Math.min(23, Number(m[1]) || 0));
  const min = Math.max(0, Math.min(59, Number(m[2]) || 0));
  return h * 60 + min;
}

/**
 * Returns true if the smart end-of-day bedtime reminder should appear now.
 * Fires starting 30 minutes before `bedtimeReminderTime` until midnight,
 * unless dismissed today, snoozed, or already finalized.
 */
export function isBedtimeReminderDue(params: {
  settings: DailyAutomationSettings;
  nowMs?: number;
  todayDate?: string;
  nowMinutes?: number;
  isReviewFinalized: boolean;
  leadMinutes?: number;
}): boolean {
  const { settings, isReviewFinalized } = params;
  if (!settings.bedtimeReminderEnabled || isReviewFinalized) return false;
  const nowMs = params.nowMs ?? Date.now();
  const ist = getIstNowParts();
  const todayDate = params.todayDate ?? ist.date;
  if (settings.lastBedtimeDismissedDate === todayDate) return false;
  if (settings.bedtimeSnoozedUntilMs > nowMs) return false;

  const currentMins = params.nowMinutes ?? ist.hour * 60 + ist.minute;
  const bedtimeMins = parseTimeToMinutes(settings.bedtimeReminderTime);
  const lead = params.leadMinutes ?? 45;
  const windowStart = Math.max(0, bedtimeMins - lead);

  return currentMins >= windowStart && currentMins <= 23 * 60 + 59;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'this', 'that', 'your', 'session',
  'work', 'study', 'learn', 'learning', 'practice', 'build', 'daily', 'project', 'goal',
  'hour', 'mins', 'minutes', 'deep', 'focus', 'coding', 'code', 'review', 'notes',
]);

function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function categoryKeywords(category: string): string[] {
  const c = (category || '').toLowerCase();
  if (c.includes('ai')) return ['ai', 'ml', 'llm', 'rag', 'agent', 'python', 'model', 'prompt', 'gen'];
  if (c.includes('full-stack') || c.includes('fullstack') || c.includes('web')) {
    return ['react', 'next', 'node', 'api', 'backend', 'frontend', 'sql', 'db', 'typescript', 'web', 'app', 'careeros'];
  }
  if (c.includes('dsa')) return ['dsa', 'algo', 'algorithm', 'leetcode', 'graph', 'tree', 'dp', 'array', 'arraylist'];
  if (c.includes('communication') || c.includes('comm')) {
    return ['comm', 'speak', 'speaking', 'english', 'interview', 'presentation', 'writing', 'pitch'];
  }
  return [];
}

export interface LinkableProject {
  id: string;
  title: string;
  status?: string;
  category?: string;
  techStack?: string[];
}

export interface LinkableGoal {
  id: string;
  title: string;
  category?: string;
  status?: string;
}

/**
 * Zero-API matcher that picks the best project & goal for a timer or coding session.
 * Priority: explicit session selection > user default automation setting > keyword/category score.
 */
export function findBestProjectAndGoalMatch(params: {
  label: string;
  category: string;
  projects: LinkableProject[];
  goals: LinkableGoal[];
  settings?: DailyAutomationSettings;
  explicitProjectId?: string;
  explicitGoalId?: string;
}): {
  projectId: string;
  goalId: string;
  projectAutoMatched: boolean;
  goalAutoMatched: boolean;
} {
  const { label, category, projects, goals, settings, explicitProjectId, explicitGoalId } = params;
  const tokens = new Set([...tokenize(label), ...categoryKeywords(category)]);

  let projectId = explicitProjectId || '';
  let projectAutoMatched = false;

  if (!projectId && settings?.autoLinkSessions !== false) {
    if (settings?.defaultProjectId && projects.some((p) => p.id === settings.defaultProjectId)) {
      projectId = settings.defaultProjectId;
      projectAutoMatched = true;
    } else if (projects.length > 0) {
      let bestScore = 0;
      let bestId = '';
      for (const p of projects) {
        if (p.status === 'Archived' || p.status === 'Completed') continue;
        const pTokens = tokenize(`${p.title} ${p.category || ''} ${(p.techStack || []).join(' ')}`);
        let score = 0;
        for (const t of pTokens) {
          if (tokens.has(t)) score += 2;
        }
        if (score > bestScore) {
          bestScore = score;
          bestId = p.id;
        }
      }
      if (bestScore >= 2) {
        projectId = bestId;
        projectAutoMatched = true;
      }
    }
  }

  let goalId = explicitGoalId || '';
  let goalAutoMatched = false;

  if (!goalId && settings?.autoLinkSessions !== false) {
    if (settings?.defaultGoalId && goals.some((g) => g.id === settings.defaultGoalId)) {
      goalId = settings.defaultGoalId;
      goalAutoMatched = true;
    } else if (goals.length > 0) {
      let bestScore = 0;
      let bestId = '';
      for (const g of goals) {
        if (g.status === 'Completed' || g.status === 'Archived') continue;
        const gTokens = tokenize(`${g.title} ${g.category || ''}`);
        let score = 0;
        for (const t of gTokens) {
          if (tokens.has(t)) score += 2;
        }
        if (
          g.category &&
          category &&
          g.category.toLowerCase().includes(category.toLowerCase().split(' ')[0])
        ) {
          score += 3;
        }
        if (score > bestScore) {
          bestScore = score;
          bestId = g.id;
        }
      }
      if (bestScore >= 2) {
        goalId = bestId;
        goalAutoMatched = true;
      }
    }
  }

  return { projectId, goalId, projectAutoMatched, goalAutoMatched };
}

/**
 * Returns the 7 ISO dates (Monday..Sunday) containing `anchorDate`.
 */
export function getWeekDatesFromAnchor(anchorDate: string): string[] {
  const [y, m, d] = anchorDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2027, (m || 1) - 1, d || 1));
  const isoDay = dt.getUTCDay() || 7; // Mon=1..Sun=7
  const monday = new Date(dt.getTime() - (isoDay - 1) * 86400000);
  const dates: string[] = [];
  for (let i = 0; i < 7; i++) {
    dates.push(new Date(monday.getTime() + i * 86400000).toISOString().slice(0, 10));
  }
  return dates;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2027, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}
