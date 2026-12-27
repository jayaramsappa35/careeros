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
  profiles,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import {
  FIVE_PERSONAL_GOALS,
  GOAL_FULLSTACK_ROADMAP,
} from '../data/personalGoals/index.ts';
import {
  GOAL_AI_ENGINEER_ROADMAP,
  LEGACY_AI_CONCEPT_KEY_MAP,
} from '../data/personalGoals/aiEngineerRoadmap.ts';
import type { PersonalGoalTemplate } from '../types/personalGoals.ts';
import {
  evaluateDoneVerification,
  getTodayInTimezone,
  mergeLearningNotesSnapshot,
} from '../lib/personalGoalsEngine.ts';
import type {
  CommTopicStats,
  ConceptAssessmentEntry,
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
    prerequisites: Array.isArray(row.prerequisitesJson) ? (row.prerequisitesJson as string[]) : [],
    practicalExamples: Array.isArray(row.practicalExamplesJson) ? (row.practicalExamplesJson as string[]) : [],
    exercises: Array.isArray(row.exercisesJson) ? (row.exercisesJson as string[]) : [],
    commonMistakes: Array.isArray(row.commonMistakesJson) ? (row.commonMistakesJson as string[]) : [],
    expectedOutcome: row.expectedOutcome,
    outcomeChecklist: Array.isArray(row.outcomeChecklistJson) ? (row.outcomeChecklistJson as string[]) : [],
    completionCriteria: Array.isArray(row.completionCriteriaJson) ? (row.completionCriteriaJson as string[]) : [],
    assessments: Array.isArray(row.assessmentsJson) ? (row.assessmentsJson as ConceptAssessmentEntry[]) : [],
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

const CURRENT_GOAL_SEED_VERSION = 5;

const STATUS_RANK: Record<string, number> = {
  'Not Started': 0,
  'In Progress': 1,
  'Practice Required': 2,
  'Assessment Pending': 3,
  'Revision Due': 4,
  Completed: 5,
};

function mergeNotesRecords(
  baseRaw: Partial<ConceptLearningNotes> | null | undefined,
  extraRaw: Partial<ConceptLearningNotes> | null | undefined,
): Partial<ConceptLearningNotes> {
  const base = baseRaw || {};
  const extra = extraRaw || {};
  const pick = (a?: string, b?: string) => (a && a.trim() ? a : b || '');
  const histA = Array.isArray(base.noteHistory) ? base.noteHistory : [];
  const histB = Array.isArray(extra.noteHistory) ? extra.noteHistory : [];
  return {
    whatILearned: pick(base.whatILearned, extra.whatILearned),
    conceptsUnderstood: pick(base.conceptsUnderstood, extra.conceptsUnderstood),
    examplesPractised: pick(base.examplesPractised, extra.examplesPractised),
    problemsSolved: pick(base.problemsSolved, extra.problemsSolved),
    mistakesMade: pick(base.mistakesMade, extra.mistakesMade),
    couldNotUnderstand: pick(base.couldNotUnderstand, extra.couldNotUnderstand),
    nextAction: pick(base.nextAction, extra.nextAction),
    evidenceLinks: pick(base.evidenceLinks, extra.evidenceLinks),
    updatedAt: base.updatedAt || extra.updatedAt,
    noteHistory: [...histA, ...histB].slice(0, 200),
  };
}

async function syncGoalRoadmapFromTemplatePg(
  userId: string,
  goalRow: typeof careerGoals.$inferSelect,
  tpl: PersonalGoalTemplate,
  opts: {
    legacyDescriptions?: string[];
    legacyKeyMap?: Record<string, string>;
    pruneUntouched?: boolean;
  } = {},
): Promise<void> {
  const { legacyDescriptions = [], legacyKeyMap = {}, pruneUntouched = false } = opts;

  if (legacyDescriptions.includes(goalRow.description)) {
    await db
      .update(careerGoals)
      .set({ description: tpl.description, updatedAt: new Date() })
      .where(and(eq(careerGoals.id, goalRow.id), eq(careerGoals.userId, userId)));
  }

  const existingStages = await db
    .select()
    .from(goalRoadmapStages)
    .where(and(eq(goalRoadmapStages.userId, userId), eq(goalRoadmapStages.goalId, goalRow.id)));
  const stageByKey = new Map(existingStages.map((s) => [s.stageKey, s]));
  const newStageKeys = new Set(tpl.stages.map((s) => s.stageKey));

  for (const st of tpl.stages) {
    const cur = stageByKey.get(st.stageKey);
    if (cur) {
      await db
        .update(goalRoadmapStages)
        .set({
          stageNumber: st.stageNumber,
          title: st.title,
          summary: st.summary,
          sortOrder: st.stageNumber,
          updatedAt: new Date(),
        })
        .where(and(eq(goalRoadmapStages.id, cur.id), eq(goalRoadmapStages.userId, userId)));
    } else {
      const [inserted] = await db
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
      if (inserted) {
        stageByKey.set(st.stageKey, inserted);
      } else {
        const [refetched] = await db
          .select()
          .from(goalRoadmapStages)
          .where(and(eq(goalRoadmapStages.goalId, goalRow.id), eq(goalRoadmapStages.stageKey, st.stageKey)))
          .limit(1);
        if (refetched) stageByKey.set(st.stageKey, refetched);
      }
    }
  }

  const existingConcepts = await db
    .select()
    .from(goalConcepts)
    .where(and(eq(goalConcepts.userId, userId), eq(goalConcepts.goalId, goalRow.id)));
  const conceptByKey = new Map(existingConcepts.map((c) => [c.conceptKey, c]));
  const newConceptKeys = new Set<string>();

  for (const st of tpl.stages) {
    const stageRow = stageByKey.get(st.stageKey);
    if (!stageRow) continue;
    let cIdx = 0;
    for (const ct of st.concepts) {
      cIdx++;
      newConceptKeys.add(ct.conceptKey);
      const cur = conceptByKey.get(ct.conceptKey);
      if (cur) {
        await db
          .update(goalConcepts)
          .set({
            stageId: stageRow.id,
            sortOrder: cIdx,
            prerequisitesJson:
              Array.isArray(cur.prerequisitesJson) && (cur.prerequisitesJson as string[]).length > 0
                ? cur.prerequisitesJson
                : ct.prerequisites || [],
            updatedAt: new Date(),
          })
          .where(and(eq(goalConcepts.id, cur.id), eq(goalConcepts.userId, userId)));
      } else {
        const [inserted] = await db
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
            prerequisitesJson: ct.prerequisites || [],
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
          .onConflictDoNothing({ target: [goalConcepts.goalId, goalConcepts.conceptKey] })
          .returning();
        if (inserted) {
          conceptByKey.set(ct.conceptKey, inserted);
        }
      }
    }
  }

  const stage1Row = stageByKey.get(tpl.stages[0].stageKey);
  for (const oldConcept of existingConcepts) {
    if (newConceptKeys.has(oldConcept.conceptKey)) continue;
    const notesObj = (oldConcept.learningNotesJson as Partial<ConceptLearningNotes> | null) || {};
    const hasNotes = Boolean(
      notesObj.whatILearned?.trim() ||
        notesObj.conceptsUnderstood?.trim() ||
        notesObj.examplesPractised?.trim() ||
        notesObj.problemsSolved?.trim() ||
        notesObj.mistakesMade?.trim() ||
        notesObj.nextAction?.trim(),
    );
    const hasProgress =
      oldConcept.status !== 'Not Started' ||
      oldConcept.actualMinutes > 0 ||
      Boolean(oldConcept.evidenceUrl?.trim()) ||
      Boolean(oldConcept.evidenceNotes?.trim()) ||
      Boolean(oldConcept.lastStudiedAt) ||
      Boolean(oldConcept.lastVerifiedAt) ||
      hasNotes ||
      (Array.isArray(oldConcept.assessmentsJson) && oldConcept.assessmentsJson.length > 0);

    if (oldConcept.isCustom) {
      if (stage1Row && !Array.from(stageByKey.values()).some((s) => s.id === oldConcept.stageId && newStageKeys.has(s.stageKey))) {
        await db
          .update(goalConcepts)
          .set({ stageId: stage1Row.id, updatedAt: new Date() })
          .where(and(eq(goalConcepts.id, oldConcept.id), eq(goalConcepts.userId, userId)));
      }
      continue;
    }

    if (pruneUntouched) {
      if (!hasProgress) {
        await db
          .delete(goalConcepts)
          .where(and(eq(goalConcepts.id, oldConcept.id), eq(goalConcepts.userId, userId)));
        continue;
      }

      const mappedKey = legacyKeyMap[oldConcept.conceptKey];
      const target = mappedKey ? conceptByKey.get(mappedKey) : undefined;
    if (target) {
      const winnerStatus =
        (STATUS_RANK[oldConcept.status] || 0) > (STATUS_RANK[target.status] || 0)
          ? oldConcept.status
          : target.status;
      const mergedAssessments = [
        ...(Array.isArray(target.assessmentsJson) ? (target.assessmentsJson as ConceptAssessmentEntry[]) : []),
        ...(Array.isArray(oldConcept.assessmentsJson) ? (oldConcept.assessmentsJson as ConceptAssessmentEntry[]) : []),
      ].slice(0, 50);
      const mergedNotes = mergeNotesRecords(
        target.learningNotesJson as Partial<ConceptLearningNotes> | null,
        notesObj,
      );
      const [updatedTarget] = await db
        .update(goalConcepts)
        .set({
          status: winnerStatus,
          actualMinutes: (target.actualMinutes || 0) + (oldConcept.actualMinutes || 0),
          evidenceUrl: target.evidenceUrl || oldConcept.evidenceUrl,
          evidenceNotes: target.evidenceNotes || oldConcept.evidenceNotes,
          revisionDueDate: target.revisionDueDate || oldConcept.revisionDueDate,
          lastStudiedAt: target.lastStudiedAt || oldConcept.lastStudiedAt,
          lastVerifiedAt: target.lastVerifiedAt || oldConcept.lastVerifiedAt,
          assessmentsJson: mergedAssessments,
          learningNotesJson: mergedNotes,
          updatedAt: new Date(),
        })
        .where(and(eq(goalConcepts.id, target.id), eq(goalConcepts.userId, userId)))
        .returning();
      if (updatedTarget) conceptByKey.set(mappedKey, updatedTarget);

      await db
        .update(goalConceptVerifications)
        .set({ conceptId: target.id })
        .where(
          and(
            eq(goalConceptVerifications.conceptId, oldConcept.id),
            eq(goalConceptVerifications.userId, userId),
          ),
        );
      await db
        .delete(goalConcepts)
        .where(and(eq(goalConcepts.id, oldConcept.id), eq(goalConcepts.userId, userId)));
    } else if (pruneUntouched && stage1Row) {
      await db
        .update(goalConcepts)
        .set({ stageId: stage1Row.id, updatedAt: new Date() })
        .where(and(eq(goalConcepts.id, oldConcept.id), eq(goalConcepts.userId, userId)));
    }
    }
  }

  if (pruneUntouched) {
    const remainingConcepts = await db
      .select({ stageId: goalConcepts.stageId })
      .from(goalConcepts)
      .where(and(eq(goalConcepts.userId, userId), eq(goalConcepts.goalId, goalRow.id)));
    const activeStageIds = new Set(remainingConcepts.map((r) => r.stageId));

    for (const oldStage of existingStages) {
      if (!newStageKeys.has(oldStage.stageKey) && !activeStageIds.has(oldStage.id)) {
        await db
          .delete(goalRoadmapStages)
          .where(and(eq(goalRoadmapStages.id, oldStage.id), eq(goalRoadmapStages.userId, userId)));
      }
    }
  }

  await recalcGoalProgress(userId, goalRow.id);
}

/**
 * Seeds the initial example goals (including System Design) only ONCE when
 * profiles.goalSeedVersion < CURRENT_GOAL_SEED_VERSION. After seeding, the user
 * has full ownership and can rename, archive, delete, or add any goals without
 * deleted examples being recreated on refresh.
 */
async function ensurePersonalGoalsSeeded(userId: string): Promise<void> {
  const [profileRow] = await db
    .select({ goalSeedVersion: profiles.goalSeedVersion })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  if (profileRow && profileRow.goalSeedVersion >= CURRENT_GOAL_SEED_VERSION) {
    return;
  }

  const existingGoals = await db
    .select()
    .from(careerGoals)
    .where(eq(careerGoals.userId, userId));

  const byKey = new Map<string, typeof careerGoals.$inferSelect>();
  for (const g of existingGoals) {
    if (g.goalKey) byKey.set(g.goalKey, g);
  }

  // If the user already had the original 5 goals seeded before goalSeedVersion existed,
  // only add newly introduced System Design template and skip any others they may have edited.
  const hasExistingPersonalGoals = existingGoals.some((g) => g.goalKey.startsWith('goal-'));
  const templatesToSeed = hasExistingPersonalGoals
    ? FIVE_PERSONAL_GOALS.filter((tpl) => tpl.goalKey === 'goal-system-design' && !byKey.has(tpl.goalKey))
    : FIVE_PERSONAL_GOALS;

  for (const tpl of templatesToSeed) {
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
            prerequisitesJson: ct.prerequisites || [],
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

  const prevSeedVersion = profileRow?.goalSeedVersion ?? 0;
  const aiGoalRow = byKey.get('goal-ai-engineer');
  if (aiGoalRow && prevSeedVersion < 5) {
    await syncGoalRoadmapFromTemplatePg(userId, aiGoalRow, GOAL_AI_ENGINEER_ROADMAP, {
      legacyDescriptions: [
        'Develop the knowledge and practical skills needed to build, evaluate, and deploy real AI applications.',
        'Complete 17-stage AI Engineering curriculum covering Python/Data Science, ML/DL math, LLM internals, Transformers, Prompt/Context Engineering, RAG, Fine-tuning & RL alignment, LLM Inference Engineering, Agents, Evals & Security, AI System Design, Tools, From-Scratch Builds, and Research Papers.',
        'Complete 17-stage AI Engineering curriculum covering Python/Data Science, ML/DL math, LLM internals, Transformers, Pre-trained Models & APIs, Prompt/Context Engineering, RAG & Vector DBs, Fine-tuning & RL alignment, LLM Inference Engineering, Agents, Multimodal AI, Evals/Safety/Security, AI System Design, Tools, From-Scratch Builds, and Research Papers.',
      ],
      legacyKeyMap: LEGACY_AI_CONCEPT_KEY_MAP,
      pruneUntouched: prevSeedVersion < 5,
    });
  }

  const fsGoalRow = byKey.get('goal-fullstack-dev');
  if (fsGoalRow && prevSeedVersion < 5) {
    await syncGoalRoadmapFromTemplatePg(userId, fsGoalRow, GOAL_FULLSTACK_ROADMAP, {
      legacyDescriptions: [
        'Independently build complete, professional web applications using the MERN stack and essential web technologies.',
      ],
      pruneUntouched: false,
    });
  }

  await db
    .update(profiles)
    .set({ goalSeedVersion: CURRENT_GOAL_SEED_VERSION, updatedAt: new Date() })
    .where(eq(profiles.userId, userId));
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
    const serializeGoal = (g: typeof careerGoals.$inferSelect): PersonalGoalRecord => ({
      id: g.id,
      goalKey: g.goalKey,
      title: g.title,
      description: g.description,
      category: g.category,
      priority: g.priority,
      status: g.status,
      targetDate: g.targetDate,
      progressPct: g.progressPct,
      archivedAt: g.archivedAt ? g.archivedAt.toISOString() : null,
      updatedAt: g.updatedAt.toISOString(),
    });

    const stageGoalIds = new Set(stageRows.map((s) => s.goalId));
    const activeRows = allGoals.filter((g) => !g.archivedAt && g.status !== 'Archived');
    const archivedRows = allGoals.filter((g) => Boolean(g.archivedAt) || g.status === 'Archived');

    // Return ALL active user goals dynamically (initial examples + user-created goals)
    const personalGoals: PersonalGoalRecord[] = activeRows
      .filter((g) => g.goalKey.startsWith('goal-') || stageGoalIds.has(g.id) || g.category === 'Personal Goal' || g.category === 'System Design' || g.category === 'Learning')
      .sort((a, b) => {
        const oa = orderMap.get(a.goalKey) ?? 999;
        const ob = orderMap.get(b.goalKey) ?? 999;
        if (oa !== ob) return oa - ob;
        return a.createdAt.getTime() - b.createdAt.getTime();
      })
      .map(serializeGoal);

    const primaryIds = new Set(personalGoals.map((g) => g.id));
    const customGoals: PersonalGoalRecord[] = activeRows
      .filter((g) => !primaryIds.has(g.id))
      .map(serializeGoal);

    const archivedGoals: PersonalGoalRecord[] = archivedRows.map(serializeGoal);

    res.json({
      goals: personalGoals,
      archivedGoals,
      customGoals,
      stages: stageRows
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder || a.stageNumber - b.stageNumber)
        .map((s): GoalRoadmapStageRecord => ({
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
  smallerConcepts: z.array(z.string().max(240)).max(25).optional(),
  prerequisites: z.array(z.string().max(240)).max(20).optional(),
  exercises: z.array(z.string().max(600)).max(20).optional(),
  commonMistakes: z.array(z.string().max(400)).max(20).optional(),
  completionCriteria: z.array(z.string().max(300)).max(20).optional(),
  assessments: z
    .array(
      z.object({
        id: z.string().max(100),
        date: z.string().max(30),
        title: z.string().min(1).max(200),
        scorePct: z.number().int().min(0).max(100).nullable(),
        passed: z.boolean(),
        notes: z.string().max(1000).default(''),
      }),
    )
    .max(50)
    .optional(),
  estimatedMinutes: z.number().int().min(5).max(480).optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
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
        prerequisitesJson: d.prerequisites ?? existing.prerequisitesJson,
        exercisesJson: d.exercises ?? existing.exercisesJson,
        commonMistakesJson: d.commonMistakes ?? existing.commonMistakesJson,
        completionCriteriaJson: d.completionCriteria ?? existing.completionCriteriaJson,
        assessmentsJson: d.assessments ?? existing.assessmentsJson,
        estimatedMinutes: d.estimatedMinutes ?? existing.estimatedMinutes,
        sortOrder: d.sortOrder ?? existing.sortOrder,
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
  prerequisites: z.array(z.string().max(240)).max(15).default([]),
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
    const [stageOwned] = await db
      .select({ id: goalRoadmapStages.id })
      .from(goalRoadmapStages)
      .where(and(eq(goalRoadmapStages.id, d.stageId), eq(goalRoadmapStages.goalId, d.goalId), eq(goalRoadmapStages.userId, userId)))
      .limit(1);
    if (!stageOwned) {
      res.status(404).json({ error: 'Stage not found for this goal.' });
      return;
    }
    const siblingRows = await db
      .select({ sortOrder: goalConcepts.sortOrder })
      .from(goalConcepts)
      .where(and(eq(goalConcepts.stageId, d.stageId), eq(goalConcepts.userId, userId)));
    const nextSort = siblingRows.reduce((m, r) => Math.max(m, r.sortOrder), 0) + 1;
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
        prerequisitesJson: d.prerequisites,
        expectedOutcome: d.expectedOutcome,
        outcomeChecklistJson: d.outcomeChecklist.length > 0 ? d.outcomeChecklist : [d.expectedOutcome],
        exercisesJson: d.exercises,
        estimatedMinutes: d.estimatedMinutes,
        isCustom: true,
        sortOrder: nextSort,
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

    const tomorrow = new Date(`${getTodayInTimezone('Asia/Kolkata')}T12:00:00Z`);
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

// ── Dynamic Goal CRUD, Archive/Restore, and Reorder ──────────────────────────

const dynamicGoalCreateSchema = z.object({
  title: z.string().trim().min(1, 'Goal title is required.').max(180),
  description: z.string().max(2000).default(''),
  category: z.string().max(80).default('Personal Goal'),
  priority: z.enum(['Critical', 'High', 'Medium', 'Low']).default('High'),
  targetDate: z.string().max(20).default(''),
  initialStageTitle: z.string().max(160).optional(),
});

personalGoalsRouter.post('/personal-goals/goals', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = dynamicGoalCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal.' });
      return;
    }
    const d = parsed.data;
    const slug = d.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'custom';
    const goalKey = `goal-${slug}-${Date.now().toString(36)}`;
    const [created] = await db
      .insert(careerGoals)
      .values({
        userId,
        goalKey,
        title: d.title,
        description: d.description,
        category: d.category || 'Personal Goal',
        priority: d.priority,
        targetDate: d.targetDate,
        status: 'Active',
        progressPct: 0,
      })
      .returning();

    const firstStageTitle = d.initialStageTitle?.trim() || 'Stage 1: Foundations';
    const [stage] = await db
      .insert(goalRoadmapStages)
      .values({
        userId,
        goalId: created.id,
        stageKey: `st-${Date.now().toString(36)}`,
        stageNumber: 1,
        title: firstStageTitle,
        summary: 'Add topics and concepts you want to master here.',
        sortOrder: 1,
      })
      .returning();

    res.status(201).json({
      goal: {
        id: created.id,
        goalKey: created.goalKey,
        title: created.title,
        description: created.description,
        category: created.category,
        priority: created.priority,
        status: created.status,
        targetDate: created.targetDate,
        progressPct: created.progressPct,
        archivedAt: null,
        updatedAt: created.updatedAt.toISOString(),
      },
      stage,
    });
  } catch (err) {
    handleError(res, err, 'Failed to create goal.');
  }
});

const dynamicGoalPatchSchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  description: z.string().max(2000).optional(),
  category: z.string().max(80).optional(),
  priority: z.enum(['Critical', 'High', 'Medium', 'Low']).optional(),
  targetDate: z.string().max(20).optional(),
  status: z.enum(['Active', 'Paused', 'Completed', 'Archived']).optional(),
});

personalGoalsRouter.patch('/personal-goals/goals/:goalId', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const goalId = String(req.params.goalId || '');
    if (!z.string().uuid().safeParse(goalId).success) {
      res.status(400).json({ error: 'Invalid goal ID.' });
      return;
    }
    const parsed = dynamicGoalPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal update.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(careerGoals)
      .where(and(eq(careerGoals.id, goalId), eq(careerGoals.userId, userId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }
    const d = parsed.data;
    const nextArchivedAt =
      d.status === 'Archived'
        ? existing.archivedAt || new Date()
        : d.status === 'Active'
          ? null
          : existing.archivedAt;
    const [updated] = await db
      .update(careerGoals)
      .set({
        title: d.title ?? existing.title,
        description: d.description ?? existing.description,
        category: d.category ?? existing.category,
        priority: d.priority ?? existing.priority,
        targetDate: d.targetDate ?? existing.targetDate,
        status: d.status ?? existing.status,
        archivedAt: nextArchivedAt,
        updatedAt: new Date(),
      })
      .where(and(eq(careerGoals.id, goalId), eq(careerGoals.userId, userId)))
      .returning();

    res.json({
      goal: {
        id: updated.id,
        goalKey: updated.goalKey,
        title: updated.title,
        description: updated.description,
        category: updated.category,
        priority: updated.priority,
        status: updated.status,
        targetDate: updated.targetDate,
        progressPct: updated.progressPct,
        archivedAt: updated.archivedAt ? updated.archivedAt.toISOString() : null,
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    handleError(res, err, 'Failed to update goal.');
  }
});

personalGoalsRouter.post('/personal-goals/goals/:goalId/archive', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const goalId = String(req.params.goalId || '');
    const archive = req.body?.archive !== false;
    if (!z.string().uuid().safeParse(goalId).success) {
      res.status(400).json({ error: 'Invalid goal ID.' });
      return;
    }
    const [updated] = await db
      .update(careerGoals)
      .set({
        status: archive ? 'Archived' : 'Active',
        archivedAt: archive ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(and(eq(careerGoals.id, goalId), eq(careerGoals.userId, userId)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }
    res.json({ ok: true, archived: archive });
  } catch (err) {
    handleError(res, err, 'Failed to archive goal.');
  }
});

personalGoalsRouter.delete('/personal-goals/goals/:goalId', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const goalId = String(req.params.goalId || '');
    if (!z.string().uuid().safeParse(goalId).success) {
      res.status(400).json({ error: 'Invalid goal ID.' });
      return;
    }
    const [deleted] = await db
      .delete(careerGoals)
      .where(and(eq(careerGoals.id, goalId), eq(careerGoals.userId, userId)))
      .returning({ id: careerGoals.id });
    if (!deleted) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }
    res.json({ deleted: true, id: deleted.id });
  } catch (err) {
    handleError(res, err, 'Failed to delete goal.');
  }
});

personalGoalsRouter.delete('/personal-goals/stages/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = String(req.params.id || '');
    if (!z.string().uuid().safeParse(id).success) {
      res.status(400).json({ error: 'Invalid stage ID.' });
      return;
    }
    const [deleted] = await db
      .delete(goalRoadmapStages)
      .where(and(eq(goalRoadmapStages.id, id), eq(goalRoadmapStages.userId, userId)))
      .returning({ id: goalRoadmapStages.id, goalId: goalRoadmapStages.goalId });
    if (!deleted) {
      res.status(404).json({ error: 'Stage not found.' });
      return;
    }
    const progressPct = await recalcGoalProgress(userId, deleted.goalId);
    res.json({ deleted: true, progressPct });
  } catch (err) {
    handleError(res, err, 'Failed to delete stage.');
  }
});

const reorderSchema = z.object({
  orderedIds: z.array(z.string().uuid()).min(1).max(200),
});

personalGoalsRouter.post('/personal-goals/stages/reorder', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = reorderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid stage order.' });
      return;
    }
    for (let i = 0; i < parsed.data.orderedIds.length; i++) {
      await db
        .update(goalRoadmapStages)
        .set({ sortOrder: i + 1, stageNumber: i + 1, updatedAt: new Date() })
        .where(and(eq(goalRoadmapStages.id, parsed.data.orderedIds[i]), eq(goalRoadmapStages.userId, userId)));
    }
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err, 'Failed to reorder stages.');
  }
});

personalGoalsRouter.post('/personal-goals/concepts/reorder', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = reorderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid concept order.' });
      return;
    }
    for (let i = 0; i < parsed.data.orderedIds.length; i++) {
      await db
        .update(goalConcepts)
        .set({ sortOrder: i + 1, updatedAt: new Date() })
        .where(and(eq(goalConcepts.id, parsed.data.orderedIds[i]), eq(goalConcepts.userId, userId)));
    }
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err, 'Failed to reorder concepts.');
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
