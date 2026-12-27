import type {
  ConceptStatus,
  GoalConceptRecord,
  GoalRoadmapStageRecord,
  PersonalGoalRecord,
} from '../types/personalGoals.ts';

export const SUBTOPIC_CHECK_PREFIX = 'sub:';

export function subtopicCheckKey(index: number): string {
  return `${SUBTOPIC_CHECK_PREFIX}${index}`;
}

export interface ConceptSkillStats {
  total: number;
  checked: number;
  pct: number;
  checkedMap: Record<string, boolean>;
}

export function getConceptSkillStats(concept: GoalConceptRecord): ConceptSkillStats {
  const items = Array.isArray(concept.smallerConcepts) ? concept.smallerConcepts : [];
  const total = items.length;
  const rawChecks =
    concept.dsaStats?.milestoneChecks && typeof concept.dsaStats.milestoneChecks === 'object'
      ? concept.dsaStats.milestoneChecks
      : {};

  let checked = 0;
  for (let i = 0; i < total; i++) {
    if (rawChecks[subtopicCheckKey(i)]) checked++;
  }

  return {
    total,
    checked,
    pct: total > 0 ? Math.round((checked / total) * 100) : concept.status === 'Completed' ? 100 : 0,
    checkedMap: rawChecks,
  };
}

export interface StatusCounts {
  Completed: number;
  'In Progress': number;
  'Practice Required': number;
  'Assessment Pending': number;
  'Revision Due': number;
  'Not Started': number;
}

export interface StageSkillBreakdown {
  stage: GoalRoadmapStageRecord;
  conceptsTotal: number;
  conceptsDone: number;
  conceptsPct: number;
  skillsTotal: number;
  skillsChecked: number;
  skillsPct: number;
  actualMinutes: number;
  estimatedMinutes: number;
  statusCounts: StatusCounts;
}

export interface GoalSkillBreakdown {
  goal: PersonalGoalRecord;
  stagesTotal: number;
  stagesCompleted: number;
  conceptsTotal: number;
  conceptsDone: number;
  conceptsPct: number;
  skillsTotal: number;
  skillsChecked: number;
  skillsPct: number;
  actualMinutes: number;
  estimatedMinutes: number;
  statusCounts: StatusCounts;
  stageBreakdowns: StageSkillBreakdown[];
}

function emptyStatusCounts(): StatusCounts {
  return {
    Completed: 0,
    'In Progress': 0,
    'Practice Required': 0,
    'Assessment Pending': 0,
    'Revision Due': 0,
    'Not Started': 0,
  };
}

export const STATUS_META: {
  status: ConceptStatus;
  label: string;
  barClass: string;
  textClass: string;
  dotClass: string;
}[] = [
  {
    status: 'Completed',
    label: 'Completed',
    barClass: 'bg-[#63B000] dark:bg-[#B9FF62]',
    textClass: 'text-[#3D7A00] dark:text-[#B9FF62]',
    dotClass: 'bg-[#63B000] dark:bg-[#B9FF62]',
  },
  {
    status: 'In Progress',
    label: 'In Progress',
    barClass: 'bg-[#3B82F6]',
    textClass: 'text-[#1D4ED8] dark:text-[#93C5FD]',
    dotClass: 'bg-[#3B82F6]',
  },
  {
    status: 'Practice Required',
    label: 'Practice',
    barClass: 'bg-[#6366F1]',
    textClass: 'text-[#4F46E5] dark:text-[#A5B4FC]',
    dotClass: 'bg-[#6366F1]',
  },
  {
    status: 'Assessment Pending',
    label: 'Assessment',
    barClass: 'bg-[#D97706]',
    textClass: 'text-[#B45309] dark:text-[#FCD34D]',
    dotClass: 'bg-[#D97706]',
  },
  {
    status: 'Revision Due',
    label: 'Revision Due',
    barClass: 'bg-[#FF7A3D]',
    textClass: 'text-[#C2410C] dark:text-[#FF9D70]',
    dotClass: 'bg-[#FF7A3D]',
  },
  {
    status: 'Not Started',
    label: 'Not Started',
    barClass: 'bg-[#CBD4CA] dark:bg-[#2C352E]',
    textClass: 'text-[#556157] dark:text-[#9AA39C]',
    dotClass: 'bg-[#B4BEB3] dark:bg-[#3A433C]',
  },
];

export function getStageSkillBreakdown(
  stage: GoalRoadmapStageRecord,
  stageConcepts: GoalConceptRecord[],
): StageSkillBreakdown {
  const statusCounts = emptyStatusCounts();
  let conceptsDone = 0;
  let skillsTotal = 0;
  let skillsChecked = 0;
  let actualMinutes = 0;
  let estimatedMinutes = 0;

  for (const c of stageConcepts) {
    statusCounts[c.status] = (statusCounts[c.status] || 0) + 1;
    if (c.status === 'Completed') conceptsDone++;
    const sk = getConceptSkillStats(c);
    skillsTotal += sk.total;
    skillsChecked += sk.checked;
    actualMinutes += Number(c.actualMinutes) || 0;
    estimatedMinutes += Number(c.estimatedMinutes) || 0;
  }

  const conceptsTotal = stageConcepts.length;
  return {
    stage,
    conceptsTotal,
    conceptsDone,
    conceptsPct: conceptsTotal > 0 ? Math.round((conceptsDone / conceptsTotal) * 100) : 0,
    skillsTotal,
    skillsChecked,
    skillsPct: skillsTotal > 0 ? Math.round((skillsChecked / skillsTotal) * 100) : 0,
    actualMinutes,
    estimatedMinutes,
    statusCounts,
  };
}

export function getGoalSkillBreakdown(
  goal: PersonalGoalRecord,
  stages: GoalRoadmapStageRecord[],
  concepts: GoalConceptRecord[],
): GoalSkillBreakdown {
  const goalStages = stages
    .filter((s) => s.goalId === goal.id)
    .sort((a, b) => a.stageNumber - b.stageNumber || a.sortOrder - b.sortOrder);
  const byStage = new Map<string, GoalConceptRecord[]>();
  for (const c of concepts) {
    if (c.goalId !== goal.id) continue;
    const list = byStage.get(c.stageId);
    if (list) list.push(c);
    else byStage.set(c.stageId, [c]);
  }

  const stageBreakdowns = goalStages.map((stage) =>
    getStageSkillBreakdown(stage, byStage.get(stage.id) || []),
  );

  const statusCounts = emptyStatusCounts();
  let conceptsTotal = 0;
  let conceptsDone = 0;
  let skillsTotal = 0;
  let skillsChecked = 0;
  let actualMinutes = 0;
  let estimatedMinutes = 0;
  let stagesCompleted = 0;

  for (const sb of stageBreakdowns) {
    conceptsTotal += sb.conceptsTotal;
    conceptsDone += sb.conceptsDone;
    skillsTotal += sb.skillsTotal;
    skillsChecked += sb.skillsChecked;
    actualMinutes += sb.actualMinutes;
    estimatedMinutes += sb.estimatedMinutes;
    if (sb.conceptsTotal > 0 && sb.conceptsDone === sb.conceptsTotal) {
      stagesCompleted++;
    }
    for (const key of Object.keys(statusCounts) as ConceptStatus[]) {
      statusCounts[key] += sb.statusCounts[key] || 0;
    }
  }

  return {
    goal,
    stagesTotal: stageBreakdowns.length,
    stagesCompleted,
    conceptsTotal,
    conceptsDone,
    conceptsPct: conceptsTotal > 0 ? Math.round((conceptsDone / conceptsTotal) * 100) : 0,
    skillsTotal,
    skillsChecked,
    skillsPct: skillsTotal > 0 ? Math.round((skillsChecked / skillsTotal) * 100) : 0,
    actualMinutes,
    estimatedMinutes,
    statusCounts,
    stageBreakdowns,
  };
}

export function formatMinutesAsHours(mins: number): string {
  if (!mins || mins <= 0) return '0h';
  if (mins < 60) return `${Math.round(mins)}m`;
  const h = mins / 60;
  return h >= 10 ? `${Math.round(h)}h` : `${h.toFixed(1)}h`;
}
