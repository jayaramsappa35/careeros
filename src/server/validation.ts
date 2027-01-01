import { z } from 'zod';

const safeUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'URL must start with https:// or http://' },
  );

export const uuidSchema = z.string().uuid();

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().max(120).optional(),
  headline: z.string().trim().max(180).optional(),
  bio: z.string().trim().max(2500).optional(),
  location: z.string().trim().max(120).optional(),
  targetRole: z.string().trim().max(120).optional(),
  targetIndustry: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  websiteUrl: safeUrlSchema.optional(),
  githubUrl: safeUrlSchema.optional(),
  linkedinUrl: safeUrlSchema.optional(),
  portfolioUrl: safeUrlSchema.optional(),
  weeklyStudyGoalHours: z.coerce.number().int().min(1).max(120).optional(),
  themePreference: z.enum(['dark', 'light']).optional(),
});

export const educationSchema = z.object({
  institution: z.string().trim().min(1).max(180),
  degree: z.string().trim().min(1).max(180),
  fieldOfStudy: z.string().trim().max(180).default(''),
  startDate: z.string().trim().max(20).default(''),
  endDate: z.string().trim().max(20).default(''),
  grade: z.string().trim().max(40).default(''),
  highlights: z.string().trim().max(2000).default(''),
});

export const goalSchema = z.object({
  title: z.string().trim().min(1).max(180),
  description: z.string().trim().max(2000).default(''),
  category: z.string().trim().min(1).max(60).default('Career'),
  priority: z.enum(['Low', 'Medium', 'High', 'Critical']).default('Medium'),
  targetDate: z.string().trim().max(20).default(''),
  status: z.enum(['Active', 'Paused', 'Completed', 'Archived']).default('Active'),
  progressPct: z.coerce.number().int().min(0).max(100).default(0),
});

export const goalMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(200),
  dueDate: z.string().trim().max(20).default(''),
  isCompleted: z.boolean().default(false),
  notes: z.string().trim().max(1000).default(''),
});

export const skillSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(80).default('Technical'),
  stage: z
    .enum(['Awareness', 'Foundations', 'Intermediate', 'Proficient', 'Advanced', 'Expert'])
    .default('Foundations'),
  targetStage: z
    .enum(['Awareness', 'Foundations', 'Intermediate', 'Proficient', 'Advanced', 'Expert'])
    .default('Proficient'),
  yearsPractice: z.coerce.number().int().min(0).max(60).default(0),
  summary: z.string().trim().max(1500).default(''),
  lastPracticedAt: z.string().trim().max(20).default(''),
});

export const skillAssessmentSchema = z.object({
  assessedDate: z.string().trim().min(4).max(20),
  stage: z.enum(['Awareness', 'Foundations', 'Intermediate', 'Proficient', 'Advanced', 'Expert']),
  score: z.coerce.number().int().min(0).max(100).default(0),
  assessorType: z.enum(['Self', 'Peer', 'Mentor', 'Interview', 'Project', 'Exam']).default('Self'),
  notes: z.string().trim().max(1500).default(''),
  evidenceUrl: safeUrlSchema.default(''),
});

export const learningRecordSchema = z.object({
  title: z.string().trim().min(1).max(200),
  provider: z.string().trim().max(120).default(''),
  category: z.enum(['Course', 'Book', 'Documentation', 'Video Series', 'Workshop', 'Topic', 'Certification Prep']).default('Course'),
  resourceUrl: safeUrlSchema.default(''),
  status: z.enum(['Planned', 'In Progress', 'Completed', 'Paused']).default('In Progress'),
  targetCompletionDate: z.string().trim().max(20).default(''),
  notes: z.string().trim().max(3000).default(''),
  skillIds: z.array(z.string().uuid()).optional(),
});

export const learningSessionSchema = z.object({
  learningRecordId: z.string().uuid().nullable().optional(),
  sessionDate: z.string().trim().min(4).max(20),
  durationMinutes: z.coerce.number().int().min(1).max(1440),
  topicCovered: z.string().trim().min(1).max(200),
  keyTakeaways: z.string().trim().max(2000).default(''),
});

export const projectSchema = z.object({
  title: z.string().trim().min(1).max(180),
  summary: z.string().trim().max(300).default(''),
  description: z.string().trim().max(4000).default(''),
  status: z.enum(['Idea', 'Active', 'Testing', 'Completed', 'Archived']).default('Active'),
  technologies: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  githubUrl: safeUrlSchema.default(''),
  liveUrl: safeUrlSchema.default(''),
  startDate: z.string().trim().max(20).default(''),
  endDate: z.string().trim().max(20).default(''),
  testingNotes: z.string().trim().max(2000).default(''),
  challenges: z.string().trim().max(2000).default(''),
  outcomes: z.string().trim().max(2000).default(''),
  skillIds: z.array(z.string().uuid()).optional(),
});

export const projectMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(200),
  dueDate: z.string().trim().max(20).default(''),
  isCompleted: z.boolean().default(false),
});

export const projectUpdateSchema = z.object({
  updateDate: z.string().trim().min(4).max(20),
  title: z.string().trim().min(1).max(180),
  body: z.string().trim().max(3000).default(''),
  updateType: z.enum(['Progress', 'Milestone', 'Bugfix', 'Release', 'Challenge']).default('Progress'),
});

export const activitySchema = z.object({
  activityDate: z.string().trim().min(4).max(20),
  title: z.string().trim().min(1).max(200),
  category: z
    .enum([
      'Communication',
      'Full-Stack Development',
      'AI Engineering',
      'DSA',
      'Others',
      'Coding',
      'Study',
      'Learning',
      'Project',
      'Research',
      'Career',
      'Networking',
      'Reading',
      'Review',
      'Other',
    ])
    .default('Others'),
  durationMinutes: z.coerce.number().int().min(1).max(1440),
  estimatedMinutes: z.coerce.number().int().min(1).max(1440).nullable().optional(),
  status: z.enum(['Completed', 'In Progress', 'Incomplete']).default('Completed'),
  evidenceStatus: z
    .enum(['Not Attached', 'Pending Verification', 'Verified', 'Needs Review', 'Self-Reported'])
    .default('Self-Reported'),
  isSelfReported: z.boolean().default(true),
  learningNotes: z.string().trim().max(2500).default(''),
  accomplishments: z.string().trim().max(2500).default(''),
  challenges: z.string().trim().max(2500).default(''),
  nextActions: z.string().trim().max(2500).default(''),
  clientDraftId: z.string().trim().max(120).nullable().optional(),
  baseUpdatedAt: z.string().trim().max(60).nullable().optional(),
});

export const achievementSchema = z.object({
  title: z.string().trim().min(1).max(200),
  type: z
    .enum(['Certificate', 'Hackathon', 'Award', 'Workshop', 'Event', 'Recognition', 'Publication'])
    .default('Certificate'),
  issuer: z.string().trim().max(160).default(''),
  achievedDate: z.string().trim().min(4).max(20),
  description: z.string().trim().max(2500).default(''),
  credentialId: z.string().trim().max(120).default(''),
  evidenceUrl: safeUrlSchema.default(''),
  evidenceStatus: z
    .enum(['Not Attached', 'Pending Verification', 'Verified', 'Needs Review'])
    .optional(),
  baseUpdatedAt: z.string().trim().max(60).nullable().optional(),
});

export const opportunitySchema = z.object({
  company: z.string().trim().min(1).max(160),
  roleTitle: z.string().trim().min(1).max(180),
  type: z.enum(['Internship', 'Full-Time', 'Contract', 'Fellowship', 'Research']).default('Internship'),
  location: z.string().trim().max(160).default(''),
  workMode: z.enum(['Remote', 'Hybrid', 'On-Site']).default('Remote'),
  eligibility: z.string().trim().max(500).default(''),
  compensation: z.string().trim().max(120).default(''),
  sourceUrl: safeUrlSchema.default(''),
  deadline: z.string().trim().max(20).default(''),
  status: z.enum(['Saved', 'Preparing', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn']).default('Saved'),
  notes: z.string().trim().max(2500).default(''),
});

export const applicationSchema = z.object({
  opportunityId: z.string().uuid(),
  appliedDate: z.string().trim().min(4).max(20),
  currentStage: z
    .enum(['Submitted', 'Screening', 'Technical', 'System Design', 'HR', 'Final', 'Offer', 'Rejected'])
    .default('Submitted'),
  resumeVersionId: z.string().uuid().nullable().optional(),
  interviewDate: z.string().trim().max(20).default(''),
  outcomeNotes: z.string().trim().max(2000).default(''),
});

export const communicationSessionSchema = z.object({
  sessionDate: z.string().trim().min(4).max(20),
  type: z
    .enum(['English Speaking', 'GD', 'JAM', 'Seminar', 'Presentation', 'Mock Interview', 'Storytelling'])
    .default('English Speaking'),
  topic: z.string().trim().min(1).max(200),
  durationMinutes: z.coerce.number().int().min(1).max(600),
  confidenceRating: z.coerce.number().int().min(1).max(5).default(3),
  clarityNotes: z.string().trim().max(2000).default(''),
  feedback: z.string().trim().max(2000).default(''),
  nextFocus: z.string().trim().max(1000).default(''),
});

export const contactSchema = z.object({
  fullName: z.string().trim().min(1).max(160),
  roleTitle: z.string().trim().max(160).default(''),
  organization: z.string().trim().max(160).default(''),
  relationship: z.enum(['Mentor', 'Peer', 'Recruiter', 'Alumni', 'Collaborator', 'Industry Lead']).default('Mentor'),
  email: z.string().trim().email().or(z.literal('')).default(''),
  linkedinUrl: safeUrlSchema.default(''),
  metContext: z.string().trim().max(500).default(''),
  followUpDate: z.string().trim().max(20).default(''),
  notes: z.string().trim().max(2000).default(''),
});

export const outreachSchema = z.object({
  outreachDate: z.string().trim().min(4).max(20),
  channel: z.enum(['Email', 'LinkedIn', 'Call', 'In-Person', 'Message']).default('LinkedIn'),
  subject: z.string().trim().min(1).max(200),
  summary: z.string().trim().max(2000).default(''),
  responseStatus: z.enum(['Sent', 'Replied', 'Scheduled', 'Follow-Up Needed', 'Closed']).default('Sent'),
  nextActionDate: z.string().trim().max(20).default(''),
});

export const knowledgeItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  itemType: z.enum(['Note', 'PDF Reference', 'Article', 'Video', 'Book', 'Template', 'Cheat Sheet']).default('Note'),
  content: z.string().trim().max(20000).default(''),
  sourceUrl: safeUrlSchema.default(''),
  fileName: z.string().trim().max(240).default(''),
  fileMimeType: z.string().trim().max(120).default(''),
  fileSizeBytes: z.coerce.number().int().min(0).max(500_000_000).default(0),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  isPinned: z.boolean().default(false),
});

export const resumeVersionSchema = z.object({
  versionLabel: z.string().trim().min(1).max(120),
  targetRole: z.string().trim().max(160).default(''),
  summary: z.string().trim().max(3000).default(''),
  sectionsJson: z.record(z.string(), z.unknown()).default({}),
  isPrimary: z.boolean().default(false),
});

export const evidenceItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  entityType: z
    .enum(['activity', 'skill', 'project', 'goal', 'achievement', 'learning', 'check_in', 'general'])
    .default('general'),
  entityId: z.string().uuid().nullable().optional(),
  evidenceType: z
    .enum([
      'GitHub Link',
      'Commit',
      'PR',
      'Screenshot',
      'Screen Recording',
      'Certificate',
      'Document',
      'PDF',
      'Project URL',
      'Assessment',
      'Learning Notes',
      'Reflection',
    ])
    .default('Project URL'),
  status: z
    .enum(['Not Attached', 'Pending Verification', 'Verified', 'Needs Review'])
    .default('Pending Verification'),
  isSelfReported: z.boolean().default(false),
  evidenceUrl: safeUrlSchema.default(''),
  fileName: z.string().trim().max(240).default(''),
  notes: z.string().trim().max(2000).default(''),
  capturedDate: z.string().trim().min(4).max(20),
  baseUpdatedAt: z.string().trim().max(60).nullable().optional(),
});

export const aiAssistSchema = z.object({
  mode: z.enum(['progress_summary', 'skill_gap', 'project_docs', 'resume_bullets', 'jd_compare', 'career_coach']),
  targetRole: z.string().trim().max(160).optional(),
  projectId: z.string().uuid().optional(),
  jobDescription: z.string().trim().max(12000).optional(),
  question: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(4000).optional(),
  engine: z.enum(['offline', 'auto', 'cloud']).optional(),
});

export const ALLOWED_UPLOAD_MIMES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
] as const;

export const fileUploadSchema = z.object({
  entityType: z
    .enum(['achievement', 'knowledge', 'skill', 'project', 'resume', 'profile', 'evidence', 'activity', 'goal', 'check_in', 'curriculum', 'general'])
    .default('general'),
  entityId: z.string().uuid().nullable().optional(),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(ALLOWED_UPLOAD_MIMES),
  dataBase64: z.string().min(1).max(7_200_000),
  clientMutationId: z.string().trim().max(120).optional(),
});

export const reminderPreferencesSchema = z.object({
  enabled: z.boolean().optional(),
  paused: z.boolean().optional(),
  intervalMinutes: z.coerce.number().int().min(15).max(240).optional(),
  activeStartHour: z.coerce.number().int().min(0).max(23).optional(),
  activeEndHour: z.coerce.number().int().min(1).max(24).optional(),
  quietStartHour: z.coerce.number().int().min(0).max(23).optional(),
  quietEndHour: z.coerce.number().int().min(0).max(23).optional(),
  timezone: z.string().trim().min(2).max(80).optional(),
  dailyReviewEnabled: z.boolean().optional(),
  dailyReviewTime: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/, 'Use HH:MM format')
    .optional(),
  followUpMinutes: z.coerce.number().int().min(0).max(120).optional(),
  dailyPlanEnabled: z.boolean().optional(),
  dailyPlanTime: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/, 'Use HH:MM format')
    .optional(),
});

export const ACCOUNTABILITY_STATUS_VALUES = [
  'Awaiting response',
  'Evidence required',
  'Evidence submitted',
  'Under review',
  'Verified',
  'Needs correction',
  'Snoozed',
  'On hold',
] as const;

export const CHECK_IN_EVIDENCE_TYPE_VALUES = [
  '',
  'GitHub Link',
  'Commit',
  'PR',
  'Screenshot',
  'Screen Recording',
  'Project URL',
  'Document',
  'PDF',
  'Certificate',
  'Assessment',
  'Learning Notes',
  'Reflection',
] as const;

export const CHECK_IN_CATEGORY_VALUES = [
  'Communication',
  'Full-Stack Development',
  'AI Engineering',
  'DSA',
  'Others',
  'Learning',
  'Coding',
  'Projects',
  'Research',
  'Other',
] as const;

export const hourlyCheckInSchema = z.object({
  checkInDate: z.string().trim().min(4).max(20),
  windowStart: z.string().trim().min(1).max(40),
  windowEnd: z.string().trim().min(1).max(40),
  status: z.enum(['completed', 'snoozed', 'skipped', 'hold', 'awaiting']).default('completed'),
  accountabilityStatus: z.enum(ACCOUNTABILITY_STATUS_VALUES).optional(),
  category: z.enum(CHECK_IN_CATEGORY_VALUES).default('Others'),
  summary: z.string().trim().max(2000).default(''),
  activityPerformed: z.string().trim().max(500).default(''),
  workCompleted: z.string().trim().max(2500).default(''),
  actualMinutes: z.coerce.number().int().min(0).max(240).default(0),
  estimatedMinutes: z.coerce.number().int().min(0).max(240).nullable().optional(),
  linkedSkillId: z.string().uuid().nullable().optional(),
  linkedProjectId: z.string().uuid().nullable().optional(),
  linkedGoalId: z.string().uuid().nullable().optional(),
  linkedTrackSlug: z.string().trim().max(80).nullable().optional(),
  linkedTopicSlug: z.string().trim().max(160).nullable().optional(),
  evidenceType: z.enum(CHECK_IN_EVIDENCE_TYPE_VALUES).default(''),
  evidenceUrl: safeUrlSchema.default(''),
  evidenceId: z.string().uuid().nullable().optional(),
  noEvidenceReason: z.string().trim().max(1000).default(''),
  completionStatus: z
    .enum(['Planned', 'In Progress', 'Completed', 'Blocked', 'Not Started'])
    .default('Completed'),
  snoozeMinutes: z.coerce.number().int().min(1).max(240).optional(),
  holdReason: z.string().trim().max(1000).default(''),
  rescheduledFor: z.string().trim().max(60).nullable().optional(),
  isSelfReported: z.boolean().default(true),
  snoozedUntil: z.string().trim().max(60).nullable().optional(),
  clientMutationId: z.string().trim().max(120).nullable().optional(),
  alsoLogActivity: z.boolean().optional(),
  baseUpdatedAt: z.string().trim().max(60).nullable().optional(),
});

export const hourlyCheckInUpdateSchema = z.object({
  action: z
    .enum(['submit_report', 'submit_evidence', 'snooze', 'hold', 'mark_under_review', 'verify', 'needs_correction', 'resume'])
    .optional(),
  accountabilityStatus: z.enum(ACCOUNTABILITY_STATUS_VALUES).optional(),
  category: z.enum(CHECK_IN_CATEGORY_VALUES).optional(),
  summary: z.string().trim().max(2000).optional(),
  activityPerformed: z.string().trim().max(500).optional(),
  workCompleted: z.string().trim().max(2500).optional(),
  actualMinutes: z.coerce.number().int().min(0).max(240).optional(),
  estimatedMinutes: z.coerce.number().int().min(0).max(240).nullable().optional(),
  linkedSkillId: z.string().uuid().nullable().optional(),
  linkedProjectId: z.string().uuid().nullable().optional(),
  linkedGoalId: z.string().uuid().nullable().optional(),
  linkedTrackSlug: z.string().trim().max(80).nullable().optional(),
  linkedTopicSlug: z.string().trim().max(160).nullable().optional(),
  evidenceType: z.enum(CHECK_IN_EVIDENCE_TYPE_VALUES).optional(),
  evidenceUrl: safeUrlSchema.optional(),
  evidenceId: z.string().uuid().nullable().optional(),
  noEvidenceReason: z.string().trim().max(1000).optional(),
  completionStatus: z
    .enum(['Planned', 'In Progress', 'Completed', 'Blocked', 'Not Started'])
    .optional(),
  snoozeMinutes: z.coerce.number().int().min(1).max(240).optional(),
  holdReason: z.string().trim().max(1000).optional(),
  rescheduledFor: z.string().trim().max(60).nullable().optional(),
  snoozedUntil: z.string().trim().max(60).nullable().optional(),
  note: z.string().trim().max(1000).optional(),
  isSelfReported: z.boolean().optional(),
  alsoLogActivity: z.boolean().optional(),
  baseUpdatedAt: z.string().trim().max(60).nullable().optional(),
});

export const dailyReviewSchema = z.object({
  reviewDate: z.string().trim().min(4).max(20),
  learnedText: z.string().trim().max(5000).default(''),
  builtText: z.string().trim().max(5000).default(''),
  completedText: z.string().trim().max(5000).default(''),
  struggledText: z.string().trim().max(5000).default(''),
  nextPlanText: z.string().trim().max(5000).default(''),
  reportMarkdown: z.string().trim().max(20000).default(''),
  status: z.enum(['draft', 'finalized']).optional(),
});

export const accountabilityReportSchema = z.object({
  periodType: z.enum(['weekly', 'monthly']),
  periodKey: z.string().trim().min(6).max(20),
  rangeStart: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  rangeEnd: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  reflectionWins: z.string().trim().max(5000).default(''),
  reflectionGaps: z.string().trim().max(5000).default(''),
  nextFocus: z.string().trim().max(5000).default(''),
  reportMarkdown: z.string().trim().max(40000).default(''),
  snapshotJson: z.record(z.string(), z.unknown()).default({}),
  clientMutationId: z.string().trim().min(4).max(120).optional(),
});

export const syncBatchMutationSchema = z.object({
  mutations: z
    .array(
      z.object({
        clientMutationId: z.string().trim().min(4).max(120),
        entityType: z.enum([
          'activity',
          'learning',
          'learning_session',
          'project',
          'goal',
          'achievement',
          'skill',
          'communication',
          'contact',
          'opportunity',
          'knowledge',
          'resume',
          'evidence',
          'check_in',
          'daily_review',
          'accountability_report',
        ]),
        method: z.enum(['POST', 'PATCH', 'DELETE']),
        entityId: z.string().uuid().nullable().optional(),
        baseUpdatedAt: z.string().trim().max(60).nullable().optional(),
        payload: z.record(z.string(), z.unknown()).default({}),
      }),
    )
    .max(50),
});

export const githubSyncConfigSchema = z.object({
  repository: z
    .string()
    .trim()
    .max(300)
    .default(''),
  branch: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[A-Za-z0-9._/-]+$/, 'Branch contains invalid characters.')
    .default('main'),
  autoSyncEnabled: z.boolean().default(true),
  pollIntervalMinutes: z.coerce.number().int().min(1).max(60).default(5),
  accessToken: z.string().trim().max(300).optional(),
  clearAccessToken: z.boolean().optional(),
});

