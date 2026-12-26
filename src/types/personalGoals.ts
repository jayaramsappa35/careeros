export type PersonalGoalKey =
  | 'goal-ai-engineer'
  | 'goal-fullstack-dev'
  | 'goal-dsa-cpp'
  | 'goal-communication'
  | 'goal-essential-ai'
  | 'goal-system-design';

export type ConceptStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Practice Required'
  | 'Assessment Pending'
  | 'Completed'
  | 'Revision Due';

export interface PaperTrackingState {
  read?: boolean;
  understood?: boolean;
  implemented?: boolean;
  paperUrl?: string;
}

export interface DsaTopicStats {
  attempted: number;
  solvedIndependently: number;
  solvedWithHints: number;
  requiredSolution: number;
  timeTakenMinutes: number;
  mistakes: string;
  timeComplexity: string;
  spaceComplexity: string;
  revisionHistory: { date: string; note: string }[];
  milestoneChecks?: Record<string, boolean>;
  paperTracking?: PaperTrackingState;
}

export interface CommTopicStats {
  attempts: number;
  durationMinutes: number;
  grammarScore: number; // 1-5
  vocabularyNotes: string;
  clarityScore: number; // 1-5
  fluencyScore: number; // 1-5
  mistakes: string;
  improvements: string;
  sessionHistory: { date: string; durationMinutes: number; fluency: number; note: string }[];
}

export interface ConceptLearningNoteSnapshot {
  savedAt: string;
  whatILearned: string;
  conceptsUnderstood: string;
  examplesPractised: string;
  problemsSolved: string;
  mistakesMade: string;
  couldNotUnderstand: string;
  nextAction: string;
  evidenceLinks: string;
}

export interface ConceptLearningNotes {
  whatILearned: string;
  conceptsUnderstood: string;
  examplesPractised: string;
  problemsSolved: string;
  mistakesMade: string;
  couldNotUnderstand: string;
  nextAction: string;
  evidenceLinks: string;
  updatedAt?: string;
  noteHistory: ConceptLearningNoteSnapshot[];
}

export interface PersonalGoalRecord {
  id: string;
  goalKey: PersonalGoalKey | string;
  title: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  targetDate: string;
  progressPct: number;
  archivedAt?: string | null;
  updatedAt?: string;
}

export interface ConceptAssessmentEntry {
  id: string;
  date: string;
  title: string;
  scorePct: number | null;
  passed: boolean;
  notes: string;
}

export interface GoalRoadmapStageRecord {
  id: string;
  goalId: string;
  stageKey: string;
  stageNumber: number;
  title: string;
  summary: string;
  sortOrder: number;
}

export interface GoalConceptRecord {
  id: string;
  goalId: string;
  stageId: string;
  conceptKey: string;
  title: string;
  simpleExplanation: string;
  whyLearn: string;
  smallerConcepts: string[];
  prerequisites?: string[];
  practicalExamples: string[];
  exercises: string[];
  commonMistakes: string[];
  expectedOutcome: string;
  outcomeChecklist: string[];
  completionCriteria: string[];
  assessments?: ConceptAssessmentEntry[];
  miniCheckQuestion: string;
  miniCheckOptions: string[];
  miniCheckCorrectIndex: number;
  miniCheckExplanation: string;
  status: ConceptStatus;
  actualMinutes: number;
  estimatedMinutes: number;
  dsaStats: Partial<DsaTopicStats>;
  commStats: Partial<CommTopicStats>;
  learningNotes?: Partial<ConceptLearningNotes>;
  evidenceUrl: string;
  evidenceNotes: string;
  revisionDueDate: string;
  lastStudiedAt: string | null;
  lastVerifiedAt: string | null;
  sortOrder: number;
  isCustom: boolean;
}

export interface GoalVerificationRecord {
  id: string;
  goalId: string;
  conceptId: string;
  outcomesChecked: Record<string, boolean>;
  selectedOptionIndex: number | null;
  checkPassed: boolean;
  practiceNote: string;
  resultingStatus: ConceptStatus;
  confidenceScore: number;
  createdAt: string;
}

export interface GoalDailyLogRecord {
  id: string;
  goalId: string;
  logDate: string;
  plannedText: string;
  actualLearnedText: string;
  conceptsCompleted: string[];
  practiceCompletedText: string;
  timeSpentMinutes: number;
  problemsSolved: number;
  assessmentsAttempted: number;
  evidenceSubmittedText: string;
  pendingActivitiesText: string;
  weakConceptsText: string;
  updatedAt: string;
}

export interface GoalDailyPlanItem {
  id: string;
  goalId: string;
  goalKey: string;
  goalTitle: string;
  conceptId?: string | null;
  title: string;
  plannedMinutes: number;
  reason: string;
  category: 'continue' | 'practice' | 'revision' | 'weak-area' | 'custom';
  taskType?: 'learning' | 'practice' | 'assessment' | 'revision' | 'carry-over';
  completionCriteria?: string;
  expectedOutcome?: string;
  done: boolean;
  rescheduledTo?: string | null;
}

export interface GoalDailyPlanRecord {
  planDate: string;
  availableMinutes: number;
  items: GoalDailyPlanItem[];
  notes: string;
  missedReasons?: string;
  confirmedAt?: string | null;
  updatedAt: string;
}

export interface PersonalGoalsState {
  goals: PersonalGoalRecord[];
  archivedGoals?: PersonalGoalRecord[];
  customGoals: PersonalGoalRecord[];
  stages: GoalRoadmapStageRecord[];
  concepts: GoalConceptRecord[];
  verifications: GoalVerificationRecord[];
  dailyLogs: GoalDailyLogRecord[];
  dailyPlan: GoalDailyPlanRecord | null;
  aiRoadmapSeedVersion?: number;
  source?: 'postgres' | 'local-db';
}

export interface ConceptTemplate {
  conceptKey: string;
  title: string;
  simpleExplanation: string;
  whyLearn: string;
  smallerConcepts: string[];
  prerequisites?: string[];
  practicalExamples: string[];
  exercises: string[];
  commonMistakes: string[];
  expectedOutcome: string;
  outcomeChecklist: string[];
  completionCriteria: string[];
  miniCheckQuestion: string;
  miniCheckOptions: [string, string, string, string];
  miniCheckCorrectIndex: 0 | 1 | 2 | 3;
  miniCheckExplanation: string;
  estimatedMinutes: number;
  timeComplexity?: string;
  spaceComplexity?: string;
}

export interface StageTemplate {
  stageKey: string;
  stageNumber: number;
  title: string;
  summary: string;
  concepts: ConceptTemplate[];
}

export interface PersonalGoalTemplate {
  goalKey: PersonalGoalKey;
  title: string;
  description: string;
  category: string;
  priority: string;
  stages: StageTemplate[];
}
