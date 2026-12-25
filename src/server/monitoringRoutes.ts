import { Router, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  achievements,
  activities,
  careerGoals,
  communicationSessions,
  contacts,
  dailyReviews,
  evidenceItems,
  goalMilestones,
  hourlyCheckIns,
  knowledgeItems,
  learningRecords,
  learningSessions,
  opportunities,
  projectMilestones,
  projects,
  reminderPreferences,
  resumeVersions,
  skills,
  syncMutations,
} from '../db/schema.ts';
import { type AuthRequest } from '../middleware/auth.ts';
import { recordAudit } from './audit.ts';
import {
  achievementSchema,
  activitySchema,
  communicationSessionSchema,
  contactSchema,
  dailyReviewSchema,
  evidenceItemSchema,
  goalSchema,
  hourlyCheckInSchema,
  knowledgeItemSchema,
  learningRecordSchema,
  learningSessionSchema,
  opportunitySchema,
  projectSchema,
  reminderPreferencesSchema,
  resumeVersionSchema,
  skillSchema,
  syncBatchMutationSchema,
  uuidSchema,
} from './validation.ts';

export const monitoringRouter = Router();

function handleError(res: Response, error: unknown, fallback: string): void {
  console.error(fallback, error);
  res.status(500).json({ error: fallback });
}

function isConflict(baseUpdatedAt: string | null | undefined, serverUpdatedAt: Date | null | undefined): boolean {
  if (!baseUpdatedAt || !serverUpdatedAt) return false;
  const baseMs = Date.parse(baseUpdatedAt);
  const serverMs = serverUpdatedAt.getTime();
  if (Number.isNaN(baseMs) || Number.isNaN(serverMs)) return false;
  // Allow 1s rounding tolerance across ISO serialization
  return serverMs > baseMs + 1000;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function buildDailyReportMarkdown(
  reviewDate: string,
  fields: {
    learnedText: string;
    builtText: string;
    completedText: string;
    struggledText: string;
    nextPlanText: string;
  },
  snapshot: {
    actualMinutesTotal: number;
    estimatedMinutesTotal: number;
    activitiesCount: number;
    studySessionsCount: number;
    commSessionsCount: number;
    checkInsCompleted: number;
    checkInsMissed: number;
    unfinishedTasks: { title: string; kind: string; status: string }[];
    missingEvidence: { title: string; kind: string; status: string }[];
  },
): string {
  const actualHrs = (snapshot.actualMinutesTotal / 60).toFixed(1);
  const estHrs = (snapshot.estimatedMinutesTotal / 60).toFixed(1);
  const lines: string[] = [
    `# Daily Career Review — ${reviewDate}`,
    '',
    `- **Actual logged time:** ${actualHrs}h (${snapshot.actualMinutesTotal} min)`,
    snapshot.estimatedMinutesTotal > 0
      ? `- **Estimated time:** ${estHrs}h (${snapshot.estimatedMinutesTotal} min)`
      : `- **Estimated time:** Not recorded`,
    `- **Entries:** ${snapshot.activitiesCount} activities, ${snapshot.studySessionsCount} study sessions, ${snapshot.commSessionsCount} speaking sessions`,
    `- **Hourly check-ins:** ${snapshot.checkInsCompleted} completed, ${snapshot.checkInsMissed} missed`,
    '',
    '## What I Learned',
    fields.learnedText.trim() || '_No notes recorded yet._',
    '',
    '## What I Built',
    fields.builtText.trim() || '_No build updates recorded yet._',
    '',
    '## Completed Today',
    fields.completedText.trim() || '_No completed items recorded yet._',
    '',
    '## Challenges & Blockers',
    fields.struggledText.trim() || '_None recorded._',
    '',
    '## Next Priorities',
    fields.nextPlanText.trim() || '_Add your next steps._',
  ];

  if (snapshot.unfinishedTasks.length > 0) {
    lines.push('', '## Unfinished Tasks (Still Open)');
    for (const t of snapshot.unfinishedTasks.slice(0, 12)) {
      lines.push(`- [${t.kind}] ${t.title} — ${t.status}`);
    }
  }

  if (snapshot.missingEvidence.length > 0) {
    lines.push('', '## Missing Evidence');
    for (const e of snapshot.missingEvidence.slice(0, 12)) {
      lines.push(`- [${e.kind}] ${e.title} — ${e.status}`);
    }
  }

  return lines.join('\n');
}

async function computeDailySnapshot(userId: string, reviewDate: string) {
  const [
    dayActivities,
    dayStudy,
    dayComm,
    dayCheckIns,
    allActivities,
    allGoals,
    allGoalMilestones,
    allProjects,
    allProjectMilestones,
    allAchievements,
    allEvidence,
    prefsRows,
  ] = await Promise.all([
    db.select().from(activities).where(and(eq(activities.userId, userId), eq(activities.activityDate, reviewDate))),
    db.select().from(learningSessions).where(and(eq(learningSessions.userId, userId), eq(learningSessions.sessionDate, reviewDate))),
    db.select().from(communicationSessions).where(and(eq(communicationSessions.userId, userId), eq(communicationSessions.sessionDate, reviewDate))),
    db.select().from(hourlyCheckIns).where(and(eq(hourlyCheckIns.userId, userId), eq(hourlyCheckIns.checkInDate, reviewDate))),
    db.select().from(activities).where(eq(activities.userId, userId)),
    db.select().from(careerGoals).where(eq(careerGoals.userId, userId)),
    db.select().from(goalMilestones).where(eq(goalMilestones.userId, userId)),
    db.select().from(projects).where(eq(projects.userId, userId)),
    db.select().from(projectMilestones).where(eq(projectMilestones.userId, userId)),
    db.select().from(achievements).where(eq(achievements.userId, userId)),
    db.select().from(evidenceItems).where(eq(evidenceItems.userId, userId)),
    db.select().from(reminderPreferences).where(eq(reminderPreferences.userId, userId)),
  ]);

  const prefs = prefsRows[0];
  const intervalMins = Math.max(15, prefs?.intervalMinutes ?? 60);
  const activeStart = prefs?.activeStartHour ?? 8;
  const activeEnd = prefs?.activeEndHour ?? 22;

  const actualMinutesTotal =
    dayActivities.reduce((s, a) => s + a.durationMinutes, 0) +
    dayStudy.reduce((s, l) => s + l.durationMinutes, 0) +
    dayComm.reduce((s, c) => s + c.durationMinutes, 0);

  const estimatedMinutesTotal =
    dayActivities.reduce((s, a) => s + (a.estimatedMinutes ?? 0), 0) +
    dayCheckIns.reduce((s, ci) => s + (ci.estimatedMinutes ?? 0), 0);

  const completedCheckIns = dayCheckIns.filter((c) => c.status === 'completed').length;

  // Only count expected slots up to current hour if reviewing today
  const now = new Date();
  const isToday = reviewDate === todayIso();
  const endHourCap = isToday ? Math.min(activeEnd, now.getHours()) : activeEnd;
  const activeSpanMinutes = Math.max(0, (endHourCap - activeStart) * 60);
  const expectedSlots =
    prefs && (!prefs.enabled || prefs.paused)
      ? 0
      : Math.floor(activeSpanMinutes / intervalMins);
  const checkInsMissed = Math.max(0, expectedSlots - dayCheckIns.length);

  const unfinishedTasks: { id: string; kind: string; title: string; dueDate: string; status: string }[] = [];
  for (const a of allActivities) {
    if (a.status !== 'Completed') {
      unfinishedTasks.push({ id: a.id, kind: 'Activity', title: a.title, dueDate: a.activityDate, status: a.status });
    }
  }
  const goalMap = new Map(allGoals.map((g) => [g.id, g.title]));
  for (const m of allGoalMilestones) {
    if (!m.isCompleted && m.dueDate && m.dueDate <= reviewDate) {
      unfinishedTasks.push({
        id: m.id,
        kind: 'Goal Milestone',
        title: `${m.title}${goalMap.get(m.goalId) ? ` (${goalMap.get(m.goalId)})` : ''}`,
        dueDate: m.dueDate,
        status: m.dueDate < reviewDate ? 'Overdue' : 'Due today',
      });
    }
  }
  const projectMap = new Map(allProjects.map((p) => [p.id, p.title]));
  for (const m of allProjectMilestones) {
    if (!m.isCompleted && m.dueDate && m.dueDate <= reviewDate) {
      unfinishedTasks.push({
        id: m.id,
        kind: 'Project Milestone',
        title: `${m.title}${projectMap.get(m.projectId) ? ` (${projectMap.get(m.projectId)})` : ''}`,
        dueDate: m.dueDate,
        status: m.dueDate < reviewDate ? 'Overdue' : 'Due today',
      });
    }
  }

  const evidenceLinkedSet = new Set(allEvidence.map((e) => `${e.entityType}:${e.entityId ?? ''}`));
  const missingEvidence: { id: string; kind: string; title: string; date: string; status: string }[] = [];
  for (const ach of allAchievements) {
    const hasLink = Boolean(ach.evidenceUrl) || evidenceLinkedSet.has(`achievement:${ach.id}`);
    if (!hasLink || ach.evidenceStatus === 'Not Attached' || ach.evidenceStatus === 'Needs Review') {
      missingEvidence.push({
        id: ach.id,
        kind: ach.type || 'Achievement',
        title: ach.title,
        date: ach.achievedDate,
        status: hasLink ? ach.evidenceStatus : 'Not Attached',
      });
    }
  }
  for (const a of dayActivities) {
    if (!a.isSelfReported && a.evidenceStatus === 'Not Attached') {
      missingEvidence.push({
        id: a.id,
        kind: 'Activity',
        title: a.title,
        date: a.activityDate,
        status: a.evidenceStatus,
      });
    }
  }

  const learnedAuto = dayStudy.map((s) => `- ${s.topicCovered}${s.keyTakeaways ? `: ${s.keyTakeaways}` : ''}`);
  const builtAuto = dayActivities
    .filter((a) => ['Coding', 'Project', 'DSA'].includes(a.category))
    .map((a) => `- ${a.title} (${a.durationMinutes} min${a.status !== 'Completed' ? `, ${a.status}` : ''})`);
  const completedAuto = dayActivities
    .filter((a) => a.status === 'Completed')
    .map((a) => `- ${a.title}${a.accomplishments ? ` — ${a.accomplishments}` : ''}`);
  const struggledAuto = dayActivities
    .filter((a) => a.challenges.trim())
    .map((a) => `- ${a.challenges.trim()}`);
  const nextAuto = dayActivities
    .filter((a) => a.nextActions.trim())
    .map((a) => `- ${a.nextActions.trim()}`);

  return {
    snapshot: {
      actualMinutesTotal,
      estimatedMinutesTotal,
      activitiesCount: dayActivities.length,
      studySessionsCount: dayStudy.length,
      commSessionsCount: dayComm.length,
      checkInsCompleted: completedCheckIns,
      checkInsMissed,
      unfinishedTasks,
      missingEvidence,
    },
    drafts: {
      learnedText: learnedAuto.join('\n'),
      builtText: builtAuto.join('\n'),
      completedText: completedAuto.join('\n'),
      struggledText: struggledAuto.join('\n'),
      nextPlanText: nextAuto.join('\n'),
    },
  };
}

// ---------- Batch Offline Sync ----------

monitoringRouter.post('/sync/batch', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = syncBatchMutationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sync batch payload.', issues: parsed.error.flatten() });
      return;
    }

    const results: Array<{
      clientMutationId: string;
      status: 'applied' | 'duplicate' | 'conflict' | 'failed';
      entityId?: string;
      error?: string;
      serverRecord?: Record<string, unknown>;
    }> = [];

    for (const m of parsed.data.mutations) {
      const scopedMutId = `${userId}:${m.clientMutationId}`;

      // 1. Idempotency check
      const existingMut = await db
        .select()
        .from(syncMutations)
        .where(eq(syncMutations.clientMutationId, scopedMutId));
      if (existingMut.length > 0) {
        results.push({
          clientMutationId: m.clientMutationId,
          status: 'duplicate',
          entityId: existingMut[0].entityId || undefined,
        });
        continue;
      }

      try {
        let appliedEntityId = m.entityId || '';

        if (m.entityType === 'activity') {
          if (m.method === 'POST') {
            const v = activitySchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid activity payload');
            const scopedDraftId = `${userId}:${m.clientMutationId}`;
            const [created] = await db
              .insert(activities)
              .values({ userId, ...v.data, clientDraftId: scopedDraftId })
              .onConflictDoNothing({ target: activities.clientDraftId })
              .returning();
            appliedEntityId = created?.id || '';
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = activitySchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid activity update');
            const [current] = await db
              .select()
              .from(activities)
              .where(and(eq(activities.id, m.entityId), eq(activities.userId, userId)));
            if (!current) throw new Error('Activity not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            const { clientDraftId: _c, baseUpdatedAt: _b, ...patch } = v.data;
            await db
              .update(activities)
              .set({ ...patch, updatedAt: new Date() })
              .where(and(eq(activities.id, m.entityId), eq(activities.userId, userId)));
            appliedEntityId = m.entityId;
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(activities).where(and(eq(activities.id, m.entityId), eq(activities.userId, userId)));
          }
        } else if (m.entityType === 'learning_session') {
          if (m.method === 'POST') {
            const v = learningSessionSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid study session payload');
            if (v.data.learningRecordId) {
              const [owned] = await db
                .select({ id: learningRecords.id })
                .from(learningRecords)
                .where(and(eq(learningRecords.id, v.data.learningRecordId), eq(learningRecords.userId, userId)));
              if (!owned) throw new Error('Referenced learning record not found');
            }
            const [created] = await db.insert(learningSessions).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          }
        } else if (m.entityType === 'learning') {
          if (m.method === 'POST') {
            const v = learningRecordSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid learning record payload');
            const { skillIds: _s, ...data } = v.data;
            const [created] = await db.insert(learningRecords).values({ userId, ...data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = learningRecordSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid learning update');
            const [current] = await db
              .select()
              .from(learningRecords)
              .where(and(eq(learningRecords.id, m.entityId), eq(learningRecords.userId, userId)));
            if (!current) throw new Error('Learning record not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            const { skillIds: _s, ...data } = v.data;
            await db
              .update(learningRecords)
              .set({ ...data, updatedAt: new Date() })
              .where(and(eq(learningRecords.id, m.entityId), eq(learningRecords.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(learningRecords).where(and(eq(learningRecords.id, m.entityId), eq(learningRecords.userId, userId)));
          }
        } else if (m.entityType === 'achievement') {
          if (m.method === 'POST') {
            const v = achievementSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid achievement payload');
            const { baseUpdatedAt: _b, ...data } = v.data;
            const evStatus = data.evidenceStatus || (data.evidenceUrl ? 'Pending Verification' : 'Not Attached');
            const [created] = await db
              .insert(achievements)
              .values({ userId, ...data, evidenceStatus: evStatus })
              .returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = achievementSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid achievement update');
            const [current] = await db
              .select()
              .from(achievements)
              .where(and(eq(achievements.id, m.entityId), eq(achievements.userId, userId)));
            if (!current) throw new Error('Achievement not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            const { baseUpdatedAt: _b, ...data } = v.data;
            await db
              .update(achievements)
              .set({ ...data, updatedAt: new Date() })
              .where(and(eq(achievements.id, m.entityId), eq(achievements.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(achievements).where(and(eq(achievements.id, m.entityId), eq(achievements.userId, userId)));
          }
        } else if (m.entityType === 'communication') {
          if (m.method === 'POST') {
            const v = communicationSessionSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid communication payload');
            const [created] = await db.insert(communicationSessions).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'DELETE' && m.entityId) {
            await db
              .delete(communicationSessions)
              .where(and(eq(communicationSessions.id, m.entityId), eq(communicationSessions.userId, userId)));
          }
        } else if (m.entityType === 'project') {
          if (m.method === 'POST') {
            const v = projectSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid project payload');
            const { skillIds: _s, ...data } = v.data;
            const [created] = await db.insert(projects).values({ userId, ...data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = projectSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid project update');
            const [current] = await db
              .select()
              .from(projects)
              .where(and(eq(projects.id, m.entityId), eq(projects.userId, userId)));
            if (!current) throw new Error('Project not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            const { skillIds: _s, ...data } = v.data;
            await db
              .update(projects)
              .set({ ...data, updatedAt: new Date() })
              .where(and(eq(projects.id, m.entityId), eq(projects.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(projects).where(and(eq(projects.id, m.entityId), eq(projects.userId, userId)));
          }
        } else if (m.entityType === 'goal') {
          if (m.method === 'POST') {
            const v = goalSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid goal payload');
            const [created] = await db.insert(careerGoals).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = goalSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid goal update');
            const [current] = await db
              .select()
              .from(careerGoals)
              .where(and(eq(careerGoals.id, m.entityId), eq(careerGoals.userId, userId)));
            if (!current) throw new Error('Goal not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            await db
              .update(careerGoals)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(careerGoals.id, m.entityId), eq(careerGoals.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(careerGoals).where(and(eq(careerGoals.id, m.entityId), eq(careerGoals.userId, userId)));
          }
        } else if (m.entityType === 'skill') {
          if (m.method === 'POST') {
            const v = skillSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid skill payload');
            const [created] = await db.insert(skills).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = skillSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid skill update');
            await db
              .update(skills)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(skills.id, m.entityId), eq(skills.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(skills).where(and(eq(skills.id, m.entityId), eq(skills.userId, userId)));
          }
        } else if (m.entityType === 'contact') {
          if (m.method === 'POST') {
            const v = contactSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid contact payload');
            const [created] = await db.insert(contacts).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = contactSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid contact update');
            await db
              .update(contacts)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(contacts.id, m.entityId), eq(contacts.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(contacts).where(and(eq(contacts.id, m.entityId), eq(contacts.userId, userId)));
          }
        } else if (m.entityType === 'opportunity') {
          if (m.method === 'POST') {
            const v = opportunitySchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid opportunity payload');
            const [created] = await db.insert(opportunities).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = opportunitySchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid opportunity update');
            await db
              .update(opportunities)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(opportunities.id, m.entityId), eq(opportunities.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(opportunities).where(and(eq(opportunities.id, m.entityId), eq(opportunities.userId, userId)));
          }
        } else if (m.entityType === 'knowledge') {
          if (m.method === 'POST') {
            const v = knowledgeItemSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid knowledge payload');
            const [created] = await db.insert(knowledgeItems).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = knowledgeItemSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid knowledge update');
            await db
              .update(knowledgeItems)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(knowledgeItems.id, m.entityId), eq(knowledgeItems.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(knowledgeItems).where(and(eq(knowledgeItems.id, m.entityId), eq(knowledgeItems.userId, userId)));
          }
        } else if (m.entityType === 'resume') {
          if (m.method === 'POST') {
            const v = resumeVersionSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid resume payload');
            const [created] = await db.insert(resumeVersions).values({ userId, ...v.data }).returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = resumeVersionSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid resume update');
            await db
              .update(resumeVersions)
              .set({ ...v.data, updatedAt: new Date() })
              .where(and(eq(resumeVersions.id, m.entityId), eq(resumeVersions.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(resumeVersions).where(and(eq(resumeVersions.id, m.entityId), eq(resumeVersions.userId, userId)));
          }
        } else if (m.entityType === 'evidence') {
          if (m.method === 'POST') {
            const v = evidenceItemSchema.safeParse(m.payload);
            if (!v.success) throw new Error('Invalid evidence payload');
            const { baseUpdatedAt: _b, ...data } = v.data;
            const historyJson = [{ at: new Date().toISOString(), action: 'Created', toStatus: data.status }];
            const [created] = await db
              .insert(evidenceItems)
              .values({ userId, ...data, historyJson })
              .returning();
            appliedEntityId = created.id;
          } else if (m.method === 'PATCH' && m.entityId) {
            const v = evidenceItemSchema.partial().safeParse(m.payload);
            if (!v.success) throw new Error('Invalid evidence update');
            const [current] = await db
              .select()
              .from(evidenceItems)
              .where(and(eq(evidenceItems.id, m.entityId), eq(evidenceItems.userId, userId)));
            if (!current) throw new Error('Evidence not found');
            if (isConflict(m.baseUpdatedAt, current.updatedAt)) {
              results.push({
                clientMutationId: m.clientMutationId,
                status: 'conflict',
                entityId: current.id,
                serverRecord: current as unknown as Record<string, unknown>,
              });
              continue;
            }
            const { baseUpdatedAt: _b, ...data } = v.data;
            const prevHistory = Array.isArray(current.historyJson) ? current.historyJson : [];
            const nextHistory = [
              ...prevHistory,
              {
                at: new Date().toISOString(),
                action: 'Updated',
                fromStatus: current.status,
                toStatus: data.status || current.status,
              },
            ];
            await db
              .update(evidenceItems)
              .set({ ...data, historyJson: nextHistory, updatedAt: new Date() })
              .where(and(eq(evidenceItems.id, m.entityId), eq(evidenceItems.userId, userId)));
          } else if (m.method === 'DELETE' && m.entityId) {
            await db.delete(evidenceItems).where(and(eq(evidenceItems.id, m.entityId), eq(evidenceItems.userId, userId)));
          }
        } else if (m.entityType === 'check_in' && m.method === 'POST') {
          const v = hourlyCheckInSchema.safeParse(m.payload);
          if (!v.success) throw new Error('Invalid check-in payload');
          const { alsoLogActivity, ...data } = v.data;
          const [created] = await db
            .insert(hourlyCheckIns)
            .values({ userId, ...data, clientMutationId: scopedMutId })
            .onConflictDoNothing({ target: hourlyCheckIns.clientMutationId })
            .returning();
          appliedEntityId = created?.id || '';
          if (alsoLogActivity && created && data.status === 'completed' && data.actualMinutes > 0 && data.summary.trim()) {
            const mappedCategory = data.category === 'Projects' ? 'Project' : data.category;
            await db
              .insert(activities)
              .values({
                userId,
                activityDate: data.checkInDate,
                title: data.summary.slice(0, 180),
                category: mappedCategory,
                durationMinutes: Math.max(1, data.actualMinutes),
                estimatedMinutes: data.estimatedMinutes ?? null,
                status: 'Completed',
                evidenceStatus: data.isSelfReported ? 'Self-Reported' : 'Not Attached',
                isSelfReported: data.isSelfReported,
                clientDraftId: `${scopedMutId}:act`,
              })
              .onConflictDoNothing({ target: activities.clientDraftId });
          }
        } else if (m.entityType === 'daily_review' && (m.method === 'POST' || m.method === 'PATCH')) {
          const v = dailyReviewSchema.safeParse(m.payload);
          if (!v.success) throw new Error('Invalid daily review payload');
          const { snapshot } = await computeDailySnapshot(userId, v.data.reviewDate);
          const markdown = v.data.reportMarkdown || buildDailyReportMarkdown(v.data.reviewDate, v.data, snapshot);
          await db
            .insert(dailyReviews)
            .values({
              userId,
              reviewDate: v.data.reviewDate,
              learnedText: v.data.learnedText,
              builtText: v.data.builtText,
              completedText: v.data.completedText,
              struggledText: v.data.struggledText,
              nextPlanText: v.data.nextPlanText,
              reportMarkdown: markdown,
              status: v.data.status || 'draft',
              snapshotJson: snapshot,
              finalizedAt: v.data.status === 'finalized' ? new Date() : null,
            })
            .onConflictDoUpdate({
              target: [dailyReviews.userId, dailyReviews.reviewDate],
              set: {
                learnedText: v.data.learnedText,
                builtText: v.data.builtText,
                completedText: v.data.completedText,
                struggledText: v.data.struggledText,
                nextPlanText: v.data.nextPlanText,
                reportMarkdown: markdown,
                status: v.data.status || 'draft',
                snapshotJson: snapshot,
                finalizedAt: v.data.status === 'finalized' ? new Date() : null,
                updatedAt: new Date(),
              },
            });
        }

        await db
          .insert(syncMutations)
          .values({
            userId,
            clientMutationId: scopedMutId,
            entityType: m.entityType,
            entityId: appliedEntityId,
            method: m.method,
            responseStatus: 200,
          })
          .onConflictDoNothing({ target: syncMutations.clientMutationId });

        results.push({ clientMutationId: m.clientMutationId, status: 'applied', entityId: appliedEntityId || undefined });
      } catch (err) {
        results.push({
          clientMutationId: m.clientMutationId,
          status: 'failed',
          error: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }

    res.json({ results });
  } catch (error) {
    handleError(res, error, 'Batch sync failed.');
  }
});

// ---------- Hourly Reminders & Check-Ins ----------

monitoringRouter.get('/reminders/preferences', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [existing] = await db
      .select()
      .from(reminderPreferences)
      .where(eq(reminderPreferences.userId, userId));
    if (existing) {
      res.json({ preferences: existing });
      return;
    }
    const [created] = await db
      .insert(reminderPreferences)
      .values({ userId })
      .onConflictDoNothing({ target: reminderPreferences.userId })
      .returning();
    if (created) {
      res.json({ preferences: created });
      return;
    }
    const [fallback] = await db
      .select()
      .from(reminderPreferences)
      .where(eq(reminderPreferences.userId, userId));
    res.json({ preferences: fallback });
  } catch (error) {
    handleError(res, error, 'Failed to load reminder preferences.');
  }
});

monitoringRouter.patch('/reminders/preferences', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = reminderPreferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reminder preferences.', issues: parsed.error.flatten() });
      return;
    }
    const [updated] = await db
      .insert(reminderPreferences)
      .values({ userId, ...parsed.data, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: reminderPreferences.userId,
        set: { ...parsed.data, updatedAt: new Date() },
      })
      .returning();
    await recordAudit(userId, 'UPDATE', 'reminder_preferences', userId);
    res.json({ preferences: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update reminder preferences.');
  }
});

monitoringRouter.get('/reminders/check-ins', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const dateParam = typeof req.query.date === 'string' && req.query.date.length >= 8 ? req.query.date : null;
    const rows = dateParam
      ? await db
          .select()
          .from(hourlyCheckIns)
          .where(and(eq(hourlyCheckIns.userId, userId), eq(hourlyCheckIns.checkInDate, dateParam)))
          .orderBy(desc(hourlyCheckIns.createdAt))
      : await db
          .select()
          .from(hourlyCheckIns)
          .where(eq(hourlyCheckIns.userId, userId))
          .orderBy(desc(hourlyCheckIns.createdAt))
          .limit(100);
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load check-ins.');
  }
});

monitoringRouter.post('/reminders/check-ins', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = hourlyCheckInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid check-in entry.', issues: parsed.error.flatten() });
      return;
    }
    const { alsoLogActivity, clientMutationId, ...data } = parsed.data;
    const scopedId = clientMutationId ? `${userId}:${clientMutationId}` : null;

    // Prevent duplicate completed check-in for the same window
    if (data.status === 'completed') {
      const existing = await db
        .select()
        .from(hourlyCheckIns)
        .where(
          and(
            eq(hourlyCheckIns.userId, userId),
            eq(hourlyCheckIns.checkInDate, data.checkInDate),
            eq(hourlyCheckIns.windowStart, data.windowStart),
            eq(hourlyCheckIns.status, 'completed'),
          ),
        );
      if (existing.length > 0 && !alsoLogActivity) {
        res.json({ item: existing[0], duplicate: true });
        return;
      }
    }

    const [created] = await db
      .insert(hourlyCheckIns)
      .values({ userId, ...data, clientMutationId: scopedId })
      .onConflictDoNothing({ target: hourlyCheckIns.clientMutationId })
      .returning();

    if (!created) {
      res.json({ duplicate: true });
      return;
    }

    if (alsoLogActivity && data.status === 'completed' && data.actualMinutes > 0 && data.summary.trim()) {
      const mappedCategory = data.category === 'Projects' ? 'Project' : data.category;
      await db.insert(activities).values({
        userId,
        activityDate: data.checkInDate,
        title: data.summary.slice(0, 180),
        category: mappedCategory,
        durationMinutes: Math.max(1, data.actualMinutes),
        estimatedMinutes: data.estimatedMinutes ?? null,
        status: 'Completed',
        evidenceStatus: data.isSelfReported ? 'Self-Reported' : 'Not Attached',
        isSelfReported: data.isSelfReported,
      });
    }

    await recordAudit(userId, 'CREATE', 'hourly_check_in', created.id, { status: data.status, windowStart: data.windowStart });
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to save check-in.');
  }
});

// ---------- Daily Reviews ----------

monitoringRouter.get('/daily-reviews', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(dailyReviews)
      .where(eq(dailyReviews.userId, req.dbUserId!))
      .orderBy(desc(dailyReviews.reviewDate))
      .limit(90);
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load daily reviews.');
  }
});

monitoringRouter.get('/daily-reviews/:date', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const reviewDate = String(req.params.date).slice(0, 10);
    const [existing] = await db
      .select()
      .from(dailyReviews)
      .where(and(eq(dailyReviews.userId, userId), eq(dailyReviews.reviewDate, reviewDate)));
    const live = await computeDailySnapshot(userId, reviewDate);
    res.json({
      review: existing || null,
      liveSnapshot: live.snapshot,
      suggestedDrafts: live.drafts,
    });
  } catch (error) {
    handleError(res, error, 'Failed to load daily review.');
  }
});

monitoringRouter.post('/daily-reviews/generate', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const reviewDate =
      typeof req.body?.reviewDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.reviewDate)
        ? req.body.reviewDate
        : todayIso();

    const { snapshot, drafts } = await computeDailySnapshot(userId, reviewDate);
    const [existing] = await db
      .select()
      .from(dailyReviews)
      .where(and(eq(dailyReviews.userId, userId), eq(dailyReviews.reviewDate, reviewDate)));

    const merged = {
      learnedText: existing?.learnedText || drafts.learnedText,
      builtText: existing?.builtText || drafts.builtText,
      completedText: existing?.completedText || drafts.completedText,
      struggledText: existing?.struggledText || drafts.struggledText,
      nextPlanText: existing?.nextPlanText || drafts.nextPlanText,
    };
    const reportMarkdown = buildDailyReportMarkdown(reviewDate, merged, snapshot);

    const [saved] = await db
      .insert(dailyReviews)
      .values({
        userId,
        reviewDate,
        ...merged,
        reportMarkdown,
        status: existing?.status === 'finalized' ? 'finalized' : 'draft',
        snapshotJson: snapshot,
      })
      .onConflictDoUpdate({
        target: [dailyReviews.userId, dailyReviews.reviewDate],
        set: {
          ...merged,
          reportMarkdown,
          snapshotJson: snapshot,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({ review: saved, liveSnapshot: snapshot });
  } catch (error) {
    handleError(res, error, 'Failed to generate daily review.');
  }
});

monitoringRouter.patch('/daily-reviews/:date', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const reviewDate = String(req.params.date).slice(0, 10);
    const parsed = dailyReviewSchema.partial().safeParse({ ...req.body, reviewDate });
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid daily review update.', issues: parsed.error.flatten() });
      return;
    }

    const { snapshot } = await computeDailySnapshot(userId, reviewDate);
    const [existing] = await db
      .select()
      .from(dailyReviews)
      .where(and(eq(dailyReviews.userId, userId), eq(dailyReviews.reviewDate, reviewDate)));

    const nextFields = {
      learnedText: parsed.data.learnedText ?? existing?.learnedText ?? '',
      builtText: parsed.data.builtText ?? existing?.builtText ?? '',
      completedText: parsed.data.completedText ?? existing?.completedText ?? '',
      struggledText: parsed.data.struggledText ?? existing?.struggledText ?? '',
      nextPlanText: parsed.data.nextPlanText ?? existing?.nextPlanText ?? '',
    };
    const reportMarkdown =
      parsed.data.reportMarkdown && parsed.data.reportMarkdown.trim()
        ? parsed.data.reportMarkdown
        : buildDailyReportMarkdown(reviewDate, nextFields, snapshot);

    const [saved] = await db
      .insert(dailyReviews)
      .values({
        userId,
        reviewDate,
        ...nextFields,
        reportMarkdown,
        status: existing?.status === 'finalized' ? 'finalized' : 'draft',
        snapshotJson: snapshot,
      })
      .onConflictDoUpdate({
        target: [dailyReviews.userId, dailyReviews.reviewDate],
        set: {
          ...nextFields,
          reportMarkdown,
          snapshotJson: snapshot,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({ review: saved, liveSnapshot: snapshot });
  } catch (error) {
    handleError(res, error, 'Failed to save daily review.');
  }
});

monitoringRouter.post('/daily-reviews/:date/finalize', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const reviewDate = String(req.params.date).slice(0, 10);
    const { snapshot } = await computeDailySnapshot(userId, reviewDate);
    const [existing] = await db
      .select()
      .from(dailyReviews)
      .where(and(eq(dailyReviews.userId, userId), eq(dailyReviews.reviewDate, reviewDate)));
    if (!existing) {
      res.status(404).json({ error: 'Save or generate a review draft before finalizing.' });
      return;
    }

    const parsedBody = dailyReviewSchema.partial().safeParse(req.body || {});
    const mergedFields = {
      learnedText: parsedBody.success && parsedBody.data.learnedText !== undefined ? parsedBody.data.learnedText : existing.learnedText,
      builtText: parsedBody.success && parsedBody.data.builtText !== undefined ? parsedBody.data.builtText : existing.builtText,
      completedText: parsedBody.success && parsedBody.data.completedText !== undefined ? parsedBody.data.completedText : existing.completedText,
      struggledText: parsedBody.success && parsedBody.data.struggledText !== undefined ? parsedBody.data.struggledText : existing.struggledText,
      nextPlanText: parsedBody.success && parsedBody.data.nextPlanText !== undefined ? parsedBody.data.nextPlanText : existing.nextPlanText,
    };
    const finalMarkdown =
      parsedBody.success && parsedBody.data.reportMarkdown?.trim()
        ? parsedBody.data.reportMarkdown
        : buildDailyReportMarkdown(reviewDate, mergedFields, snapshot);

    const [updated] = await db
      .update(dailyReviews)
      .set({
        ...mergedFields,
        reportMarkdown: finalMarkdown,
        status: 'finalized',
        snapshotJson: snapshot,
        finalizedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(dailyReviews.id, existing.id), eq(dailyReviews.userId, userId)))
      .returning();

    await recordAudit(userId, 'FINALIZE', 'daily_review', updated.id, { reviewDate });
    res.json({ review: updated, liveSnapshot: snapshot });
  } catch (error) {
    handleError(res, error, 'Failed to finalize daily review.');
  }
});

// ---------- Progress Intelligence ----------

monitoringRouter.get('/progress-intelligence', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const rawPeriod = String(req.query.period || 'weekly');
    const period: 'hourly' | 'daily' | 'weekly' | 'monthly' =
      rawPeriod === 'hourly' || rawPeriod === 'daily' || rawPeriod === 'weekly' || rawPeriod === 'monthly'
        ? rawPeriod
        : 'weekly';

    const [
      allActivities,
      allStudy,
      allComm,
      allCheckIns,
      allGoals,
      allGoalMilestones,
      allProjects,
      allProjectMilestones,
      allAchievements,
      allEvidence,
      prefsRows,
    ] = await Promise.all([
      db.select().from(activities).where(eq(activities.userId, userId)),
      db.select().from(learningSessions).where(eq(learningSessions.userId, userId)),
      db.select().from(communicationSessions).where(eq(communicationSessions.userId, userId)),
      db.select().from(hourlyCheckIns).where(eq(hourlyCheckIns.userId, userId)),
      db.select().from(careerGoals).where(eq(careerGoals.userId, userId)),
      db.select().from(goalMilestones).where(eq(goalMilestones.userId, userId)),
      db.select().from(projects).where(eq(projects.userId, userId)),
      db.select().from(projectMilestones).where(eq(projectMilestones.userId, userId)),
      db.select().from(achievements).where(eq(achievements.userId, userId)),
      db.select().from(evidenceItems).where(eq(evidenceItems.userId, userId)),
      db.select().from(reminderPreferences).where(eq(reminderPreferences.userId, userId)),
    ]);

    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const prefs = prefsRows[0];
    const intervalMins = Math.max(15, prefs?.intervalMinutes ?? 60);
    const activeStart = prefs?.activeStartHour ?? 8;
    const activeEnd = prefs?.activeEndHour ?? 22;

    const daysBack = period === 'hourly' ? 0 : period === 'daily' ? 6 : period === 'weekly' ? 27 : 179;
    const rangeStartDate = new Date(today);
    rangeStartDate.setDate(today.getDate() - daysBack);
    const rangeStart = rangeStartDate.toISOString().slice(0, 10);

    const series: {
      label: string;
      date: string;
      actualMinutes: number;
      estimatedMinutes: number;
      activityMinutes: number;
      learningMinutes: number;
      commMinutes: number;
    }[] = [];

    if (period === 'hourly') {
      const todayCheckIns = allCheckIns.filter((c) => c.checkInDate === todayStr);
      const endH = Math.max(activeStart + 1, Math.min(activeEnd, Math.max(today.getHours() + 1, activeStart + 4)));
      for (let h = activeStart; h < endH; h++) {
        const hh = `${String(h).padStart(2, '0')}:00`;
        const matches = todayCheckIns.filter((c) => c.windowStart.startsWith(String(h).padStart(2, '0')));
        const actualMinutes = matches.reduce((s, c) => s + (c.actualMinutes || 0), 0);
        const estimatedMinutes = matches.reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);
        series.push({
          label: `${String(h).padStart(2, '0')}h`,
          date: `${todayStr} ${hh}`,
          actualMinutes,
          estimatedMinutes,
          activityMinutes: actualMinutes,
          learningMinutes: 0,
          commMinutes: 0,
        });
      }
    } else if (period === 'daily') {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const iso = d.toISOString().slice(0, 10);
        const actM = allActivities.filter((a) => a.activityDate === iso).reduce((s, a) => s + a.durationMinutes, 0);
        const estM =
          allActivities.filter((a) => a.activityDate === iso).reduce((s, a) => s + (a.estimatedMinutes ?? 0), 0) +
          allCheckIns.filter((c) => c.checkInDate === iso).reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);
        const lrnM = allStudy.filter((l) => l.sessionDate === iso).reduce((s, l) => s + l.durationMinutes, 0);
        const cmM = allComm.filter((c) => c.sessionDate === iso).reduce((s, c) => s + c.durationMinutes, 0);
        series.push({
          label: d.toLocaleDateString('en-US', { weekday: 'short' }),
          date: iso,
          actualMinutes: actM + lrnM + cmM,
          estimatedMinutes: estM,
          activityMinutes: actM,
          learningMinutes: lrnM,
          commMinutes: cmM,
        });
      }
    } else if (period === 'weekly') {
      for (let w = 3; w >= 0; w--) {
        const end = new Date(today);
        end.setDate(today.getDate() - w * 7);
        const start = new Date(end);
        start.setDate(end.getDate() - 6);
        const sIso = start.toISOString().slice(0, 10);
        const eIso = end.toISOString().slice(0, 10);
        const actM = allActivities.filter((a) => a.activityDate >= sIso && a.activityDate <= eIso).reduce((s, a) => s + a.durationMinutes, 0);
        const estM =
          allActivities.filter((a) => a.activityDate >= sIso && a.activityDate <= eIso).reduce((s, a) => s + (a.estimatedMinutes ?? 0), 0) +
          allCheckIns.filter((c) => c.checkInDate >= sIso && c.checkInDate <= eIso).reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);
        const lrnM = allStudy.filter((l) => l.sessionDate >= sIso && l.sessionDate <= eIso).reduce((s, l) => s + l.durationMinutes, 0);
        const cmM = allComm.filter((c) => c.sessionDate >= sIso && c.sessionDate <= eIso).reduce((s, c) => s + c.durationMinutes, 0);
        series.push({
          label: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          date: sIso,
          actualMinutes: actM + lrnM + cmM,
          estimatedMinutes: estM,
          activityMinutes: actM,
          learningMinutes: lrnM,
          commMinutes: cmM,
        });
      }
    } else {
      for (let m = 5; m >= 0; m--) {
        const d = new Date(today.getFullYear(), today.getMonth() - m, 1);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const actM = allActivities.filter((a) => a.activityDate.startsWith(ym)).reduce((s, a) => s + a.durationMinutes, 0);
        const estM =
          allActivities.filter((a) => a.activityDate.startsWith(ym)).reduce((s, a) => s + (a.estimatedMinutes ?? 0), 0) +
          allCheckIns.filter((c) => c.checkInDate.startsWith(ym)).reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);
        const lrnM = allStudy.filter((l) => l.sessionDate.startsWith(ym)).reduce((s, l) => s + l.durationMinutes, 0);
        const cmM = allComm.filter((c) => c.sessionDate.startsWith(ym)).reduce((s, c) => s + c.durationMinutes, 0);
        series.push({
          label: d.toLocaleDateString('en-US', { month: 'short' }),
          date: ym,
          actualMinutes: actM + lrnM + cmM,
          estimatedMinutes: estM,
          activityMinutes: actM,
          learningMinutes: lrnM,
          commMinutes: cmM,
        });
      }
    }

    const inRangeAct = allActivities.filter((a) => a.activityDate >= rangeStart && a.activityDate <= todayStr);
    const inRangeStudy = allStudy.filter((l) => l.sessionDate >= rangeStart && l.sessionDate <= todayStr);
    const inRangeComm = allComm.filter((c) => c.sessionDate >= rangeStart && c.sessionDate <= todayStr);
    const inRangeCheckIns = allCheckIns.filter((c) => c.checkInDate >= rangeStart && c.checkInDate <= todayStr);

    const actualMinutes =
      inRangeAct.reduce((s, a) => s + a.durationMinutes, 0) +
      inRangeStudy.reduce((s, l) => s + l.durationMinutes, 0) +
      inRangeComm.reduce((s, c) => s + c.durationMinutes, 0);
    const estimatedMinutes =
      inRangeAct.reduce((s, a) => s + (a.estimatedMinutes ?? 0), 0) +
      inRangeCheckIns.reduce((s, c) => s + (c.estimatedMinutes ?? 0), 0);

    const completedCheckIns = inRangeCheckIns.filter((c) => c.status === 'completed').length;
    const todayCheckInsCount = allCheckIns.filter((c) => c.checkInDate === todayStr).length;
    const todayExpectedSlots =
      prefs && (!prefs.enabled || prefs.paused)
        ? 0
        : Math.max(0, Math.floor((Math.max(0, Math.min(activeEnd, today.getHours()) - activeStart) * 60) / intervalMins));
    const missedCheckIns = Math.max(0, todayExpectedSlots - todayCheckInsCount);

    const incompleteItems = allActivities
      .filter((a) => a.status !== 'Completed')
      .map((a) => ({
        id: a.id,
        kind: 'Activity',
        title: a.title,
        date: a.activityDate,
        status: a.status,
        route: '/activities',
      }));

    const goalMap = new Map(allGoals.map((g) => [g.id, g.title]));
    const projectMap = new Map(allProjects.map((p) => [p.id, p.title]));
    const overdueMilestones = [
      ...allGoalMilestones
        .filter((m) => !m.isCompleted && m.dueDate && m.dueDate < todayStr)
        .map((m) => ({
          id: m.id,
          kind: 'Goal',
          title: m.title,
          dueDate: m.dueDate,
          parentTitle: goalMap.get(m.goalId) || 'Goal',
          route: '/goals',
        })),
      ...allProjectMilestones
        .filter((m) => !m.isCompleted && m.dueDate && m.dueDate < todayStr)
        .map((m) => ({
          id: m.id,
          kind: 'Project',
          title: m.title,
          dueDate: m.dueDate,
          parentTitle: projectMap.get(m.projectId) || 'Project',
          route: '/projects',
        })),
    ];

    const linkedEvidenceKeys = new Set(allEvidence.map((e) => `${e.entityType}:${e.entityId ?? ''}`));
    const missingEvidenceCount = allAchievements.filter(
      (a) => (!a.evidenceUrl && !linkedEvidenceKeys.has(`achievement:${a.id}`)) || a.evidenceStatus === 'Not Attached' || a.evidenceStatus === 'Needs Review',
    ).length;

    const recommendations: { id: string; title: string; reason: string; route: string }[] = [];
    if (missingEvidenceCount > 0) {
      recommendations.push({
        id: 'rec-evidence',
        title: `Attach proof for ${missingEvidenceCount} ${missingEvidenceCount === 1 ? 'achievement' : 'achievements'}`,
        reason: 'Important credentials and awards currently have missing or unreviewed supporting evidence.',
        route: '/evidence',
      });
    }
    if (overdueMilestones.length > 0) {
      recommendations.push({
        id: 'rec-overdue',
        title: `Resolve ${overdueMilestones.length} overdue ${overdueMilestones.length === 1 ? 'milestone' : 'milestones'}`,
        reason: `Oldest overdue item: "${overdueMilestones[0].title}" (${overdueMilestones[0].dueDate}).`,
        route: overdueMilestones[0].route,
      });
    }
    if (incompleteItems.length > 0) {
      recommendations.push({
        id: 'rec-incomplete',
        title: `Close out ${incompleteItems.length} open ${incompleteItems.length === 1 ? 'activity' : 'activities'}`,
        reason: 'Incomplete logs remain open until you mark them finished in your Daily Log or Daily Review.',
        route: '/daily-review',
      });
    }
    if (missedCheckIns > 0 && prefs?.enabled !== false && !prefs?.paused) {
      recommendations.push({
        id: 'rec-checkins',
        title: `${missedCheckIns} check-in ${missedCheckIns === 1 ? 'window' : 'windows'} missed today`,
        reason: 'Log a quick check-in or adjust your active/quiet hours in Profile settings to match your routine.',
        route: '/profile',
      });
    }
    if (estimatedMinutes > 0 && actualMinutes > estimatedMinutes * 1.25) {
      recommendations.push({
        id: 'rec-estimation',
        title: 'Actual effort exceeded estimates',
        reason: `Logged ${actualMinutes} min actual vs ${estimatedMinutes} min estimated in this period. Consider adding buffer to planned blocks.`,
        route: '/analytics',
      });
    }
    if (recommendations.length === 0 && actualMinutes > 0) {
      recommendations.push({
        id: 'rec-review',
        title: 'Finalize your Daily Review',
        reason: 'No overdue milestones or missing evidence detected. Capture what you learned and built today.',
        route: '/daily-review',
      });
    }

    res.json({
      period,
      rangeStart,
      rangeEnd: todayStr,
      totals: {
        actualMinutes,
        estimatedMinutes,
        varianceMinutes: estimatedMinutes > 0 ? actualMinutes - estimatedMinutes : 0,
        completedActivities: inRangeAct.filter((a) => a.status === 'Completed').length,
        incompleteActivities: incompleteItems.length,
        completedCheckIns,
        missedCheckIns,
        overdueMilestones: overdueMilestones.length,
        missingEvidenceCount,
      },
      series,
      incompleteItems,
      overdueMilestones,
      recommendations,
    });
  } catch (error) {
    handleError(res, error, 'Failed to load progress intelligence.');
  }
});

// Helper check so uuidSchema import is actively verified if needed by callers
export function isValidUuid(id: string): boolean {
  return uuidSchema.safeParse(id).success;
}
