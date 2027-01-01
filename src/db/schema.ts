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
  goalSeedVersion: integer('goal_seed_version').default(0).notNull(),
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
    goalKey: text('goal_key').default('').notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('career_goals_user_idx').on(t.userId),
    index('career_goals_user_key_idx').on(t.userId, t.goalKey),
  ],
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
  (t) => [
    index('activities_user_date_idx').on(t.userId, t.activityDate),
    index('activities_user_source_date_idx').on(t.userId, t.isSelfReported, t.activityDate),
    uniqueIndex('activities_user_draft_uq').on(t.userId, t.clientDraftId),
  ],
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
  followUpMinutes: integer('follow_up_minutes').default(15).notNull(),
  dailyPlanEnabled: boolean('daily_plan_enabled').default(true).notNull(),
  dailyPlanTime: text('daily_plan_time').default('08:30').notNull(),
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
    linkedTrackSlug: text('linked_track_slug').default('').notNull(),
    linkedTopicSlug: text('linked_topic_slug').default('').notNull(),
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

export const curriculumRecords = pgTable(
  'curriculum_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    parentId: text('parent_id').notNull(),
    nodeType: text('node_type').default('topic').notNull(),
    studiedLessonIds: jsonb('studied_lesson_ids').default([]).notNull(),
    practiceCompletedIds: jsonb('practice_completed_ids').default([]).notNull(),
    completedCriteriaIds: jsonb('completed_criteria_ids').default([]).notNull(),
    assessmentScore: integer('assessment_score'),
    latestAssessmentScore: integer('latest_assessment_score'),
    attemptHistory: jsonb('attempt_history').default([]).notNull(),
    evidenceAttachments: jsonb('evidence_attachments').default([]).notNull(),
    revisionStatus: text('revision_status').default('None').notNull(),
    revisionNote: text('revision_note').default('').notNull(),
    estimatedMinutes: integer('estimated_minutes').default(60).notNull(),
    actualMinutes: integer('actual_minutes').default(0).notNull(),
    lastStudiedAt: timestamp('last_studied_at', { withTimezone: true }),
    resumeCheckpoint: text('resume_checkpoint').default('').notNull(),
    nextAction: text('next_action').default('').notNull(),
    customResources: jsonb('custom_resources').default([]).notNull(),
    sortOrder: integer('sort_order'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('curriculum_records_user_node_uq').on(t.userId, t.nodeId),
    index('curriculum_records_user_idx').on(t.userId),
    index('curriculum_records_parent_idx').on(t.userId, t.parentId),
  ],
);

export const curriculumCustomNodes = pgTable(
  'curriculum_custom_nodes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    parentId: text('parent_id').notNull(),
    nodeType: text('node_type').default('topic').notNull(),
    domainId: text('domain_id').default('python_programming').notNull(),
    title: text('title').notNull(),
    objective: text('objective').default('').notNull(),
    prerequisiteIds: jsonb('prerequisite_ids').default([]).notNull(),
    resources: jsonb('resources').default([]).notNull(),
    lessons: jsonb('lessons').default([]).notNull(),
    practiceExercises: jsonb('practice_exercises').default([]).notNull(),
    assessmentQuestions: jsonb('assessment_questions').default([]).notNull(),
    projectJson: jsonb('project_json'),
    evidenceChecklist: jsonb('evidence_checklist').default([]).notNull(),
    completionCriteria: jsonb('completion_criteria').default([]).notNull(),
    estimatedMinutes: integer('estimated_minutes').default(60).notNull(),
    sortOrder: integer('sort_order').default(999).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('curriculum_custom_nodes_user_node_uq').on(t.userId, t.nodeId),
    index('curriculum_custom_nodes_user_idx').on(t.userId),
  ],
);

export const curriculumMeta = pgTable('curriculum_meta', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  lastActiveNodeId: text('last_active_node_id'),
  lastActiveCheckpoint: text('last_active_checkpoint').default('').notNull(),
  orderOverrides: jsonb('order_overrides').default({}).notNull(),
  dailyAvailableMinutes: integer('daily_available_minutes').default(90).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const curriculumVersions = pgTable(
  'curriculum_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').default(1).notNull(),
    label: text('label').notNull(),
    reason: text('reason').default('').notNull(),
    summary: text('summary').default('').notNull(),
    masteredCount: integer('mastered_count').default(0).notNull(),
    studiedCount: integer('studied_count').default(0).notNull(),
    customNodesCount: integer('custom_nodes_count').default(0).notNull(),
    snapshotJson: jsonb('snapshot_json').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('curriculum_versions_user_idx').on(t.userId)],
);

// ── Stage-Wise 5-Track LMS Relational Schema ───────────────────────────

export const careerTracks = pgTable(
  'career_tracks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    shortTitle: text('short_title').notNull(),
    description: text('description').default('').notNull(),
    levelLabel: text('level_label').default('Beginner to Production').notNull(),
    sortOrder: integer('sort_order').default(1).notNull(),
    isPermanent: boolean('is_permanent').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('career_tracks_sort_idx').on(t.sortOrder)],
);

export const careerStages = pgTable(
  'career_stages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trackId: uuid('track_id')
      .notNull()
      .references(() => careerTracks.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull().unique(),
    stageNumber: integer('stage_number').notNull(),
    levelLabel: text('level_label').default('Foundation').notNull(),
    title: text('title').notNull(),
    summary: text('summary').default('').notNull(),
    sortOrder: integer('sort_order').default(1).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('career_stages_track_idx').on(t.trackId, t.sortOrder)],
);

export const curriculumModules = pgTable(
  'curriculum_modules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trackId: uuid('track_id')
      .notNull()
      .references(() => careerTracks.id, { onDelete: 'cascade' }),
    stageId: uuid('stage_id')
      .notNull()
      .references(() => careerStages.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull().unique(),
    code: text('code').notNull(),
    title: text('title').notNull(),
    summary: text('summary').default('').notNull(),
    sortOrder: integer('sort_order').default(1).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('curriculum_modules_stage_idx').on(t.stageId, t.sortOrder)],
);

export const curriculumTopics = pgTable(
  'curriculum_topics',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trackId: uuid('track_id')
      .notNull()
      .references(() => careerTracks.id, { onDelete: 'cascade' }),
    stageId: uuid('stage_id')
      .notNull()
      .references(() => careerStages.id, { onDelete: 'cascade' }),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => curriculumModules.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull().unique(),
    code: text('code').notNull(),
    title: text('title').notNull(),
    description: text('description').default('').notNull(),
    difficulty: text('difficulty').default('Foundation').notNull(),
    objectivesJson: jsonb('objectives_json').default([]).notNull(),
    prerequisitesJson: jsonb('prerequisites_json').default([]).notNull(),
    conceptExplanation: text('concept_explanation').default('').notNull(),
    syntaxExamplesJson: jsonb('syntax_examples_json').default([]).notNull(),
    algorithmPseudocode: text('algorithm_pseudocode').default('').notNull(),
    cppCode: text('cpp_code').default('').notNull(),
    dryRun: text('dry_run').default('').notNull(),
    timeComplexity: text('time_complexity').default('').notNull(),
    spaceComplexity: text('space_complexity').default('').notNull(),
    edgeCasesJson: jsonb('edge_cases_json').default([]).notNull(),
    practiceExercisesJson: jsonb('practice_exercises_json').default([]).notNull(),
    codingAssignmentsJson: jsonb('coding_assignments_json').default([]).notNull(),
    miniProjectJson: jsonb('mini_project_json'),
    completionCriteriaJson: jsonb('completion_criteria_json').default([]).notNull(),
    masteryCriteriaJson: jsonb('mastery_criteria_json').default([]).notNull(),
    resourcesJson: jsonb('resources_json').default([]).notNull(),
    commonMistakesJson: jsonb('common_mistakes_json').default([]).notNull(),
    revisionQuestionsJson: jsonb('revision_questions_json').default([]).notNull(),
    commSpecJson: jsonb('comm_spec_json'),
    estimatedMinutes: integer('estimated_minutes').default(120).notNull(),
    sortOrder: integer('sort_order').default(1).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('curriculum_topics_module_idx').on(t.moduleId, t.sortOrder),
    index('curriculum_topics_track_idx').on(t.trackId),
  ],
);

export const curriculumSubtopics = pgTable(
  'curriculum_subtopics',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    topicId: uuid('topic_id')
      .notNull()
      .references(() => curriculumTopics.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull().unique(),
    code: text('code').notNull(),
    title: text('title').notNull(),
    description: text('description').default('').notNull(),
    estimatedMinutes: integer('estimated_minutes').default(45).notNull(),
    sortOrder: integer('sort_order').default(1).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('curriculum_subtopics_topic_idx').on(t.topicId, t.sortOrder)],
);

export const lessons = pgTable(
  'lessons',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    topicId: uuid('topic_id')
      .notNull()
      .references(() => curriculumTopics.id, { onDelete: 'cascade' }),
    subtopicId: uuid('subtopic_id').references(() => curriculumSubtopics.id, { onDelete: 'set null' }),
    slug: text('slug').notNull().unique(),
    code: text('code').notNull(),
    title: text('title').notNull(),
    summary: text('summary').default('').notNull(),
    estimatedMinutes: integer('estimated_minutes').default(30).notNull(),
    sortOrder: integer('sort_order').default(1).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('lessons_topic_idx').on(t.topicId, t.sortOrder)],
);

export const learningCheckpoints = pgTable(
  'learning_checkpoints',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trackSlug: text('track_slug').notNull(),
    stageSlug: text('stage_slug').notNull(),
    moduleSlug: text('module_slug').notNull(),
    topicSlug: text('topic_slug').notNull(),
    subtopicSlug: text('subtopic_slug').default('').notNull(),
    status: text('status').default('Not Started').notNull(),
    startDate: timestamp('start_date', { withTimezone: true }),
    lastStudiedAt: timestamp('last_studied_at', { withTimezone: true }),
    actualMinutes: integer('actual_minutes').default(0).notNull(),
    completedLessonSlugs: jsonb('completed_lesson_slugs').default([]).notNull(),
    completedSubtopicSlugs: jsonb('completed_subtopic_slugs').default([]).notNull(),
    completedExerciseKeys: jsonb('completed_exercise_keys').default([]).notNull(),
    completedCriteriaIndices: jsonb('completed_criteria_indices').default([]).notNull(),
    lastCompletedLessonSlug: text('last_completed_lesson_slug').default('').notNull(),
    lastExerciseKey: text('last_exercise_key').default('').notNull(),
    nextPendingTask: text('next_pending_task').default('').notNull(),
    currentCheckpoint: text('current_checkpoint').default('').notNull(),
    evidenceListJson: jsonb('evidence_list_json').default([]).notNull(),
    bestScorePct: integer('best_score_pct'),
    mistakeHistoryJson: jsonb('mistake_history_json').default([]).notNull(),
    fluencyRating: integer('fluency_rating'),
    grammarNotes: text('grammar_notes').default('').notNull(),
    vocabularyLearnedJson: jsonb('vocabulary_learned_json').default([]).notNull(),
    revisionStatus: text('revision_status').default('None').notNull(),
    clientMutationId: text('client_mutation_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('learning_checkpoints_user_topic_uq').on(t.userId, t.topicSlug),
    index('learning_checkpoints_user_track_idx').on(t.userId, t.trackSlug),
  ],
);

export const learningTasks = pgTable(
  'learning_tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trackSlug: text('track_slug').notNull(),
    stageSlug: text('stage_slug').default('').notNull(),
    topicSlug: text('topic_slug').default('').notNull(),
    title: text('title').notNull(),
    taskType: text('task_type').default('Learning').notNull(),
    status: text('status').default('Pending').notNull(),
    dueDate: text('due_date').default('').notNull(),
    estimatedMinutes: integer('estimated_minutes').default(30).notNull(),
    actualMinutes: integer('actual_minutes').default(0).notNull(),
    evidenceUrl: text('evidence_url').default('').notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('learning_tasks_user_idx').on(t.userId, t.status)],
);

export const exerciseAttempts = pgTable(
  'exercise_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trackSlug: text('track_slug').notNull(),
    topicSlug: text('topic_slug').notNull(),
    exerciseKey: text('exercise_key').notNull(),
    exerciseTitle: text('exercise_title').notNull(),
    attemptType: text('attempt_type').default('practice').notNull(),
    difficulty: text('difficulty').default('Medium').notNull(),
    language: text('language').default('cpp').notNull(),
    codeSubmission: text('code_submission').default('').notNull(),
    submissionUrl: text('submission_url').default('').notNull(),
    notes: text('notes').default('').notNull(),
    isCorrect: boolean('is_correct'),
    timeSpentMinutes: integer('time_spent_minutes').default(0).notNull(),
    mistakeSummary: text('mistake_summary').default('').notNull(),
    clientMutationId: text('client_mutation_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('exercise_attempts_user_topic_idx').on(t.userId, t.topicSlug),
    index('exercise_attempts_user_track_idx').on(t.userId, t.trackSlug),
  ],
);

export const assessments = pgTable(
  'assessments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    trackSlug: text('track_slug').notNull(),
    stageSlug: text('stage_slug').default('').notNull(),
    topicSlug: text('topic_slug').default('').notNull(),
    title: text('title').notNull(),
    assessmentType: text('assessment_type').default('concept_quiz').notNull(),
    difficulty: text('difficulty').default('Foundation').notNull(),
    passScorePct: integer('pass_score_pct').default(70).notNull(),
    questionsJson: jsonb('questions_json').default([]).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('assessments_topic_idx').on(t.topicSlug), index('assessments_track_idx').on(t.trackSlug)],
);

export const assessmentAttempts = pgTable(
  'assessment_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    assessmentSlug: text('assessment_slug').notNull(),
    assessmentType: text('assessment_type').default('topic_assessment').notNull(),
    trackSlug: text('track_slug').notNull(),
    topicSlug: text('topic_slug').notNull(),
    scorePct: integer('score_pct').notNull(),
    correctCount: integer('correct_count').default(0).notNull(),
    totalCount: integer('total_count').default(0).notNull(),
    passed: boolean('passed').default(false).notNull(),
    answersJson: jsonb('answers_json').default({}).notNull(),
    mistakesJson: jsonb('mistakes_json').default([]).notNull(),
    durationMinutes: integer('duration_minutes').default(10).notNull(),
    clientMutationId: text('client_mutation_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('assessment_attempts_user_topic_idx').on(t.userId, t.topicSlug),
    index('assessment_attempts_user_date_idx').on(t.userId, t.createdAt),
  ],
);

export const revisionRecords = pgTable(
  'revision_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trackSlug: text('track_slug').notNull(),
    topicSlug: text('topic_slug').notNull(),
    reason: text('reason').default('').notNull(),
    status: text('status').default('Pending').notNull(),
    scheduledFor: text('scheduled_for').notNull(),
    intervalDays: integer('interval_days').default(3).notNull(),
    repetitionCount: integer('repetition_count').default(0).notNull(),
    notes: text('notes').default('').notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('revision_records_user_status_idx').on(t.userId, t.status),
    index('revision_records_user_sched_idx').on(t.userId, t.scheduledFor),
  ],
);

export const dailyPlans = pgTable(
  'daily_plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planDate: text('plan_date').notNull(),
    allocationsJson: jsonb('allocations_json').default({}).notNull(),
    itemsJson: jsonb('items_json').default([]).notNull(),
    totalMinutes: integer('total_minutes').default(180).notNull(),
    completedMinutes: integer('completed_minutes').default(0).notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('daily_plans_user_date_uq').on(t.userId, t.planDate)],
);

export const userCurriculumPreferences = pgTable('user_curriculum_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  activeTrackSlug: text('active_track_slug').default('').notNull(),
  activeStageSlug: text('active_stage_slug').default('').notNull(),
  activeModuleSlug: text('active_module_slug').default('').notNull(),
  activeTopicSlug: text('active_topic_slug').default('').notNull(),
  activeSubtopicSlug: text('active_subtopic_slug').default('').notNull(),
  lastCompletedLessonSlug: text('last_completed_lesson_slug').default('').notNull(),
  lastExerciseAttempted: text('last_exercise_attempted').default('').notNull(),
  nextPendingTask: text('next_pending_task').default('').notNull(),
  defaultDailyMinutes: integer('default_daily_minutes').default(180).notNull(),
  dailyAllocationsJson: jsonb('daily_allocations_json')
    .default({
      aiEngineering: 45,
      mern: 40,
      dsa: 40,
      communication: 20,
      essentialAi: 15,
      revision: 10,
      project: 10,
    })
    .notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ─────────────────────────────────────────────────────────────────────────────
// PERSONAL 5-GOAL ROADMAPS, CONCEPT VERIFICATION & DAILY PROGRESS TRACKING
// ─────────────────────────────────────────────────────────────────────────────

export const goalRoadmapStages = pgTable(
  'goal_roadmap_stages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    goalId: uuid('goal_id')
      .notNull()
      .references(() => careerGoals.id, { onDelete: 'cascade' }),
    stageKey: text('stage_key').notNull(),
    stageNumber: integer('stage_number').notNull(),
    title: text('title').notNull(),
    summary: text('summary').default('').notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('goal_roadmap_stages_goal_idx').on(t.goalId),
    uniqueIndex('goal_roadmap_stages_goal_key_uq').on(t.goalId, t.stageKey),
  ],
);

export const goalConcepts = pgTable(
  'goal_concepts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    goalId: uuid('goal_id')
      .notNull()
      .references(() => careerGoals.id, { onDelete: 'cascade' }),
    stageId: uuid('stage_id')
      .notNull()
      .references(() => goalRoadmapStages.id, { onDelete: 'cascade' }),
    conceptKey: text('concept_key').notNull(),
    title: text('title').notNull(),
    simpleExplanation: text('simple_explanation').default('').notNull(),
    whyLearn: text('why_learn').default('').notNull(),
    smallerConceptsJson: jsonb('smaller_concepts_json').default([]).notNull(),
    prerequisitesJson: jsonb('prerequisites_json').default([]).notNull(),
    practicalExamplesJson: jsonb('practical_examples_json').default([]).notNull(),
    exercisesJson: jsonb('exercises_json').default([]).notNull(),
    commonMistakesJson: jsonb('common_mistakes_json').default([]).notNull(),
    expectedOutcome: text('expected_outcome').default('').notNull(),
    outcomeChecklistJson: jsonb('outcome_checklist_json').default([]).notNull(),
    completionCriteriaJson: jsonb('completion_criteria_json').default([]).notNull(),
    assessmentsJson: jsonb('assessments_json').default([]).notNull(),
    miniCheckQuestion: text('mini_check_question').default('').notNull(),
    miniCheckOptionsJson: jsonb('mini_check_options_json').default([]).notNull(),
    miniCheckCorrectIndex: integer('mini_check_correct_index').default(0).notNull(),
    miniCheckExplanation: text('mini_check_explanation').default('').notNull(),
    status: text('status').default('Not Started').notNull(),
    actualMinutes: integer('actual_minutes').default(0).notNull(),
    estimatedMinutes: integer('estimated_minutes').default(45).notNull(),
    dsaStatsJson: jsonb('dsa_stats_json').default({}).notNull(),
    commStatsJson: jsonb('comm_stats_json').default({}).notNull(),
    learningNotesJson: jsonb('learning_notes_json').default({}).notNull(),
    evidenceUrl: text('evidence_url').default('').notNull(),
    evidenceNotes: text('evidence_notes').default('').notNull(),
    revisionDueDate: text('revision_due_date').default('').notNull(),
    lastStudiedAt: timestamp('last_studied_at', { withTimezone: true }),
    lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
    sortOrder: integer('sort_order').default(0).notNull(),
    isCustom: boolean('is_custom').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('goal_concepts_user_goal_idx').on(t.userId, t.goalId),
    index('goal_concepts_stage_idx').on(t.stageId),
    uniqueIndex('goal_concepts_goal_key_uq').on(t.goalId, t.conceptKey),
  ],
);

export const goalConceptVerifications = pgTable(
  'goal_concept_verifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    goalId: uuid('goal_id')
      .notNull()
      .references(() => careerGoals.id, { onDelete: 'cascade' }),
    conceptId: uuid('concept_id')
      .notNull()
      .references(() => goalConcepts.id, { onDelete: 'cascade' }),
    outcomesCheckedJson: jsonb('outcomes_checked_json').default({}).notNull(),
    selectedOptionIndex: integer('selected_option_index'),
    checkPassed: boolean('check_passed').default(false).notNull(),
    practiceNote: text('practice_note').default('').notNull(),
    resultingStatus: text('resulting_status').notNull(),
    confidenceScore: integer('confidence_score').default(3).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('goal_verifications_user_idx').on(t.userId),
    index('goal_verifications_concept_idx').on(t.conceptId),
  ],
);

export const goalDailyLogs = pgTable(
  'goal_daily_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    goalId: uuid('goal_id')
      .notNull()
      .references(() => careerGoals.id, { onDelete: 'cascade' }),
    logDate: text('log_date').notNull(),
    plannedText: text('planned_text').default('').notNull(),
    actualLearnedText: text('actual_learned_text').default('').notNull(),
    conceptsCompletedJson: jsonb('concepts_completed_json').default([]).notNull(),
    practiceCompletedText: text('practice_completed_text').default('').notNull(),
    timeSpentMinutes: integer('time_spent_minutes').default(0).notNull(),
    problemsSolved: integer('problems_solved').default(0).notNull(),
    assessmentsAttempted: integer('assessments_attempted').default(0).notNull(),
    evidenceSubmittedText: text('evidence_submitted_text').default('').notNull(),
    pendingActivitiesText: text('pending_activities_text').default('').notNull(),
    weakConceptsText: text('weak_concepts_text').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('goal_daily_logs_user_date_idx').on(t.userId, t.logDate),
    uniqueIndex('goal_daily_logs_user_goal_date_uq').on(t.userId, t.goalId, t.logDate),
  ],
);

export const goalDailyPlans = pgTable(
  'goal_daily_plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planDate: text('plan_date').notNull(),
    availableMinutes: integer('available_minutes').default(180).notNull(),
    itemsJson: jsonb('items_json').default([]).notNull(),
    notes: text('notes').default('').notNull(),
    missedReasons: text('missed_reasons').default('').notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('goal_daily_plans_user_date_uq').on(t.userId, t.planDate)],
);

// ─────────────────────────────────────────────────────────────────────────────
// 24-HOUR DAILY TIME TRACKER & FIVE-CATEGORY PROGRESS SYSTEM
// ─────────────────────────────────────────────────────────────────────────────

export const hourlyTimeEntries = pgTable(
  'hourly_time_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entryDate: text('entry_date').notNull(), // YYYY-MM-DD in Asia/Kolkata
    hourSlot: integer('hour_slot').notNull(), // 0..23
    entryStatus: text('entry_status').default('logged').notNull(), // 'logged' | 'unavailable' | 'unrecorded'
    category: text('category').notNull(), // One of the 5 fixed categories
    activityName: text('activity_name').default('').notNull(),
    description: text('description').default('').notNull(),
    durationMinutes: integer('duration_minutes').default(0).notNull(), // 0..60
    startTime: text('start_time').default('').notNull(), // optional HH:MM
    endTime: text('end_time').default('').notNull(), // optional HH:MM
    source: text('source').default('manual').notNull(), // 'manual' | 'automatic'
    linkedGoalId: uuid('linked_goal_id').references(() => careerGoals.id, { onDelete: 'set null' }),
    linkedConceptId: uuid('linked_concept_id').references(() => goalConcepts.id, { onDelete: 'set null' }),
    linkedProjectId: uuid('linked_project_id').references(() => projects.id, { onDelete: 'set null' }),
    changeHistoryJson: jsonb('change_history_json').default([]).notNull(),
    clientMutationId: text('client_mutation_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('hourly_time_entries_user_date_idx').on(t.userId, t.entryDate),
    index('hourly_time_entries_user_date_hour_idx').on(t.userId, t.entryDate, t.hourSlot),
    index('hourly_time_entries_user_cat_date_idx').on(t.userId, t.category, t.entryDate),
    index('hourly_time_entries_user_source_date_idx').on(t.userId, t.source, t.entryDate),
    index('hourly_time_entries_user_project_date_idx').on(t.userId, t.linkedProjectId, t.entryDate),
    uniqueIndex('hourly_time_entries_user_mut_uq').on(t.userId, t.clientMutationId),
  ],
);

export const dayTemplates = pgTable(
  'day_templates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').default('').notNull(),
    blocksJson: jsonb('blocks_json').default([]).notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('day_templates_user_idx').on(t.userId)],
);

export const dailyPlan24h = pgTable(
  'daily_plan_24h',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planDate: text('plan_date').notNull(), // YYYY-MM-DD in Asia/Kolkata
    templateId: uuid('template_id').references(() => dayTemplates.id, { onDelete: 'set null' }),
    templateName: text('template_name').default('').notNull(),
    blocksJson: jsonb('blocks_json').default([]).notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('daily_plan_24h_user_date_uq').on(t.userId, t.planDate),
    index('daily_plan_24h_user_idx').on(t.userId),
  ],
);

// ─────────────────────────────────────────────────────────────────────────────
// PERSONAL MOBILE ACTIVITY TRACKING (OPT-IN ANDROID USAGESTATS + MANUAL)
// ─────────────────────────────────────────────────────────────────────────────

export const mobileUsageSettings = pgTable('mobile_usage_settings', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  trackingEnabled: boolean('tracking_enabled').default(false).notNull(),
  permissionStatus: text('permission_status').default('not-granted').notNull(), // 'granted' | 'not-granted' | 'unavailable-web'
  autoSyncEnabled: boolean('auto_sync_enabled').default(false).notNull(),
  dailyScreenLimitMinutes: integer('daily_screen_limit_minutes').default(180).notNull(),
  appCategoryRulesJson: jsonb('app_category_rules_json').default({}).notNull(), // Record<packageName, { category: string; isLearning: boolean }>
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const mobileUsageRecords = pgTable(
  'mobile_usage_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    usageDate: text('usage_date').notNull(), // YYYY-MM-DD in Asia/Kolkata
    hourSlot: integer('hour_slot'), // nullable 0..23 when hourly breakdown is available
    packageName: text('package_name').default('').notNull(),
    appName: text('app_name').notNull(),
    category: text('category').default('Others').notNull(),
    isLearning: boolean('is_learning').default(false).notNull(),
    durationMinutes: integer('duration_minutes').default(0).notNull(),
    startTime: text('start_time').default('').notNull(),
    endTime: text('end_time').default('').notNull(),
    source: text('source').default('manual').notNull(), // 'automatic' | 'manual'
    notes: text('notes').default('').notNull(),
    linkedGoalId: uuid('linked_goal_id').references(() => careerGoals.id, { onDelete: 'set null' }),
    clientMutationId: text('client_mutation_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('mobile_usage_user_date_idx').on(t.userId, t.usageDate),
    index('mobile_usage_user_app_idx').on(t.userId, t.appName),
    index('mobile_usage_user_cat_idx').on(t.userId, t.category, t.usageDate),
  ],
);

// ─────────────────────────────────────────────────────────────────────────────
// ACCOUNT PRIVACY, TWO-FACTOR AUTHENTICATION & DEVICE SESSION MANAGEMENT
// ─────────────────────────────────────────────────────────────────────────────

export const userSecuritySettings = pgTable('user_security_settings', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  idleTimeoutMinutes: integer('idle_timeout_minutes').default(60).notNull(),
  twoFactorEnabled: boolean('two_factor_enabled').default(false).notNull(),
  totpSecretEnc: text('totp_secret_enc').default('').notNull(), // AES-256-GCM encrypted base32 secret
  totpPendingSecretEnc: text('totp_pending_secret_enc').default('').notNull(),
  recoveryCodesHashJson: jsonb('recovery_codes_hash_json').default([]).notNull(), // SHA-256 hashed single-use codes
  requireMfaForSensitive: boolean('require_mfa_for_sensitive').default(false).notNull(),
  last2faVerifiedAt: timestamp('last_2fa_verified_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const userSessions = pgTable(
  'user_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionKeyHash: text('session_key_hash').notNull().unique(), // SHA-256 hash of client-held opaque key
    deviceLabel: text('device_label').default('Web Browser').notNull(),
    browserOrOs: text('browser_or_os').default('').notNull(),
    ipMasked: text('ip_masked').default('').notNull(),
    isRevoked: boolean('is_revoked').default(false).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('user_sessions_user_idx').on(t.userId),
    index('user_sessions_user_active_idx').on(t.userId, t.isRevoked),
  ],
);

// ─────────────────────────────────────────────────────────────────────────────
// GITHUB AUTO-SYNC, WEBHOOK RECEIVER & BUILD LOG VIEWER
// ─────────────────────────────────────────────────────────────────────────────

export const githubSyncConfigs = pgTable(
  'github_sync_configs',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    repoOwner: text('repo_owner').default('').notNull(),
    repoName: text('repo_name').default('').notNull(),
    branch: text('branch').default('main').notNull(),
    autoSyncEnabled: boolean('auto_sync_enabled').default(true).notNull(),
    pollIntervalMinutes: integer('poll_interval_minutes').default(5).notNull(),
    webhookToken: text('webhook_token').notNull().unique(),
    webhookSecretEnc: text('webhook_secret_enc').default('').notNull(),
    accessTokenEnc: text('access_token_enc').default('').notNull(),
    lastCommitSha: text('last_commit_sha').default('').notNull(),
    lastCommitMessage: text('last_commit_message').default('').notNull(),
    lastCommitAuthor: text('last_commit_author').default('').notNull(),
    lastCommitUrl: text('last_commit_url').default('').notNull(),
    lastCommitAt: timestamp('last_commit_at', { withTimezone: true }),
    lastBuildStatus: text('last_build_status').default('').notNull(),
    lastBuildName: text('last_build_name').default('').notNull(),
    lastBuildUrl: text('last_build_url').default('').notNull(),
    lastBuildStepsJson: jsonb('last_build_steps_json').default([]).notNull(),
    lastEventSource: text('last_event_source').default('').notNull(),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastError: text('last_error').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('github_sync_configs_webhook_token_idx').on(t.webhookToken)],
);

export const githubBuildEvents = pgTable(
  'github_build_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deliveryId: text('delivery_id').default('').notNull(),
    eventType: text('event_type').default('sync').notNull(),
    source: text('source').default('webhook').notNull(), // 'webhook' | 'poll' | 'test'
    repoFullName: text('repo_full_name').default('').notNull(),
    branch: text('branch').default('').notNull(),
    commitSha: text('commit_sha').default('').notNull(),
    commitMessage: text('commit_message').default('').notNull(),
    actor: text('actor').default('').notNull(),
    workflowName: text('workflow_name').default('').notNull(),
    runNumber: integer('run_number'),
    runId: text('run_id').default('').notNull(),
    status: text('status').default('').notNull(),
    conclusion: text('conclusion').default('').notNull(),
    durationSeconds: integer('duration_seconds'),
    htmlUrl: text('html_url').default('').notNull(),
    stepsJson: jsonb('steps_json').default([]).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('github_build_events_user_created_idx').on(t.userId, t.createdAt),
    index('github_build_events_user_run_idx').on(t.userId, t.runId),
  ],
);

// ─────────────────────────────────────────────────────────────────────────────
// CAREEROS 2.0 — AUTOMATED DEVELOPMENT TRACKING & PROJECT INTELLIGENCE
// ─────────────────────────────────────────────────────────────────────────────

export const devTrackerTokens = pgTable(
  'dev_tracker_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label').default('VS Code Extension').notNull(),
    tokenPrefix: text('token_prefix').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    isRevoked: boolean('is_revoked').default(false).notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [
    index('dev_tracker_tokens_user_idx').on(t.userId),
    index('dev_tracker_tokens_hash_idx').on(t.tokenHash),
  ],
);

export const projectWorkspaces = pgTable(
  'project_workspaces',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    workspaceKey: text('workspace_key').notNull(), // deterministic hash of root path / repo
    workspaceName: text('workspace_name').notNull(),
    localPathLabel: text('local_path_label').default('').notNull(),
    primaryLanguage: text('primary_language').default('').notNull(),
    detectedLanguagesJson: jsonb('detected_languages_json').default([]).notNull(),
    detectedFrameworksJson: jsonb('detected_frameworks_json').default([]).notNull(),
    excludedGlobsJson: jsonb('excluded_globs_json')
      .default(['.env*', '**/node_modules/**', '**/.git/**', '**/dist/**', '**/build/**', '**/*.pem', '**/*.key'])
      .notNull(),
    trackingEnabled: boolean('tracking_enabled').default(true).notNull(),
    isPaused: boolean('is_paused').default(false).notNull(),
    aiCodeConsent: boolean('ai_code_consent').default(false).notNull(),
    aiConsentUpdatedAt: timestamp('ai_consent_updated_at', { withTimezone: true }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('project_workspaces_user_key_uq').on(t.userId, t.workspaceKey),
    index('project_workspaces_project_idx').on(t.projectId),
  ],
);

export const projectRepositories = pgTable(
  'project_repositories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    remoteUrl: text('remote_url').default('').notNull(),
    repoSlug: text('repo_slug').default('').notNull(),
    defaultBranch: text('default_branch').default('main').notNull(),
    currentBranch: text('current_branch').default('main').notNull(),
    lastCommitSha: text('last_commit_sha').default('').notNull(),
    lastCommitMessage: text('last_commit_message').default('').notNull(),
    lastCommitAt: timestamp('last_commit_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('project_repositories_project_uq').on(t.projectId),
    index('project_repositories_user_idx').on(t.userId),
  ],
);

export const projectRequirements = pgTable(
  'project_requirements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    problemStatement: text('problem_statement').default('').notNull(),
    description: text('description').default('').notNull(),
    priority: text('priority').default('Medium').notNull(), // 'Low' | 'Medium' | 'High' | 'Critical'
    weight: integer('weight').default(10).notNull(),
    acceptanceCriteriaJson: jsonb('acceptance_criteria_json').default([]).notNull(),
    status: text('status').default('Open').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('project_requirements_project_idx').on(t.projectId),
    index('project_requirements_user_idx').on(t.userId),
  ],
);

export const projectModules = pgTable(
  'project_modules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    requirementId: uuid('requirement_id').references(() => projectRequirements.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    description: text('description').default('').notNull(),
    weight: integer('weight').default(10).notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('project_modules_project_idx').on(t.projectId),
    index('project_modules_user_idx').on(t.userId),
  ],
);

export const projectFeatures = pgTable(
  'project_features',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    moduleId: uuid('module_id').references(() => projectModules.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').default('').notNull(),
    status: text('status').default('Not implemented').notNull(),
    // 'Not implemented' | 'In development' | 'Partially implemented' | 'Implemented' | 'Tested' | 'Verified' | 'Blocked' | 'Needs review'
    weight: integer('weight').default(10).notNull(),
    implementationScore: integer('implementation_score').default(0).notNull(), // 0..100
    testingScore: integer('testing_score').default(0).notNull(), // 0..100
    verificationScore: integer('verification_score').default(0).notNull(), // 0..100
    confidenceLevel: text('confidence_level').default('Low').notNull(), // 'Low' | 'Medium' | 'High'
    subtasksJson: jsonb('subtasks_json').default([]).notNull(),
    acceptanceCriteriaJson: jsonb('acceptance_criteria_json').default([]).notNull(),
    evidenceCount: integer('evidence_count').default(0).notNull(),
    lastAnalyzedCommitSha: text('last_analyzed_commit_sha').default('').notNull(),
    lastEvidenceAt: timestamp('last_evidence_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('project_features_project_idx').on(t.projectId),
    index('project_features_module_idx').on(t.moduleId),
    index('project_features_user_status_idx').on(t.userId, t.status),
  ],
);

export const featureDependencies = pgTable(
  'feature_dependencies',
  {
    featureId: uuid('feature_id')
      .notNull()
      .references(() => projectFeatures.id, { onDelete: 'cascade' }),
    dependsOnFeatureId: uuid('depends_on_feature_id')
      .notNull()
      .references(() => projectFeatures.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.featureId, t.dependsOnFeatureId] })],
);

export const codeAnalysisRuns = pgTable(
  'code_analysis_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    triggerSource: text('trigger_source').default('manual').notNull(), // 'manual' | 'vscode' | 'git'
    commitSha: text('commit_sha').default('').notNull(),
    status: text('status').default('completed').notNull(), // 'running' | 'completed' | 'failed'
    aiModelUsed: text('ai_model_used').default('').notNull(),
    filesAnalyzedCount: integer('files_analyzed_count').default(0).notNull(),
    secretsRedactedCount: integer('secrets_redacted_count').default(0).notNull(),
    summary: text('summary').default('').notNull(),
    findingsJson: jsonb('findings_json').default({}).notNull(),
    overallScoreBefore: integer('overall_score_before').default(0).notNull(),
    overallScoreAfter: integer('overall_score_after').default(0).notNull(),
    durationMs: integer('duration_ms').default(0).notNull(),
    errorMessage: text('error_message').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('code_analysis_runs_project_idx').on(t.projectId, t.createdAt)],
);

export const codeEvidence = pgTable(
  'code_evidence',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    featureId: uuid('feature_id').references(() => projectFeatures.id, { onDelete: 'cascade' }),
    analysisRunId: uuid('analysis_run_id').references(() => codeAnalysisRuns.id, { onDelete: 'set null' }),
    evidenceKind: text('evidence_kind').default('static_analysis').notNull(),
    // 'static_analysis' | 'git_commit' | 'git_diff' | 'test_result' | 'file_change' | 'manual_verification'
    filePath: text('file_path').default('').notNull(),
    symbolName: text('symbol_name').default('').notNull(),
    commitSha: text('commit_sha').default('').notNull(),
    reasoning: text('reasoning').default('').notNull(),
    confidence: text('confidence').default('Medium').notNull(), // 'Low' | 'Medium' | 'High'
    verified: boolean('verified').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('code_evidence_project_idx').on(t.projectId),
    index('code_evidence_feature_idx').on(t.featureId),
  ],
);

export const developmentEvents = pgTable(
  'development_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    workspaceId: uuid('workspace_id').references(() => projectWorkspaces.id, { onDelete: 'set null' }),
    eventUid: text('event_uid').notNull().unique(), // idempotency key from extension
    eventDate: text('event_date').notNull(), // YYYY-MM-DD Asia/Kolkata
    eventType: text('event_type').notNull(),
    // 'file_created' | 'file_modified' | 'file_deleted' | 'file_renamed' | 'git_commit' | 'branch_changed' | 'test_run' | 'session_ping' | 'folder_changed'
    filePath: text('file_path').default('').notNull(),
    language: text('language').default('').notNull(),
    branch: text('branch').default('').notNull(),
    commitSha: text('commit_sha').default('').notNull(),
    commitMessage: text('commit_message').default('').notNull(),
    linesAdded: integer('lines_added').default(0).notNull(),
    linesRemoved: integer('lines_removed').default(0).notNull(),
    summary: text('summary').default('').notNull(),
    metadataJson: jsonb('metadata_json').default({}).notNull(),
    source: text('source').default('vscode').notNull(), // 'vscode' | 'git' | 'manual'
    occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('development_events_user_date_idx').on(t.userId, t.eventDate),
    index('development_events_project_date_idx').on(t.projectId, t.eventDate),
    index('development_events_user_ws_date_idx').on(t.userId, t.workspaceId, t.eventDate),
    index('development_events_user_type_date_idx').on(t.userId, t.eventType, t.eventDate),
    uniqueIndex('development_events_user_uid_uq').on(t.userId, t.eventUid),
  ],
);

export const developmentSessions = pgTable(
  'development_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    workspaceId: uuid('workspace_id').references(() => projectWorkspaces.id, { onDelete: 'set null' }),
    sessionDate: text('session_date').notNull(), // YYYY-MM-DD Asia/Kolkata
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
    activeMinutes: integer('active_minutes').default(0).notNull(),
    idleMinutes: integer('idle_minutes').default(0).notNull(),
    filesTouchedCount: integer('files_touched_count').default(0).notNull(),
    commitsCount: integer('commits_count').default(0).notNull(),
    mappedCategory: text('mapped_category').default('Full-Stack Development').notNull(),
    categoryManuallyOverridden: boolean('category_manually_overridden').default(false).notNull(),
    summary: text('summary').default('').notNull(),
    linkedActivityId: uuid('linked_activity_id').references(() => activities.id, { onDelete: 'set null' }),
    linkedTimeEntryId: uuid('linked_time_entry_id').references(() => hourlyTimeEntries.id, { onDelete: 'set null' }),
    sessionUid: text('session_uid').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('development_sessions_user_date_idx').on(t.userId, t.sessionDate),
    index('development_sessions_project_idx').on(t.projectId),
    uniqueIndex('development_sessions_user_uid_uq').on(t.userId, t.sessionUid),
  ],
);

export const projectDailyReports = pgTable(
  'project_daily_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    reportDate: text('report_date').notNull(), // YYYY-MM-DD Asia/Kolkata
    sessionsCount: integer('sessions_count').default(0).notNull(),
    activeMinutes: integer('active_minutes').default(0).notNull(),
    filesCreatedCount: integer('files_created_count').default(0).notNull(),
    filesModifiedCount: integer('files_modified_count').default(0).notNull(),
    filesDeletedCount: integer('files_deleted_count').default(0).notNull(),
    commitsCount: integer('commits_count').default(0).notNull(),
    testsExecutedCount: integer('tests_executed_count').default(0).notNull(),
    testsPassedCount: integer('tests_passed_count').default(0).notNull(),
    modulesAffectedJson: jsonb('modules_affected_json').default([]).notNull(),
    featuresWorkedOnJson: jsonb('features_worked_on_json').default([]).notNull(),
    activitiesJson: jsonb('activities_json').default([]).notNull(),
    issuesJson: jsonb('issues_json').default([]).notNull(),
    progressPreviousPct: integer('progress_previous_pct').default(0).notNull(),
    progressCurrentPct: integer('progress_current_pct').default(0).notNull(),
    reportMarkdown: text('report_markdown').default('').notNull(),
    generatedAt: timestamp('generated_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('project_daily_reports_user_proj_date_uq').on(t.userId, t.projectId, t.reportDate),
    index('project_daily_reports_user_date_idx').on(t.userId, t.reportDate),
  ],
);

export const projectProgressSnapshots = pgTable(
  'project_progress_snapshots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    snapshotDate: text('snapshot_date').notNull(), // YYYY-MM-DD
    overallPct: integer('overall_pct').default(0).notNull(),
    implementationPct: integer('implementation_pct').default(0).notNull(),
    testingPct: integer('testing_pct').default(0).notNull(),
    verificationPct: integer('verification_pct').default(0).notNull(),
    totalFeatures: integer('total_features').default(0).notNull(),
    verifiedFeatures: integer('verified_features').default(0).notNull(),
    pendingFeatures: integer('pending_features').default(0).notNull(),
    blockedFeatures: integer('blocked_features').default(0).notNull(),
    confidenceLevel: text('confidence_level').default('Low').notNull(),
    reason: text('reason').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('project_progress_snapshots_proj_date_idx').on(t.projectId, t.snapshotDate)],
);

export const testExecutionRecords = pgTable(
  'test_execution_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    featureId: uuid('feature_id').references(() => projectFeatures.id, { onDelete: 'set null' }),
    runDate: text('run_date').notNull(),
    suiteName: text('suite_name').default('Test Suite').notNull(),
    framework: text('framework').default('').notNull(),
    totalTests: integer('total_tests').default(0).notNull(),
    passedTests: integer('passed_tests').default(0).notNull(),
    failedTests: integer('failed_tests').default(0).notNull(),
    skippedTests: integer('skipped_tests').default(0).notNull(),
    durationMs: integer('duration_ms').default(0).notNull(),
    commitSha: text('commit_sha').default('').notNull(),
    summary: text('summary').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('test_execution_records_proj_date_idx').on(t.projectId, t.runDate)],
);

export const projectIssues = pgTable(
  'project_issues',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    featureId: uuid('feature_id').references(() => projectFeatures.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').default('').notNull(),
    severity: text('severity').default('Medium').notNull(), // 'Low' | 'Medium' | 'High' | 'Critical'
    status: text('status').default('Open').notNull(), // 'Open' | 'Investigating' | 'Resolved'
    source: text('source').default('manual').notNull(), // 'manual' | 'analysis' | 'test'
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('project_issues_project_idx').on(t.projectId)],
);

export const learningProjectMappings = pgTable(
  'learning_project_mappings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    goalId: uuid('goal_id').references(() => careerGoals.id, { onDelete: 'set null' }),
    conceptId: uuid('concept_id').references(() => goalConcepts.id, { onDelete: 'set null' }),
    learningCategory: text('learning_category').default('Full-Stack Development').notNull(),
    conceptLabel: text('concept_label').notNull(),
    evidenceStage: text('evidence_stage').default('Practised').notNull(),
    // 'Practised' | 'Applied in a project' | 'Tested' | 'Demonstrated independently' | 'Mastered'
    evidenceNotes: text('evidence_notes').default('').notNull(),
    autoDetected: boolean('auto_detected').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('learning_project_mappings_proj_idx').on(t.projectId),
    index('learning_project_mappings_user_idx').on(t.userId),
    uniqueIndex('learning_project_mappings_proj_concept_uq').on(t.projectId, t.conceptLabel),
  ],
);

