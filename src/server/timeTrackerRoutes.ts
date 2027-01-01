import { Router, type Response } from 'express';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  careerGoals,
  goalConcepts,
  goalDailyLogs,
  goalDailyPlans,
  hourlyTimeEntries,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import {
  ACTIVITY_CATEGORIES,
  type ActivityCategory,
  type HourlyTimeEntry,
  type HourEntryStatus,
  type LearningActivityCategory,
  type TimeEntryChangeLog,
  type TimeTrackerDayResponse,
  type TimeTrackerReportResponse,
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
  note: z.string().trim().max(300).optional(),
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

function serializeEntry(row: typeof hourlyTimeEntries.$inferSelect): HourlyTimeEntry {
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

    const [entryRows, goalMap, conceptRows, planRows] = await Promise.all([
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
    ]);

    const entries = entryRows.map(serializeEntry);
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

    const { byKey } = await resolveUserGoalMap(userId);
    const goalKey = CATEGORY_TO_GOAL_KEY[input.category];
    const linkedGoalId = goalKey ? byKey.get(goalKey)?.id ?? null : null;
    const linkedConceptId = isLearningCategory(input.category)
      ? await validateConceptOwnership(userId, input.linkedConceptId)
      : null;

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

    const created = await db.transaction(async (tx) => {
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

      const [row] = await tx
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
          changeHistoryJson: initialHistory,
          clientMutationId: scopedMutId,
        })
        .returning();
      return row;
    });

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

    res.status(201).json({ id: created.id, entry: serializeEntry(created) });
  } catch (err) {
    handleError(res, err, 'Failed to save activity entry.');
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

    const { byKey } = await resolveUserGoalMap(userId);
    const nextGoalKey = nextStatus === 'logged' ? CATEGORY_TO_GOAL_KEY[nextCategory] : null;
    const nextGoalId = nextGoalKey ? byKey.get(nextGoalKey)?.id ?? null : null;
    const rawConcept = patch.linkedConceptId === undefined ? existing.linkedConceptId : patch.linkedConceptId;
    const nextConceptId =
      nextStatus === 'logged' && isLearningCategory(nextCategory)
        ? await validateConceptOwnership(userId, rawConcept)
        : null;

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
        entryStatus: nextStatus,
        linkedGoalId: nextGoalId,
        linkedConceptId: nextConceptId,
        changeHistoryJson: nextHistory,
        updatedAt: new Date(),
      })
      .where(and(eq(hourlyTimeEntries.id, existing.id), eq(hourlyTimeEntries.userId, userId)))
      .returning();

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

    res.json({ entry: serializeEntry(updated) });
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

    let items = rows.map(serializeEntry);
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

    const entries = entryRows.map(serializeEntry);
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
          const { byKey } = await resolveUserGoalMap(userId);
          const goalKey = CATEGORY_TO_GOAL_KEY[p.data.category];
          const linkedGoalId = goalKey ? byKey.get(goalKey)?.id ?? null : null;
          const linkedConceptId = isLearningCategory(p.data.category)
            ? await validateConceptOwnership(userId, p.data.linkedConceptId)
            : null;
          const [created] = await db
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
              linkedGoalId,
              linkedConceptId,
              changeHistoryJson: [{ at: new Date().toISOString(), action: 'created', note: 'Synced from offline queue' }],
              clientMutationId: scopedMutId,
            })
            .returning({ id: hourlyTimeEntries.id });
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
          const [created] = await db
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
