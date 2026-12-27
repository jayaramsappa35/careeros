import { offlineDb } from './offlineDb.ts';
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
} from './personalGoalsEngine.ts';
import { getLocalIsoDate } from './dateUtils.ts';
import type {
  ConceptAssessmentEntry,
  ConceptLearningNotes,
  ConceptStatus,
  GoalConceptRecord,
  GoalDailyLogRecord,
  GoalDailyPlanRecord,
  GoalRoadmapStageRecord,
  GoalVerificationRecord,
  PersonalGoalRecord,
  PersonalGoalsState,
} from '../types/personalGoals.ts';

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function kvKey(userId: string): string {
  return `${userId}:ldb:personal_goals_state_v1`;
}

function jsonResp(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-CareerOS-Source': 'local-db',
    },
  });
}

const LOCAL_AI_ROADMAP_SEED_VERSION = 5;

const LOCAL_STATUS_RANK: Record<string, number> = {
  'Not Started': 0,
  'In Progress': 1,
  'Practice Required': 2,
  'Assessment Pending': 3,
  'Revision Due': 4,
  Completed: 5,
};

function mergeLocalNotes(
  baseRaw: Partial<ConceptLearningNotes> | undefined,
  extraRaw: Partial<ConceptLearningNotes> | undefined,
): Partial<ConceptLearningNotes> | undefined {
  if (!baseRaw && !extraRaw) return undefined;
  const a = baseRaw || {};
  const b = extraRaw || {};
  const pick = (x?: string, y?: string) => (x && x.trim() ? x : y || '');
  return {
    whatILearned: pick(a.whatILearned, b.whatILearned),
    conceptsUnderstood: pick(a.conceptsUnderstood, b.conceptsUnderstood),
    examplesPractised: pick(a.examplesPractised, b.examplesPractised),
    problemsSolved: pick(a.problemsSolved, b.problemsSolved),
    mistakesMade: pick(a.mistakesMade, b.mistakesMade),
    couldNotUnderstand: pick(a.couldNotUnderstand, b.couldNotUnderstand),
    nextAction: pick(a.nextAction, b.nextAction),
    evidenceLinks: pick(a.evidenceLinks, b.evidenceLinks),
    updatedAt: a.updatedAt || b.updatedAt,
    noteHistory: [
      ...(Array.isArray(a.noteHistory) ? a.noteHistory : []),
      ...(Array.isArray(b.noteHistory) ? b.noteHistory : []),
    ].slice(0, 200),
  };
}

function syncGoalRoadmapLocal(
  state: PersonalGoalsState,
  tpl: PersonalGoalTemplate,
  opts: {
    legacyDescriptions?: string[];
    legacyKeyMap?: Record<string, string>;
    pruneUntouched?: boolean;
  } = {},
): boolean {
  const { legacyDescriptions = [], legacyKeyMap = {}, pruneUntouched = false } = opts;

  const targetGoal =
    state.goals.find((g) => g.goalKey === tpl.goalKey) ||
    (state.archivedGoals || []).find((g) => g.goalKey === tpl.goalKey);
  if (!targetGoal) return false;

  if (legacyDescriptions.includes(targetGoal.description)) {
    targetGoal.description = tpl.description;
  }

  const goalStages = state.stages.filter((s) => s.goalId === targetGoal.id);
  const stageByKey = new Map(goalStages.map((s) => [s.stageKey, s]));
  const newStageKeys = new Set(tpl.stages.map((s) => s.stageKey));

  for (const st of tpl.stages) {
    const existing = stageByKey.get(st.stageKey);
    if (existing) {
      existing.stageNumber = st.stageNumber;
      existing.title = st.title;
      existing.summary = st.summary;
      existing.sortOrder = st.stageNumber;
    } else {
      const created: GoalRoadmapStageRecord = {
        id: `pgs-${st.stageKey}`,
        goalId: targetGoal.id,
        stageKey: st.stageKey,
        stageNumber: st.stageNumber,
        title: st.title,
        summary: st.summary,
        sortOrder: st.stageNumber,
      };
      state.stages.push(created);
      stageByKey.set(st.stageKey, created);
    }
  }

  const existingGoalConcepts = state.concepts.filter((c) => c.goalId === targetGoal.id);
  const conceptByKey = new Map(existingGoalConcepts.map((c) => [c.conceptKey, c]));
  const newConceptKeys = new Set<string>();

  for (const st of tpl.stages) {
    const stRow = stageByKey.get(st.stageKey);
    if (!stRow) continue;
    let idx = 0;
    for (const c of st.concepts) {
      idx++;
      newConceptKeys.add(c.conceptKey);
      const cur = conceptByKey.get(c.conceptKey);
      if (cur) {
        cur.stageId = stRow.id;
        cur.sortOrder = idx;
        if (!cur.prerequisites || cur.prerequisites.length === 0) {
          cur.prerequisites = c.prerequisites || [];
        }
      } else {
        const created: GoalConceptRecord = {
          id: `pgc-${c.conceptKey}`,
          goalId: targetGoal.id,
          stageId: stRow.id,
          conceptKey: c.conceptKey,
          title: c.title,
          simpleExplanation: c.simpleExplanation,
          whyLearn: c.whyLearn,
          smallerConcepts: c.smallerConcepts,
          prerequisites: c.prerequisites || [],
          practicalExamples: c.practicalExamples,
          exercises: c.exercises,
          commonMistakes: c.commonMistakes,
          expectedOutcome: c.expectedOutcome,
          outcomeChecklist: c.outcomeChecklist,
          completionCriteria: c.completionCriteria,
          assessments: [],
          miniCheckQuestion: c.miniCheckQuestion,
          miniCheckOptions: c.miniCheckOptions,
          miniCheckCorrectIndex: c.miniCheckCorrectIndex,
          miniCheckExplanation: c.miniCheckExplanation,
          status: 'Not Started',
          actualMinutes: 0,
          estimatedMinutes: c.estimatedMinutes,
          dsaStats: {},
          commStats: {},
          evidenceUrl: '',
          evidenceNotes: '',
          revisionDueDate: '',
          lastStudiedAt: null,
          lastVerifiedAt: null,
          sortOrder: idx,
          isCustom: false,
        };
        state.concepts.push(created);
        conceptByKey.set(c.conceptKey, created);
      }
    }
  }

  if (pruneUntouched) {
    const stage1 = stageByKey.get(tpl.stages[0].stageKey);
    const removedConceptIds = new Set<string>();
    for (const oldC of existingGoalConcepts) {
      if (newConceptKeys.has(oldC.conceptKey)) continue;
      const notesObj = oldC.learningNotes || {};
      const hasNotes = Boolean(
        notesObj.whatILearned?.trim() ||
          notesObj.conceptsUnderstood?.trim() ||
          notesObj.examplesPractised?.trim() ||
          notesObj.problemsSolved?.trim() ||
          notesObj.mistakesMade?.trim() ||
          notesObj.nextAction?.trim(),
      );
      const hasProgress =
        oldC.status !== 'Not Started' ||
        oldC.actualMinutes > 0 ||
        Boolean(oldC.evidenceUrl?.trim()) ||
        Boolean(oldC.evidenceNotes?.trim()) ||
        Boolean(oldC.lastStudiedAt) ||
        Boolean(oldC.lastVerifiedAt) ||
        hasNotes ||
        (Array.isArray(oldC.assessments) && oldC.assessments.length > 0);

      if (oldC.isCustom) {
        if (stage1 && !newStageKeys.has(state.stages.find((s) => s.id === oldC.stageId)?.stageKey || '')) {
          oldC.stageId = stage1.id;
        }
        continue;
      }

      if (!hasProgress) {
        removedConceptIds.add(oldC.id);
        continue;
      }

      const mappedKey = legacyKeyMap[oldC.conceptKey];
      const target = mappedKey ? conceptByKey.get(mappedKey) : undefined;
      if (target) {
        target.status =
          (LOCAL_STATUS_RANK[oldC.status] || 0) > (LOCAL_STATUS_RANK[target.status] || 0)
            ? oldC.status
            : target.status;
        target.actualMinutes = (target.actualMinutes || 0) + (oldC.actualMinutes || 0);
        target.evidenceUrl = target.evidenceUrl || oldC.evidenceUrl;
        target.evidenceNotes = target.evidenceNotes || oldC.evidenceNotes;
        target.revisionDueDate = target.revisionDueDate || oldC.revisionDueDate;
        target.lastStudiedAt = target.lastStudiedAt || oldC.lastStudiedAt;
        target.lastVerifiedAt = target.lastVerifiedAt || oldC.lastVerifiedAt;
        target.assessments = [...(target.assessments || []), ...(oldC.assessments || [])].slice(0, 50);
        target.learningNotes = mergeLocalNotes(target.learningNotes, oldC.learningNotes);
        state.verifications = state.verifications.map((v) =>
          v.conceptId === oldC.id ? { ...v, conceptId: target.id } : v,
        );
        removedConceptIds.add(oldC.id);
      } else if (stage1) {
        oldC.stageId = stage1.id;
      }
    }

    if (removedConceptIds.size > 0) {
      state.concepts = state.concepts.filter((c) => !removedConceptIds.has(c.id));
    }

    const activeStageIds = new Set(
      state.concepts.filter((c) => c.goalId === targetGoal.id).map((c) => c.stageId),
    );
    state.stages = state.stages.filter(
      (s) => s.goalId !== targetGoal.id || newStageKeys.has(s.stageKey) || activeStageIds.has(s.id),
    );
  }

  recalcLocal(state, targetGoal.id);
  return true;
}

function syncAiEngineerRoadmapLocal(state: PersonalGoalsState): boolean {
  const prevVersion = state.aiRoadmapSeedVersion ?? 1;
  if (prevVersion >= LOCAL_AI_ROADMAP_SEED_VERSION) return false;

  syncGoalRoadmapLocal(state, GOAL_AI_ENGINEER_ROADMAP, {
    legacyDescriptions: [
      'Develop the knowledge and practical skills needed to build, evaluate, and deploy real AI applications.',
      'Complete 17-stage AI Engineering curriculum covering Python/Data Science, ML/DL math, LLM internals, Transformers, Prompt/Context Engineering, RAG, Fine-tuning & RL alignment, LLM Inference Engineering, Agents, Evals & Security, AI System Design, Tools, From-Scratch Builds, and Research Papers.',
      'Complete 17-stage AI Engineering curriculum covering Python/Data Science, ML/DL math, LLM internals, Transformers, Pre-trained Models & APIs, Prompt/Context Engineering, RAG & Vector DBs, Fine-tuning & RL alignment, LLM Inference Engineering, Agents, Multimodal AI, Evals/Safety/Security, AI System Design, Tools, From-Scratch Builds, and Research Papers.',
    ],
    legacyKeyMap: LEGACY_AI_CONCEPT_KEY_MAP,
    pruneUntouched: prevVersion < 5,
  });

  syncGoalRoadmapLocal(state, GOAL_FULLSTACK_ROADMAP, {
    legacyDescriptions: [
      'Independently build complete, professional web applications using the MERN stack and essential web technologies.',
    ],
    pruneUntouched: false,
  });

  state.aiRoadmapSeedVersion = LOCAL_AI_ROADMAP_SEED_VERSION;
  return true;
}

async function readOrSeedState(userId: string): Promise<PersonalGoalsState> {
  const row = await offlineDb.localKV.get(kvKey(userId));
  const nowIso = new Date().toISOString();
  if (row?.value && typeof row.value === 'object') {
    const existing = row.value as Partial<PersonalGoalsState>;
    const normalized: PersonalGoalsState = {
      goals: Array.isArray(existing.goals) ? existing.goals : [],
      archivedGoals: Array.isArray(existing.archivedGoals) ? existing.archivedGoals : [],
      customGoals: Array.isArray(existing.customGoals) ? existing.customGoals : [],
      stages: Array.isArray(existing.stages) ? existing.stages : [],
      concepts: Array.isArray(existing.concepts) ? existing.concepts : [],
      verifications: Array.isArray(existing.verifications) ? existing.verifications : [],
      dailyLogs: Array.isArray(existing.dailyLogs) ? existing.dailyLogs : [],
      dailyPlan: existing.dailyPlan ?? null,
      aiRoadmapSeedVersion: existing.aiRoadmapSeedVersion ?? 1,
      source: 'local-db',
    };
    if (
      normalized.goals.length > 0 ||
      (normalized.archivedGoals?.length ?? 0) > 0 ||
      normalized.stages.length > 0
    ) {
      if (syncAiEngineerRoadmapLocal(normalized)) {
        await writeState(userId, normalized);
      }
      return normalized;
    }
  }

  const goals: PersonalGoalRecord[] = [];
  const stages: GoalRoadmapStageRecord[] = [];
  const concepts: GoalConceptRecord[] = [];

  for (const tpl of FIVE_PERSONAL_GOALS) {
    const goalId = `pg-${tpl.goalKey}`;
    goals.push({
      id: goalId,
      goalKey: tpl.goalKey,
      title: tpl.title,
      description: tpl.description,
      category: tpl.category,
      priority: tpl.priority,
      status: 'Active',
      targetDate: '',
      progressPct: 0,
      updatedAt: nowIso,
    });
    for (const st of tpl.stages) {
      const stageId = `pgs-${st.stageKey}`;
      stages.push({
        id: stageId,
        goalId,
        stageKey: st.stageKey,
        stageNumber: st.stageNumber,
        title: st.title,
        summary: st.summary,
        sortOrder: st.stageNumber,
      });
      let idx = 0;
      for (const c of st.concepts) {
        idx++;
        concepts.push({
          id: `pgc-${c.conceptKey}`,
          goalId,
          stageId,
          conceptKey: c.conceptKey,
          title: c.title,
          simpleExplanation: c.simpleExplanation,
          whyLearn: c.whyLearn,
          smallerConcepts: c.smallerConcepts,
          prerequisites: c.prerequisites || [],
          practicalExamples: c.practicalExamples,
          exercises: c.exercises,
          commonMistakes: c.commonMistakes,
          expectedOutcome: c.expectedOutcome,
          outcomeChecklist: c.outcomeChecklist,
          completionCriteria: c.completionCriteria,
          assessments: [],
          miniCheckQuestion: c.miniCheckQuestion,
          miniCheckOptions: c.miniCheckOptions,
          miniCheckCorrectIndex: c.miniCheckCorrectIndex,
          miniCheckExplanation: c.miniCheckExplanation,
          status: 'Not Started',
          actualMinutes: 0,
          estimatedMinutes: c.estimatedMinutes,
          dsaStats: {},
          commStats: {},
          evidenceUrl: '',
          evidenceNotes: '',
          revisionDueDate: '',
          lastStudiedAt: null,
          lastVerifiedAt: null,
          sortOrder: idx,
          isCustom: false,
        });
      }
    }
  }

  const state: PersonalGoalsState = {
    goals,
    customGoals: [],
    stages,
    concepts,
    verifications: [],
    dailyLogs: [],
    dailyPlan: null,
    aiRoadmapSeedVersion: LOCAL_AI_ROADMAP_SEED_VERSION,
    source: 'local-db',
  };
  await writeState(userId, state);
  return state;
}

async function writeState(userId: string, state: PersonalGoalsState): Promise<void> {
  try {
    await offlineDb.localKV.put({
      key: kvKey(userId),
      userId,
      value: state,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // ignore storage quota errors
  }
}

function recalcLocal(state: PersonalGoalsState, goalId: string): number {
  const list = state.concepts.filter((c) => c.goalId === goalId);
  if (list.length === 0) return 0;
  const done = list.filter((c) => c.status === 'Completed').length;
  const pct = Math.round((done / list.length) * 100);
  const gIdx = state.goals.findIndex((g) => g.id === goalId);
  if (gIdx >= 0) state.goals[gIdx] = { ...state.goals[gIdx], progressPct: pct };
  return pct;
}

export async function handleLocalPersonalGoalsRequest(
  userId: string,
  method: string,
  pathname: string,
  body: Record<string, unknown>,
): Promise<Response | null> {
  if (!pathname.startsWith('/api/v1/personal-goals')) return null;
  const state = await readOrSeedState(userId);
  const nowIso = new Date().toISOString();

  if (pathname === '/api/v1/personal-goals/state' && method === 'GET') {
    const todayIst = getTodayInTimezone('Asia/Kolkata');
    const dailyPlan =
      state.dailyPlan && state.dailyPlan.planDate === todayIst ? state.dailyPlan : null;
    return jsonResp({ ...state, dailyPlan, source: 'local-db' });
  }

  const verifyMatch = pathname.match(/^\/api\/v1\/personal-goals\/concepts\/([^/]+)\/verify$/);
  if (verifyMatch && method === 'POST') {
    const id = decodeURIComponent(verifyMatch[1]);
    const idx = state.concepts.findIndex((c) => c.id === id);
    if (idx === -1) return jsonResp({ error: 'Concept not found.' }, 404);
    const concept = state.concepts[idx];
    const outcomesChecked = (body.outcomesChecked as Record<string, boolean>) || {};
    const selectedOptionIndex =
      typeof body.selectedOptionIndex === 'number' ? body.selectedOptionIndex : null;
    const practiceNote = String(body.practiceNote || '');
    const confidenceScore = typeof body.confidenceScore === 'number' ? body.confidenceScore : 3;
    const minutesSpent = typeof body.minutesSpent === 'number' ? body.minutesSpent : 0;

    const checkedCount = concept.outcomeChecklist.filter(
      (_, i) => Boolean(outcomesChecked[String(i)]),
    ).length;
    const hasQuiz = Boolean(concept.miniCheckQuestion) && concept.miniCheckOptions.length > 0;
    const checkPassed = !hasQuiz || selectedOptionIndex === concept.miniCheckCorrectIndex;
    const resultingStatus = evaluateDoneVerification({
      totalOutcomes: concept.outcomeChecklist.length,
      checkedCount,
      checkPassed,
      practiceNote,
    });

    const verification: GoalVerificationRecord = {
      id: genId('pgv'),
      goalId: concept.goalId,
      conceptId: concept.id,
      outcomesChecked,
      selectedOptionIndex,
      checkPassed,
      practiceNote,
      resultingStatus,
      confidenceScore,
      createdAt: nowIso,
    };

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const updatedConcept: GoalConceptRecord = {
      ...concept,
      status: resultingStatus,
      actualMinutes: concept.actualMinutes + minutesSpent,
      lastStudiedAt: nowIso,
      lastVerifiedAt: nowIso,
      revisionDueDate: resultingStatus === 'Revision Due' ? getLocalIsoDate(tomorrow) : '',
    };
    state.concepts[idx] = updatedConcept;
    state.verifications.unshift(verification);

    const todayDate = getTodayInTimezone('Asia/Kolkata');
    const logIdx = state.dailyLogs.findIndex(
      (l) => l.goalId === concept.goalId && l.logDate === todayDate,
    );
    const existingLog = logIdx >= 0 ? state.dailyLogs[logIdx] : null;
    const appendLine = (prev: string, add: string) => {
      const a = add.trim();
      if (!a) return prev;
      if (!prev) return a;
      return prev.includes(a) ? prev : `${prev} | ${a}`;
    };
    const prevCompleted = existingLog?.conceptsCompleted || [];
    const nextCompleted =
      resultingStatus === 'Completed' && !prevCompleted.includes(concept.title)
        ? [...prevCompleted, concept.title]
        : prevCompleted;
    const nextLog: GoalDailyLogRecord = {
      id: existingLog?.id || genId('gdl'),
      goalId: concept.goalId,
      logDate: todayDate,
      plannedText: existingLog?.plannedText || '',
      actualLearnedText: appendLine(existingLog?.actualLearnedText || '', `${concept.title} (${resultingStatus})`),
      conceptsCompleted: nextCompleted,
      practiceCompletedText: appendLine(
        existingLog?.practiceCompletedText || '',
        practiceNote ? `${concept.title}: ${practiceNote.slice(0, 140)}` : '',
      ),
      timeSpentMinutes: (existingLog?.timeSpentMinutes || 0) + minutesSpent,
      problemsSolved: existingLog?.problemsSolved || 0,
      assessmentsAttempted: (existingLog?.assessmentsAttempted || 0) + 1,
      evidenceSubmittedText: existingLog?.evidenceSubmittedText || '',
      pendingActivitiesText: existingLog?.pendingActivitiesText || '',
      weakConceptsText:
        resultingStatus === 'Revision Due' || resultingStatus === 'Practice Required'
          ? appendLine(existingLog?.weakConceptsText || '', `${concept.title} (${resultingStatus})`)
          : existingLog?.weakConceptsText || '',
      updatedAt: nowIso,
    };
    if (logIdx >= 0) state.dailyLogs[logIdx] = nextLog;
    else state.dailyLogs.unshift(nextLog);

    const progressPct = recalcLocal(state, concept.goalId);
    await writeState(userId, state);

    return jsonResp(
      { verification, concept: updatedConcept, progressPct, explanation: concept.miniCheckExplanation },
      201,
    );
  }

  const cpMatch = pathname.match(/^\/api\/v1\/personal-goals\/concepts\/([^/]+)$/);
  if (cpMatch && method === 'PATCH') {
    const id = decodeURIComponent(cpMatch[1]);
    const idx = state.concepts.findIndex((c) => c.id === id);
    if (idx === -1) return jsonResp({ error: 'Concept not found.' }, 404);
    const cur = state.concepts[idx];
    const next: GoalConceptRecord = {
      ...cur,
      title: typeof body.title === 'string' ? body.title : cur.title,
      simpleExplanation:
        typeof body.simpleExplanation === 'string' ? body.simpleExplanation : cur.simpleExplanation,
      whyLearn: typeof body.whyLearn === 'string' ? body.whyLearn : cur.whyLearn,
      expectedOutcome:
        typeof body.expectedOutcome === 'string' ? body.expectedOutcome : cur.expectedOutcome,
      smallerConcepts: Array.isArray(body.smallerConcepts)
        ? (body.smallerConcepts as string[])
        : cur.smallerConcepts,
      prerequisites: Array.isArray(body.prerequisites)
        ? (body.prerequisites as string[])
        : cur.prerequisites,
      exercises: Array.isArray(body.exercises) ? (body.exercises as string[]) : cur.exercises,
      commonMistakes: Array.isArray(body.commonMistakes)
        ? (body.commonMistakes as string[])
        : cur.commonMistakes,
      completionCriteria: Array.isArray(body.completionCriteria)
        ? (body.completionCriteria as string[])
        : cur.completionCriteria,
      assessments: Array.isArray(body.assessments)
        ? (body.assessments as ConceptAssessmentEntry[])
        : cur.assessments,
      estimatedMinutes:
        typeof body.estimatedMinutes === 'number' ? body.estimatedMinutes : cur.estimatedMinutes,
      status: typeof body.status === 'string' ? (body.status as ConceptStatus) : cur.status,
      actualMinutes:
        typeof body.addMinutes === 'number'
          ? cur.actualMinutes + body.addMinutes
          : typeof body.actualMinutes === 'number'
          ? body.actualMinutes
          : cur.actualMinutes,
      evidenceUrl: typeof body.evidenceUrl === 'string' ? body.evidenceUrl : cur.evidenceUrl,
      evidenceNotes: typeof body.evidenceNotes === 'string' ? body.evidenceNotes : cur.evidenceNotes,
      revisionDueDate:
        typeof body.revisionDueDate === 'string' ? body.revisionDueDate : cur.revisionDueDate,
      dsaStats: (body.dsaStats as GoalConceptRecord['dsaStats']) || cur.dsaStats,
      commStats: (body.commStats as GoalConceptRecord['commStats']) || cur.commStats,
      learningNotes:
        body.learningNotes && typeof body.learningNotes === 'object'
          ? mergeLearningNotesSnapshot(
              cur.learningNotes,
              body.learningNotes as Partial<Omit<ConceptLearningNotes, 'noteHistory' | 'updatedAt'>>,
              nowIso,
            )
          : cur.learningNotes,
      lastStudiedAt: nowIso,
    };
    state.concepts[idx] = next;
    const progressPct = recalcLocal(state, cur.goalId);
    await writeState(userId, state);
    return jsonResp({ concept: next, progressPct });
  }

  if (cpMatch && method === 'DELETE') {
    const id = decodeURIComponent(cpMatch[1]);
    const found = state.concepts.find((c) => c.id === id);
    if (!found) return jsonResp({ error: 'Concept not found.' }, 404);
    state.concepts = state.concepts.filter((c) => c.id !== id);
    const progressPct = recalcLocal(state, found.goalId);
    await writeState(userId, state);
    return jsonResp({ deleted: true, progressPct });
  }

  if (pathname === '/api/v1/personal-goals/concepts' && method === 'POST') {
    const goalId = String(body.goalId || '');
    const stageId = String(body.stageId || '');
    const created: GoalConceptRecord = {
      id: genId('pgc'),
      goalId,
      stageId,
      conceptKey: genId('custom'),
      title: String(body.title || 'New Concept'),
      simpleExplanation: String(body.simpleExplanation || ''),
      whyLearn: String(body.whyLearn || ''),
      smallerConcepts: [],
      prerequisites: Array.isArray(body.prerequisites) ? (body.prerequisites as string[]) : [],
      practicalExamples: [],
      exercises: Array.isArray(body.exercises) ? (body.exercises as string[]) : [],
      commonMistakes: [],
      expectedOutcome: String(body.expectedOutcome || ''),
      outcomeChecklist:
        Array.isArray(body.outcomeChecklist) && body.outcomeChecklist.length > 0
          ? (body.outcomeChecklist as string[])
          : [String(body.expectedOutcome || 'Apply this concept independently')],
      completionCriteria: ['Complete hands-on exercise', 'Pass verification check'],
      assessments: [],
      miniCheckQuestion: '',
      miniCheckOptions: [],
      miniCheckCorrectIndex: 0,
      miniCheckExplanation: '',
      status: 'Not Started',
      actualMinutes: 0,
      estimatedMinutes: typeof body.estimatedMinutes === 'number' ? body.estimatedMinutes : 45,
      dsaStats: {},
      commStats: {},
      evidenceUrl: '',
      evidenceNotes: '',
      revisionDueDate: '',
      lastStudiedAt: null,
      lastVerifiedAt: null,
      sortOrder: 99,
      isCustom: true,
    };
    state.concepts.push(created);
    const progressPct = recalcLocal(state, goalId);
    await writeState(userId, state);
    return jsonResp({ concept: created, progressPct }, 201);
  }

  if (pathname === '/api/v1/personal-goals/stages' && method === 'POST') {
    const goalId = String(body.goalId || '');
    const existing = state.stages.filter((s) => s.goalId === goalId);
    const nextNum = existing.reduce((m, s) => Math.max(m, s.stageNumber), 0) + 1;
    const stage: GoalRoadmapStageRecord = {
      id: genId('pgs'),
      goalId,
      stageKey: genId('cst'),
      stageNumber: nextNum,
      title: String(body.title || `Stage ${nextNum}`),
      summary: String(body.summary || ''),
      sortOrder: nextNum,
    };
    state.stages.push(stage);
    await writeState(userId, state);
    return jsonResp({ stage }, 201);
  }

  const stMatch = pathname.match(/^\/api\/v1\/personal-goals\/stages\/([^/]+)$/);
  if (stMatch && method === 'PATCH') {
    const id = decodeURIComponent(stMatch[1]);
    const idx = state.stages.findIndex((s) => s.id === id);
    if (idx === -1) return jsonResp({ error: 'Stage not found.' }, 404);
    state.stages[idx] = {
      ...state.stages[idx],
      title: typeof body.title === 'string' ? body.title : state.stages[idx].title,
      summary: typeof body.summary === 'string' ? body.summary : state.stages[idx].summary,
      sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : state.stages[idx].sortOrder,
    };
    await writeState(userId, state);
    return jsonResp({ stage: state.stages[idx] });
  }

  if (stMatch && method === 'DELETE') {
    const id = decodeURIComponent(stMatch[1]);
    const found = state.stages.find((s) => s.id === id);
    if (!found) return jsonResp({ error: 'Stage not found.' }, 404);
    state.stages = state.stages.filter((s) => s.id !== id);
    state.concepts = state.concepts.filter((c) => c.stageId !== id);
    const progressPct = recalcLocal(state, found.goalId);
    await writeState(userId, state);
    return jsonResp({ deleted: true, progressPct });
  }

  if (pathname === '/api/v1/personal-goals/stages/reorder' && method === 'POST') {
    const orderedIds = Array.isArray(body.orderedIds) ? (body.orderedIds as string[]) : [];
    for (let i = 0; i < orderedIds.length; i++) {
      const idx = state.stages.findIndex((s) => s.id === orderedIds[i]);
      if (idx >= 0) {
        state.stages[idx] = { ...state.stages[idx], sortOrder: i + 1, stageNumber: i + 1 };
      }
    }
    await writeState(userId, state);
    return jsonResp({ ok: true });
  }

  if (pathname === '/api/v1/personal-goals/concepts/reorder' && method === 'POST') {
    const orderedIds = Array.isArray(body.orderedIds) ? (body.orderedIds as string[]) : [];
    for (let i = 0; i < orderedIds.length; i++) {
      const idx = state.concepts.findIndex((c) => c.id === orderedIds[i]);
      if (idx >= 0) {
        state.concepts[idx] = { ...state.concepts[idx], sortOrder: i + 1 };
      }
    }
    await writeState(userId, state);
    return jsonResp({ ok: true });
  }

  if (pathname === '/api/v1/personal-goals/goals' && method === 'POST') {
    const title = String(body.title || 'New Goal').trim();
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'custom';
    const created: PersonalGoalRecord = {
      id: genId('pg'),
      goalKey: `goal-${slug}-${Date.now().toString(36)}`,
      title,
      description: String(body.description || ''),
      category: String(body.category || 'Personal Goal'),
      priority: String(body.priority || 'High'),
      status: 'Active',
      targetDate: String(body.targetDate || ''),
      progressPct: 0,
      archivedAt: null,
      updatedAt: nowIso,
    };
    const stage: GoalRoadmapStageRecord = {
      id: genId('pgs'),
      goalId: created.id,
      stageKey: genId('st'),
      stageNumber: 1,
      title:
        typeof body.initialStageTitle === 'string' && body.initialStageTitle.trim()
          ? body.initialStageTitle.trim()
          : 'Stage 1: Foundations',
      summary: 'Add topics and concepts you want to master here.',
      sortOrder: 1,
    };
    state.goals.push(created);
    state.stages.push(stage);
    await writeState(userId, state);
    return jsonResp({ goal: created, stage }, 201);
  }

  const goalArchiveMatch = pathname.match(/^\/api\/v1\/personal-goals\/goals\/([^/]+)\/archive$/);
  if (goalArchiveMatch && method === 'POST') {
    const goalId = decodeURIComponent(goalArchiveMatch[1]);
    const archive = body.archive !== false;
    state.archivedGoals = state.archivedGoals || [];
    if (archive) {
      const idx = state.goals.findIndex((g) => g.id === goalId);
      if (idx === -1) return jsonResp({ error: 'Goal not found.' }, 404);
      const [removed] = state.goals.splice(idx, 1);
      state.archivedGoals.push({ ...removed, status: 'Archived', archivedAt: nowIso, updatedAt: nowIso });
    } else {
      const idx = state.archivedGoals.findIndex((g) => g.id === goalId);
      if (idx === -1) return jsonResp({ error: 'Goal not found.' }, 404);
      const [restored] = state.archivedGoals.splice(idx, 1);
      state.goals.push({ ...restored, status: 'Active', archivedAt: null, updatedAt: nowIso });
    }
    await writeState(userId, state);
    return jsonResp({ ok: true, archived: archive });
  }

  const goalMatch = pathname.match(/^\/api\/v1\/personal-goals\/goals\/([^/]+)$/);
  if (goalMatch && method === 'PATCH') {
    const goalId = decodeURIComponent(goalMatch[1]);
    const idx = state.goals.findIndex((g) => g.id === goalId);
    if (idx === -1) return jsonResp({ error: 'Goal not found.' }, 404);
    const cur = state.goals[idx];
    const updated: PersonalGoalRecord = {
      ...cur,
      title: typeof body.title === 'string' ? body.title : cur.title,
      description: typeof body.description === 'string' ? body.description : cur.description,
      category: typeof body.category === 'string' ? body.category : cur.category,
      priority: typeof body.priority === 'string' ? body.priority : cur.priority,
      targetDate: typeof body.targetDate === 'string' ? body.targetDate : cur.targetDate,
      status: typeof body.status === 'string' ? body.status : cur.status,
      updatedAt: nowIso,
    };
    state.goals[idx] = updated;
    await writeState(userId, state);
    return jsonResp({ goal: updated });
  }

  if (goalMatch && method === 'DELETE') {
    const goalId = decodeURIComponent(goalMatch[1]);
    const prevLen = state.goals.length + (state.archivedGoals?.length || 0);
    state.goals = state.goals.filter((g) => g.id !== goalId);
    state.archivedGoals = (state.archivedGoals || []).filter((g) => g.id !== goalId);
    state.stages = state.stages.filter((s) => s.goalId !== goalId);
    state.concepts = state.concepts.filter((c) => c.goalId !== goalId);
    if (state.goals.length + (state.archivedGoals?.length || 0) === prevLen) {
      return jsonResp({ error: 'Goal not found.' }, 404);
    }
    await writeState(userId, state);
    return jsonResp({ deleted: true, id: goalId });
  }

  if (pathname === '/api/v1/personal-goals/daily-log' && method === 'PUT') {
    const goalId = String(body.goalId || '');
    const logDate = String(body.logDate || nowIso.slice(0, 10));
    const idx = state.dailyLogs.findIndex((l) => l.goalId === goalId && l.logDate === logDate);
    const record: GoalDailyLogRecord = {
      id: idx >= 0 ? state.dailyLogs[idx].id : genId('gdl'),
      goalId,
      logDate,
      plannedText: String(body.plannedText || ''),
      actualLearnedText: String(body.actualLearnedText || ''),
      conceptsCompleted: Array.isArray(body.conceptsCompleted)
        ? (body.conceptsCompleted as string[])
        : [],
      practiceCompletedText: String(body.practiceCompletedText || ''),
      timeSpentMinutes: typeof body.timeSpentMinutes === 'number' ? body.timeSpentMinutes : 0,
      problemsSolved: typeof body.problemsSolved === 'number' ? body.problemsSolved : 0,
      assessmentsAttempted:
        typeof body.assessmentsAttempted === 'number' ? body.assessmentsAttempted : 0,
      evidenceSubmittedText: String(body.evidenceSubmittedText || ''),
      pendingActivitiesText: String(body.pendingActivitiesText || ''),
      weakConceptsText: String(body.weakConceptsText || ''),
      updatedAt: nowIso,
    };
    if (idx >= 0) state.dailyLogs[idx] = record;
    else state.dailyLogs.unshift(record);
    await writeState(userId, state);
    return jsonResp({ dailyLog: record });
  }

  if (pathname === '/api/v1/personal-goals/daily-plan' && method === 'PUT') {
    const prev = state.dailyPlan;
    const planDate = String(body.planDate || getTodayInTimezone('Asia/Kolkata'));
    const sameDay = prev?.planDate === planDate;
    const plan: GoalDailyPlanRecord = {
      planDate,
      availableMinutes: typeof body.availableMinutes === 'number' ? body.availableMinutes : 180,
      items: Array.isArray(body.items) ? (body.items as GoalDailyPlanRecord['items']) : [],
      notes: String(body.notes || ''),
      missedReasons:
        typeof body.missedReasons === 'string'
          ? body.missedReasons
          : sameDay
            ? prev?.missedReasons || ''
            : '',
      confirmedAt:
        body.confirmedAt === null
          ? null
          : typeof body.confirmedAt === 'string'
            ? body.confirmedAt
            : sameDay
              ? prev?.confirmedAt || null
              : null,
      updatedAt: nowIso,
    };
    state.dailyPlan = plan;
    await writeState(userId, state);
    return jsonResp({ dailyPlan: plan });
  }

  if (pathname === '/api/v1/personal-goals/log-time' && method === 'POST') {
    const goalId = String(body.goalId || '');
    const conceptId = typeof body.conceptId === 'string' && body.conceptId ? body.conceptId : null;
    const minutes = Math.max(1, Math.min(480, Number(body.minutes) || 0));
    const note = String(body.note || '').trim();
    const source = String(body.source || 'manual');
    const todayDate = getTodayInTimezone('Asia/Kolkata');
    let conceptTitle = '';

    if (conceptId) {
      const cIdx = state.concepts.findIndex((c) => c.id === conceptId);
      if (cIdx >= 0) {
        const cur = state.concepts[cIdx];
        conceptTitle = cur.title;
        state.concepts[cIdx] = {
          ...cur,
          actualMinutes: cur.actualMinutes + minutes,
          status: cur.status === 'Not Started' ? 'In Progress' : cur.status,
          lastStudiedAt: nowIso,
        };
      }
    }

    const logIdx = state.dailyLogs.findIndex((l) => l.goalId === goalId && l.logDate === todayDate);
    const existingLog = logIdx >= 0 ? state.dailyLogs[logIdx] : null;
    const tag = source === 'timer' ? 'Timer' : source === 'check-in' ? 'Check-In' : 'Study';
    const entryText = [conceptTitle, note].filter(Boolean).join(': ');
    const line = entryText ? `[${tag} ${minutes}m] ${entryText}` : '';
    const prevLearned = existingLog?.actualLearnedText || '';
    const nextLog: GoalDailyLogRecord = {
      id: existingLog?.id || genId('gdl'),
      goalId,
      logDate: todayDate,
      plannedText: existingLog?.plannedText || '',
      actualLearnedText: line ? (prevLearned ? `${prevLearned} | ${line}` : line) : prevLearned,
      conceptsCompleted: existingLog?.conceptsCompleted || [],
      practiceCompletedText: existingLog?.practiceCompletedText || '',
      timeSpentMinutes: (existingLog?.timeSpentMinutes || 0) + minutes,
      problemsSolved: existingLog?.problemsSolved || 0,
      assessmentsAttempted: existingLog?.assessmentsAttempted || 0,
      evidenceSubmittedText: existingLog?.evidenceSubmittedText || '',
      pendingActivitiesText: existingLog?.pendingActivitiesText || '',
      weakConceptsText: existingLog?.weakConceptsText || '',
      updatedAt: nowIso,
    };
    if (logIdx >= 0) state.dailyLogs[logIdx] = nextLog;
    else state.dailyLogs.unshift(nextLog);
    await writeState(userId, state);
    return jsonResp({ ok: true, minutes, logDate: todayDate }, 201);
  }

  return null;
}
