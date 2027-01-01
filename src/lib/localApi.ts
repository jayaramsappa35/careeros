import { offlineDb } from './offlineDb.ts';
import { handleLocalPersonalGoalsRequest } from './localPersonalGoalsApi.ts';
import { handleLocalFeatureRoutes } from './localFeatureFallbacks.ts';
import { runOfflineCareerAI } from './offlineAiEngine.ts';
import { getLocalIsoDate } from './dateUtils.ts';
import type {
  AccountabilityRollup,
  AccountabilityRollupItem,
  AccountabilityStatus,
  AccountabilitySummary,
  AccountabilityTimelineSlot,
  Achievement,
  Activity,
  ApplicationRecord,
  AuditLog,
  BackupImportCounts,
  CareerGoal,
  CommunicationSession,
  Contact,
  DailyReview,
  DailyReviewSnapshot,
  DashboardData,
  EducationItem,
  EvidenceItem,
  GoalMilestone,
  HeatmapDay,
  HourlyCheckIn,
  KnowledgeItem,
  LearningRecord,
  LearningSession,
  Opportunity,
  OutreachRecord,
  PeriodReportType,
  Profile,
  ProgressIntelligenceData,
  Project,
  ProjectMilestone,
  ProjectUpdate,
  ReminderPreferences,
  ResumeVersion,
  SavedAccountabilityReport,
  Skill,
  SkillAssessment,
  TimelineEntry,
  UploadedFileMeta,
} from '../types/career.ts';

const DEFAULT_TZ = 'Asia/Kolkata';

const DEFAULT_PREFS: ReminderPreferences = {
  enabled: true,
  paused: false,
  intervalMinutes: 60,
  followUpMinutes: 15,
  activeStartHour: 8,
  activeEndHour: 22,
  quietStartHour: 22,
  quietEndHour: 8,
  timezone: DEFAULT_TZ,
  dailyPlanEnabled: true,
  dailyPlanTime: '08:30',
  dailyReviewEnabled: true,
  dailyReviewTime: '21:30',
};

const ALL_ACCOUNTABILITY_STATUSES: AccountabilityStatus[] = [
  'Awaiting response',
  'Evidence required',
  'Evidence submitted',
  'Under review',
  'Verified',
  'Needs correction',
  'Snoozed',
  'On hold',
];

const PENDING_ACCOUNTABILITY_STATUSES = new Set<AccountabilityStatus>([
  'Awaiting response',
  'Evidence required',
  'Needs correction',
  'Snoozed',
  'On hold',
]);

interface StoredFileRecord extends UploadedFileMeta {
  dataBase64: string;
}

interface LocalUserContext {
  userId: string;
  email: string;
  displayName: string;
}

function uid(prefix = 'loc'): string {
  const r =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${r}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayStr(): string {
  return getLocalIsoDate();
}

function addDays(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function shortDayLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  return d.toLocaleDateString(undefined, { weekday: 'short' });
}

function shortMonthDay(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function safeStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

function safeNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function safeStrArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((x) => String(x)).filter(Boolean);
  if (typeof val === 'string') {
    return val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-CareerOS-Source': 'local-db',
    },
  });
}

async function readCollection<T>(userId: string, name: string, fallback: T): Promise<T> {
  try {
    const row = await offlineDb.localKV.get(`${userId}:ldb:${name}`);
    return row ? (row.value as T) : fallback;
  } catch {
    return fallback;
  }
}

async function writeCollection<T>(userId: string, name: string, value: T): Promise<void> {
  try {
    await offlineDb.localKV.put({
      key: `${userId}:ldb:${name}`,
      userId,
      value,
      updatedAt: nowIso(),
    });
  } catch {
    // ignore storage quota errors
  }
}

async function appendAudit(userId: string, action: string, entityType: string, entityId: string): Promise<void> {
  const logs = await readCollection<AuditLog[]>(userId, 'auditLogs', []);
  logs.unshift({
    id: uid('aud'),
    action,
    entityType,
    entityId,
    createdAt: nowIso(),
  });
  await writeCollection(userId, 'auditLogs', logs.slice(0, 120));
}

async function getOrInitProfile(ctx: LocalUserContext): Promise<Profile> {
  const existing = await readCollection<Profile | null>(ctx.userId, 'profile', null);
  if (existing) return existing;
  return {
    userId: ctx.userId,
    fullName: ctx.displayName || ctx.email.split('@')[0] || 'CareerOS User',
    headline: '',
    bio: '',
    location: '',
    targetRole: '',
    targetIndustry: '',
    phone: '',
    websiteUrl: '',
    githubUrl: '',
    linkedinUrl: '',
    portfolioUrl: '',
    weeklyStudyGoalHours: 10,
    themePreference: 'dark',
    archivedAt: null,
  };
}

function parseBody(init?: RequestInit): Record<string, unknown> {
  if (!init?.body || typeof init.body !== 'string') return {};
  try {
    const parsed = JSON.parse(init.body);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function toBase64Bytes(base64: string): Uint8Array {
  const raw = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  const bin = atob(raw);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function hasProofOnCheckIn(c: Partial<HourlyCheckIn>, files: StoredFileRecord[]): boolean {
  if (c.evidenceUrl && c.evidenceUrl.trim()) return true;
  if (c.evidenceId) return true;
  if (c.hasUploadedFile) return true;
  if (c.id && files.some((f) => f.entityType === 'check_in' && f.entityId === c.id)) return true;
  return false;
}

async function buildDailySnapshot(userId: string, dateStr: string): Promise<DailyReviewSnapshot> {
  const [activities, learning, comm, checkIns, achievements, evidence, files] = await Promise.all([
    readCollection<Activity[]>(userId, 'activities', []),
    readCollection<LearningRecord[]>(userId, 'learning', []),
    readCollection<CommunicationSession[]>(userId, 'communication', []),
    readCollection<HourlyCheckIn[]>(userId, 'checkIns', []),
    readCollection<Achievement[]>(userId, 'achievements', []),
    readCollection<EvidenceItem[]>(userId, 'evidence', []),
    readCollection<StoredFileRecord[]>(userId, 'files', []),
  ]);

  const dayActivities = activities.filter((a) => a.activityDate === dateStr);
  const daySessions = learning.flatMap((l) => l.sessions || []).filter((s) => s.sessionDate === dateStr);
  const dayComm = comm.filter((c) => c.sessionDate === dateStr);
  const dayCheckIns = checkIns.filter((c) => c.checkInDate === dateStr);
  const pendingCheckIns = checkIns.filter((c) => PENDING_ACCOUNTABILITY_STATUSES.has(c.accountabilityStatus));

  const actualMinutesTotal =
    dayActivities.reduce((s, a) => s + (a.durationMinutes || 0), 0) +
    daySessions.reduce((s, x) => s + (x.durationMinutes || 0), 0) +
    dayComm.reduce((s, x) => s + (x.durationMinutes || 0), 0);

  const estimatedMinutesTotal = dayActivities.reduce((s, a) => s + (a.estimatedMinutes || 0), 0);

  const verifiedCheckIns = dayCheckIns.filter((c) => c.accountabilityStatus === 'Verified');
  const unverifiedCheckIns = dayCheckIns.filter((c) => c.accountabilityStatus !== 'Verified');
  const evidenceSubmittedCount = dayCheckIns.filter(
    (c) => c.accountabilityStatus === 'Evidence submitted' || c.accountabilityStatus === 'Under review',
  ).length;
  const evidenceRequiredCount = dayCheckIns.filter(
    (c) => c.accountabilityStatus === 'Evidence required' || c.accountabilityStatus === 'Needs correction',
  ).length;
  const snoozedOrHold = dayCheckIns.filter(
    (c) => c.accountabilityStatus === 'Snoozed' || c.accountabilityStatus === 'On hold',
  );

  const verifiedAccomplishments = [
    ...verifiedCheckIns.map((c) => ({
      id: c.id,
      kind: 'check_in',
      title: c.activityPerformed || c.summary || `${c.windowStart}–${c.windowEnd}`,
      date: c.checkInDate,
      evidenceUrl: c.evidenceUrl,
      evidenceType: c.evidenceType,
    })),
    ...achievements
      .filter((a) => a.achievedDate === dateStr && a.evidenceStatus === 'Verified')
      .map((a) => ({
        id: a.id,
        kind: 'achievement',
        title: a.title,
        date: a.achievedDate,
        evidenceUrl: a.evidenceUrl,
        evidenceType: a.type,
      })),
  ];

  const unverifiedAccomplishments = [
    ...unverifiedCheckIns
      .filter((c) => c.activityPerformed || c.workCompleted)
      .map((c) => ({
        id: c.id,
        kind: 'check_in',
        title: c.activityPerformed || c.summary,
        date: c.checkInDate,
        status: c.accountabilityStatus,
        reason: c.noEvidenceReason || 'Pending verification',
      })),
    ...achievements
      .filter((a) => a.achievedDate === dateStr && a.evidenceStatus !== 'Verified')
      .map((a) => ({
        id: a.id,
        kind: 'achievement',
        title: a.title,
        date: a.achievedDate,
        status: a.evidenceStatus || 'Not Attached',
        reason: 'Supporting evidence not yet verified',
      })),
  ];

  const missingEvidence = [
    ...dayActivities
      .filter((a) => a.evidenceStatus !== 'Verified' && a.evidenceStatus !== 'Pending Verification')
      .map((a) => ({
        id: a.id,
        kind: 'activity',
        title: a.title,
        date: a.activityDate,
        status: a.evidenceStatus || 'Not Attached',
      })),
    ...evidence
      .filter((e) => e.capturedDate === dateStr && e.status !== 'Verified')
      .map((e) => ({
        id: e.id,
        kind: 'evidence',
        title: e.title,
        date: e.capturedDate,
        status: e.status || 'Pending Verification',
      })),
  ];

  return {
    actualMinutesTotal,
    estimatedMinutesTotal,
    activitiesCount: dayActivities.length,
    studySessionsCount: daySessions.length,
    commSessionsCount: dayComm.length,
    checkInsCompleted: dayCheckIns.filter((c) => c.status === 'completed').length,
    checkInsMissed: dayCheckIns.filter((c) => c.accountabilityStatus === 'Awaiting response').length,
    checkInsPending: pendingCheckIns.length,
    checkInsSnoozedOrHold: snoozedOrHold.length,
    checkInsEvidenceSubmitted: evidenceSubmittedCount,
    checkInsEvidenceRequired: evidenceRequiredCount,
    checkInsVerified: verifiedCheckIns.length,
    checkInsUnverified: unverifiedCheckIns.length,
    completedCheckInsList: dayCheckIns
      .filter((c) => c.status === 'completed')
      .map((c) => ({
        id: c.id,
        windowStart: c.windowStart,
        windowEnd: c.windowEnd,
        category: c.category,
        activityPerformed: c.activityPerformed,
        workCompleted: c.workCompleted,
        actualMinutes: c.actualMinutes,
        accountabilityStatus: c.accountabilityStatus,
        evidenceType: c.evidenceType,
        evidenceUrl: c.evidenceUrl,
        noEvidenceReason: c.noEvidenceReason,
      })),
    unansweredOrSnoozedList: pendingCheckIns.slice(0, 30).map((c) => ({
      id: c.id,
      checkInDate: c.checkInDate,
      windowStart: c.windowStart,
      windowEnd: c.windowEnd,
      accountabilityStatus: c.accountabilityStatus,
      snoozeCount: c.snoozeCount,
      holdReason: c.holdReason,
      rescheduledFor: c.rescheduledFor,
    })),
    verifiedAccomplishments,
    unverifiedAccomplishments,
    learningWork: daySessions.map((s) => ({
      id: s.id,
      topic: s.topicCovered,
      durationMinutes: s.durationMinutes,
      takeaways: s.keyTakeaways,
    })),
    projectWork: dayActivities
      .filter((a) => a.category === 'Projects' || a.category === 'Coding')
      .map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        durationMinutes: a.durationMinutes,
        status: a.status || 'Completed',
        evidenceStatus: hasProofOnCheckIn({}, files) ? 'Verified' : a.evidenceStatus || 'Self-Reported',
      })),
    unfinishedTasks: dayActivities
      .filter((a) => a.status && a.status !== 'Completed')
      .map((a) => ({
        id: a.id,
        kind: 'activity',
        title: a.title,
        dueDate: a.activityDate,
        status: a.status || 'Incomplete',
      })),
    missingEvidence,
  };
}

function buildReviewMarkdown(dateStr: string, r: Partial<DailyReview>, snap: DailyReviewSnapshot): string {
  const lines = [
    `# Daily Accountability Report — ${dateStr}`,
    '',
    `- **Actual logged time:** ${Math.round((snap.actualMinutesTotal / 60) * 10) / 10} hrs (${snap.actualMinutesTotal} min)`,
    `- **Check-ins completed:** ${snap.checkInsCompleted}`,
    `- **Verified accomplishments:** ${snap.checkInsVerified ?? 0}`,
    `- **Unverified / pending evidence:** ${(snap.checkInsEvidenceRequired ?? 0) + (snap.checkInsEvidenceSubmitted ?? 0)}`,
    `- **Pending / snoozed / on hold:** ${snap.checkInsPending ?? 0}`,
    '',
    '## Learned',
    r.learnedText || '_None recorded._',
    '',
    '## Built',
    r.builtText || '_None recorded._',
    '',
    '## Completed',
    r.completedText || '_None recorded._',
    '',
    '## Struggled / Blockers',
    r.struggledText || '_None recorded._',
    '',
    '## Next Plan',
    r.nextPlanText || '_None recorded._',
  ];
  return lines.join('\n');
}

async function buildDashboardData(ctx: LocalUserContext): Promise<DashboardData> {
  const [profile, activities, learning, projects, skills, achievements, goals, opps, comm, contacts] =
    await Promise.all([
      getOrInitProfile(ctx),
      readCollection<Activity[]>(ctx.userId, 'activities', []),
      readCollection<LearningRecord[]>(ctx.userId, 'learning', []),
      readCollection<Project[]>(ctx.userId, 'projects', []),
      readCollection<Skill[]>(ctx.userId, 'skills', []),
      readCollection<Achievement[]>(ctx.userId, 'achievements', []),
      readCollection<CareerGoal[]>(ctx.userId, 'goals', []),
      readCollection<Opportunity[]>(ctx.userId, 'opportunities', []),
      readCollection<CommunicationSession[]>(ctx.userId, 'communication', []),
      readCollection<Contact[]>(ctx.userId, 'contacts', []),
    ]);

  const today = todayStr();
  const weekCutoff = addDays(today, -6);
  const prevWeekStart = addDays(today, -13);
  const prevWeekEnd = addDays(today, -7);
  const monthCutoff = addDays(today, -29);
  const prevMonthStart = addDays(today, -59);
  const prevMonthEnd = addDays(today, -30);

  const sessions = learning.flatMap((l) => l.sessions || []);

  const minutesInRange = (start: string, end: string) =>
    activities.filter((a) => a.activityDate >= start && a.activityDate <= end).reduce((s, a) => s + a.durationMinutes, 0) +
    sessions.filter((x) => x.sessionDate >= start && x.sessionDate <= end).reduce((s, x) => s + x.durationMinutes, 0) +
    comm.filter((c) => c.sessionDate >= start && c.sessionDate <= end).reduce((s, c) => s + c.durationMinutes, 0);

  const weeklyHours = Math.round((minutesInRange(weekCutoff, today) / 60) * 10) / 10;
  const previousWeekHours = Math.round((minutesInRange(prevWeekStart, prevWeekEnd) / 60) * 10) / 10;
  const monthlyHours = Math.round((minutesInRange(monthCutoff, today) / 60) * 10) / 10;
  const previousMonthHours = Math.round((minutesInRange(prevMonthStart, prevMonthEnd) / 60) * 10) / 10;

  const activeDateSet = new Set<string>([
    ...activities.map((a) => a.activityDate),
    ...sessions.map((s) => s.sessionDate),
    ...comm.map((c) => c.sessionDate),
  ]);
  let streakDays = 0;
  let cursor = today;
  if (!activeDateSet.has(cursor)) cursor = addDays(cursor, -1);
  while (activeDateSet.has(cursor)) {
    streakDays++;
    cursor = addDays(cursor, -1);
  }

  const weeklyChart = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return {
      date,
      label: shortDayLabel(date),
      activityMinutes: activities.filter((a) => a.activityDate === date).reduce((s, a) => s + a.durationMinutes, 0),
      learningMinutes: sessions.filter((x) => x.sessionDate === date).reduce((s, x) => s + x.durationMinutes, 0),
      commMinutes: comm.filter((c) => c.sessionDate === date).reduce((s, c) => s + c.durationMinutes, 0),
    };
  });

  const heatmap: HeatmapDay[] = Array.from({ length: 84 }, (_, i) => {
    const date = addDays(today, i - 83);
    const activityMinutes = activities.filter((a) => a.activityDate === date).reduce((s, a) => s + a.durationMinutes, 0);
    const learningMinutes = sessions.filter((x) => x.sessionDate === date).reduce((s, x) => s + x.durationMinutes, 0);
    const commMinutes = comm.filter((c) => c.sessionDate === date).reduce((s, c) => s + c.durationMinutes, 0);
    const totalMinutes = activityMinutes + learningMinutes + commMinutes;
    const count =
      activities.filter((a) => a.activityDate === date).length +
      sessions.filter((x) => x.sessionDate === date).length +
      comm.filter((c) => c.sessionDate === date).length;
    const level: 0 | 1 | 2 | 3 | 4 =
      totalMinutes === 0 ? 0 : totalMinutes < 45 ? 1 : totalMinutes < 120 ? 2 : totalMinutes < 240 ? 3 : 4;
    return { date, activityMinutes, learningMinutes, commMinutes, totalMinutes, count, level };
  });

  const catMap = new Map<string, number>();
  for (const a of activities) {
    if (a.activityDate >= monthCutoff) {
      catMap.set(a.category || 'Other', (catMap.get(a.category || 'Other') || 0) + (a.durationMinutes || 0));
    }
  }
  const categoryBreakdown = Array.from(catMap.entries()).map(([name, minutes]) => ({
    name,
    minutes,
    hours: Math.round((minutes / 60) * 10) / 10,
  }));

  const skillStageCounts: Record<string, number> = {};
  for (const s of skills) {
    skillStageCounts[s.stage] = (skillStageCounts[s.stage] || 0) + 1;
  }

  const upcomingDeadlines = [
    ...goals
      .filter((g) => g.status === 'Active' && g.targetDate >= today)
      .map((g) => ({ id: g.id, title: g.title, date: g.targetDate, type: 'Goal', route: '/goals' })),
    ...opps
      .filter((o) => o.deadline && o.deadline >= today)
      .map((o) => ({ id: o.id, title: `${o.company} — ${o.roleTitle}`, date: o.deadline, type: 'Opportunity', route: '/opportunities' })),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);

  return {
    profile,
    kpis: {
      weeklyHours,
      previousWeekHours,
      monthlyHours,
      previousMonthHours,
      weeklyGoalHours: profile.weeklyStudyGoalHours || 10,
      streakDays,
      totalActivities: activities.length,
      activeProjects: projects.filter((p) => p.status === 'Active' || p.status === 'Testing').length,
      totalProjects: projects.length,
      completedProjects: projects.filter((p) => p.status === 'Completed').length,
      totalSkills: skills.length,
      proficientSkills: skills.filter((s) => s.stage === 'Proficient' || s.stage === 'Advanced' || s.stage === 'Expert').length,
      totalAchievements: achievements.length,
      learningInProgress: learning.filter((l) => l.status === 'In Progress').length,
      learningCompleted: learning.filter((l) => l.status === 'Completed').length,
      activeGoals: goals.filter((g) => g.status === 'Active').length,
      activeApplications: opps.reduce((s, o) => s + (o.applications?.length || 0), 0),
      openOpportunities: opps.filter((o) => o.status !== 'Closed' && o.status !== 'Archived').length,
      communicationSessions: comm.length,
      contactsCount: contacts.length,
    },
    weeklyChart,
    heatmap,
    categoryBreakdown,
    skillStageCounts,
    activeGoals: goals.filter((g) => g.status === 'Active').slice(0, 4),
    recentActivities: [...activities].sort((a, b) => b.activityDate.localeCompare(a.activityDate)).slice(0, 6),
    recentAchievements: [...achievements].sort((a, b) => b.achievedDate.localeCompare(a.achievedDate)).slice(0, 5),
    upcomingDeadlines,
  };
}

async function buildAccountabilitySummary(
  userId: string,
  period: 'daily' | 'weekly',
  dateStr: string,
): Promise<AccountabilitySummary> {
  const [prefs, checkIns, reviews] = await Promise.all([
    readCollection<ReminderPreferences>(userId, 'reminderPrefs', DEFAULT_PREFS),
    readCollection<HourlyCheckIn[]>(userId, 'checkIns', []),
    readCollection<DailyReview[]>(userId, 'dailyReviews', []),
  ]);

  const start = period === 'daily' ? dateStr : addDays(dateStr, -6);
  const end = dateStr;
  const tz = prefs.timezone || DEFAULT_TZ;
  const dayCheckIns = checkIns.filter((c) => c.checkInDate === dateStr);
  const periodCheckIns = checkIns.filter((c) => c.checkInDate >= start && c.checkInDate <= end);
  const pendingCheckIns = checkIns.filter((c) => PENDING_ACCOUNTABILITY_STATUSES.has(c.accountabilityStatus));

  const timeline: AccountabilityTimelineSlot[] = [];
  for (let h = prefs.activeStartHour; h < prefs.activeEndHour; h++) {
    const ws = `${String(h).padStart(2, '0')}:00`;
    const we = `${String(h + 1).padStart(2, '0')}:00`;
    const found = dayCheckIns.find((c) => c.windowStart === ws) || null;
    timeline.push({
      windowStart: ws,
      windowEnd: we,
      label: `${ws}–${we}`,
      state: found ? 'recorded' : 'future',
      checkIn: found,
    });
  }

  const statusBreakdown = ALL_ACCOUNTABILITY_STATUSES.reduce(
    (acc, st) => {
      acc[st] = periodCheckIns.filter((c) => c.accountabilityStatus === st).length;
      return acc;
    },
    {} as Record<AccountabilityStatus, number>,
  );

  const verified = periodCheckIns.filter((c) => c.accountabilityStatus === 'Verified');
  const unverified = periodCheckIns.filter((c) => c.status === 'completed' && c.accountabilityStatus !== 'Verified');
  const evidenceSubmittedCount = periodCheckIns.filter(
    (c) => c.accountabilityStatus === 'Evidence submitted' || c.accountabilityStatus === 'Under review' || c.accountabilityStatus === 'Verified',
  ).length;
  const evidenceRequiredCount = periodCheckIns.filter(
    (c) => c.accountabilityStatus === 'Evidence required' || c.accountabilityStatus === 'Needs correction',
  ).length;

  const expectedSlotsToday = Math.max(1, prefs.activeEndHour - prefs.activeStartHour);
  const respondedSlotsToday = dayCheckIns.filter((c) => c.status === 'completed').length;

  const progressSeries = Array.from({ length: period === 'daily' ? 1 : 7 }, (_, i) => {
    const d = period === 'daily' ? dateStr : addDays(start, i);
    const list = checkIns.filter((c) => c.checkInDate === d);
    return {
      date: d,
      label: shortMonthDay(d),
      plannedMinutes: list.reduce((s, c) => s + (c.estimatedMinutes || 0), 0),
      reportedMinutes: list.filter((c) => c.status === 'completed').reduce((s, c) => s + (c.actualMinutes || 0), 0),
      evidenceBackedMinutes: list
        .filter((c) => c.accountabilityStatus === 'Evidence submitted' || c.accountabilityStatus === 'Under review' || c.accountabilityStatus === 'Verified')
        .reduce((s, c) => s + (c.actualMinutes || 0), 0),
      verifiedMinutes: list.filter((c) => c.accountabilityStatus === 'Verified').reduce((s, c) => s + (c.actualMinutes || 0), 0),
      checkInsResponded: list.filter((c) => c.status === 'completed').length,
      checkInsVerified: list.filter((c) => c.accountabilityStatus === 'Verified').length,
      checkInsPending: list.filter((c) => PENDING_ACCOUNTABILITY_STATUSES.has(c.accountabilityStatus)).length,
    };
  });

  const overdueReportDates = reviews
    .filter((r) => r.status !== 'finalized' && r.reviewDate < todayStr())
    .map((r) => r.reviewDate);

  const postponed = checkIns.filter((c) => c.snoozeCount >= 2 || c.accountabilityStatus === 'On hold');

  return {
    period,
    date: dateStr,
    timezone: tz,
    rangeStart: start,
    rangeEnd: end,
    metrics: {
      expectedSlotsToday,
      respondedSlotsToday,
      responseRatePct: expectedSlotsToday ? Math.round((respondedSlotsToday / expectedSlotsToday) * 100) : 0,
      pendingCheckInsCount: pendingCheckIns.length,
      evidenceSubmittedCount,
      evidenceRequiredCount,
      evidenceSubmissionRatePct: periodCheckIns.length
        ? Math.round((evidenceSubmittedCount / periodCheckIns.length) * 100)
        : 0,
      verifiedCount: verified.length,
      unverifiedReportedCount: unverified.length,
      overdueReportsCount: overdueReportDates.length,
      postponedCount: postponed.length,
      plannedMinutesPeriod: periodCheckIns.reduce((s, c) => s + (c.estimatedMinutes || 0), 0),
      reportedMinutesPeriod: periodCheckIns.filter((c) => c.status === 'completed').reduce((s, c) => s + (c.actualMinutes || 0), 0),
      evidenceBackedMinutesPeriod: periodCheckIns
        .filter((c) => c.accountabilityStatus === 'Evidence submitted' || c.accountabilityStatus === 'Under review' || c.accountabilityStatus === 'Verified')
        .reduce((s, c) => s + (c.actualMinutes || 0), 0),
      verifiedMinutesPeriod: verified.reduce((s, c) => s + (c.actualMinutes || 0), 0),
    },
    timeline,
    pendingCheckIns,
    recentCheckIns: [...periodCheckIns].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 25),
    overdueReportDates,
    repeatedlyPostponed: postponed.slice(0, 15).map((c) => ({
      id: c.id,
      checkInDate: c.checkInDate,
      windowStart: c.windowStart,
      windowEnd: c.windowEnd,
      activityPerformed: c.activityPerformed,
      accountabilityStatus: c.accountabilityStatus,
      snoozeCount: c.snoozeCount,
      holdReason: c.holdReason,
      rescheduledFor: c.rescheduledFor,
    })),
    progressSeries,
    statusBreakdown,
  };
}

async function buildRollup(
  userId: string,
  periodType: PeriodReportType,
  anchorDate: string,
): Promise<AccountabilityRollup> {
  const [checkIns, activities, learning, reviews, savedReports, prefs] = await Promise.all([
    readCollection<HourlyCheckIn[]>(userId, 'checkIns', []),
    readCollection<Activity[]>(userId, 'activities', []),
    readCollection<LearningRecord[]>(userId, 'learning', []),
    readCollection<DailyReview[]>(userId, 'dailyReviews', []),
    readCollection<SavedAccountabilityReport[]>(userId, 'savedReports', []),
    readCollection<ReminderPreferences>(userId, 'reminderPrefs', DEFAULT_PREFS),
  ]);

  let rangeStart = anchorDate;
  let rangeEnd = anchorDate;
  let periodKey = anchorDate;
  let label = anchorDate;

  if (periodType === 'weekly') {
    const d = new Date(`${anchorDate}T12:00:00Z`);
    const day = d.getUTCDay();
    const diffToMon = (day + 6) % 7;
    rangeStart = addDays(anchorDate, -diffToMon);
    rangeEnd = addDays(rangeStart, 6);
    periodKey = rangeStart;
    label = `Week of ${shortMonthDay(rangeStart)} – ${shortMonthDay(rangeEnd)}`;
  } else {
    const [y, m] = anchorDate.split('-').map((n) => Number(n));
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    rangeStart = `${y}-${String(m).padStart(2, '0')}-01`;
    rangeEnd = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    periodKey = `${y}-${String(m).padStart(2, '0')}`;
    label = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }

  const inRange = checkIns.filter((c) => c.checkInDate >= rangeStart && c.checkInDate <= rangeEnd);
  const verified = inRange.filter((c) => c.accountabilityStatus === 'Verified');
  const unverified = inRange.filter((c) => c.status === 'completed' && c.accountabilityStatus !== 'Verified');
  const pending = inRange.filter((c) => PENDING_ACCOUNTABILITY_STATUSES.has(c.accountabilityStatus));

  const mapItem = (c: HourlyCheckIn): AccountabilityRollupItem => ({
    id: c.id,
    date: c.checkInDate,
    windowStart: c.windowStart,
    windowEnd: c.windowEnd,
    category: c.category,
    activityPerformed: c.activityPerformed,
    workCompleted: c.workCompleted,
    actualMinutes: c.actualMinutes,
    accountabilityStatus: c.accountabilityStatus,
    evidenceType: c.evidenceType,
    evidenceUrl: c.evidenceUrl,
    noEvidenceReason: c.noEvidenceReason,
    snoozeCount: c.snoozeCount,
    holdReason: c.holdReason,
  });

  const dayList: string[] = [];
  let cur = rangeStart;
  while (cur <= rangeEnd) {
    dayList.push(cur);
    cur = addDays(cur, 1);
  }

  const dailySeries = dayList.map((d) => {
    const items = inRange.filter((c) => c.checkInDate === d);
    const v = items.filter((c) => c.accountabilityStatus === 'Verified');
    const u = items.filter((c) => c.status === 'completed' && c.accountabilityStatus !== 'Verified');
    return {
      date: d,
      label: periodType === 'weekly' ? shortDayLabel(d) : d.slice(8),
      verifiedMinutes: v.reduce((s, c) => s + c.actualMinutes, 0),
      unverifiedMinutes: u.reduce((s, c) => s + c.actualMinutes, 0),
      verifiedCount: v.length,
      unverifiedCount: u.length,
      pendingCount: items.filter((c) => PENDING_ACCOUNTABILITY_STATUSES.has(c.accountabilityStatus)).length,
      plannedMinutes: items.reduce((s, c) => s + (c.estimatedMinutes || 0), 0),
    };
  });

  const catMap = new Map<string, { verifiedMinutes: number; unverifiedMinutes: number; verifiedCount: number; unverifiedCount: number }>();
  for (const c of verified) {
    const k = c.category || 'Other';
    const e = catMap.get(k) || { verifiedMinutes: 0, unverifiedMinutes: 0, verifiedCount: 0, unverifiedCount: 0 };
    e.verifiedMinutes += c.actualMinutes;
    e.verifiedCount++;
    catMap.set(k, e);
  }
  for (const c of unverified) {
    const k = c.category || 'Other';
    const e = catMap.get(k) || { verifiedMinutes: 0, unverifiedMinutes: 0, verifiedCount: 0, unverifiedCount: 0 };
    e.unverifiedMinutes += c.actualMinutes;
    e.unverifiedCount++;
    catMap.set(k, e);
  }

  const totalReported = verified.length + unverified.length;
  const savedReport = savedReports.find((r) => r.periodType === periodType && r.periodKey === periodKey) || null;
  const sessions = learning.flatMap((l) => l.sessions || []);

  return {
    periodType,
    periodKey,
    label,
    rangeStart,
    rangeEnd,
    timezone: prefs.timezone || DEFAULT_TZ,
    source: 'offline-cache',
    metrics: {
      verifiedCheckInsCount: verified.length,
      verifiedMinutes: verified.reduce((s, c) => s + c.actualMinutes, 0),
      verifiedEvidenceCount: verified.length,
      verifiedRateOfReportedPct: totalReported ? Math.round((verified.length / totalReported) * 100) : 0,
      unverifiedCheckInsCount: unverified.length,
      unverifiedMinutes: unverified.reduce((s, c) => s + c.actualMinutes, 0),
      evidenceSubmittedAwaitingVerificationCount: inRange.filter(
        (c) => c.accountabilityStatus === 'Evidence submitted' || c.accountabilityStatus === 'Under review',
      ).length,
      evidenceRequiredOrNeedsCorrectionCount: inRange.filter(
        (c) => c.accountabilityStatus === 'Evidence required' || c.accountabilityStatus === 'Needs correction',
      ).length,
      snoozedOrHoldCount: inRange.filter(
        (c) => c.accountabilityStatus === 'Snoozed' || c.accountabilityStatus === 'On hold',
      ).length,
      awaitingResponseCount: inRange.filter((c) => c.accountabilityStatus === 'Awaiting response').length,
      totalReportedCheckInsCount: totalReported,
      totalPlannedMinutes: inRange.reduce((s, c) => s + (c.estimatedMinutes || 0), 0),
      totalSelfLoggedActivityMinutes: activities
        .filter((a) => a.activityDate >= rangeStart && a.activityDate <= rangeEnd)
        .reduce((s, a) => s + a.durationMinutes, 0),
      totalSelfLoggedLearningMinutes: sessions
        .filter((s) => s.sessionDate >= rangeStart && s.sessionDate <= rangeEnd)
        .reduce((sum, s) => sum + s.durationMinutes, 0),
      dailyReviewsCompleted: reviews.filter(
        (r) => r.reviewDate >= rangeStart && r.reviewDate <= rangeEnd && r.status === 'finalized',
      ).length,
    },
    dailySeries,
    categoryBreakdown: Array.from(catMap.entries()).map(([category, v]) => ({ category, ...v })),
    verifiedItems: verified.map(mapItem),
    unverifiedItems: unverified.map(mapItem),
    pendingItems: pending.map(mapItem),
    savedReport,
  };
}

async function handleCrudList<T extends { id: string }>(
  userId: string,
  collectionName: string,
  auditType: string,
  method: string,
  id: string | null,
  body: Record<string, unknown>,
  builder: (body: Record<string, unknown>, existing?: T) => T,
): Promise<Response> {
  const items = await readCollection<T[]>(userId, collectionName, []);

  if (method === 'GET') {
    if (id) {
      const found = items.find((i) => i.id === id);
      return found ? jsonResponse({ item: found }) : jsonResponse({ error: 'Not found' }, 404);
    }
    return jsonResponse({ items });
  }

  if (method === 'POST') {
    const item = builder(body);
    items.unshift(item);
    await writeCollection(userId, collectionName, items);
    await appendAudit(userId, 'created', auditType, item.id);
    return jsonResponse({ item }, 201);
  }

  if (method === 'PATCH' && id) {
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) {
      const created = builder({ ...body, id });
      items.unshift(created);
      await writeCollection(userId, collectionName, items);
      await appendAudit(userId, 'updated', auditType, created.id);
      return jsonResponse({ item: created });
    }
    const updated = builder(body, items[idx]);
    items[idx] = updated;
    await writeCollection(userId, collectionName, items);
    await appendAudit(userId, 'updated', auditType, updated.id);
    return jsonResponse({ item: updated });
  }

  if (method === 'DELETE' && id) {
    const next = items.filter((i) => i.id !== id);
    await writeCollection(userId, collectionName, next);
    await appendAudit(userId, 'deleted', auditType, id);
    return jsonResponse({ deleted: true, id });
  }

  return jsonResponse({ items });
}

export async function handleLocalApiRequest(
  ctx: LocalUserContext,
  inputPath: string,
  init: RequestInit = {},
): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const urlObj = new URL(inputPath, 'https://careeros.local');
  const pathname = urlObj.pathname;
  const sp = urlObj.searchParams;
  const body = parseBody(init);
  const { userId } = ctx;

  // ── Profile & Education ─────────────────────────────────────────────
  if (pathname === '/api/v1/me') {
    if (method === 'GET') {
      const [profile, education] = await Promise.all([
        getOrInitProfile(ctx),
        readCollection<EducationItem[]>(userId, 'education', []),
      ]);
      return jsonResponse({ profile, education });
    }
    if (method === 'PATCH') {
      const current = await getOrInitProfile(ctx);
      const updated: Profile = {
        ...current,
        fullName: body.fullName !== undefined ? safeStr(body.fullName) : current.fullName,
        headline: body.headline !== undefined ? safeStr(body.headline) : current.headline,
        bio: body.bio !== undefined ? safeStr(body.bio) : current.bio,
        location: body.location !== undefined ? safeStr(body.location) : current.location,
        targetRole: body.targetRole !== undefined ? safeStr(body.targetRole) : current.targetRole,
        targetIndustry: body.targetIndustry !== undefined ? safeStr(body.targetIndustry) : current.targetIndustry,
        phone: body.phone !== undefined ? safeStr(body.phone) : current.phone,
        websiteUrl: body.websiteUrl !== undefined ? safeStr(body.websiteUrl) : current.websiteUrl,
        githubUrl: body.githubUrl !== undefined ? safeStr(body.githubUrl) : current.githubUrl,
        linkedinUrl: body.linkedinUrl !== undefined ? safeStr(body.linkedinUrl) : current.linkedinUrl,
        portfolioUrl: body.portfolioUrl !== undefined ? safeStr(body.portfolioUrl) : current.portfolioUrl,
        weeklyStudyGoalHours:
          body.weeklyStudyGoalHours !== undefined
            ? safeNum(body.weeklyStudyGoalHours, 10)
            : current.weeklyStudyGoalHours,
        themePreference:
          body.themePreference === 'light' || body.themePreference === 'dark'
            ? body.themePreference
            : current.themePreference,
      };
      await writeCollection(userId, 'profile', updated);
      await appendAudit(userId, 'updated', 'profile', userId);
      return jsonResponse({ profile: updated });
    }
    if (method === 'DELETE') {
      await offlineDb.localKV.where('userId').equals(userId).delete();
      return jsonResponse({ deleted: true });
    }
  }

  const eduMatch = pathname.match(/^\/api\/v1\/education(?:\/([^/]+))?$/);
  if (eduMatch) {
    return handleCrudList<EducationItem>(
      userId,
      'education',
      'education',
      method,
      eduMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('edu')),
        institution: safeStr(b.institution, ex?.institution || ''),
        degree: safeStr(b.degree, ex?.degree || ''),
        fieldOfStudy: safeStr(b.fieldOfStudy, ex?.fieldOfStudy || ''),
        startDate: safeStr(b.startDate, ex?.startDate || ''),
        endDate: safeStr(b.endDate, ex?.endDate || ''),
        grade: safeStr(b.grade, ex?.grade || ''),
        highlights: safeStr(b.highlights, ex?.highlights || ''),
      }),
    );
  }

  // ── Activities ──────────────────────────────────────────────────────
  const actMatch = pathname.match(/^\/api\/v1\/activities(?:\/([^/]+))?$/);
  if (actMatch) {
    return handleCrudList<Activity>(
      userId,
      'activities',
      'activity',
      method,
      actMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('act')),
        activityDate: safeStr(b.activityDate, ex?.activityDate || todayStr()),
        title: safeStr(b.title, ex?.title || ''),
        category: safeStr(b.category, ex?.category || 'Other'),
        durationMinutes: safeNum(b.durationMinutes, ex?.durationMinutes || 0),
        estimatedMinutes:
          b.estimatedMinutes === null ? null : b.estimatedMinutes !== undefined ? safeNum(b.estimatedMinutes) : ex?.estimatedMinutes ?? null,
        status: (safeStr(b.status, ex?.status || 'Completed') as Activity['status']) || 'Completed',
        evidenceStatus:
          (safeStr(b.evidenceStatus, ex?.evidenceStatus || 'Self-Reported') as Activity['evidenceStatus']) || 'Self-Reported',
        isSelfReported: b.isSelfReported !== undefined ? Boolean(b.isSelfReported) : ex?.isSelfReported ?? true,
        learningNotes: safeStr(b.learningNotes, ex?.learningNotes || ''),
        accomplishments: safeStr(b.accomplishments, ex?.accomplishments || ''),
        challenges: safeStr(b.challenges, ex?.challenges || ''),
        nextActions: safeStr(b.nextActions, ex?.nextActions || ''),
        clientDraftId: b.clientDraftId !== undefined ? (b.clientDraftId as string | null) : ex?.clientDraftId ?? null,
        updatedAt: nowIso(),
      }),
    );
  }

  // ── Learning & Sessions ─────────────────────────────────────────────
  if (pathname === '/api/v1/learning/sessions' && method === 'POST') {
    const records = await readCollection<LearningRecord[]>(userId, 'learning', []);
    const session: LearningSession = {
      id: uid('ls'),
      learningRecordId: (body.learningRecordId as string | null) || null,
      sessionDate: safeStr(body.sessionDate, todayStr()),
      durationMinutes: safeNum(body.durationMinutes, 30),
      topicCovered: safeStr(body.topicCovered, ''),
      keyTakeaways: safeStr(body.keyTakeaways, ''),
    };
    if (session.learningRecordId) {
      const idx = records.findIndex((r) => r.id === session.learningRecordId);
      if (idx >= 0) {
        const nextSessions = [session, ...(records[idx].sessions || [])];
        records[idx] = {
          ...records[idx],
          sessions: nextSessions,
          totalMinutes: nextSessions.reduce((s, x) => s + x.durationMinutes, 0),
        };
        await writeCollection(userId, 'learning', records);
      }
    } else {
      const orphans = await readCollection<LearningSession[]>(userId, 'learningSessionsOrphan', []);
      orphans.unshift(session);
      await writeCollection(userId, 'learningSessionsOrphan', orphans);
    }
    await appendAudit(userId, 'logged', 'learning_session', session.id);
    return jsonResponse({ item: session }, 201);
  }

  const learnMatch = pathname.match(/^\/api\/v1\/learning(?:\/([^/]+))?$/);
  if (learnMatch) {
    if (method === 'GET' && !learnMatch[1]) {
      const [items, orphans] = await Promise.all([
        readCollection<LearningRecord[]>(userId, 'learning', []),
        readCollection<LearningSession[]>(userId, 'learningSessionsOrphan', []),
      ]);
      const sessions = [...orphans, ...items.flatMap((i) => i.sessions || [])].sort((a, b) =>
        b.sessionDate.localeCompare(a.sessionDate),
      );
      return jsonResponse({ items, sessions });
    }
    return handleCrudList<LearningRecord>(
      userId,
      'learning',
      'learning',
      method,
      learnMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('lrn')),
        title: safeStr(b.title, ex?.title || ''),
        provider: safeStr(b.provider, ex?.provider || ''),
        category: safeStr(b.category, ex?.category || 'Course'),
        resourceUrl: safeStr(b.resourceUrl, ex?.resourceUrl || ''),
        status: (safeStr(b.status, ex?.status || 'In Progress') as LearningRecord['status']) || 'In Progress',
        targetCompletionDate: safeStr(b.targetCompletionDate, ex?.targetCompletionDate || ''),
        notes: safeStr(b.notes, ex?.notes || ''),
        totalMinutes: ex?.totalMinutes || 0,
        sessions: ex?.sessions || [],
        skillIds: b.skillIds !== undefined ? safeStrArray(b.skillIds) : ex?.skillIds || [],
      }),
    );
  }

  // ── Projects, Milestones & Updates ──────────────────────────────────
  const projMsMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/milestones(?:\/([^/]+))?$/);
  if (projMsMatch) {
    const [, projId, msId] = projMsMatch;
    const projects = await readCollection<Project[]>(userId, 'projects', []);
    const idx = projects.findIndex((p) => p.id === projId);
    if (idx === -1) return jsonResponse({ error: 'Project not found' }, 404);
    const msList = [...(projects[idx].milestones || [])];
    if (method === 'POST') {
      const ms: ProjectMilestone = {
        id: uid('pms'),
        projectId: projId,
        title: safeStr(body.title, ''),
        dueDate: safeStr(body.dueDate, ''),
        isCompleted: Boolean(body.isCompleted),
      };
      msList.push(ms);
      projects[idx] = { ...projects[idx], milestones: msList };
      await writeCollection(userId, 'projects', projects);
      return jsonResponse({ item: ms }, 201);
    }
    if (method === 'PATCH' && msId) {
      const mi = msList.findIndex((m) => m.id === msId);
      if (mi >= 0) {
        msList[mi] = {
          ...msList[mi],
          title: body.title !== undefined ? safeStr(body.title) : msList[mi].title,
          dueDate: body.dueDate !== undefined ? safeStr(body.dueDate) : msList[mi].dueDate,
          isCompleted: body.isCompleted !== undefined ? Boolean(body.isCompleted) : msList[mi].isCompleted,
        };
        projects[idx] = { ...projects[idx], milestones: msList };
        await writeCollection(userId, 'projects', projects);
        return jsonResponse({ item: msList[mi] });
      }
    }
    return jsonResponse({ items: msList });
  }

  const projUpdMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/updates$/);
  if (projUpdMatch && method === 'POST') {
    const projId = projUpdMatch[1];
    const projects = await readCollection<Project[]>(userId, 'projects', []);
    const idx = projects.findIndex((p) => p.id === projId);
    if (idx === -1) return jsonResponse({ error: 'Project not found' }, 404);
    const upd: ProjectUpdate = {
      id: uid('pupd'),
      projectId: projId,
      updateDate: safeStr(body.updateDate, todayStr()),
      title: safeStr(body.title, ''),
      body: safeStr(body.body, ''),
      updateType: safeStr(body.updateType, 'Progress'),
    };
    projects[idx] = { ...projects[idx], updates: [upd, ...(projects[idx].updates || [])] };
    await writeCollection(userId, 'projects', projects);
    return jsonResponse({ item: upd }, 201);
  }

  const projMatch = pathname.match(/^\/api\/v1\/projects(?:\/([^/]+))?$/);
  if (projMatch) {
    return handleCrudList<Project>(
      userId,
      'projects',
      'project',
      method,
      projMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('prj')),
        title: safeStr(b.title, ex?.title || ''),
        summary: safeStr(b.summary, ex?.summary || ''),
        description: safeStr(b.description, ex?.description || ''),
        status: (safeStr(b.status, ex?.status || 'Active') as Project['status']) || 'Active',
        technologies: b.technologies !== undefined ? safeStrArray(b.technologies) : ex?.technologies || [],
        githubUrl: safeStr(b.githubUrl, ex?.githubUrl || ''),
        liveUrl: safeStr(b.liveUrl, ex?.liveUrl || ''),
        startDate: safeStr(b.startDate, ex?.startDate || todayStr()),
        endDate: safeStr(b.endDate, ex?.endDate || ''),
        testingNotes: safeStr(b.testingNotes, ex?.testingNotes || ''),
        challenges: safeStr(b.challenges, ex?.challenges || ''),
        outcomes: safeStr(b.outcomes, ex?.outcomes || ''),
        milestones: ex?.milestones || [],
        updates: ex?.updates || [],
        skillIds: b.skillIds !== undefined ? safeStrArray(b.skillIds) : ex?.skillIds || [],
      }),
    );
  }

  // ── Goals & Milestones ──────────────────────────────────────────────
  const goalMsMatch = pathname.match(/^\/api\/v1\/goals\/([^/]+)\/milestones(?:\/([^/]+))?$/);
  if (goalMsMatch) {
    const [, goalId, msId] = goalMsMatch;
    const goals = await readCollection<CareerGoal[]>(userId, 'goals', []);
    const idx = goals.findIndex((g) => g.id === goalId);
    if (idx === -1) return jsonResponse({ error: 'Goal not found' }, 404);
    const msList = [...(goals[idx].milestones || [])];
    if (method === 'POST') {
      const ms: GoalMilestone = {
        id: uid('gms'),
        goalId,
        title: safeStr(body.title, ''),
        dueDate: safeStr(body.dueDate, ''),
        isCompleted: Boolean(body.isCompleted),
        notes: safeStr(body.notes, ''),
      };
      msList.push(ms);
      const completed = msList.filter((m) => m.isCompleted).length;
      goals[idx] = {
        ...goals[idx],
        milestones: msList,
        progressPct: msList.length ? Math.round((completed / msList.length) * 100) : goals[idx].progressPct,
      };
      await writeCollection(userId, 'goals', goals);
      return jsonResponse({ item: ms }, 201);
    }
    if (method === 'PATCH' && msId) {
      const mi = msList.findIndex((m) => m.id === msId);
      if (mi >= 0) {
        msList[mi] = {
          ...msList[mi],
          title: body.title !== undefined ? safeStr(body.title) : msList[mi].title,
          dueDate: body.dueDate !== undefined ? safeStr(body.dueDate) : msList[mi].dueDate,
          isCompleted: body.isCompleted !== undefined ? Boolean(body.isCompleted) : msList[mi].isCompleted,
          notes: body.notes !== undefined ? safeStr(body.notes) : msList[mi].notes,
        };
        const completed = msList.filter((m) => m.isCompleted).length;
        goals[idx] = {
          ...goals[idx],
          milestones: msList,
          progressPct: msList.length ? Math.round((completed / msList.length) * 100) : goals[idx].progressPct,
        };
        await writeCollection(userId, 'goals', goals);
        return jsonResponse({ item: msList[mi] });
      }
    }
    return jsonResponse({ items: msList });
  }

  const goalMatch = pathname.match(/^\/api\/v1\/goals(?:\/([^/]+))?$/);
  if (goalMatch) {
    return handleCrudList<CareerGoal>(
      userId,
      'goals',
      'goal',
      method,
      goalMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('gol')),
        title: safeStr(b.title, ex?.title || ''),
        description: safeStr(b.description, ex?.description || ''),
        category: safeStr(b.category, ex?.category || 'Career'),
        priority: (safeStr(b.priority, ex?.priority || 'Medium') as CareerGoal['priority']) || 'Medium',
        targetDate: safeStr(b.targetDate, ex?.targetDate || ''),
        status: (safeStr(b.status, ex?.status || 'Active') as CareerGoal['status']) || 'Active',
        progressPct: safeNum(b.progressPct, ex?.progressPct || 0),
        milestones: ex?.milestones || [],
      }),
    );
  }

  // ── Skills & Assessments ────────────────────────────────────────────
  const skillAssessMatch = pathname.match(/^\/api\/v1\/skills\/([^/]+)\/assessments$/);
  if (skillAssessMatch && method === 'POST') {
    const skillId = skillAssessMatch[1];
    const skills = await readCollection<Skill[]>(userId, 'skills', []);
    const idx = skills.findIndex((s) => s.id === skillId);
    if (idx === -1) return jsonResponse({ error: 'Skill not found' }, 404);
    const assessment: SkillAssessment = {
      id: uid('ska'),
      skillId,
      assessedDate: safeStr(body.assessedDate, todayStr()),
      stage: safeStr(body.stage, skills[idx].stage),
      score: safeNum(body.score, 0),
      assessorType: safeStr(body.assessorType, 'Self'),
      notes: safeStr(body.notes, ''),
      evidenceUrl: safeStr(body.evidenceUrl, ''),
    };
    skills[idx] = {
      ...skills[idx],
      stage: (assessment.stage as Skill['stage']) || skills[idx].stage,
      lastPracticedAt: assessment.assessedDate,
      assessments: [assessment, ...(skills[idx].assessments || [])],
    };
    await writeCollection(userId, 'skills', skills);
    return jsonResponse({ item: assessment }, 201);
  }

  const skillMatch = pathname.match(/^\/api\/v1\/skills(?:\/([^/]+))?$/);
  if (skillMatch) {
    return handleCrudList<Skill>(
      userId,
      'skills',
      'skill',
      method,
      skillMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('skl')),
        name: safeStr(b.name, ex?.name || ''),
        category: safeStr(b.category, ex?.category || 'Technical'),
        stage: (safeStr(b.stage, ex?.stage || 'Foundations') as Skill['stage']) || 'Foundations',
        targetStage: safeStr(b.targetStage, ex?.targetStage || 'Proficient'),
        yearsPractice: safeNum(b.yearsPractice, ex?.yearsPractice || 0),
        summary: safeStr(b.summary, ex?.summary || ''),
        lastPracticedAt: safeStr(b.lastPracticedAt, ex?.lastPracticedAt || todayStr()),
        assessments: ex?.assessments || [],
        linkedProjects: ex?.linkedProjects || [],
        linkedLearningCount: ex?.linkedLearningCount || 0,
      }),
    );
  }

  // ── Achievements ────────────────────────────────────────────────────
  const achMatch = pathname.match(/^\/api\/v1\/achievements(?:\/([^/]+))?$/);
  if (achMatch) {
    return handleCrudList<Achievement>(
      userId,
      'achievements',
      'achievement',
      method,
      achMatch[1] || null,
      body,
      (b, ex) => {
        const evidenceUrl = safeStr(b.evidenceUrl, ex?.evidenceUrl || '');
        const requestedStatus = safeStr(b.evidenceStatus, ex?.evidenceStatus || '');
        const evidenceStatus: Achievement['evidenceStatus'] =
          requestedStatus === 'Verified' && !evidenceUrl.trim()
            ? 'Not Attached'
            : ((requestedStatus || (evidenceUrl.trim() ? 'Pending Verification' : 'Not Attached')) as Achievement['evidenceStatus']);
        return {
          id: ex?.id || safeStr(b.id, uid('ach')),
          title: safeStr(b.title, ex?.title || ''),
          type: safeStr(b.type, ex?.type || 'Award'),
          issuer: safeStr(b.issuer, ex?.issuer || ''),
          achievedDate: safeStr(b.achievedDate, ex?.achievedDate || todayStr()),
          description: safeStr(b.description, ex?.description || ''),
          credentialId: safeStr(b.credentialId, ex?.credentialId || ''),
          evidenceUrl,
          evidenceStatus,
          updatedAt: nowIso(),
        };
      },
    );
  }

  // ── Opportunities & Applications ────────────────────────────────────
  if (pathname === '/api/v1/applications' && method === 'POST') {
    const oppId = safeStr(body.opportunityId, '');
    const opps = await readCollection<Opportunity[]>(userId, 'opportunities', []);
    const idx = opps.findIndex((o) => o.id === oppId);
    if (idx === -1) return jsonResponse({ error: 'Opportunity not found' }, 404);
    const app: ApplicationRecord = {
      id: uid('app'),
      opportunityId: oppId,
      appliedDate: safeStr(body.appliedDate, todayStr()),
      currentStage: safeStr(body.currentStage, 'Applied'),
      resumeVersionId: (body.resumeVersionId as string | null) || null,
      interviewDate: safeStr(body.interviewDate, ''),
      outcomeNotes: safeStr(body.outcomeNotes, ''),
    };
    opps[idx] = { ...opps[idx], applications: [app, ...(opps[idx].applications || [])] };
    await writeCollection(userId, 'opportunities', opps);
    return jsonResponse({ item: app }, 201);
  }

  const oppMatch = pathname.match(/^\/api\/v1\/opportunities(?:\/([^/]+))?$/);
  if (oppMatch) {
    return handleCrudList<Opportunity>(
      userId,
      'opportunities',
      'opportunity',
      method,
      oppMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('opp')),
        company: safeStr(b.company, ex?.company || ''),
        roleTitle: safeStr(b.roleTitle, ex?.roleTitle || ''),
        type: safeStr(b.type, ex?.type || 'Full-time'),
        location: safeStr(b.location, ex?.location || ''),
        workMode: safeStr(b.workMode, ex?.workMode || 'Remote'),
        eligibility: safeStr(b.eligibility, ex?.eligibility || ''),
        compensation: safeStr(b.compensation, ex?.compensation || ''),
        sourceUrl: safeStr(b.sourceUrl, ex?.sourceUrl || ''),
        deadline: safeStr(b.deadline, ex?.deadline || ''),
        status: safeStr(b.status, ex?.status || 'Saved'),
        notes: safeStr(b.notes, ex?.notes || ''),
        applications: ex?.applications || [],
      }),
    );
  }

  // ── Communication ───────────────────────────────────────────────────
  const commMatch = pathname.match(/^\/api\/v1\/communication(?:\/([^/]+))?$/);
  if (commMatch) {
    return handleCrudList<CommunicationSession>(
      userId,
      'communication',
      'communication',
      method,
      commMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('com')),
        sessionDate: safeStr(b.sessionDate, ex?.sessionDate || todayStr()),
        type: safeStr(b.type, ex?.type || 'Speaking'),
        topic: safeStr(b.topic, ex?.topic || ''),
        durationMinutes: safeNum(b.durationMinutes, ex?.durationMinutes || 20),
        confidenceRating: safeNum(b.confidenceRating, ex?.confidenceRating || 3),
        clarityNotes: safeStr(b.clarityNotes, ex?.clarityNotes || ''),
        feedback: safeStr(b.feedback, ex?.feedback || ''),
        nextFocus: safeStr(b.nextFocus, ex?.nextFocus || ''),
      }),
    );
  }

  // ── Networking & Outreach ───────────────────────────────────────────
  const outreachMatch = pathname.match(/^\/api\/v1\/contacts\/([^/]+)\/outreach$/);
  if (outreachMatch && method === 'POST') {
    const contactId = outreachMatch[1];
    const contacts = await readCollection<Contact[]>(userId, 'contacts', []);
    const idx = contacts.findIndex((c) => c.id === contactId);
    if (idx === -1) return jsonResponse({ error: 'Contact not found' }, 404);
    const rec: OutreachRecord = {
      id: uid('out'),
      contactId,
      outreachDate: safeStr(body.outreachDate, todayStr()),
      channel: safeStr(body.channel, 'LinkedIn'),
      subject: safeStr(body.subject, ''),
      summary: safeStr(body.summary, ''),
      responseStatus: safeStr(body.responseStatus, 'Sent'),
      nextActionDate: safeStr(body.nextActionDate, ''),
    };
    contacts[idx] = { ...contacts[idx], outreach: [rec, ...(contacts[idx].outreach || [])] };
    await writeCollection(userId, 'contacts', contacts);
    return jsonResponse({ item: rec }, 201);
  }

  const contactMatch = pathname.match(/^\/api\/v1\/contacts(?:\/([^/]+))?$/);
  if (contactMatch) {
    return handleCrudList<Contact>(
      userId,
      'contacts',
      'contact',
      method,
      contactMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('cnt')),
        fullName: safeStr(b.fullName, ex?.fullName || ''),
        roleTitle: safeStr(b.roleTitle, ex?.roleTitle || ''),
        organization: safeStr(b.organization, ex?.organization || ''),
        relationship: safeStr(b.relationship, ex?.relationship || 'Peer'),
        email: safeStr(b.email, ex?.email || ''),
        linkedinUrl: safeStr(b.linkedinUrl, ex?.linkedinUrl || ''),
        metContext: safeStr(b.metContext, ex?.metContext || ''),
        followUpDate: safeStr(b.followUpDate, ex?.followUpDate || ''),
        notes: safeStr(b.notes, ex?.notes || ''),
        outreach: ex?.outreach || [],
      }),
    );
  }

  // ── Knowledge ───────────────────────────────────────────────────────
  const knowMatch = pathname.match(/^\/api\/v1\/knowledge(?:\/([^/]+))?$/);
  if (knowMatch) {
    return handleCrudList<KnowledgeItem>(
      userId,
      'knowledge',
      'knowledge',
      method,
      knowMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('knw')),
        title: safeStr(b.title, ex?.title || ''),
        itemType: safeStr(b.itemType, ex?.itemType || 'Note'),
        content: safeStr(b.content, ex?.content || ''),
        sourceUrl: safeStr(b.sourceUrl, ex?.sourceUrl || ''),
        fileName: safeStr(b.fileName, ex?.fileName || ''),
        fileMimeType: safeStr(b.fileMimeType, ex?.fileMimeType || ''),
        fileSizeBytes: safeNum(b.fileSizeBytes, ex?.fileSizeBytes || 0),
        tags: b.tags !== undefined ? safeStrArray(b.tags) : ex?.tags || [],
        isPinned: b.isPinned !== undefined ? Boolean(b.isPinned) : ex?.isPinned || false,
        updatedAt: nowIso(),
      }),
    );
  }

  // ── Resumes ─────────────────────────────────────────────────────────
  if (pathname === '/api/v1/resumes/autofill' && method === 'GET') {
    const [profile, skills, projects, education, achievements] = await Promise.all([
      getOrInitProfile(ctx),
      readCollection<Skill[]>(userId, 'skills', []),
      readCollection<Project[]>(userId, 'projects', []),
      readCollection<EducationItem[]>(userId, 'education', []),
      readCollection<Achievement[]>(userId, 'achievements', []),
    ]);
    return jsonResponse({
      targetRole: profile.targetRole || '',
      summary: profile.bio || profile.headline || '',
      sectionsJson: {
        skillsText: skills.map((s) => `${s.name} (${s.stage})`).join(', '),
        projectsText: projects.map((p) => `${p.title}: ${p.summary || p.description}`).join('\n'),
        educationText: education.map((e) => `${e.degree} in ${e.fieldOfStudy} — ${e.institution}`).join('\n'),
        achievementsText: achievements.map((a) => `${a.title} (${a.issuer})`).join('\n'),
      },
    });
  }

  const resMatch = pathname.match(/^\/api\/v1\/resumes(?:\/([^/]+))?$/);
  if (resMatch) {
    return handleCrudList<ResumeVersion>(
      userId,
      'resumes',
      'resume',
      method,
      resMatch[1] || null,
      body,
      (b, ex) => ({
        id: ex?.id || safeStr(b.id, uid('rsm')),
        versionLabel: safeStr(b.versionLabel, ex?.versionLabel || 'Untitled'),
        targetRole: safeStr(b.targetRole, ex?.targetRole || ''),
        summary: safeStr(b.summary, ex?.summary || ''),
        sectionsJson:
          b.sectionsJson && typeof b.sectionsJson === 'object'
            ? (b.sectionsJson as ResumeVersion['sectionsJson'])
            : ex?.sectionsJson || {},
        isPrimary: b.isPrimary !== undefined ? Boolean(b.isPrimary) : ex?.isPrimary || false,
        updatedAt: nowIso(),
      }),
    );
  }

  // ── Evidence Vault ──────────────────────────────────────────────────
  const evMatch = pathname.match(/^\/api\/v1\/evidence(?:\/([^/]+))?$/);
  if (evMatch) {
    return handleCrudList<EvidenceItem>(
      userId,
      'evidence',
      'evidence',
      method,
      evMatch[1] || null,
      body,
      (b, ex) => {
        const evidenceUrl = safeStr(b.evidenceUrl, ex?.evidenceUrl || '');
        const fileName = safeStr(b.fileName, ex?.fileName || '');
        const hasProof = Boolean(evidenceUrl.trim() || fileName.trim());
        const requestedStatus = safeStr(b.status, ex?.status || '');
        const nextStatus: EvidenceItem['status'] =
          requestedStatus === 'Verified' && !hasProof
            ? 'Not Attached'
            : ((requestedStatus || (hasProof ? 'Pending Verification' : 'Not Attached')) as EvidenceItem['status']);
        const history = [...(ex?.historyJson || [])];
        history.push({
          at: nowIso(),
          action: ex ? 'Updated evidence' : 'Created evidence record',
          fromStatus: ex?.status,
          toStatus: nextStatus,
        });
        return {
          id: ex?.id || safeStr(b.id, uid('evd')),
          title: safeStr(b.title, ex?.title || ''),
          entityType: safeStr(b.entityType, ex?.entityType || 'general'),
          entityId: (b.entityId as string | null) ?? ex?.entityId ?? null,
          evidenceType: (safeStr(b.evidenceType, ex?.evidenceType || 'Project URL') as EvidenceItem['evidenceType']),
          status: nextStatus,
          isSelfReported: b.isSelfReported !== undefined ? Boolean(b.isSelfReported) : ex?.isSelfReported ?? !hasProof,
          evidenceUrl,
          fileName,
          notes: safeStr(b.notes, ex?.notes || ''),
          historyJson: history,
          capturedDate: safeStr(b.capturedDate, ex?.capturedDate || todayStr()),
          createdAt: ex?.createdAt || nowIso(),
          updatedAt: nowIso(),
        };
      },
    );
  }

  // ── Files (Binary Base64 stored locally in IndexedDB) ───────────────
  const fileContentMatch = pathname.match(/^\/api\/v1\/files\/([^/]+)\/content$/);
  if (fileContentMatch && method === 'GET') {
    const fileId = fileContentMatch[1];
    const files = await readCollection<StoredFileRecord[]>(userId, 'files', []);
    const found = files.find((f) => f.id === fileId);
    if (!found) return jsonResponse({ error: 'File not found' }, 404);
    const bytes = toBase64Bytes(found.dataBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: found.mimeType || 'application/octet-stream' });
    return new Response(blob, {
      status: 200,
      headers: {
        'Content-Type': found.mimeType || 'application/octet-stream',
        'X-CareerOS-Source': 'local-db',
      },
    });
  }

  const fileMatch = pathname.match(/^\/api\/v1\/files(?:\/([^/]+))?$/);
  if (fileMatch) {
    const files = await readCollection<StoredFileRecord[]>(userId, 'files', []);
    const fileId = fileMatch[1] || null;
    if (method === 'GET') {
      const entityType = sp.get('entityType');
      const entityId = sp.get('entityId');
      const filtered = files.filter(
        (f) => (!entityType || f.entityType === entityType) && (!entityId || f.entityId === entityId),
      );
      return jsonResponse({
        files: filtered.map(({ dataBase64: _skip, ...meta }) => meta),
      });
    }
    if (method === 'POST') {
      const dataBase64 = safeStr(body.dataBase64, '');
      const rec: StoredFileRecord = {
        id: uid('file'),
        entityType: safeStr(body.entityType, 'general'),
        entityId: (body.entityId as string | null) || null,
        fileName: safeStr(body.fileName, 'attachment'),
        mimeType: safeStr(body.mimeType, 'application/octet-stream'),
        sizeBytes: Math.round((dataBase64.length * 3) / 4),
        dataBase64,
        createdAt: nowIso(),
      };
      files.unshift(rec);
      await writeCollection(userId, 'files', files);
      const { dataBase64: _skip, ...meta } = rec;
      return jsonResponse({ file: meta }, 201);
    }
    if (method === 'DELETE' && fileId) {
      await writeCollection(userId, 'files', files.filter((f) => f.id !== fileId));
      return jsonResponse({ deleted: true });
    }
  }

  // ── Reminders & Hourly Check-Ins ────────────────────────────────────
  if (pathname === '/api/v1/reminders/preferences') {
    if (method === 'GET') {
      const prefs = await readCollection<ReminderPreferences>(userId, 'reminderPrefs', DEFAULT_PREFS);
      return jsonResponse({ preferences: { ...DEFAULT_PREFS, ...prefs } });
    }
    if (method === 'PATCH') {
      const current = await readCollection<ReminderPreferences>(userId, 'reminderPrefs', DEFAULT_PREFS);
      const next: ReminderPreferences = { ...DEFAULT_PREFS, ...current, ...(body as Partial<ReminderPreferences>), updatedAt: nowIso() };
      await writeCollection(userId, 'reminderPrefs', next);
      return jsonResponse({ preferences: next });
    }
  }

  const ciMatch = pathname.match(/^\/api\/v1\/reminders\/check-ins(?:\/([^/]+))?$/);
  if (ciMatch) {
    const ciId = ciMatch[1] || null;
    const [items, files] = await Promise.all([
      readCollection<HourlyCheckIn[]>(userId, 'checkIns', []),
      readCollection<StoredFileRecord[]>(userId, 'files', []),
    ]);

    if (method === 'GET') {
      const date = sp.get('date');
      const status = sp.get('status');
      let list = items;
      if (date) list = list.filter((c) => c.checkInDate === date);
      if (status === 'pending') list = list.filter((c) => PENDING_ACCOUNTABILITY_STATUSES.has(c.accountabilityStatus));
      return jsonResponse({ items: list });
    }

    if (method === 'POST' || (method === 'PATCH' && ciId)) {
      const existingIdx = ciId
        ? items.findIndex((c) => c.id === ciId)
        : items.findIndex(
            (c) => c.checkInDate === safeStr(body.checkInDate) && c.windowStart === safeStr(body.windowStart),
          );
      const ex = existingIdx >= 0 ? items[existingIdx] : undefined;
      const action = safeStr(body.action, '');
      const evidenceUrl = body.evidenceUrl !== undefined ? safeStr(body.evidenceUrl) : ex?.evidenceUrl || '';
      const hasProof = Boolean(evidenceUrl.trim() || hasProofOnCheckIn(ex || {}, files));

      let nextStatus: AccountabilityStatus = ex?.accountabilityStatus || 'Awaiting response';
      let recordStatus: HourlyCheckIn['status'] = ex?.status || 'awaiting';
      if (action === 'snooze' || body.status === 'snoozed') {
        nextStatus = 'Snoozed';
        recordStatus = 'snoozed';
      } else if (action === 'hold' || body.status === 'hold') {
        nextStatus = 'On hold';
        recordStatus = 'hold';
      } else if (action === 'verify') {
        if (!hasProof) {
          return jsonResponse({ error: 'Cannot mark Verified without attached supporting evidence.' }, 400);
        }
        nextStatus = 'Verified';
        recordStatus = 'completed';
      } else if (action === 'needs_correction') {
        nextStatus = 'Needs correction';
      } else if (action === 'mark_under_review') {
        nextStatus = 'Under review';
      } else if (action === 'submit_evidence') {
        nextStatus = hasProof ? 'Evidence submitted' : 'Evidence required';
      } else if (body.status === 'completed' || action === 'submit_report') {
        nextStatus = hasProof ? 'Evidence submitted' : 'Evidence required';
        recordStatus = 'completed';
      }

      const history = [...(ex?.historyJson || [])];
      history.push({
        at: nowIso(),
        action: action || `Status: ${nextStatus}`,
        fromStatus: ex?.accountabilityStatus,
        toStatus: nextStatus,
        note: body.note ? safeStr(body.note) : undefined,
        snoozeMinutes: body.snoozeMinutes ? safeNum(body.snoozeMinutes) : undefined,
      });

      const saved: HourlyCheckIn = {
        id: ex?.id || ciId || uid('ci'),
        checkInDate: safeStr(body.checkInDate, ex?.checkInDate || todayStr()),
        windowStart: safeStr(body.windowStart, ex?.windowStart || '09:00'),
        windowEnd: safeStr(body.windowEnd, ex?.windowEnd || '10:00'),
        status: recordStatus,
        accountabilityStatus: nextStatus,
        category: safeStr(body.category, ex?.category || 'Other'),
        summary: safeStr(body.summary, safeStr(body.activityPerformed, ex?.summary || '')),
        activityPerformed: safeStr(body.activityPerformed, ex?.activityPerformed || ''),
        workCompleted: safeStr(body.workCompleted, ex?.workCompleted || ''),
        actualMinutes: body.actualMinutes !== undefined ? safeNum(body.actualMinutes) : ex?.actualMinutes || 0,
        estimatedMinutes:
          body.estimatedMinutes === null ? null : body.estimatedMinutes !== undefined ? safeNum(body.estimatedMinutes) : ex?.estimatedMinutes ?? null,
        linkedSkillId: body.linkedSkillId !== undefined ? (body.linkedSkillId as string | null) : ex?.linkedSkillId ?? null,
        linkedProjectId: body.linkedProjectId !== undefined ? (body.linkedProjectId as string | null) : ex?.linkedProjectId ?? null,
        linkedGoalId: body.linkedGoalId !== undefined ? (body.linkedGoalId as string | null) : ex?.linkedGoalId ?? null,
        evidenceType: safeStr(body.evidenceType, ex?.evidenceType || ''),
        evidenceUrl,
        evidenceId: ex?.evidenceId ?? null,
        noEvidenceReason: safeStr(body.noEvidenceReason, ex?.noEvidenceReason || ''),
        completionStatus: (safeStr(body.completionStatus, ex?.completionStatus || 'Planned') as HourlyCheckIn['completionStatus']),
        snoozeCount: action === 'snooze' || body.status === 'snoozed' ? (ex?.snoozeCount || 0) + 1 : ex?.snoozeCount || 0,
        holdReason: safeStr(body.holdReason, ex?.holdReason || ''),
        rescheduledFor:
          body.rescheduledFor !== undefined
            ? (body.rescheduledFor as string | null)
            : body.snoozedUntil !== undefined
            ? (body.snoozedUntil as string | null)
            : ex?.rescheduledFor ?? null,
        historyJson: history,
        hasUploadedFile: hasProofOnCheckIn(ex || {}, files),
        isSelfReported: !hasProof,
        snoozedUntil:
          body.snoozedUntil !== undefined ? (body.snoozedUntil as string | null) : ex?.snoozedUntil ?? null,
        createdAt: ex?.createdAt || nowIso(),
        updatedAt: nowIso(),
      };

      if (existingIdx >= 0) items[existingIdx] = saved;
      else items.unshift(saved);
      await writeCollection(userId, 'checkIns', items);
      return jsonResponse({ item: saved }, existingIdx >= 0 ? 200 : 201);
    }
  }

  // ── Daily Reviews ───────────────────────────────────────────────────
  if (pathname === '/api/v1/daily-reviews/generate' && method === 'POST') {
    const dateStr = safeStr(body.reviewDate, todayStr());
    const snap = await buildDailySnapshot(userId, dateStr);
    const learnedText = (snap.learningWork || []).map((l) => `- ${l.topic} (${l.durationMinutes}m)`).join('\n');
    const builtText = (snap.projectWork || []).map((p) => `- ${p.title} (${p.durationMinutes}m)`).join('\n');
    const completedText = (snap.completedCheckInsList || []).map((c) => `- ${c.windowStart}–${c.windowEnd}: ${c.workCompleted || c.activityPerformed}`).join('\n');
    const review: DailyReview = {
      id: uid('rev'),
      reviewDate: dateStr,
      learnedText,
      builtText,
      completedText,
      struggledText: '',
      nextPlanText: '',
      reportMarkdown: buildReviewMarkdown(dateStr, { learnedText, builtText, completedText }, snap),
      status: 'draft',
      snapshotJson: snap,
      finalizedAt: null,
      updatedAt: nowIso(),
    };
    const reviews = await readCollection<DailyReview[]>(userId, 'dailyReviews', []);
    const idx = reviews.findIndex((r) => r.reviewDate === dateStr);
    if (idx >= 0) reviews[idx] = { ...reviews[idx], ...review, id: reviews[idx].id };
    else reviews.unshift(review);
    await writeCollection(userId, 'dailyReviews', reviews);
    return jsonResponse({ review: idx >= 0 ? reviews[idx] : review, liveSnapshot: snap });
  }

  const revMatch = pathname.match(/^\/api\/v1\/daily-reviews(?:\/(\d{4}-\d{2}-\d{2}))?(?:\/(finalize))?$/);
  if (revMatch) {
    const [, dateStr, finalizeFlag] = revMatch;
    const reviews = await readCollection<DailyReview[]>(userId, 'dailyReviews', []);
    if (!dateStr && method === 'GET') {
      return jsonResponse({ items: [...reviews].sort((a, b) => b.reviewDate.localeCompare(a.reviewDate)) });
    }
    if (dateStr) {
      const snap = await buildDailySnapshot(userId, dateStr);
      const idx = reviews.findIndex((r) => r.reviewDate === dateStr);
      if (method === 'GET') {
        return jsonResponse({
          review: idx >= 0 ? reviews[idx] : null,
          liveSnapshot: snap,
          suggestedDrafts: {
            learnedText: (snap.learningWork || []).map((l) => `- ${l.topic}`).join('\n'),
            builtText: (snap.projectWork || []).map((p) => `- ${p.title}`).join('\n'),
            completedText: (snap.completedCheckInsList || []).map((c) => `- ${c.workCompleted || c.activityPerformed}`).join('\n'),
          },
        });
      }
      const nextStatus: DailyReview['status'] =
        finalizeFlag === 'finalize' || body.status === 'finalized' ? 'finalized' : 'draft';
      const existing = idx >= 0 ? reviews[idx] : null;
      const merged: DailyReview = {
        id: existing?.id || uid('rev'),
        reviewDate: dateStr,
        learnedText: body.learnedText !== undefined ? safeStr(body.learnedText) : existing?.learnedText || '',
        builtText: body.builtText !== undefined ? safeStr(body.builtText) : existing?.builtText || '',
        completedText: body.completedText !== undefined ? safeStr(body.completedText) : existing?.completedText || '',
        struggledText: body.struggledText !== undefined ? safeStr(body.struggledText) : existing?.struggledText || '',
        nextPlanText: body.nextPlanText !== undefined ? safeStr(body.nextPlanText) : existing?.nextPlanText || '',
        reportMarkdown: '',
        status: nextStatus,
        snapshotJson: snap,
        finalizedAt: nextStatus === 'finalized' ? nowIso() : existing?.finalizedAt || null,
        updatedAt: nowIso(),
      };
      merged.reportMarkdown = safeStr(body.reportMarkdown) || buildReviewMarkdown(dateStr, merged, snap);
      if (idx >= 0) reviews[idx] = merged;
      else reviews.unshift(merged);
      await writeCollection(userId, 'dailyReviews', reviews);
      return jsonResponse({ review: merged, liveSnapshot: snap });
    }
  }

  // ── Accountability Summary, Rollups & Saved Reports ─────────────────
  if (pathname === '/api/v1/accountability/summary' && method === 'GET') {
    const period = sp.get('period') === 'daily' ? 'daily' : 'weekly';
    const date = sp.get('date') || todayStr();
    return jsonResponse(await buildAccountabilitySummary(userId, period, date));
  }

  if (pathname === '/api/v1/reports/rollup' && method === 'GET') {
    const period: PeriodReportType = sp.get('period') === 'monthly' ? 'monthly' : 'weekly';
    const date = sp.get('date') || todayStr();
    return jsonResponse(await buildRollup(userId, period, date));
  }

  const savedRepMatch = pathname.match(/^\/api\/v1\/reports\/saved(?:\/([^/]+))?$/);
  if (savedRepMatch) {
    const repId = savedRepMatch[1] || null;
    const reports = await readCollection<SavedAccountabilityReport[]>(userId, 'savedReports', []);
    if (method === 'GET') {
      return jsonResponse({ items: reports });
    }
    if (method === 'POST') {
      const periodType: PeriodReportType = body.periodType === 'monthly' ? 'monthly' : 'weekly';
      const periodKey = safeStr(body.periodKey, todayStr());
      const existingIdx = reports.findIndex((r) => r.periodType === periodType && r.periodKey === periodKey);
      const saved: SavedAccountabilityReport = {
        id: existingIdx >= 0 ? reports[existingIdx].id : uid('rep'),
        periodType,
        periodKey,
        rangeStart: safeStr(body.rangeStart, periodKey),
        rangeEnd: safeStr(body.rangeEnd, periodKey),
        reflectionWins: safeStr(body.reflectionWins, ''),
        reflectionGaps: safeStr(body.reflectionGaps, ''),
        nextFocus: safeStr(body.nextFocus, ''),
        reportMarkdown: safeStr(body.reportMarkdown, ''),
        snapshotJson: (body.snapshotJson as Record<string, unknown>) || {},
        createdAt: existingIdx >= 0 ? reports[existingIdx].createdAt : nowIso(),
        updatedAt: nowIso(),
      };
      if (existingIdx >= 0) reports[existingIdx] = saved;
      else reports.unshift(saved);
      await writeCollection(userId, 'savedReports', reports);
      return jsonResponse({ item: saved }, 201);
    }
    if (method === 'DELETE' && repId) {
      await writeCollection(userId, 'savedReports', reports.filter((r) => r.id !== repId));
      return jsonResponse({ deleted: true });
    }
  }

  // ── Dashboard, Analytics, Progress Intelligence ─────────────────────
  if (pathname === '/api/v1/dashboard' && method === 'GET') {
    return jsonResponse(await buildDashboardData(ctx));
  }

  if (pathname === '/api/v1/analytics' && method === 'GET') {
    const period = sp.get('period') || 'weekly';
    const days = period === 'annual' ? 365 : period === 'quarterly' ? 90 : period === 'monthly' ? 30 : 7;
    const cutoffDate = addDays(todayStr(), -(days - 1));
    const [activities, learning, comm, achievements, opps, projects, skills] = await Promise.all([
      readCollection<Activity[]>(userId, 'activities', []),
      readCollection<LearningRecord[]>(userId, 'learning', []),
      readCollection<CommunicationSession[]>(userId, 'communication', []),
      readCollection<Achievement[]>(userId, 'achievements', []),
      readCollection<Opportunity[]>(userId, 'opportunities', []),
      readCollection<Project[]>(userId, 'projects', []),
      readCollection<Skill[]>(userId, 'skills', []),
    ]);
    const sessions = learning.flatMap((l) => l.sessions || []);
    const actIn = activities.filter((a) => a.activityDate >= cutoffDate);
    const sesIn = sessions.filter((s) => s.sessionDate >= cutoffDate);
    const comIn = comm.filter((c) => c.sessionDate >= cutoffDate);
    const actMin = actIn.reduce((s, a) => s + a.durationMinutes, 0);
    const lrnMin = sesIn.reduce((s, x) => s + x.durationMinutes, 0);
    const comMin = comIn.reduce((s, x) => s + x.durationMinutes, 0);

    const catMap = new Map<string, number>();
    for (const a of actIn) catMap.set(a.category || 'Other', (catMap.get(a.category || 'Other') || 0) + a.durationMinutes);
    const stageMap = new Map<string, number>();
    for (const sk of skills) stageMap.set(sk.stage, (stageMap.get(sk.stage) || 0) + 1);

    const bucketCount = Math.min(days, 12);
    const step = Math.max(1, Math.ceil(days / bucketCount));
    const series = [];
    for (let i = 0; i < days; i += step) {
      const start = addDays(cutoffDate, i);
      const end = addDays(start, step - 1);
      series.push({
        label: shortMonthDay(start),
        activityHours: Math.round((actIn.filter((a) => a.activityDate >= start && a.activityDate <= end).reduce((s, a) => s + a.durationMinutes, 0) / 60) * 10) / 10,
        learningHours: Math.round((sesIn.filter((a) => a.sessionDate >= start && a.sessionDate <= end).reduce((s, a) => s + a.durationMinutes, 0) / 60) * 10) / 10,
        commHours: Math.round((comIn.filter((a) => a.sessionDate >= start && a.sessionDate <= end).reduce((s, a) => s + a.durationMinutes, 0) / 60) * 10) / 10,
      });
    }

    return jsonResponse({
      period,
      cutoffDate,
      summary: {
        totalHours: Math.round(((actMin + lrnMin + comMin) / 60) * 10) / 10,
        activityHours: Math.round((actMin / 60) * 10) / 10,
        learningHours: Math.round((lrnMin / 60) * 10) / 10,
        commHours: Math.round((comMin / 60) * 10) / 10,
        activitiesLogged: actIn.length,
        studySessionsLogged: sesIn.length,
        commSessionsLogged: comIn.length,
        achievementsEarned: achievements.filter((a) => a.achievedDate >= cutoffDate).length,
        applicationsSubmitted: opps.reduce((s, o) => s + (o.applications || []).filter((a) => a.appliedDate >= cutoffDate).length, 0),
        avgCommConfidence: comIn.length
          ? Math.round((comIn.reduce((s, c) => s + c.confidenceRating, 0) / comIn.length) * 10) / 10
          : 0,
        activeProjects: projects.filter((p) => p.status === 'Active' || p.status === 'Testing').length,
        completedProjects: projects.filter((p) => p.status === 'Completed').length,
      },
      series,
      categories: Array.from(catMap.entries()).map(([name, minutes]) => ({
        name,
        minutes,
        hours: Math.round((minutes / 60) * 10) / 10,
      })),
      skillStages: Array.from(stageMap.entries()).map(([stage, count]) => ({ stage, count })),
    });
  }

  if (pathname === '/api/v1/progress-intelligence' && method === 'GET') {
    const period = (sp.get('period') || 'weekly') as ProgressIntelligenceData['period'];
    const days = period === 'monthly' ? 30 : period === 'daily' || period === 'hourly' ? 1 : 7;
    const rangeStart = addDays(todayStr(), -(days - 1));
    const rangeEnd = todayStr();
    const [activities, learning, comm, checkIns, goals, evidence] = await Promise.all([
      readCollection<Activity[]>(userId, 'activities', []),
      readCollection<LearningRecord[]>(userId, 'learning', []),
      readCollection<CommunicationSession[]>(userId, 'communication', []),
      readCollection<HourlyCheckIn[]>(userId, 'checkIns', []),
      readCollection<CareerGoal[]>(userId, 'goals', []),
      readCollection<EvidenceItem[]>(userId, 'evidence', []),
    ]);
    const sessions = learning.flatMap((l) => l.sessions || []);
    const actIn = activities.filter((a) => a.activityDate >= rangeStart && a.activityDate <= rangeEnd);
    const sesIn = sessions.filter((s) => s.sessionDate >= rangeStart && s.sessionDate <= rangeEnd);
    const comIn = comm.filter((c) => c.sessionDate >= rangeStart && c.sessionDate <= rangeEnd);
    const ciIn = checkIns.filter((c) => c.checkInDate >= rangeStart && c.checkInDate <= rangeEnd);
    const actualMinutes =
      actIn.reduce((s, a) => s + a.durationMinutes, 0) +
      sesIn.reduce((s, a) => s + a.durationMinutes, 0) +
      comIn.reduce((s, a) => s + a.durationMinutes, 0);
    const estimatedMinutes = actIn.reduce((s, a) => s + (a.estimatedMinutes || 0), 0);

    const overdueMilestones = goals.flatMap((g) =>
      (g.milestones || [])
        .filter((m) => !m.isCompleted && m.dueDate && m.dueDate < todayStr())
        .map((m) => ({
          id: m.id,
          kind: 'goal_milestone',
          title: m.title,
          dueDate: m.dueDate,
          parentTitle: g.title,
          route: '/goals',
        })),
    );

    const payload: ProgressIntelligenceData = {
      period,
      rangeStart,
      rangeEnd,
      totals: {
        actualMinutes,
        estimatedMinutes,
        varianceMinutes: actualMinutes - estimatedMinutes,
        completedActivities: actIn.filter((a) => !a.status || a.status === 'Completed').length,
        incompleteActivities: actIn.filter((a) => a.status && a.status !== 'Completed').length,
        completedCheckIns: ciIn.filter((c) => c.status === 'completed').length,
        missedCheckIns: ciIn.filter((c) => c.accountabilityStatus === 'Awaiting response').length,
        overdueMilestones: overdueMilestones.length,
        missingEvidenceCount:
          actIn.filter((a) => a.evidenceStatus !== 'Verified').length +
          evidence.filter((e) => e.status !== 'Verified').length,
      },
      series: Array.from({ length: Math.min(days, 14) }, (_, i) => {
        const d = addDays(rangeStart, i);
        const am = actIn.filter((a) => a.activityDate === d).reduce((s, a) => s + a.durationMinutes, 0);
        const lm = sesIn.filter((a) => a.sessionDate === d).reduce((s, a) => s + a.durationMinutes, 0);
        const cm = comIn.filter((a) => a.sessionDate === d).reduce((s, a) => s + a.durationMinutes, 0);
        return {
          label: shortMonthDay(d),
          date: d,
          actualMinutes: am + lm + cm,
          estimatedMinutes: actIn.filter((a) => a.activityDate === d).reduce((s, a) => s + (a.estimatedMinutes || 0), 0),
          activityMinutes: am,
          learningMinutes: lm,
          commMinutes: cm,
        };
      }),
      incompleteItems: actIn
        .filter((a) => a.status && a.status !== 'Completed')
        .map((a) => ({ id: a.id, kind: 'activity', title: a.title, date: a.activityDate, status: a.status || 'Incomplete', route: '/activities' })),
      overdueMilestones,
      recommendations: [],
    };
    return jsonResponse(payload);
  }

  // ── Timeline, Search, Notifications, Audit Logs ─────────────────────
  if (pathname === '/api/v1/timeline' && method === 'GET') {
    const typeFilter = sp.get('type') || 'all';
    const [activities, projects, achievements, learning, comm] = await Promise.all([
      readCollection<Activity[]>(userId, 'activities', []),
      readCollection<Project[]>(userId, 'projects', []),
      readCollection<Achievement[]>(userId, 'achievements', []),
      readCollection<LearningRecord[]>(userId, 'learning', []),
      readCollection<CommunicationSession[]>(userId, 'communication', []),
    ]);
    const entries: TimelineEntry[] = [
      ...activities.map((a) => ({
        id: a.id,
        date: a.activityDate,
        kind: 'activity',
        title: a.title,
        subtitle: `${a.category} · ${a.durationMinutes} min`,
        detail: a.accomplishments || a.learningNotes,
        route: '/activities',
      })),
      ...projects.map((p) => ({
        id: p.id,
        date: p.startDate || todayStr(),
        kind: 'project',
        title: p.title,
        subtitle: p.status,
        detail: p.summary,
        route: '/projects',
      })),
      ...achievements.map((a) => ({
        id: a.id,
        date: a.achievedDate,
        kind: 'achievement',
        title: a.title,
        subtitle: a.issuer,
        detail: a.description,
        route: '/achievements',
      })),
      ...learning.map((l) => ({
        id: l.id,
        date: l.targetCompletionDate || todayStr(),
        kind: 'learning',
        title: l.title,
        subtitle: `${l.provider} · ${l.status}`,
        detail: l.notes,
        route: '/learning',
      })),
      ...comm.map((c) => ({
        id: c.id,
        date: c.sessionDate,
        kind: 'communication',
        title: c.topic,
        subtitle: `${c.type} · ${c.durationMinutes} min`,
        detail: c.clarityNotes,
        route: '/communication',
      })),
    ]
      .filter((e) => typeFilter === 'all' || e.kind === typeFilter)
      .sort((a, b) => b.date.localeCompare(a.date));
    return jsonResponse({ items: entries });
  }

  if (pathname === '/api/v1/search' && method === 'GET') {
    const q = (sp.get('q') || '').trim().toLowerCase();
    if (!q) return jsonResponse({ results: [] });
    const [activities, projects, skills, goals, knowledge] = await Promise.all([
      readCollection<Activity[]>(userId, 'activities', []),
      readCollection<Project[]>(userId, 'projects', []),
      readCollection<Skill[]>(userId, 'skills', []),
      readCollection<CareerGoal[]>(userId, 'goals', []),
      readCollection<KnowledgeItem[]>(userId, 'knowledge', []),
    ]);
    const results = [
      ...activities.filter((a) => a.title.toLowerCase().includes(q)).map((a) => ({ id: a.id, type: 'Activity', title: a.title, subtitle: a.activityDate, route: '/activities' })),
      ...projects.filter((p) => p.title.toLowerCase().includes(q)).map((p) => ({ id: p.id, type: 'Project', title: p.title, subtitle: p.status, route: '/projects' })),
      ...skills.filter((s) => s.name.toLowerCase().includes(q)).map((s) => ({ id: s.id, type: 'Skill', title: s.name, subtitle: s.stage, route: '/skills' })),
      ...goals.filter((g) => g.title.toLowerCase().includes(q)).map((g) => ({ id: g.id, type: 'Goal', title: g.title, subtitle: g.status, route: '/goals' })),
      ...knowledge.filter((k) => k.title.toLowerCase().includes(q)).map((k) => ({ id: k.id, type: 'Note', title: k.title, subtitle: k.itemType, route: '/knowledge' })),
    ].slice(0, 20);
    return jsonResponse({ results });
  }

  if (pathname === '/api/v1/notifications' && method === 'GET') {
    const [checkIns, goals] = await Promise.all([
      readCollection<HourlyCheckIn[]>(userId, 'checkIns', []),
      readCollection<CareerGoal[]>(userId, 'goals', []),
    ]);
    const pending = checkIns.filter((c) => PENDING_ACCOUNTABILITY_STATUSES.has(c.accountabilityStatus));
    const items = [
      ...pending.slice(0, 5).map((c) => ({
        id: `ci-${c.id}`,
        title: `Check-in ${c.accountabilityStatus}`,
        body: `${c.checkInDate} ${c.windowStart}–${c.windowEnd}`,
        severity: c.accountabilityStatus === 'Evidence required' ? 'warning' : 'info',
        route: '/accountability',
      })),
      ...goals
        .filter((g) => g.status === 'Active' && g.targetDate && g.targetDate < todayStr())
        .slice(0, 3)
        .map((g) => ({
          id: `goal-${g.id}`,
          title: 'Overdue goal target date',
          body: `${g.title} (${g.targetDate})`,
          severity: 'warning',
          route: '/goals',
        })),
    ];
    return jsonResponse({ items });
  }

  if (pathname === '/api/v1/audit-logs' && method === 'GET') {
    return jsonResponse({ items: await readCollection<AuditLog[]>(userId, 'auditLogs', []) });
  }

  // ── Export & Import ─────────────────────────────────────────────────
  if (pathname === '/api/v1/export' && method === 'GET') {
    const [profile, education, activities, learningRecords, projects, careerGoals, achievements, skills, communication, contacts, opportunities, knowledgeItems, resumes, evidenceItems, reminderPreferences, hourlyCheckIns, dailyReviews, accountabilityReports, files] =
      await Promise.all([
        getOrInitProfile(ctx),
        readCollection<EducationItem[]>(userId, 'education', []),
        readCollection<Activity[]>(userId, 'activities', []),
        readCollection<LearningRecord[]>(userId, 'learning', []),
        readCollection<Project[]>(userId, 'projects', []),
        readCollection<CareerGoal[]>(userId, 'goals', []),
        readCollection<Achievement[]>(userId, 'achievements', []),
        readCollection<Skill[]>(userId, 'skills', []),
        readCollection<CommunicationSession[]>(userId, 'communication', []),
        readCollection<Contact[]>(userId, 'contacts', []),
        readCollection<Opportunity[]>(userId, 'opportunities', []),
        readCollection<KnowledgeItem[]>(userId, 'knowledge', []),
        readCollection<ResumeVersion[]>(userId, 'resumes', []),
        readCollection<EvidenceItem[]>(userId, 'evidence', []),
        readCollection<ReminderPreferences>(userId, 'reminderPrefs', DEFAULT_PREFS),
        readCollection<HourlyCheckIn[]>(userId, 'checkIns', []),
        readCollection<DailyReview[]>(userId, 'dailyReviews', []),
        readCollection<SavedAccountabilityReport[]>(userId, 'savedReports', []),
        readCollection<StoredFileRecord[]>(userId, 'files', []),
      ]);
    return jsonResponse({
      schemaVersion: '2.0',
      exportedAt: nowIso(),
      source: 'local-db',
      profile,
      education,
      activities,
      learningRecords,
      projects,
      careerGoals,
      achievements,
      skills,
      communication,
      contacts,
      opportunities,
      knowledgeItems,
      resumes,
      evidenceItems,
      reminderPreferences,
      hourlyCheckIns,
      dailyReviews,
      accountabilityReports,
      uploadedFilesMetadata: files.map(({ dataBase64: _skip, ...meta }) => meta),
    });
  }

  if (pathname === '/api/v1/export/import' && method === 'POST') {
    const apply = Boolean(body.apply);
    const data = (body.backup && typeof body.backup === 'object' ? body.backup : body) as Record<string, unknown>;
    const pick = (k: string) => (Array.isArray(data[k]) ? (data[k] as Record<string, unknown>[]) : []);
    const counts: BackupImportCounts = {
      activities: pick('activities').length,
      learningRecords: pick('learningRecords').length,
      skills: pick('skills').length,
      careerGoals: pick('careerGoals').length,
      achievements: pick('achievements').length,
      knowledgeItems: pick('knowledgeItems').length,
      evidenceItems: pick('evidenceItems').length,
      accountabilityReports: pick('accountabilityReports').length,
    };
    const zero: BackupImportCounts = {
      activities: 0,
      learningRecords: 0,
      skills: 0,
      careerGoals: 0,
      achievements: 0,
      knowledgeItems: 0,
      evidenceItems: 0,
      accountabilityReports: 0,
    };
    if (apply) {
      const merge = async <T extends { id: string }>(key: string, incoming: Record<string, unknown>[]) => {
        if (!incoming.length) return 0;
        const cur = await readCollection<T[]>(userId, key, []);
        const ids = new Set(cur.map((x) => x.id));
        let added = 0;
        for (const row of incoming) {
          const id = safeStr(row.id, uid(key.slice(0, 3)));
          if (ids.has(id)) continue;
          cur.push({ ...(row as unknown as T), id });
          ids.add(id);
          added++;
        }
        await writeCollection(userId, key, cur);
        return added;
      };
      const imported: BackupImportCounts = {
        activities: await merge<Activity>('activities', pick('activities')),
        learningRecords: await merge<LearningRecord>('learning', pick('learningRecords')),
        skills: await merge<Skill>('skills', pick('skills')),
        careerGoals: await merge<CareerGoal>('goals', pick('careerGoals')),
        achievements: await merge<Achievement>('achievements', pick('achievements')),
        knowledgeItems: await merge<KnowledgeItem>('knowledge', pick('knowledgeItems')),
        evidenceItems: await merge<EvidenceItem>('evidence', pick('evidenceItems')),
        accountabilityReports: await merge<SavedAccountabilityReport>('savedReports', pick('accountabilityReports')),
      };
      return jsonResponse({
        applied: true,
        imported,
        skipped: zero,
        totalDetected: counts,
        exportedAt: safeStr(data.exportedAt) || null,
        source: 'local-db',
      });
    }
    return jsonResponse({
      applied: false,
      imported: zero,
      skipped: zero,
      totalDetected: counts,
      exportedAt: safeStr(data.exportedAt) || null,
      source: 'local-db',
    });
  }

  // ── AI History / Assist (100% on-device offline engine, zero API) ───
  if (pathname === '/api/v1/ai/history' && method === 'GET') {
    return jsonResponse({ items: await readCollection(userId, 'aiHistory', []) });
  }
  if (pathname === '/api/v1/ai/assist' && method === 'POST') {
    const [profRows, skRows, projRows, achRows, actRows, learnRows, goalRows, commRows, historyRows] = await Promise.all([
      readCollection<Profile[]>(userId, 'profile', []),
      readCollection<Skill[]>(userId, 'skills', []),
      readCollection<Project[]>(userId, 'projects', []),
      readCollection<Achievement[]>(userId, 'achievements', []),
      readCollection<Activity[]>(userId, 'activities', []),
      readCollection<LearningRecord[]>(userId, 'learningRecords', []),
      readCollection<CareerGoal[]>(userId, 'goals', []),
      readCollection<CommunicationSession[]>(userId, 'communicationSessions', []),
      readCollection<Array<{ id: string; mode: string; promptSummary: string; outputText: string; createdAt: string }>>(userId, 'aiHistory', []),
    ]);

    const pgKv = await offlineDb.localKV.get(`${userId}:ldb:personal_goals_state`).catch(() => null);
    const ttKv = await offlineDb.localKV.get(`${userId}:ldb:tt_entries`).catch(() => null);
    const pgData = (pgKv?.value || null) as {
      goals?: Array<{ title: string; priority?: string; progressPct?: number; targetDate?: string; status?: string }>;
      concepts?: Array<{ title: string; status: string }>;
    } | null;
    const ttEntries = Array.isArray(ttKv?.value)
      ? (ttKv!.value as Array<{ entryDate: string; category: string; activityName: string; durationMinutes: number; entryStatus?: string }>)
      : [];

    const mode = safeStr(body.mode, 'career_coach');
    const question = safeStr(body.question);
    const targetRole = safeStr(body.targetRole);
    const projectId = safeStr(body.projectId);
    const jobDescription = safeStr(body.jobDescription);
    const notes = safeStr(body.notes);

    const outputText = runOfflineCareerAI({
      mode,
      question,
      targetRole,
      projectId,
      jobDescription,
      notes,
      context: {
        todayDate: todayStr(),
        profile: profRows[0]
          ? { fullName: profRows[0].fullName, headline: profRows[0].headline, targetRole: targetRole || profRows[0].targetRole, bio: profRows[0].bio }
          : null,
        skills: skRows.map((s) => ({ name: s.name, category: s.category, stage: s.stage, targetStage: s.targetStage })),
        projects: projRows.map((p) => ({
          id: p.id,
          title: p.title,
          status: p.status,
          technologies: p.technologies,
          summary: p.summary,
          description: p.description,
          challenges: p.challenges,
          outcomes: p.outcomes,
          testingNotes: p.testingNotes,
          milestones: p.milestones?.map((m) => ({ title: m.title, isCompleted: m.isCompleted })),
        })),
        achievements: achRows.map((a) => ({ title: a.title, type: a.type, issuer: a.issuer, date: a.achievedDate })),
        recentActivities: actRows.map((a) => ({
          date: a.activityDate,
          category: a.category,
          title: a.title,
          minutes: a.durationMinutes,
          isSelfReported: a.isSelfReported,
          accomplishments: a.accomplishments,
        })),
        learningRecords: learnRows.map((l) => ({ title: l.title, category: l.category, status: l.status })),
        goals: [
          ...goalRows.map((g) => ({ title: g.title, priority: g.priority, progressPct: g.progressPct, targetDate: g.targetDate, status: g.status })),
          ...(pgData?.goals || []),
        ],
        roadmapConceptsSummary: {
          totalLoaded: pgData?.concepts?.length || 0,
          completed: (pgData?.concepts || []).filter((c) => c.status === 'Completed').map((c) => c.title).slice(0, 30),
          inProgress: (pgData?.concepts || [])
            .filter((c) => c.status !== 'Not Started' && c.status !== 'Completed')
            .map((c) => ({ title: c.title, status: c.status }))
            .slice(0, 30),
        },
        communicationPractice: commRows.map((c) => ({
          date: c.sessionDate,
          type: c.type,
          topic: c.topic,
          confidence: c.confidenceRating,
        })),
        timeEntries: ttEntries,
      },
    });

    const selectedProject = projectId ? projRows.find((p) => p.id === projectId) : undefined;
    const saved = {
      id: uid('ai'),
      mode,
      promptSummary: (question || targetRole || selectedProject?.title || (jobDescription ? jobDescription.slice(0, 100) : mode)).slice(0, 140),
      outputText,
      createdAt: nowIso(),
    };
    await writeCollection(userId, 'aiHistory', [saved, ...historyRows].slice(0, 30));
    return jsonResponse({
      item: saved,
      outputText,
      mode,
      engineUsed: 'offline',
      offline: true,
    });
  }

  // ── Sync batch (clean local acknowledge) ────────────────────────────
  if (pathname === '/api/v1/sync/batch' && method === 'POST') {
    const mutations = Array.isArray(body.mutations) ? (body.mutations as Array<{ clientMutationId: string }>) : [];
    return jsonResponse({
      results: mutations.map((m) => ({
        clientMutationId: m.clientMutationId,
        status: 'local',
      })),
    });
  }

  // ── Personal 5-Goal Roadmaps & Daily Logs (offline/standalone) ──────
  const pgResp = await handleLocalPersonalGoalsRequest(userId, method, pathname, body);
  if (pgResp) return pgResp;

  // ── GitHub Sync, Time Tracker, Mobile Usage, Security Fallbacks ─────
  const featResp = await handleLocalFeatureRoutes({
    userId,
    email: ctx.email,
    method,
    pathname,
    sp,
    body,
    headers: init.headers,
  });
  if (featResp) return featResp;

  // Default clean empty response for any other read path
  return method === 'GET' ? jsonResponse({ items: [] }) : jsonResponse({ ok: true });
}
