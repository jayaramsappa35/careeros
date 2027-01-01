import { Router, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  accountabilityReports,
  achievements,
  activities,
  careerGoals,
  communicationSessions,
  contacts,
  dailyReviews,
  evidenceItems,
  goalMilestones,
  hourlyCheckIns,
  knowledgeItems,
  learningRecords,
  learningSessions,
  opportunities,
  projectMilestones,
  projects,
  reminderPreferences,
  resumeVersions,
  skills,
  syncMutations,
  uploadedFiles,
} from '../db/schema.ts';
import { type AuthRequest } from '../middleware/auth.ts';
import { recordAudit } from './audit.ts';
import {
  accountabilityReportSchema,
  achievementSchema,
  activitySchema,
  communicationSessionSchema,
  contactSchema,
  dailyReviewSchema,
  evidenceItemSchema,
  goalSchema,
  hourlyCheckInSchema,
  hourlyCheckInUpdateSchema,
  knowledgeItemSchema,
  learningRecordSchema,
  learningSessionSchema,
  opportunitySchema,
  projectSchema,
  reminderPreferencesSchema,
  resumeVersionSchema,
  skillSchema,
  syncBatchMutationSchema,
  uuidSchema,
} from './validation.ts';
import type { AccountabilityStatus, CheckInHistoryEntry } from '../types/career.ts';

export const monitoringRouter = Router();

function handleError(res: Response, error: unknown, fallback: string): void {
  console.error(fallback, error);
  res.status(500).json({ error: fallback });
}

function isConflict(baseUpdatedAt: string | null | undefined, serverUpdatedAt: Date | null | undefined): boolean {
  if (!baseUpdatedAt || !serverUpdatedAt) return false;
  const baseMs = Date.parse(baseUpdatedAt);
  const serverMs = serverUpdatedAt.getTime();
  if (Number.isNaN(baseMs) || Number.isNaN(serverMs)) return false;
  // Allow 1s rounding tolerance across ISO serialization
  return serverMs > baseMs + 1000;
}

const DEFAULT_TIMEZONE = 'Asia/Kolkata';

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

function safeTimeZone(tz?: string | null): string {
  const candidate = (tz || DEFAULT_TIMEZONE).trim();
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function getZonedParts(date: Date, timeZone: string): { date: string; hour: number; minute: number } {
  const tz = safeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const rawHour = Number(map.hour ?? '0');
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number(map.minute ?? '0'),
  };
}

function todayIso(timeZone: string = DEFAULT_TIMEZONE): string {
  return getZonedParts(new Date(), timeZone).date;
}

function addDaysIso(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + delta));
  return dt.toISOString().slice(0, 10);
}

function normalizeCheckInStatus(
  row: typeof hourlyCheckIns.$inferSelect,
  uploadedSet: Set<string>,
): AccountabilityStatus {
  const raw = row.accountabilityStatus as AccountabilityStatus;
  if (ALL_ACCOUNTABILITY_STATUSES.includes(raw)) {
    if (raw === 'Awaiting response' && row.status === 'completed' && (row.summary.trim() || row.activityPerformed.trim())) {
      return row.evidenceUrl.trim() || row.evidenceId || uploadedSet.has(row.id)
        ? 'Evidence submitted'
        : 'Evidence required';
    }
    if (raw === 'Awaiting response' && row.status === 'snoozed') {
      return 'Snoozed';
    }
    if (raw === 'Awaiting response' && row.status === 'hold') {
      return 'On hold';
    }
    return raw;
  }
  if (row.status === 'snoozed') return 'Snoozed';
  if (row.status === 'hold') return 'On hold';
  if (row.status === 'completed') {
    return row.evidenceUrl.trim() || row.evidenceId || uploadedSet.has(row.id)
      ? 'Evidence submitted'
      : 'Evidence required';
  }
  return 'Awaiting response';
}

function hasRealEvidenceForCheckIn(
  row: { id?: string; evidenceUrl?: string | null; evidenceId?: string | null },
  uploadedSet: Set<string>,
): boolean {
  if (row.evidenceUrl && row.evidenceUrl.trim().length > 0) return true;
  if (row.evidenceId) return true;
  if (row.id && uploadedSet.has(row.id)) return true;
  return false;
}

function parseHistory(raw: unknown): CheckInHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is CheckInHistoryEntry => typeof item === 'object' && item !== null && 'at' in item);
}

function formatCheckInResponse(row: typeof hourlyCheckIns.$inferSelect, uploadedSet: Set<string>) {
  return {
    ...row,
    accountabilityStatus: normalizeCheckInStatus(row, uploadedSet),
    activityPerformed: row.activityPerformed || row.summary || '',
    historyJson: parseHistory(row.historyJson),
    hasUploadedFile: uploadedSet.has(row.id),
  };
}

function mapEvidenceTypeToVault(t: string): string {
  const allowed = new Set([
    'GitHub Link',
    'Commit',
    'PR',
    'Screenshot',
    'Screen Recording',
    'Certificate',
    'Document',
    'PDF',
    'Project URL',
    'Assessment',
    'Learning Notes',
    'Reflection',
  ]);
  return allowed.has(t) ? t : 'Project URL';
}

async function getUploadedCheckInIdSet(userId: string): Promise<Set<string>> {
  const files = await db
    .select({ entityId: uploadedFiles.entityId })
    .from(uploadedFiles)
    .where(and(eq(uploadedFiles.userId, userId), eq(uploadedFiles.entityType, 'check_in')));
  const s = new Set<string>();
  for (const f of files) {
    if (f.entityId) s.add(f.entityId);
  }
  return s;
}

async function verifyOwnedRefs(
  userId: string,
  refs: {
    linkedSkillId?: string | null;
    linkedProjectId?: string | null;
    linkedGoalId?: string | null;
    evidenceId?: string | null;
  },
): Promise<{
  linkedSkillId?: string | null;
  linkedProjectId?: string | null;
  linkedGoalId?: string | null;
  evidenceId?: string | null;
}> {
  const out = { ...refs };
  if (refs.linkedSkillId) {
    const [ok] = await db
      .select({ id: skills.id })
      .from(skills)
      .where(and(eq(skills.id, refs.linkedSkillId), eq(skills.userId, userId)));
    if (!ok) out.linkedSkillId = null;
  }
  if (refs.linkedProjectId) {
    const [ok] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, refs.linkedProjectId), eq(projects.userId, userId)));
    if (!ok) out.linkedProjectId = null;
  }
  if (refs.linkedGoalId) {
    const [ok] = await db
      .select({ id: careerGoals.id })
      .from(careerGoals)
      .where(and(eq(careerGoals.id, refs.linkedGoalId), eq(careerGoals.userId, userId)));
    if (!ok) out.linkedGoalId = null;
  }
  if (refs.evidenceId) {
    const [ok] = await db
      .select({ id: evidenceItems.id })
      .from(evidenceItems)
      .where(and(eq(evidenceItems.id, refs.evidenceId), eq(evidenceItems.userId, userId)));
    if (!ok) out.evidenceId = null;
  }
  return out;
}

function buildDailyReportMarkdown(
  reviewDate: string,
  fields: {
    learnedText: string;
    builtText: string;
    completedText: string;
    struggledText: string;
    nextPlanText: string;
  },
  snapshot: {
    actualMinutesTotal: number;
    estimatedMinutesTotal: number;
    activitiesCount: number;
    studySessionsCount: number;
    commSessionsCount: number;
    checkInsCompleted: number;
    checkInsMissed: number;
    checkInsPending?: number;
    checkInsSnoozedOrHold?: number;
    checkInsEvidenceSubmitted?: number;
    checkInsEvidenceRequired?: number;
    checkInsVerified?: number;
    checkInsUnverified?: number;
    verifiedAccomplishments?: { title: string; kind: string; evidenceType: string; evidenceUrl: string }[];
    unverifiedAccomplishments?: { title: string; kind: string; status: string; reason: string }[];
    unfinishedTasks: { title: string; kind: string; status: string }[];
    missingEvidence: { title: string; kind: string; status: string }[];
  },
): string {
  const actualHrs = (snapshot.actualMinutesTotal / 60).toFixed(1);
  const estHrs = (snapshot.estimatedMinutesTotal / 60).toFixed(1);
  const lines: string[] = [
    `# Daily Accountability Report — ${reviewDate}`,
    '',
    `- **Actual logged time:** ${actualHrs}h (${snapshot.actualMinutesTotal} min)`,
    snapshot.estimatedMinutesTotal > 0
      ? `- **Planned / estimated time:** ${estHrs}h (${snapshot.estimatedMinutesTotal} min)`
      : `- **Planned / estimated time:** Not recorded`,
    `- **Entries:** ${snapshot.activitiesCount} activities, ${snapshot.studySessionsCount} study sessions, ${snapshot.commSessionsCount} speaking sessions`,
    `- **Hourly check-ins:** ${snapshot.checkInsCompleted} reported, ${snapshot.checkInsMissed} unanswered/missed, ${snapshot.checkInsSnoozedOrHold ?? 0} snoozed/on hold`,
    `- **Evidence status:** ${snapshot.checkInsEvidenceSubmitted ?? 0} submitted, ${snapshot.checkInsEvidenceRequired ?? 0} still required`,
    `- **Verification split:** ${snapshot.checkInsVerified ?? 0} verified, ${snapshot.checkInsUnverified ?? 0} unverified`,
    '',
    '## What I Learned',
    fields.learnedText.trim() || '_No notes recorded yet._',
    '',
    '## What I Built',
    fields.builtText.trim() || '_No build updates recorded yet._',
    '',
    '## Completed Today',
    fields.completedText.trim() || '_No completed items recorded yet._',
    '',
    '## Challenges & Blockers',
    fields.struggledText.trim() || '_None recorded._',
    '',
    '## Next Priorities',
    fields.nextPlanText.trim() || '_Add your next steps._',
  ];

  if ((snapshot.verifiedAccomplishments ?? []).length > 0) {
    lines.push('', '## Verified Accomplishments (Evidence Verified)');
    for (const v of snapshot.verifiedAccomplishments!) {
      lines.push(`- [${v.kind}] ${v.title}${v.evidenceUrl ? ` — ${v.evidenceUrl}` : ''}`);
    }
  }

  if ((snapshot.unverifiedAccomplishments ?? []).length > 0) {
    lines.push('', '## Unverified / Pending Accomplishments');
    for (const u of snapshot.unverifiedAccomplishments!.slice(0, 15)) {
      lines.push(`- [${u.kind}] ${u.title} — ${u.status}${u.reason ? ` (${u.reason})` : ''}`);
    }
  }

  if (snapshot.unfinishedTasks.length > 0) {
    lines.push('', '## Unfinished Tasks (Still Open)');
    for (const t of snapshot.unfinishedTasks.slice(0, 12)) {
      lines.push(`- [${t.kind}] ${t.title} — ${t.status}`);
    }
  }

  if (snapshot.missingEvidence.length > 0) {
    lines.push('', '## Evidence Still Required');
    for (const e of snapshot.missingEvidence.slice(0, 12)) {
      lines.push(`- [${e.kind}] ${e.title} — ${e.status}`);
    }
  }

  return lines.join('\n');
}

async function computeDailySnapshot(userId: string, reviewDate: string) {
  const [
    dayActivities,
    dayStudy,
    dayComm,
    dayCheckIns,
    allActivities,
    allGoals,
    allGoalMilestones,
    allProjects,
    allProjectMilestones,
    allAchievements,
    allEvidence,
    prefsRows,
    uploadedCheckInIds,
  ] = await Promise.all([
    db.select().from(activities).where(and(eq(activities.userId, userId), eq(activities.activityDate, reviewDate))),
    db.select().from(learningSessions).where(and(eq(learningSessions.userId, userId), eq(learningSessions.sessionDate, reviewDate))),
    db.select().from(communicationSessions).where(and(eq(communicationSessions.userId, userId), eq(communicationSessions.sessionDate, reviewDate))),
    db.select().from(hourlyCheckIns).where(and(eq(hourlyCheckIns.userId, userId), eq(hourlyCheckIns.checkInDate, reviewDate))),
    db.select().from(activities).where(eq(activities.userId, userId)),
    db.select().from(careerGoals).where(eq(careerGoals.userId, userId)),
    db.select().from(goalMilestones).where(eq(goalMilestones.userId, userId)),
    db.select().from(projects).where(eq(projects.userId, userId)),
    db.select().from(projectMilestones).where(eq(projectMilestones.userId, userId)),
    db.select().from(achievements).where(eq(achievements.userId, userId)),
    db.select().from(evidenceItems).where(eq(evidenceItems.userId, userId)),
    db.select().from(reminderPreferences).where(eq(reminderPreferences.userId, userId)),
    getUploadedCheckInIdSet(userId),
  ]);

  const prefs = prefsRows[0];
  const tz = safeTimeZone(prefs?.timezone);
  const intervalMins = Math.max(15, prefs?.intervalMinutes ?? 60);
  const activeStart = prefs?.activeStartHour ?? 8;
  const activeEnd = prefs?.activeEndHour ?? 22;

  const actualMinutesTotal =
    dayActivities.reduce((s, a) => s + a.durationMinutes, 0) +
    dayStudy.reduce((s, l) => s + l.durationMinutes, 0) +
    dayComm.reduce((s, c) => s + c.durationMinutes, 0);

  const estimatedMinutesTotal =
    dayActivities.reduce((s, a) => s + (a.estimatedMinutes ?? 0), 0) +
    dayCheckIns.reduce((s, ci) => s + (ci.estimatedMinutes ?? 0), 0);

  const normalizedCheckIns = dayCheckIns.map((row) => formatCheckInResponse(row, uploadedCheckInIds));

  const reportedCheckIns = normalizedCheckIns.filter(
    (c) =>
      c.accountabilityStatus === 'Evidence required' ||
      c.accountabilityStatus === 'Evidence submitted' ||
      c.accountabilityStatus === 'Under review' ||
      c.accountabilityStatus === 'Verified' ||
      c.accountabilityStatus === 'Needs correction',
  );
  const snoozedOrHoldCheckIns = normalizedCheckIns.filter(
    (c) => c.accountabilityStatus === 'Snoozed' || c.accountabilityStatus === 'On hold',
  );
  const evidenceSubmittedCheckIns = normalizedCheckIns.filter(
    (c) =>
      c.accountabilityStatus === 'Evidence submitted' ||
      c.accountabilityStatus === 'Under review' ||
      c.accountabilityStatus === 'Verified',
  );
  const evidenceRequiredCheckIns = normalizedCheckIns.filter(
    (c) =>
      c.accountabilityStatus === 'Evidence required' ||
      c.accountabilityStatus === 'Needs correction',
  );
  const verifiedCheckIns = normalizedCheckIns.filter((c) => c.accountabilityStatus === 'Verified');
  const unverifiedReportedCheckIns = reportedCheckIns.filter((c) => c.accountabilityStatus !== 'Verified');

  const zonedNow = getZonedParts(new Date(), tz);
  const isToday = reviewDate === zonedNow.date;
  const endHourCap = isToday ? Math.min(activeEnd, zonedNow.hour) : activeEnd;
  const activeSpanMinutes = Math.max(0, (endHourCap - activeStart) * 60);
  const expectedSlots =
    prefs && (!prefs.enabled || prefs.paused)
      ? 0
      : Math.floor(activeSpanMinutes / intervalMins);
  const checkInsMissed = Math.max(0, expectedSlots - reportedCheckIns.length);

  const completedCheckInsList = reportedCheckIns
    .sort((a, b) => a.windowStart.localeCompare(b.windowStart))
    .map((c) => ({
      id: c.id,
      windowStart: c.windowStart,
      windowEnd: c.windowEnd,
      category: c.category,
      activityPerformed: c.activityPerformed || c.summary,
      workCompleted: c.workCompleted,
      actualMinutes: c.actualMinutes,
      accountabilityStatus: c.accountabilityStatus,
      evidenceType: c.evidenceType,
      evidenceUrl: c.evidenceUrl,
      noEvidenceReason: c.noEvidenceReason,
    }));

  const unansweredOrSnoozedList = normalizedCheckIns
    .filter((c) => c.accountabilityStatus === 'Awaiting response' || c.accountabilityStatus === 'Snoozed' || c.accountabilityStatus === 'On hold')
    .sort((a, b) => a.windowStart.localeCompare(b.windowStart))
    .map((c) => ({
      id: c.id,
      checkInDate: c.checkInDate,
      windowStart: c.windowStart,
      windowEnd: c.windowEnd,
      accountabilityStatus: c.accountabilityStatus,
      snoozeCount: c.snoozeCount,
      holdReason: c.holdReason,
      rescheduledFor: c.rescheduledFor,
    }));

  const verifiedAccomplishments: { id: string; kind: string; title: string; date: string; evidenceUrl: string; evidenceType: string }[] = [];
  const unverifiedAccomplishments: { id: string; kind: string; title: string; date: string; status: string; reason: string }[] = [];

  for (const c of verifiedCheckIns) {
    verifiedAccomplishments.push({
      id: c.id,
      kind: 'Check-In',
      title: c.activityPerformed || c.summary || `${c.windowStart}–${c.windowEnd}`,
      date: c.checkInDate,
      evidenceUrl: c.evidenceUrl,
      evidenceType: c.evidenceType,
    });
  }
  for (const c of unverifiedReportedCheckIns) {
    unverifiedAccomplishments.push({
      id: c.id,
      kind: 'Check-In',
      title: c.activityPerformed || c.summary || `${c.windowStart}–${c.windowEnd}`,
      date: c.checkInDate,
      status: c.accountabilityStatus,
      reason: c.noEvidenceReason || (c.evidenceUrl ? 'Awaiting verification' : 'Evidence not attached'),
    });
  }
  for (const a of dayActivities) {
    if (a.evidenceStatus === 'Verified') {
      verifiedAccomplishments.push({
        id: a.id,
        kind: 'Activity',
        title: a.title,
        date: a.activityDate,
        evidenceUrl: '',
        evidenceType: a.category,
      });
    } else if (a.status === 'Completed') {
      unverifiedAccomplishments.push({
        id: a.id,
        kind: 'Activity',
        title: a.title,
        date: a.activityDate,
        status: a.evidenceStatus,
        reason: a.isSelfReported ? 'Self-reported without verified evidence' : 'Pending evidence verification',
      });
    }
  }
  for (const ach of allAchievements.filter((x) => x.achievedDate === reviewDate)) {
    if (ach.evidenceStatus === 'Verified' && ach.evidenceUrl) {
      verifiedAccomplishments.push({
        id: ach.id,
        kind: ach.type || 'Achievement',
        title: ach.title,
        date: ach.achievedDate,
        evidenceUrl: ach.evidenceUrl,
        evidenceType: ach.type || 'Certificate',
      });
    } else {
      unverifiedAccomplishments.push({
        id: ach.id,
        kind: ach.type || 'Achievement',
        title: ach.title,
        date: ach.achievedDate,
        status: ach.evidenceStatus || 'Not Attached',
        reason: ach.evidenceUrl ? 'Awaiting verification' : 'Evidence not attached',
      });
    }
  }

  const unfinishedTasks: { id: string; kind: string; title: string; dueDate: string; status: string }[] = [];
  for (const a of allActivities) {
    if (a.status !== 'Completed') {
      unfinishedTasks.push({ id: a.id, kind: 'Activity', title: a.title, dueDate: a.activityDate, status: a.status });
    }
  }
  const goalMap = new Map(allGoals.map((g) => [g.id, g.title]));
  for (const m of allGoalMilestones) {
    if (!m.isCompleted && m.dueDate && m.dueDate <= reviewDate) {
      unfinishedTasks.push({
        id: m.id,
        kind: 'Goal Milestone',
        title: `${m.title}${goalMap.get(m.goalId) ? ` (${goalMap.get(m.goalId)})` : ''}`,
        dueDate: m.dueDate,
        status: m.dueDate < reviewDate ? 'Overdue' : 'Due today',
      });
    }
  }
  const projectMap = new Map(allProjects.map((p) => [p.id, p.title]));
  for (const m of allProjectMilestones) {
    if (!m.isCompleted && m.dueDate && m.dueDate <= reviewDate) {
      unfinishedTasks.push({
        id: m.id,
        kind: 'Project Milestone',
        title: `${m.title}${projectMap.get(m.projectId) ? ` (${projectMap.get(m.projectId)})` : ''}`,
        dueDate: m.dueDate,
        status: m.dueDate < reviewDate ? 'Overdue' : 'Due today',
      });
    }
  }

  const evidenceLinkedSet = new Set(allEvidence.map((e) => `${e.entityType}:${e.entityId ?? ''}`));
  const missingEvidence: { id: string; kind: string; title: string; date: string; status: string }[] = [];
  for (const c of evidenceRequiredCheckIns) {
    missingEvidence.push({
      id: c.id,
      kind: `Check-In ${c.windowStart}–${c.windowEnd}`,
      title: c.activityPerformed || c.summary || 'Hourly check-in',
      date: c.checkInDate,
      status: c.accountabilityStatus,
    });
  }
  for (const ach of allAchievements) {
    const hasLink = Boolean(ach.evidenceUrl) || evidenceLinkedSet.has(`achievement:${ach.id}`);
    if (!hasLink || ach.evidenceStatus === 'Not Attached' || ach.evidenceStatus === 'Needs Review') {
      missingEvidence.push({
        id: ach.id,
        kind: ach.type || 'Achievement',
        title: ach.title,
        date: ach.achievedDate,
        status: hasLink ? ach.evidenceStatus : 'Not Attached',
      });
    }
  }
  for (const a of dayActivities) {
    if (!a.isSelfReported && a.evidenceStatus === 'Not Attached') {
      missingEvidence.push({
        id: a.id,
        kind: 'Activity',
        title: a.title,
        date: a.activityDate,
        status: a.evidenceStatus,
      });
    }
  }

  const learningWork = dayStudy.map((s) => ({
    id: s.id,
    topic: s.topicCovered,
    durationMinutes: s.durationMinutes,
    takeaways: s.keyTakeaways,
  }));

  const projectWork = dayActivities
    .filter((a) => ['Coding', 'Project', 'DSA', 'Research'].includes(a.category))
    .map((a) => ({
      id: a.id,
      title: a.title,
      category: a.category,
      durationMinutes: a.durationMinutes,
      status: a.status,
      evidenceStatus: a.evidenceStatus,
    }));

  const learnedAuto = dayStudy.map((s) => `- ${s.topicCovered}${s.keyTakeaways ? `: ${s.keyTakeaways}` : ''}`);
  const builtAuto = projectWork.map(
    (a) => `- ${a.title} (${a.durationMinutes} min${a.status !== 'Completed' ? `, ${a.status}` : ''})`,
  );
  const completedAuto = dayActivities
    .filter((a) => a.status === 'Completed')
    .map((a) => `- ${a.title}${a.accomplishments ? ` — ${a.accomplishments}` : ''}`);
  const struggledAuto = dayActivities
    .filter((a) => a.challenges.trim())
    .map((a) => `- ${a.challenges.trim()}`);
  const nextAuto = dayActivities
    .filter((a) => a.nextActions.trim())
    .map((a) => `- ${a.nextActions.trim()}`);

  return {
    snapshot: {
      actualMinutesTotal,
      estimatedMinutesTotal,
      activitiesCount: dayActivities.length,
      studySessionsCount: dayStudy.length,
      commSessionsCount: dayComm.length,
      checkInsCompleted: reportedCheckIns.length,
      checkInsMissed,
      checkInsPending: unansweredOrSnoozedList.length + evidenceRequiredCheckIns.length,
      checkInsSnoozedOrHold: snoozedOrHoldCheckIns.length,
      checkInsEvidenceSubmitted: evidenceSubmittedCheckIns.length,
      checkInsEvidenceRequired: evidenceRequiredCheckIns.length,
      checkInsVerified: verifiedCheckIns.length,
      checkInsUnverified: unverifiedAccomplishments.length,
      completedCheckInsList,
      unansweredOrSnoozedList,
      verifiedAccomplishments,
      unverifiedAccomplishments,
      learningWork,
      projectWork,
      unfinishedTasks,
      missingEvidence,
    },
    drafts: {
      learnedText: learnedAuto.join('\n'),
      builtText: builtAuto.join('\n'),
      completedText: completedAuto.join('\n'),
      struggledText: struggledAuto.join('\n'),
      nextPlanText: nextAuto.join('\n'),
    },
  };
}

// ---------- Batch Offline Sync ----------

monitoringRouter.post('/sync/batch', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = syncBatchMutationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sync batch payload.', issues: parsed.error.flatten() });
      return;
    }

    const results: Array<{
      clientMutationId: string;
      status: 'applied' | 'duplicate' | 'conflict' | 'failed';
      entityId?: string;
      error?: string;
      serverRecord?: Record<string, unknown>;
    }> = [];

    for (const m of parsed.data.mutations) {
      const scopedMutId = `${userId}:${m.clientMutationId}`;

      // 1. Idempotency check
      const existingMut = await db
        .select()
        .from(syncMutations)
        .where(eq(syncMutations.clientMutationId, scopedMutId));
      if (existingMut.length > 0) {
        results.push({
          clientMutationId: m.clientMutationId,
          status: 'duplicate',
          entityId: existingMut[0].entityId || undefined,
        });
        continue;
      }

      try {
        let appliedEntityId = m.entityId || '';

        if (m.entityType === 'activity') {
          if (m.method === 'POST') {
            const v = activitySchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid activity payload');
            const scopedDraftId = `${userId}:${m.clientMutationId}`;
            const { clientDraftId: _c, baseUpdatedAt: _b, ...cleanAct } = v.data;
            const [created] = await db
              .insert(activities)
              .values({ userId, ...cleanAct, clientDraftId: scopedDraftId })
              .onConflictDoNothing({ target: activities.clientDraftId })
              .returning();
            if (created) {
              appliedEntityId = created.id;
            } else {
              const [existingAct] = await db
                .select({ id: activities.id })
                .from(activities)
                .where(and(eq(activities.userId, userId), eq(activities.clientDraftId, scopedDraftId)))
                .limit(1);
              appliedEntityId = existingAct?.id || '';
              if (appliedEntityId) {
                results.push({
                  clientMutationId: m.clientMutationId,
                  status: 'duplicate',
                  entityId: appliedEntityId,
                });
                continue;
              }
            }
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = activitySchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid activity update');
            const [current] = await db
              .select()
              .from(activities)
              .where(and(eq(activities.id, m.entityId), eq(activities.userId, userId)));
            if (!current) throw new Error('Activity not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            const { clientDraftId: _c, baseUpdatedAt: _b, ...patch } = v.data;
            await db
              .update(activities)
              .set({ ...patch, updatedAt: new Date() })
              .where(and(eq(activities.id, m.entityId), eq(activities.userId, userId)));
            appliedEntityId = m.entityId;
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(activities).where(and(eq(activities.id, m.entityId), eq(activities.userId, userId)));
          }
        } else if (m.entityType === 'learning_session') {
          if (m.method === 'POST') {
            const v = learningSessionSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid study session payload');
            if (v.data.learningRecordId) {
              const [owned] = await db
                .select({ id: learningRecords.id })
                .from(learningRecords)
                .where(and(eq(learningRecords.id, v.data.learningRecordId), eq(learningRecords.userId, userId)));
              if (!owned) throw new Error('Referenced learning record not found');
            }
            const [created] = await db.insert(learningSessions).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          }
        } else if (m.entityType === 'learning') {
          if (m.method === 'POST') {
            const v = learningRecordSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid learning record payload');
            const { skillIds: _s, ...data } = v.data;
            const [created] = await db.insert(learningRecords).values({ userId, ...data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = learningRecordSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid learning update');
            const [current] = await db
              .select()
              .from(learningRecords)
              .where(and(eq(learningRecords.id, m.entityId), eq(learningRecords.userId, userId)));
            if (!current) throw new Error('Learning record not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            const { skillIds: _s, ...data } = v.data;
            await db
              .update(learningRecords)
              .set({ ...data, updatedAt: new Date() })
              .where(and(eq(learningRecords.id, m.entityId), eq(learningRecords.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(learningRecords).where(and(eq(learningRecords.id, m.entityId), eq(learningRecords.userId, userId)));
          }
        } else if (m.entityType === 'achievement') {
          if (m.method === 'POST') {
            const v = achievementSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid achievement payload');
            const { baseUpdatedAt: _b, ...data } = v.data;
            const evStatus = data.evidenceStatus || (data.evidenceUrl ? 'Pending Verification' : 'Not Attached');
            const [created] = await db
              .insert(achievements)
              .values({ userId, ...data, evidenceStatus: evStatus })
              .returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = achievementSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid achievement update');
            const [current] = await db
              .select()
              .from(achievements)
              .where(and(eq(achievements.id, m.entityId), eq(achievements.userId, userId)));
            if (!current) throw new Error('Achievement not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            const { baseUpdatedAt: _b, ...data } = v.data;
            await db
              .update(achievements)
              .set({ ...data, updatedAt: new Date() })
              .where(and(eq(achievements.id, m.entityId), eq(achievements.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(achievements).where(and(eq(achievements.id, m.entityId), eq(achievements.userId, userId)));
          }
        } else if (m.entityType === 'communication') {
          if (m.method === 'POST') {
            const v = communicationSessionSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid communication payload');
            const [created] = await db.insert(communicationSessions).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = communicationSessionSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid communication update');
            await db
              .update(communicationSessions)
              .set(v.data)
              .where(and(eq(communicationSessions.id, m.entityId), eq(communicationSessions.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db
              .delete(communicationSessions)
              .where(and(eq(communicationSessions.id, m.entityId), eq(communicationSessions.userId, userId)));
          }
        } else if (m.entityType === 'project') {
          if (m.method === 'POST') {
            const v = projectSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid project payload');
            const { skillIds: _s, ...data } = v.data;
            const [created] = await db.insert(projects).values({ userId, ...data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = projectSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid project update');
            const [current] = await db
              .select()
              .from(projects)
              .where(and(eq(projects.id, m.entityId), eq(projects.userId, userId)));
            if (!current) throw new Error('Project not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            const { skillIds: _s, ...data } = v.data;
            await db
              .update(projects)
              .set({ ...data, updatedAt: new Date() })
              .where(and(eq(projects.id, m.entityId), eq(projects.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(projects).where(and(eq(projects.id, m.entityId), eq(projects.userId, userId)));
          }
        } else if (m.entityType === 'goal') {
          if (m.method === 'POST') {
            const v = goalSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid goal payload');
            const [created] = await db.insert(careerGoals).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = goalSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid goal update');
            const [current] = await db
              .select()
              .from(careerGoals)
              .where(and(eq(careerGoals.id, m.entityId), eq(careerGoals.userId, userId)));
            if (!current) throw new Error('Goal not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            await db
              .update(careerGoals)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(careerGoals.id, m.entityId), eq(careerGoals.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(careerGoals).where(and(eq(careerGoals.id, m.entityId), eq(careerGoals.userId, userId)));
          }
        } else if (m.entityType === 'skill') {
          if (m.method === 'POST') {
            const v = skillSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid skill payload');
            const [created] = await db.insert(skills).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = skillSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid skill update');
            await db
              .update(skills)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(skills.id, m.entityId), eq(skills.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(skills).where(and(eq(skills.id, m.entityId), eq(skills.userId, userId)));
          }
        } else if (m.entityType === 'contact') {
          if (m.method === 'POST') {
            const v = contactSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid contact payload');
            const [created] = await db.insert(contacts).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = contactSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid contact update');
            await db
              .update(contacts)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(contacts.id, m.entityId), eq(contacts.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(contacts).where(and(eq(contacts.id, m.entityId), eq(contacts.userId, userId)));
          }
        } else if (m.entityType === 'opportunity') {
          if (m.method === 'POST') {
            const v = opportunitySchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid opportunity payload');
            const [created] = await db.insert(opportunities).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = opportunitySchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid opportunity update');
            await db
              .update(opportunities)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(opportunities.id, m.entityId), eq(opportunities.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(opportunities).where(and(eq(opportunities.id, m.entityId), eq(opportunities.userId, userId)));
          }
        } else if (m.entityType === 'knowledge') {
          if (m.method === 'POST') {
            const v = knowledgeItemSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid knowledge payload');
            const [created] = await db.insert(knowledgeItems).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = knowledgeItemSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid knowledge update');
            await db
              .update(knowledgeItems)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(knowledgeItems.id, m.entityId), eq(knowledgeItems.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(knowledgeItems).where(and(eq(knowledgeItems.id, m.entityId), eq(knowledgeItems.userId, userId)));
          }
        } else if (m.entityType === 'resume') {
          if (m.method === 'POST') {
            const v = resumeVersionSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid resume payload');
            const [created] = await db.insert(resumeVersions).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = resumeVersionSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid resume update');
            await db
              .update(resumeVersions)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(resumeVersions.id, m.entityId), eq(resumeVersions.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(resumeVersions).where(and(eq(resumeVersions.id, m.entityId), eq(resumeVersions.userId, userId)));
          }
        } else if (m.entityType === 'evidence') {
          if (m.method === 'POST') {
            const v = evidenceItemSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid evidence payload');
            const { baseUpdatedAt: _b, ...data } = v.data;
            const historyJson = [{ at: new Date().toISOString(), action: 'Created', toStatus: data.status }];
            const [created] = await db
              .insert(evidenceItems)
              .values({ userId, ...data, historyJson })
              .returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = evidenceItemSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid evidence update');
            const [current] = await db
              .select()
              .from(evidenceItems)
              .where(and(eq(evidenceItems.id, m.entityId), eq(evidenceItems.userId, userId)));
            if (!current) throw new Error('Evidence not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            const { baseUpdatedAt: _b, ...data } = v.data;
            const prevHistory = Array.isArray(current.historyJson) ? current.historyJson : [];
            const nextHistory = [
              ...prevHistory,
              {
                at: new Date().toISOString(),
                action: 'Updated',
                fromStatus: current.status,
                toStatus: data.status || current.status,
              },
            ];
            await db
              .update(evidenceItems)
              .set({ ...data, historyJson: nextHistory, updatedAt: new Date() })
              .where(and(eq(evidenceItems.id, m.entityId), eq(evidenceItems.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(evidenceItems).where(and(eq(evidenceItems.id, m.entityId), eq(evidenceItems.userId, userId)));
          }
        } else if (m.entityType === 'check_in' && m.method === 'POST') {
          const v = hourlyCheckInSchema.safeParse(m.payload);
          if (!v.success) throw new Error('Invalid check-in payload');
          const { alsoLogActivity, snoozeMinutes, baseUpdatedAt: _b, ...rawData } = v.data;
          const refs = await verifyOwnedRefs(userId, rawData);
          const data = { ...rawData, ...refs };
          const activityText = data.activityPerformed || data.summary;
          const hasEv = Boolean(data.evidenceUrl.trim() || data.evidenceId);
          const targetStatus: AccountabilityStatus =
            data.status === 'snoozed'
              ? 'Snoozed'
              : data.status === 'hold'
              ? 'On hold'
              : data.status === 'awaiting'
              ? 'Awaiting response'
              : hasEv
              ? 'Evidence submitted'
              : 'Evidence required';

          const [existing] = await db
            .select()
            .from(hourlyCheckIns)
            .where(
              and(
                eq(hourlyCheckIns.userId, userId),
                eq(hourlyCheckIns.checkInDate, data.checkInDate),
                eq(hourlyCheckIns.windowStart, data.windowStart),
              ),
            );

          if (existing) {
            const prevHistory = parseHistory(existing.historyJson);
            const nextHistory: CheckInHistoryEntry[] = [
              ...prevHistory,
              {
                at: new Date().toISOString(),
                action:
                  targetStatus === 'Snoozed'
                    ? 'Snoozed (offline sync)'
                    : targetStatus === 'On hold'
                    ? 'Placed on hold (offline sync)'
                    : 'Reported (offline sync)',
                fromStatus: existing.accountabilityStatus,
                toStatus: targetStatus,
                snoozeMinutes: snoozeMinutes ?? undefined,
                note: data.holdReason || data.noEvidenceReason || undefined,
              },
            ];
            const [updated] = await db
              .update(hourlyCheckIns)
              .set({
                status: data.status,
                accountabilityStatus: targetStatus,
                category: data.category,
                summary: activityText || existing.summary,
                activityPerformed: activityText || existing.activityPerformed,
                workCompleted: data.workCompleted || existing.workCompleted,
                actualMinutes: data.actualMinutes || existing.actualMinutes,
                estimatedMinutes: data.estimatedMinutes ?? existing.estimatedMinutes,
                linkedSkillId: data.linkedSkillId !== undefined ? data.linkedSkillId : existing.linkedSkillId,
                linkedProjectId: data.linkedProjectId !== undefined ? data.linkedProjectId : existing.linkedProjectId,
                linkedGoalId: data.linkedGoalId !== undefined ? data.linkedGoalId : existing.linkedGoalId,
                linkedTrackSlug: data.linkedTrackSlug !== undefined ? (data.linkedTrackSlug ?? '') : existing.linkedTrackSlug,
                linkedTopicSlug: data.linkedTopicSlug !== undefined ? (data.linkedTopicSlug ?? '') : existing.linkedTopicSlug,
                evidenceType: data.evidenceType || existing.evidenceType,
                evidenceUrl: data.evidenceUrl || existing.evidenceUrl,
                evidenceId: data.evidenceId !== undefined ? data.evidenceId : existing.evidenceId,
                noEvidenceReason: data.noEvidenceReason || existing.noEvidenceReason,
                completionStatus: data.completionStatus || existing.completionStatus,
                snoozeCount: targetStatus === 'Snoozed' ? existing.snoozeCount + 1 : existing.snoozeCount,
                holdReason: data.holdReason || existing.holdReason,
                rescheduledFor: data.rescheduledFor ?? data.snoozedUntil ?? existing.rescheduledFor,
                snoozedUntil: data.snoozedUntil ?? existing.snoozedUntil,
                isSelfReported: data.isSelfReported,
                historyJson: nextHistory,
                updatedAt: new Date(),
              })
              .where(and(eq(hourlyCheckIns.id, existing.id), eq(hourlyCheckIns.userId, userId)))
              .returning();
            appliedEntityId = updated?.id || existing.id;
          } else {
            const initHistory: CheckInHistoryEntry[] = [
              {
                at: new Date().toISOString(),
                action:
                  targetStatus === 'Snoozed'
                    ? 'Snoozed'
                    : targetStatus === 'On hold'
                    ? 'Placed on hold'
                    : 'Submitted report',
                toStatus: targetStatus,
                snoozeMinutes: snoozeMinutes ?? undefined,
              },
            ];
            const [created] = await db
              .insert(hourlyCheckIns)
              .values({
                userId,
                checkInDate: data.checkInDate,
                windowStart: data.windowStart,
                windowEnd: data.windowEnd,
                status: data.status,
                accountabilityStatus: targetStatus,
                category: data.category,
                summary: activityText,
                activityPerformed: activityText,
                workCompleted: data.workCompleted,
                actualMinutes: data.actualMinutes,
                estimatedMinutes: data.estimatedMinutes ?? null,
                linkedSkillId: data.linkedSkillId ?? null,
                linkedProjectId: data.linkedProjectId ?? null,
                linkedGoalId: data.linkedGoalId ?? null,
                linkedTrackSlug: data.linkedTrackSlug ?? '',
                linkedTopicSlug: data.linkedTopicSlug ?? '',
                evidenceType: data.evidenceType,
                evidenceUrl: data.evidenceUrl,
                evidenceId: data.evidenceId ?? null,
                noEvidenceReason: data.noEvidenceReason,
                completionStatus: data.completionStatus,
                snoozeCount: targetStatus === 'Snoozed' ? 1 : 0,
                holdReason: data.holdReason,
                rescheduledFor: data.rescheduledFor ?? data.snoozedUntil ?? null,
                historyJson: initHistory,
                isSelfReported: data.isSelfReported,
                snoozedUntil: data.snoozedUntil ?? null,
                clientMutationId: scopedMutId,
              })
              .onConflictDoNothing({ target: hourlyCheckIns.clientMutationId })
              .returning();
            appliedEntityId = created?.id || '';
          }

          if (alsoLogActivity && appliedEntityId && data.status === 'completed' && data.actualMinutes > 0 && activityText.trim()) {
            const mappedCategory = data.category === 'Projects' ? 'Project' : data.category;
            await db
              .insert(activities)
              .values({
                userId,
                activityDate: data.checkInDate,
                title: activityText.slice(0, 180),
                category: mappedCategory,
                durationMinutes: Math.max(1, data.actualMinutes),
                estimatedMinutes: data.estimatedMinutes ?? null,
                status: data.completionStatus === 'Completed' ? 'Completed' : 'In Progress',
                evidenceStatus: hasEv ? 'Pending Verification' : data.isSelfReported ? 'Self-Reported' : 'Not Attached',
                isSelfReported: !hasEv,
                clientDraftId: `${scopedMutId}:act`,
              })
              .onConflictDoNothing({ target: activities.clientDraftId });
          }
        } else if (m.entityType === 'check_in' && m.method === 'PATCH' && m.entityId) {
          const v = hourlyCheckInUpdateSchema.safeParse(m.payload);
          if (!v.success) throw new Error('Invalid check-in update');
          const [current] = await db
            .select()
            .from(hourlyCheckIns)
            .where(and(eq(hourlyCheckIns.id, m.entityId), eq(hourlyCheckIns.userId, userId)));
          if (!current) throw new Error('Check-in not found');
          if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
            results.push({
              clientMutationId: m.clientMutationId,
              status: 'conflict',
              entityId: current.id,
              serverRecord: current as unknown as Record<string, unknown>,
            });
            continue;
          }
          const uploadedSet = await getUploadedCheckInIdSet(userId);
          const mergedUrl = v.data.evidenceUrl ?? current.evidenceUrl;
          const mergedEvId = v.data.evidenceId !== undefined ? v.data.evidenceId : current.evidenceId;
          const hasEv = hasRealEvidenceForCheckIn(
            { id: current.id, evidenceUrl: mergedUrl, evidenceId: mergedEvId },
            uploadedSet,
          );
          if ((v.data.action === 'verify' || v.data.accountabilityStatus === 'Verified') && !hasEv) {
            throw new Error('Cannot mark check-in Verified without supporting evidence.');
          }
          const nextStatus: AccountabilityStatus =
            v.data.action === 'snooze'
              ? 'Snoozed'
              : v.data.action === 'hold'
              ? 'On hold'
              : v.data.action === 'verify'
              ? 'Verified'
              : v.data.action === 'needs_correction'
              ? 'Needs correction'
              : v.data.action === 'mark_under_review'
              ? 'Under review'
              : v.data.accountabilityStatus
              ? v.data.accountabilityStatus
              : hasEv
              ? 'Evidence submitted'
              : 'Evidence required';
          const prevHistory = parseHistory(current.historyJson);
          const nextHistory: CheckInHistoryEntry[] = [
            ...prevHistory,
            {
              at: new Date().toISOString(),
              action: v.data.action || 'Updated (offline sync)',
              fromStatus: current.accountabilityStatus,
              toStatus: nextStatus,
              snoozeMinutes: v.data.snoozeMinutes,
              note: v.data.note || v.data.holdReason || undefined,
            },
          ];
          await db
            .update(hourlyCheckIns)
            .set({
              accountabilityStatus: nextStatus,
              category: v.data.category ?? current.category,
              summary: v.data.activityPerformed ?? v.data.summary ?? current.summary,
              activityPerformed: v.data.activityPerformed ?? current.activityPerformed,
              workCompleted: v.data.workCompleted ?? current.workCompleted,
              actualMinutes: v.data.actualMinutes ?? current.actualMinutes,
              estimatedMinutes: v.data.estimatedMinutes !== undefined ? v.data.estimatedMinutes : current.estimatedMinutes,
              evidenceType: v.data.evidenceType ?? current.evidenceType,
              evidenceUrl: mergedUrl,
              evidenceId: mergedEvId,
              noEvidenceReason: v.data.noEvidenceReason ?? current.noEvidenceReason,
              completionStatus: v.data.completionStatus ?? current.completionStatus,
              snoozeCount: nextStatus === 'Snoozed' ? current.snoozeCount + 1 : current.snoozeCount,
              holdReason: v.data.holdReason ?? current.holdReason,
              rescheduledFor: v.data.rescheduledFor !== undefined ? v.data.rescheduledFor : current.rescheduledFor,
              snoozedUntil: v.data.snoozedUntil !== undefined ? v.data.snoozedUntil : current.snoozedUntil,
              historyJson: nextHistory,
              updatedAt: new Date(),
            })
            .where(and(eq(hourlyCheckIns.id, current.id), eq(hourlyCheckIns.userId, userId)));
          appliedEntityId = current.id;
        } else if (m.entityType === 'daily_review' && (m.method === 'POST' || m.method === 'PATCH')) {
          const v = dailyReviewSchema.safeParse(m.payload);
          if (!v.success) throw new Error('Invalid daily review payload');
          const { snapshot } = await computeDailySnapshot(userId, v.data.reviewDate);
          const markdown = v.data.reportMarkdown || buildDailyReportMarkdown(v.data.reviewDate, v.data, snapshot);
          await db
            .insert(dailyReviews)
            .values({
              userId,
              reviewDate: v.data.reviewDate,
              learnedText: v.data.learnedText,
              builtText: v.data.builtText,
              completedText: v.data.completedText,
              struggledText: v.data.struggledText,
              nextPlanText: v.data.nextPlanText,
              reportMarkdown: markdown,
              status: v.data.status || 'draft',
              snapshotJson: snapshot,
              finalizedAt: v.data.status === 'finalized' ? new Date() : null,
            })
            .onConflictDoUpdate({
              target: [dailyReviews.userId, dailyReviews.reviewDate],
              set: {
                learnedText: v.data.learnedText,
                builtText: v.data.builtText,
                completedText: v.data.completedText,
                struggledText: v.data.struggledText,
                nextPlanText: v.data.nextPlanText,
                reportMarkdown: markdown,
                status: v.data.status || 'draft',
                snapshotJson: snapshot,
                finalizedAt: v.data.status === 'finalized' ? new Date() : null,
                updatedAt: new Date(),
              },
            });
        } else if (m.entityType === 'accountability_report' && (m.method === 'POST' || m.method === 'PATCH')) {
          const v = accountabilityReportSchema.safeParse(m.payload);
          if (!v.success) throw new Error('Invalid accountability report payload');
          const [saved] = await db
            .insert(accountabilityReports)
            .values({
              userId,
              periodType: v.data.periodType,
              periodKey: v.data.periodKey,
              rangeStart: v.data.rangeStart,
              rangeEnd: v.data.rangeEnd,
              reflectionWins: v.data.reflectionWins,
              reflectionGaps: v.data.reflectionGaps,
              nextFocus: v.data.nextFocus,
              reportMarkdown: v.data.reportMarkdown,
              snapshotJson: v.data.snapshotJson,
              clientMutationId: scopedMutId,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [accountabilityReports.userId, accountabilityReports.periodType, accountabilityReports.periodKey],
              set: {
                rangeStart: v.data.rangeStart,
                rangeEnd: v.data.rangeEnd,
                reflectionWins: v.data.reflectionWins,
                reflectionGaps: v.data.reflectionGaps,
                nextFocus: v.data.nextFocus,
                reportMarkdown: v.data.reportMarkdown,
                snapshotJson: v.data.snapshotJson,
                updatedAt: new Date(),
              },
            })
            .returning({ id: accountabilityReports.id });
          appliedEntityId = saved?.id || '';
        }

        await db
          .insert(syncMutations)
          .values({
            userId,
            clientMutationId: scopedMutId,
            entityType: m.entityType,
            entityId: appliedEntityId,
            method: m.method,
            responseStatus: 200,
          })
          .onConflictDoNothing({ target: syncMutations.clientMutationId });

        results.push({ clientMutationId: m.clientMutationId, status: 'applied', entityId: appliedEntityId || undefined });
      } catch (err) {
        results.push({
          clientMutationId: m.clientMutationId,
          status: 'failed',
          error: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }

    res.json({ results });
  } catch (error) {
    handleError(res, error, 'Batch sync failed.');
  }
});

// ---------- Hourly Reminders & Check-Ins ----------

monitoringRouter.get('/reminders/preferences', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [existing] = await db
      .select()
      .from(reminderPreferences)
      .where(eq(reminderPreferences.userId, userId));
    if (existing) {
      res.json({ preferences: existing });
      return;
    }
    const [created] = await db
      .insert(reminderPreferences)
      .values({ userId })
      .onConflictDoNothing({ target: reminderPreferences.userId })
      .returning();
    if (created) {
      res.json({ preferences: created });
      return;
    }
    const [fallback] = await db
      .select()
      .from(reminderPreferences)
      .where(eq(reminderPreferences.userId, userId));
    res.json({ preferences: fallback });
  } catch (error) {
    handleError(res, error, 'Failed to load reminder preferences.');
  }
});

monitoringRouter.patch('/reminders/preferences', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = reminderPreferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reminder preferences.', issues: parsed.error.flatten() });
      return;
    }
    if (parsed.data.timezone && !isValidTimeZone(parsed.data.timezone)) {
      res.status(400).json({ error: 'Invalid timezone identifier.' });
      return;
    }
    const [updated] = await db
      .insert(reminderPreferences)
      .values({ userId, ...parsed.data, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: reminderPreferences.userId,
        set: { ...parsed.data, updatedAt: new Date() },
      })
      .returning();
    await recordAudit(userId, 'UPDATE', 'reminder_preferences', userId);
    res.json({ preferences: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update reminder preferences.');
  }
});

monitoringRouter.get('/reminders/check-ins', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const dateParam = typeof req.query.date === 'string' && req.query.date.length >= 8 ? req.query.date : null;
    const statusParam = typeof req.query.status === 'string' ? req.query.status : null;
    const uploadedSet = await getUploadedCheckInIdSet(userId);

    const rows = dateParam
      ? await db
          .select()
          .from(hourlyCheckIns)
          .where(and(eq(hourlyCheckIns.userId, userId), eq(hourlyCheckIns.checkInDate, dateParam)))
          .orderBy(desc(hourlyCheckIns.windowStart), desc(hourlyCheckIns.createdAt))
      : await db
          .select()
          .from(hourlyCheckIns)
          .where(eq(hourlyCheckIns.userId, userId))
          .orderBy(desc(hourlyCheckIns.checkInDate), desc(hourlyCheckIns.windowStart))
          .limit(200);

    let items = rows.map((r) => formatCheckInResponse(r, uploadedSet));
    if (statusParam === 'pending') {
      items = items.filter((c) => PENDING_ACCOUNTABILITY_STATUSES.has(c.accountabilityStatus));
    } else if (statusParam && ALL_ACCOUNTABILITY_STATUSES.includes(statusParam as AccountabilityStatus)) {
      items = items.filter((c) => c.accountabilityStatus === statusParam);
    }

    res.json({ items });
  } catch (error) {
    handleError(res, error, 'Failed to load check-ins.');
  }
});

monitoringRouter.post('/reminders/check-ins', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = hourlyCheckInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid check-in entry.', issues: parsed.error.flatten() });
      return;
    }
    const { alsoLogActivity, clientMutationId, snoozeMinutes, baseUpdatedAt: _b, ...rawData } = parsed.data;
    const scopedId = clientMutationId ? `${userId}:${clientMutationId}` : null;
    const refs = await verifyOwnedRefs(userId, rawData);
    const data = { ...rawData, ...refs };
    const uploadedSet = await getUploadedCheckInIdSet(userId);

    const activityText = (data.activityPerformed || data.summary).trim();

    // Never allow client to force Verified on POST without real evidence + explicit verification step
    if (data.accountabilityStatus === 'Verified') {
      res.status(400).json({
        error: 'Check-ins cannot be created directly as Verified. Submit evidence first, then verify.',
      });
      return;
    }

    // Check if a record for this (user, date, windowStart) already exists (preserve original!)
    const [existing] = await db
      .select()
      .from(hourlyCheckIns)
      .where(
        and(
          eq(hourlyCheckIns.userId, userId),
          eq(hourlyCheckIns.checkInDate, data.checkInDate),
          eq(hourlyCheckIns.windowStart, data.windowStart),
        ),
      );

    // If user is submitting a report without evidence AND without explanation, enforce honest policy
    const isReportingWork = data.status === 'completed';
    const hasEvidence = Boolean(data.evidenceUrl.trim() || data.evidenceId || (existing && uploadedSet.has(existing.id)));

    if (isReportingWork && !activityText) {
      res.status(400).json({ error: 'Describe the activity performed during this hour.' });
      return;
    }

    // Auto-create linked Evidence Vault item when a URL is supplied on a check-in report
    let linkedEvidenceId = data.evidenceId ?? existing?.evidenceId ?? null;
    if (data.evidenceUrl.trim() && !linkedEvidenceId) {
      const [evCreated] = await db
        .insert(evidenceItems)
        .values({
          userId,
          title: `Check-in ${data.checkInDate} ${data.windowStart}–${data.windowEnd}: ${activityText.slice(0, 120) || 'Work proof'}`,
          entityType: 'check_in',
          entityId: existing?.id ?? null,
          evidenceType: mapEvidenceTypeToVault(data.evidenceType),
          status: 'Pending Verification',
          isSelfReported: false,
          evidenceUrl: data.evidenceUrl.trim(),
          notes: data.workCompleted || '',
          capturedDate: data.checkInDate,
          historyJson: [
            {
              at: new Date().toISOString(),
              action: 'Submitted via hourly check-in',
              toStatus: 'Pending Verification',
            },
          ],
        })
        .returning();
      linkedEvidenceId = evCreated.id;
    }

    const nextAccountabilityStatus: AccountabilityStatus =
      data.status === 'snoozed'
        ? 'Snoozed'
        : data.status === 'hold'
        ? 'On hold'
        : data.status === 'awaiting'
        ? 'Awaiting response'
        : hasEvidence || Boolean(linkedEvidenceId)
        ? 'Evidence submitted'
        : 'Evidence required';

    const nowIso = new Date().toISOString();

    let saved: typeof hourlyCheckIns.$inferSelect | undefined;
    if (existing) {
      const prevHistory = parseHistory(existing.historyJson);
      const nextHistory: CheckInHistoryEntry[] = [
        ...prevHistory,
        {
          at: nowIso,
          action:
            nextAccountabilityStatus === 'Snoozed'
              ? `Snoozed ${snoozeMinutes ?? 15} min`
              : nextAccountabilityStatus === 'On hold'
              ? 'Placed on hold'
              : hasEvidence || linkedEvidenceId
              ? 'Report & evidence submitted'
              : 'Report submitted (evidence required)',
          fromStatus: existing.accountabilityStatus,
          toStatus: nextAccountabilityStatus,
          snoozeMinutes: nextAccountabilityStatus === 'Snoozed' ? snoozeMinutes ?? 15 : undefined,
          note:
            nextAccountabilityStatus === 'On hold'
              ? data.holdReason || undefined
              : data.noEvidenceReason || undefined,
        },
      ];
      const [updated] = await db
        .update(hourlyCheckIns)
        .set({
          status: data.status === 'snoozed' ? 'snoozed' : data.status === 'hold' ? 'hold' : data.status === 'awaiting' ? 'awaiting' : 'completed',
          accountabilityStatus: nextAccountabilityStatus,
          category: data.category,
          summary: activityText || existing.summary,
          activityPerformed: activityText || existing.activityPerformed,
          workCompleted: isReportingWork ? data.workCompleted : existing.workCompleted,
          actualMinutes: isReportingWork ? data.actualMinutes : existing.actualMinutes,
          estimatedMinutes: data.estimatedMinutes ?? existing.estimatedMinutes,
          linkedSkillId: data.linkedSkillId !== undefined ? data.linkedSkillId : existing.linkedSkillId,
          linkedProjectId: data.linkedProjectId !== undefined ? data.linkedProjectId : existing.linkedProjectId,
          linkedGoalId: data.linkedGoalId !== undefined ? data.linkedGoalId : existing.linkedGoalId,
          linkedTrackSlug: data.linkedTrackSlug !== undefined ? (data.linkedTrackSlug ?? '') : existing.linkedTrackSlug,
          linkedTopicSlug: data.linkedTopicSlug !== undefined ? (data.linkedTopicSlug ?? '') : existing.linkedTopicSlug,
          evidenceType: data.evidenceType || existing.evidenceType,
          evidenceUrl: data.evidenceUrl.trim() || existing.evidenceUrl,
          evidenceId: linkedEvidenceId,
          noEvidenceReason: data.noEvidenceReason || existing.noEvidenceReason,
          completionStatus: isReportingWork ? data.completionStatus : existing.completionStatus,
          snoozeCount: nextAccountabilityStatus === 'Snoozed' ? existing.snoozeCount + 1 : existing.snoozeCount,
          holdReason: nextAccountabilityStatus === 'On hold' ? data.holdReason || existing.holdReason : existing.holdReason,
          rescheduledFor:
            nextAccountabilityStatus === 'Snoozed'
              ? data.rescheduledFor ?? data.snoozedUntil ?? existing.rescheduledFor
              : nextAccountabilityStatus === 'On hold'
              ? null
              : null,
          snoozedUntil: nextAccountabilityStatus === 'Snoozed' ? data.snoozedUntil ?? existing.snoozedUntil : null,
          isSelfReported: !(hasEvidence || linkedEvidenceId),
          historyJson: nextHistory,
          updatedAt: new Date(),
        })
        .where(and(eq(hourlyCheckIns.id, existing.id), eq(hourlyCheckIns.userId, userId)))
        .returning();
      saved = updated;
    } else {
      const initHistory: CheckInHistoryEntry[] = [
        {
          at: nowIso,
          action:
            nextAccountabilityStatus === 'Snoozed'
              ? `Snoozed ${snoozeMinutes ?? 15} min`
              : nextAccountabilityStatus === 'On hold'
              ? 'Placed on hold'
              : nextAccountabilityStatus === 'Awaiting response'
              ? 'Check-in window opened'
              : hasEvidence || linkedEvidenceId
              ? 'Report & evidence submitted'
              : 'Report submitted (evidence required)',
          toStatus: nextAccountabilityStatus,
          snoozeMinutes: nextAccountabilityStatus === 'Snoozed' ? snoozeMinutes ?? 15 : undefined,
          note:
            nextAccountabilityStatus === 'On hold'
              ? data.holdReason || undefined
              : data.noEvidenceReason || undefined,
        },
      ];
      const [created] = await db
        .insert(hourlyCheckIns)
        .values({
          userId,
          checkInDate: data.checkInDate,
          windowStart: data.windowStart,
          windowEnd: data.windowEnd,
          status: data.status === 'snoozed' ? 'snoozed' : data.status === 'hold' ? 'hold' : data.status === 'awaiting' ? 'awaiting' : 'completed',
          accountabilityStatus: nextAccountabilityStatus,
          category: data.category,
          summary: activityText,
          activityPerformed: activityText,
          workCompleted: isReportingWork ? data.workCompleted : '',
          actualMinutes: isReportingWork ? data.actualMinutes : 0,
          estimatedMinutes: data.estimatedMinutes ?? null,
          linkedSkillId: data.linkedSkillId ?? null,
          linkedProjectId: data.linkedProjectId ?? null,
          linkedGoalId: data.linkedGoalId ?? null,
          linkedTrackSlug: data.linkedTrackSlug ?? '',
          linkedTopicSlug: data.linkedTopicSlug ?? '',
          evidenceType: data.evidenceType,
          evidenceUrl: data.evidenceUrl.trim(),
          evidenceId: linkedEvidenceId,
          noEvidenceReason: data.noEvidenceReason,
          completionStatus: isReportingWork ? data.completionStatus : 'Planned',
          snoozeCount: nextAccountabilityStatus === 'Snoozed' ? 1 : 0,
          holdReason: nextAccountabilityStatus === 'On hold' ? data.holdReason : '',
          rescheduledFor: data.rescheduledFor ?? data.snoozedUntil ?? null,
          historyJson: initHistory,
          isSelfReported: !(hasEvidence || linkedEvidenceId),
          snoozedUntil: data.snoozedUntil ?? null,
          clientMutationId: scopedId,
        })
        .onConflictDoNothing({ target: hourlyCheckIns.clientMutationId })
        .returning();
      saved = created;
    }

    if (!saved) {
      res.json({ duplicate: true });
      return;
    }

    // Back-fill evidenceItems.entityId once we have the check-in UUID
    if (linkedEvidenceId && !existing) {
      await db
        .update(evidenceItems)
        .set({ entityId: saved.id, updatedAt: new Date() })
        .where(and(eq(evidenceItems.id, linkedEvidenceId), eq(evidenceItems.userId, userId)));
    }

    if (alsoLogActivity && isReportingWork && data.actualMinutes > 0 && activityText) {
      const mappedCategory = data.category === 'Projects' ? 'Project' : data.category;
      const actDraftId = `${userId}:checkin:${saved.id}`;
      await db
        .insert(activities)
        .values({
          userId,
          activityDate: data.checkInDate,
          title: activityText.slice(0, 180),
          category: mappedCategory,
          durationMinutes: Math.max(1, data.actualMinutes),
          estimatedMinutes: data.estimatedMinutes ?? null,
          status: data.completionStatus === 'Completed' ? 'Completed' : 'In Progress',
          evidenceStatus: hasEvidence || linkedEvidenceId ? 'Pending Verification' : 'Self-Reported',
          isSelfReported: !(hasEvidence || linkedEvidenceId),
          accomplishments: data.workCompleted || '',
          learningNotes: data.noEvidenceReason ? `No evidence reason: ${data.noEvidenceReason}` : '',
          clientDraftId: actDraftId,
        })
        .onConflictDoNothing({ target: activities.clientDraftId });
    }

    await recordAudit(userId, existing ? 'UPDATE' : 'CREATE', 'hourly_check_in', saved.id, {
      accountabilityStatus: nextAccountabilityStatus,
      windowStart: data.windowStart,
    });
    res.status(existing ? 200 : 201).json({ item: formatCheckInResponse(saved, uploadedSet) });
  } catch (error) {
    handleError(res, error, 'Failed to save check-in.');
  }
});

monitoringRouter.patch('/reminders/check-ins/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const checkInId = String(req.params.id);
    if (!uuidSchema.safeParse(checkInId).success) {
      res.status(400).json({ error: 'Invalid check-in ID.' });
      return;
    }
    const parsed = hourlyCheckInUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid check-in update.', issues: parsed.error.flatten() });
      return;
    }
    const [current] = await db
      .select()
      .from(hourlyCheckIns)
      .where(and(eq(hourlyCheckIns.id, checkInId), eq(hourlyCheckIns.userId, userId)));
    if (!current) {
      res.status(404).json({ error: 'Check-in not found.' });
      return;
    }

    const uploadedSet = await getUploadedCheckInIdSet(userId);
    const refs = await verifyOwnedRefs(userId, parsed.data);
    const d = { ...parsed.data, ...refs };

    const mergedEvidenceUrl = d.evidenceUrl !== undefined ? d.evidenceUrl.trim() : current.evidenceUrl;
    let mergedEvidenceId = d.evidenceId !== undefined ? d.evidenceId : current.evidenceId;
    const hasProof = hasRealEvidenceForCheckIn(
      { id: current.id, evidenceUrl: mergedEvidenceUrl, evidenceId: mergedEvidenceId },
      uploadedSet,
    );

    const wantsVerify = d.action === 'verify' || d.accountabilityStatus === 'Verified';
    if (wantsVerify && !hasProof) {
      res.status(400).json({
        error: 'Cannot mark Verified without real supporting evidence (URL, linked Evidence Vault item, or uploaded file).',
      });
      return;
    }

    // Create linked Evidence Vault record if new evidenceUrl added
    if (d.evidenceUrl && d.evidenceUrl.trim() && !mergedEvidenceId) {
      const titleBase = d.activityPerformed || current.activityPerformed || current.summary || 'Hourly check-in';
      const [evCreated] = await db
        .insert(evidenceItems)
        .values({
          userId,
          title: `Check-in ${current.checkInDate} ${current.windowStart}–${current.windowEnd}: ${titleBase.slice(0, 120)}`,
          entityType: 'check_in',
          entityId: current.id,
          evidenceType: mapEvidenceTypeToVault(d.evidenceType || current.evidenceType),
          status: wantsVerify ? 'Verified' : 'Pending Verification',
          isSelfReported: false,
          evidenceUrl: d.evidenceUrl.trim(),
          notes: d.workCompleted || current.workCompleted || '',
          capturedDate: current.checkInDate,
          historyJson: [
            {
              at: new Date().toISOString(),
              action: wantsVerify ? 'Evidence submitted & verified' : 'Evidence submitted via check-in',
              toStatus: wantsVerify ? 'Verified' : 'Pending Verification',
            },
          ],
        })
        .returning();
      mergedEvidenceId = evCreated.id;
    }

    let nextAccountabilityStatus: AccountabilityStatus = normalizeCheckInStatus(current, uploadedSet);
    let nextRawStatus = current.status;
    let nextSnoozeCount = current.snoozeCount;
    let nextSnoozedUntil = current.snoozedUntil;
    let nextRescheduledFor = current.rescheduledFor;

    if (d.action === 'snooze') {
      const mins = d.snoozeMinutes ?? 15;
      nextAccountabilityStatus = 'Snoozed';
      nextRawStatus = 'snoozed';
      nextSnoozeCount = current.snoozeCount + 1;
      const untilIso = d.snoozedUntil || d.rescheduledFor || new Date(Date.now() + mins * 60 * 1000).toISOString();
      nextSnoozedUntil = untilIso;
      nextRescheduledFor = untilIso;
    } else if (d.action === 'hold') {
      nextAccountabilityStatus = 'On hold';
      nextRawStatus = 'hold';
      nextRescheduledFor = null;
      nextSnoozedUntil = null;
    } else if (d.action === 'verify') {
      nextAccountabilityStatus = 'Verified';
      nextRawStatus = 'completed';
    } else if (d.action === 'needs_correction') {
      nextAccountabilityStatus = 'Needs correction';
      nextRawStatus = 'completed';
    } else if (d.action === 'mark_under_review') {
      nextAccountabilityStatus = 'Under review';
      nextRawStatus = 'completed';
    } else if (d.action === 'submit_evidence') {
      if (!hasProof && !mergedEvidenceId) {
        res.status(400).json({ error: 'Attach a file or provide a valid evidence URL.' });
        return;
      }
      nextAccountabilityStatus = 'Evidence submitted';
      nextRawStatus = 'completed';
    } else if (d.action === 'submit_report' || d.action === 'resume') {
      nextRawStatus = 'completed';
      nextAccountabilityStatus = hasProof || Boolean(mergedEvidenceId) ? 'Evidence submitted' : 'Evidence required';
      nextSnoozedUntil = null;
      nextRescheduledFor = null;
    } else if (d.accountabilityStatus) {
      nextAccountabilityStatus = d.accountabilityStatus;
    }

    const prevHistory = parseHistory(current.historyJson);
    const nextHistory: CheckInHistoryEntry[] = [
      ...prevHistory,
      {
        at: new Date().toISOString(),
        action:
          d.action === 'snooze'
            ? `Snoozed ${d.snoozeMinutes ?? 15} min`
            : d.action === 'hold'
            ? 'Placed on hold'
            : d.action === 'verify'
            ? 'Verified with evidence'
            : d.action === 'needs_correction'
            ? 'Marked Needs correction'
            : d.action === 'mark_under_review'
            ? 'Moved to Under review'
            : d.action === 'submit_evidence'
            ? 'Evidence attached'
            : 'Updated check-in report',
        fromStatus: current.accountabilityStatus,
        toStatus: nextAccountabilityStatus,
        snoozeMinutes: d.action === 'snooze' ? d.snoozeMinutes ?? 15 : undefined,
        note: d.note || d.holdReason || d.noEvidenceReason || undefined,
      },
    ];

    const mergedActivityText = d.activityPerformed ?? d.summary ?? current.activityPerformed ?? current.summary;
    const [updated] = await db
      .update(hourlyCheckIns)
      .set({
        status: nextRawStatus,
        accountabilityStatus: nextAccountabilityStatus,
        category: d.category ?? current.category,
        summary: mergedActivityText,
        activityPerformed: mergedActivityText,
        workCompleted: d.workCompleted ?? current.workCompleted,
        actualMinutes: d.actualMinutes ?? current.actualMinutes,
        estimatedMinutes: d.estimatedMinutes !== undefined ? d.estimatedMinutes : current.estimatedMinutes,
        linkedSkillId: d.linkedSkillId !== undefined ? d.linkedSkillId : current.linkedSkillId,
        linkedProjectId: d.linkedProjectId !== undefined ? d.linkedProjectId : current.linkedProjectId,
        linkedGoalId: d.linkedGoalId !== undefined ? d.linkedGoalId : current.linkedGoalId,
        linkedTrackSlug: d.linkedTrackSlug !== undefined ? (d.linkedTrackSlug ?? '') : current.linkedTrackSlug,
        linkedTopicSlug: d.linkedTopicSlug !== undefined ? (d.linkedTopicSlug ?? '') : current.linkedTopicSlug,
        evidenceType: d.evidenceType ?? current.evidenceType,
        evidenceUrl: mergedEvidenceUrl,
        evidenceId: mergedEvidenceId,
        noEvidenceReason: d.noEvidenceReason ?? current.noEvidenceReason,
        completionStatus: d.completionStatus ?? current.completionStatus,
        snoozeCount: nextSnoozeCount,
        holdReason: d.holdReason ?? current.holdReason,
        rescheduledFor: nextRescheduledFor,
        snoozedUntil: nextSnoozedUntil,
        isSelfReported: !(hasProof || Boolean(mergedEvidenceId)),
        historyJson: nextHistory,
        updatedAt: new Date(),
      })
      .where(and(eq(hourlyCheckIns.id, current.id), eq(hourlyCheckIns.userId, userId)))
      .returning();

    // Sync linked Evidence Vault item status when verified/correction requested
    if (mergedEvidenceId && (d.action === 'verify' || d.action === 'needs_correction')) {
      await db
        .update(evidenceItems)
        .set({
          status: d.action === 'verify' ? 'Verified' : 'Needs Review',
          updatedAt: new Date(),
        })
        .where(and(eq(evidenceItems.id, mergedEvidenceId), eq(evidenceItems.userId, userId)));
    }

    await recordAudit(userId, 'UPDATE', 'hourly_check_in', updated.id, {
      action: d.action,
      accountabilityStatus: nextAccountabilityStatus,
    });
    res.json({ item: formatCheckInResponse(updated, uploadedSet) });
  } catch (error) {
    handleError(res, error, 'Failed to update check-in.');
  }
});

// ---------- Accountability Summary Dashboard ----------

monitoringRouter.get('/accountability/summary', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const period: 'daily' | 'weekly' = req.query.period === 'daily' ? 'daily' : 'weekly';

    const [prefsRows, allCheckInsRaw, allReviews, uploadedSet] = await Promise.all([
      db.select().from(reminderPreferences).where(eq(reminderPreferences.userId, userId)),
      db.select().from(hourlyCheckIns).where(eq(hourlyCheckIns.userId, userId)),
      db.select().from(dailyReviews).where(eq(dailyReviews.userId, userId)),
      getUploadedCheckInIdSet(userId),
    ]);

    const prefs = prefsRows[0];
    const tz = safeTimeZone(prefs?.timezone);
    const zonedNow = getZonedParts(new Date(), tz);
    const targetDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : zonedNow.date;
    const isToday = targetDate === zonedNow.date;
    const intervalMins = Math.max(15, Math.min(240, prefs?.intervalMinutes ?? 60));
    const activeStart = prefs?.activeStartHour ?? 8;
    const activeEnd = prefs?.activeEndHour ?? 22;

    const allCheckIns = allCheckInsRaw.map((r) => formatCheckInResponse(r, uploadedSet));
    const targetCheckIns = allCheckIns.filter((c) => c.checkInDate === targetDate);
    const byWindowStart = new Map(targetCheckIns.map((c) => [c.windowStart, c]));

    // Build hourly timeline for targetDate across configured active hours
    const timeline: {
      windowStart: string;
      windowEnd: string;
      label: string;
      state: 'future' | 'current' | 'recorded' | 'missed';
      checkIn: ReturnType<typeof formatCheckInResponse> | null;
    }[] = [];

    const startMins = activeStart * 60;
    const endMins = activeEnd * 60;
    const nowMins = zonedNow.hour * 60 + zonedNow.minute;
    let expectedSlotsToday = 0;
    let respondedSlotsToday = 0;

    for (let m = startMins; m + intervalMins <= endMins; m += intervalMins) {
      const wsH = Math.floor(m / 60);
      const wsM = m % 60;
      const weTotal = m + intervalMins;
      const weH = Math.floor(weTotal / 60);
      const weM = weTotal % 60;
      const windowStart = `${String(wsH).padStart(2, '0')}:${String(wsM).padStart(2, '0')}`;
      const windowEnd = `${String(weH).padStart(2, '0')}:${String(weM).padStart(2, '0')}`;
      const found = byWindowStart.get(windowStart) || null;

      let state: 'future' | 'current' | 'recorded' | 'missed' = 'future';
      if (found) {
        state = 'recorded';
      } else if (!isToday && targetDate < zonedNow.date) {
        state = 'missed';
      } else if (isToday) {
        if (nowMins >= weTotal) {
          state = 'missed';
        } else if (nowMins >= m && nowMins < weTotal) {
          state = 'current';
        } else {
          state = 'future';
        }
      }

      if (state === 'missed' || state === 'recorded') {
        expectedSlotsToday++;
        if (
          found &&
          (found.accountabilityStatus === 'Evidence required' ||
            found.accountabilityStatus === 'Evidence submitted' ||
            found.accountabilityStatus === 'Under review' ||
            found.accountabilityStatus === 'Verified' ||
            found.accountabilityStatus === 'Needs correction')
        ) {
          respondedSlotsToday++;
        }
      }

      timeline.push({
        windowStart,
        windowEnd,
        label: `${windowStart}–${windowEnd}`,
        state,
        checkIn: found,
      });
    }

    const daysBack = period === 'daily' ? 0 : 6;
    const rangeStart = addDaysIso(targetDate, -daysBack);
    const rangeEnd = targetDate;

    const inRange = allCheckIns.filter((c) => c.checkInDate >= rangeStart && c.checkInDate <= rangeEnd);

    const statusBreakdown: Record<AccountabilityStatus, number> = {
      'Awaiting response': 0,
      'Evidence required': 0,
      'Evidence submitted': 0,
      'Under review': 0,
      Verified: 0,
      'Needs correction': 0,
      Snoozed: 0,
      'On hold': 0,
    };
    for (const c of inRange) {
      statusBreakdown[c.accountabilityStatus] = (statusBreakdown[c.accountabilityStatus] || 0) + 1;
    }

    const reportedInRange = inRange.filter(
      (c) =>
        c.accountabilityStatus === 'Evidence required' ||
        c.accountabilityStatus === 'Evidence submitted' ||
        c.accountabilityStatus === 'Under review' ||
        c.accountabilityStatus === 'Verified' ||
        c.accountabilityStatus === 'Needs correction',
    );
    const evidenceSubmittedInRange = inRange.filter(
      (c) =>
        c.accountabilityStatus === 'Evidence submitted' ||
        c.accountabilityStatus === 'Under review' ||
        c.accountabilityStatus === 'Verified',
    );
    const verifiedInRange = inRange.filter((c) => c.accountabilityStatus === 'Verified');
    const evidenceRequiredInRange = inRange.filter(
      (c) =>
        c.accountabilityStatus === 'Evidence required' ||
        c.accountabilityStatus === 'Needs correction',
    );

    const plannedMinutesPeriod = inRange.reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);
    const reportedMinutesPeriod = reportedInRange.reduce((s, c) => s + (c.actualMinutes || 0), 0);
    const evidenceBackedMinutesPeriod = evidenceSubmittedInRange.reduce((s, c) => s + (c.actualMinutes || 0), 0);
    const verifiedMinutesPeriod = verifiedInRange.reduce((s, c) => s + (c.actualMinutes || 0), 0);

    const pendingCheckIns = allCheckIns
      .filter((c) => PENDING_ACCOUNTABILITY_STATUSES.has(c.accountabilityStatus))
      .sort((a, b) => `${b.checkInDate} ${b.windowStart}`.localeCompare(`${a.checkInDate} ${a.windowStart}`));

    const recentCheckIns = [...allCheckIns]
      .sort((a, b) => `${b.checkInDate} ${b.windowStart}`.localeCompare(`${a.checkInDate} ${a.windowStart}`))
      .slice(0, 40);

    const repeatedlyPostponed = allCheckIns
      .filter((c) => c.snoozeCount >= 2 || c.accountabilityStatus === 'On hold')
      .sort((a, b) => b.snoozeCount - a.snoozeCount)
      .slice(0, 20)
      .map((c) => ({
        id: c.id,
        checkInDate: c.checkInDate,
        windowStart: c.windowStart,
        windowEnd: c.windowEnd,
        activityPerformed: c.activityPerformed || c.summary || 'Unreported interval',
        accountabilityStatus: c.accountabilityStatus,
        snoozeCount: c.snoozeCount,
        holdReason: c.holdReason,
        rescheduledFor: c.rescheduledFor,
      }));

    // Overdue daily accountability reports in the past 7 days (days with check-ins or past days missing finalized review)
    const reviewMap = new Map(allReviews.map((r) => [r.reviewDate, r]));
    const overdueReportDates: string[] = [];
    const reviewTimeParts = (prefs?.dailyReviewTime || '21:30').split(':').map((n) => Number(n) || 0);
    const reviewDueNow = zonedNow.hour * 60 + zonedNow.minute >= reviewTimeParts[0] * 60 + reviewTimeParts[1];
    for (let i = 6; i >= 0; i--) {
      const d = addDaysIso(zonedNow.date, -i);
      const rev = reviewMap.get(d);
      const hadCheckIns = allCheckIns.some((c) => c.checkInDate === d);
      if ((!rev || rev.status !== 'finalized') && ((i > 0 && hadCheckIns) || (i === 0 && reviewDueNow && hadCheckIns))) {
        overdueReportDates.push(d);
      }
    }

    // 7-day progress series separating planned / reported / evidence-backed / verified
    const progressSeries = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDaysIso(targetDate, -i);
      const dayRows = allCheckIns.filter((c) => c.checkInDate === d);
      const rep = dayRows.filter(
        (c) =>
          c.accountabilityStatus === 'Evidence required' ||
          c.accountabilityStatus === 'Evidence submitted' ||
          c.accountabilityStatus === 'Under review' ||
          c.accountabilityStatus === 'Verified' ||
          c.accountabilityStatus === 'Needs correction',
      );
      const evBacked = dayRows.filter(
        (c) =>
          c.accountabilityStatus === 'Evidence submitted' ||
          c.accountabilityStatus === 'Under review' ||
          c.accountabilityStatus === 'Verified',
      );
      const ver = dayRows.filter((c) => c.accountabilityStatus === 'Verified');
      const pend = dayRows.filter((c) => PENDING_ACCOUNTABILITY_STATUSES.has(c.accountabilityStatus));
      const [yy, mm, dd] = d.split('-').map(Number);
      const label = new Date(Date.UTC(yy, mm - 1, dd)).toLocaleDateString('en-US', {
        weekday: 'short',
        timeZone: 'UTC',
      });
      progressSeries.push({
        date: d,
        label,
        plannedMinutes: dayRows.reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0),
        reportedMinutes: rep.reduce((s, c) => s + (c.actualMinutes || 0), 0),
        evidenceBackedMinutes: evBacked.reduce((s, c) => s + (c.actualMinutes || 0), 0),
        verifiedMinutes: ver.reduce((s, c) => s + (c.actualMinutes || 0), 0),
        checkInsResponded: rep.length,
        checkInsVerified: ver.length,
        checkInsPending: pend.length,
      });
    }

    const responseRatePct =
      expectedSlotsToday > 0 ? Math.min(100, Math.round((respondedSlotsToday / expectedSlotsToday) * 100)) : 0;
    const evidenceSubmissionRatePct =
      reportedInRange.length > 0
        ? Math.min(100, Math.round((evidenceSubmittedInRange.length / reportedInRange.length) * 100))
        : 0;

    res.json({
      period,
      date: targetDate,
      timezone: tz,
      rangeStart,
      rangeEnd,
      metrics: {
        expectedSlotsToday,
        respondedSlotsToday,
        responseRatePct,
        pendingCheckInsCount: pendingCheckIns.length,
        evidenceSubmittedCount: evidenceSubmittedInRange.length,
        evidenceRequiredCount: evidenceRequiredInRange.length,
        evidenceSubmissionRatePct,
        verifiedCount: verifiedInRange.length,
        unverifiedReportedCount: Math.max(0, reportedInRange.length - verifiedInRange.length),
        overdueReportsCount: overdueReportDates.length,
        postponedCount: repeatedlyPostponed.length,
        plannedMinutesPeriod,
        reportedMinutesPeriod,
        evidenceBackedMinutesPeriod,
        verifiedMinutesPeriod,
      },
      timeline,
      pendingCheckIns,
      recentCheckIns,
      overdueReportDates,
      repeatedlyPostponed,
      progressSeries,
      statusBreakdown,
    });
  } catch (error) {
    handleError(res, error, 'Failed to load accountability summary.');
  }
});

// ---------- Daily Reviews ----------

monitoringRouter.get('/daily-reviews', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(dailyReviews)
      .where(eq(dailyReviews.userId, req.dbUserId!))
      .orderBy(desc(dailyReviews.reviewDate))
      .limit(90);
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load daily reviews.');
  }
});

monitoringRouter.get('/daily-reviews/:date', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const reviewDate = String(req.params.date).slice(0, 10);
    const [existing] = await db
      .select()
      .from(dailyReviews)
      .where(and(eq(dailyReviews.userId, userId), eq(dailyReviews.reviewDate, reviewDate)));
    const live = await computeDailySnapshot(userId, reviewDate);
    res.json({
      review: existing || null,
      liveSnapshot: live.snapshot,
      suggestedDrafts: live.drafts,
    });
  } catch (error) {
    handleError(res, error, 'Failed to load daily review.');
  }
});

monitoringRouter.post('/daily-reviews/generate', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const reviewDate =
      typeof req.body?.reviewDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.reviewDate)
        ? req.body.reviewDate
        : todayIso();

    const { snapshot, drafts } = await computeDailySnapshot(userId, reviewDate);
    const [existing] = await db
      .select()
      .from(dailyReviews)
      .where(and(eq(dailyReviews.userId, userId), eq(dailyReviews.reviewDate, reviewDate)));

    const merged = {
      learnedText: existing?.learnedText || drafts.learnedText,
      builtText: existing?.builtText || drafts.builtText,
      completedText: existing?.completedText || drafts.completedText,
      struggledText: existing?.struggledText || drafts.struggledText,
      nextPlanText: existing?.nextPlanText || drafts.nextPlanText,
    };
    const reportMarkdown = buildDailyReportMarkdown(reviewDate, merged, snapshot);

    const [saved] = await db
      .insert(dailyReviews)
      .values({
        userId,
        reviewDate,
        ...merged,
        reportMarkdown,
        status: existing?.status === 'finalized' ? 'finalized' : 'draft',
        snapshotJson: snapshot,
      })
      .onConflictDoUpdate({
        target: [dailyReviews.userId, dailyReviews.reviewDate],
        set: {
          ...merged,
          reportMarkdown,
          snapshotJson: snapshot,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({ review: saved, liveSnapshot: snapshot });
  } catch (error) {
    handleError(res, error, 'Failed to generate daily review.');
  }
});

monitoringRouter.patch('/daily-reviews/:date', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const reviewDate = String(req.params.date).slice(0, 10);
    const parsed = dailyReviewSchema.partial().safeParse({ ...req.body, reviewDate });
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid daily review update.', issues: parsed.error.flatten() });
      return;
    }

    const { snapshot } = await computeDailySnapshot(userId, reviewDate);
    const [existing] = await db
      .select()
      .from(dailyReviews)
      .where(and(eq(dailyReviews.userId, userId), eq(dailyReviews.reviewDate, reviewDate)));

    const nextFields = {
      learnedText: parsed.data.learnedText ?? existing?.learnedText ?? '',
      builtText: parsed.data.builtText ?? existing?.builtText ?? '',
      completedText: parsed.data.completedText ?? existing?.completedText ?? '',
      struggledText: parsed.data.struggledText ?? existing?.struggledText ?? '',
      nextPlanText: parsed.data.nextPlanText ?? existing?.nextPlanText ?? '',
    };
    const reportMarkdown =
      parsed.data.reportMarkdown && parsed.data.reportMarkdown.trim()
        ? parsed.data.reportMarkdown
        : buildDailyReportMarkdown(reviewDate, nextFields, snapshot);

    const [saved] = await db
      .insert(dailyReviews)
      .values({
        userId,
        reviewDate,
        ...nextFields,
        reportMarkdown,
        status: existing?.status === 'finalized' ? 'finalized' : 'draft',
        snapshotJson: snapshot,
      })
      .onConflictDoUpdate({
        target: [dailyReviews.userId, dailyReviews.reviewDate],
        set: {
          ...nextFields,
          reportMarkdown,
          snapshotJson: snapshot,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({ review: saved, liveSnapshot: snapshot });
  } catch (error) {
    handleError(res, error, 'Failed to save daily review.');
  }
});

monitoringRouter.post('/daily-reviews/:date/finalize', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const reviewDate = String(req.params.date).slice(0, 10);
    const { snapshot } = await computeDailySnapshot(userId, reviewDate);
    const [existing] = await db
      .select()
      .from(dailyReviews)
      .where(and(eq(dailyReviews.userId, userId), eq(dailyReviews.reviewDate, reviewDate)));
    if (!existing) {
      res.status(404).json({ error: 'Save or generate a review draft before finalizing.' });
      return;
    }

    const parsedBody = dailyReviewSchema.partial().safeParse(req.body || {});
    const mergedFields = {
      learnedText: parsedBody.success && parsedBody.data.learnedText !== undefined ? parsedBody.data.learnedText : existing.learnedText,
      builtText: parsedBody.success && parsedBody.data.builtText !== undefined ? parsedBody.data.builtText : existing.builtText,
      completedText: parsedBody.success && parsedBody.data.completedText !== undefined ? parsedBody.data.completedText : existing.completedText,
      struggledText: parsedBody.success && parsedBody.data.struggledText !== undefined ? parsedBody.data.struggledText : existing.struggledText,
      nextPlanText: parsedBody.success && parsedBody.data.nextPlanText !== undefined ? parsedBody.data.nextPlanText : existing.nextPlanText,
    };
    const finalMarkdown =
      parsedBody.success && parsedBody.data.reportMarkdown?.trim()
        ? parsedBody.data.reportMarkdown
        : buildDailyReportMarkdown(reviewDate, mergedFields, snapshot);

    const [updated] = await db
      .update(dailyReviews)
      .set({
        ...mergedFields,
        reportMarkdown: finalMarkdown,
        status: 'finalized',
        snapshotJson: snapshot,
        finalizedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(dailyReviews.id, existing.id), eq(dailyReviews.userId, userId)))
      .returning();

    await recordAudit(userId, 'FINALIZE', 'daily_review', updated.id, { reviewDate });
    res.json({ review: updated, liveSnapshot: snapshot });
  } catch (error) {
    handleError(res, error, 'Failed to finalize daily review.');
  }
});

// ---------- Progress Intelligence ----------

monitoringRouter.get('/progress-intelligence', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const rawPeriod = String(req.query.period || 'weekly');
    const period: 'hourly' | 'daily' | 'weekly' | 'monthly' =
      rawPeriod === 'hourly' || rawPeriod === 'daily' || rawPeriod === 'weekly' || rawPeriod === 'monthly'
        ? rawPeriod
        : 'weekly';

    const [
      allActivities,
      allStudy,
      allComm,
      allCheckIns,
      allGoals,
      allGoalMilestones,
      allProjects,
      allProjectMilestones,
      allAchievements,
      allEvidence,
      prefsRows,
    ] = await Promise.all([
      db.select().from(activities).where(eq(activities.userId, userId)),
      db.select().from(learningSessions).where(eq(learningSessions.userId, userId)),
      db.select().from(communicationSessions).where(eq(communicationSessions.userId, userId)),
      db.select().from(hourlyCheckIns).where(eq(hourlyCheckIns.userId, userId)),
      db.select().from(careerGoals).where(eq(careerGoals.userId, userId)),
      db.select().from(goalMilestones).where(eq(goalMilestones.userId, userId)),
      db.select().from(projects).where(eq(projects.userId, userId)),
      db.select().from(projectMilestones).where(eq(projectMilestones.userId, userId)),
      db.select().from(achievements).where(eq(achievements.userId, userId)),
      db.select().from(evidenceItems).where(eq(evidenceItems.userId, userId)),
      db.select().from(reminderPreferences).where(eq(reminderPreferences.userId, userId)),
    ]);

    const prefs = prefsRows[0];
    const tz = safeTimeZone(prefs?.timezone);
    const zonedNow = getZonedParts(new Date(), tz);
    const today = new Date();
    const todayStr = zonedNow.date;
    const intervalMins = Math.max(15, prefs?.intervalMinutes ?? 60);
    const activeStart = prefs?.activeStartHour ?? 8;
    const activeEnd = prefs?.activeEndHour ?? 22;

    const daysBack = period === 'hourly' ? 0 : period === 'daily' ? 6 : period === 'weekly' ? 27 : 179;
    const rangeStartDate = new Date(today);
    rangeStartDate.setDate(today.getDate() - daysBack);
    const rangeStart = getZonedParts(rangeStartDate, tz).date;

    const series: {
      label: string;
      date: string;
      actualMinutes: number;
      estimatedMinutes: number;
      activityMinutes: number;
      learningMinutes: number;
      commMinutes: number;
    }[] = [];

    if (period === 'hourly') {
      const todayCheckIns = allCheckIns.filter((c) => c.checkInDate === todayStr);
      const endH = Math.max(activeStart + 1, Math.min(activeEnd, Math.max(today.getHours() + 1, activeStart + 4)));
      for (let h = activeStart; h < endH; h++) {
        const hh = `${String(h).padStart(2, '0')}:00`;
        const matches = todayCheckIns.filter((c) => c.windowStart.startsWith(String(h).padStart(2, '0')));
        const actualMinutes = matches.reduce((s, c) => s + (c.actualMinutes || 0), 0);
        const estimatedMinutes = matches.reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);
        series.push({
          label: `${String(h).padStart(2, '0')}h`,
          date: `${todayStr} ${hh}`,
          actualMinutes,
          estimatedMinutes,
          activityMinutes: actualMinutes,
          learningMinutes: 0,
          commMinutes: 0,
        });
      }
    } else if (period === 'daily') {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const iso = getZonedParts(d, tz).date;
        const actM = allActivities.filter((a) => a.activityDate === iso).reduce((s, a) => s + a.durationMinutes, 0);
        const estM =
          allActivities.filter((a) => a.activityDate === iso).reduce((s, a) => s + (a.estimatedMinutes ?? 0), 0) +
          allCheckIns.filter((c) => c.checkInDate === iso).reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);
        const lrnM = allStudy.filter((l) => l.sessionDate === iso).reduce((s, l) => s + l.durationMinutes, 0);
        const cmM = allComm.filter((c) => c.sessionDate === iso).reduce((s, c) => s + c.durationMinutes, 0);
        series.push({
          label: d.toLocaleDateString('en-US', { weekday: 'short' }),
          date: iso,
          actualMinutes: actM + lrnM + cmM,
          estimatedMinutes: estM,
          activityMinutes: actM,
          learningMinutes: lrnM,
          commMinutes: cmM,
        });
      }
    } else if (period === 'weekly') {
      for (let w = 3; w >= 0; w--) {
        const end = new Date(today);
        end.setDate(today.getDate() - w * 7);
        const start = new Date(end);
        start.setDate(end.getDate() - 6);
        const sIso = getZonedParts(start, tz).date;
        const eIso = getZonedParts(end, tz).date;
        const actM = allActivities.filter((a) => a.activityDate >= sIso && a.activityDate <= eIso).reduce((s, a) => s + a.durationMinutes, 0);
        const estM =
          allActivities.filter((a) => a.activityDate >= sIso && a.activityDate <= eIso).reduce((s, a) => s + (a.estimatedMinutes ?? 0), 0) +
          allCheckIns.filter((c) => c.checkInDate >= sIso && c.checkInDate <= eIso).reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);
        const lrnM = allStudy.filter((l) => l.sessionDate >= sIso && l.sessionDate <= eIso).reduce((s, l) => s + l.durationMinutes, 0);
        const cmM = allComm.filter((c) => c.sessionDate >= sIso && c.sessionDate <= eIso).reduce((s, c) => s + c.durationMinutes, 0);
        series.push({
          label: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          date: sIso,
          actualMinutes: actM + lrnM + cmM,
          estimatedMinutes: estM,
          activityMinutes: actM,
          learningMinutes: lrnM,
          commMinutes: cmM,
        });
      }
    } else {
      for (let m = 5; m >= 0; m--) {
        const d = new Date(today.getFullYear(), today.getMonth() - m, 1);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const actM = allActivities.filter((a) => a.activityDate.startsWith(ym)).reduce((s, a) => s + a.durationMinutes, 0);
        const estM =
          allActivities.filter((a) => a.activityDate.startsWith(ym)).reduce((s, a) => s + (a.estimatedMinutes ?? 0), 0) +
          allCheckIns.filter((c) => c.checkInDate.startsWith(ym)).reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);
        const lrnM = allStudy.filter((l) => l.sessionDate.startsWith(ym)).reduce((s, l) => s + l.durationMinutes, 0);
        const cmM = allComm.filter((c) => c.sessionDate.startsWith(ym)).reduce((s, c) => s + c.durationMinutes, 0);
        series.push({
          label: d.toLocaleDateString('en-US', { month: 'short' }),
          date: ym,
          actualMinutes: actM + lrnM + cmM,
          estimatedMinutes: estM,
          activityMinutes: actM,
          learningMinutes: lrnM,
          commMinutes: cmM,
        });
      }
    }

    const inRangeAct = allActivities.filter((a) => a.activityDate >= rangeStart && a.activityDate <= todayStr);
    const inRangeStudy = allStudy.filter((l) => l.sessionDate >= rangeStart && l.sessionDate <= todayStr);
    const inRangeComm = allComm.filter((c) => c.sessionDate >= rangeStart && c.sessionDate <= todayStr);
    const inRangeCheckIns = allCheckIns.filter((c) => c.checkInDate >= rangeStart && c.checkInDate <= todayStr);

    const actualMinutes =
      inRangeAct.reduce((s, a) => s + a.durationMinutes, 0) +
      inRangeStudy.reduce((s, l) => s + l.durationMinutes, 0) +
      inRangeComm.reduce((s, c) => s + c.durationMinutes, 0);
    const estimatedMinutes =
      inRangeAct.reduce((s, a) => s + (a.estimatedMinutes ?? 0), 0) +
      inRangeCheckIns.reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);

    const completedCheckIns = inRangeCheckIns.filter((c) => c.status === 'completed').length;
    const todayCheckInsCount = allCheckIns.filter((c) => c.checkInDate === todayStr).length;
    const todayExpectedSlots =
      prefs && (!prefs.enabled || prefs.paused)
        ? 0
        : Math.max(0, Math.floor((Math.max(0, Math.min(activeEnd, today.getHours()) - activeStart) * 60) / intervalMins));
    const missedCheckIns = Math.max(0, todayExpectedSlots - todayCheckInsCount);

    const incompleteItems = allActivities
      .filter((a) => a.status !== 'Completed')
      .map((a) => ({
        id: a.id,
        kind: 'Activity',
        title: a.title,
        date: a.activityDate,
        status: a.status,
        route: '/activities',
      }));

    const goalMap = new Map(allGoals.map((g) => [g.id, g.title]));
    const projectMap = new Map(allProjects.map((p) => [p.id, p.title]));
    const overdueMilestones = [
      ...allGoalMilestones
        .filter((m) => !m.isCompleted && m.dueDate && m.dueDate < todayStr)
        .map((m) => ({
          id: m.id,
          kind: 'Goal',
          title: m.title,
          dueDate: m.dueDate,
          parentTitle: goalMap.get(m.goalId) || 'Goal',
          route: '/goals',
        })),
      ...allProjectMilestones
        .filter((m) => !m.isCompleted && m.dueDate && m.dueDate < todayStr)
        .map((m) => ({
          id: m.id,
          kind: 'Project',
          title: m.title,
          dueDate: m.dueDate,
          parentTitle: projectMap.get(m.projectId) || 'Project',
          route: '/projects',
        })),
    ];

    const linkedEvidenceKeys = new Set(allEvidence.map((e) => `${e.entityType}:${e.entityId ?? ''}`));
    const missingEvidenceCount = allAchievements.filter(
      (a) => (!a.evidenceUrl && !linkedEvidenceKeys.has(`achievement:${a.id}`)) || a.evidenceStatus === 'Not Attached' || a.evidenceStatus === 'Needs Review',
    ).length;

    const recommendations: { id: string; title: string; reason: string; route: string }[] = [];
    if (missingEvidenceCount > 0) {
      recommendations.push({
        id: 'rec-evidence',
        title: `Attach proof for ${missingEvidenceCount} ${missingEvidenceCount === 1 ? 'achievement' : 'achievements'}`,
        reason: 'Important credentials and awards currently have missing or unreviewed supporting evidence.',
        route: '/evidence',
      });
    }
    if (overdueMilestones.length > 0) {
      recommendations.push({
        id: 'rec-overdue',
        title: `Resolve ${overdueMilestones.length} overdue ${overdueMilestones.length === 1 ? 'milestone' : 'milestones'}`,
        reason: `Oldest overdue item: "${overdueMilestones[0].title}" (${overdueMilestones[0].dueDate}).`,
        route: overdueMilestones[0].route,
      });
    }
    if (incompleteItems.length > 0) {
      recommendations.push({
        id: 'rec-incomplete',
        title: `Close out ${incompleteItems.length} open ${incompleteItems.length === 1 ? 'activity' : 'activities'}`,
        reason: 'Incomplete logs remain open until you mark them finished in your Daily Log or Daily Review.',
        route: '/daily-review',
      });
    }
    if (missedCheckIns > 0 && prefs?.enabled !== false && !prefs?.paused) {
      recommendations.push({
        id: 'rec-checkins',
        title: `${missedCheckIns} check-in ${missedCheckIns === 1 ? 'window' : 'windows'} missed today`,
        reason: 'Log a quick check-in or adjust your active/quiet hours in Profile settings to match your routine.',
        route: '/profile',
      });
    }
    if (estimatedMinutes > 0 && actualMinutes > estimatedMinutes * 1.25) {
      recommendations.push({
        id: 'rec-estimation',
        title: 'Actual effort exceeded estimates',
        reason: `Logged ${actualMinutes} min actual vs ${estimatedMinutes} min estimated in this period. Consider adding buffer to planned blocks.`,
        route: '/analytics',
      });
    }
    if (recommendations.length === 0 && actualMinutes > 0) {
      recommendations.push({
        id: 'rec-review',
        title: 'Finalize your Daily Review',
        reason: 'No overdue milestones or missing evidence detected. Capture what you learned and built today.',
        route: '/daily-review',
      });
    }

    res.json({
      period,
      rangeStart,
      rangeEnd: todayStr,
      totals: {
        actualMinutes,
        estimatedMinutes,
        varianceMinutes: estimatedMinutes > 0 ? actualMinutes - estimatedMinutes : 0,
        completedActivities: inRangeAct.filter((a) => a.status === 'Completed').length,
        incompleteActivities: incompleteItems.length,
        completedCheckIns,
        missedCheckIns,
        overdueMilestones: overdueMilestones.length,
        missingEvidenceCount,
      },
      series,
      incompleteItems,
      overdueMilestones,
      recommendations,
    });
  } catch (error) {
    handleError(res, error, 'Failed to load progress intelligence.');
  }
});

// Helper check so uuidSchema import is actively verified if needed by callers
export function isValidUuid(id: string): boolean {
  return uuidSchema.safeParse(id).success;
}
