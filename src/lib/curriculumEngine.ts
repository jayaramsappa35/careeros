import {
  AI_ENGINEER_CURRICULUM_ROOT,
  CURRICULUM_DOMAINS,
  DOMAIN_META_BY_ID,
  MASTERY_PASS_SCORE,
} from '../data/aiEngineerCurriculum.ts';
import type {
  CurriculumCustomNode,
  CurriculumDailyPlanItem,
  CurriculumDomainId,
  CurriculumDomainSummary,
  CurriculumGoalRoot,
  CurriculumLearningUnit,
  CurriculumMasteryStatus,
  CurriculumProgressRecord,
} from '../types/career.ts';

export interface MergedCurriculum {
  root: CurriculumGoalRoot;
  unitsById: Map<string, CurriculumLearningUnit>;
  allUnits: CurriculumLearningUnit[];
  phaseTitleByUnitId: Map<string, string>;
  moduleTitleByUnitId: Map<string, string>;
  parentUnitIdBySubtopicId: Map<string, string>;
}

export interface NodeRollup {
  totalUnits: number;
  masteredCount: number;
  studiedCount: number;
  assessedCount: number;
  evidencePendingCount: number;
  needsRevisionCount: number;
  estimatedMinutes: number;
  actualMinutes: number;
  masteryPct: number;
  studiedPct: number;
}

export function createEmptyRecord(unit: CurriculumLearningUnit): CurriculumProgressRecord {
  return {
    id: unit.id,
    nodeId: unit.id,
    parentId: unit.parentId,
    nodeType: unit.nodeType,
    studiedLessonIds: [],
    practiceCompletedIds: [],
    completedCriteriaIds: [],
    assessmentScore: null,
    latestAssessmentScore: null,
    attemptHistory: [],
    evidenceAttachments: [],
    revisionStatus: 'None',
    revisionNote: '',
    estimatedMinutes: unit.estimatedMinutes,
    actualMinutes: 0,
    lastStudiedAt: null,
    resumeCheckpoint: unit.lessons[0]?.title || unit.title,
    nextAction: unit.defaultNextAction || `Start ${unit.title}`,
    customResources: [],
    sortOrder: null,
    updatedAt: '',
  };
}

export function customNodeToUnit(node: CurriculumCustomNode): CurriculumLearningUnit {
  return {
    id: node.nodeId,
    parentId: node.parentId,
    nodeType: node.nodeType,
    domainId: node.domainId,
    code: node.nodeType === 'topic' ? 'CUSTOM' : 'SUB',
    title: node.title,
    objective: node.objective,
    prerequisiteIds: node.prerequisiteIds || [],
    resources: node.resources || [],
    lessons: node.lessons || [],
    practiceExercises: node.practiceExercises || [],
    assessmentQuestions: node.assessmentQuestions || [],
    project: node.project || null,
    evidenceChecklist: node.evidenceChecklist || [],
    completionCriteria: node.completionCriteria || [],
    estimatedMinutes: node.estimatedMinutes || 60,
    defaultNextAction: node.lessons?.[0] ? `Study lesson: ${node.lessons[0].title}` : `Begin ${node.title}`,
    subtopics: node.nodeType === 'topic' ? [] : undefined,
    isCustom: true,
    sortOrder: node.sortOrder,
  };
}

function sortWithOverrides<T extends { id: string }>(
  items: T[],
  overrides: Record<string, number>,
): T[] {
  return [...items]
    .map((item, idx) => ({ item, idx, weight: overrides[item.id] ?? idx }))
    .sort((a, b) => (a.weight !== b.weight ? a.weight - b.weight : a.idx - b.idx))
    .map((x) => x.item);
}

export function buildMergedCurriculum(
  customNodes: CurriculumCustomNode[] = [],
  orderOverrides: Record<string, number> = {},
): MergedCurriculum {
  const customTopicsByParent = new Map<string, CurriculumLearningUnit[]>();
  const customSubsByParent = new Map<string, CurriculumLearningUnit[]>();

  for (const cn of customNodes) {
    const unit = customNodeToUnit(cn);
    if (cn.nodeType === 'topic') {
      const list = customTopicsByParent.get(cn.parentId) || [];
      list.push(unit);
      customTopicsByParent.set(cn.parentId, list);
    } else {
      const list = customSubsByParent.get(cn.parentId) || [];
      list.push(unit);
      customSubsByParent.set(cn.parentId, list);
    }
  }

  const unitsById = new Map<string, CurriculumLearningUnit>();
  const allUnits: CurriculumLearningUnit[] = [];
  const phaseTitleByUnitId = new Map<string, string>();
  const moduleTitleByUnitId = new Map<string, string>();
  const parentUnitIdBySubtopicId = new Map<string, string>();

  const root: CurriculumGoalRoot = {
    ...AI_ENGINEER_CURRICULUM_ROOT,
    tracks: AI_ENGINEER_CURRICULUM_ROOT.tracks.map((track) => ({
      ...track,
      levels: track.levels.map((level) => ({
        ...level,
        phases: level.phases.map((phase) => ({
          ...phase,
          modules: phase.modules.map((mod) => {
            const baseTopics = mod.topics.map((t) => {
              const baseSubs = (t.subtopics || []).map((s) => ({ ...s }));
              const addedSubs = customSubsByParent.get(t.id) || [];
              const mergedSubs = sortWithOverrides([...baseSubs, ...addedSubs], orderOverrides);
              return { ...t, subtopics: mergedSubs };
            });

            const addedTopics = (customTopicsByParent.get(mod.id) || []).map((ct) => ({
              ...ct,
              subtopics: sortWithOverrides(customSubsByParent.get(ct.id) || [], orderOverrides),
            }));

            const mergedTopics = sortWithOverrides([...baseTopics, ...addedTopics], orderOverrides);

            for (const t of mergedTopics) {
              unitsById.set(t.id, t);
              allUnits.push(t);
              phaseTitleByUnitId.set(t.id, `Phase ${phase.phaseNumber}: ${phase.title}`);
              moduleTitleByUnitId.set(t.id, mod.title);

              for (const s of t.subtopics || []) {
                unitsById.set(s.id, s);
                allUnits.push(s);
                phaseTitleByUnitId.set(s.id, `Phase ${phase.phaseNumber}: ${phase.title}`);
                moduleTitleByUnitId.set(s.id, mod.title);
                parentUnitIdBySubtopicId.set(s.id, t.id);
              }
            }

            return { ...mod, topics: mergedTopics };
          }),
        })),
      })),
    })),
  };

  return {
    root,
    unitsById,
    allUnits,
    phaseTitleByUnitId,
    moduleTitleByUnitId,
    parentUnitIdBySubtopicId,
  };
}

/**
 * STRICT MASTERY COMPUTATION:
 * A topic/subtopic is NEVER marked 'Mastered' just because it was opened or read.
 * Mastery strictly requires:
 *   1. Passing assessment score (>= 70%)
 *   2. At least one practical evidence attachment
 *   3. No open revision request ('Requested' or 'In Review')
 */
export function computeUnitStatus(
  unit: CurriculumLearningUnit,
  record?: CurriculumProgressRecord | null,
): CurriculumMasteryStatus {
  if (!record) return 'Not Started';

  if (record.revisionStatus === 'Requested' || record.revisionStatus === 'In Review') {
    return 'Needs Revision';
  }

  const hasPassingAssessment =
    typeof record.assessmentScore === 'number' && record.assessmentScore >= MASTERY_PASS_SCORE;
  const hasEvidence = (record.evidenceAttachments?.length ?? 0) > 0;
  const hasAttemptedAssessment = record.assessmentScore !== null;
  const hasPractice = (record.practiceCompletedIds?.length ?? 0) > 0;
  const hasStudied = (record.studiedLessonIds?.length ?? 0) > 0;
  const hasAnyEffort =
    record.actualMinutes > 0 ||
    record.attemptHistory.length > 0 ||
    Boolean(record.lastStudiedAt) ||
    hasEvidence;

  // Custom units without quiz questions still require evidence + criteria/practice, never read-only
  const requiresAssessment = unit.assessmentQuestions.length > 0;

  if (requiresAssessment) {
    if (hasPassingAssessment && hasEvidence) return 'Mastered';
    if (hasPassingAssessment && !hasEvidence) return 'Evidence Pending';
    if (hasAttemptedAssessment) return 'Assessed';
  } else {
    if (hasEvidence && hasPractice) return 'Mastered';
    if (hasEvidence && !hasPractice) return 'In Progress';
  }

  if (hasPractice) return 'Practiced';
  if (hasStudied) return 'Studied';
  if (hasAnyEffort) return 'In Progress';
  return 'Not Started';
}

export function isUnitMastered(
  unit: CurriculumLearningUnit,
  record?: CurriculumProgressRecord | null,
): boolean {
  return computeUnitStatus(unit, record) === 'Mastered';
}

export function isUnitStudiedOrFurther(status: CurriculumMasteryStatus): boolean {
  return status !== 'Not Started' && status !== 'In Progress';
}

export interface MissingPrerequisite {
  id: string;
  title: string;
  domainId: CurriculumDomainId;
  status: CurriculumMasteryStatus;
}

export function getMissingPrerequisites(
  unit: CurriculumLearningUnit,
  merged: MergedCurriculum,
  records: Record<string, CurriculumProgressRecord>,
): MissingPrerequisite[] {
  const missing: MissingPrerequisite[] = [];
  for (const prereqId of unit.prerequisiteIds || []) {
    const target = merged.unitsById.get(prereqId);
    if (!target) continue;
    const status = computeUnitStatus(target, records[prereqId]);
    if (status !== 'Mastered') {
      missing.push({
        id: target.id,
        title: target.title,
        domainId: target.domainId,
        status,
      });
    }
  }
  return missing;
}

export function computeUnitsRollup(
  units: CurriculumLearningUnit[],
  records: Record<string, CurriculumProgressRecord>,
): NodeRollup {
  const totalUnits = units.length;
  let masteredCount = 0;
  let studiedCount = 0;
  let assessedCount = 0;
  let evidencePendingCount = 0;
  let needsRevisionCount = 0;
  let estimatedMinutes = 0;
  let actualMinutes = 0;

  for (const u of units) {
    const rec = records[u.id];
    const status = computeUnitStatus(u, rec);
    if (status === 'Mastered') masteredCount++;
    if (isUnitStudiedOrFurther(status)) studiedCount++;
    if (rec?.assessmentScore !== null && rec?.assessmentScore !== undefined) assessedCount++;
    if (status === 'Evidence Pending') evidencePendingCount++;
    if (status === 'Needs Revision') needsRevisionCount++;
    estimatedMinutes += rec?.estimatedMinutes || u.estimatedMinutes || 0;
    actualMinutes += rec?.actualMinutes || 0;
  }

  return {
    totalUnits,
    masteredCount,
    studiedCount,
    assessedCount,
    evidencePendingCount,
    needsRevisionCount,
    estimatedMinutes,
    actualMinutes,
    masteryPct: totalUnits > 0 ? Math.round((masteredCount / totalUnits) * 100) : 0,
    studiedPct: totalUnits > 0 ? Math.round((studiedCount / totalUnits) * 100) : 0,
  };
}

export function computeDomainDashboards(
  merged: MergedCurriculum,
  records: Record<string, CurriculumProgressRecord>,
): CurriculumDomainSummary[] {
  return CURRICULUM_DOMAINS.map((domain) => {
    const units = merged.allUnits.filter((u) => u.domainId === domain.id);
    const topicsCount = units.filter((u) => u.nodeType === 'topic').length;
    const subtopicsCount = units.filter((u) => u.nodeType === 'subtopic').length;

    let masteredCount = 0;
    let evidencePendingCount = 0;
    let assessedCount = 0;
    let practicedCount = 0;
    let studiedCount = 0;
    let needsRevisionCount = 0;
    let notStartedCount = 0;
    let blockedCount = 0;
    let estimatedMinutes = 0;
    let actualMinutes = 0;
    const scores: number[] = [];

    let nextUnit: CurriculumLearningUnit | null = null;

    for (const u of units) {
      const rec = records[u.id];
      const status = computeUnitStatus(u, rec);
      const missing = getMissingPrerequisites(u, merged, records);

      if (status === 'Mastered') masteredCount++;
      if (status === 'Evidence Pending') evidencePendingCount++;
      if (rec?.assessmentScore !== null && rec?.assessmentScore !== undefined) {
        assessedCount++;
        scores.push(rec.assessmentScore);
      }
      if ((rec?.practiceCompletedIds?.length ?? 0) > 0) practicedCount++;
      if (isUnitStudiedOrFurther(status)) studiedCount++;
      if (status === 'Needs Revision') needsRevisionCount++;
      if (status === 'Not Started') notStartedCount++;
      if (status !== 'Mastered' && missing.length > 0) blockedCount++;

      estimatedMinutes += rec?.estimatedMinutes || u.estimatedMinutes || 0;
      actualMinutes += rec?.actualMinutes || 0;

      if (!nextUnit && status !== 'Mastered' && missing.length === 0) {
        nextUnit = u;
      }
    }

    if (!nextUnit) {
      nextUnit = units.find((u) => computeUnitStatus(u, records[u.id]) !== 'Mastered') || null;
    }

    return {
      domain,
      totalUnits: units.length,
      topicsCount,
      subtopicsCount,
      masteredCount,
      evidencePendingCount,
      assessedCount,
      practicedCount,
      studiedCount,
      needsRevisionCount,
      notStartedCount,
      blockedCount,
      masteryPct: units.length > 0 ? Math.round((masteredCount / units.length) * 100) : 0,
      studiedPct: units.length > 0 ? Math.round((studiedCount / units.length) * 100) : 0,
      avgAssessmentScore:
        scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      estimatedMinutes,
      actualMinutes,
      nextRecommendedNodeId: nextUnit?.id || null,
      nextRecommendedTitle: nextUnit?.title || null,
    };
  });
}

/**
 * Adaptive Daily Study Plan Generator.
 * Never forces a fixed completion date. Builds prioritized blocks fitting within
 * the user's actual available study minutes today.
 */
export function generateAdaptiveDailyPlan({
  availableMinutes,
  merged,
  records,
  lastActiveNodeId,
}: {
  availableMinutes: number;
  merged: MergedCurriculum;
  records: Record<string, CurriculumProgressRecord>;
  lastActiveNodeId: string | null;
}): CurriculumDailyPlanItem[] {
  const budget = Math.max(15, Math.min(480, availableMinutes || 60));
  const candidates: CurriculumDailyPlanItem[] = [];

  for (const unit of merged.allUnits) {
    const rec = records[unit.id];
    const status = computeUnitStatus(unit, rec);
    if (status === 'Mastered') continue;

    const missing = getMissingPrerequisites(unit, merged, records);
    let reason: CurriculumDailyPlanItem['reason'] | null = null;
    let priority = 0;
    let planned = 30;

    if (status === 'Needs Revision') {
      reason = 'Revision Requested';
      priority = 100;
      planned = Math.min(45, Math.max(20, Math.round(unit.estimatedMinutes * 0.25)));
    } else if (lastActiveNodeId && unit.id === lastActiveNodeId) {
      reason = 'Resume Checkpoint';
      priority = 95;
      planned = Math.min(60, Math.max(25, Math.round(unit.estimatedMinutes * 0.3)));
    } else if (status === 'Evidence Pending') {
      reason = 'Evidence Required';
      priority = 88;
      planned = Math.min(45, Math.max(25, unit.project ? 45 : 30));
    } else if (status === 'Assessed') {
      reason = 'Assessment Retake';
      priority = 80;
      planned = 30;
    } else if (missing.length === 0) {
      reason = 'Foundation Unlocked';
      const partialBoost = status === 'Practiced' ? 12 : status === 'Studied' ? 8 : status === 'In Progress' ? 5 : 0;
      priority = 60 + partialBoost;
      const firstLesson = unit.lessons.find((l) => !rec?.studiedLessonIds?.includes(l.id));
      planned = firstLesson?.estimatedMinutes ? Math.min(60, Math.max(20, firstLesson.estimatedMinutes)) : 35;
    }

    if (!reason) continue;

    candidates.push({
      nodeId: unit.id,
      parentId: unit.parentId,
      domainId: unit.domainId,
      domainLabel: DOMAIN_META_BY_ID[unit.domainId]?.shortLabel || unit.domainId,
      title: unit.title,
      nodeType: unit.nodeType,
      reason,
      priority,
      plannedMinutes: planned,
      status,
      checkpoint: rec?.resumeCheckpoint || unit.lessons[0]?.title || unit.title,
      nextAction: rec?.nextAction || unit.defaultNextAction,
    });
  }

  candidates.sort((a, b) => b.priority - a.priority);

  const selected: CurriculumDailyPlanItem[] = [];
  let used = 0;

  for (const item of candidates) {
    if (selected.length >= 6) break;
    if (used + item.plannedMinutes <= budget) {
      selected.push(item);
      used += item.plannedMinutes;
    } else if (selected.length === 0) {
      selected.push({ ...item, plannedMinutes: budget });
      used = budget;
      break;
    }
  }

  return selected;
}

export function formatMinutesCompact(minutes: number): string {
  if (!minutes || minutes <= 0) return '0m';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function getAllUnitsInsideModule(
  topics: CurriculumLearningUnit[],
): CurriculumLearningUnit[] {
  const result: CurriculumLearningUnit[] = [];
  for (const t of topics) {
    result.push(t);
    for (const s of t.subtopics || []) {
      result.push(s);
    }
  }
  return result;
}
