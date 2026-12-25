import { offlineDb } from './offlineDb.ts';
import { FIVE_PERSONAL_GOALS } from '../data/personalGoals/index.ts';
import {
  evaluateDoneVerification,
  getTodayInTimezone,
  mergeLearningNotesSnapshot,
} from './personalGoalsEngine.ts';
import type {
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

async function readOrSeedState(userId: string): Promise<PersonalGoalsState> {
  const row = await offlineDb.localKV.get(kvKey(userId));
  const nowIso = new Date().toISOString();
  if (row?.value && typeof row.value === 'object') {
    const existing = row.value as PersonalGoalsState;
    const goalByKey = new Map(existing.goals.map((g) => [g.goalKey, g]));
    const stageByKey = new Map(existing.stages.map((s) => [`${s.goalId}:${s.stageKey}`, s]));
    const conceptKeys = new Set(existing.concepts.map((c) => `${c.goalId}:${c.conceptKey}`));
    let dirty = false;

    for (const tpl of FIVE_PERSONAL_GOALS) {
      let g = goalByKey.get(tpl.goalKey);
      if (!g) {
        g = {
          id: `pg-${tpl.goalKey}`,
          goalKey: tpl.goalKey,
          title: tpl.title,
          description: tpl.description,
          category: tpl.category,
          priority: tpl.priority,
          status: 'Active',
          targetDate: '',
          progressPct: 0,
          updatedAt: nowIso,
        };
        existing.goals.push(g);
        goalByKey.set(tpl.goalKey, g);
        dirty = true;
      }
      for (const st of tpl.stages) {
        const sKey = `${g.id}:${st.stageKey}`;
        let stage = stageByKey.get(sKey);
        if (!stage) {
          stage = {
            id: `pgs-${st.stageKey}`,
            goalId: g.id,
            stageKey: st.stageKey,
            stageNumber: st.stageNumber,
            title: st.title,
            summary: st.summary,
            sortOrder: st.stageNumber,
          };
          existing.stages.push(stage);
          stageByKey.set(sKey, stage);
          dirty = true;
        }
        let idx = existing.concepts.filter((c) => c.stageId === stage!.id).length;
        for (const c of st.concepts) {
          const cKey = `${g.id}:${c.conceptKey}`;
          if (conceptKeys.has(cKey)) continue;
          idx++;
          existing.concepts.push({
            id: `pgc-${c.conceptKey}`,
            goalId: g.id,
            stageId: stage.id,
            conceptKey: c.conceptKey,
            title: c.title,
            simpleExplanation: c.simpleExplanation,
            whyLearn: c.whyLearn,
            smallerConcepts: c.smallerConcepts,
            practicalExamples: c.practicalExamples,
            exercises: c.exercises,
            commonMistakes: c.commonMistakes,
            expectedOutcome: c.expectedOutcome,
            outcomeChecklist: c.outcomeChecklist,
            completionCriteria: c.completionCriteria,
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
          conceptKeys.add(cKey);
          dirty = true;
        }
      }
    }
    if (dirty) {
      for (const g of existing.goals) recalcLocal(existing, g.id);
      await writeState(userId, existing);
    }
    return existing;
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
          practicalExamples: c.practicalExamples,
          exercises: c.exercises,
          commonMistakes: c.commonMistakes,
          expectedOutcome: c.expectedOutcome,
          outcomeChecklist: c.outcomeChecklist,
          completionCriteria: c.completionCriteria,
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
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const updatedConcept: GoalConceptRecord = {
      ...concept,
      status: resultingStatus,
      actualMinutes: concept.actualMinutes + minutesSpent,
      lastStudiedAt: nowIso,
      lastVerifiedAt: nowIso,
      revisionDueDate: resultingStatus === 'Revision Due' ? tomorrow.toISOString().slice(0, 10) : '',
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
      exercises: Array.isArray(body.exercises) ? (body.exercises as string[]) : cur.exercises,
      commonMistakes: Array.isArray(body.commonMistakes)
        ? (body.commonMistakes as string[])
        : cur.commonMistakes,
      completionCriteria: Array.isArray(body.completionCriteria)
        ? (body.completionCriteria as string[])
        : cur.completionCriteria,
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
      practicalExamples: [],
      exercises: Array.isArray(body.exercises) ? (body.exercises as string[]) : [],
      commonMistakes: [],
      expectedOutcome: String(body.expectedOutcome || ''),
      outcomeChecklist:
        Array.isArray(body.outcomeChecklist) && body.outcomeChecklist.length > 0
          ? (body.outcomeChecklist as string[])
          : [String(body.expectedOutcome || 'Apply this concept independently')],
      completionCriteria: ['Complete hands-on exercise', 'Pass verification check'],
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
