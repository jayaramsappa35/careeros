import { Router, type Response } from 'express';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  careerGoals,
  dailyPlan24h,
  dailyReviews,
  dayTemplates,
  goalConcepts,
  goalDailyLogs,
  goalDailyPlans,
  hourlyTimeEntries,
  profiles,
  projects,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import {
  ACTIVITY_CATEGORIES,
  type ActivityCategory,
  type DayPlanBlockItem,
  type DayTemplate,
  type HourlyTimeEntry,
  type HourEntryStatus,
  type LearningActivityCategory,
  type TimeEntryChangeLog,
  type TimeTrackerDayResponse,
  type TimeTrackerReportResponse,
  type WrapUpSummary,
} from '../types/timeTracker.ts';
import {
  build24HourSlots,
  buildDailyComparisonSeries,
  CATEGORY_TO_GOAL_KEY,
  computeCategoryTotals,
  getDateRangeForPeriod,
  getIstNowParts,
  GOAL_KEY_TO_CATEGORY,
  isLearningCategory,
  LEARNING_CATEGORIES,
} from '../lib/timeTrackerUtils.ts';
import type { GoalDailyPlanItem } from '../types/personalGoals.ts';

export const timeTrackerRouter = Router();

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.');
const categorySchema = z.enum(ACTIVITY_CATEGORIES);
const uuidOrNullSchema = z.string().uuid().nullable().optional();

const createEntrySchema = z.object({
  entryDate: dateSchema,
  hourSlot: z.number().int().min(0).max(23),
  category: categorySchema,
  activityName: z.string().trim().min(1, 'Activity name is required.').max(120),
  description: z.string().trim().max(2000).default(''),
  durationMinutes: z.number().int().min(1, 'Duration must be at least 1 minute.').max(60, 'Max 60 minutes per hour slot.'),
  startTime: z.string().regex(/^(\d{2}:\d{2})?$/).optional(),
  endTime: z.string().regex(/^(\d{2}:\d{2})?$/).optional(),
  source: z.enum(['manual', 'automatic']).default('manual'),
  linkedGoalId: uuidOrNullSchema,
  linkedConceptId: uuidOrNullSchema,
  linkedProjectId: uuidOrNullSchema,
  clientMutationId: z.string().trim().max(120).optional(),
});

const updateEntrySchema = z.object({
  hourSlot: z.number().int().min(0).max(23).optional(),
  category: categorySchema.optional(),
  activityName: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  durationMinutes: z.number().int().min(0).max(60).optional(),
  startTime: z.string().regex(/^(\d{2}:\d{2})?$/).optional(),
  endTime: z.string().regex(/^(\d{2}:\d{2})?$/).optional(),
  source: z.enum(['manual', 'automatic']).optional(),
  entryStatus: z.enum(['logged', 'unavailable', 'unrecorded']).optional(),
  linkedGoalId: uuidOrNullSchema,
  linkedConceptId: uuidOrNullSchema,
  linkedProjectId: uuidOrNullSchema,
  note: z.string().trim().max(300).optional(),
});

const bulkCreateEntrySchema = z.object({
  entryDate: dateSchema,
  hourSlots: z
    .array(z.number().int().min(0).max(23))
    .min(1, 'Select at least one hour slot.')
    .max(24, 'Maximum 24 hour slots.'),
  category: categorySchema,
  activityName: z.string().trim().min(1, 'Activity name is required.').max(120),
  description: z.string().trim().max(2000).default(''),
  durationMinutes: z.number().int().min(1, 'Duration must be at least 1 minute.').max(60, 'Max 60 minutes per hour slot.'),
  fillRemainingOnly: z.boolean().default(true),
  startTime: z.string().regex(/^(\d{2}:\d{2})?$/).optional(),
  endTime: z.string().regex(/^(\d{2}:\d{2})?$/).optional(),
  source: z.enum(['manual', 'automatic']).default('manual'),
  linkedGoalId: uuidOrNullSchema,
  linkedConceptId: uuidOrNullSchema,
  linkedProjectId: uuidOrNullSchema,
  clientMutationIdPrefix: z.string().trim().max(90).optional(),
});

const markHourSchema = z.object({
  entryDate: dateSchema,
  hourSlot: z.number().int().min(0).max(23),
  status: z.enum(['unavailable', 'unrecorded']),
  reason: z.string().trim().max(400).default(''),
  clientMutationId: z.string().trim().max(120).optional(),
});

const syncBatchSchema = z.object({
  mutations: z
    .array(
      z.object({
        op: z.enum(['create', 'update', 'delete', 'mark']),
        clientMutationId: z.string().trim().max(120).optional(),
        id: z.string().trim().max(120).optional(),
        payload: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .max(100),
});

function handleError(res: Response, err: unknown, message: string) {
  console.error(message, err);
  res.status(500).json({ error: message });
}

function serializeEntry(
  row: typeof hourlyTimeEntries.$inferSelect,
  projectTitleMap?: Map<string, string>,
): HourlyTimeEntry {
  return {
    id: row.id,
    entryDate: row.entryDate,
    hourSlot: row.hourSlot,
    entryStatus: (row.entryStatus as HourEntryStatus) || 'logged',
    category: row.category as ActivityCategory,
    activityName: row.activityName,
    description: row.description,
    durationMinutes: row.durationMinutes,
    startTime: row.startTime || '',
    endTime: row.endTime || '',
    source: row.source === 'automatic' ? 'automatic' : 'manual',
    linkedGoalId: row.linkedGoalId,
    linkedConceptId: row.linkedConceptId,
    linkedProjectId: row.linkedProjectId ?? null,
    linkedProjectTitle: row.linkedProjectId && projectTitleMap ? projectTitleMap.get(row.linkedProjectId) ?? null : null,
    changeHistory: Array.isArray(row.changeHistoryJson) ? (row.changeHistoryJson as TimeEntryChangeLog[]) : [],
    clientMutationId: row.clientMutationId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function snapshotOf(e: {
  hourSlot: number;
  category: string;
  activityName: string;
  description: string;
  durationMinutes: number;
  entryStatus: string;
  linkedConceptId: string | null;
}) {
  return {
    hourSlot: e.hourSlot,
    category: e.category as ActivityCategory,
    activityName: e.activityName,
    description: e.description,
    durationMinutes: e.durationMinutes,
    entryStatus: e.entryStatus as HourEntryStatus,
    linkedConceptId: e.linkedConceptId,
  };
}

async function resolveUserGoalMap(userId: string) {
  const rows = await db
    .select({ id: careerGoals.id, goalKey: careerGoals.goalKey, title: careerGoals.title })
    .from(careerGoals)
    .where(eq(careerGoals.userId, userId));
  const byKey = new Map<string, { id: string; goalKey: string; title: string }>();
  for (const r of rows) {
    if (r.goalKey) byKey.set(r.goalKey, r);
  }
  return { rows, byKey };
}

/**
 * Applies a minute delta to goal_daily_logs and (optionally) goal_concepts.
 * Strictly ONLY updates timeSpentMinutes / actualMinutes / lastStudiedAt.
 * NEVER auto-marks any concept as Completed.
 * NEVER adds 'Others' category time to any learning goal.
 */
async function applyLearningMinuteDelta(params: {
  userId: string;
  goalId: string | null;
  entryDate: string;
  deltaMinutes: number;
  linkedConceptId: string | null;
  activitySummary?: string;
}) {
  const { userId, goalId, entryDate, deltaMinutes, linkedConceptId, activitySummary } = params;
  if (!goalId || deltaMinutes === 0) return;

  const existingLogs = await db
    .select()
    .from(goalDailyLogs)
    .where(
      and(
        eq(goalDailyLogs.userId, userId),
        eq(goalDailyLogs.goalId, goalId),
        eq(goalDailyLogs.logDate, entryDate),
      ),
    );

  if (existingLogs.length > 0) {
    const log = existingLogs[0];
    const nextMins = Math.max(0, log.timeSpentMinutes + deltaMinutes);
    await db
      .update(goalDailyLogs)
      .set({
        timeSpentMinutes: nextMins,
        updatedAt: new Date(),
      })
      .where(eq(goalDailyLogs.id, log.id));
  } else if (deltaMinutes > 0) {
    await db.insert(goalDailyLogs).values({
      userId,
      goalId,
      logDate: entryDate,
      timeSpentMinutes: deltaMinutes,
      actualLearnedText: activitySummary ? activitySummary.slice(0, 500) : '',
    });
  }

  if (linkedConceptId) {
    const [concept] = await db
      .select()
      .from(goalConcepts)
      .where(and(eq(goalConcepts.id, linkedConceptId), eq(goalConcepts.userId, userId)));
    if (concept) {
      const nextActual = Math.max(0, concept.actualMinutes + deltaMinutes);
      await db
        .update(goalConcepts)
        .set({
          actualMinutes: nextActual,
          lastStudiedAt: deltaMinutes > 0 ? new Date() : concept.lastStudiedAt,
          updatedAt: new Date(),
        })
        .where(eq(goalConcepts.id, concept.id));
    }
  }
}

async function getRemainingHourMinutes(
  userId: string,
  entryDate: string,
  hourSlot: number,
  excludeEntryId?: string,
): Promise<number> {
  const existing = await db
    .select({ id: hourlyTimeEntries.id, durationMinutes: hourlyTimeEntries.durationMinutes, entryStatus: hourlyTimeEntries.entryStatus })
    .from(hourlyTimeEntries)
    .where(
      and(
        eq(hourlyTimeEntries.userId, userId),
        eq(hourlyTimeEntries.entryDate, entryDate),
        eq(hourlyTimeEntries.hourSlot, hourSlot),
      ),
    );
  const used = existing
    .filter((r) => r.entryStatus === 'logged' && r.id !== excludeEntryId)
    .reduce((sum, r) => sum + Math.max(0, r.durationMinutes), 0);
  return Math.max(0, 60 - used);
}

async function validateConceptOwnership(
  userId: string,
  conceptId: string | null | undefined,
): Promise<string | null> {
  if (!conceptId) return null;
  const [row] = await db
    .select({ id: goalConcepts.id })
    .from(goalConcepts)
    .where(and(eq(goalConcepts.id, conceptId), eq(goalConcepts.userId, userId)));
  return row ? row.id : null;
}

async function validateProjectOwnership(
  userId: string,
  projectId: string | null | undefined,
): Promise<string | null> {
  if (!projectId) return null;
  const [row] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  return row ? row.id : null;
}

async function touchProjectActivity(userId: string, projectId: string | null) {
  if (!projectId) return;
  await db
    .update(projects)
    .set({ updatedAt: new Date() })
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
}

async function resolveLinkedGoalId(
  userId: string,
  category: ActivityCategory,
  requestedGoalId: string | null | undefined,
  byKey: Map<string, { id: string; goalKey: string; title: string }>,
  allRows: Array<{ id: string; goalKey: string | null; title: string }>,
): Promise<string | null> {
  if (requestedGoalId) {
    const owned = allRows.find((g) => g.id === requestedGoalId);
    if (owned) return owned.id;
  }
  const goalKey = CATEGORY_TO_GOAL_KEY[category];
  return goalKey ? byKey.get(goalKey)?.id ?? null : null;
}

export async function createBulkTimeEntries(
  userId: string,
  input: z.infer<typeof bulkCreateEntrySchema>,
): Promise<{
  createdCount: number;
  duplicateCount: number;
  skippedCount: number;
  totalMinutesAdded: number;
  createdIds: string[];
  entries: HourlyTimeEntry[];
  skipped: Array<{ hourSlot: number; reason: string }>;
}> {
  const uniqueSlots = Array.from(new Set(input.hourSlots)).sort((a, b) => a - b);
  const { rows: goalRows, byKey } = await resolveUserGoalMap(userId);
  const linkedGoalId = await resolveLinkedGoalId(userId, input.category, input.linkedGoalId, byKey, goalRows);
  const linkedConceptId =
    isLearningCategory(input.category) || linkedGoalId
      ? await validateConceptOwnership(userId, input.linkedConceptId)
      : null;
  const linkedProjectId = await validateProjectOwnership(userId, input.linkedProjectId);

  const txOutcome = await db.transaction(async (tx) => {
    const createdRows: Array<typeof hourlyTimeEntries.$inferSelect> = [];
    const skipped: Array<{ hourSlot: number; reason: string }> = [];
    let duplicateCount = 0;
    let totalMinutesAdded = 0;
    const nowIso = new Date().toISOString();

    for (const slot of uniqueSlots) {
      const rawMutId = input.clientMutationIdPrefix ? `${input.clientMutationIdPrefix}-h${slot}` : null;
      const scopedMutId = rawMutId
        ? rawMutId.startsWith(`${userId}:`)
          ? rawMutId
          : `${userId}:${rawMutId}`
        : null;

      if (scopedMutId) {
        const [dup] = await tx
          .select()
          .from(hourlyTimeEntries)
          .where(
            and(
              eq(hourlyTimeEntries.userId, userId),
              eq(hourlyTimeEntries.clientMutationId, scopedMutId),
            ),
          )
          .limit(1);
        if (dup) {
          duplicateCount++;
          createdRows.push(dup);
          continue;
        }
      }

      const existingInSlot = await tx
        .select({
          id: hourlyTimeEntries.id,
          durationMinutes: hourlyTimeEntries.durationMinutes,
          entryStatus: hourlyTimeEntries.entryStatus,
        })
        .from(hourlyTimeEntries)
        .where(
          and(
            eq(hourlyTimeEntries.userId, userId),
            eq(hourlyTimeEntries.entryDate, input.entryDate),
            eq(hourlyTimeEntries.hourSlot, slot),
          ),
        );

      const used = existingInSlot
        .filter((r) => r.entryStatus === 'logged')
        .reduce((sum, r) => sum + Math.max(0, r.durationMinutes), 0);
      const remaining = Math.max(0, 60 - used);

      if (remaining <= 0) {
        skipped.push({
          hourSlot: slot,
          reason: `${String(slot).padStart(2, '0')}:00 is already full (60/60m).`,
        });
        continue;
      }

      let minsToLog = input.durationMinutes;
      if (minsToLog > remaining) {
        if (!input.fillRemainingOnly) {
          skipped.push({
            hourSlot: slot,
            reason: `Only ${remaining}m left in ${String(slot).padStart(2, '0')}:00.`,
          });
          continue;
        }
        minsToLog = remaining;
      }

      // Clear placeholder markers atomically so real logged work replaces them
      for (const ex of existingInSlot) {
        if (ex.entryStatus === 'unrecorded' || ex.entryStatus === 'unavailable') {
          await tx
            .delete(hourlyTimeEntries)
            .where(and(eq(hourlyTimeEntries.id, ex.id), eq(hourlyTimeEntries.userId, userId)));
        }
      }

      const initialHistory: TimeEntryChangeLog[] = [
        {
          at: nowIso,
          action: 'created',
          note: uniqueSlots.length > 1 ? `Bulk logged across ${uniqueSlots.length} hours` : undefined,
          next: {
            hourSlot: slot,
            category: input.category,
            activityName: input.activityName,
            description: input.description,
            durationMinutes: minsToLog,
            entryStatus: 'logged',
            linkedConceptId,
          },
        },
      ];

      const [row] = await tx
        .insert(hourlyTimeEntries)
        .values({
          userId,
          entryDate: input.entryDate,
          hourSlot: slot,
          entryStatus: 'logged',
          category: input.category,
          activityName: input.activityName,
          description: input.description,
          durationMinutes: minsToLog,
          startTime: input.startTime || '',
          endTime: input.endTime || '',
          source: input.source || 'manual',
          linkedGoalId,
          linkedConceptId,
          linkedProjectId,
          changeHistoryJson: initialHistory,
          clientMutationId: scopedMutId,
        })
        .onConflictDoNothing({ target: [hourlyTimeEntries.userId, hourlyTimeEntries.clientMutationId] })
        .returning();

      if (!row && scopedMutId) {
        const [existingDup] = await tx
          .select()
          .from(hourlyTimeEntries)
          .where(
            and(
              eq(hourlyTimeEntries.userId, userId),
              eq(hourlyTimeEntries.clientMutationId, scopedMutId),
            ),
          )
          .limit(1);
        if (existingDup) {
          duplicateCount++;
          createdRows.push(existingDup);
        }
        continue;
      }

      if (row) {
        createdRows.push(row);
        totalMinutesAdded += minsToLog;
      }
    }

    return { createdRows, skipped, duplicateCount, totalMinutesAdded };
  });

  if (linkedGoalId && txOutcome.totalMinutesAdded > 0) {
    await applyLearningMinuteDelta({
      userId,
      goalId: linkedGoalId,
      entryDate: input.entryDate,
      deltaMinutes: txOutcome.totalMinutesAdded,
      linkedConceptId,
      activitySummary: `${input.activityName}${input.description ? `: ${input.description}` : ''}`,
    });
  }
  if (linkedProjectId && txOutcome.totalMinutesAdded > 0) {
    await touchProjectActivity(userId, linkedProjectId);
  }

  return {
    createdCount: txOutcome.createdRows.length - txOutcome.duplicateCount,
    duplicateCount: txOutcome.duplicateCount,
    skippedCount: txOutcome.skipped.length,
    totalMinutesAdded: txOutcome.totalMinutesAdded,
    createdIds: txOutcome.createdRows.map((r) => r.id),
    entries: txOutcome.createdRows.map((r) => serializeEntry(r)),
    skipped: txOutcome.skipped,
  };
}

// ── GET /api/v1/time-tracker/day?date=YYYY-MM-DD ─────────────────────────────
timeTrackerRouter.get('/time-tracker/day', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const nowIst = getIstNowParts();
    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : nowIst.date;
    const parsedDate = dateSchema.safeParse(rawDate);
    if (!parsedDate.success) {
      res.status(400).json({ error: 'Invalid date parameter. Use YYYY-MM-DD.' });
      return;
    }
    const date = parsedDate.data;
    const { start: weekStart, end: weekEnd } = getDateRangeForPeriod('weekly', date);

    const [entryRows, goalMap, conceptRows, planRows, projectRows, weekRows, profileRows] = await Promise.all([
      db
        .select()
        .from(hourlyTimeEntries)
        .where(and(eq(hourlyTimeEntries.userId, userId), eq(hourlyTimeEntries.entryDate, date)))
        .orderBy(asc(hourlyTimeEntries.hourSlot), asc(hourlyTimeEntries.createdAt)),
      resolveUserGoalMap(userId),
      db
        .select({
          id: goalConcepts.id,
          goalId: goalConcepts.goalId,
          title: goalConcepts.title,
          status: goalConcepts.status,
        })
        .from(goalConcepts)
        .where(eq(goalConcepts.userId, userId))
        .orderBy(asc(goalConcepts.sortOrder)),
      db
        .select()
        .from(goalDailyPlans)
        .where(and(eq(goalDailyPlans.userId, userId), eq(goalDailyPlans.planDate, date))),
      db
        .select({
          id: projects.id,
          title: projects.title,
          status: projects.status,
        })
        .from(projects)
        .where(eq(projects.userId, userId))
        .orderBy(desc(projects.updatedAt)),
      db
        .select({
          entryStatus: hourlyTimeEntries.entryStatus,
          category: hourlyTimeEntries.category,
          durationMinutes: hourlyTimeEntries.durationMinutes,
          linkedProjectId: hourlyTimeEntries.linkedProjectId,
        })
        .from(hourlyTimeEntries)
        .where(
          and(
            eq(hourlyTimeEntries.userId, userId),
            gte(hourlyTimeEntries.entryDate, weekStart),
            lte(hourlyTimeEntries.entryDate, weekEnd),
          ),
        ),
      db
        .select({ weeklyStudyGoalHours: profiles.weeklyStudyGoalHours })
        .from(profiles)
        .where(eq(profiles.userId, userId))
        .limit(1),
    ]);

    const projectTitleMap = new Map<string, string>();
    for (const p of projectRows) projectTitleMap.set(p.id, p.title);

    const entries = entryRows.map((r) => serializeEntry(r, projectTitleMap));
    const {
      slots,
      accountedHoursCount,
      pendingHoursCount,
      unrecordedHoursCount,
      unavailableHoursCount,
    } = build24HourSlots(date, entries);

    const categoryTotals = computeCategoryTotals(entries);
    const totalRecordedMinutes = categoryTotals.reduce((s, c) => s + c.minutes, 0);
    const totalLearningMinutes = categoryTotals
      .filter((c) => c.isLearning)
      .reduce((s, c) => s + c.minutes, 0);
    const totalOthersMinutes = categoryTotals
      .filter((c) => !c.isLearning)
      .reduce((s, c) => s + c.minutes, 0);

    const goalKeyById = new Map<string, string>();
    for (const g of goalMap.rows) goalKeyById.set(g.id, g.goalKey);

    const learningGoals = goalMap.rows.filter((g) => Boolean(GOAL_KEY_TO_CATEGORY[g.goalKey]));
    const concepts = conceptRows
      .filter((c) => Boolean(GOAL_KEY_TO_CATEGORY[goalKeyById.get(c.goalId) || '']))
      .map((c) => ({
        id: c.id,
        goalId: c.goalId,
        goalKey: goalKeyById.get(c.goalId) || '',
        title: c.title,
        status: c.status,
      }));

    // Weekly summary (target hours vs logged learning minutes + project breakdown)
    const weeklyTargetHours = Math.max(1, profileRows[0]?.weeklyStudyGoalHours ?? 10);
    let weeklyLearningMinutes = 0;
    let weeklyTotalMinutes = 0;
    const projectMinutesMap = new Map<string, number>();
    for (const wr of weekRows) {
      if (wr.entryStatus !== 'logged' || wr.durationMinutes <= 0) continue;
      weeklyTotalMinutes += wr.durationMinutes;
      if (isLearningCategory(wr.category as ActivityCategory)) {
        weeklyLearningMinutes += wr.durationMinutes;
      }
      if (wr.linkedProjectId) {
        projectMinutesMap.set(
          wr.linkedProjectId,
          (projectMinutesMap.get(wr.linkedProjectId) || 0) + wr.durationMinutes,
        );
      }
    }
    const projectsBreakdown = Array.from(projectMinutesMap.entries())
      .map(([projectId, minutes]) => ({
        projectId,
        title: projectTitleMap.get(projectId) || 'Linked Project',
        minutes,
      }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 6);
    const weeklyCompletionPct = Math.min(
      100,
      Math.round((weeklyLearningMinutes / (weeklyTargetHours * 60)) * 100),
    );

    const rawPlan = planRows[0];
    const planItems = rawPlan && Array.isArray(rawPlan.itemsJson)
      ? (rawPlan.itemsJson as GoalDailyPlanItem[]).filter((it) => Boolean(GOAL_KEY_TO_CATEGORY[it.goalKey]))
      : [];

    const payload: TimeTrackerDayResponse = {
      date,
      timezone: 'Asia/Kolkata',
      nowDate: nowIst.date,
      nowHour: nowIst.hour,
      slots,
      entries,
      categoryTotals,
      totalRecordedMinutes,
      totalLearningMinutes,
      totalOthersMinutes,
      accountedHoursCount,
      pendingHoursCount,
      unrecordedHoursCount,
      unavailableHoursCount,
      concepts,
      goals: learningGoals,
      projects: projectRows,
      weeklySummary: {
        weekStart,
        weekEnd,
        targetHours: weeklyTargetHours,
        loggedLearningMinutes: weeklyLearningMinutes,
        loggedTotalMinutes: weeklyTotalMinutes,
        completionPct: weeklyCompletionPct,
        projectsBreakdown,
      },
      dailyPlan: rawPlan
        ? {
            planDate: rawPlan.planDate,
            availableMinutes: rawPlan.availableMinutes,
            plannedTotalMinutes: planItems.reduce((s, it) => s + (it.plannedMinutes || 0), 0),
            items: planItems.map((it) => ({
              id: it.id,
              goalId: it.goalId,
              goalKey: it.goalKey,
              goalTitle: it.goalTitle,
              conceptId: it.conceptId ?? null,
              title: it.title,
              plannedMinutes: it.plannedMinutes,
              done: it.done,
            })),
          }
        : null,
    };

    res.json(payload);
  } catch (err) {
    handleError(res, err, 'Failed to load 24-hour time tracker.');
  }
});

// ── POST /api/v1/time-tracker/entries ────────────────────────────────────────
timeTrackerRouter.post('/time-tracker/entries', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const parsed = createEntrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid activity entry.' });
      return;
    }
    const input = parsed.data;

    const scopedMutId = input.clientMutationId
      ? input.clientMutationId.startsWith(`${userId}:`)
        ? input.clientMutationId
        : `${userId}:${input.clientMutationId}`
      : null;

    // Idempotency check for offline sync replays
    if (scopedMutId) {
      const [existing] = await db
        .select()
        .from(hourlyTimeEntries)
        .where(
          and(
            eq(hourlyTimeEntries.userId, userId),
            eq(hourlyTimeEntries.clientMutationId, scopedMutId),
          ),
        );
      if (existing) {
        res.status(200).json({ id: existing.id, entry: serializeEntry(existing), deduplicated: true });
        return;
      }
    }

    const remaining = await getRemainingHourMinutes(userId, input.entryDate, input.hourSlot);
    if (input.durationMinutes > remaining) {
      res.status(400).json({
        error: `Only ${remaining} minute(s) remain in ${String(input.hourSlot).padStart(2, '0')}:00. Adjust duration or edit existing entries in that hour.`,
      });
      return;
    }

    const { rows: goalRows, byKey } = await resolveUserGoalMap(userId);
    const linkedGoalId = await resolveLinkedGoalId(userId, input.category, input.linkedGoalId, byKey, goalRows);
    const linkedConceptId =
      isLearningCategory(input.category) || linkedGoalId
        ? await validateConceptOwnership(userId, input.linkedConceptId)
        : null;
    const linkedProjectId = await validateProjectOwnership(userId, input.linkedProjectId);

    const nowIso = new Date().toISOString();
    const initialHistory: TimeEntryChangeLog[] = [
      {
        at: nowIso,
        action: 'created',
        next: {
          hourSlot: input.hourSlot,
          category: input.category,
          activityName: input.activityName,
          description: input.description,
          durationMinutes: input.durationMinutes,
          entryStatus: 'logged',
          linkedConceptId,
        },
      },
    ];

    const txRes = await db.transaction(async (tx) => {
      // Clear placeholder unavailable/unrecorded markers atomically so real logged work replaces them
      await tx
        .delete(hourlyTimeEntries)
        .where(
          and(
            eq(hourlyTimeEntries.userId, userId),
            eq(hourlyTimeEntries.entryDate, input.entryDate),
            eq(hourlyTimeEntries.hourSlot, input.hourSlot),
            eq(hourlyTimeEntries.entryStatus, 'unrecorded'),
          ),
        );
      await tx
        .delete(hourlyTimeEntries)
        .where(
          and(
            eq(hourlyTimeEntries.userId, userId),
            eq(hourlyTimeEntries.entryDate, input.entryDate),
            eq(hourlyTimeEntries.hourSlot, input.hourSlot),
            eq(hourlyTimeEntries.entryStatus, 'unavailable'),
          ),
        );

      const inserted = await tx
        .insert(hourlyTimeEntries)
        .values({
          userId,
          entryDate: input.entryDate,
          hourSlot: input.hourSlot,
          entryStatus: 'logged',
          category: input.category,
          activityName: input.activityName,
          description: input.description,
          durationMinutes: input.durationMinutes,
          startTime: input.startTime || '',
          endTime: input.endTime || '',
          source: input.source || 'manual',
          linkedGoalId,
          linkedConceptId,
          linkedProjectId,
          changeHistoryJson: initialHistory,
          clientMutationId: scopedMutId,
        })
        .onConflictDoNothing({ target: [hourlyTimeEntries.userId, hourlyTimeEntries.clientMutationId] })
        .returning();

      if (inserted.length === 0 && scopedMutId) {
        const [dup] = await tx
          .select()
          .from(hourlyTimeEntries)
          .where(
            and(
              eq(hourlyTimeEntries.userId, userId),
              eq(hourlyTimeEntries.clientMutationId, scopedMutId),
            ),
          )
          .limit(1);
        return { row: dup, deduplicated: true };
      }

      return { row: inserted[0], deduplicated: false };
    });

    if (txRes.deduplicated && txRes.row) {
      res.status(200).json({ id: txRes.row.id, entry: serializeEntry(txRes.row), deduplicated: true });
      return;
    }

    const created = txRes.row;
    if (!created) {
      res.status(500).json({ error: 'Database did not return the created entry.' });
      return;
    }

    if (linkedGoalId) {
      await applyLearningMinuteDelta({
        userId,
        goalId: linkedGoalId,
        entryDate: input.entryDate,
        deltaMinutes: input.durationMinutes,
        linkedConceptId,
        activitySummary: `${input.activityName}${input.description ? `: ${input.description}` : ''}`,
      });
    }
    if (linkedProjectId) {
      await touchProjectActivity(userId, linkedProjectId);
    }

    res.status(201).json({ id: created.id, entry: serializeEntry(created) });
  } catch (err) {
    handleError(res, err, 'Failed to save activity entry.');
  }
});

// ── POST /api/v1/time-tracker/entries/bulk ───────────────────────────────────
timeTrackerRouter.post('/time-tracker/entries/bulk', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const parsed = bulkCreateEntrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bulk entry payload.' });
      return;
    }

    const result = await createBulkTimeEntries(userId, parsed.data);
    if (result.createdCount === 0 && result.duplicateCount === 0 && result.skippedCount > 0) {
      res.status(400).json({
        error: result.skipped[0]?.reason || 'All selected hour slots are already full.',
        ...result,
      });
      return;
    }

    res.status(result.createdCount > 0 ? 201 : 200).json(result);
  } catch (err) {
    handleError(res, err, 'Failed to save entries across multiple hours.');
  }
});

// ── PATCH /api/v1/time-tracker/entries/:id ───────────────────────────────────
timeTrackerRouter.patch('/time-tracker/entries/:id', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const id = req.params.id;
    if (!z.string().uuid().safeParse(id).success) {
      res.status(400).json({ error: 'Invalid entry ID.' });
      return;
    }

    const parsed = updateEntrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
      return;
    }
    const patch = parsed.data;

    const [existing] = await db
      .select()
      .from(hourlyTimeEntries)
      .where(and(eq(hourlyTimeEntries.id, id), eq(hourlyTimeEntries.userId, userId)));
    if (!existing) {
      res.status(404).json({ error: 'Activity entry not found.' });
      return;
    }

    const nextHourSlot = patch.hourSlot ?? existing.hourSlot;
    const nextCategory = (patch.category ?? existing.category) as ActivityCategory;
    const nextStatus = (patch.entryStatus ?? existing.entryStatus) as HourEntryStatus;
    const nextDuration =
      nextStatus === 'logged'
        ? Math.max(1, patch.durationMinutes ?? (existing.durationMinutes || 15))
        : 0;
    const nextActivityName = patch.activityName ?? existing.activityName;
    const nextDescription = patch.description ?? existing.description;

    if (nextStatus === 'logged') {
      const remaining = await getRemainingHourMinutes(userId, existing.entryDate, nextHourSlot, existing.id);
      if (nextDuration > remaining) {
        res.status(400).json({
          error: `Only ${remaining} minute(s) available in ${String(nextHourSlot).padStart(2, '0')}:00.`,
        });
        return;
      }
    }

    const { rows: goalRows, byKey } = await resolveUserGoalMap(userId);
    const requestedGoalId = patch.linkedGoalId === undefined ? existing.linkedGoalId : patch.linkedGoalId;
    const nextGoalId =
      nextStatus === 'logged'
        ? await resolveLinkedGoalId(userId, nextCategory, requestedGoalId, byKey, goalRows)
        : null;
    const rawConcept = patch.linkedConceptId === undefined ? existing.linkedConceptId : patch.linkedConceptId;
    const nextConceptId =
      nextStatus === 'logged' && (isLearningCategory(nextCategory) || nextGoalId)
        ? await validateConceptOwnership(userId, rawConcept)
        : null;
    const rawProject = patch.linkedProjectId === undefined ? existing.linkedProjectId : patch.linkedProjectId;
    const nextProjectId =
      nextStatus === 'logged' ? await validateProjectOwnership(userId, rawProject) : null;
    const nextStartTime = patch.startTime === undefined ? existing.startTime : patch.startTime;
    const nextEndTime = patch.endTime === undefined ? existing.endTime : patch.endTime;
    const nextSource = patch.source ?? existing.source;

    const prevHistory = Array.isArray(existing.changeHistoryJson)
      ? (existing.changeHistoryJson as TimeEntryChangeLog[])
      : [];
    const nextHistory: TimeEntryChangeLog[] = [
      ...prevHistory,
      {
        at: new Date().toISOString(),
        action: 'updated',
        note: patch.note,
        previous: snapshotOf(existing),
        next: {
          hourSlot: nextHourSlot,
          category: nextCategory,
          activityName: nextActivityName,
          description: nextDescription,
          durationMinutes: nextDuration,
          entryStatus: nextStatus,
          linkedConceptId: nextConceptId,
        },
      },
    ];

    const [updated] = await db
      .update(hourlyTimeEntries)
      .set({
        hourSlot: nextHourSlot,
        category: nextCategory,
        activityName: nextActivityName,
        description: nextDescription,
        durationMinutes: nextDuration,
        startTime: nextStartTime,
        endTime: nextEndTime,
        source: nextSource,
        entryStatus: nextStatus,
        linkedGoalId: nextGoalId,
        linkedConceptId: nextConceptId,
        linkedProjectId: nextProjectId,
        changeHistoryJson: nextHistory,
        updatedAt: new Date(),
      })
      .where(and(eq(hourlyTimeEntries.id, existing.id), eq(hourlyTimeEntries.userId, userId)))
      .returning();
    if (nextProjectId) {
      await touchProjectActivity(userId, nextProjectId);
    }

    // Reverse old learning minutes and apply new learning minutes accurately
    if (existing.entryStatus === 'logged' && existing.linkedGoalId && existing.durationMinutes > 0) {
      await applyLearningMinuteDelta({
        userId,
        goalId: existing.linkedGoalId,
        entryDate: existing.entryDate,
        deltaMinutes: -existing.durationMinutes,
        linkedConceptId: existing.linkedConceptId,
      });
    }
    if (nextStatus === 'logged' && nextGoalId && nextDuration > 0) {
      await applyLearningMinuteDelta({
        userId,
        goalId: nextGoalId,
        entryDate: existing.entryDate,
        deltaMinutes: nextDuration,
        linkedConceptId: nextConceptId,
      });
    }

    res.json({ id: updated.id, entry: serializeEntry(updated) });
  } catch (err) {
    handleError(res, err, 'Failed to update activity entry.');
  }
});

// ── DELETE /api/v1/time-tracker/entries/:id ──────────────────────────────────
timeTrackerRouter.delete('/time-tracker/entries/:id', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const id = req.params.id;
    if (!z.string().uuid().safeParse(id).success) {
      res.status(400).json({ error: 'Invalid entry ID.' });
      return;
    }

    const [existing] = await db
      .delete(hourlyTimeEntries)
      .where(and(eq(hourlyTimeEntries.id, id), eq(hourlyTimeEntries.userId, userId)))
      .returning();

    if (!existing) {
      res.status(404).json({ error: 'Activity entry not found.' });
      return;
    }

    if (existing.entryStatus === 'logged' && existing.linkedGoalId && existing.durationMinutes > 0) {
      await applyLearningMinuteDelta({
        userId,
        goalId: existing.linkedGoalId,
        entryDate: existing.entryDate,
        deltaMinutes: -existing.durationMinutes,
        linkedConceptId: existing.linkedConceptId,
      });
    }

    res.json({ deleted: true, id: existing.id });
  } catch (err) {
    handleError(res, err, 'Failed to delete activity entry.');
  }
});

// ── POST /api/v1/time-tracker/hours/mark ─────────────────────────────────────
timeTrackerRouter.post('/time-tracker/hours/mark', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const parsed = markHourSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid hour mark.' });
      return;
    }
    const { entryDate, hourSlot, status, reason, clientMutationId } = parsed.data;

    const scopedMutId = clientMutationId
      ? clientMutationId.startsWith(`${userId}:`)
        ? clientMutationId
        : `${userId}:${clientMutationId}`
      : null;

    if (scopedMutId) {
      const [existing] = await db
        .select()
        .from(hourlyTimeEntries)
        .where(
          and(
            eq(hourlyTimeEntries.userId, userId),
            eq(hourlyTimeEntries.clientMutationId, scopedMutId),
          ),
        );
      if (existing) {
        res.json({ id: existing.id, entry: serializeEntry(existing), deduplicated: true });
        return;
      }
    }

    // Do not overwrite already-logged entries for that hour
    const existingLogged = await db
      .select()
      .from(hourlyTimeEntries)
      .where(
        and(
          eq(hourlyTimeEntries.userId, userId),
          eq(hourlyTimeEntries.entryDate, entryDate),
          eq(hourlyTimeEntries.hourSlot, hourSlot),
        ),
      );
    if (existingLogged.some((r) => r.entryStatus === 'logged')) {
      res.status(400).json({ error: 'This hour already has logged activities. Remove them first to mark it unavailable/unrecorded.' });
      return;
    }

    const label = status === 'unavailable' ? 'Unavailable' : 'Not recorded';
    const created = await db.transaction(async (tx) => {
      for (const row of existingLogged) {
        await tx.delete(hourlyTimeEntries).where(and(eq(hourlyTimeEntries.id, row.id), eq(hourlyTimeEntries.userId, userId)));
      }
      const [row] = await tx
        .insert(hourlyTimeEntries)
        .values({
          userId,
          entryDate,
          hourSlot,
          entryStatus: status,
          category: 'Others',
          activityName: label,
          description: reason,
          durationMinutes: 0,
          linkedGoalId: null,
          linkedConceptId: null,
          changeHistoryJson: [
            {
              at: new Date().toISOString(),
              action: 'marked',
              note: reason || `Marked as ${label}`,
              next: {
                hourSlot,
                category: 'Others',
                activityName: label,
                description: reason,
                durationMinutes: 0,
                entryStatus: status,
                linkedConceptId: null,
              },
            },
          ],
          clientMutationId: scopedMutId,
        })
        .returning();
      return row;
    });

    res.status(201).json({ id: created.id, entry: serializeEntry(created) });
  } catch (err) {
    handleError(res, err, 'Failed to mark hour slot.');
  }
});

// ── GET /api/v1/time-tracker/history ─────────────────────────────────────────
timeTrackerRouter.get('/time-tracker/history', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const nowIst = getIstNowParts();
    const startRaw = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const endRaw = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : nowIst.date;
    const catRaw = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const conditions = [eq(hourlyTimeEntries.userId, userId)];
    if (dateSchema.safeParse(startRaw).success) {
      conditions.push(gte(hourlyTimeEntries.entryDate, startRaw));
    }
    if (dateSchema.safeParse(endRaw).success) {
      conditions.push(lte(hourlyTimeEntries.entryDate, endRaw));
    }
    if (catRaw && catRaw !== 'All' && categorySchema.safeParse(catRaw).success) {
      conditions.push(eq(hourlyTimeEntries.category, catRaw));
    }

    const rows = await db
      .select()
      .from(hourlyTimeEntries)
      .where(and(...conditions))
      .orderBy(desc(hourlyTimeEntries.entryDate), desc(hourlyTimeEntries.hourSlot), desc(hourlyTimeEntries.createdAt))
      .limit(300);

    const projRows = await db
      .select({ id: projects.id, title: projects.title })
      .from(projects)
      .where(eq(projects.userId, userId));
    const projMap = new Map<string, string>();
    for (const p of projRows) projMap.set(p.id, p.title);

    let items = rows.map((r) => serializeEntry(r, projMap));
    if (q) {
      items = items.filter(
        (e) =>
          e.activityName.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q),
      );
    }

    res.json({ items });
  } catch (err) {
    handleError(res, err, 'Failed to load activity history.');
  }
});

// ── GET /api/v1/time-tracker/report?period=daily|weekly|monthly&date=YYYY-MM-DD
timeTrackerRouter.get('/time-tracker/report', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const nowIst = getIstNowParts();
    const periodRaw = typeof req.query.period === 'string' ? req.query.period : 'daily';
    const period: 'daily' | 'weekly' | 'monthly' =
      periodRaw === 'weekly' || periodRaw === 'monthly' ? periodRaw : 'daily';
    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : nowIst.date;
    const anchorDate = dateSchema.safeParse(rawDate).success ? rawDate : nowIst.date;

    const { start, end, dates } = getDateRangeForPeriod(period, anchorDate);

    const [entryRows, goalMap, conceptRows, logRows] = await Promise.all([
      db
        .select()
        .from(hourlyTimeEntries)
        .where(
          and(
            eq(hourlyTimeEntries.userId, userId),
            gte(hourlyTimeEntries.entryDate, start),
            lte(hourlyTimeEntries.entryDate, end),
          ),
        )
        .orderBy(desc(hourlyTimeEntries.entryDate), desc(hourlyTimeEntries.hourSlot), desc(hourlyTimeEntries.createdAt)),
      resolveUserGoalMap(userId),
      db.select().from(goalConcepts).where(eq(goalConcepts.userId, userId)),
      db
        .select()
        .from(goalDailyLogs)
        .where(
          and(
            eq(goalDailyLogs.userId, userId),
            gte(goalDailyLogs.logDate, start),
            lte(goalDailyLogs.logDate, end),
          ),
        ),
    ]);

    const entries = entryRows.map((r) => serializeEntry(r));
    const loggedEntries = entries.filter((e) => e.entryStatus === 'logged');
    const categoryTotals = computeCategoryTotals(entries);
    const totalRecordedMinutes = categoryTotals.reduce((s, c) => s + c.minutes, 0);
    const totalLearningMinutes = categoryTotals
      .filter((c) => c.isLearning)
      .reduce((s, c) => s + c.minutes, 0);
    const totalOthersMinutes = categoryTotals
      .filter((c) => !c.isLearning)
      .reduce((s, c) => s + c.minutes, 0);

    const dailySeries = buildDailyComparisonSeries(dates, entries);
    const activeDaysCount = dailySeries.filter((d) => d.learningMinutes > 0).length;
    const elapsedDays = dates.filter((d) => d <= nowIst.date).length || 1;
    const consistencyPct = Math.min(100, Math.round((activeDaysCount / elapsedDays) * 100));

    const topLearning = [...categoryTotals]
      .filter((c) => c.isLearning && c.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes)[0];

    // Missed hours for the anchor day (daily) or across elapsed days in range
    const missedHourLabels: string[] = [];
    if (period === 'daily') {
      const { slots } = build24HourSlots(anchorDate, entries);
      for (const s of slots) {
        if (s.state === 'pending') missedHourLabels.push(s.label);
      }
    }

    const learningNotes: Array<{ date: string; title: string; detail: string }> = [];
    for (const e of loggedEntries) {
      if (isLearningCategory(e.category) && e.description.trim()) {
        learningNotes.push({
          date: e.entryDate,
          title: `${e.category} · ${e.activityName}`,
          detail: `${e.durationMinutes}m — ${e.description.trim()}`,
        });
      }
    }
    for (const l of logRows) {
      if (l.actualLearnedText.trim()) {
        const gTitle = goalMap.rows.find((g) => g.id === l.goalId)?.title || 'Goal';
        learningNotes.push({
          date: l.logDate,
          title: `${gTitle} daily log`,
          detail: l.actualLearnedText.trim(),
        });
      }
    }

    const goalProgress = LEARNING_CATEGORIES.map((cat) => {
      const gKey = CATEGORY_TO_GOAL_KEY[cat]!;
      const goal = goalMap.byKey.get(gKey);
      const goalConceptsList = goal ? conceptRows.filter((c) => c.goalId === goal.id) : [];
      const done = goalConceptsList.filter((c) => c.status === 'Completed').length;
      const total = goalConceptsList.length;
      const mins = categoryTotals.find((ct) => ct.category === cat)?.minutes || 0;
      return {
        goalId: goal?.id || gKey,
        goalKey: gKey,
        category: cat as LearningActivityCategory,
        title: goal?.title || cat,
        recordedMinutes: mins,
        completedConcepts: done,
        totalConcepts: total,
        progressPct: total > 0 ? Math.round((done / total) * 100) : 0,
      };
    });

    const goalTitleById = new Map<string, string>();
    for (const g of goalMap.rows) goalTitleById.set(g.id, g.title);

    const unfinishedConcepts = conceptRows
      .filter((c) => c.status !== 'Completed')
      .map((c) => ({
        id: c.id,
        goalTitle: goalTitleById.get(c.goalId) || 'Goal',
        title: c.title,
        status: c.status,
        actualMinutes: c.actualMinutes,
      }))
      .slice(0, 12);

    const report: TimeTrackerReportResponse = {
      period,
      anchorDate,
      rangeStart: start,
      rangeEnd: end,
      timezone: 'Asia/Kolkata',
      categoryTotals,
      totalRecordedMinutes,
      totalLearningMinutes,
      totalOthersMinutes,
      dailySeries,
      activeDaysCount,
      totalDaysInRange: dates.length,
      consistencyPct,
      mostActiveLearningCategory: topLearning?.category || null,
      activitiesCount: loggedEntries.length,
      missedHoursCount: missedHourLabels.length,
      missedHourLabels,
      learningNotes: learningNotes.slice(0, 30),
      goalProgress,
      unfinishedConcepts,
      recentEntries: entries.slice(0, 40),
    };

    res.json(report);
  } catch (err) {
    handleError(res, err, 'Failed to build time tracker report.');
  }
});

// ── POST /api/v1/time-tracker/sync ───────────────────────────────────────────
timeTrackerRouter.post('/time-tracker/sync', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const parsed = syncBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sync batch.' });
      return;
    }

    let synced = 0;
    const errors: string[] = [];
    const results: Array<{ clientMutationId: string; status: 'applied' | 'duplicate' | 'failed'; id?: string; error?: string }> = [];

    for (const m of parsed.data.mutations) {
      const mutKey = m.clientMutationId || '';
      const scopedMutId = mutKey
        ? mutKey.startsWith(`${userId}:`)
          ? mutKey
          : `${userId}:${mutKey}`
        : null;
      try {
        if (m.op === 'create' && m.payload) {
          const p = createEntrySchema.safeParse({
            ...m.payload,
            clientMutationId: mutKey || (m.payload.clientMutationId as string | undefined),
          });
          if (!p.success) {
            const msg = p.error.issues[0]?.message || 'Invalid queued entry';
            errors.push(msg);
            results.push({ clientMutationId: mutKey, status: 'failed', error: msg });
            continue;
          }
          if (scopedMutId) {
            const [dup] = await db
              .select({ id: hourlyTimeEntries.id })
              .from(hourlyTimeEntries)
              .where(
                and(
                  eq(hourlyTimeEntries.userId, userId),
                  eq(hourlyTimeEntries.clientMutationId, scopedMutId),
                ),
              );
            if (dup) {
              synced++;
              results.push({ clientMutationId: mutKey, status: 'duplicate', id: dup.id });
              continue;
            }
          }
          const remaining = await getRemainingHourMinutes(userId, p.data.entryDate, p.data.hourSlot);
          if (p.data.durationMinutes > remaining) {
            const msg = `Skipped ${p.data.activityName}: only ${remaining}m left in hour ${p.data.hourSlot}`;
            errors.push(msg);
            results.push({ clientMutationId: mutKey, status: 'failed', error: msg });
            continue;
          }
          const { rows: goalRows, byKey } = await resolveUserGoalMap(userId);
          const linkedGoalId = await resolveLinkedGoalId(userId, p.data.category, p.data.linkedGoalId, byKey, goalRows);
          const linkedConceptId =
            isLearningCategory(p.data.category) || linkedGoalId
              ? await validateConceptOwnership(userId, p.data.linkedConceptId)
              : null;
          const linkedProjectId = await validateProjectOwnership(userId, p.data.linkedProjectId);
          const created = await db.transaction(async (tx) => {
            await tx
              .delete(hourlyTimeEntries)
              .where(
                and(
                  eq(hourlyTimeEntries.userId, userId),
                  eq(hourlyTimeEntries.entryDate, p.data.entryDate),
                  eq(hourlyTimeEntries.hourSlot, p.data.hourSlot),
                  eq(hourlyTimeEntries.entryStatus, 'unrecorded'),
                ),
              );
            await tx
              .delete(hourlyTimeEntries)
              .where(
                and(
                  eq(hourlyTimeEntries.userId, userId),
                  eq(hourlyTimeEntries.entryDate, p.data.entryDate),
                  eq(hourlyTimeEntries.hourSlot, p.data.hourSlot),
                  eq(hourlyTimeEntries.entryStatus, 'unavailable'),
                ),
              );
            const [row] = await tx
              .insert(hourlyTimeEntries)
              .values({
                userId,
                entryDate: p.data.entryDate,
                hourSlot: p.data.hourSlot,
                entryStatus: 'logged',
                category: p.data.category,
                activityName: p.data.activityName,
                description: p.data.description,
                durationMinutes: p.data.durationMinutes,
                startTime: p.data.startTime || '',
                endTime: p.data.endTime || '',
                source: p.data.source || 'manual',
                linkedGoalId,
                linkedConceptId,
                linkedProjectId,
                changeHistoryJson: [{ at: new Date().toISOString(), action: 'created', note: 'Synced from offline queue' }],
                clientMutationId: scopedMutId,
              })
              .returning({ id: hourlyTimeEntries.id });
            return row;
          });
          if (linkedProjectId) {
            await touchProjectActivity(userId, linkedProjectId);
          }
          if (linkedGoalId) {
            await applyLearningMinuteDelta({
              userId,
              goalId: linkedGoalId,
              entryDate: p.data.entryDate,
              deltaMinutes: p.data.durationMinutes,
              linkedConceptId,
              activitySummary: `${p.data.activityName}${p.data.description ? `: ${p.data.description}` : ''}`,
            });
          }
          synced++;
          results.push({ clientMutationId: mutKey, status: 'applied', id: created.id });
        } else if (m.op === 'update' && m.id && z.string().uuid().safeParse(m.id).success && m.payload) {
          const p = updateEntrySchema.safeParse(m.payload);
          if (!p.success) {
            const msg = p.error.issues[0]?.message || 'Invalid queued update';
            errors.push(msg);
            results.push({ clientMutationId: mutKey, status: 'failed', error: msg });
            continue;
          }
          const [existing] = await db
            .select()
            .from(hourlyTimeEntries)
            .where(and(eq(hourlyTimeEntries.id, m.id), eq(hourlyTimeEntries.userId, userId)));
          if (!existing) {
            results.push({ clientMutationId: mutKey, status: 'failed', error: 'Entry not found' });
            continue;
          }
          const nextHourSlot = p.data.hourSlot ?? existing.hourSlot;
          const nextCategory = (p.data.category ?? existing.category) as ActivityCategory;
          const nextStatus = (p.data.entryStatus ?? existing.entryStatus) as HourEntryStatus;
          const nextDuration =
            nextStatus === 'logged'
              ? Math.max(1, p.data.durationMinutes ?? (existing.durationMinutes || 15))
              : 0;
          if (nextStatus === 'logged') {
            const rem = await getRemainingHourMinutes(userId, existing.entryDate, nextHourSlot, existing.id);
            if (nextDuration > rem) {
              const msg = `Only ${rem}m available in hour ${nextHourSlot}`;
              errors.push(msg);
              results.push({ clientMutationId: mutKey, status: 'failed', error: msg });
              continue;
            }
          }
          const { rows: goalRows, byKey } = await resolveUserGoalMap(userId);
          const requestedGoalId = p.data.linkedGoalId === undefined ? existing.linkedGoalId : p.data.linkedGoalId;
          const nextGoalId =
            nextStatus === 'logged'
              ? await resolveLinkedGoalId(userId, nextCategory, requestedGoalId, byKey, goalRows)
              : null;
          const rawConcept = p.data.linkedConceptId === undefined ? existing.linkedConceptId : p.data.linkedConceptId;
          const nextConceptId =
            nextStatus === 'logged' && (isLearningCategory(nextCategory) || nextGoalId)
              ? await validateConceptOwnership(userId, rawConcept)
              : null;
          const rawProject = p.data.linkedProjectId === undefined ? existing.linkedProjectId : p.data.linkedProjectId;
          const nextProjectId =
            nextStatus === 'logged' ? await validateProjectOwnership(userId, rawProject) : null;
          await db
            .update(hourlyTimeEntries)
            .set({
              hourSlot: nextHourSlot,
              category: nextCategory,
              activityName: p.data.activityName ?? existing.activityName,
              description: p.data.description ?? existing.description,
              durationMinutes: nextDuration,
              startTime: p.data.startTime ?? existing.startTime,
              endTime: p.data.endTime ?? existing.endTime,
              source: p.data.source ?? existing.source,
              entryStatus: nextStatus,
              linkedGoalId: nextGoalId,
              linkedConceptId: nextConceptId,
              linkedProjectId: nextProjectId,
              updatedAt: new Date(),
            })
            .where(and(eq(hourlyTimeEntries.id, existing.id), eq(hourlyTimeEntries.userId, userId)));
          if (nextProjectId) {
            await touchProjectActivity(userId, nextProjectId);
          }
          if (existing.entryStatus === 'logged' && existing.linkedGoalId && existing.durationMinutes > 0) {
            await applyLearningMinuteDelta({
              userId,
              goalId: existing.linkedGoalId,
              entryDate: existing.entryDate,
              deltaMinutes: -existing.durationMinutes,
              linkedConceptId: existing.linkedConceptId,
            });
          }
          if (nextStatus === 'logged' && nextGoalId && nextDuration > 0) {
            await applyLearningMinuteDelta({
              userId,
              goalId: nextGoalId,
              entryDate: existing.entryDate,
              deltaMinutes: nextDuration,
              linkedConceptId: nextConceptId,
            });
          }
          synced++;
          results.push({ clientMutationId: mutKey, status: 'applied', id: existing.id });
        } else if (m.op === 'mark' && m.payload) {
          const p = markHourSchema.safeParse({
            ...m.payload,
            clientMutationId: mutKey || (m.payload.clientMutationId as string | undefined),
          });
          if (!p.success) {
            results.push({ clientMutationId: mutKey, status: 'failed', error: 'Invalid mark payload' });
            continue;
          }
          if (scopedMutId) {
            const [dup] = await db
              .select({ id: hourlyTimeEntries.id })
              .from(hourlyTimeEntries)
              .where(
                and(
                  eq(hourlyTimeEntries.userId, userId),
                  eq(hourlyTimeEntries.clientMutationId, scopedMutId),
                ),
              );
            if (dup) {
              synced++;
              results.push({ clientMutationId: mutKey, status: 'duplicate', id: dup.id });
              continue;
            }
          }
          const label = p.data.status === 'unavailable' ? 'Unavailable' : 'Not recorded';
          const created = await db.transaction(async (tx) => {
            await tx
              .delete(hourlyTimeEntries)
              .where(
                and(
                  eq(hourlyTimeEntries.userId, userId),
                  eq(hourlyTimeEntries.entryDate, p.data.entryDate),
                  eq(hourlyTimeEntries.hourSlot, p.data.hourSlot),
                  eq(hourlyTimeEntries.entryStatus, 'unrecorded'),
                ),
              );
            await tx
              .delete(hourlyTimeEntries)
              .where(
                and(
                  eq(hourlyTimeEntries.userId, userId),
                  eq(hourlyTimeEntries.entryDate, p.data.entryDate),
                  eq(hourlyTimeEntries.hourSlot, p.data.hourSlot),
                  eq(hourlyTimeEntries.entryStatus, 'unavailable'),
                ),
              );
            const [row] = await tx
              .insert(hourlyTimeEntries)
              .values({
                userId,
                entryDate: p.data.entryDate,
                hourSlot: p.data.hourSlot,
                entryStatus: p.data.status,
                category: 'Others',
                activityName: label,
                description: p.data.reason,
                durationMinutes: 0,
                linkedGoalId: null,
                linkedConceptId: null,
                changeHistoryJson: [{ at: new Date().toISOString(), action: 'marked', note: 'Synced from offline queue' }],
                clientMutationId: scopedMutId,
              })
              .returning({ id: hourlyTimeEntries.id });
            return row;
          });
          synced++;
          results.push({ clientMutationId: mutKey, status: 'applied', id: created.id });
        } else if (m.op === 'delete' && m.id && z.string().uuid().safeParse(m.id).success) {
          const [existing] = await db
            .delete(hourlyTimeEntries)
            .where(and(eq(hourlyTimeEntries.id, m.id), eq(hourlyTimeEntries.userId, userId)))
            .returning();
          if (existing && existing.entryStatus === 'logged' && existing.linkedGoalId && existing.durationMinutes > 0) {
            await applyLearningMinuteDelta({
              userId,
              goalId: existing.linkedGoalId,
              entryDate: existing.entryDate,
              deltaMinutes: -existing.durationMinutes,
              linkedConceptId: existing.linkedConceptId,
            });
          }
          synced++;
          results.push({ clientMutationId: mutKey, status: 'applied', id: m.id });
        } else {
          results.push({ clientMutationId: mutKey, status: 'failed', error: 'Unsupported sync operation' });
        }
      } catch (innerErr) {
        const msg = innerErr instanceof Error ? innerErr.message : 'Sync item failed';
        errors.push(msg);
        results.push({ clientMutationId: mutKey, status: 'failed', error: msg });
      }
    }

    res.json({ synced, errors, results });
  } catch (err) {
    handleError(res, err, 'Failed to sync offline time tracker entries.');
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// SAVED DAY TEMPLATES, DB-BACKED 24-HOUR PLAN & GUIDED EVENING WRAP-UP
// ─────────────────────────────────────────────────────────────────────────────

const planBlockSchema = z.object({
  hourSlot: z.number().int().min(0).max(23),
  title: z.string().trim().max(160).default(''),
  category: z.enum([
    'AI Engineering',
    'Full-Stack Development',
    'DSA',
    'Communication',
    'Work / College',
    'Sleep / Rest',
    'Meals / Health',
    'Break / Buffer',
    'Others',
  ]),
  plannedMinutes: z.number().int().min(5).max(60).default(60),
  done: z.boolean().default(false),
  loggedToTracker: z.boolean().default(false),
  linkedProjectId: uuidOrNullSchema,
  linkedGoalId: uuidOrNullSchema,
});

const dayTemplateSchema = z.object({
  name: z.string().trim().min(1, 'Template name is required.').max(60),
  description: z.string().trim().max(240).default(''),
  blocks: z.array(planBlockSchema).length(24, 'A day template must contain all 24 hours.'),
  isDefault: z.boolean().default(false),
});

const upsertPlan24hSchema = z.object({
  templateId: uuidOrNullSchema,
  templateName: z.string().trim().max(80).default(''),
  blocks: z.array(planBlockSchema).length(24, 'A 24-hour plan must contain all 24 hours.'),
  notes: z.string().trim().max(1000).default(''),
});

function serializeTemplate(row: typeof dayTemplates.$inferSelect): DayTemplate {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    blocks: Array.isArray(row.blocksJson) ? (row.blocksJson as DayPlanBlockItem[]) : [],
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function addOneDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

// GET /api/v1/time-tracker/templates
timeTrackerRouter.get('/time-tracker/templates', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const rows = await db
      .select()
      .from(dayTemplates)
      .where(eq(dayTemplates.userId, userId))
      .orderBy(desc(dayTemplates.isDefault), desc(dayTemplates.updatedAt));
    res.json({ items: rows.map(serializeTemplate) });
  } catch (err) {
    handleError(res, err, 'Failed to load day templates.');
  }
});

// POST /api/v1/time-tracker/templates
timeTrackerRouter.post('/time-tracker/templates', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const parsed = dayTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid day template.' });
      return;
    }
    const input = parsed.data;
    const cleanedBlocks = input.blocks.map((b) => ({
      ...b,
      done: false,
      loggedToTracker: false,
    }));
    const created = await db.transaction(async (tx) => {
      if (input.isDefault) {
        await tx
          .update(dayTemplates)
          .set({ isDefault: false, updatedAt: new Date() })
          .where(eq(dayTemplates.userId, userId));
      }
      const [row] = await tx
        .insert(dayTemplates)
        .values({
          userId,
          name: input.name,
          description: input.description,
          blocksJson: cleanedBlocks,
          isDefault: input.isDefault,
        })
        .returning();
      return row;
    });
    res.status(201).json({ id: created.id, template: serializeTemplate(created) });
  } catch (err) {
    handleError(res, err, 'Failed to save day template.');
  }
});

// PATCH /api/v1/time-tracker/templates/:id
timeTrackerRouter.patch('/time-tracker/templates/:id', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const id = req.params.id;
    if (!z.string().uuid().safeParse(id).success) {
      res.status(400).json({ error: 'Invalid template ID.' });
      return;
    }
    const parsed = dayTemplateSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid template update.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(dayTemplates)
      .where(and(eq(dayTemplates.id, id), eq(dayTemplates.userId, userId)));
    if (!existing) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    const patch = parsed.data;
    const updated = await db.transaction(async (tx) => {
      if (patch.isDefault) {
        await tx
          .update(dayTemplates)
          .set({ isDefault: false, updatedAt: new Date() })
          .where(eq(dayTemplates.userId, userId));
      }
      const [row] = await tx
        .update(dayTemplates)
        .set({
          name: patch.name ?? existing.name,
          description: patch.description ?? existing.description,
          blocksJson: patch.blocks
            ? patch.blocks.map((b) => ({ ...b, done: false, loggedToTracker: false }))
            : existing.blocksJson,
          isDefault: patch.isDefault ?? existing.isDefault,
          updatedAt: new Date(),
        })
        .where(and(eq(dayTemplates.id, id), eq(dayTemplates.userId, userId)))
        .returning();
      return row;
    });
    res.json({ id: updated.id, template: serializeTemplate(updated) });
  } catch (err) {
    handleError(res, err, 'Failed to update day template.');
  }
});

// DELETE /api/v1/time-tracker/templates/:id
timeTrackerRouter.delete('/time-tracker/templates/:id', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const id = req.params.id;
    if (!z.string().uuid().safeParse(id).success) {
      res.status(400).json({ error: 'Invalid template ID.' });
      return;
    }
    const deleted = await db
      .delete(dayTemplates)
      .where(and(eq(dayTemplates.id, id), eq(dayTemplates.userId, userId)))
      .returning({ id: dayTemplates.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    res.json({ deleted: true, id: deleted[0].id });
  } catch (err) {
    handleError(res, err, 'Failed to delete day template.');
  }
});

// GET /api/v1/time-tracker/plan-24h?date=YYYY-MM-DD
timeTrackerRouter.get('/time-tracker/plan-24h', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const nowIst = getIstNowParts();
    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : nowIst.date;
    const parsedDate = dateSchema.safeParse(rawDate);
    if (!parsedDate.success) {
      res.status(400).json({ error: 'Invalid date parameter. Use YYYY-MM-DD.' });
      return;
    }
    const [row] = await db
      .select()
      .from(dailyPlan24h)
      .where(and(eq(dailyPlan24h.userId, userId), eq(dailyPlan24h.planDate, parsedDate.data)))
      .limit(1);
    if (!row) {
      res.json({ plan: null });
      return;
    }
    res.json({
      plan: {
        id: row.id,
        planDate: row.planDate,
        templateId: row.templateId,
        templateName: row.templateName,
        blocks: Array.isArray(row.blocksJson) ? (row.blocksJson as DayPlanBlockItem[]) : [],
        notes: row.notes,
        updatedAt: row.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    handleError(res, err, 'Failed to load 24-hour plan.');
  }
});

// PUT /api/v1/time-tracker/plan-24h/:date
timeTrackerRouter.put('/time-tracker/plan-24h/:date', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const parsedDate = dateSchema.safeParse(req.params.date);
    if (!parsedDate.success) {
      res.status(400).json({ error: 'Invalid date parameter. Use YYYY-MM-DD.' });
      return;
    }
    const parsed = upsertPlan24hSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid 24-hour plan payload.' });
      return;
    }
    const input = parsed.data;
    let validTemplateId: string | null = null;
    if (input.templateId) {
      const [tpl] = await db
        .select({ id: dayTemplates.id })
        .from(dayTemplates)
        .where(and(eq(dayTemplates.id, input.templateId), eq(dayTemplates.userId, userId)));
      if (tpl) validTemplateId = tpl.id;
    }

    const [saved] = await db
      .insert(dailyPlan24h)
      .values({
        userId,
        planDate: parsedDate.data,
        templateId: validTemplateId,
        templateName: input.templateName,
        blocksJson: input.blocks,
        notes: input.notes,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [dailyPlan24h.userId, dailyPlan24h.planDate],
        set: {
          templateId: validTemplateId,
          templateName: input.templateName,
          blocksJson: input.blocks,
          notes: input.notes,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({
      id: saved.id,
      plan: {
        id: saved.id,
        planDate: saved.planDate,
        templateId: saved.templateId,
        templateName: saved.templateName,
        blocks: Array.isArray(saved.blocksJson) ? (saved.blocksJson as DayPlanBlockItem[]) : [],
        notes: saved.notes,
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    handleError(res, err, 'Failed to save 24-hour plan.');
  }
});

// GET /api/v1/time-tracker/wrap-up?date=YYYY-MM-DD
timeTrackerRouter.get('/time-tracker/wrap-up', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const nowIst = getIstNowParts();
    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : nowIst.date;
    const parsedDate = dateSchema.safeParse(rawDate);
    if (!parsedDate.success) {
      res.status(400).json({ error: 'Invalid date parameter. Use YYYY-MM-DD.' });
      return;
    }
    const date = parsedDate.data;
    const tomorrowDate = addOneDay(date);
    const { start: weekStart, end: weekEnd } = getDateRangeForPeriod('weekly', date);

    const [entryRows, projectRows, weekRows, profileRows, reviewRows, tomorrowPlanRows] = await Promise.all([
      db
        .select()
        .from(hourlyTimeEntries)
        .where(and(eq(hourlyTimeEntries.userId, userId), eq(hourlyTimeEntries.entryDate, date)))
        .orderBy(asc(hourlyTimeEntries.hourSlot)),
      db
        .select({ id: projects.id, title: projects.title })
        .from(projects)
        .where(eq(projects.userId, userId)),
      db
        .select({
          entryStatus: hourlyTimeEntries.entryStatus,
          category: hourlyTimeEntries.category,
          durationMinutes: hourlyTimeEntries.durationMinutes,
        })
        .from(hourlyTimeEntries)
        .where(
          and(
            eq(hourlyTimeEntries.userId, userId),
            gte(hourlyTimeEntries.entryDate, weekStart),
            lte(hourlyTimeEntries.entryDate, weekEnd),
          ),
        ),
      db
        .select({ weeklyStudyGoalHours: profiles.weeklyStudyGoalHours })
        .from(profiles)
        .where(eq(profiles.userId, userId))
        .limit(1),
      db
        .select()
        .from(dailyReviews)
        .where(and(eq(dailyReviews.userId, userId), eq(dailyReviews.reviewDate, date)))
        .limit(1),
      db
        .select({ templateName: dailyPlan24h.templateName })
        .from(dailyPlan24h)
        .where(and(eq(dailyPlan24h.userId, userId), eq(dailyPlan24h.planDate, tomorrowDate)))
        .limit(1),
    ]);

    const projectTitleMap = new Map<string, string>();
    for (const p of projectRows) projectTitleMap.set(p.id, p.title);

    const entries = entryRows.map((r) => serializeEntry(r, projectTitleMap));
    const { slots, accountedHoursCount, pendingHoursCount } = build24HourSlots(date, entries);
    const categoryTotals = computeCategoryTotals(entries);
    const totalRecordedMinutes = categoryTotals.reduce((s, c) => s + c.minutes, 0);
    const totalLearningMinutes = categoryTotals.filter((c) => c.isLearning).reduce((s, c) => s + c.minutes, 0);
    const totalOthersMinutes = categoryTotals.filter((c) => !c.isLearning).reduce((s, c) => s + c.minutes, 0);

    const pendingHourSlots = slots.filter((s) => s.state === 'pending').map((s) => s.hourSlot);

    const todayProjectMins = new Map<string, number>();
    const learnedNames: string[] = [];
    const builtNames: string[] = [];
    for (const e of entries) {
      if (e.entryStatus !== 'logged') continue;
      if (e.linkedProjectId) {
        todayProjectMins.set(e.linkedProjectId, (todayProjectMins.get(e.linkedProjectId) || 0) + e.durationMinutes);
      }
      if (e.activityName && !learnedNames.includes(e.activityName)) {
        if (e.category === 'Full-Stack Development' || e.linkedProjectId) {
          if (!builtNames.includes(e.activityName)) builtNames.push(e.activityName);
        } else if (isLearningCategory(e.category)) {
          learnedNames.push(e.activityName);
        }
      }
    }

    const topProjects = Array.from(todayProjectMins.entries())
      .map(([projectId, minutes]) => ({
        projectId,
        title: projectTitleMap.get(projectId) || 'Linked Project',
        minutes,
      }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 5);

    const weeklyTargetHours = Math.max(1, profileRows[0]?.weeklyStudyGoalHours ?? 10);
    const weeklyLearningMinutes = weekRows
      .filter((r) => r.entryStatus === 'logged' && isLearningCategory(r.category as ActivityCategory))
      .reduce((s, r) => s + Math.max(0, r.durationMinutes), 0);
    const weeklyCompletionPct = Math.min(
      100,
      Math.round((weeklyLearningMinutes / (weeklyTargetHours * 60)) * 100),
    );

    const rev = reviewRows[0];
    const summary: WrapUpSummary = {
      date,
      tomorrowDate,
      totalRecordedMinutes,
      totalLearningMinutes,
      totalOthersMinutes,
      accountedHoursCount,
      pendingHoursCount,
      pendingHourSlots,
      categoryTotals,
      topProjects,
      weeklyTargetHours,
      weeklyLearningMinutes,
      weeklyCompletionPct,
      existingReview: rev
        ? {
            id: rev.id,
            status: rev.status,
            learnedText: rev.learnedText,
            builtText: rev.builtText,
            completedText: rev.completedText,
            struggledText: rev.struggledText,
            nextPlanText: rev.nextPlanText,
            finalizedAt: rev.finalizedAt ? rev.finalizedAt.toISOString() : null,
          }
        : null,
      tomorrowPlanTemplateName: tomorrowPlanRows[0]?.templateName || '',
      suggestedLearnedText: learnedNames.slice(0, 5).join(', '),
      suggestedBuiltText: builtNames.slice(0, 5).join(', '),
    };

    res.json(summary);
  } catch (err) {
    handleError(res, err, 'Failed to load evening wrap-up summary.');
  }
});
