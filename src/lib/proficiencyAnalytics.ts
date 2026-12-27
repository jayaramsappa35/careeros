import type {
  GoalConceptRecord,
  GoalRoadmapStageRecord,
  PersonalGoalRecord,
  PersonalGoalsState,
} from '../types/personalGoals.ts';
import { getConceptSkillStats } from './skillProgress.ts';

export type ProficiencyStage =
  | 'Awareness'
  | 'Foundations'
  | 'Intermediate'
  | 'Proficient'
  | 'Advanced'
  | 'Expert';

export const PROFICIENCY_STAGES: ProficiencyStage[] = [
  'Awareness',
  'Foundations',
  'Intermediate',
  'Proficient',
  'Advanced',
  'Expert',
];

export interface DomainProficiency {
  stageId: string;
  stageKey: string;
  stageNumber: number;
  goalId: string;
  goalKey: string;
  goalTitle: string;
  title: string;
  conceptsTotal: number;
  conceptsDone: number;
  conceptsInProgress: number;
  revisionDue: number;
  skillsTotal: number;
  skillsChecked: number;
  skillsPct: number;
  conceptsPct: number;
  actualMinutes: number;
  estimatedMinutes: number;
  proficiencyScore: number; // 0-100 blended mastery score
  proficiencyStage: ProficiencyStage;
  concepts: GoalConceptRecord[];
}

export interface ProficiencySummary {
  totalGoals: number;
  totalConcepts: number;
  completedConcepts: number;
  totalSubSkills: number;
  checkedSubSkills: number;
  overallSkillsPct: number;
  overallConceptsPct: number;
  overallProficiencyScore: number;
  overallStage: ProficiencyStage;
  totalActualMinutes: number;
  totalEstimatedMinutes: number;
  revisionDueTotal: number;
  stageDistribution: Array<{ stage: ProficiencyStage; count: number; pct: number }>;
  domains: DomainProficiency[];
  byGoal: Array<{
    goal: PersonalGoalRecord;
    conceptsTotal: number;
    conceptsDone: number;
    skillsTotal: number;
    skillsChecked: number;
    skillsPct: number;
    proficiencyScore: number;
    proficiencyStage: ProficiencyStage;
    actualMinutes: number;
    estimatedMinutes: number;
  }>;
}

/**
 * Derive a 0-100 proficiency score blending:
 * - Sub-topic skill checkboxes (55%)
 * - Verified/completed concepts (35%)
 * - Practice / logged study time vs estimate (10%)
 */
export function computeProficiencyScore(params: {
  skillsTotal: number;
  skillsChecked: number;
  conceptsTotal: number;
  conceptsDone: number;
  conceptsActive: number;
  actualMinutes: number;
  estimatedMinutes: number;
}): number {
  const skillRatio =
    params.skillsTotal > 0 ? params.skillsChecked / params.skillsTotal : params.conceptsTotal > 0 ? params.conceptsDone / params.conceptsTotal : 0;
  const conceptRatio =
    params.conceptsTotal > 0
      ? (params.conceptsDone + params.conceptsActive * 0.25) / params.conceptsTotal
      : 0;
  const timeRatio =
    params.estimatedMinutes > 0
      ? Math.min(1, params.actualMinutes / params.estimatedMinutes)
      : params.actualMinutes > 0
        ? Math.min(1, params.actualMinutes / 60)
        : 0;

  const raw = skillRatio * 55 + Math.min(1, conceptRatio) * 35 + timeRatio * 10;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function scoreToProficiencyStage(score: number): ProficiencyStage {
  if (score >= 90) return 'Expert';
  if (score >= 75) return 'Advanced';
  if (score >= 55) return 'Proficient';
  if (score >= 35) return 'Intermediate';
  if (score >= 15) return 'Foundations';
  return 'Awareness';
}

export function stageBadgeClass(stage: ProficiencyStage): string {
  switch (stage) {
    case 'Expert':
    case 'Advanced':
      return 'bg-[#B9FF62]/20 text-[#2F5700] dark:text-[#B9FF62] border-[#6EA900]/45';
    case 'Proficient':
      return 'bg-[#3B82F6]/15 text-[#1D4ED8] dark:text-[#93C5FD] border-[#3B82F6]/40';
    case 'Intermediate':
      return 'bg-[#6366F1]/15 text-[#4F46E5] dark:text-[#A5B4FC] border-[#6366F1]/35';
    case 'Foundations':
      return 'bg-[#D97706]/15 text-[#B45309] dark:text-[#FCD34D] border-[#D97706]/35';
    default:
      return 'bg-[#EEF2ED] dark:bg-[#1C211D] text-[#58635A] dark:text-[#9AA39C] border-[#DCE1DB] dark:border-[#2A312C]';
  }
}

export function computeProficiencySummary(
  state: Pick<PersonalGoalsState, 'goals' | 'stages' | 'concepts'> | null | undefined,
): ProficiencySummary {
  const goals = Array.isArray(state?.goals) ? state!.goals : [];
  const stages = Array.isArray(state?.stages) ? state!.stages : [];
  const concepts = Array.isArray(state?.concepts) ? state!.concepts : [];

  const goalById = new Map<string, PersonalGoalRecord>();
  for (const g of goals) goalById.set(g.id, g);

  const conceptsByStage = new Map<string, GoalConceptRecord[]>();
  for (const c of concepts) {
    const list = conceptsByStage.get(c.stageId);
    if (list) list.push(c);
    else conceptsByStage.set(c.stageId, [c]);
  }

  const domains: DomainProficiency[] = [];
  for (const st of stages) {
    const goal = goalById.get(st.goalId);
    if (!goal) continue;
    const stConcepts = (conceptsByStage.get(st.id) || []).slice().sort((a, b) => a.sortOrder - b.sortOrder);
    let conceptsDone = 0;
    let conceptsInProgress = 0;
    let revisionDue = 0;
    let skillsTotal = 0;
    let skillsChecked = 0;
    let actualMinutes = 0;
    let estimatedMinutes = 0;

    for (const c of stConcepts) {
      if (c.status === 'Completed') conceptsDone++;
      else if (c.status === 'In Progress' || c.status === 'Practice Required' || c.status === 'Assessment Pending') {
        conceptsInProgress++;
      } else if (c.status === 'Revision Due') {
        revisionDue++;
        conceptsInProgress++;
      }
      const sk = getConceptSkillStats(c);
      skillsTotal += sk.total;
      skillsChecked += sk.checked;
      actualMinutes += Number(c.actualMinutes) || 0;
      estimatedMinutes += Number(c.estimatedMinutes) || 0;
    }

    const conceptsTotal = stConcepts.length;
    const proficiencyScore = computeProficiencyScore({
      skillsTotal,
      skillsChecked,
      conceptsTotal,
      conceptsDone,
      conceptsActive: conceptsInProgress,
      actualMinutes,
      estimatedMinutes,
    });

    domains.push({
      stageId: st.id,
      stageKey: st.stageKey,
      stageNumber: st.stageNumber,
      goalId: goal.id,
      goalKey: goal.goalKey,
      goalTitle: goal.title,
      title: st.title,
      conceptsTotal,
      conceptsDone,
      conceptsInProgress,
      revisionDue,
      skillsTotal,
      skillsChecked,
      skillsPct: skillsTotal > 0 ? Math.round((skillsChecked / skillsTotal) * 100) : 0,
      conceptsPct: conceptsTotal > 0 ? Math.round((conceptsDone / conceptsTotal) * 100) : 0,
      actualMinutes,
      estimatedMinutes,
      proficiencyScore,
      proficiencyStage: scoreToProficiencyStage(proficiencyScore),
      concepts: stConcepts,
    });
  }

  domains.sort((a, b) => a.goalTitle.localeCompare(b.goalTitle) || a.stageNumber - b.stageNumber);

  const stageCounts = new Map<ProficiencyStage, number>();
  for (const s of PROFICIENCY_STAGES) stageCounts.set(s, 0);
  for (const d of domains) {
    stageCounts.set(d.proficiencyStage, (stageCounts.get(d.proficiencyStage) || 0) + 1);
  }

  const stageDistribution = PROFICIENCY_STAGES.map((stage) => {
    const count = stageCounts.get(stage) || 0;
    return {
      stage,
      count,
      pct: domains.length > 0 ? Math.round((count / domains.length) * 100) : 0,
    };
  });

  const byGoal = goals.map((goal) => {
    const gDomains = domains.filter((d) => d.goalId === goal.id);
    const conceptsTotal = gDomains.reduce((sum, d) => sum + d.conceptsTotal, 0);
    const conceptsDone = gDomains.reduce((sum, d) => sum + d.conceptsDone, 0);
    const conceptsActive = gDomains.reduce((sum, d) => sum + d.conceptsInProgress, 0);
    const skillsTotal = gDomains.reduce((sum, d) => sum + d.skillsTotal, 0);
    const skillsChecked = gDomains.reduce((sum, d) => sum + d.skillsChecked, 0);
    const actualMinutes = gDomains.reduce((sum, d) => sum + d.actualMinutes, 0);
    const estimatedMinutes = gDomains.reduce((sum, d) => sum + d.estimatedMinutes, 0);
    const proficiencyScore = computeProficiencyScore({
      skillsTotal,
      skillsChecked,
      conceptsTotal,
      conceptsDone,
      conceptsActive,
      actualMinutes,
      estimatedMinutes,
    });
    return {
      goal,
      conceptsTotal,
      conceptsDone,
      skillsTotal,
      skillsChecked,
      skillsPct: skillsTotal > 0 ? Math.round((skillsChecked / skillsTotal) * 100) : 0,
      proficiencyScore,
      proficiencyStage: scoreToProficiencyStage(proficiencyScore),
      actualMinutes,
      estimatedMinutes,
    };
  });

  const totalConcepts = domains.reduce((s, d) => s + d.conceptsTotal, 0);
  const completedConcepts = domains.reduce((s, d) => s + d.conceptsDone, 0);
  const totalActive = domains.reduce((s, d) => s + d.conceptsInProgress, 0);
  const totalSubSkills = domains.reduce((s, d) => s + d.skillsTotal, 0);
  const checkedSubSkills = domains.reduce((s, d) => s + d.skillsChecked, 0);
  const totalActualMinutes = domains.reduce((s, d) => s + d.actualMinutes, 0);
  const totalEstimatedMinutes = domains.reduce((s, d) => s + d.estimatedMinutes, 0);
  const revisionDueTotal = domains.reduce((s, d) => s + d.revisionDue, 0);

  const overallProficiencyScore = computeProficiencyScore({
    skillsTotal: totalSubSkills,
    skillsChecked: checkedSubSkills,
    conceptsTotal: totalConcepts,
    conceptsDone: completedConcepts,
    conceptsActive: totalActive,
    actualMinutes: totalActualMinutes,
    estimatedMinutes: totalEstimatedMinutes,
  });

  return {
    totalGoals: goals.length,
    totalConcepts,
    completedConcepts,
    totalSubSkills,
    checkedSubSkills,
    overallSkillsPct: totalSubSkills > 0 ? Math.round((checkedSubSkills / totalSubSkills) * 100) : 0,
    overallConceptsPct: totalConcepts > 0 ? Math.round((completedConcepts / totalConcepts) * 100) : 0,
    overallProficiencyScore,
    overallStage: scoreToProficiencyStage(overallProficiencyScore),
    totalActualMinutes,
    totalEstimatedMinutes,
    revisionDueTotal,
    stageDistribution,
    domains,
    byGoal,
  };
}

/** Match a user Skill card to the best matching roadmap domain(s) by keyword overlap */
export function matchDomainsForSkill(
  skillName: string,
  skillCategory: string,
  domains: DomainProficiency[],
): DomainProficiency[] {
  const rawTokens = `${skillName} ${skillCategory}`
    .toLowerCase()
    .replace(/[^a-z0-9+.#]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !['and', 'the', 'for', 'dev', 'with', 'skill', 'technical'].includes(t));

  if (rawTokens.length === 0) return [];

  const scored = domains
    .map((d) => {
      const hay = `${d.title} ${d.goalTitle} ${d.concepts.map((c) => c.title).join(' ')}`.toLowerCase();
      let hits = 0;
      for (const tok of rawTokens) {
        if (hay.includes(tok)) hits++;
      }
      return { domain: d, hits };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || b.domain.proficiencyScore - a.domain.proficiencyScore);

  return scored.slice(0, 2).map((s) => s.domain);
}
