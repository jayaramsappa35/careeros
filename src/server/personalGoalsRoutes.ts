import { Router, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  careerGoals,
  goalConcepts,
  goalConceptVerifications,
  goalDailyLogs,
  goalDailyPlans,
  goalRoadmapStages,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { FIVE_PERSONAL_GOALS, PERSONAL_GOAL_KEYS } from '../data/personalGoals/index.ts';
import {
  evaluateDoneVerification,
  getTodayInTimezone,
  mergeLearningNotesSnapshot,
} from '../lib/personalGoalsEngine.ts';
import type {
  CommTopicStats,
  ConceptLearningNotes,
  ConceptStatus,
  DsaTopicStats,
  GoalConceptRecord,
  GoalDailyLogRecord,
  GoalDailyPlanItem,
  GoalRoadmapStageRecord,
  GoalVerificationRecord,
  PersonalGoalRecord,
} from '../types/personalGoals.ts';

export const personalGoalsRouter = Router();

function handleError(res: Response, err: unknown, msg: string) {
  console.error(msg, err);
  res.status(500).json({ error: msg });
}

function serializeConcept(row: typeof goalConcepts.$inferSelect): GoalConceptRecord {
  return {
    id: row.id,
    goalId: row.goalId,
    stageId: row.stageId,
    conceptKey: row.conceptKey,
    title: row.title,
    simpleExplanation: row.simpleExplanation,
    whyLearn: row.whyLearn,
    smallerConcepts: Array.isArray(row.smallerConceptsJson) ? (row.smallerConceptsJson as string[]) : [],
    practicalExamples: Array.isArray(row.practicalExamplesJson) ? (row.practicalExamplesJson as string[]) : [],
    exercises: Array.isArray(row.exercisesJson) ? (row.exercisesJson as string[]) : [],
    commonMistakes: Array.isArray(row.commonMistakesJson) ? (row.commonMistakesJson as string[]) : [],
    expectedOutcome: row.expectedOutcome,
    outcomeChecklist: Array.isArray(row.outcomeChecklistJson) ? (row.outcomeChecklistJson as string[]) : [],
    completionCriteria: Array.isArray(row.completionCriteriaJson) ? (row.completionCriteriaJson as string[]) : [],
    miniCheckQuestion: row.miniCheckQuestion,
    miniCheckOptions: Array.isArray(row.miniCheckOptionsJson) ? (row.miniCheckOptionsJson as string[]) : [],
    miniCheckCorrectIndex: row.miniCheckCorrectIndex,
    miniCheckExplanation: row.miniCheckExplanation,
    status: (row.status as ConceptStatus) || 'Not Started',
    actualMinutes: row.actualMinutes,
    estimatedMinutes: row.estimatedMinutes,
    dsaStats: (row.dsaStatsJson as Partial<DsaTopicStats>) || {},
    commStats: (row.commStatsJson as Partial<CommTopicStats>) || {},
    learningNotes: (row.learningNotesJson as Partial<ConceptLearningNotes>) || {
      whatILearned: '',
      conceptsUnderstood: '',
      examplesPractised: '',
      problemsSolved: '',
      mistakesMade: '',
      couldNotUnderstand: '',
      nextAction: '',
      evidenceLinks: '',
      noteHistory: [],
    },
    evidenceUrl: row.evidenceUrl,
    evidenceNotes: row.evidenceNotes,
    revisionDueDate: row.revisionDueDate,
    lastStudiedAt: row.lastStudiedAt ? row.lastStudiedAt.toISOString() : null,
    lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
    sortOrder: row.sortOrder,
    isCustom: row.isCustom,
  };
}

/**
 * Idempotently provisions the 5 personal goals inside the user's existing career_goals table
 * plus their ordered roadmap stages and concepts. Never duplicates records and never
 * overwrites existing user edits, logs, or verification progress.
 */
async function ensurePersonalGoalsSeeded(userId: string): Promise<void> {
  const existingGoals = await db
    .select()
    .from(careerGoals)
    .where(eq(careerGoals.userId, userId));

  const byKey = new Map<string, typeof careerGoals.$inferSelect>();
  for (const g of existingGoals) {
    if (g.goalKey) byKey.set(g.goalKey, g);
  }

  for (const tpl of FIVE_PERSONAL_GOALS) {
    let goalRow = byKey.get(tpl.goalKey);
    if (!goalRow) {
      const [created] = await db
        .insert(careerGoals)
        .values({
          userId,
          goalKey: tpl.goalKey,
          title: tpl.title,
          description: tpl.description,
          category: tpl.category,
          priority: tpl.priority,
          status: 'Active',
          progressPct: 0,
        })
        .returning();
      goalRow = created;
      byKey.set(tpl.goalKey, created);
    }

    const existingStages = await db
      .select()
      .from(goalRoadmapStages)
      .where(and(eq(goalRoadmapStages.userId, userId), eq(goalRoadmapStages.goalId, goalRow.id)));
    const stageByKey = new Map(existingStages.map((s) => [s.stageKey, s]));

    const existingConcepts = await db
      .select({ id: goalConcepts.id, conceptKey: goalConcepts.conceptKey })
      .from(goalConcepts)
      .where(and(eq(goalConcepts.userId, userId), eq(goalConcepts.goalId, goalRow.id)));
    const conceptKeys = new Set(existingConcepts.map((c) => c.conceptKey));

    for (const st of tpl.stages) {
      let stageRow = stageByKey.get(st.stageKey);
      if (!stageRow) {
        const [insStage] = await db
          .insert(goalRoadmapStages)
          .values({
            userId,
            goalId: goalRow.id,
            stageKey: st.stageKey,
            stageNumber: st.stageNumber,
            title: st.title,
            summary: st.summary,
            sortOrder: st.stageNumber,
          })
          .onConflictDoNothing({ target: [goalRoadmapStages.goalId, goalRoadmapStages.stageKey] })
          .returning();
        if (insStage) {
          stageRow = insStage;
        } else {
          const [refetched] = await db
            .select()
            .from(goalRoadmapStages)
            .where(and(eq(goalRoadmapStages.goalId, goalRow.id), eq(goalRoadmapStages.stageKey, st.stageKey)))
            .limit(1);
          stageRow = refetched;
        }
        if (stageRow) stageByKey.set(st.stageKey, stageRow);
      }
      if (!stageRow) continue;

      let cIdx = 0;
      for (const ct of st.concepts) {
        cIdx++;
        if (conceptKeys.has(ct.conceptKey)) continue;
        await db
          .insert(goalConcepts)
          .values({
            userId,
            goalId: goalRow.id,
            stageId: stageRow.id,
            conceptKey: ct.conceptKey,
            title: ct.title,
            simpleExplanation: ct.simpleExplanation,
            whyLearn: ct.whyLearn,
            smallerConceptsJson: ct.smallerConcepts,
            practicalExamplesJson: ct.practicalExamples,
            exercisesJson: ct.exercises,
            commonMistakesJson: ct.commonMistakes,
            expectedOutcome: ct.expectedOutcome,
            outcomeChecklistJson: ct.outcomeChecklist,
            completionCriteriaJson: ct.completionCriteria,
            miniCheckQuestion: ct.miniCheckQuestion,
            miniCheckOptionsJson: ct.miniCheckOptions,
            miniCheckCorrectIndex: ct.miniCheckCorrectIndex,
            miniCheckExplanation: ct.miniCheckExplanation,
            estimatedMinutes: ct.estimatedMinutes,
            sortOrder: cIdx,
          })
          .onConflictDoNothing({ target: [goalConcepts.goalId, goalConcepts.conceptKey] });
        conceptKeys.add(ct.conceptKey);
      }
    }
  }
}

async function recalcGoalProgress(userId: string, goalId: string): Promise<number> {
  const rows = await db
    .select({ status: goalConcepts.status })
    .from(goalConcepts)
    .where(and(eq(goalConcepts.userId, userId), eq(goalConcepts.goalId, goalId)));
  if (rows.length === 0) return 0;
  const done = rows.filter((r) => r.status === 'Completed').length;
  const pct = Math.round((done / rows.length) * 100);
  await db
    .update(careerGoals)
    .set({ progressPct: pct, updatedAt: new Date() })
    .where(and(eq(careerGoals.id, goalId), eq(careerGoals.userId, userId)));
  return pct;
}

personalGoalsRouter.get('/personal-goals/state', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    await ensurePersonalGoalsSeeded(userId);
    const qDate = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : getTodayInTimezone('Asia/Kolkata');
    const today = qDate;

    const [allGoals, stageRows, conceptRows, verifRows, logRows, planRows] = await Promise.all([
      db.select().from(careerGoals).where(eq(careerGoals.userId, userId)),
      db.select().from(goalRoadmapStages).where(eq(goalRoadmapStages.userId, userId)),
      db.select().from(goalConcepts).where(eq(goalConcepts.userId, userId)),
      db
        .select()
        .from(goalConceptVerifications)
        .where(eq(goalConceptVerifications.userId, userId))
        .orderBy(desc(goalConceptVerifications.createdAt))
        .limit(200),
      db
        .select()
        .from(goalDailyLogs)
        .where(eq(goalDailyLogs.userId, userId))
        .orderBy(desc(goalDailyLogs.logDate))
        .limit(300),
      db
        .select()
        .from(goalDailyPlans)
        .where(and(eq(goalDailyPlans.userId, userId), eq(goalDailyPlans.planDate, today)))
        .limit(1),
    ]);

    const orderMap = new Map<string, number>(FIVE_PERSONAL_GOALS.map((g, i) => [g.goalKey, i]));
    const personalKeySet = new Set<string>(PERSONAL_GOAL_KEYS);
    const personalGoals: PersonalGoalRecord[] = allGoals
      .filter((g) => personalKeySet.has(g.goalKey))
      .sort((a, b) => (orderMap.get(a.goalKey) ?? 99) - (orderMap.get(b.goalKey) ?? 99))
      .map((g) => ({
        id: g.id,
        goalKey: g.goalKey,
        title: g.title,
        description: g.description,
        category: g.category,
        priority: g.priority,
        status: g.status,
        targetDate: g.targetDate,
        progressPct: g.progressPct,
        updatedAt: g.updatedAt.toISOString(),
      }));

    const customGoals: PersonalGoalRecord[] = allGoals
      .filter((g) => !personalKeySet.has(g.goalKey))
      .map((g) => ({
        id: g.id,
        goalKey: g.goalKey,
        title: g.title,
        description: g.description,
        category: g.category,
        priority: g.priority,
        status: g.status,
        targetDate: g.targetDate,
        progressPct: g.progressPct,
        updatedAt: g.updatedAt.toISOString(),
      }));

    res.json({
      goals: personalGoals,
      customGoals,
      stages: stageRows.map((s): GoalRoadmapStageRecord => ({
        id: s.id,
        goalId: s.goalId,
        stageKey: s.stageKey,
        stageNumber: s.stageNumber,
        title: s.title,
        summary: s.summary,
        sortOrder: s.sortOrder,
      })),
      concepts: conceptRows.map(serializeConcept),
      verifications: verifRows.map((v): GoalVerificationRecord => ({
        id: v.id,
        goalId: v.goalId,
        conceptId: v.conceptId,
        outcomesChecked: (v.outcomesCheckedJson as Record<string, boolean>) || {},
        selectedOptionIndex: v.selectedOptionIndex ?? null,
        checkPassed: v.checkPassed,
        practiceNote: v.practiceNote,
        resultingStatus: (v.resultingStatus as ConceptStatus) || 'In Progress',
        confidenceScore: v.confidenceScore,
        createdAt: v.createdAt.toISOString(),
      })),
      dailyLogs: logRows.map((l): GoalDailyLogRecord => ({
        id: l.id,
        goalId: l.goalId,
        logDate: l.logDate,
        plannedText: l.plannedText,
        actualLearnedText: l.actualLearnedText,
        conceptsCompleted: Array.isArray(l.conceptsCompletedJson)
          ? (l.conceptsCompletedJson as string[])
          : [],
        practiceCompletedText: l.practiceCompletedText,
        timeSpentMinutes: l.timeSpentMinutes,
        problemsSolved: l.problemsSolved,
        assessmentsAttempted: l.assessmentsAttempted,
        evidenceSubmittedText: l.evidenceSubmittedText,
        pendingActivitiesText: l.pendingActivitiesText,
        weakConceptsText: l.weakConceptsText,
        updatedAt: l.updatedAt.toISOString(),
      })),
      dailyPlan: planRows[0]
        ? {
            planDate: planRows[0].planDate,
            availableMinutes: planRows[0].availableMinutes,
            items: (planRows[0].itemsJson as GoalDailyPlanItem[]) || [],
            notes: planRows[0].notes,
            missedReasons: planRows[0].missedReasons || '',
            confirmedAt: planRows[0].confirmedAt ? planRows[0].confirmedAt.toISOString() : null,
            updatedAt: planRows[0].updatedAt.toISOString(),
          }
        : null,
      source: 'postgres',
    });
  } catch (err) {
    handleError(res, err, 'Failed to load personal goals state.');
  }
});

const conceptPatchSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  simpleExplanation: z.string().max(4000).optional(),
  whyLearn: z.string().max(2000).optional(),
  expectedOutcome: z.string().max(2000).optional(),
  smallerConcepts: z.array(z.string().max(240)).max(20).optional(),
  exercises: z.array(z.string().max(600)).max(15).optional(),
  commonMistakes: z.array(z.string().max(400)).max(15).optional(),
  completionCriteria: z.array(z.string().max(300)).max(15).optional(),
  estimatedMinutes: z.number().int().min(5).max(480).optional(),
  status: z
    .enum([
      'Not Started',
      'In Progress',
      'Practice Required',
      'Assessment Pending',
      'Completed',
      'Revision Due',
    ])
    .optional(),
  actualMinutes: z.number().int().min(0).max(10000).optional(),
  addMinutes: z.number().int().min(1).max(600).optional(),
  evidenceUrl: z.string().max(1000).optional(),
  evidenceNotes: z.string().max(3000).optional(),
  revisionDueDate: z.string().max(20).optional(),
  dsaStats: z.record(z.string(), z.unknown()).optional(),
  commStats: z.record(z.string(), z.unknown()).optional(),
  learningNotes: z
    .object({
      whatILearned: z.string().max(4000).optional(),
      conceptsUnderstood: z.string().max(4000).optional(),
      examplesPractised: z.string().max(4000).optional(),
      problemsSolved: z.string().max(4000).optional(),
      mistakesMade: z.string().max(4000).optional(),
      couldNotUnderstand: z.string().max(4000).optional(),
      nextAction: z.string().max(2000).optional(),
      evidenceLinks: z.string().max(2000).optional(),
    })
    .optional(),
});

personalGoalsRouter.patch('/personal-goals/concepts/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = String(req.params.id || '');
    const parsed = conceptPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid concept update.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(goalConcepts)
      .where(and(eq(goalConcepts.id, id), eq(goalConcepts.userId, userId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Concept not found.' });
      return;
    }
    const d = parsed.data;
    const nextMinutes =
      d.addMinutes !== undefined
        ? existing.actualMinutes + d.addMinutes
        : d.actualMinutes !== undefined
        ? d.actualMinutes
        : existing.actualMinutes;

    const nextLearningNotes = d.learningNotes
      ? mergeLearningNotesSnapshot(
          existing.learningNotesJson as Partial<ConceptLearningNotes> | undefined,
          d.learningNotes,
        )
      : existing.learningNotesJson;

    const [updated] = await db
      .update(goalConcepts)
      .set({
        title: d.title ?? existing.title,
        simpleExplanation: d.simpleExplanation ?? existing.simpleExplanation,
        whyLearn: d.whyLearn ?? existing.whyLearn,
        expectedOutcome: d.expectedOutcome ?? existing.expectedOutcome,
        smallerConceptsJson: d.smallerConcepts ?? existing.smallerConceptsJson,
        exercisesJson: d.exercises ?? existing.exercisesJson,
        commonMistakesJson: d.commonMistakes ?? existing.commonMistakesJson,
        completionCriteriaJson: d.completionCriteria ?? existing.completionCriteriaJson,
        estimatedMinutes: d.estimatedMinutes ?? existing.estimatedMinutes,
        status: d.status ?? existing.status,
        actualMinutes: nextMinutes,
        evidenceUrl: d.evidenceUrl ?? existing.evidenceUrl,
        evidenceNotes: d.evidenceNotes ?? existing.evidenceNotes,
        revisionDueDate: d.revisionDueDate ?? existing.revisionDueDate,
        dsaStatsJson: d.dsaStats ?? existing.dsaStatsJson,
        commStatsJson: d.commStats ?? existing.commStatsJson,
        learningNotesJson: nextLearningNotes,
        lastStudiedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(goalConcepts.id, id), eq(goalConcepts.userId, userId)))
      .returning();

    const progressPct = await recalcGoalProgress(userId, existing.goalId);
    res.json({ concept: serializeConcept(updated), progressPct });
  } catch (err) {
    handleError(res, err, 'Failed to update concept.');
  }
});

const conceptCreateSchema = z.object({
  goalId: z.string().uuid(),
  stageId: z.string().uuid(),
  title: z.string().min(1).max(200),
  simpleExplanation: z.string().max(4000).default(''),
  whyLearn: z.string().max(2000).default(''),
  expectedOutcome: z.string().min(1).max(2000),
  outcomeChecklist: z.array(z.string().max(300)).max(15).default([]),
  exercises: z.array(z.string().max(500)).max(10).default([]),
  estimatedMinutes: z.number().int().min(5).max(480).default(45),
});

personalGoalsRouter.post('/personal-goals/concepts', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = conceptCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid concept data.' });
      return;
    }
    const d = parsed.data;
    const [created] = await db
      .insert(goalConcepts)
      .values({
        userId,
        goalId: d.goalId,
        stageId: d.stageId,
        conceptKey: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: d.title,
        simpleExplanation: d.simpleExplanation,
        whyLearn: d.whyLearn,
        expectedOutcome: d.expectedOutcome,
        outcomeChecklistJson: d.outcomeChecklist.length > 0 ? d.outcomeChecklist : [d.expectedOutcome],
        exercisesJson: d.exercises,
        estimatedMinutes: d.estimatedMinutes,
        isCustom: true,
        sortOrder: 99,
      })
      .returning();
    const progressPct = await recalcGoalProgress(userId, d.goalId);
    res.status(201).json({ concept: serializeConcept(created), progressPct });
  } catch (err) {
    handleError(res, err, 'Failed to create concept.');
  }
});

personalGoalsRouter.delete('/personal-goals/concepts/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = String(req.params.id || '');
    const [deleted] = await db
      .delete(goalConcepts)
      .where(and(eq(goalConcepts.id, id), eq(goalConcepts.userId, userId)))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Concept not found.' });
      return;
    }
    const progressPct = await recalcGoalProgress(userId, deleted.goalId);
    res.json({ deleted: true, progressPct });
  } catch (err) {
    handleError(res, err, 'Failed to delete concept.');
  }
});

const verifySchema = z.object({
  outcomesChecked: z.record(z.string(), z.boolean()),
  selectedOptionIndex: z.number().int().min(0).max(5).nullable().optional(),
  practiceNote: z.string().max(3000).default(''),
  confidenceScore: z.number().int().min(1).max(5).default(3),
  minutesSpent: z.number().int().min(0).max(480).default(0),
});

personalGoalsRouter.post('/personal-goals/concepts/:id/verify', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = String(req.params.id || '');
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification.' });
      return;
    }
    const [concept] = await db
      .select()
      .from(goalConcepts)
      .where(and(eq(goalConcepts.id, id), eq(goalConcepts.userId, userId)))
      .limit(1);
    if (!concept) {
      res.status(404).json({ error: 'Concept not found.' });
      return;
    }

    const d = parsed.data;
    const outcomes = Array.isArray(concept.outcomeChecklistJson)
      ? (concept.outcomeChecklistJson as string[])
      : [];
    const checkedCount = outcomes.filter((_, idx) => Boolean(d.outcomesChecked[String(idx)])).length;
    const hasQuiz =
      Boolean(concept.miniCheckQuestion) &&
      Array.isArray(concept.miniCheckOptionsJson) &&
      (concept.miniCheckOptionsJson as string[]).length > 0;
    const checkPassed = !hasQuiz || d.selectedOptionIndex === concept.miniCheckCorrectIndex;

    const resultingStatus = evaluateDoneVerification({
      totalOutcomes: outcomes.length,
      checkedCount,
      checkPassed,
      practiceNote: d.practiceNote,
    });

    const tomorrow = new Date();
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const revDate = resultingStatus === 'Revision Due' ? tomorrow.toISOString().slice(0, 10) : '';

    const [verification] = await db
      .insert(goalConceptVerifications)
      .values({
        userId,
        goalId: concept.goalId,
        conceptId: concept.id,
        outcomesCheckedJson: d.outcomesChecked,
        selectedOptionIndex: d.selectedOptionIndex ?? null,
        checkPassed,
        practiceNote: d.practiceNote,
        resultingStatus,
        confidenceScore: d.confidenceScore,
      })
      .returning();

    const [updatedConcept] = await db
      .update(goalConcepts)
      .set({
        status: resultingStatus,
        actualMinutes: concept.actualMinutes + d.minutesSpent,
        lastVerifiedAt: new Date(),
        lastStudiedAt: new Date(),
        revisionDueDate: revDate,
        updatedAt: new Date(),
      })
      .where(and(eq(goalConcepts.id, concept.id), eq(goalConcepts.userId, userId)))
      .returning();

    const progressPct = await recalcGoalProgress(userId, concept.goalId);

    // Auto-log verification into today's date-indexed daily log (never overwrites previous days)
    const todayDate = getTodayInTimezone('Asia/Kolkata');
    const [existingLog] = await db
      .select()
      .from(goalDailyLogs)
      .where(
        and(
          eq(goalDailyLogs.userId, userId),
          eq(goalDailyLogs.goalId, concept.goalId),
          eq(goalDailyLogs.logDate, todayDate),
        ),
      )
      .limit(1);

    const prevCompleted = Array.isArray(existingLog?.conceptsCompletedJson)
      ? (existingLog.conceptsCompletedJson as string[])
      : [];
    const nextCompleted =
      resultingStatus === 'Completed' && !prevCompleted.includes(concept.title)
        ? [...prevCompleted, concept.title]
        : prevCompleted;

    const appendLine = (prev: string, add: string) => {
      const a = add.trim();
      if (!a) return prev;
      if (!prev) return a;
      return prev.includes(a) ? prev : `${prev} | ${a}`;
    };

    const nextPractice = appendLine(
      existingLog?.practiceCompletedText || '',
      d.practiceNote ? `${concept.title}: ${d.practiceNote.slice(0, 140)}` : '',
    );
    const nextWeak =
      resultingStatus === 'Revision Due' || resultingStatus === 'Practice Required'
        ? appendLine(existingLog?.weakConceptsText || '', `${concept.title} (${resultingStatus})`)
        : existingLog?.weakConceptsText || '';
    const nextLearned = appendLine(
      existingLog?.actualLearnedText || '',
      `${concept.title} (${resultingStatus})`,
    );

    await db
      .insert(goalDailyLogs)
      .values({
        userId,
        goalId: concept.goalId,
        logDate: todayDate,
        plannedText: existingLog?.plannedText || '',
        actualLearnedText: nextLearned,
        conceptsCompletedJson: nextCompleted,
        practiceCompletedText: nextPractice,
        timeSpentMinutes: (existingLog?.timeSpentMinutes || 0) + d.minutesSpent,
        problemsSolved: existingLog?.problemsSolved || 0,
        assessmentsAttempted: (existingLog?.assessmentsAttempted || 0) + 1,
        evidenceSubmittedText: existingLog?.evidenceSubmittedText || '',
        pendingActivitiesText: existingLog?.pendingActivitiesText || '',
        weakConceptsText: nextWeak,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [goalDailyLogs.userId, goalDailyLogs.goalId, goalDailyLogs.logDate],
        set: {
          actualLearnedText: nextLearned,
          conceptsCompletedJson: nextCompleted,
          practiceCompletedText: nextPractice,
          timeSpentMinutes: (existingLog?.timeSpentMinutes || 0) + d.minutesSpent,
          assessmentsAttempted: (existingLog?.assessmentsAttempted || 0) + 1,
          weakConceptsText: nextWeak,
          updatedAt: new Date(),
        },
      });

    res.status(201).json({
      verification: {
        id: verification.id,
        goalId: verification.goalId,
        conceptId: verification.conceptId,
        outcomesChecked: d.outcomesChecked,
        selectedOptionIndex: verification.selectedOptionIndex ?? null,
        checkPassed,
        practiceNote: verification.practiceNote,
        resultingStatus,
        confidenceScore: verification.confidenceScore,
        createdAt: verification.createdAt.toISOString(),
      },
      concept: serializeConcept(updatedConcept),
      progressPct,
      explanation: concept.miniCheckExplanation,
    });
  } catch (err) {
    handleError(res, err, 'Failed to verify concept.');
  }
});

personalGoalsRouter.post('/personal-goals/stages', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const goalId = String(req.body?.goalId || '');
    const title = String(req.body?.title || '').trim();
    const summary = String(req.body?.summary || '').trim();
    if (!goalId || !title) {
      res.status(400).json({ error: 'goalId and stage title are required.' });
      return;
    }
    const existing = await db
      .select({ stageNumber: goalRoadmapStages.stageNumber })
      .from(goalRoadmapStages)
      .where(and(eq(goalRoadmapStages.userId, userId), eq(goalRoadmapStages.goalId, goalId)));
    const nextNum = existing.reduce((m, s) => Math.max(m, s.stageNumber), 0) + 1;

    const [created] = await db
      .insert(goalRoadmapStages)
      .values({
        userId,
        goalId,
        stageKey: `custom-st-${Date.now().toString(36)}`,
        stageNumber: nextNum,
        title,
        summary,
        sortOrder: nextNum,
      })
      .returning();

    res.status(201).json({ stage: created });
  } catch (err) {
    handleError(res, err, 'Failed to add roadmap stage.');
  }
});

personalGoalsRouter.patch('/personal-goals/stages/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = String(req.params.id || '');
    const [existing] = await db
      .select()
      .from(goalRoadmapStages)
      .where(and(eq(goalRoadmapStages.id, id), eq(goalRoadmapStages.userId, userId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Stage not found.' });
      return;
    }
    const [updated] = await db
      .update(goalRoadmapStages)
      .set({
        title: typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim() : existing.title,
        summary: typeof req.body?.summary === 'string' ? req.body.summary : existing.summary,
        sortOrder: typeof req.body?.sortOrder === 'number' ? req.body.sortOrder : existing.sortOrder,
        updatedAt: new Date(),
      })
      .where(and(eq(goalRoadmapStages.id, id), eq(goalRoadmapStages.userId, userId)))
      .returning();
    res.json({ stage: updated });
  } catch (err) {
    handleError(res, err, 'Failed to update stage.');
  }
});

const dailyLogSchema = z.object({
  goalId: z.string().uuid(),
  logDate: z.string().min(8).max(20),
  plannedText: z.string().max(2000).default(''),
  actualLearnedText: z.string().max(3000).default(''),
  conceptsCompleted: z.array(z.string().max(200)).max(50).default([]),
  practiceCompletedText: z.string().max(2000).default(''),
  timeSpentMinutes: z.number().int().min(0).max(1440).default(0),
  problemsSolved: z.number().int().min(0).max(500).default(0),
  assessmentsAttempted: z.number().int().min(0).max(200).default(0),
  evidenceSubmittedText: z.string().max(2000).default(''),
  pendingActivitiesText: z.string().max(2000).default(''),
  weakConceptsText: z.string().max(2000).default(''),
});

personalGoalsRouter.put('/personal-goals/daily-log', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = dailyLogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid daily log.' });
      return;
    }
    const d = parsed.data;
    const [saved] = await db
      .insert(goalDailyLogs)
      .values({
        userId,
        goalId: d.goalId,
        logDate: d.logDate,
        plannedText: d.plannedText,
        actualLearnedText: d.actualLearnedText,
        conceptsCompletedJson: d.conceptsCompleted,
        practiceCompletedText: d.practiceCompletedText,
        timeSpentMinutes: d.timeSpentMinutes,
        problemsSolved: d.problemsSolved,
        assessmentsAttempted: d.assessmentsAttempted,
        evidenceSubmittedText: d.evidenceSubmittedText,
        pendingActivitiesText: d.pendingActivitiesText,
        weakConceptsText: d.weakConceptsText,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [goalDailyLogs.userId, goalDailyLogs.goalId, goalDailyLogs.logDate],
        set: {
          plannedText: d.plannedText,
          actualLearnedText: d.actualLearnedText,
          conceptsCompletedJson: d.conceptsCompleted,
          practiceCompletedText: d.practiceCompletedText,
          timeSpentMinutes: d.timeSpentMinutes,
          problemsSolved: d.problemsSolved,
          assessmentsAttempted: d.assessmentsAttempted,
          evidenceSubmittedText: d.evidenceSubmittedText,
          pendingActivitiesText: d.pendingActivitiesText,
          weakConceptsText: d.weakConceptsText,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({
      dailyLog: {
        id: saved.id,
        goalId: saved.goalId,
        logDate: saved.logDate,
        plannedText: saved.plannedText,
        actualLearnedText: saved.actualLearnedText,
        conceptsCompleted: (saved.conceptsCompletedJson as string[]) || [],
        practiceCompletedText: saved.practiceCompletedText,
        timeSpentMinutes: saved.timeSpentMinutes,
        problemsSolved: saved.problemsSolved,
        assessmentsAttempted: saved.assessmentsAttempted,
        evidenceSubmittedText: saved.evidenceSubmittedText,
        pendingActivitiesText: saved.pendingActivitiesText,
        weakConceptsText: saved.weakConceptsText,
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    handleError(res, err, 'Failed to save daily log.');
  }
});

const dailyPlanSchema = z.object({
  planDate: z.string().min(8).max(20),
  availableMinutes: z.number().int().min(15).max(960).default(180),
  items: z.array(
    z.object({
      id: z.string().max(160),
      goalId: z.string().max(100),
      goalKey: z.string().max(100),
      goalTitle: z.string().max(240),
      conceptId: z.string().nullable().optional(),
      title: z.string().max(300),
      plannedMinutes: z.number().int().min(0).max(480),
      reason: z.string().max(400),
      category: z.enum(['continue', 'practice', 'revision', 'weak-area', 'custom']),
      taskType: z.enum(['learning', 'practice', 'assessment', 'revision', 'carry-over']).optional(),
      completionCriteria: z.string().max(500).optional(),
      expectedOutcome: z.string().max(500).optional(),
      done: z.boolean(),
      rescheduledTo: z.string().nullable().optional(),
    }),
  ),
  notes: z.string().max(2000).default(''),
  missedReasons: z.string().max(4000).optional(),
  confirmedAt: z.string().nullable().optional(),
});

personalGoalsRouter.put('/personal-goals/daily-plan', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = dailyPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid daily plan.' });
      return;
    }
    const d = parsed.data;
    const confirmedDate =
      typeof d.confirmedAt === 'string' && d.confirmedAt.trim()
        ? new Date(d.confirmedAt)
        : d.confirmedAt === null
          ? null
          : undefined;
    const validConfirmedDate =
      confirmedDate instanceof Date && Number.isNaN(confirmedDate.getTime()) ? null : confirmedDate;

    const [existingPlan] = await db
      .select()
      .from(goalDailyPlans)
      .where(and(eq(goalDailyPlans.userId, userId), eq(goalDailyPlans.planDate, d.planDate)))
      .limit(1);

    const nextMissedReasons = d.missedReasons ?? existingPlan?.missedReasons ?? '';
    const nextConfirmedAt =
      validConfirmedDate !== undefined ? validConfirmedDate : existingPlan?.confirmedAt ?? null;

    const [saved] = await db
      .insert(goalDailyPlans)
      .values({
        userId,
        planDate: d.planDate,
        availableMinutes: d.availableMinutes,
        itemsJson: d.items,
        notes: d.notes,
        missedReasons: nextMissedReasons,
        confirmedAt: nextConfirmedAt,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [goalDailyPlans.userId, goalDailyPlans.planDate],
        set: {
          availableMinutes: d.availableMinutes,
          itemsJson: d.items,
          notes: d.notes,
          missedReasons: nextMissedReasons,
          confirmedAt: nextConfirmedAt,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({
      dailyPlan: {
        planDate: saved.planDate,
        availableMinutes: saved.availableMinutes,
        items: (saved.itemsJson as GoalDailyPlanItem[]) || [],
        notes: saved.notes,
        missedReasons: saved.missedReasons || '',
        confirmedAt: saved.confirmedAt ? saved.confirmedAt.toISOString() : null,
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    handleError(res, err, 'Failed to save daily plan.');
  }
});

const logTimeSchema = z.object({
  goalId: z.string().uuid(),
  conceptId: z.string().uuid().nullable().optional(),
  minutes: z.number().int().min(1).max(480),
  note: z.string().max(400).default(''),
  source: z.enum(['timer', 'check-in', 'manual']).default('manual'),
});

personalGoalsRouter.post('/personal-goals/log-time', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = logTimeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid time log.' });
      return;
    }
    const { goalId, conceptId, minutes, note, source } = parsed.data;
    const todayDate = getTodayInTimezone('Asia/Kolkata');
    let conceptTitle = '';

    if (conceptId) {
      const [c] = await db
        .select()
        .from(goalConcepts)
        .where(and(eq(goalConcepts.id, conceptId), eq(goalConcepts.userId, userId)))
        .limit(1);
      if (c) {
        conceptTitle = c.title;
        await db
          .update(goalConcepts)
          .set({
            actualMinutes: c.actualMinutes + minutes,
            status: c.status === 'Not Started' ? 'In Progress' : c.status,
            lastStudiedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(and(eq(goalConcepts.id, conceptId), eq(goalConcepts.userId, userId)));
      }
    }

    const [existingLog] = await db
      .select()
      .from(goalDailyLogs)
      .where(
        and(
          eq(goalDailyLogs.userId, userId),
          eq(goalDailyLogs.goalId, goalId),
          eq(goalDailyLogs.logDate, todayDate),
        ),
      )
      .limit(1);

    const tag = source === 'timer' ? 'Timer' : source === 'check-in' ? 'Check-In' : 'Study';
    const entryText = [conceptTitle, note.trim()].filter(Boolean).join(': ');
    const line = entryText ? `[${tag} ${minutes}m] ${entryText}` : '';
    const prevLearned = existingLog?.actualLearnedText || '';
    const nextLearned = line ? (prevLearned ? `${prevLearned} | ${line}` : line) : prevLearned;

    await db
      .insert(goalDailyLogs)
      .values({
        userId,
        goalId,
        logDate: todayDate,
        plannedText: existingLog?.plannedText || '',
        actualLearnedText: nextLearned,
        conceptsCompletedJson: existingLog?.conceptsCompletedJson || [],
        practiceCompletedText: existingLog?.practiceCompletedText || '',
        timeSpentMinutes: (existingLog?.timeSpentMinutes || 0) + minutes,
        problemsSolved: existingLog?.problemsSolved || 0,
        assessmentsAttempted: existingLog?.assessmentsAttempted || 0,
        evidenceSubmittedText: existingLog?.evidenceSubmittedText || '',
        pendingActivitiesText: existingLog?.pendingActivitiesText || '',
        weakConceptsText: existingLog?.weakConceptsText || '',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [goalDailyLogs.userId, goalDailyLogs.goalId, goalDailyLogs.logDate],
        set: {
          actualLearnedText: nextLearned,
          timeSpentMinutes: (existingLog?.timeSpentMinutes || 0) + minutes,
          updatedAt: new Date(),
        },
      });

    res.status(201).json({ ok: true, minutes, logDate: todayDate });
  } catch (err) {
    handleError(res, err, 'Failed to sync session time to goal.');
  }
});
