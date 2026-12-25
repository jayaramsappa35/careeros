export type LmsTrackSlug =
  | 'ai-engineering'
  | 'mern-fullstack'
  | 'dsa-cpp'
  | 'english-communication'
  | 'essential-ai-concepts';

export type LmsStatus =
  | 'Not Started'
  | 'Learning'
  | 'Practice Pending'
  | 'Assessment Pending'
  | 'Completed'
  | 'Mastered'
  | 'Needs Revision'
  | 'On Hold';

export type LmsDifficulty = 'Foundation' | 'Intermediate' | 'Advanced' | 'Production';

export type LmsAssessmentType =
  | 'concept_quiz'
  | 'coding_exercise'
  | 'dsa_challenge'
  | 'practical_assignment'
  | 'topic_assessment'
  | 'stage_assessment'
  | 'mock_interview'
  | 'final_project';

export interface LmsResource {
  title: string;
  url: string;
  kind: 'Docs' | 'Book' | 'Course' | 'Video' | 'Repo' | 'Article' | 'Paper';
}

export interface LmsSyntaxExample {
  label: string;
  language: string;
  code: string;
}

export interface LmsPracticeExercise {
  key: string;
  title: string;
  prompt: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  estimatedMinutes: number;
  deliverable: string;
}

export interface LmsCodingAssignment {
  key: string;
  title: string;
  prompt: string;
  language: string;
  expectedOutcome: string;
}

export interface LmsMiniProject {
  title: string;
  description: string;
  deliverables: string[];
  estimatedMinutes: number;
}

export interface LmsQuizQuestion {
  id: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
}

export interface LmsCommunicationSpec {
  speakingExercise: string;
  randomTopicPrompts: string[];
  vocabulary: { term: string; meaning: string; example: string }[];
  grammarFocus: string;
  fluencyChecklist: string[];
  presentationTask: string;
}

export interface LmsLesson {
  slug: string;
  code: string;
  title: string;
  summary: string;
  estimatedMinutes: number;
}

export interface LmsSubtopic {
  slug: string;
  code: string;
  title: string;
  description: string;
  estimatedMinutes: number;
}

export interface LmsTopic {
  slug: string;
  trackSlug: LmsTrackSlug;
  stageSlug: string;
  moduleSlug: string;
  code: string;
  title: string;
  description: string;
  difficulty: LmsDifficulty;
  objectives: string[];
  prerequisites: string[]; // topic slugs
  subtopics: LmsSubtopic[];
  lessons: LmsLesson[];
  conceptExplanation: string;
  syntaxExamples: LmsSyntaxExample[];
  algorithmPseudocode?: string;
  cppCode?: string;
  dryRun?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
  edgeCases?: string[];
  practiceExercises: LmsPracticeExercise[];
  codingAssignments: LmsCodingAssignment[];
  questions: LmsQuizQuestion[];
  assessmentType: LmsAssessmentType;
  miniProject: LmsMiniProject | null;
  completionCriteria: string[];
  masteryCriteria: string[];
  resources: LmsResource[];
  commonMistakes: string[];
  revisionQuestions: string[];
  commSpec?: LmsCommunicationSpec;
  estimatedMinutes: number;
}

export interface LmsModule {
  slug: string;
  code: string;
  title: string;
  summary: string;
  topics: LmsTopic[];
}

export interface LmsStage {
  slug: string;
  stageNumber: number;
  levelLabel: string;
  title: string;
  summary: string;
  modules: LmsModule[];
}

export interface LmsTrack {
  slug: LmsTrackSlug;
  title: string;
  shortTitle: string;
  description: string;
  levelLabel: string;
  sortOrder: number;
  stages: LmsStage[];
}

export interface LmsEvidenceEntry {
  id: string;
  title: string;
  kind:
    | 'GitHub Repo'
    | 'Commit / PR'
    | 'Deployment URL'
    | 'Screenshot'
    | 'Document'
    | 'Certificate'
    | 'Reflection';
  url: string;
  notes: string;
  verificationState: 'Self-Reported' | 'Submitted Evidence' | 'Verified Achievement';
  attachedAt: string;
}

export interface LmsLearningCheckpoint {
  trackSlug: LmsTrackSlug;
  stageSlug: string;
  moduleSlug: string;
  topicSlug: string;
  subtopicSlug: string;
  status: LmsStatus;
  startDate: string | null;
  lastStudiedAt: string | null;
  actualMinutes: number;
  completedLessonSlugs: string[];
  completedSubtopicSlugs: string[];
  completedExerciseKeys: string[];
  completedCriteriaIndices: number[];
  lastCompletedLessonSlug: string;
  lastExerciseKey: string;
  nextPendingTask: string;
  currentCheckpoint: string;
  evidenceList: LmsEvidenceEntry[];
  bestScorePct: number | null;
  mistakeHistory: { at: string; question: string; explanation: string }[];
  fluencyRating: number | null;
  grammarNotes: string;
  vocabularyLearned: string[];
  revisionStatus: 'None' | 'Pending' | 'Completed';
  updatedAt: string;
}

export interface LmsExerciseAttempt {
  id: string;
  trackSlug: LmsTrackSlug;
  topicSlug: string;
  exerciseKey: string;
  exerciseTitle: string;
  attemptType: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  language: string;
  codeSubmission: string;
  submissionUrl: string;
  notes: string;
  isCorrect: boolean | null;
  timeSpentMinutes: number;
  mistakeSummary: string;
  createdAt: string;
}

export interface LmsAssessmentAttempt {
  id: string;
  assessmentSlug: string;
  assessmentType: LmsAssessmentType;
  trackSlug: LmsTrackSlug;
  topicSlug: string;
  scorePct: number;
  correctCount: number;
  totalCount: number;
  passed: boolean;
  answers: Record<string, number>;
  mistakes: { questionId: string; prompt: string; explanation: string }[];
  durationMinutes: number;
  createdAt: string;
}

export interface LmsRevisionRecord {
  id: string;
  trackSlug: LmsTrackSlug;
  topicSlug: string;
  reason: string;
  status: 'Pending' | 'In Progress' | 'Completed' | 'Skipped';
  scheduledFor: string;
  intervalDays: number;
  repetitionCount: number;
  notes: string;
  completedAt: string | null;
  createdAt: string;
}

export interface LmsDailyAllocations {
  aiEngineering: number;
  mern: number;
  dsa: number;
  communication: number;
  essentialAi: number;
  revision: number;
  project: number;
}

export interface LmsDailyPlanItem {
  id: string;
  trackSlug: LmsTrackSlug | 'revision' | 'project';
  topicSlug: string;
  title: string;
  category: string;
  plannedMinutes: number;
  reason: string;
  done: boolean;
}

export interface LmsDailyPlan {
  planDate: string;
  allocations: LmsDailyAllocations;
  items: LmsDailyPlanItem[];
  totalMinutes: number;
  completedMinutes: number;
  notes: string;
}

export interface LmsPreferences {
  activeTrackSlug: string;
  activeStageSlug: string;
  activeModuleSlug: string;
  activeTopicSlug: string;
  activeSubtopicSlug: string;
  lastCompletedLessonSlug: string;
  lastExerciseAttempted: string;
  nextPendingTask: string;
  defaultDailyMinutes: number;
  dailyAllocations: LmsDailyAllocations;
  updatedAt: string;
}

export interface LmsStatePayload {
  checkpoints: Record<string, LmsLearningCheckpoint>;
  exerciseAttempts: LmsExerciseAttempt[];
  assessmentAttempts: LmsAssessmentAttempt[];
  revisions: LmsRevisionRecord[];
  dailyPlan: LmsDailyPlan | null;
  preferences: LmsPreferences;
  source?: 'postgres' | 'local-db';
}
