import { TRACK_AI_ENGINEERING } from './trackAiEngineering.ts';
import { TRACK_MERN_FULLSTACK } from './trackMern.ts';
import { TRACK_DSA_CPP } from './trackDsaCpp.ts';
import { TRACK_COMMUNICATION } from './trackCommunication.ts';
import { TRACK_ESSENTIAL_AI } from './trackEssentialAi.ts';
import type {
  LmsAssessmentAttempt,
  LmsDailyAllocations,
  LmsDailyPlanItem,
  LmsExerciseAttempt,
  LmsLearningCheckpoint,
  LmsRevisionRecord,
  LmsStatus,
  LmsTopic,
  LmsTrack,
  LmsTrackSlug,
} from '../../types/lms.ts';

export const PERMANENT_LMS_TRACKS: LmsTrack[] = [
  TRACK_AI_ENGINEERING,
  TRACK_MERN_FULLSTACK,
  TRACK_DSA_CPP,
  TRACK_COMMUNICATION,
  TRACK_ESSENTIAL_AI,
];

export const LMS_TRACKS_BY_SLUG: Record<LmsTrackSlug, LmsTrack> = Object.fromEntries(
  PERMANENT_LMS_TRACKS.map((t) => [t.slug, t]),
) as Record<LmsTrackSlug, LmsTrack>;

export const LMS_ALL_TOPICS: LmsTopic[] = PERMANENT_LMS_TRACKS.flatMap((t) =>
  t.stages.flatMap((s) => s.modules.flatMap((m) => m.topics)),
);

export const LMS_TOPICS_BY_SLUG: Record<string, LmsTopic> = Object.fromEntries(
  LMS_ALL_TOPICS.map((t) => [t.slug, t]),
);

export const DEFAULT_DAILY_ALLOCATIONS: LmsDailyAllocations = {
  aiEngineering: 45,
  mern: 40,
  dsa: 40,
  communication: 20,
  essentialAi: 15,
  revision: 10,
  project: 10,
};

export function createDefaultCheckpoint(topic: LmsTopic): LmsLearningCheckpoint {
  return {
    trackSlug: topic.trackSlug,
    stageSlug: topic.stageSlug,
    moduleSlug: topic.moduleSlug,
    topicSlug: topic.slug,
    subtopicSlug: topic.subtopics[0]?.slug || '',
    status: 'Not Started',
    startDate: null,
    lastStudiedAt: null,
    actualMinutes: 0,
    completedLessonSlugs: [],
    completedSubtopicSlugs: [],
    completedExerciseKeys: [],
    completedCriteriaIndices: [],
    lastCompletedLessonSlug: '',
    lastExerciseKey: '',
    nextPendingTask: topic.lessons[0]
      ? `Complete lesson: ${topic.lessons[0].title}`
      : `Begin ${topic.title}`,
    currentCheckpoint: topic.lessons[0]?.title || topic.title,
    evidenceList: [],
    bestScorePct: null,
    mistakeHistory: [],
    fluencyRating: null,
    grammarNotes: '',
    vocabularyLearned: [],
    revisionStatus: 'None',
    updatedAt: '',
  };
}

/**
 * STRICT 8-STATUS ENGINE:
 * Never marks a topic Completed or Mastered merely because it was opened or read.
 * - 'On Hold' / 'Needs Revision' are honored when explicitly flagged.
 * - 'Mastered': passing assessment (>=70%) + >=1 practical evidence + no pending revision.
 * - 'Completed': all lessons done + >=1 practice exercise (or coding assignment) attempted + (no assessment OR passed assessment).
 * - 'Assessment Pending': all lessons done + practice done, awaiting passing assessment.
 * - 'Practice Pending': all lessons done, awaiting practice attempt.
 * - 'Learning': started lessons, subtopics, or logged minutes.
 * - 'Not Started': untouched.
 */
export function computeLmsTopicStatus(
  topic: LmsTopic,
  cp?: LmsLearningCheckpoint | null,
): LmsStatus {
  if (!cp) return 'Not Started';
  if (cp.status === 'On Hold') return 'On Hold';
  if (cp.revisionStatus === 'Pending') return 'Needs Revision';

  const allLessonsDone =
    topic.lessons.length > 0
      ? topic.lessons.every((l) => cp.completedLessonSlugs.includes(l.slug))
      : cp.completedLessonSlugs.length > 0;
  const hasAnyLesson = cp.completedLessonSlugs.length > 0;
  const hasPractice =
    cp.completedExerciseKeys.length > 0 ||
    (topic.practiceExercises.length === 0 && topic.codingAssignments.length === 0);
  const hasQuiz = topic.questions.length > 0;
  const passedQuiz = typeof cp.bestScorePct === 'number' && cp.bestScorePct >= 70;
  const hasEvidence = (cp.evidenceList?.length ?? 0) > 0;
  const hasEffort =
    hasAnyLesson ||
    cp.completedSubtopicSlugs.length > 0 ||
    cp.actualMinutes > 0 ||
    cp.completedExerciseKeys.length > 0 ||
    hasEvidence ||
    Boolean(cp.startDate);

  if (hasQuiz && passedQuiz && hasEvidence) return 'Mastered';
  if (!hasQuiz && hasPractice && hasEvidence && allLessonsDone) return 'Mastered';
  if (allLessonsDone && hasPractice && (!hasQuiz || passedQuiz)) return 'Completed';
  if (allLessonsDone && hasPractice && hasQuiz && !passedQuiz) return 'Assessment Pending';
  if (allLessonsDone && !hasPractice) return 'Practice Pending';
  if (hasEffort) return 'Learning';
  return 'Not Started';
}

export function getLmsMissingPrerequisites(
  topic: LmsTopic,
  checkpoints: Record<string, LmsLearningCheckpoint>,
): { slug: string; title: string; trackSlug: LmsTrackSlug; status: LmsStatus }[] {
  const missing: { slug: string; title: string; trackSlug: LmsTrackSlug; status: LmsStatus }[] = [];
  for (const prereqSlug of topic.prerequisites) {
    const target = LMS_TOPICS_BY_SLUG[prereqSlug];
    if (!target) continue;
    const status = computeLmsTopicStatus(target, checkpoints[prereqSlug]);
    if (status !== 'Completed' && status !== 'Mastered') {
      missing.push({
        slug: target.slug,
        title: target.title,
        trackSlug: target.trackSlug,
        status,
      });
    }
  }
  return missing;
}

export function computeTrackSummary(
  track: LmsTrack,
  checkpoints: Record<string, LmsLearningCheckpoint>,
) {
  const topics = track.stages.flatMap((s) => s.modules.flatMap((m) => m.topics));
  let mastered = 0;
  let completed = 0;
  let learning = 0;
  let needsRevision = 0;
  let actualMinutes = 0;
  let estimatedMinutes = 0;
  let evidenceCount = 0;
  const scores: number[] = [];

  for (const t of topics) {
    const cp = checkpoints[t.slug];
    const st = computeLmsTopicStatus(t, cp);
    if (st === 'Mastered') mastered++;
    if (st === 'Completed' || st === 'Mastered') completed++;
    if (st === 'Learning' || st === 'Practice Pending' || st === 'Assessment Pending') learning++;
    if (st === 'Needs Revision') needsRevision++;
    actualMinutes += cp?.actualMinutes || 0;
    estimatedMinutes += t.estimatedMinutes;
    evidenceCount += cp?.evidenceList?.length || 0;
    if (cp?.bestScorePct !== null && cp?.bestScorePct !== undefined) {
      scores.push(cp.bestScorePct);
    }
  }

  return {
    track,
    totalTopics: topics.length,
    mastered,
    completed,
    learning,
    needsRevision,
    actualMinutes,
    estimatedMinutes,
    evidenceCount,
    completionPct: topics.length > 0 ? Math.round((completed / topics.length) * 100) : 0,
    masteryPct: topics.length > 0 ? Math.round((mastered / topics.length) * 100) : 0,
    avgScorePct: scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
  };
}

export function computeLmsAnalytics({
  checkpoints,
  exerciseAttempts,
  assessmentAttempts,
  revisions,
}: {
  checkpoints: Record<string, LmsLearningCheckpoint>;
  exerciseAttempts: LmsExerciseAttempt[];
  assessmentAttempts: LmsAssessmentAttempt[];
  revisions: LmsRevisionRecord[];
}) {
  const trackSummaries = PERMANENT_LMS_TRACKS.map((t) => computeTrackSummary(t, checkpoints));
  const totalTopics = LMS_ALL_TOPICS.length;
  const masteredTopics = trackSummaries.reduce((s, x) => s + x.mastered, 0);
  const completedTopics = trackSummaries.reduce((s, x) => s + x.completed, 0);
  const totalActualMinutes = trackSummaries.reduce((s, x) => s + x.actualMinutes, 0);

  const stageRows = PERMANENT_LMS_TRACKS.flatMap((track) =>
    track.stages.map((stage) => {
      const sTopics = stage.modules.flatMap((m) => m.topics);
      let done = 0;
      let mastered = 0;
      for (const t of sTopics) {
        const st = computeLmsTopicStatus(t, checkpoints[t.slug]);
        if (st === 'Completed' || st === 'Mastered') done++;
        if (st === 'Mastered') mastered++;
      }
      return {
        trackSlug: track.slug,
        trackShort: track.shortTitle,
        stageSlug: stage.slug,
        stageNumber: stage.stageNumber,
        title: stage.title,
        total: sTopics.length,
        done,
        mastered,
        pct: sTopics.length > 0 ? Math.round((done / sTopics.length) * 100) : 0,
      };
    }),
  );

  // DSA difficulty distribution computed purely from real exercise_attempts
  const dsaAttempts = exerciseAttempts.filter((a) => a.trackSlug === 'dsa-cpp');
  const difficultyDist = {
    Easy: dsaAttempts.filter((a) => a.difficulty === 'Easy').length,
    Medium: dsaAttempts.filter((a) => a.difficulty === 'Medium').length,
    Hard: dsaAttempts.filter((a) => a.difficulty === 'Hard').length,
  };

  // Evidence verification breakdown
  let selfReported = 0;
  let submitted = 0;
  let verified = 0;
  for (const cp of Object.values(checkpoints)) {
    for (const ev of cp.evidenceList || []) {
      if (ev.verificationState === 'Verified Achievement') verified++;
      else if (ev.verificationState === 'Submitted Evidence') submitted++;
      else selfReported++;
    }
  }

  // Communication metrics
  const commTopics = TRACK_COMMUNICATION.stages.flatMap((s) => s.modules.flatMap((m) => m.topics));
  const commRatings = commTopics
    .map((t) => checkpoints[t.slug]?.fluencyRating)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const commVocabCount = commTopics.reduce(
    (s, t) => s + (checkpoints[t.slug]?.vocabularyLearned?.length || 0),
    0,
  );

  // Assessment score trend
  const assessmentTrend = [...assessmentAttempts]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(-20)
    .map((a, i) => ({
      idx: i + 1,
      date: a.createdAt.slice(5, 10),
      scorePct: a.scorePct,
      track: LMS_TRACKS_BY_SLUG[a.trackSlug]?.shortTitle || a.trackSlug,
      topic: LMS_TOPICS_BY_SLUG[a.topicSlug]?.title || a.topicSlug,
    }));

  const pendingRevisions = revisions.filter((r) => r.status === 'Pending' || r.status === 'In Progress').length;

  return {
    totalTopics,
    masteredTopics,
    completedTopics,
    overallCompletionPct: totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0,
    overallMasteryPct: totalTopics > 0 ? Math.round((masteredTopics / totalTopics) * 100) : 0,
    totalActualMinutes,
    trackSummaries,
    stageRows,
    dsaSolvedCount: dsaAttempts.filter((a) => a.isCorrect !== false).length,
    dsaAttemptCount: dsaAttempts.length,
    difficultyDist,
    evidenceBreakdown: { selfReported, submitted, verified, total: selfReported + submitted + verified },
    communication: {
      avgFluency:
        commRatings.length > 0
          ? Number((commRatings.reduce((a, b) => a + b, 0) / commRatings.length).toFixed(1))
          : null,
      vocabCount: commVocabCount,
      sessionsLogged: exerciseAttempts.filter((a) => a.trackSlug === 'english-communication').length,
    },
    assessmentTrend,
    pendingRevisions,
  };
}

export function generateFiveTrackDailyPlan({
  allocations,
  checkpoints,
  revisions,
}: {
  allocations: LmsDailyAllocations;
  checkpoints: Record<string, LmsLearningCheckpoint>;
  revisions: LmsRevisionRecord[];
}): LmsDailyPlanItem[] {
  const pickNextTopic = (trackSlug: LmsTrackSlug): LmsTopic | null => {
    const track = LMS_TRACKS_BY_SLUG[trackSlug];
    if (!track) return null;
    const topics = track.stages.flatMap((s) => s.modules.flatMap((m) => m.topics));
    const unblocked = topics.find((t) => {
      const st = computeLmsTopicStatus(t, checkpoints[t.slug]);
      if (st === 'Mastered' || st === 'On Hold') return false;
      return getLmsMissingPrerequisites(t, checkpoints).length === 0;
    });
    return unblocked || topics.find((t) => computeLmsTopicStatus(t, checkpoints[t.slug]) !== 'Mastered') || topics[0] || null;
  };

  const items: LmsDailyPlanItem[] = [];
  const pushTrack = (
    slug: LmsTrackSlug,
    mins: number,
    category: string,
  ) => {
    if (mins <= 0) return;
    const topic = pickNextTopic(slug);
    if (!topic) return;
    const cp = checkpoints[topic.slug];
    items.push({
      id: `dp-${slug}`,
      trackSlug: slug,
      topicSlug: topic.slug,
      title: topic.title,
      category,
      plannedMinutes: mins,
      reason: cp?.nextPendingTask || `Next unlocked ${category} topic`,
      done: false,
    });
  };

  pushTrack('ai-engineering', allocations.aiEngineering, 'AI Engineering');
  pushTrack('mern-fullstack', allocations.mern, 'MERN / Full-Stack');
  pushTrack('dsa-cpp', allocations.dsa, 'DSA (C++)');
  pushTrack('english-communication', allocations.communication, 'Communication');
  pushTrack('essential-ai-concepts', allocations.essentialAi, 'Essential AI');

  if (allocations.revision > 0) {
    const dueRev = revisions.find((r) => r.status === 'Pending' || r.status === 'In Progress');
    const revTopic = dueRev ? LMS_TOPICS_BY_SLUG[dueRev.topicSlug] : null;
    items.push({
      id: 'dp-revision',
      trackSlug: 'revision',
      topicSlug: revTopic?.slug || 'ai-top-linalg-vectors',
      title: revTopic ? `Revise: ${revTopic.title}` : 'Spaced Revision & Mistake Log Review',
      category: 'Revision',
      plannedMinutes: allocations.revision,
      reason: dueRev?.reason || 'Revisit weak answers and revision questions',
      done: false,
    });
  }

  if (allocations.project > 0) {
    const projectTopic =
      LMS_ALL_TOPICS.find(
        (t) =>
          t.miniProject &&
          (checkpoints[t.slug]?.evidenceList?.length || 0) === 0 &&
          getLmsMissingPrerequisites(t, checkpoints).length === 0,
      ) || LMS_ALL_TOPICS.find((t) => Boolean(t.miniProject));
    if (projectTopic) {
      items.push({
        id: 'dp-project',
        trackSlug: 'project',
        topicSlug: projectTopic.slug,
        title: projectTopic.miniProject?.title || projectTopic.title,
        category: 'Project Work',
        plannedMinutes: allocations.project,
        reason: 'Build practical output & attach evidence for mastery',
        done: false,
      });
    }
  }

  return items;
}
