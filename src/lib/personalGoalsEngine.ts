import type {
  ConceptLearningNoteSnapshot,
  ConceptLearningNotes,
  ConceptStatus,
  GoalConceptRecord,
  GoalDailyLogRecord,
  GoalDailyPlanItem,
  GoalRoadmapStageRecord,
  GoalVerificationRecord,
  PersonalGoalRecord,
} from '../types/personalGoals.ts';
import type { HourlyCheckIn, ReminderPreferences } from '../types/career.ts';
import { getLocalIsoDate } from './dateUtils.ts';

export function getTodayInTimezone(timeZone = 'Asia/Kolkata', now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return getLocalIsoDate(now);
  }
}

export interface GoalAssessmentProfile {
  methodTitle: string;
  taskPrompt: string;
  proofLabel: string;
  proofPlaceholder: string;
  requiredHint: string;
}

export function getGoalAssessmentProfile(goalKey?: string): GoalAssessmentProfile {
  switch (goalKey) {
    case 'goal-ai-engineer':
      return {
        methodTitle: 'AI Engineering Coding & Implementation Check',
        taskPrompt: 'Implement the concept in Python/code, run it on a real input, and summarize the output and edge cases.',
        proofLabel: 'Implementation / evaluation proof',
        proofPlaceholder: 'e.g. Implemented vector cosine similarity in Python using NumPy, tested on 3 query pairs, handled zero-vector division safely...',
        requiredHint: 'Include what you coded, input tested, and measured result (min 8 chars).',
      };
    case 'goal-fullstack-dev':
      return {
        methodTitle: 'Full-Stack Feature & Debugging Check',
        taskPrompt: 'Build, wire, or debug a working route/component/query and confirm both happy-path and error handling.',
        proofLabel: 'Feature / debugging proof',
        proofPlaceholder: 'e.g. Built POST /api/notes with Zod validation + optimistic UI update, verified 400 error on blank title and persistence after reload...',
        requiredHint: 'Include the feature/route built or bug fixed and how you tested it.',
      };
    case 'goal-dsa-cpp':
      return {
        methodTitle: 'DSA Solo Solve & Complexity Check',
        taskPrompt: 'Solve at least one problem independently in C++, dry-run edge cases, and record time/space complexity.',
        proofLabel: 'Problem solved + complexity proof',
        proofPlaceholder: 'e.g. Solved Subarray Sum Equals K solo in C++ in 24m using prefix sum + unordered_map. Time O(n), Space O(n). Edge case: negative nums...',
        requiredHint: 'Mention problem name, solo/hinted status, and Time/Space complexity.',
      };
    case 'goal-communication':
      return {
        methodTitle: 'Recorded / Transcribed Speaking Drill Check',
        taskPrompt: 'Complete a timed speaking drill, review grammar/filler words/clarity, and log one concrete improvement.',
        proofLabel: 'Speaking drill transcript / self-review',
        proofPlaceholder: 'e.g. Spoke 2 min on REST vs GraphQL without notes. Caught 4 "um" fillers and fixed past-tense slip; re-recorded intro cleanly...',
        requiredHint: 'Include drill duration, topic spoken, and one specific speaking fix.',
      };
    case 'goal-essential-ai':
      return {
        methodTitle: 'Concept Explanation & Quiz Check',
        taskPrompt: 'Explain the concept in plain language with one real-world use case and one limitation/risk.',
        proofLabel: 'Plain-language explanation + use case',
        proofPlaceholder: 'e.g. Explained RAG in 3 sentences as open-book lookup for LLMs; example: support bot over docs; risk: stale or wrongly chunked docs...',
        requiredHint: 'Include a plain-language summary, concrete example, and risk/limit.',
      };
    default:
      return {
        methodTitle: 'Hands-on Outcome Verification',
        taskPrompt: 'Provide concrete evidence of what you built, solved, practiced, or explained.',
        proofLabel: 'Practical work / proof',
        proofPlaceholder: 'Summarize the code written, problem solved, or practice completed...',
        requiredHint: 'Minimum 8 characters describing real work completed.',
      };
  }
}

export interface OverdueSlot {
  windowStart: string;
  windowEnd: string;
  label: string;
}

function getLocalClock(now: Date, timeZone: string): { date: string; hour: number; minute: number } {
  try {
    const date = getTodayInTimezone(timeZone, now);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const hour = hourRaw === 24 ? 0 : hourRaw;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return { date, hour, minute };
  } catch {
    return { date: getLocalIsoDate(now), hour: now.getHours(), minute: now.getMinutes() };
  }
}

function isQuietHourLocal(hour: number, quietStart: number, quietEnd: number): boolean {
  if (quietStart === quietEnd) return false;
  if (quietStart > quietEnd) return hour >= quietStart || hour < quietEnd;
  return hour >= quietStart && hour < quietEnd;
}

/**
 * Computes elapsed active check-in windows today that have zero acknowledged/submitted record.
 * Strictly based on real checkIns stored for `date`; never fabricates missing or completed counts.
 */
export function computeOverdueSlots({
  date,
  preferences,
  checkIns,
  now = new Date(),
}: {
  date?: string;
  preferences: ReminderPreferences;
  checkIns: HourlyCheckIn[];
  now?: Date;
}): OverdueSlot[] {
  if (!preferences.enabled || preferences.paused) return [];
  const tz = preferences.timezone || 'Asia/Kolkata';
  const clock = getLocalClock(now, tz);
  const targetDate = date || clock.date;
  if (targetDate > clock.date) return [];

  const stepMin = Math.max(30, Math.min(180, preferences.intervalMinutes || 60));
  const startMin = Math.max(0, preferences.activeStartHour) * 60;
  const endMin = Math.min(24, preferences.activeEndHour) * 60;
  const nowTotalMin = targetDate === clock.date ? clock.hour * 60 + clock.minute : 24 * 60;

  const acknowledgedStarts = new Set(
    checkIns
      .filter((c) => c.checkInDate === targetDate && c.accountabilityStatus !== 'Awaiting response')
      .map((c) => c.windowStart),
  );

  const fmt = (m: number) => {
    const h = Math.floor(m / 60) % 24;
    const mm = m % 60;
    return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  };

  const overdue: OverdueSlot[] = [];
  for (let m = startMin; m + stepMin <= endMin; m += stepMin) {
    // Only mark a window overdue once it has actually ended
    if (m + stepMin > nowTotalMin) break;
    const hour = Math.floor(m / 60);
    if (isQuietHourLocal(hour, preferences.quietStartHour, preferences.quietEndHour)) continue;
    const ws = fmt(m);
    const we = fmt(m + stepMin);
    if (!acknowledgedStarts.has(ws)) {
      overdue.push({ windowStart: ws, windowEnd: we, label: `${ws} - ${we}` });
    }
  }
  return overdue;
}

export function computeResumeTarget(concepts: GoalConceptRecord[]): GoalConceptRecord | null {
  if (concepts.length === 0) return null;
  const incomplete = concepts.filter((c) => c.status !== 'Completed');
  const studied = incomplete
    .filter((c) => Boolean(c.lastStudiedAt))
    .sort((a, b) => (b.lastStudiedAt || '').localeCompare(a.lastStudiedAt || ''));
  if (studied.length > 0) return studied[0];

  const active = incomplete.find(
    (c) =>
      c.status === 'In Progress' ||
      c.status === 'Practice Required' ||
      c.status === 'Assessment Pending' ||
      c.status === 'Revision Due',
  );
  if (active) return active;

  return incomplete[0] || concepts[0];
}

export function computeLastCompletedConcept(concepts: GoalConceptRecord[]): GoalConceptRecord | null {
  const completed = concepts.filter((c) => c.status === 'Completed');
  if (completed.length === 0) return null;
  completed.sort((a, b) =>
    (b.lastVerifiedAt || b.lastStudiedAt || '').localeCompare(a.lastVerifiedAt || a.lastStudiedAt || ''),
  );
  return completed[0];
}

export function mergeLearningNotesSnapshot(
  existingRaw: Partial<ConceptLearningNotes> | null | undefined,
  incoming: Partial<Omit<ConceptLearningNotes, 'noteHistory' | 'updatedAt'>>,
  nowIso = new Date().toISOString(),
): ConceptLearningNotes {
  const prev: ConceptLearningNotes = {
    whatILearned: existingRaw?.whatILearned || '',
    conceptsUnderstood: existingRaw?.conceptsUnderstood || '',
    examplesPractised: existingRaw?.examplesPractised || '',
    problemsSolved: existingRaw?.problemsSolved || '',
    mistakesMade: existingRaw?.mistakesMade || '',
    couldNotUnderstand: existingRaw?.couldNotUnderstand || '',
    nextAction: existingRaw?.nextAction || '',
    evidenceLinks: existingRaw?.evidenceLinks || '',
    updatedAt: existingRaw?.updatedAt,
    noteHistory: Array.isArray(existingRaw?.noteHistory) ? existingRaw!.noteHistory : [],
  };

  const fields: (keyof Omit<ConceptLearningNotes, 'noteHistory' | 'updatedAt'>)[] = [
    'whatILearned',
    'conceptsUnderstood',
    'examplesPractised',
    'problemsSolved',
    'mistakesMade',
    'couldNotUnderstand',
    'nextAction',
    'evidenceLinks',
  ];

  const hasPrevContent = fields.some((f) => prev[f].trim().length > 0);
  const nextVals = {
    whatILearned: incoming.whatILearned ?? prev.whatILearned,
    conceptsUnderstood: incoming.conceptsUnderstood ?? prev.conceptsUnderstood,
    examplesPractised: incoming.examplesPractised ?? prev.examplesPractised,
    problemsSolved: incoming.problemsSolved ?? prev.problemsSolved,
    mistakesMade: incoming.mistakesMade ?? prev.mistakesMade,
    couldNotUnderstand: incoming.couldNotUnderstand ?? prev.couldNotUnderstand,
    nextAction: incoming.nextAction ?? prev.nextAction,
    evidenceLinks: incoming.evidenceLinks ?? prev.evidenceLinks,
  };
  const changed = fields.some((f) => nextVals[f] !== prev[f]);

  let nextHistory = prev.noteHistory;
  if (hasPrevContent && changed) {
    const snap: ConceptLearningNoteSnapshot = {
      savedAt: prev.updatedAt || nowIso,
      whatILearned: prev.whatILearned,
      conceptsUnderstood: prev.conceptsUnderstood,
      examplesPractised: prev.examplesPractised,
      problemsSolved: prev.problemsSolved,
      mistakesMade: prev.mistakesMade,
      couldNotUnderstand: prev.couldNotUnderstand,
      nextAction: prev.nextAction,
      evidenceLinks: prev.evidenceLinks,
    };
    nextHistory = [snap, ...prev.noteHistory].slice(0, 200);
  }

  return {
    ...nextVals,
    updatedAt: nowIso,
    noteHistory: nextHistory,
  };
}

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
      computeResumeTarget(gConcepts) || gConcepts[gConcepts.length - 1] || null;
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

export interface GoalContinuitySummary {
  goal: PersonalGoalRecord;
  currentStage: GoalRoadmapStageRecord | null;
  currentConcept: GoalConceptRecord | null;
  lastCompletedConcept: GoalConceptRecord | null;
  lastSavedNotes: {
    concept: GoalConceptRecord;
    preview: string;
    nextAction: string;
    updatedAt: string;
  } | null;
  latestAssessment: {
    conceptId: string;
    conceptTitle: string;
    label: string;
    passed: boolean;
    scorePct: number | null;
    date: string;
  } | null;
  assessmentsCount: number;
  weakConcepts: GoalConceptRecord[];
  nextRecommendedConcept: GoalConceptRecord | null;
}

function getConceptNotesPreview(c: GoalConceptRecord): string {
  const n = c.learningNotes;
  if (!n) return '';
  return (
    n.whatILearned?.trim() ||
    n.conceptsUnderstood?.trim() ||
    n.examplesPractised?.trim() ||
    n.problemsSolved?.trim() ||
    n.nextAction?.trim() ||
    n.mistakesMade?.trim() ||
    n.couldNotUnderstand?.trim() ||
    n.evidenceLinks?.trim() ||
    ''
  );
}

export function computeGoalContinuity({
  goal,
  stages,
  concepts,
  verifications,
  todayStr,
}: {
  goal: PersonalGoalRecord;
  stages: GoalRoadmapStageRecord[];
  concepts: GoalConceptRecord[];
  verifications: GoalVerificationRecord[];
  todayStr: string;
}): GoalContinuitySummary {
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

  const currentConcept = computeResumeTarget(gConcepts);
  const currentStage = currentConcept
    ? gStages.find((s) => s.id === currentConcept.stageId) || gStages[0] || null
    : gStages[0] || null;
  const lastCompletedConcept = computeLastCompletedConcept(gConcepts);

  const notedConcepts = gConcepts
    .map((c) => ({ concept: c, preview: getConceptNotesPreview(c) }))
    .filter((entry) => entry.preview.length > 0)
    .sort((a, b) =>
      (b.concept.learningNotes?.updatedAt || b.concept.lastStudiedAt || '').localeCompare(
        a.concept.learningNotes?.updatedAt || a.concept.lastStudiedAt || '',
      ),
    );
  const topNote = notedConcepts[0] || null;
  const lastSavedNotes = topNote
    ? {
        concept: topNote.concept,
        preview: topNote.preview,
        nextAction: topNote.concept.learningNotes?.nextAction?.trim() || '',
        updatedAt:
          topNote.concept.learningNotes?.updatedAt ||
          topNote.concept.lastStudiedAt ||
          '',
      }
    : null;

  const weakConcepts = gConcepts.filter(
    (c) =>
      c.status === 'Revision Due' ||
      c.status === 'Practice Required' ||
      c.status === 'Assessment Pending' ||
      Boolean(c.revisionDueDate && c.revisionDueDate <= todayStr),
  );

  // Collect assessments from both formal verifications and per-concept assessment logs
  const conceptMap = new Map(gConcepts.map((c) => [c.id, c]));
  type AssessmentEntry = NonNullable<GoalContinuitySummary['latestAssessment']>;
  const assessmentEntries: AssessmentEntry[] = [];

  for (const v of verifications) {
    if (v.goalId !== goal.id) continue;
    const c = conceptMap.get(v.conceptId);
    assessmentEntries.push({
      conceptId: v.conceptId,
      conceptTitle: c?.title || 'Concept',
      label: `Mastery check (${v.resultingStatus})`,
      passed: v.checkPassed,
      scorePct: v.confidenceScore ? Math.round((v.confidenceScore / 5) * 100) : null,
      date: v.createdAt || '',
    });
  }

  for (const c of gConcepts) {
    const customAssessments = Array.isArray(c.assessments) ? c.assessments : [];
    for (const a of customAssessments) {
      assessmentEntries.push({
        conceptId: c.id,
        conceptTitle: c.title,
        label: a.title || 'Assessment',
        passed: a.passed,
        scorePct: typeof a.scorePct === 'number' ? a.scorePct : null,
        date: a.date || '',
      });
    }
  }

  assessmentEntries.sort((a, b) => b.date.localeCompare(a.date));
  const latestAssessment = assessmentEntries[0] || null;

  // Compute next recommended concept in roadmap progression
  let nextRecommendedConcept: GoalConceptRecord | null = null;
  if (weakConcepts.length > 0 && weakConcepts[0].id !== currentConcept?.id) {
    nextRecommendedConcept = weakConcepts[0];
  } else if (currentConcept) {
    const idx = gConcepts.findIndex((c) => c.id === currentConcept.id);
    if (currentConcept.status === 'Not Started') {
      nextRecommendedConcept = currentConcept;
    } else if (idx >= 0) {
      nextRecommendedConcept =
        gConcepts.slice(idx + 1).find((c) => c.status !== 'Completed') ||
        gConcepts.find((c) => c.status !== 'Completed' && c.id !== currentConcept.id) ||
        currentConcept;
    }
  } else {
    nextRecommendedConcept = gConcepts.find((c) => c.status !== 'Completed') || null;
  }

  return {
    goal,
    currentStage,
    currentConcept,
    lastCompletedConcept,
    lastSavedNotes,
    latestAssessment,
    assessmentsCount: assessmentEntries.length,
    weakConcepts,
    nextRecommendedConcept,
  };
}

function splitMinutes(total: number, parts: number): number[] {
  if (parts <= 1) return [total];
  const base = Math.max(10, Math.floor(total / parts / 5) * 5);
  const res = Array.from({ length: parts }, () => base);
  let remainder = total - base * parts;
  let idx = 0;
  while (remainder >= 5 && idx < parts * 4) {
    res[idx % parts] += 5;
    remainder -= 5;
    idx++;
  }
  return res;
}

export function generateSmartDailyPlan({
  insights,
  availableMinutes = 120,
  previousLogs,
  concepts = [],
  stages = [],
}: {
  insights: GoalInsightSummary[];
  availableMinutes: number;
  previousLogs: GoalDailyLogRecord[];
  concepts?: GoalConceptRecord[];
  stages?: GoalRoadmapStageRecord[];
}): GoalDailyPlanItem[] {
  const totalBudget = Math.max(25, Math.min(720, Math.round(availableMinutes)));
  const count = Math.max(1, insights.length);

  // Weight slightly toward goals with more revision/weak concepts & deep AI roadmap
  const weights = insights.map((ins) => {
    const base =
      ins.goal.goalKey === 'goal-ai-engineer'
        ? 1.45
        : ins.goal.goalKey === 'goal-dsa-cpp'
          ? 1.2
          : ins.goal.goalKey === 'goal-communication'
            ? 0.7
            : ins.goal.goalKey === 'goal-essential-ai'
              ? 0.6
              : 1.1;
    const weakBoost = ins.revisionDueConcepts > 0 ? 0.25 : 0;
    return base + weakBoost;
  });
  const wSum = weights.reduce((a, b) => a + b, 0) || count;

  // Keep total realistic and never exceed budget when user lowers available time
  const minFloor = totalBudget >= count * 10 ? 10 : 5;
  const rawAllocs = insights.map((_, i) =>
    Math.max(minFloor, Math.round((totalBudget * (weights[i] / wSum)) / 5) * 5),
  );
  let sum = rawAllocs.reduce((a, b) => a + b, 0);
  // Trim largest allocations in 5m steps so total never exceeds user's availableMinutes
  let guard = 0;
  while (sum > totalBudget && guard < 100) {
    guard++;
    let maxIdx = 0;
    for (let i = 1; i < rawAllocs.length; i++) {
      if (rawAllocs[i] > rawAllocs[maxIdx]) maxIdx = i;
    }
    if (rawAllocs[maxIdx] <= minFloor) break;
    rawAllocs[maxIdx] -= 5;
    sum -= 5;
  }

  const items: GoalDailyPlanItem[] = [];

  insights.forEach((ins, i) => {
    const allocated = rawAllocs[i];
    const prevLog = previousLogs
      .filter((l) => l.goalId === ins.goal.id && l.pendingActivitiesText.trim())
      .sort((a, b) => b.logDate.localeCompare(a.logDate))[0];

    // Special multi-concept position-aware batching for AI Engineering roadmap
    if (ins.goal.goalKey === 'goal-ai-engineer') {
      const aiStages = stages
        .filter((s) => s.goalId === ins.goal.id)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.stageNumber - b.stageNumber);
      const stOrder = new Map(aiStages.map((s, idx) => [s.id, idx]));
      const aiConcepts = concepts
        .filter((c) => c.goalId === ins.goal.id)
        .sort((a, b) => {
          const sa = stOrder.get(a.stageId) ?? 999;
          const sb = stOrder.get(b.stageId) ?? 999;
          if (sa !== sb) return sa - sb;
          return a.sortOrder - b.sortOrder;
        });

      const desiredCount = allocated >= 50 ? 3 : allocated >= 25 ? 2 : 1;
      const picked: Array<{
        concept: GoalConceptRecord | null;
        title: string;
        reason: string;
        category: GoalDailyPlanItem['category'];
        taskType: GoalDailyPlanItem['taskType'];
        completionCriteria: string;
        expectedOutcome: string;
      }> = [];
      const seenIds = new Set<string>();

      // 1. Revision Due / Weak concept first
      if (ins.weakConcepts.length > 0) {
        const w = ins.weakConcepts[0];
        seenIds.add(w.id);
        picked.push({
          concept: w,
          title: `Revise: ${w.title}`,
          reason: `Revision / weak area (${w.status})`,
          category: 'revision',
          taskType: 'revision',
          completionCriteria:
            w.completionCriteria?.[0] || 'Re-verify concept and practice exercise cleanly',
          expectedOutcome: w.expectedOutcome || `Demonstrate ${w.title} accurately`,
        });
      }

      // 2. Unfinished carry-over or current in-progress concept from current position
      if (picked.length < desiredCount && prevLog && prevLog.pendingActivitiesText.trim()) {
        const unfinished = prevLog.pendingActivitiesText.trim().slice(0, 80);
        const cur = ins.currentConcept;
        if (cur) seenIds.add(cur.id);
        picked.push({
          concept: cur || null,
          title: `Carry-over: ${unfinished}`,
          reason: `Unfinished task from ${prevLog.logDate}`,
          category: 'weak-area',
          taskType: 'carry-over',
          completionCriteria: 'Complete carry-over work before starting new roadmap concepts',
          expectedOutcome: cur?.expectedOutcome || 'Clear yesterday’s unfinished AI Engineering item',
        });
      } else if (picked.length < desiredCount && ins.currentConcept && !seenIds.has(ins.currentConcept.id)) {
        const cur = ins.currentConcept;
        const curStage = aiStages.find((s) => s.id === cur.stageId) || ins.currentStage;
        seenIds.add(cur.id);
        picked.push({
          concept: cur,
          title: cur.title,
          reason: curStage
            ? `Current position · Stage ${curStage.stageNumber}: ${curStage.title}`
            : ins.nextRecommendedAction,
          category: 'continue',
          taskType:
            cur.status === 'Assessment Pending'
              ? 'assessment'
              : cur.status === 'Practice Required'
                ? 'practice'
                : 'learning',
          completionCriteria:
            cur.completionCriteria?.[0] ||
            'Read explanation, practice example, log notes, and verify Done',
          expectedOutcome: cur.expectedOutcome || `Explain and apply ${cur.title}`,
        });
      }

      // 3. Fill remaining slots (up to desiredCount) from roadmap concepts sequentially after current position
      if (picked.length < desiredCount) {
        const anchorId = ins.currentConcept?.id;
        const anchorIdx = anchorId ? aiConcepts.findIndex((c) => c.id === anchorId) : -1;
        const candidates = [
          ...(anchorIdx >= 0 ? aiConcepts.slice(anchorIdx + 1) : []),
          ...aiConcepts,
        ].filter((c) => c.status !== 'Completed' && !seenIds.has(c.id));

        for (const cand of candidates) {
          if (picked.length >= desiredCount) break;
          seenIds.add(cand.id);
          const st = aiStages.find((s) => s.id === cand.stageId);
          picked.push({
            concept: cand,
            title: cand.title,
            reason: st
              ? `Next in Stage ${st.stageNumber}: ${st.title}`
              : 'Next concept from current roadmap position',
            category: 'continue',
            taskType:
              cand.conceptKey.startsWith('ai-p-') || cand.conceptKey.startsWith('fs-cp-')
                ? 'practice'
                : 'learning',
            completionCriteria:
              cand.completionCriteria?.[0] ||
              'Study concept, run practical exercise, and save personal notes',
            expectedOutcome: cand.expectedOutcome || `Explain and apply ${cand.title}`,
          });
        }
      }

      if (picked.length > 0) {
        const slices = splitMinutes(allocated, picked.length);
        picked.forEach((p, idx) => {
          items.push({
            id: `gdp-${ins.goal.goalKey}-${idx}`,
            goalId: ins.goal.id,
            goalKey: ins.goal.goalKey,
            goalTitle: ins.goal.title,
            conceptId: p.concept?.id || null,
            title: p.title,
            plannedMinutes: slices[idx] ?? allocated,
            reason: p.reason,
            category: p.category,
            taskType: p.taskType,
            completionCriteria: p.completionCriteria,
            expectedOutcome: p.expectedOutcome,
            done: false,
          });
        });
        return;
      }
    }

    if (ins.revisionDueConcepts > 0 && ins.weakConcepts[0]) {
      const target = ins.weakConcepts[0];
      items.push({
        id: `gdp-${ins.goal.goalKey}`,
        goalId: ins.goal.id,
        goalKey: ins.goal.goalKey,
        goalTitle: ins.goal.title,
        conceptId: target.id,
        title: `Revise: ${target.title}`,
        plannedMinutes: allocated,
        reason: `Weak / revision-due concept (${target.status})`,
        category: 'revision',
        taskType: 'revision',
        completionCriteria:
          target.completionCriteria?.[0] || 'Re-solve exercise & pass mini-check without hints',
        expectedOutcome: target.expectedOutcome || `Demonstrate ${target.title} accurately`,
        done: false,
      });
      return;
    }

    if (prevLog && prevLog.pendingActivitiesText.trim()) {
      const unfinished = prevLog.pendingActivitiesText.trim().slice(0, 90);
      items.push({
        id: `gdp-${ins.goal.goalKey}`,
        goalId: ins.goal.id,
        goalKey: ins.goal.goalKey,
        goalTitle: ins.goal.title,
        conceptId: ins.currentConcept?.id || null,
        title: `Carry-over: ${unfinished}`,
        plannedMinutes: allocated,
        reason: `Unfinished task from ${prevLog.logDate}`,
        category: 'weak-area',
        taskType: 'carry-over',
        completionCriteria: 'Finish carry-over work and log proof before starting new topic',
        expectedOutcome: ins.currentConcept?.expectedOutcome || `Clear unfinished work for ${ins.goal.title}`,
        done: false,
      });
      return;
    }

    const concept = ins.currentConcept;
    const isPracticeGoal =
      ins.goal.goalKey === 'goal-dsa-cpp' || ins.goal.goalKey === 'goal-communication';
    const taskType: GoalDailyPlanItem['taskType'] =
      concept?.status === 'Assessment Pending'
        ? 'assessment'
        : concept?.status === 'Practice Required' || isPracticeGoal
          ? 'practice'
          : 'learning';
    items.push({
      id: `gdp-${ins.goal.goalKey}`,
      goalId: ins.goal.id,
      goalKey: ins.goal.goalKey,
      goalTitle: ins.goal.title,
      conceptId: concept?.id || null,
      title: concept ? concept.title : ins.goal.title,
      plannedMinutes: allocated,
      reason: ins.nextRecommendedAction,
      category: isPracticeGoal ? 'practice' : 'continue',
      taskType,
      completionCriteria:
        concept?.completionCriteria?.[0] ||
        (taskType === 'practice'
          ? 'Complete hands-on exercise and record proof'
          : 'Study concept, practice example, and pass Done verification'),
      expectedOutcome:
        concept?.expectedOutcome || `Explain and apply ${concept?.title || ins.goal.title}`,
      done: false,
    });
  });

  return items;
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
