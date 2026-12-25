export interface Profile {
  userId: string;
  fullName: string;
  headline: string;
  bio: string;
  location: string;
  targetRole: string;
  targetIndustry: string;
  phone: string;
  websiteUrl: string;
  githubUrl: string;
  linkedinUrl: string;
  portfolioUrl: string;
  weeklyStudyGoalHours: number;
  themePreference: 'dark' | 'light';
  archivedAt: string | null;
}

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startDate: string;
  endDate: string;
  grade: string;
  highlights: string;
}

export interface GoalMilestone {
  id: string;
  goalId: string;
  title: string;
  dueDate: string;
  isCompleted: boolean;
  notes: string;
}

export interface CareerGoal {
  id: string;
  title: string;
  description: string;
  category: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  targetDate: string;
  status: 'Active' | 'Paused' | 'Completed' | 'Archived';
  progressPct: number;
  milestones: GoalMilestone[];
}

export interface SkillAssessment {
  id: string;
  skillId: string;
  assessedDate: string;
  stage: string;
  score: number;
  assessorType: string;
  notes: string;
  evidenceUrl: string;
}

export interface Skill {
  id: string;
  name: string;
  category: string;
  stage: 'Awareness' | 'Foundations' | 'Intermediate' | 'Proficient' | 'Advanced' | 'Expert';
  targetStage: string;
  yearsPractice: number;
  summary: string;
  lastPracticedAt: string;
  assessments: SkillAssessment[];
  linkedProjects: { id: string; title: string; status: string }[];
  linkedLearningCount: number;
}

export interface LearningSession {
  id: string;
  learningRecordId: string | null;
  sessionDate: string;
  durationMinutes: number;
  topicCovered: string;
  keyTakeaways: string;
}

export interface LearningRecord {
  id: string;
  title: string;
  provider: string;
  category: string;
  resourceUrl: string;
  status: 'Planned' | 'In Progress' | 'Completed' | 'Paused';
  targetCompletionDate: string;
  notes: string;
  totalMinutes: number;
  sessions: LearningSession[];
  skillIds: string[];
}

export interface ProjectMilestone {
  id: string;
  projectId: string;
  title: string;
  dueDate: string;
  isCompleted: boolean;
}

export interface ProjectUpdate {
  id: string;
  projectId: string;
  updateDate: string;
  title: string;
  body: string;
  updateType: string;
}

export interface Project {
  id: string;
  title: string;
  summary: string;
  description: string;
  status: 'Idea' | 'Active' | 'Testing' | 'Completed' | 'Archived';
  technologies: string[];
  githubUrl: string;
  liveUrl: string;
  startDate: string;
  endDate: string;
  testingNotes: string;
  challenges: string;
  outcomes: string;
  milestones: ProjectMilestone[];
  updates: ProjectUpdate[];
  skillIds: string[];
}

export interface Activity {
  id: string;
  activityDate: string;
  title: string;
  category: string;
  durationMinutes: number;
  estimatedMinutes?: number | null;
  status?: 'Completed' | 'In Progress' | 'Incomplete';
  evidenceStatus?: 'Not Attached' | 'Pending Verification' | 'Verified' | 'Needs Review' | 'Self-Reported';
  isSelfReported?: boolean;
  learningNotes: string;
  accomplishments: string;
  challenges: string;
  nextActions: string;
  clientDraftId?: string | null;
  updatedAt?: string;
}

export interface Achievement {
  id: string;
  title: string;
  type: string;
  issuer: string;
  achievedDate: string;
  description: string;
  credentialId: string;
  evidenceUrl: string;
  evidenceStatus?: 'Not Attached' | 'Pending Verification' | 'Verified' | 'Needs Review';
  updatedAt?: string;
}

export interface ApplicationRecord {
  id: string;
  opportunityId: string;
  appliedDate: string;
  currentStage: string;
  resumeVersionId: string | null;
  interviewDate: string;
  outcomeNotes: string;
}

export interface Opportunity {
  id: string;
  company: string;
  roleTitle: string;
  type: string;
  location: string;
  workMode: string;
  eligibility: string;
  compensation: string;
  sourceUrl: string;
  deadline: string;
  status: string;
  notes: string;
  applications: ApplicationRecord[];
}

export interface CommunicationSession {
  id: string;
  sessionDate: string;
  type: string;
  topic: string;
  durationMinutes: number;
  confidenceRating: number;
  clarityNotes: string;
  feedback: string;
  nextFocus: string;
}

export interface OutreachRecord {
  id: string;
  contactId: string;
  outreachDate: string;
  channel: string;
  subject: string;
  summary: string;
  responseStatus: string;
  nextActionDate: string;
}

export interface Contact {
  id: string;
  fullName: string;
  roleTitle: string;
  organization: string;
  relationship: string;
  email: string;
  linkedinUrl: string;
  metContext: string;
  followUpDate: string;
  notes: string;
  outreach: OutreachRecord[];
}

export interface KnowledgeItem {
  id: string;
  title: string;
  itemType: string;
  content: string;
  sourceUrl: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
  tags: string[];
  isPinned: boolean;
  updatedAt: string;
}

export interface ResumeVersion {
  id: string;
  versionLabel: string;
  targetRole: string;
  summary: string;
  sectionsJson: {
    skillsText?: string;
    experienceText?: string;
    projectsText?: string;
    educationText?: string;
    achievementsText?: string;
  };
  isPrimary: boolean;
  updatedAt: string;
}

export interface EvidenceHistoryEntry {
  at: string;
  action: string;
  fromStatus?: string;
  toStatus?: string;
  note?: string;
}

export interface EvidenceItem {
  id: string;
  title: string;
  entityType: string;
  entityId?: string | null;
  evidenceType?:
    | 'GitHub Link'
    | 'Commit'
    | 'Screenshot'
    | 'Certificate'
    | 'PDF'
    | 'Project URL'
    | 'Assessment'
    | 'Reflection';
  status?: 'Not Attached' | 'Pending Verification' | 'Verified' | 'Needs Review';
  isSelfReported?: boolean;
  evidenceUrl: string;
  fileName: string;
  notes: string;
  historyJson?: EvidenceHistoryEntry[];
  capturedDate: string;
  createdAt?: string;
  updatedAt?: string;
}

export type AccountabilityStatus =
  | 'Awaiting response'
  | 'Evidence required'
  | 'Evidence submitted'
  | 'Under review'
  | 'Verified'
  | 'Needs correction'
  | 'Snoozed'
  | 'On hold';

export type CheckInCompletionStatus =
  | 'Planned'
  | 'In Progress'
  | 'Completed'
  | 'Blocked'
  | 'Not Started';

export type CheckInEvidenceType =
  | 'GitHub Link'
  | 'Commit'
  | 'PR'
  | 'Screenshot'
  | 'Screen Recording'
  | 'Project URL'
  | 'Document'
  | 'PDF'
  | 'Certificate'
  | 'Assessment'
  | 'Learning Notes'
  | 'Reflection';

export interface CheckInHistoryEntry {
  at: string;
  action: string;
  fromStatus?: string;
  toStatus?: string;
  note?: string;
  snoozeMinutes?: number;
}

export interface ReminderPreferences {
  enabled: boolean;
  paused: boolean;
  intervalMinutes: number;
  activeStartHour: number;
  activeEndHour: number;
  quietStartHour: number;
  quietEndHour: number;
  timezone: string;
  dailyReviewEnabled: boolean;
  dailyReviewTime: string;
  updatedAt?: string;
}

export interface HourlyCheckIn {
  id: string;
  checkInDate: string;
  windowStart: string;
  windowEnd: string;
  status: 'completed' | 'snoozed' | 'skipped' | 'hold' | 'awaiting';
  accountabilityStatus: AccountabilityStatus;
  category: string;
  summary: string;
  activityPerformed: string;
  workCompleted: string;
  actualMinutes: number;
  estimatedMinutes: number | null;
  linkedSkillId: string | null;
  linkedProjectId: string | null;
  linkedGoalId: string | null;
  evidenceType: string;
  evidenceUrl: string;
  evidenceId: string | null;
  noEvidenceReason: string;
  completionStatus: CheckInCompletionStatus;
  snoozeCount: number;
  holdReason: string;
  rescheduledFor: string | null;
  historyJson: CheckInHistoryEntry[];
  hasUploadedFile?: boolean;
  isSelfReported: boolean;
  snoozedUntil: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface DailyReviewSnapshot {
  actualMinutesTotal: number;
  estimatedMinutesTotal: number;
  activitiesCount: number;
  studySessionsCount: number;
  commSessionsCount: number;
  checkInsCompleted: number;
  checkInsMissed: number;
  checkInsPending?: number;
  checkInsSnoozedOrHold?: number;
  checkInsEvidenceSubmitted?: number;
  checkInsEvidenceRequired?: number;
  checkInsVerified?: number;
  checkInsUnverified?: number;
  completedCheckInsList?: {
    id: string;
    windowStart: string;
    windowEnd: string;
    category: string;
    activityPerformed: string;
    workCompleted: string;
    actualMinutes: number;
    accountabilityStatus: AccountabilityStatus;
    evidenceType: string;
    evidenceUrl: string;
    noEvidenceReason: string;
  }[];
  unansweredOrSnoozedList?: {
    id: string;
    checkInDate: string;
    windowStart: string;
    windowEnd: string;
    accountabilityStatus: AccountabilityStatus;
    snoozeCount: number;
    holdReason: string;
    rescheduledFor: string | null;
  }[];
  verifiedAccomplishments?: {
    id: string;
    kind: string;
    title: string;
    date: string;
    evidenceUrl: string;
    evidenceType: string;
  }[];
  unverifiedAccomplishments?: {
    id: string;
    kind: string;
    title: string;
    date: string;
    status: string;
    reason: string;
  }[];
  learningWork?: {
    id: string;
    topic: string;
    durationMinutes: number;
    takeaways: string;
  }[];
  projectWork?: {
    id: string;
    title: string;
    category: string;
    durationMinutes: number;
    status: string;
    evidenceStatus: string;
  }[];
  unfinishedTasks: { id: string; kind: string; title: string; dueDate: string; status: string }[];
  missingEvidence: { id: string; kind: string; title: string; date: string; status: string }[];
}

export interface AccountabilityTimelineSlot {
  windowStart: string;
  windowEnd: string;
  label: string;
  state: 'future' | 'current' | 'recorded' | 'missed';
  checkIn: HourlyCheckIn | null;
}

export interface AccountabilitySummary {
  period: 'daily' | 'weekly';
  date: string;
  timezone: string;
  rangeStart: string;
  rangeEnd: string;
  metrics: {
    expectedSlotsToday: number;
    respondedSlotsToday: number;
    responseRatePct: number;
    pendingCheckInsCount: number;
    evidenceSubmittedCount: number;
    evidenceRequiredCount: number;
    evidenceSubmissionRatePct: number;
    verifiedCount: number;
    unverifiedReportedCount: number;
    overdueReportsCount: number;
    postponedCount: number;
    plannedMinutesPeriod: number;
    reportedMinutesPeriod: number;
    evidenceBackedMinutesPeriod: number;
    verifiedMinutesPeriod: number;
  };
  timeline: AccountabilityTimelineSlot[];
  pendingCheckIns: HourlyCheckIn[];
  recentCheckIns: HourlyCheckIn[];
  overdueReportDates: string[];
  repeatedlyPostponed: {
    id: string;
    checkInDate: string;
    windowStart: string;
    windowEnd: string;
    activityPerformed: string;
    accountabilityStatus: AccountabilityStatus;
    snoozeCount: number;
    holdReason: string;
    rescheduledFor: string | null;
  }[];
  progressSeries: {
    date: string;
    label: string;
    plannedMinutes: number;
    reportedMinutes: number;
    evidenceBackedMinutes: number;
    verifiedMinutes: number;
    checkInsResponded: number;
    checkInsVerified: number;
    checkInsPending: number;
  }[];
  statusBreakdown: Record<AccountabilityStatus, number>;
}

export interface DailyReview {
  id: string;
  reviewDate: string;
  learnedText: string;
  builtText: string;
  completedText: string;
  struggledText: string;
  nextPlanText: string;
  reportMarkdown: string;
  status: 'draft' | 'finalized';
  snapshotJson: DailyReviewSnapshot;
  finalizedAt: string | null;
  updatedAt: string;
}

export interface ProgressIntelligenceData {
  period: 'hourly' | 'daily' | 'weekly' | 'monthly';
  rangeStart: string;
  rangeEnd: string;
  totals: {
    actualMinutes: number;
    estimatedMinutes: number;
    varianceMinutes: number;
    completedActivities: number;
    incompleteActivities: number;
    completedCheckIns: number;
    missedCheckIns: number;
    overdueMilestones: number;
    missingEvidenceCount: number;
  };
  series: {
    label: string;
    date: string;
    actualMinutes: number;
    estimatedMinutes: number;
    activityMinutes: number;
    learningMinutes: number;
    commMinutes: number;
  }[];
  incompleteItems: { id: string; kind: string; title: string; date: string; status: string; route: string }[];
  overdueMilestones: { id: string; kind: string; title: string; dueDate: string; parentTitle: string; route: string }[];
  recommendations: { id: string; title: string; reason: string; route: string }[];
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
}

export interface AIGeneration {
  id: string;
  mode: string;
  promptSummary: string;
  outputText: string;
  createdAt: string;
}

export interface UploadedFileMeta {
  id: string;
  entityType: string;
  entityId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface HeatmapDay {
  date: string;
  activityMinutes: number;
  learningMinutes: number;
  commMinutes: number;
  totalMinutes: number;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface DashboardData {
  profile: Profile | null;
  kpis: {
    weeklyHours: number;
    previousWeekHours: number;
    monthlyHours: number;
    previousMonthHours: number;
    weeklyGoalHours: number;
    streakDays: number;
    totalActivities: number;
    activeProjects: number;
    totalProjects: number;
    completedProjects: number;
    totalSkills: number;
    proficientSkills: number;
    totalAchievements: number;
    learningInProgress: number;
    learningCompleted: number;
    activeGoals: number;
    activeApplications: number;
    openOpportunities: number;
    communicationSessions: number;
    contactsCount: number;
  };
  weeklyChart: { date: string; label: string; activityMinutes: number; learningMinutes: number; commMinutes: number }[];
  heatmap: HeatmapDay[];
  categoryBreakdown: { name: string; minutes: number; hours: number }[];
  skillStageCounts: Record<string, number>;
  activeGoals: CareerGoal[];
  recentActivities: Activity[];
  recentAchievements: Achievement[];
  upcomingDeadlines: { id: string; title: string; date: string; type: string; route: string }[];
}

export interface TimelineEntry {
  id: string;
  date: string;
  kind: string;
  title: string;
  subtitle: string;
  detail: string;
  route: string;
}

export type PeriodReportType = 'weekly' | 'monthly';

export interface AccountabilityRollupDay {
  date: string;
  label: string;
  verifiedMinutes: number;
  unverifiedMinutes: number;
  verifiedCount: number;
  unverifiedCount: number;
  pendingCount: number;
  plannedMinutes: number;
}

export interface AccountabilityRollupCategory {
  category: string;
  verifiedMinutes: number;
  unverifiedMinutes: number;
  verifiedCount: number;
  unverifiedCount: number;
}

export interface AccountabilityRollupMetrics {
  verifiedCheckInsCount: number;
  verifiedMinutes: number;
  verifiedEvidenceCount: number;
  verifiedRateOfReportedPct: number;
  unverifiedCheckInsCount: number;
  unverifiedMinutes: number;
  evidenceSubmittedAwaitingVerificationCount: number;
  evidenceRequiredOrNeedsCorrectionCount: number;
  snoozedOrHoldCount: number;
  awaitingResponseCount: number;
  totalReportedCheckInsCount: number;
  totalPlannedMinutes: number;
  totalSelfLoggedActivityMinutes: number;
  totalSelfLoggedLearningMinutes: number;
  dailyReviewsCompleted: number;
}

export interface AccountabilityRollupItem {
  id: string;
  date: string;
  windowStart: string;
  windowEnd: string;
  category: string;
  activityPerformed: string;
  workCompleted: string;
  actualMinutes: number;
  accountabilityStatus: AccountabilityStatus;
  evidenceType: string;
  evidenceUrl: string;
  noEvidenceReason: string;
  snoozeCount: number;
  holdReason: string;
}

export interface SavedAccountabilityReport {
  id: string;
  periodType: PeriodReportType;
  periodKey: string;
  rangeStart: string;
  rangeEnd: string;
  reflectionWins: string;
  reflectionGaps: string;
  nextFocus: string;
  reportMarkdown: string;
  snapshotJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  pendingOfflineSync?: boolean;
}

export interface AccountabilityRollup {
  periodType: PeriodReportType;
  periodKey: string;
  label: string;
  rangeStart: string;
  rangeEnd: string;
  timezone: string;
  source: 'online' | 'offline-cache';
  metrics: AccountabilityRollupMetrics;
  dailySeries: AccountabilityRollupDay[];
  categoryBreakdown: AccountabilityRollupCategory[];
  verifiedItems: AccountabilityRollupItem[];
  unverifiedItems: AccountabilityRollupItem[];
  pendingItems: AccountabilityRollupItem[];
  savedReport: SavedAccountabilityReport | null;
}

export interface BackupImportCounts {
  activities: number;
  learningRecords: number;
  skills: number;
  careerGoals: number;
  achievements: number;
  knowledgeItems: number;
  evidenceItems: number;
  accountabilityReports: number;
}

export interface BackupImportResult {
  applied: boolean;
  imported: BackupImportCounts;
  skipped: BackupImportCounts;
  totalDetected: BackupImportCounts;
  exportedAt: string | null;
  source: string;
}
