export type FeatureStatus =
  | 'Not implemented'
  | 'In development'
  | 'Partially implemented'
  | 'Implemented'
  | 'Tested'
  | 'Verified'
  | 'Blocked'
  | 'Needs review';

export type LearningEvidenceStage =
  | 'Practised'
  | 'Applied in a project'
  | 'Tested'
  | 'Demonstrated independently'
  | 'Mastered';

export interface ProjectWorkspaceDTO {
  id: string;
  projectId: string;
  workspaceKey: string;
  workspaceName: string;
  localPathLabel: string;
  primaryLanguage: string;
  detectedLanguages: string[];
  detectedFrameworks: string[];
  excludedGlobs: string[];
  trackingEnabled: boolean;
  isPaused: boolean;
  aiCodeConsent: boolean;
  aiConsentUpdatedAt: string | null;
  lastSeenAt: string | null;
}

export interface ProjectRepositoryDTO {
  id: string;
  projectId: string;
  remoteUrl: string;
  repoSlug: string;
  defaultBranch: string;
  currentBranch: string;
  lastCommitSha: string;
  lastCommitMessage: string;
  lastCommitAt: string | null;
}

export interface ProjectRequirementDTO {
  id: string;
  projectId: string;
  title: string;
  problemStatement: string;
  description: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  weight: number;
  acceptanceCriteria: string[];
  status: string;
}

export interface ProjectModuleDTO {
  id: string;
  projectId: string;
  requirementId: string | null;
  name: string;
  description: string;
  weight: number;
  sortOrder: number;
}

export interface FeatureSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface ProjectFeatureDTO {
  id: string;
  projectId: string;
  moduleId: string | null;
  title: string;
  description: string;
  status: FeatureStatus;
  weight: number;
  implementationScore: number;
  testingScore: number;
  verificationScore: number;
  confidenceLevel: 'Low' | 'Medium' | 'High';
  subtasks: FeatureSubtask[];
  acceptanceCriteria: string[];
  evidenceCount: number;
  lastAnalyzedCommitSha: string;
  lastEvidenceAt: string | null;
  dependsOnFeatureIds: string[];
}

export interface CodeEvidenceDTO {
  id: string;
  projectId: string;
  featureId: string | null;
  analysisRunId: string | null;
  evidenceKind: string;
  filePath: string;
  symbolName: string;
  commitSha: string;
  reasoning: string;
  confidence: 'Low' | 'Medium' | 'High';
  verified: boolean;
  createdAt: string;
}

export interface CodeAnalysisRunDTO {
  id: string;
  projectId: string;
  triggerSource: string;
  commitSha: string;
  status: string;
  aiModelUsed: string;
  filesAnalyzedCount: number;
  secretsRedactedCount: number;
  summary: string;
  findings: Record<string, unknown>;
  overallScoreBefore: number;
  overallScoreAfter: number;
  durationMs: number;
  errorMessage: string;
  createdAt: string;
}

export interface DevelopmentEventDTO {
  id: string;
  projectId: string | null;
  projectTitle?: string;
  workspaceId: string | null;
  eventUid: string;
  eventDate: string;
  eventType: string;
  filePath: string;
  language: string;
  branch: string;
  commitSha: string;
  commitMessage: string;
  linesAdded: number;
  linesRemoved: number;
  summary: string;
  source: string;
  occurredAt: string;
}

export interface DevelopmentSessionDTO {
  id: string;
  projectId: string | null;
  projectTitle?: string;
  sessionDate: string;
  startedAt: string;
  endedAt: string;
  activeMinutes: number;
  idleMinutes: number;
  filesTouchedCount: number;
  commitsCount: number;
  mappedCategory: string;
  categoryManuallyOverridden: boolean;
  summary: string;
  linkedActivityId: string | null;
  linkedTimeEntryId: string | null;
}

export interface ProjectDailyReportDTO {
  id: string;
  projectId: string;
  projectTitle?: string;
  reportDate: string;
  sessionsCount: number;
  activeMinutes: number;
  filesCreatedCount: number;
  filesModifiedCount: number;
  filesDeletedCount: number;
  commitsCount: number;
  testsExecutedCount: number;
  testsPassedCount: number;
  modulesAffected: string[];
  featuresWorkedOn: string[];
  activities: string[];
  issues: string[];
  progressPreviousPct: number;
  progressCurrentPct: number;
  reportMarkdown: string;
  generatedAt: string;
}

export interface ProjectProgressSnapshotDTO {
  id: string;
  snapshotDate: string;
  overallPct: number;
  implementationPct: number;
  testingPct: number;
  verificationPct: number;
  totalFeatures: number;
  verifiedFeatures: number;
  pendingFeatures: number;
  blockedFeatures: number;
  confidenceLevel: 'Low' | 'Medium' | 'High';
  reason: string;
  createdAt: string;
}

export interface TestExecutionRecordDTO {
  id: string;
  projectId: string;
  featureId: string | null;
  runDate: string;
  suiteName: string;
  framework: string;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  skippedTests: number;
  durationMs: number;
  commitSha: string;
  summary: string;
  createdAt: string;
}

export interface ProjectIssueDTO {
  id: string;
  projectId: string;
  featureId: string | null;
  title: string;
  description: string;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Open' | 'Investigating' | 'Resolved';
  source: string;
  createdAt: string;
}

export interface LearningProjectMappingDTO {
  id: string;
  projectId: string;
  goalId: string | null;
  conceptId: string | null;
  learningCategory: string;
  conceptLabel: string;
  evidenceStage: LearningEvidenceStage;
  evidenceNotes: string;
  autoDetected: boolean;
  updatedAt: string;
}

export interface ProgressBreakdownDTO {
  overallPct: number;
  implementationPct: number;
  testingPct: number;
  verificationPct: number;
  totalFeatures: number;
  implementedCount: number;
  testedCount: number;
  verifiedCount: number;
  pendingCount: number;
  blockedCount: number;
  needsReviewCount: number;
  confidenceLevel: 'Low' | 'Medium' | 'High';
  modules: Array<{
    moduleId: string;
    name: string;
    weight: number;
    overallPct: number;
    implementationPct: number;
    testingPct: number;
    verificationPct: number;
    featureCount: number;
    verifiedCount: number;
  }>;
}

export interface ProjectIntelligencePayload {
  project: {
    id: string;
    title: string;
    summary: string;
    description: string;
    status: string;
    technologies: string[];
    githubUrl: string;
    liveUrl: string;
    testingNotes: string;
    challenges: string;
    outcomes: string;
  };
  progress: ProgressBreakdownDTO;
  workspaces: ProjectWorkspaceDTO[];
  repository: ProjectRepositoryDTO | null;
  requirements: ProjectRequirementDTO[];
  modules: ProjectModuleDTO[];
  features: ProjectFeatureDTO[];
  evidence: CodeEvidenceDTO[];
  analysisRuns: CodeAnalysisRunDTO[];
  snapshots: ProjectProgressSnapshotDTO[];
  testRuns: TestExecutionRecordDTO[];
  issues: ProjectIssueDTO[];
  learningMappings: LearningProjectMappingDTO[];
  dailyReports: ProjectDailyReportDTO[];
  recentEvents: DevelopmentEventDTO[];
  recentSessions: DevelopmentSessionDTO[];
}

export interface DevTrackerTokenDTO {
  id: string;
  label: string;
  tokenPrefix: string;
  isRevoked: boolean;
  lastUsedAt: string | null;
  createdAt: string;
  revokedAt: string | null;
}

export interface UnifiedAnalyticsPayload {
  rangeStart: string;
  rangeEnd: string;
  period: string;
  learning: {
    totalHours: number;
    dailyLearningHours: Array<{ date: string; hours: number }>;
    consistencyDays: number;
    categoryBreakdown: Array<{ category: string; minutes: number; hours: number }>;
    completedTopics: number;
    practisedConcepts: number;
  };
  development: {
    activeCodingDays: number;
    totalCodingHours: number;
    sessionsCount: number;
    projectsWorkedOn: number;
    featuresImplemented: number;
    featuresVerified: number;
    commitsCount: number;
    filesModifiedCount: number;
    dailyCodingHours: Array<{ date: string; hours: number; commits: number }>;
    projectProgressTrends: Array<{
      projectId: string;
      title: string;
      overallPct: number;
      implementationPct: number;
      testingPct: number;
      verificationPct: number;
      confidenceLevel: string;
    }>;
  };
  career: {
    activeGoalsCount: number;
    linkedConceptsApplied: number;
    portfolioProjectsCount: number;
    activeProjectsCount: number;
    technicalSkillsCount: number;
    skillsAppliedInProjects: number;
  };
}
