import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const profiles = pgTable('profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  fullName: text('full_name').default('').notNull(),
  headline: text('headline').default('').notNull(),
  bio: text('bio').default('').notNull(),
  location: text('location').default('').notNull(),
  targetRole: text('target_role').default('').notNull(),
  targetIndustry: text('target_industry').default('').notNull(),
  phone: text('phone').default('').notNull(),
  websiteUrl: text('website_url').default('').notNull(),
  githubUrl: text('github_url').default('').notNull(),
  linkedinUrl: text('linkedin_url').default('').notNull(),
  portfolioUrl: text('portfolio_url').default('').notNull(),
  weeklyStudyGoalHours: integer('weekly_study_goal_hours').default(10).notNull(),
  themePreference: text('theme_preference').default('dark').notNull(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const education = pgTable(
  'education',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    institution: text('institution').notNull(),
    degree: text('degree').notNull(),
    fieldOfStudy: text('field_of_study').default('').notNull(),
    startDate: text('start_date').default('').notNull(),
    endDate: text('end_date').default('').notNull(),
    grade: text('grade').default('').notNull(),
    highlights: text('highlights').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('education_user_idx').on(t.userId)],
);

export const careerGoals = pgTable(
  'career_goals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').default('').notNull(),
    category: text('category').default('Career').notNull(),
    priority: text('priority').default('Medium').notNull(),
    targetDate: text('target_date').default('').notNull(),
    status: text('status').default('Active').notNull(),
    progressPct: integer('progress_pct').default(0).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('career_goals_user_idx').on(t.userId)],
);

export const goalMilestones = pgTable(
  'goal_milestones',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    goalId: uuid('goal_id')
      .notNull()
      .references(() => careerGoals.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    dueDate: text('due_date').default('').notNull(),
    isCompleted: boolean('is_completed').default(false).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('goal_milestones_goal_idx').on(t.goalId)],
);

export const skills = pgTable(
  'skills',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').default('Technical').notNull(),
    stage: text('stage').default('Foundations').notNull(),
    targetStage: text('target_stage').default('Proficient').notNull(),
    yearsPractice: integer('years_practice').default(0).notNull(),
    summary: text('summary').default('').notNull(),
    lastPracticedAt: text('last_practiced_at').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('skills_user_idx').on(t.userId)],
);

export const skillAssessments = pgTable(
  'skill_assessments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    assessedDate: text('assessed_date').notNull(),
    stage: text('stage').notNull(),
    score: integer('score').default(0).notNull(),
    assessorType: text('assessor_type').default('Self').notNull(),
    notes: text('notes').default('').notNull(),
    evidenceUrl: text('evidence_url').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('skill_assessments_skill_idx').on(t.skillId)],
);

export const learningRecords = pgTable(
  'learning_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    provider: text('provider').default('').notNull(),
    category: text('category').default('Course').notNull(),
    resourceUrl: text('resource_url').default('').notNull(),
    status: text('status').default('In Progress').notNull(),
    targetCompletionDate: text('target_completion_date').default('').notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('learning_records_user_idx').on(t.userId)],
);

export const learningSessions = pgTable(
  'learning_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    learningRecordId: uuid('learning_record_id').references(() => learningRecords.id, {
      onDelete: 'set null',
    }),
    sessionDate: text('session_date').notNull(),
    durationMinutes: integer('duration_minutes').default(30).notNull(),
    topicCovered: text('topic_covered').notNull(),
    keyTakeaways: text('key_takeaways').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('learning_sessions_user_date_idx').on(t.userId, t.sessionDate)],
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    summary: text('summary').default('').notNull(),
    description: text('description').default('').notNull(),
    status: text('status').default('Active').notNull(),
    technologies: text('technologies').array().default([]).notNull(),
    githubUrl: text('github_url').default('').notNull(),
    liveUrl: text('live_url').default('').notNull(),
    startDate: text('start_date').default('').notNull(),
    endDate: text('end_date').default('').notNull(),
    testingNotes: text('testing_notes').default('').notNull(),
    challenges: text('challenges').default('').notNull(),
    outcomes: text('outcomes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('projects_user_idx').on(t.userId)],
);

export const projectMilestones = pgTable(
  'project_milestones',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    dueDate: text('due_date').default('').notNull(),
    isCompleted: boolean('is_completed').default(false).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('project_milestones_project_idx').on(t.projectId)],
);

export const projectUpdates = pgTable(
  'project_updates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    updateDate: text('update_date').notNull(),
    title: text('title').notNull(),
    body: text('body').default('').notNull(),
    updateType: text('update_type').default('Progress').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('project_updates_project_idx').on(t.projectId)],
);

export const projectSkills = pgTable(
  'project_skills',
  {
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.skillId] })],
);

export const learningSkills = pgTable(
  'learning_skills',
  {
    learningRecordId: uuid('learning_record_id')
      .notNull()
      .references(() => learningRecords.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.learningRecordId, t.skillId] })],
);

export const activities = pgTable(
  'activities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    activityDate: text('activity_date').notNull(),
    title: text('title').notNull(),
    category: text('category').default('Study').notNull(),
    durationMinutes: integer('duration_minutes').default(30).notNull(),
    estimatedMinutes: integer('estimated_minutes'),
    status: text('status').default('Completed').notNull(),
    evidenceStatus: text('evidence_status').default('Self-Reported').notNull(),
    isSelfReported: boolean('is_self_reported').default(true).notNull(),
    learningNotes: text('learning_notes').default('').notNull(),
    accomplishments: text('accomplishments').default('').notNull(),
    challenges: text('challenges').default('').notNull(),
    nextActions: text('next_actions').default('').notNull(),
    clientDraftId: text('client_draft_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('activities_user_date_idx').on(t.userId, t.activityDate)],
);

export const achievements = pgTable(
  'achievements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    type: text('type').default('Certificate').notNull(),
    issuer: text('issuer').default('').notNull(),
    achievedDate: text('achieved_date').notNull(),
    description: text('description').default('').notNull(),
    credentialId: text('credential_id').default('').notNull(),
    evidenceUrl: text('evidence_url').default('').notNull(),
    evidenceStatus: text('evidence_status').default('Not Attached').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('achievements_user_date_idx').on(t.userId, t.achievedDate)],
);

export const opportunities = pgTable(
  'opportunities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    company: text('company').notNull(),
    roleTitle: text('role_title').notNull(),
    type: text('type').default('Internship').notNull(),
    location: text('location').default('').notNull(),
    workMode: text('work_mode').default('Remote').notNull(),
    eligibility: text('eligibility').default('').notNull(),
    compensation: text('compensation').default('').notNull(),
    sourceUrl: text('source_url').default('').notNull(),
    deadline: text('deadline').default('').notNull(),
    status: text('status').default('Saved').notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('opportunities_user_idx').on(t.userId)],
);

export const applications = pgTable(
  'applications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    opportunityId: uuid('opportunity_id')
      .notNull()
      .references(() => opportunities.id, { onDelete: 'cascade' }),
    appliedDate: text('applied_date').notNull(),
    currentStage: text('current_stage').default('Submitted').notNull(),
    resumeVersionId: uuid('resume_version_id'),
    interviewDate: text('interview_date').default('').notNull(),
    outcomeNotes: text('outcome_notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('applications_user_idx').on(t.userId)],
);

export const communicationSessions = pgTable(
  'communication_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionDate: text('session_date').notNull(),
    type: text('type').default('English Speaking').notNull(),
    topic: text('topic').notNull(),
    durationMinutes: integer('duration_minutes').default(20).notNull(),
    confidenceRating: integer('confidence_rating').default(3).notNull(),
    clarityNotes: text('clarity_notes').default('').notNull(),
    feedback: text('feedback').default('').notNull(),
    nextFocus: text('next_focus').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('comm_sessions_user_date_idx').on(t.userId, t.sessionDate)],
);

export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fullName: text('full_name').notNull(),
    roleTitle: text('role_title').default('').notNull(),
    organization: text('organization').default('').notNull(),
    relationship: text('relationship').default('Mentor').notNull(),
    email: text('email').default('').notNull(),
    linkedinUrl: text('linkedin_url').default('').notNull(),
    metContext: text('met_context').default('').notNull(),
    followUpDate: text('follow_up_date').default('').notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('contacts_user_idx').on(t.userId)],
);

export const outreachRecords = pgTable(
  'outreach_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    outreachDate: text('outreach_date').notNull(),
    channel: text('channel').default('LinkedIn').notNull(),
    subject: text('subject').notNull(),
    summary: text('summary').default('').notNull(),
    responseStatus: text('response_status').default('Sent').notNull(),
    nextActionDate: text('next_action_date').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('outreach_contact_idx').on(t.contactId)],
);

export const knowledgeItems = pgTable(
  'knowledge_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    itemType: text('item_type').default('Note').notNull(),
    content: text('content').default('').notNull(),
    sourceUrl: text('source_url').default('').notNull(),
    fileName: text('file_name').default('').notNull(),
    fileMimeType: text('file_mime_type').default('').notNull(),
    fileSizeBytes: integer('file_size_bytes').default(0).notNull(),
    tags: text('tags').array().default([]).notNull(),
    isPinned: boolean('is_pinned').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('knowledge_user_idx').on(t.userId)],
);

export const resumeVersions = pgTable(
  'resume_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    versionLabel: text('version_label').notNull(),
    targetRole: text('target_role').default('').notNull(),
    summary: text('summary').default('').notNull(),
    sectionsJson: jsonb('sections_json').default({}).notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('resumes_user_idx').on(t.userId)],
);

export const evidenceItems = pgTable(
  'evidence_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id'),
    evidenceType: text('evidence_type').default('Project URL').notNull(),
    status: text('status').default('Pending Verification').notNull(),
    isSelfReported: boolean('is_self_reported').default(false).notNull(),
    evidenceUrl: text('evidence_url').default('').notNull(),
    fileName: text('file_name').default('').notNull(),
    notes: text('notes').default('').notNull(),
    historyJson: jsonb('history_json').default([]).notNull(),
    capturedDate: text('captured_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('evidence_user_idx').on(t.userId)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').default('').notNull(),
    details: jsonb('details').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('audit_logs_user_idx').on(t.userId)],
);

export const aiGenerations = pgTable(
  'ai_generations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mode: text('mode').notNull(),
    promptSummary: text('prompt_summary').default('').notNull(),
    outputText: text('output_text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('ai_generations_user_idx').on(t.userId)],
);

export const uploadedFiles = pgTable(
  'uploaded_files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id'),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    dataBase64: text('data_base64').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('uploaded_files_user_idx').on(t.userId),
    index('uploaded_files_entity_idx').on(t.userId, t.entityType, t.entityId),
  ],
);

export const reminderPreferences = pgTable('reminder_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').default(true).notNull(),
  paused: boolean('paused').default(false).notNull(),
  intervalMinutes: integer('interval_minutes').default(60).notNull(),
  activeStartHour: integer('active_start_hour').default(8).notNull(),
  activeEndHour: integer('active_end_hour').default(22).notNull(),
  quietStartHour: integer('quiet_start_hour').default(22).notNull(),
  quietEndHour: integer('quiet_end_hour').default(8).notNull(),
  timezone: text('timezone').default('Asia/Kolkata').notNull(),
  dailyReviewEnabled: boolean('daily_review_enabled').default(true).notNull(),
  dailyReviewTime: text('daily_review_time').default('21:30').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const hourlyCheckIns = pgTable(
  'hourly_check_ins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    checkInDate: text('check_in_date').notNull(),
    windowStart: text('window_start').notNull(),
    windowEnd: text('window_end').notNull(),
    status: text('status').default('completed').notNull(),
    accountabilityStatus: text('accountability_status').default('Awaiting response').notNull(),
    category: text('category').default('Learning').notNull(),
    summary: text('summary').default('').notNull(),
    activityPerformed: text('activity_performed').default('').notNull(),
    workCompleted: text('work_completed').default('').notNull(),
    actualMinutes: integer('actual_minutes').default(0).notNull(),
    estimatedMinutes: integer('estimated_minutes'),
    linkedSkillId: uuid('linked_skill_id').references(() => skills.id, { onDelete: 'set null' }),
    linkedProjectId: uuid('linked_project_id').references(() => projects.id, { onDelete: 'set null' }),
    linkedGoalId: uuid('linked_goal_id').references(() => careerGoals.id, { onDelete: 'set null' }),
    evidenceType: text('evidence_type').default('').notNull(),
    evidenceUrl: text('evidence_url').default('').notNull(),
    evidenceId: uuid('evidence_id').references(() => evidenceItems.id, { onDelete: 'set null' }),
    noEvidenceReason: text('no_evidence_reason').default('').notNull(),
    completionStatus: text('completion_status').default('Planned').notNull(),
    snoozeCount: integer('snooze_count').default(0).notNull(),
    holdReason: text('hold_reason').default('').notNull(),
    rescheduledFor: text('rescheduled_for'),
    historyJson: jsonb('history_json').default([]).notNull(),
    isSelfReported: boolean('is_self_reported').default(true).notNull(),
    snoozedUntil: text('snoozed_until'),
    clientMutationId: text('client_mutation_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('hourly_check_ins_user_date_idx').on(t.userId, t.checkInDate),
    index('hourly_check_ins_user_status_idx').on(t.userId, t.accountabilityStatus),
  ],
);

export const dailyReviews = pgTable(
  'daily_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reviewDate: text('review_date').notNull(),
    learnedText: text('learned_text').default('').notNull(),
    builtText: text('built_text').default('').notNull(),
    completedText: text('completed_text').default('').notNull(),
    struggledText: text('struggled_text').default('').notNull(),
    nextPlanText: text('next_plan_text').default('').notNull(),
    reportMarkdown: text('report_markdown').default('').notNull(),
    status: text('status').default('draft').notNull(),
    snapshotJson: jsonb('snapshot_json').default({}).notNull(),
    finalizedAt: timestamp('finalized_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('daily_reviews_user_date_uq').on(t.userId, t.reviewDate),
    index('daily_reviews_user_idx').on(t.userId),
  ],
);

export const syncMutations = pgTable(
  'sync_mutations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientMutationId: text('client_mutation_id').notNull().unique(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').default('').notNull(),
    method: text('method').notNull(),
    responseStatus: integer('response_status').default(200).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('sync_mutations_user_idx').on(t.userId)],
);

export const accountabilityReports = pgTable(
  'accountability_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    periodType: text('period_type').notNull(), // 'weekly' | 'monthly'
    periodKey: text('period_key').notNull(), // e.g. '2026-W52' or '2026-12'
    rangeStart: text('range_start').notNull(),
    rangeEnd: text('range_end').notNull(),
    reflectionWins: text('reflection_wins').default('').notNull(),
    reflectionGaps: text('reflection_gaps').default('').notNull(),
    nextFocus: text('next_focus').default('').notNull(),
    reportMarkdown: text('report_markdown').default('').notNull(),
    snapshotJson: jsonb('snapshot_json').default({}).notNull(),
    clientMutationId: text('client_mutation_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('accountability_reports_user_period_uq').on(t.userId, t.periodType, t.periodKey),
    index('accountability_reports_user_idx').on(t.userId),
  ],
);
