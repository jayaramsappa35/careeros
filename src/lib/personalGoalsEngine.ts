import type {
  ConceptStatus,
  GoalConceptRecord,
  GoalDailyLogRecord,
  GoalDailyPlanItem,
  GoalRoadmapStageRecord,
  GoalVerificationRecord,
  PersonalGoalRecord,
} from '../types/personalGoals.ts';

export const CONCEPT_STATUS_LIST: ConceptStatus[] = [
  'Not Started',
  'In Progress',
  'Practice Required',
  'Assessment Pending',
  'Completed',
  'Revision Due',
];

export function evaluateDoneVerification({
  totalOutcomes,
  checkedCount,
  checkPassed,
  practiceNote,
}: {
  totalOutcomes: number;
  checkedCount: number;
  checkPassed: boolean;
  practiceNote: string;
}): ConceptStatus {
  const allOutcomesOk = totalOutcomes === 0 || checkedCount >= totalOutcomes;
  const hasPractice = practiceNote.trim().length >= 8;

  if (!checkPassed) return 'Revision Due';
  if (!hasPractice) return 'Practice Required';
  if (!allOutcomesOk) return 'Assessment Pending';
  return 'Completed';
}

export function addDaysIso(baseDate: string, delta: number): string {
  const dt = new Date(`${baseDate}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export interface GoalInsightSummary {
  goal: PersonalGoalRecord;
  totalConcepts: number;
  completedConcepts: number;
  pendingConcepts: number;
  revisionDueConcepts: number;
  weakConcepts: GoalConceptRecord[];
  progressPct: number;
  totalMinutes: number;
  todayMinutes: number;
  currentStage: GoalRoadmapStageRecord | null;
  currentConcept: GoalConceptRecord | null;
  nextRecommendedAction: string;
  todayLog: GoalDailyLogRecord | null;
}

export function computeGoalInsights({
  goals,
  stages,
  concepts,
  dailyLogs,
  todayStr,
}: {
  goals: PersonalGoalRecord[];
  stages: GoalRoadmapStageRecord[];
  concepts: GoalConceptRecord[];
  dailyLogs: GoalDailyLogRecord[];
  todayStr: string;
}): GoalInsightSummary[] {
  return goals.map((goal) => {
    const gStages = stages
      .filter((s) => s.goalId === goal.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.stageNumber - b.stageNumber);
    const stageOrder = new Map(gStages.map((s, idx) => [s.id, idx]));

    const gConcepts = concepts
      .filter((c) => c.goalId === goal.id)
      .sort((a, b) => {
        const sa = stageOrder.get(a.stageId) ?? 999;
        const sb = stageOrder.get(b.stageId) ?? 999;
        if (sa !== sb) return sa - sb;
        return a.sortOrder - b.sortOrder;
      });

    const totalConcepts = gConcepts.length;
    const completedConcepts = gConcepts.filter((c) => c.status === 'Completed').length;
    const pendingConcepts = totalConcepts - completedConcepts;
    const weakConcepts = gConcepts.filter(
      (c) =>
        c.status === 'Revision Due' ||
        c.status === 'Practice Required' ||
        c.status === 'Assessment Pending' ||
        (c.revisionDueDate && c.revisionDueDate <= todayStr),
    );
    const revisionDueConcepts = gConcepts.filter(
      (c) =>
        c.status === 'Revision Due' ||
        (c.revisionDueDate && c.revisionDueDate <= todayStr),
    ).length;

    const progressPct =
      totalConcepts > 0 ? Math.round((completedConcepts / totalConcepts) * 100) : goal.progressPct;

    const conceptMinutes = gConcepts.reduce((s, c) => s + (c.actualMinutes || 0), 0);
    const logMinutes = dailyLogs
      .filter((l) => l.goalId === goal.id)
      .reduce((s, l) => s + (l.timeSpentMinutes || 0), 0);
    const totalMinutes = Math.max(conceptMinutes, logMinutes);

    const todayLog =
      dailyLogs.find((l) => l.goalId === goal.id && l.logDate === todayStr) || null;
    const todayMinutes = todayLog?.timeSpentMinutes || 0;

    const currentConcept =
      gConcepts.find((c) => c.status !== 'Completed') || gConcepts[gConcepts.length - 1] || null;
    const currentStage = currentConcept
      ? gStages.find((s) => s.id === currentConcept.stageId) || gStages[0] || null
      : gStages[0] || null;

    let nextRecommendedAction = 'All roadmap concepts completed — add a capstone project or revision.';
    if (revisionDueConcepts > 0 && weakConcepts[0]) {
      nextRecommendedAction = `Revise weak concept: ${weakConcepts[0].title}`;
    } else if (currentConcept) {
      if (currentConcept.status === 'Practice Required') {
        nextRecommendedAction = `Complete hands-on exercise for ${currentConcept.title}`;
      } else if (currentConcept.status === 'Assessment Pending') {
        nextRecommendedAction = `Re-verify all learning outcomes for ${currentConcept.title}`;
      } else if (currentConcept.status === 'In Progress') {
        nextRecommendedAction = `Finish studying and verify ${currentConcept.title}`;
      } else {
        nextRecommendedAction = `Start next concept: ${currentConcept.title}`;
      }
    }

    return {
      goal,
      totalConcepts,
      completedConcepts,
      pendingConcepts,
      revisionDueConcepts,
      weakConcepts,
      progressPct,
      totalMinutes,
      todayMinutes,
      currentStage,
      currentConcept,
      nextRecommendedAction,
      todayLog,
    };
  });
}

export function generateSmartDailyPlan({
  insights,
  availableMinutes,
  previousLogs,
}: {
  insights: GoalInsightSummary[];
  availableMinutes: number;
  previousLogs: GoalDailyLogRecord[];
}): GoalDailyPlanItem[] {
  const totalBudget = Math.max(30, Math.min(720, Math.round(availableMinutes)));
  const count = Math.max(1, insights.length);

  // Weight slightly toward goals with more revision/weak concepts
  const weights = insights.map((ins) => {
    const base = ins.goal.goalKey === 'goal-dsa-cpp' ? 1.25 : ins.goal.goalKey === 'goal-communication' ? 0.75 : ins.goal.goalKey === 'goal-essential-ai' ? 0.65 : 1.15;
    const weakBoost = ins.revisionDueConcepts > 0 ? 0.25 : 0;
    return base + weakBoost;
  });
  const wSum = weights.reduce((a, b) => a + b, 0) || count;

  return insights.map((ins, i) => {
    const allocated = Math.max(10, Math.round((totalBudget * (weights[i] / wSum)) / 5) * 5);
    const prevLog = previousLogs
      .filter((l) => l.goalId === ins.goal.id && l.pendingActivitiesText.trim())
      .sort((a, b) => b.logDate.localeCompare(a.logDate))[0];

    if (ins.revisionDueConcepts > 0 && ins.weakConcepts[0]) {
      const target = ins.weakConcepts[0];
      return {
        id: `gdp-${ins.goal.goalKey}`,
        goalId: ins.goal.id,
        goalKey: ins.goal.goalKey,
        goalTitle: ins.goal.title,
        conceptId: target.id,
        title: `Revise: ${target.title}`,
        plannedMinutes: allocated,
        reason: `Weak / revision-due concept (${target.status})`,
        category: 'revision',
        done: false,
      };
    }

    if (prevLog && prevLog.pendingActivitiesText.trim()) {
      return {
        id: `gdp-${ins.goal.goalKey}`,
        goalId: ins.goal.id,
        goalKey: ins.goal.goalKey,
        goalTitle: ins.goal.title,
        conceptId: ins.currentConcept?.id || null,
        title: `Carry-over: ${prevLog.pendingActivitiesText.trim().slice(0, 70)}`,
        plannedMinutes: allocated,
        reason: `Unfinished task from ${prevLog.logDate}`,
        category: 'weak-area',
        done: false,
      };
    }

    const concept = ins.currentConcept;
    return {
      id: `gdp-${ins.goal.goalKey}`,
      goalId: ins.goal.id,
      goalKey: ins.goal.goalKey,
      goalTitle: ins.goal.title,
      conceptId: concept?.id || null,
      title: concept ? concept.title : ins.goal.title,
      plannedMinutes: allocated,
      reason: ins.nextRecommendedAction,
      category:
        ins.goal.goalKey === 'goal-dsa-cpp' || ins.goal.goalKey === 'goal-communication'
          ? 'practice'
          : 'continue',
      done: false,
    };
  });
}

export interface PeriodReviewSummary {
  period: 'daily' | 'weekly' | 'monthly';
  rangeStart: string;
  rangeEnd: string;
  totalMinutes: number;
  problemsSolved: number;
  assessmentsAttempted: number;
  conceptsCompletedCount: number;
  logsCount: number;
  learnedHighlights: string[];
  practicedHighlights: string[];
  completedConcepts: string[];
  unfinishedItems: string[];
  weakAreas: string[];
  improvements: string[];
  nextSteps: string[];
  byGoal: {
    goalId: string;
    goalTitle: string;
    minutes: number;
    problemsSolved: number;
    conceptsCompleted: number;
    assessments: number;
  }[];
}

export function buildPeriodReview({
  period,
  anchorDate,
  goals,
  concepts,
  dailyLogs,
  verifications,
}: {
  period: 'daily' | 'weekly' | 'monthly';
  anchorDate: string;
  goals: PersonalGoalRecord[];
  concepts: GoalConceptRecord[];
  dailyLogs: GoalDailyLogRecord[];
  verifications: GoalVerificationRecord[];
}): PeriodReviewSummary {
  const daysBack = period === 'daily' ? 0 : period === 'weekly' ? 6 : 29;
  const rangeStart = addDaysIso(anchorDate, -daysBack);
  const rangeEnd = anchorDate;

  const logsInRange = dailyLogs.filter(
    (l) => l.logDate >= rangeStart && l.logDate <= rangeEnd,
  );
  const verifsInRange = verifications.filter((v) => {
    const d = v.createdAt.slice(0, 10);
    return d >= rangeStart && d <= rangeEnd;
  });

  const conceptTitleMap = new Map(concepts.map((c) => [c.id, c.title]));
  const completedSet = new Set<string>();
  for (const l of logsInRange) {
    for (const c of l.conceptsCompleted || []) completedSet.add(c);
  }
  for (const v of verifsInRange) {
    if (v.resultingStatus === 'Completed') {
      const t = conceptTitleMap.get(v.conceptId);
      if (t) completedSet.add(t);
    }
  }

  const weakSet = new Set<string>();
  for (const l of logsInRange) {
    if (l.weakConceptsText.trim()) weakSet.add(l.weakConceptsText.trim());
  }
  for (const c of concepts) {
    if (c.status === 'Revision Due' || c.status === 'Practice Required') {
      weakSet.add(`${c.title} (${c.status})`);
    }
  }

  const insights = computeGoalInsights({
    goals,
    stages: [],
    concepts,
    dailyLogs,
    todayStr: anchorDate,
  });

  const byGoal = goals.map((g) => {
    const gLogs = logsInRange.filter((l) => l.goalId === g.id);
    const gVerifs = verifsInRange.filter(
      (v) => v.goalId === g.id && v.resultingStatus === 'Completed',
    );
    return {
      goalId: g.id,
      goalTitle: g.title,
      minutes: gLogs.reduce((s, l) => s + l.timeSpentMinutes, 0),
      problemsSolved: gLogs.reduce((s, l) => s + l.problemsSolved, 0),
      conceptsCompleted: Math.max(
        gLogs.reduce((s, l) => s + (l.conceptsCompleted?.length || 0), 0),
        gVerifs.length,
      ),
      assessments: gLogs.reduce((s, l) => s + l.assessmentsAttempted, 0) + verifsInRange.filter((v) => v.goalId === g.id).length,
    };
  });

  return {
    period,
    rangeStart,
    rangeEnd,
    totalMinutes: logsInRange.reduce((s, l) => s + l.timeSpentMinutes, 0),
    problemsSolved: logsInRange.reduce((s, l) => s + l.problemsSolved, 0),
    assessmentsAttempted:
      logsInRange.reduce((s, l) => s + l.assessmentsAttempted, 0) + verifsInRange.length,
    conceptsCompletedCount: completedSet.size,
    logsCount: logsInRange.length,
    learnedHighlights: logsInRange
      .map((l) => l.actualLearnedText.trim())
      .filter(Boolean)
      .slice(0, 12),
    practicedHighlights: logsInRange
      .map((l) => l.practiceCompletedText.trim())
      .filter(Boolean)
      .slice(0, 12),
    completedConcepts: Array.from(completedSet),
    unfinishedItems: logsInRange
      .map((l) => l.pendingActivitiesText.trim())
      .filter(Boolean)
      .slice(0, 10),
    weakAreas: Array.from(weakSet).slice(0, 12),
    improvements: verifsInRange
      .filter((v) => v.checkPassed && v.practiceNote.trim())
      .map((v) => `${conceptTitleMap.get(v.conceptId) || 'Concept'}: ${v.practiceNote.trim()}`)
      .slice(0, 10),
    nextSteps: insights.map((i) => `${i.goal.title}: ${i.nextRecommendedAction}`),
    byGoal,
  };
}
