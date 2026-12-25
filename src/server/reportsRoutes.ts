import { Router, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  accountabilityReports,
  achievements,
  activities,
  careerGoals,
  dailyReviews,
  evidenceItems,
  hourlyCheckIns,
  knowledgeItems,
  learningRecords,
  learningSessions,
  reminderPreferences,
  skills,
  uploadedFiles,
} from '../db/schema.ts';
import { type AuthRequest } from '../middleware/auth.ts';
import { recordAudit } from './audit.ts';
import {
  accountabilityReportSchema,
  achievementSchema,
  activitySchema,
  evidenceItemSchema,
  goalSchema,
  knowledgeItemSchema,
  learningRecordSchema,
  skillSchema,
  uuidSchema,
} from './validation.ts';
import type {
  AccountabilityRollup,
  AccountabilityRollupCategory,
  AccountabilityRollupDay,
  AccountabilityRollupItem,
  AccountabilityStatus,
  BackupImportCounts,
  PeriodReportType,
} from '../types/career.ts';

export const reportsRouter = Router();

const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const REPORTED_STATUSES = new Set<AccountabilityStatus>([
  'Evidence required',
  'Evidence submitted',
  'Under review',
  'Verified',
  'Needs correction',
]);

const PENDING_STATUSES = new Set<AccountabilityStatus>([
  'Awaiting response',
  'Evidence required',
  'Needs correction',
  'Snoozed',
  'On hold',
]);

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function handleError(res: Response, error: unknown, fallback: string): void {
  console.error(fallback, error);
  res.status(500).json({ error: fallback });
}

function safeTimeZone(tz?: string | null): string {
  const candidate = (tz || DEFAULT_TIMEZONE).trim();
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function getZonedToday(timeZone: string): string {
  const tz = safeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return `${map.year}-${map.month}-${map.day}`;
}

function addDaysUtc(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + delta));
  return dt.toISOString().slice(0, 10);
}

function getIsoWeekKey(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((dt.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function computePeriodBounds(
  periodType: PeriodReportType,
  anchorDate: string,
): { periodKey: string; rangeStart: string; rangeEnd: string; label: string } {
  const [y, m, d] = anchorDate.split('-').map(Number);
  if (periodType === 'monthly') {
    const start = `${y}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    const periodKey = `${y}-${String(m).padStart(2, '0')}`;
    const label = `${MONTH_NAMES[(m || 1) - 1]} ${y}`;
    return { periodKey, rangeStart: start, rangeEnd: end, label };
  }

  // ISO week Monday -> Sunday
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const isoDay = dt.getUTCDay() || 7; // 1..7 (Mon..Sun)
  const monday = addDaysUtc(anchorDate, 1 - isoDay);
  const sunday = addDaysUtc(monday, 6);
  const periodKey = getIsoWeekKey(monday);
  const [, sm, sd] = monday.split('-').map(Number);
  const [, em, ed] = sunday.split('-').map(Number);
  const label = `${MONTH_NAMES[(sm || 1) - 1]} ${sd} – ${MONTH_NAMES[(em || 1) - 1]} ${ed}, ${y}`;
  return { periodKey, rangeStart: monday, rangeEnd: sunday, label };
}

function formatDayLabel(isoDate: string, periodType: PeriodReportType): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (periodType === 'weekly') {
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return `${names[dt.getUTCDay()]} ${d}`;
  }
  return `${d}`;
}

function normalizeStatus(row: typeof hourlyCheckIns.$inferSelect, uploadedSet: Set<string>): AccountabilityStatus {
  const valid: AccountabilityStatus[] = [
    'Awaiting response',
    'Evidence required',
    'Evidence submitted',
    'Under review',
    'Verified',
    'Needs correction',
    'Snoozed',
    'On hold',
  ];
  const raw = row.accountabilityStatus as AccountabilityStatus;
  if (valid.includes(raw)) {
    if (raw === 'Awaiting response' && row.status === 'completed' && (row.summary.trim() || row.activityPerformed.trim())) {
      return row.evidenceUrl.trim() || row.evidenceId || uploadedSet.has(row.id)
        ? 'Evidence submitted'
        : 'Evidence required';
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

function emptyCounts(): BackupImportCounts {
  return {
    activities: 0,
    learningRecords: 0,
    skills: 0,
    careerGoals: 0,
    achievements: 0,
    knowledgeItems: 0,
    evidenceItems: 0,
    accountabilityReports: 0,
  };
}

// ---------- Weekly & Monthly Accountability Rollups ----------

reportsRouter.get('/reports/rollup', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const periodType: PeriodReportType = req.query.period === 'monthly' ? 'monthly' : 'weekly';

    const [prefsRows, allCheckIns, allActivities, allLearningSessions, allReviews, allEvidence, uploadedRows, savedRows] =
      await Promise.all([
        db.select().from(reminderPreferences).where(eq(reminderPreferences.userId, userId)),
        db.select().from(hourlyCheckIns).where(eq(hourlyCheckIns.userId, userId)),
        db.select().from(activities).where(eq(activities.userId, userId)),
        db.select().from(learningSessions).where(eq(learningSessions.userId, userId)),
        db.select().from(dailyReviews).where(eq(dailyReviews.userId, userId)),
        db.select().from(evidenceItems).where(eq(evidenceItems.userId, userId)),
        db
          .select({ entityId: uploadedFiles.entityId })
          .from(uploadedFiles)
          .where(and(eq(uploadedFiles.userId, userId), eq(uploadedFiles.entityType, 'check_in'))),
        db.select().from(accountabilityReports).where(eq(accountabilityReports.userId, userId)),
      ]);

    const tz = safeTimeZone(prefsRows[0]?.timezone);
    const anchorDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getZonedToday(tz);

    const { periodKey, rangeStart, rangeEnd, label } = computePeriodBounds(periodType, anchorDate);

    const uploadedSet = new Set<string>();
    for (const row of uploadedRows) {
      if (row.entityId) uploadedSet.add(row.entityId);
    }

    const inRangeCheckIns = allCheckIns.filter((c) => c.checkInDate >= rangeStart && c.checkInDate <= rangeEnd);
    const inRangeActivities = allActivities.filter((a) => a.activityDate >= rangeStart && a.activityDate <= rangeEnd);
    const inRangeSessions = allLearningSessions.filter((s) => s.sessionDate >= rangeStart && s.sessionDate <= rangeEnd);
    const inRangeReviews = allReviews.filter((r) => r.reviewDate >= rangeStart && r.reviewDate <= rangeEnd);
    const inRangeEvidence = allEvidence.filter((e) => e.capturedDate >= rangeStart && e.capturedDate <= rangeEnd);

    // Strictly separate Verified from Unverified/Pending totals
    const dayMap = new Map<string, AccountabilityRollupDay>();
    let cursor = rangeStart;
    while (cursor <= rangeEnd) {
      dayMap.set(cursor, {
        date: cursor,
        label: formatDayLabel(cursor, periodType),
        verifiedMinutes: 0,
        unverifiedMinutes: 0,
        verifiedCount: 0,
        unverifiedCount: 0,
        pendingCount: 0,
        plannedMinutes: 0,
      });
      cursor = addDaysUtc(cursor, 1);
    }

    const categoryMap = new Map<string, AccountabilityRollupCategory>();
    const verifiedItems: AccountabilityRollupItem[] = [];
    const unverifiedItems: AccountabilityRollupItem[] = [];
    const pendingItems: AccountabilityRollupItem[] = [];

    let verifiedMinutes = 0;
    let verifiedCheckInsCount = 0;
    let unverifiedMinutes = 0;
    let unverifiedCheckInsCount = 0;
    let evidenceSubmittedAwaitingVerificationCount = 0;
    let evidenceRequiredOrNeedsCorrectionCount = 0;
    let snoozedOrHoldCount = 0;
    let awaitingResponseCount = 0;
    let totalPlannedMinutes = 0;

    for (const row of inRangeCheckIns) {
      const status = normalizeStatus(row, uploadedSet);
      const mins = Math.max(0, row.actualMinutes || 0);
      const planned = Math.max(0, row.estimatedMinutes ?? 0);
      totalPlannedMinutes += planned;

      const item: AccountabilityRollupItem = {
        id: row.id,
        date: row.checkInDate,
        windowStart: row.windowStart,
        windowEnd: row.windowEnd,
        category: row.category || 'Other',
        activityPerformed: row.activityPerformed || row.summary || '',
        workCompleted: row.workCompleted || '',
        actualMinutes: mins,
        accountabilityStatus: status,
        evidenceType: row.evidenceType || '',
        evidenceUrl: row.evidenceUrl || '',
        noEvidenceReason: row.noEvidenceReason || '',
        snoozeCount: row.snoozeCount || 0,
        holdReason: row.holdReason || '',
      };

      const dayEntry = dayMap.get(row.checkInDate);
      if (dayEntry) dayEntry.plannedMinutes += planned;

      const catKey = row.category || 'Other';
      const catEntry =
        categoryMap.get(catKey) || {
          category: catKey,
          verifiedMinutes: 0,
          unverifiedMinutes: 0,
          verifiedCount: 0,
          unverifiedCount: 0,
        };

      if (status === 'Verified') {
        verifiedCheckInsCount++;
        verifiedMinutes += mins;
        verifiedItems.push(item);
        if (dayEntry) {
          dayEntry.verifiedMinutes += mins;
          dayEntry.verifiedCount += 1;
        }
        catEntry.verifiedMinutes += mins;
        catEntry.verifiedCount += 1;
      } else {
        if (status === 'Evidence submitted' || status === 'Under review') {
          evidenceSubmittedAwaitingVerificationCount++;
          unverifiedCheckInsCount++;
          unverifiedMinutes += mins;
          unverifiedItems.push(item);
          if (dayEntry) {
            dayEntry.unverifiedMinutes += mins;
            dayEntry.unverifiedCount += 1;
          }
          catEntry.unverifiedMinutes += mins;
          catEntry.unverifiedCount += 1;
        } else if (status === 'Evidence required' || status === 'Needs correction') {
          evidenceRequiredOrNeedsCorrectionCount++;
          unverifiedCheckInsCount++;
          unverifiedMinutes += mins;
          unverifiedItems.push(item);
          pendingItems.push(item);
          if (dayEntry) {
            dayEntry.unverifiedMinutes += mins;
            dayEntry.unverifiedCount += 1;
            dayEntry.pendingCount += 1;
          }
          catEntry.unverifiedMinutes += mins;
          catEntry.unverifiedCount += 1;
        } else if (status === 'Snoozed' || status === 'On hold') {
          snoozedOrHoldCount++;
          pendingItems.push(item);
          if (dayEntry) dayEntry.pendingCount += 1;
        } else {
          awaitingResponseCount++;
          pendingItems.push(item);
          if (dayEntry) dayEntry.pendingCount += 1;
        }
      }

      if (REPORTED_STATUSES.has(status) || mins > 0) {
        categoryMap.set(catKey, catEntry);
      }
    }

    const totalReportedCheckInsCount = verifiedCheckInsCount + unverifiedCheckInsCount;
    const verifiedRateOfReportedPct =
      totalReportedCheckInsCount > 0 ? Math.round((verifiedCheckInsCount / totalReportedCheckInsCount) * 100) : 0;

    const verifiedEvidenceCount = inRangeEvidence.filter((e) => e.status === 'Verified').length;
    const totalSelfLoggedActivityMinutes = inRangeActivities.reduce((s, a) => s + Math.max(0, a.durationMinutes || 0), 0);
    const totalSelfLoggedLearningMinutes = inRangeSessions.reduce((s, l) => s + Math.max(0, l.durationMinutes || 0), 0);
    const dailyReviewsCompleted = inRangeReviews.filter((r) => r.status === 'finalized').length;

    const saved = savedRows.find((r) => r.periodType === periodType && r.periodKey === periodKey) || null;

    const sortDesc = (a: AccountabilityRollupItem, b: AccountabilityRollupItem) =>
      `${b.date} ${b.windowStart}`.localeCompare(`${a.date} ${a.windowStart}`);

    const response: AccountabilityRollup = {
      periodType,
      periodKey,
      label,
      rangeStart,
      rangeEnd,
      timezone: tz,
      source: 'online',
      metrics: {
        verifiedCheckInsCount,
        verifiedMinutes,
        verifiedEvidenceCount,
        verifiedRateOfReportedPct,
        unverifiedCheckInsCount,
        unverifiedMinutes,
        evidenceSubmittedAwaitingVerificationCount,
        evidenceRequiredOrNeedsCorrectionCount,
        snoozedOrHoldCount,
        awaitingResponseCount,
        totalReportedCheckInsCount,
        totalPlannedMinutes,
        totalSelfLoggedActivityMinutes,
        totalSelfLoggedLearningMinutes,
        dailyReviewsCompleted,
      },
      dailySeries: Array.from(dayMap.values()),
      categoryBreakdown: Array.from(categoryMap.values()).sort(
        (a, b) => b.verifiedMinutes + b.unverifiedMinutes - (a.verifiedMinutes + a.unverifiedMinutes),
      ),
      verifiedItems: verifiedItems.sort(sortDesc),
      unverifiedItems: unverifiedItems.sort(sortDesc),
      pendingItems: pendingItems.sort(sortDesc),
      savedReport: saved
        ? {
            id: saved.id,
            periodType: saved.periodType as PeriodReportType,
            periodKey: saved.periodKey,
            rangeStart: saved.rangeStart,
            rangeEnd: saved.rangeEnd,
            reflectionWins: saved.reflectionWins,
            reflectionGaps: saved.reflectionGaps,
            nextFocus: saved.nextFocus,
            reportMarkdown: saved.reportMarkdown,
            snapshotJson: (saved.snapshotJson ?? {}) as Record<string, unknown>,
            createdAt: saved.createdAt.toISOString(),
            updatedAt: saved.updatedAt.toISOString(),
          }
        : null,
    };

    void PENDING_STATUSES;
    res.json(response);
  } catch (error) {
    handleError(res, error, 'Failed to compute accountability rollup report.');
  }
});

// ---------- Saved Weekly / Monthly Accountability Reports ----------

reportsRouter.get('/reports/saved', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const rows = await db
      .select()
      .from(accountabilityReports)
      .where(eq(accountabilityReports.userId, userId))
      .orderBy(desc(accountabilityReports.rangeEnd), desc(accountabilityReports.updatedAt));
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load saved accountability reports.');
  }
});

reportsRouter.post('/reports/saved', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = accountabilityReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid report payload.' });
      return;
    }
    const data = parsed.data;
    const now = new Date();

    const [saved] = await db
      .insert(accountabilityReports)
      .values({
        userId,
        periodType: data.periodType,
        periodKey: data.periodKey,
        rangeStart: data.rangeStart,
        rangeEnd: data.rangeEnd,
        reflectionWins: data.reflectionWins,
        reflectionGaps: data.reflectionGaps,
        nextFocus: data.nextFocus,
        reportMarkdown: data.reportMarkdown,
        snapshotJson: data.snapshotJson,
        clientMutationId: data.clientMutationId ?? null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [accountabilityReports.userId, accountabilityReports.periodType, accountabilityReports.periodKey],
        set: {
          rangeStart: data.rangeStart,
          rangeEnd: data.rangeEnd,
          reflectionWins: data.reflectionWins,
          reflectionGaps: data.reflectionGaps,
          nextFocus: data.nextFocus,
          reportMarkdown: data.reportMarkdown,
          snapshotJson: data.snapshotJson,
          updatedAt: now,
        },
      })
      .returning();

    await recordAudit(userId, 'SAVE', 'accountability_report', saved.id, {
      periodType: data.periodType,
      periodKey: data.periodKey,
    });

    res.status(201).json({ report: saved });
  } catch (error) {
    handleError(res, error, 'Failed to save accountability report.');
  }
});

reportsRouter.delete('/reports/saved/:id', async (req: AuthRequest, res) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid report ID.' });
      return;
    }
    const [deleted] = await db
      .delete(accountabilityReports)
      .where(and(eq(accountabilityReports.id, idCheck.data), eq(accountabilityReports.userId, req.dbUserId!)))
      .returning({ id: accountabilityReports.id });
    if (!deleted) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    await recordAudit(req.dbUserId!, 'DELETE', 'accountability_report', deleted.id);
    res.json({ deleted: true, id: deleted.id });
  } catch (error) {
    handleError(res, error, 'Failed to delete saved report.');
  }
});

// ---------- Safe Additive Backup Preview & Restore ----------

reportsRouter.post('/export/import', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const body = req.body as { apply?: boolean; backup?: Record<string, unknown> };
    const apply = Boolean(body?.apply);
    const backup = body?.backup;
    if (!backup || typeof backup !== 'object' || Array.isArray(backup)) {
      res.status(400).json({ error: 'Upload a valid CareerOS JSON backup file.' });
      return;
    }

    const totalDetected = emptyCounts();
    const imported = emptyCounts();
    const skipped = emptyCounts();

    const arr = (key: string): Record<string, unknown>[] => {
      const val = backup[key];
      return Array.isArray(val) ? val.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null) : [];
    };

    const actList = arr('activities');
    const learnList = arr('learningRecords');
    const skillList = arr('skills');
    const goalList = arr('careerGoals');
    const achList = arr('achievements');
    const knowList = arr('knowledgeItems');
    const evidList = arr('evidenceItems');
    const repList = arr('accountabilityReports');

    totalDetected.activities = actList.length;
    totalDetected.learningRecords = learnList.length;
    totalDetected.skills = skillList.length;
    totalDetected.careerGoals = goalList.length;
    totalDetected.achievements = achList.length;
    totalDetected.knowledgeItems = knowList.length;
    totalDetected.evidenceItems = evidList.length;
    totalDetected.accountabilityReports = repList.length;

    if (!apply) {
      res.json({
        applied: false,
        imported,
        skipped,
        totalDetected,
        exportedAt: typeof backup.exportedAt === 'string' ? backup.exportedAt : null,
        source: typeof backup.source === 'string' ? backup.source : 'careeros-backup',
      });
      return;
    }

    // Load existing keys for safe idempotent dedup
    const [exActs, exLearn, exSkills, exGoals, exAchs, exKnow, exEvid, exReps] = await Promise.all([
      db.select({ activityDate: activities.activityDate, title: activities.title }).from(activities).where(eq(activities.userId, userId)),
      db.select({ title: learningRecords.title }).from(learningRecords).where(eq(learningRecords.userId, userId)),
      db.select({ name: skills.name }).from(skills).where(eq(skills.userId, userId)),
      db.select({ title: careerGoals.title }).from(careerGoals).where(eq(careerGoals.userId, userId)),
      db.select({ title: achievements.title, achievedDate: achievements.achievedDate }).from(achievements).where(eq(achievements.userId, userId)),
      db.select({ title: knowledgeItems.title }).from(knowledgeItems).where(eq(knowledgeItems.userId, userId)),
      db.select({ title: evidenceItems.title, capturedDate: evidenceItems.capturedDate }).from(evidenceItems).where(eq(evidenceItems.userId, userId)),
      db.select({ periodType: accountabilityReports.periodType, periodKey: accountabilityReports.periodKey }).from(accountabilityReports).where(eq(accountabilityReports.userId, userId)),
    ]);

    const actKeys = new Set(exActs.map((r) => `${r.activityDate}::${r.title.trim().toLowerCase()}`));
    for (const raw of actList.slice(0, 500)) {
      const p = activitySchema.safeParse(raw);
      if (!p.success) {
        skipped.activities++;
        continue;
      }
      const key = `${p.data.activityDate}::${p.data.title.trim().toLowerCase()}`;
      if (actKeys.has(key)) {
        skipped.activities++;
        continue;
      }
      actKeys.add(key);
      await db.insert(activities).values({
        userId,
        activityDate: p.data.activityDate,
        category: p.data.category,
        title: p.data.title,
        durationMinutes: p.data.durationMinutes,
        estimatedMinutes: p.data.estimatedMinutes ?? null,
        status: p.data.status,
        evidenceStatus: p.data.evidenceStatus === 'Verified' ? 'Pending Verification' : p.data.evidenceStatus,
        isSelfReported: p.data.isSelfReported,
        learningNotes: p.data.learningNotes,
        accomplishments: p.data.accomplishments,
        challenges: p.data.challenges,
        nextActions: p.data.nextActions,
      });
      imported.activities++;
    }

    const learnKeys = new Set(exLearn.map((r) => r.title.trim().toLowerCase()));
    for (const raw of learnList.slice(0, 500)) {
      const p = learningRecordSchema.safeParse(raw);
      if (!p.success) {
        skipped.learningRecords++;
        continue;
      }
      const key = p.data.title.trim().toLowerCase();
      if (learnKeys.has(key)) {
        skipped.learningRecords++;
        continue;
      }
      learnKeys.add(key);
      await db.insert(learningRecords).values({
        userId,
        title: p.data.title,
        provider: p.data.provider,
        category: p.data.category,
        resourceUrl: p.data.resourceUrl,
        status: p.data.status,
        targetCompletionDate: p.data.targetCompletionDate,
        notes: p.data.notes,
      });
      imported.learningRecords++;
    }

    const skillKeys = new Set(exSkills.map((r) => r.name.trim().toLowerCase()));
    for (const raw of skillList.slice(0, 300)) {
      const p = skillSchema.safeParse(raw);
      if (!p.success) {
        skipped.skills++;
        continue;
      }
      const key = p.data.name.trim().toLowerCase();
      if (skillKeys.has(key)) {
        skipped.skills++;
        continue;
      }
      skillKeys.add(key);
      await db.insert(skills).values({
        userId,
        name: p.data.name,
        category: p.data.category,
        stage: p.data.stage,
        targetStage: p.data.targetStage,
        yearsPractice: p.data.yearsPractice,
        summary: p.data.summary,
        lastPracticedAt: p.data.lastPracticedAt,
      });
      imported.skills++;
    }

    const goalKeys = new Set(exGoals.map((r) => r.title.trim().toLowerCase()));
    for (const raw of goalList.slice(0, 200)) {
      const p = goalSchema.safeParse(raw);
      if (!p.success) {
        skipped.careerGoals++;
        continue;
      }
      const key = p.data.title.trim().toLowerCase();
      if (goalKeys.has(key)) {
        skipped.careerGoals++;
        continue;
      }
      goalKeys.add(key);
      await db.insert(careerGoals).values({
        userId,
        title: p.data.title,
        description: p.data.description,
        category: p.data.category,
        priority: p.data.priority,
        targetDate: p.data.targetDate,
        status: p.data.status,
        progressPct: p.data.progressPct,
      });
      imported.careerGoals++;
    }

    const achKeys = new Set(exAchs.map((r) => `${r.achievedDate}::${r.title.trim().toLowerCase()}`));
    for (const raw of achList.slice(0, 300)) {
      const p = achievementSchema.safeParse(raw);
      if (!p.success) {
        skipped.achievements++;
        continue;
      }
      const key = `${p.data.achievedDate}::${p.data.title.trim().toLowerCase()}`;
      if (achKeys.has(key)) {
        skipped.achievements++;
        continue;
      }
      achKeys.add(key);
      const safeEvidStatus =
        p.data.evidenceStatus === 'Verified' && !p.data.evidenceUrl.trim()
          ? 'Pending Verification'
          : p.data.evidenceStatus || (p.data.evidenceUrl.trim() ? 'Pending Verification' : 'Not Attached');
      await db.insert(achievements).values({
        userId,
        title: p.data.title,
        type: p.data.type,
        issuer: p.data.issuer,
        achievedDate: p.data.achievedDate,
        description: p.data.description,
        credentialId: p.data.credentialId,
        evidenceUrl: p.data.evidenceUrl,
        evidenceStatus: safeEvidStatus,
      });
      imported.achievements++;
    }

    const knowKeys = new Set(exKnow.map((r) => r.title.trim().toLowerCase()));
    for (const raw of knowList.slice(0, 500)) {
      const p = knowledgeItemSchema.safeParse(raw);
      if (!p.success) {
        skipped.knowledgeItems++;
        continue;
      }
      const key = p.data.title.trim().toLowerCase();
      if (knowKeys.has(key)) {
        skipped.knowledgeItems++;
        continue;
      }
      knowKeys.add(key);
      await db.insert(knowledgeItems).values({
        userId,
        title: p.data.title,
        itemType: p.data.itemType,
        content: p.data.content,
        sourceUrl: p.data.sourceUrl,
        fileName: p.data.fileName,
        fileMimeType: p.data.fileMimeType,
        fileSizeBytes: p.data.fileSizeBytes,
        tags: p.data.tags,
        isPinned: p.data.isPinned,
      });
      imported.knowledgeItems++;
    }

    const evidKeys = new Set(exEvid.map((r) => `${r.capturedDate}::${r.title.trim().toLowerCase()}`));
    for (const raw of evidList.slice(0, 500)) {
      const p = evidenceItemSchema.safeParse(raw);
      if (!p.success) {
        skipped.evidenceItems++;
        continue;
      }
      const key = `${p.data.capturedDate}::${p.data.title.trim().toLowerCase()}`;
      if (evidKeys.has(key)) {
        skipped.evidenceItems++;
        continue;
      }
      evidKeys.add(key);
      // Never auto-grant Verified status during raw backup import without real proof
      const safeStatus =
        p.data.status === 'Verified' && !p.data.evidenceUrl.trim() && !p.data.fileName.trim()
          ? 'Pending Verification'
          : p.data.status;
      await db.insert(evidenceItems).values({
        userId,
        title: p.data.title,
        entityType: p.data.entityType,
        entityId: null,
        evidenceType: p.data.evidenceType,
        status: safeStatus,
        isSelfReported: p.data.isSelfReported,
        evidenceUrl: p.data.evidenceUrl,
        fileName: p.data.fileName,
        notes: p.data.notes,
        capturedDate: p.data.capturedDate,
      });
      imported.evidenceItems++;
    }

    const repKeys = new Set(exReps.map((r) => `${r.periodType}::${r.periodKey}`));
    for (const raw of repList.slice(0, 200)) {
      const p = accountabilityReportSchema.safeParse(raw);
      if (!p.success) {
        skipped.accountabilityReports++;
        continue;
      }
      const key = `${p.data.periodType}::${p.data.periodKey}`;
      if (repKeys.has(key)) {
        skipped.accountabilityReports++;
        continue;
      }
      repKeys.add(key);
      await db.insert(accountabilityReports).values({
        userId,
        periodType: p.data.periodType,
        periodKey: p.data.periodKey,
        rangeStart: p.data.rangeStart,
        rangeEnd: p.data.rangeEnd,
        reflectionWins: p.data.reflectionWins,
        reflectionGaps: p.data.reflectionGaps,
        nextFocus: p.data.nextFocus,
        reportMarkdown: p.data.reportMarkdown,
        snapshotJson: p.data.snapshotJson,
      });
      imported.accountabilityReports++;
    }

    await recordAudit(userId, 'IMPORT_BACKUP', 'account', userId, { imported, skipped });

    res.json({
      applied: true,
      imported,
      skipped,
      totalDetected,
      exportedAt: typeof backup.exportedAt === 'string' ? backup.exportedAt : null,
      source: typeof backup.source === 'string' ? backup.source : 'careeros-backup',
    });
  } catch (error) {
    handleError(res, error, 'Failed to process backup import.');
  }
});
