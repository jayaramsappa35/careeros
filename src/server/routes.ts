import { Router, type Response } from 'express';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { getIstIsoDate } from '../lib/dateUtils.ts';
import {
  accountabilityReports,
  achievements,
  activities,
  aiGenerations,
  applications,
  auditLogs,
  careerGoals,
  communicationSessions,
  contacts,
  dailyReviews,
  education,
  evidenceItems,
  goalConcepts,
  goalDailyLogs,
  goalDailyPlans,
  goalMilestones,
  goalRoadmapStages,
  hourlyCheckIns,
  hourlyTimeEntries,
  knowledgeItems,
  learningRecords,
  learningSessions,
  learningSkills,
  mobileUsageRecords,
  mobileUsageSettings,
  opportunities,
  outreachRecords,
  profiles,
  projectMilestones,
  projects,
  projectSkills,
  projectUpdates,
  reminderPreferences,
  resumeVersions,
  skillAssessments,
  skills,
  syncMutations,
  uploadedFiles,
  users,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { recordAudit } from './audit.ts';
import { runCareerAI } from './gemini.ts';
import { runOfflineCareerAI, type OfflineAiContext } from '../lib/offlineAiEngine.ts';
import { monitoringRouter } from './monitoringRoutes.ts';
import { reportsRouter } from './reportsRoutes.ts';
import { personalGoalsRouter } from './personalGoalsRoutes.ts';
import { timeTrackerRouter } from './timeTrackerRoutes.ts';
import { securityRouter } from './securityRoutes.ts';
import { mobileUsageRouter } from './mobileUsageRoutes.ts';
import { githubSyncRouter, githubWebhookRouter } from './githubSyncRoutes.ts';
import {
  devIntelligenceRouter,
  devTrackerIngestRouter,
  getDevIntelligenceContextForAI,
} from './devIntelligenceRoutes.ts';
import {
  achievementSchema,
  activitySchema,
  aiAssistSchema,
  applicationSchema,
  communicationSessionSchema,
  contactSchema,
  educationSchema,
  evidenceItemSchema,
  fileUploadSchema,
  goalMilestoneSchema,
  goalSchema,
  knowledgeItemSchema,
  learningRecordSchema,
  learningSessionSchema,
  opportunitySchema,
  outreachSchema,
  profileUpdateSchema,
  projectMilestoneSchema,
  projectSchema,
  projectUpdateSchema,
  resumeVersionSchema,
  skillAssessmentSchema,
  skillSchema,
  uuidSchema,
} from './validation.ts';

export const apiRouter = Router();

apiRouter.get('/openapi.json', (_req, res) => {
  res.json({
    openapi: '3.1.0',
    info: {
      title: 'CareerOS REST API',
      version: '1.0.0',
      description: 'Versioned REST API for CareerOS personal career development operating system.',
    },
    servers: [{ url: '/api/v1' }],
    paths: {
      '/me': { get: { summary: 'Get authenticated profile' }, patch: { summary: 'Update profile' }, delete: { summary: 'Delete account and all records' } },
      '/dashboard': { get: { summary: 'Aggregated KPIs, weekly charts, goals, and recent activity' } },
      '/timeline': { get: { summary: 'Unified chronological career timeline' } },
      '/analytics': { get: { summary: 'Weekly, monthly, quarterly, or annual analytics' } },
      '/search': { get: { summary: 'Cross-module full-text search' } },
      '/notifications': { get: { summary: 'Upcoming deadlines and follow-ups' } },
      '/education': { get: { summary: 'List education records' }, post: { summary: 'Create education record' } },
      '/goals': { get: { summary: 'List career goals & milestones' }, post: { summary: 'Create goal' } },
      '/skills': { get: { summary: 'List skills, assessments, and linked projects' }, post: { summary: 'Create skill' } },
      '/learning': { get: { summary: 'List learning records & study sessions' }, post: { summary: 'Create learning record' } },
      '/projects': { get: { summary: 'List projects, milestones, and updates' }, post: { summary: 'Create project' } },
      '/activities': { get: { summary: 'List daily activity logs' }, post: { summary: 'Log activity' } },
      '/activities/sync': { post: { summary: 'Idempotent sync of offline activity drafts' } },
      '/achievements': { get: { summary: 'List achievements' }, post: { summary: 'Create achievement' } },
      '/opportunities': { get: { summary: 'List opportunities & applications' }, post: { summary: 'Create opportunity' } },
      '/communication': { get: { summary: 'List communication practice sessions' }, post: { summary: 'Log session' } },
      '/contacts': { get: { summary: 'List networking contacts & outreach' }, post: { summary: 'Create contact' } },
      '/knowledge': { get: { summary: 'List knowledge vault items' }, post: { summary: 'Create knowledge item' } },
      '/resumes': { get: { summary: 'List resume versions' }, post: { summary: 'Create resume version' } },
      '/evidence': { get: { summary: 'List evidence items' }, post: { summary: 'Create evidence item' } },
      '/audit-logs': { get: { summary: 'List audit log entries' } },
      '/export': { get: { summary: 'Export complete account dataset as JSON' } },
      '/ai/assist': { post: { summary: 'Generate grounded AI career guidance (Gemini)' } },
    },
  });
});

// Signed incoming GitHub webhooks verify HMAC-SHA256 per webhookToken without Firebase bearer auth.
apiRouter.use(githubWebhookRouter);
// VS Code extension ingest routes verify scoped SHA-256 hashed X-CareerOS-Tracker-Token without Firebase bearer auth.
apiRouter.use(devTrackerIngestRouter);

apiRouter.use(requireAuth);
apiRouter.use(monitoringRouter);
apiRouter.use(reportsRouter);
apiRouter.use(personalGoalsRouter);
apiRouter.use(timeTrackerRouter);
apiRouter.use(securityRouter);
apiRouter.use(mobileUsageRouter);
apiRouter.use(githubSyncRouter);
apiRouter.use(devIntelligenceRouter);

function handleError(res: Response, error: unknown, fallback = 'An unexpected error occurred.'): void {
  console.error(fallback, error);
  res.status(500).json({ error: fallback });
}

function parseUuid(raw: string): string | null {
  const result = uuidSchema.safeParse(raw);
  return result.success ? result.data : null;
}

function toIsoDate(d: Date): string {
  return getIstIsoDate(d);
}

// ---------- Profile & Account ----------

apiRouter.get('/me', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [userRow] = await db
      .select({ id: users.id, email: users.email, createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, userId));
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId));
    const edu = await db
      .select()
      .from(education)
      .where(eq(education.userId, userId))
      .orderBy(desc(education.startDate));
    res.json({ user: userRow, profile, education: edu });
  } catch (error) {
    handleError(res, error, 'Failed to load profile.');
  }
});

apiRouter.patch('/me', async (req: AuthRequest, res) => {
  try {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile data.', issues: parsed.error.flatten() });
      return;
    }
    const userId = req.dbUserId!;
    const [updated] = await db
      .update(profiles)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(profiles.userId, userId))
      .returning();
    await recordAudit(userId, 'UPDATE', 'profile', userId, { fields: Object.keys(parsed.data) });
    res.json({ profile: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update profile.');
  }
});

apiRouter.post('/me/archive', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [updated] = await db
      .update(profiles)
      .set({ archivedAt: new Date(), updatedAt: new Date() })
      .where(eq(profiles.userId, userId))
      .returning();
    await recordAudit(userId, 'ARCHIVE', 'profile', userId);
    res.json({ profile: updated });
  } catch (error) {
    handleError(res, error, 'Failed to archive profile.');
  }
});

apiRouter.post('/me/restore', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [updated] = await db
      .update(profiles)
      .set({ archivedAt: null, updatedAt: new Date() })
      .where(eq(profiles.userId, userId))
      .returning();
    await recordAudit(userId, 'RESTORE', 'profile', userId);
    res.json({ profile: updated });
  } catch (error) {
    handleError(res, error, 'Failed to restore profile.');
  }
});

apiRouter.delete('/me', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    await db.delete(users).where(eq(users.id, userId));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete account.');
  }
});

// ---------- Dashboard ----------

apiRouter.get('/dashboard', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [
      userProfile,
      allActivities,
      allLearning,
      allSessions,
      allSkills,
      allProjects,
      allAchievements,
      allGoals,
      allOpportunities,
      allApplications,
      allComm,
      allContacts,
    ] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.userId, userId)),
      db.select().from(activities).where(eq(activities.userId, userId)).orderBy(desc(activities.activityDate)),
      db.select().from(learningRecords).where(eq(learningRecords.userId, userId)),
      db.select().from(learningSessions).where(eq(learningSessions.userId, userId)).orderBy(desc(learningSessions.sessionDate)),
      db.select().from(skills).where(eq(skills.userId, userId)),
      db.select().from(projects).where(eq(projects.userId, userId)).orderBy(desc(projects.updatedAt)),
      db.select().from(achievements).where(eq(achievements.userId, userId)).orderBy(desc(achievements.achievedDate)),
      db.select().from(careerGoals).where(eq(careerGoals.userId, userId)).orderBy(desc(careerGoals.createdAt)),
      db.select().from(opportunities).where(eq(opportunities.userId, userId)),
      db.select().from(applications).where(eq(applications.userId, userId)),
      db.select().from(communicationSessions).where(eq(communicationSessions.userId, userId)),
      db.select().from(contacts).where(eq(contacts.userId, userId)),
    ]);

    const today = new Date();
    const last7Days: { date: string; label: string; activityMinutes: number; learningMinutes: number; commMinutes: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = toIsoDate(d);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const activityMinutes = allActivities
        .filter((a) => a.activityDate === iso)
        .reduce((sum, a) => sum + a.durationMinutes, 0);
      const learningMinutes = allSessions
        .filter((s) => s.sessionDate === iso)
        .reduce((sum, s) => sum + s.durationMinutes, 0);
      const commMinutes = allComm
        .filter((c) => c.sessionDate === iso)
        .reduce((sum, c) => sum + c.durationMinutes, 0);
      last7Days.push({ date: iso, label, activityMinutes, learningMinutes, commMinutes });
    }

    const weeklyActivityMinutes = last7Days.reduce((s, d) => s + d.activityMinutes, 0);
    const weeklyLearningMinutes = last7Days.reduce((s, d) => s + d.learningMinutes, 0);
    const weeklyCommMinutes = last7Days.reduce((s, d) => s + d.commMinutes, 0);
    const totalWeeklyMinutes = weeklyActivityMinutes + weeklyLearningMinutes + weeklyCommMinutes;

    // Previous 7 days (days 7..13 ago) for real week-over-week comparison
    let prevWeekMinutes = 0;
    for (let i = 13; i >= 7; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = toIsoDate(d);
      prevWeekMinutes += allActivities.filter((a) => a.activityDate === iso).reduce((s, a) => s + a.durationMinutes, 0);
      prevWeekMinutes += allSessions.filter((x) => x.sessionDate === iso).reduce((s, x) => s + x.durationMinutes, 0);
      prevWeekMinutes += allComm.filter((c) => c.sessionDate === iso).reduce((s, c) => s + c.durationMinutes, 0);
    }

    // 180-day real activity map with category breakdown for monthly heatmap & Recharts productivity trend
    const dailyMap = new Map<
      string,
      { activityMinutes: number; learningMinutes: number; commMinutes: number; count: number }
    >();
    const ensureDay = (dateIso: string) => {
      let entry = dailyMap.get(dateIso);
      if (!entry) {
        entry = { activityMinutes: 0, learningMinutes: 0, commMinutes: 0, count: 0 };
        dailyMap.set(dateIso, entry);
      }
      return entry;
    };
    for (const a of allActivities) {
      const e = ensureDay(a.activityDate);
      e.activityMinutes += a.durationMinutes;
      e.count += 1;
    }
    for (const s of allSessions) {
      const e = ensureDay(s.sessionDate);
      e.learningMinutes += s.durationMinutes;
      e.count += 1;
    }
    for (const c of allComm) {
      const e = ensureDay(c.sessionDate);
      e.commMinutes += c.durationMinutes;
      e.count += 1;
    }

    const heatmap: {
      date: string;
      activityMinutes: number;
      learningMinutes: number;
      commMinutes: number;
      totalMinutes: number;
      count: number;
      level: 0 | 1 | 2 | 3 | 4;
    }[] = [];
    for (let i = 179; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = toIsoDate(d);
      const entry = dailyMap.get(iso) ?? {
        activityMinutes: 0,
        learningMinutes: 0,
        commMinutes: 0,
        count: 0,
      };
      const totalMinutes = entry.activityMinutes + entry.learningMinutes + entry.commMinutes;
      const level: 0 | 1 | 2 | 3 | 4 =
        totalMinutes === 0 ? 0 : totalMinutes < 30 ? 1 : totalMinutes < 60 ? 2 : totalMinutes < 120 ? 3 : 4;
      heatmap.push({
        date: iso,
        activityMinutes: entry.activityMinutes,
        learningMinutes: entry.learningMinutes,
        commMinutes: entry.commMinutes,
        totalMinutes,
        count: entry.count,
        level,
      });
    }

    // Current calendar month vs previous calendar month totals
    const currMonthPrefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const prevMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const prevMonthPrefix = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;
    let monthlyMinutes = 0;
    let prevMonthMinutes = 0;
    for (const [dateIso, entry] of dailyMap.entries()) {
      const sum = entry.activityMinutes + entry.learningMinutes + entry.commMinutes;
      if (dateIso.startsWith(currMonthPrefix)) monthlyMinutes += sum;
      else if (dateIso.startsWith(prevMonthPrefix)) prevMonthMinutes += sum;
    }

    const activeDateSet = new Set<string>([
      ...allActivities.map((a) => a.activityDate),
      ...allSessions.map((s) => s.sessionDate),
      ...allComm.map((c) => c.sessionDate),
    ]);
    let streakDays = 0;
    const cursor = new Date(today);
    for (let i = 0; i < 365; i++) {
      const iso = toIsoDate(cursor);
      if (activeDateSet.has(iso)) {
        streakDays++;
        cursor.setDate(cursor.getDate() - 1);
      } else if (i === 0) {
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }

    const categoryTotals: Record<string, number> = {};
    for (const a of allActivities) {
      categoryTotals[a.category] = (categoryTotals[a.category] ?? 0) + a.durationMinutes;
    }
    const categoryBreakdown = Object.entries(categoryTotals)
      .map(([name, minutes]) => ({ name, minutes, hours: Number((minutes / 60).toFixed(1)) }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 6);

    const todayIso = toIsoDate(today);
    const upcomingDeadlines = [
      ...allOpportunities
        .filter((o) => o.deadline && o.deadline >= todayIso && !['Rejected', 'Withdrawn', 'Offer'].includes(o.status))
        .map((o) => ({ id: o.id, title: `${o.company} — ${o.roleTitle}`, date: o.deadline, type: 'Opportunity', route: '/opportunities' })),
      ...allGoals
        .filter((g) => g.targetDate && g.targetDate >= todayIso && g.status === 'Active')
        .map((g) => ({ id: g.id, title: g.title, date: g.targetDate, type: 'Goal', route: '/goals' })),
      ...allContacts
        .filter((c) => c.followUpDate && c.followUpDate >= todayIso)
        .map((c) => ({ id: c.id, title: `Follow up: ${c.fullName}`, date: c.followUpDate, type: 'Follow-up', route: '/networking' })),
    ]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 6);

    const skillStageCounts: Record<string, number> = {};
    for (const sk of allSkills) {
      skillStageCounts[sk.stage] = (skillStageCounts[sk.stage] ?? 0) + 1;
    }

    res.json({
      profile: userProfile[0] ?? null,
      kpis: {
        weeklyHours: Number((totalWeeklyMinutes / 60).toFixed(1)),
        previousWeekHours: Number((prevWeekMinutes / 60).toFixed(1)),
        monthlyHours: Number((monthlyMinutes / 60).toFixed(1)),
        previousMonthHours: Number((prevMonthMinutes / 60).toFixed(1)),
        weeklyGoalHours: userProfile[0]?.weeklyStudyGoalHours ?? 10,
        streakDays,
        totalActivities: allActivities.length,
        activeProjects: allProjects.filter((p) => p.status === 'Active' || p.status === 'Testing').length,
        totalProjects: allProjects.length,
        completedProjects: allProjects.filter((p) => p.status === 'Completed').length,
        totalSkills: allSkills.length,
        proficientSkills: allSkills.filter((s) => ['Proficient', 'Advanced', 'Expert'].includes(s.stage)).length,
        totalAchievements: allAchievements.length,
        learningInProgress: allLearning.filter((l) => l.status === 'In Progress').length,
        learningCompleted: allLearning.filter((l) => l.status === 'Completed').length,
        activeGoals: allGoals.filter((g) => g.status === 'Active').length,
        activeApplications: allApplications.length,
        openOpportunities: allOpportunities.filter((o) => !['Rejected', 'Withdrawn'].includes(o.status)).length,
        communicationSessions: allComm.length,
        contactsCount: allContacts.length,
      },
      weeklyChart: last7Days,
      heatmap,
      categoryBreakdown,
      skillStageCounts,
      activeGoals: allGoals.filter((g) => g.status === 'Active').slice(0, 5),
      recentActivities: allActivities.slice(0, 6),
      recentAchievements: allAchievements.slice(0, 4),
      upcomingDeadlines,
    });
  } catch (error) {
    handleError(res, error, 'Failed to load dashboard data.');
  }
});

// ---------- Timeline ----------

apiRouter.get('/timeline', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const typeFilter = typeof req.query.type === 'string' ? req.query.type : 'all';
    const [acts, achs, sess, projUpds, comms, apps, outs] = await Promise.all([
      db.select().from(activities).where(eq(activities.userId, userId)),
      db.select().from(achievements).where(eq(achievements.userId, userId)),
      db.select().from(learningSessions).where(eq(learningSessions.userId, userId)),
      db.select().from(projectUpdates).where(eq(projectUpdates.userId, userId)),
      db.select().from(communicationSessions).where(eq(communicationSessions.userId, userId)),
      db.select().from(applications).where(eq(applications.userId, userId)),
      db.select().from(outreachRecords).where(eq(outreachRecords.userId, userId)),
    ]);

    const items = [
      ...acts.map((x) => ({
        id: `act-${x.id}`,
        date: x.activityDate,
        kind: 'Activity',
        title: x.title,
        subtitle: `${x.category} · ${x.durationMinutes} min`,
        detail: x.accomplishments || x.learningNotes,
        route: '/activities',
      })),
      ...achs.map((x) => ({
        id: `ach-${x.id}`,
        date: x.achievedDate,
        kind: 'Achievement',
        title: x.title,
        subtitle: `${x.type}${x.issuer ? ` · ${x.issuer}` : ''}`,
        detail: x.description,
        route: '/achievements',
      })),
      ...sess.map((x) => ({
        id: `learn-${x.id}`,
        date: x.sessionDate,
        kind: 'Learning',
        title: x.topicCovered,
        subtitle: `Study Session · ${x.durationMinutes} min`,
        detail: x.keyTakeaways,
        route: '/learning',
      })),
      ...projUpds.map((x) => ({
        id: `proj-${x.id}`,
        date: x.updateDate,
        kind: 'Project',
        title: x.title,
        subtitle: x.updateType,
        detail: x.body,
        route: '/projects',
      })),
      ...comms.map((x) => ({
        id: `comm-${x.id}`,
        date: x.sessionDate,
        kind: 'Communication',
        title: x.topic,
        subtitle: `${x.type} · ${x.durationMinutes} min · Confidence ${x.confidenceRating}/5`,
        detail: x.feedback || x.clarityNotes,
        route: '/communication',
      })),
      ...apps.map((x) => ({
        id: `app-${x.id}`,
        date: x.appliedDate,
        kind: 'Application',
        title: `Application — ${x.currentStage}`,
        subtitle: x.interviewDate ? `Interview ${x.interviewDate}` : 'Tracked opportunity',
        detail: x.outcomeNotes,
        route: '/opportunities',
      })),
      ...outs.map((x) => ({
        id: `out-${x.id}`,
        date: x.outreachDate,
        kind: 'Networking',
        title: x.subject,
        subtitle: `${x.channel} · ${x.responseStatus}`,
        detail: x.summary,
        route: '/networking',
      })),
    ]
      .filter((i) => typeFilter === 'all' || i.kind.toLowerCase() === typeFilter.toLowerCase())
      .sort((a, b) => b.date.localeCompare(a.date));

    res.json({ items });
  } catch (error) {
    handleError(res, error, 'Failed to load timeline.');
  }
});

// ---------- Analytics ----------

apiRouter.get('/analytics', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const period = typeof req.query.period === 'string' ? req.query.period : 'weekly';
    const days = period === 'annual' ? 365 : period === 'quarterly' ? 90 : period === 'monthly' ? 30 : 7;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days + 1);
    const cutoffIso = toIsoDate(cutoff);

    const [acts, sess, comms, achs, apps, allSkills, allProjects] = await Promise.all([
      db.select().from(activities).where(eq(activities.userId, userId)),
      db.select().from(learningSessions).where(eq(learningSessions.userId, userId)),
      db.select().from(communicationSessions).where(eq(communicationSessions.userId, userId)),
      db.select().from(achievements).where(eq(achievements.userId, userId)),
      db.select().from(applications).where(eq(applications.userId, userId)),
      db.select().from(skills).where(eq(skills.userId, userId)),
      db.select().from(projects).where(eq(projects.userId, userId)),
    ]);

    const fActs = acts.filter((a) => a.activityDate >= cutoffIso);
    const fSess = sess.filter((s) => s.sessionDate >= cutoffIso);
    const fComms = comms.filter((c) => c.sessionDate >= cutoffIso);
    const fAchs = achs.filter((a) => a.achievedDate >= cutoffIso);
    const fApps = apps.filter((a) => a.appliedDate >= cutoffIso);

    const activityMins = fActs.reduce((s, a) => s + a.durationMinutes, 0);
    const learningMins = fSess.reduce((s, a) => s + a.durationMinutes, 0);
    const commMins = fComms.reduce((s, a) => s + a.durationMinutes, 0);

    const bucketMap = new Map<string, { label: string; activityHours: number; learningHours: number; commHours: number }>();
    const addToBucket = (dateStr: string, field: 'activityHours' | 'learningHours' | 'commHours', mins: number) => {
      const key = period === 'annual' ? dateStr.slice(0, 7) : dateStr;
      const existing = bucketMap.get(key) ?? { label: key, activityHours: 0, learningHours: 0, commHours: 0 };
      existing[field] = Number((existing[field] + mins / 60).toFixed(2));
      bucketMap.set(key, existing);
    };

    for (const a of fActs) addToBucket(a.activityDate, 'activityHours', a.durationMinutes);
    for (const s of fSess) addToBucket(s.sessionDate, 'learningHours', s.durationMinutes);
    for (const c of fComms) addToBucket(c.sessionDate, 'commHours', c.durationMinutes);

    const series = Array.from(bucketMap.values()).sort((a, b) => a.label.localeCompare(b.label));

    const categoryMap = new Map<string, number>();
    for (const a of fActs) {
      categoryMap.set(a.category, (categoryMap.get(a.category) ?? 0) + a.durationMinutes);
    }
    const categories = Array.from(categoryMap.entries())
      .map(([name, minutes]) => ({ name, hours: Number((minutes / 60).toFixed(1)), minutes }))
      .sort((a, b) => b.minutes - a.minutes);

    const stageMap = new Map<string, number>();
    for (const sk of allSkills) {
      stageMap.set(sk.stage, (stageMap.get(sk.stage) ?? 0) + 1);
    }
    const skillStages = Array.from(stageMap.entries()).map(([stage, count]) => ({ stage, count }));

    res.json({
      period,
      cutoffDate: cutoffIso,
      summary: {
        totalHours: Number(((activityMins + learningMins + commMins) / 60).toFixed(1)),
        activityHours: Number((activityMins / 60).toFixed(1)),
        learningHours: Number((learningMins / 60).toFixed(1)),
        commHours: Number((commMins / 60).toFixed(1)),
        activitiesLogged: fActs.length,
        studySessionsLogged: fSess.length,
        commSessionsLogged: fComms.length,
        achievementsEarned: fAchs.length,
        applicationsSubmitted: fApps.length,
        avgCommConfidence: fComms.length
          ? Number((fComms.reduce((s, c) => s + c.confidenceRating, 0) / fComms.length).toFixed(1))
          : 0,
        activeProjects: allProjects.filter((p) => p.status === 'Active' || p.status === 'Testing').length,
        completedProjects: allProjects.filter((p) => p.status === 'Completed').length,
      },
      series,
      categories,
      skillStages,
    });
  } catch (error) {
    handleError(res, error, 'Failed to generate analytics report.');
  }
});

// ---------- Search & Notifications ----------

apiRouter.get('/search', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) {
      res.json({ results: [] });
      return;
    }
    const pattern = `%${q}%`;
    const [pRows, sRows, lRows, aRows, kRows, oRows, cRows] = await Promise.all([
      db.select({ id: projects.id, title: projects.title, subtitle: projects.status }).from(projects).where(and(eq(projects.userId, userId), or(ilike(projects.title, pattern), ilike(projects.summary, pattern)))).limit(5),
      db.select({ id: skills.id, title: skills.name, subtitle: skills.stage }).from(skills).where(and(eq(skills.userId, userId), or(ilike(skills.name, pattern), ilike(skills.category, pattern)))).limit(5),
      db.select({ id: learningRecords.id, title: learningRecords.title, subtitle: learningRecords.status }).from(learningRecords).where(and(eq(learningRecords.userId, userId), or(ilike(learningRecords.title, pattern), ilike(learningRecords.provider, pattern)))).limit(5),
      db.select({ id: achievements.id, title: achievements.title, subtitle: achievements.type }).from(achievements).where(and(eq(achievements.userId, userId), or(ilike(achievements.title, pattern), ilike(achievements.issuer, pattern)))).limit(5),
      db.select({ id: knowledgeItems.id, title: knowledgeItems.title, subtitle: knowledgeItems.itemType }).from(knowledgeItems).where(and(eq(knowledgeItems.userId, userId), or(ilike(knowledgeItems.title, pattern), ilike(knowledgeItems.content, pattern)))).limit(5),
      db.select({ id: opportunities.id, title: opportunities.roleTitle, subtitle: opportunities.company }).from(opportunities).where(and(eq(opportunities.userId, userId), or(ilike(opportunities.roleTitle, pattern), ilike(opportunities.company, pattern)))).limit(5),
      db.select({ id: contacts.id, title: contacts.fullName, subtitle: contacts.organization }).from(contacts).where(and(eq(contacts.userId, userId), or(ilike(contacts.fullName, pattern), ilike(contacts.organization, pattern)))).limit(5),
    ]);

    const results = [
      ...pRows.map((r) => ({ ...r, type: 'Project', route: '/projects' })),
      ...sRows.map((r) => ({ ...r, type: 'Skill', route: '/skills' })),
      ...lRows.map((r) => ({ ...r, type: 'Learning', route: '/learning' })),
      ...aRows.map((r) => ({ ...r, type: 'Achievement', route: '/achievements' })),
      ...kRows.map((r) => ({ ...r, type: 'Knowledge', route: '/knowledge' })),
      ...oRows.map((r) => ({ ...r, type: 'Opportunity', route: '/opportunities' })),
      ...cRows.map((r) => ({ ...r, type: 'Contact', route: '/networking' })),
    ];

    res.json({ results });
  } catch (error) {
    handleError(res, error, 'Search failed.');
  }
});

apiRouter.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const todayIso = toIsoDate(new Date());
    const in14 = new Date();
    in14.setDate(in14.getDate() + 14);
    const in14Iso = toIsoDate(in14);

    const [opps, gs, cts] = await Promise.all([
      db.select().from(opportunities).where(eq(opportunities.userId, userId)),
      db.select().from(careerGoals).where(eq(careerGoals.userId, userId)),
      db.select().from(contacts).where(eq(contacts.userId, userId)),
    ]);

    const items = [
      ...opps
        .filter((o) => o.deadline && o.deadline <= in14Iso && !['Rejected', 'Withdrawn', 'Offer'].includes(o.status))
        .map((o) => ({
          id: `opp-${o.id}`,
          title: `Deadline: ${o.company} (${o.roleTitle})`,
          date: o.deadline,
          overdue: o.deadline < todayIso,
          category: 'Opportunity',
          route: '/opportunities',
        })),
      ...gs
        .filter((g) => g.targetDate && g.targetDate <= in14Iso && g.status === 'Active')
        .map((g) => ({
          id: `goal-${g.id}`,
          title: `Goal target: ${g.title}`,
          date: g.targetDate,
          overdue: g.targetDate < todayIso,
          category: 'Goal',
          route: '/goals',
        })),
      ...cts
        .filter((c) => c.followUpDate && c.followUpDate <= in14Iso)
        .map((c) => ({
          id: `ct-${c.id}`,
          title: `Follow up with ${c.fullName}`,
          date: c.followUpDate,
          overdue: c.followUpDate < todayIso,
          category: 'Networking',
          route: '/networking',
        })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    res.json({ items });
  } catch (error) {
    handleError(res, error, 'Failed to load notifications.');
  }
});

// ---------- Education ----------

apiRouter.get('/education', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(education)
      .where(eq(education.userId, req.dbUserId!))
      .orderBy(desc(education.startDate));
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load education.');
  }
});

apiRouter.post('/education', async (req: AuthRequest, res) => {
  try {
    const parsed = educationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid education data.', issues: parsed.error.flatten() });
      return;
    }
    const [created] = await db
      .insert(education)
      .values({ userId: req.dbUserId!, ...parsed.data })
      .returning();
    await recordAudit(req.dbUserId!, 'CREATE', 'education', created.id);
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to create education record.');
  }
});

apiRouter.patch('/education/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = educationSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid education update.' }); return; }
    const [updated] = await db
      .update(education)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(education.id, id), eq(education.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Record not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'education', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update education record.');
  }
});

apiRouter.delete('/education/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(education).where(and(eq(education.id, id), eq(education.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Record not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'education', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete education record.');
  }
});

// ---------- Goals & Milestones ----------

apiRouter.get('/goals', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [gs, ms] = await Promise.all([
      db.select().from(careerGoals).where(eq(careerGoals.userId, userId)).orderBy(desc(careerGoals.createdAt)),
      db.select().from(goalMilestones).where(eq(goalMilestones.userId, userId)),
    ]);
    const items = gs.map((g) => ({
      ...g,
      milestones: ms.filter((m) => m.goalId === g.id),
    }));
    res.json({ items });
  } catch (error) {
    handleError(res, error, 'Failed to load goals.');
  }
});

apiRouter.post('/goals', async (req: AuthRequest, res) => {
  try {
    const parsed = goalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid goal data.', issues: parsed.error.flatten() });
      return;
    }
    const [created] = await db.insert(careerGoals).values({ userId: req.dbUserId!, ...parsed.data }).returning();
    await recordAudit(req.dbUserId!, 'CREATE', 'goal', created.id);
    res.status(201).json({ item: { ...created, milestones: [] } });
  } catch (error) {
    handleError(res, error, 'Failed to create goal.');
  }
});

apiRouter.patch('/goals/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = goalSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid goal update.' }); return; }
    const [updated] = await db
      .update(careerGoals)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(careerGoals.id, id), eq(careerGoals.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Goal not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'goal', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update goal.');
  }
});

apiRouter.delete('/goals/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(careerGoals).where(and(eq(careerGoals.id, id), eq(careerGoals.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Goal not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'goal', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete goal.');
  }
});

apiRouter.post('/goals/:goalId/milestones', async (req: AuthRequest, res) => {
  try {
    const goalId = parseUuid(String(req.params.goalId));
    if (!goalId) { res.status(400).json({ error: 'Invalid goal ID.' }); return; }
    const [goal] = await db.select().from(careerGoals).where(and(eq(careerGoals.id, goalId), eq(careerGoals.userId, req.dbUserId!)));
    if (!goal) { res.status(404).json({ error: 'Goal not found.' }); return; }
    const parsed = goalMilestoneSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid milestone data.' }); return; }
    const [created] = await db.insert(goalMilestones).values({ userId: req.dbUserId!, goalId, ...parsed.data }).returning();
    const allMs = await db.select().from(goalMilestones).where(and(eq(goalMilestones.goalId, goalId), eq(goalMilestones.userId, req.dbUserId!)));
    const pct = allMs.length ? Math.round((allMs.filter((m) => m.isCompleted).length / allMs.length) * 100) : goal.progressPct;
    await db.update(careerGoals).set({ progressPct: pct, updatedAt: new Date() }).where(and(eq(careerGoals.id, goalId), eq(careerGoals.userId, req.dbUserId!)));
    res.status(201).json({ item: created, progressPct: pct });
  } catch (error) {
    handleError(res, error, 'Failed to add milestone.');
  }
});

apiRouter.patch('/goals/:goalId/milestones/:milestoneId', async (req: AuthRequest, res) => {
  try {
    const goalId = parseUuid(String(req.params.goalId));
    const milestoneId = parseUuid(String(req.params.milestoneId));
    if (!goalId || !milestoneId) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = goalMilestoneSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid milestone update.' }); return; }
    const [updated] = await db
      .update(goalMilestones)
      .set({
        ...parsed.data,
        completedAt: parsed.data.isCompleted ? new Date() : parsed.data.isCompleted === false ? null : undefined,
      })
      .where(and(eq(goalMilestones.id, milestoneId), eq(goalMilestones.goalId, goalId), eq(goalMilestones.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Milestone not found.' }); return; }
    const allMs = await db.select().from(goalMilestones).where(and(eq(goalMilestones.goalId, goalId), eq(goalMilestones.userId, req.dbUserId!)));
    const pct = allMs.length ? Math.round((allMs.filter((m) => m.isCompleted).length / allMs.length) * 100) : 0;
    await db.update(careerGoals).set({ progressPct: pct, updatedAt: new Date() }).where(and(eq(careerGoals.id, goalId), eq(careerGoals.userId, req.dbUserId!)));
    res.json({ item: updated, progressPct: pct });
  } catch (error) {
    handleError(res, error, 'Failed to update milestone.');
  }
});

// ---------- Skills & Assessments ----------

apiRouter.get('/skills', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [skRows, assessRows, psRows, projRows, lsRows] = await Promise.all([
      db.select().from(skills).where(eq(skills.userId, userId)).orderBy(desc(skills.updatedAt)),
      db.select().from(skillAssessments).where(eq(skillAssessments.userId, userId)).orderBy(desc(skillAssessments.assessedDate)),
      db.select().from(projectSkills).where(eq(projectSkills.userId, userId)),
      db.select({ id: projects.id, title: projects.title, status: projects.status }).from(projects).where(eq(projects.userId, userId)),
      db.select().from(learningSkills).where(eq(learningSkills.userId, userId)),
    ]);

    const items = skRows.map((sk) => ({
      ...sk,
      assessments: assessRows.filter((a) => a.skillId === sk.id),
      linkedProjects: psRows
        .filter((ps) => ps.skillId === sk.id)
        .map((ps) => projRows.find((p) => p.id === ps.projectId))
        .filter(Boolean),
      linkedLearningCount: lsRows.filter((ls) => ls.skillId === sk.id).length,
    }));

    res.json({ items });
  } catch (error) {
    handleError(res, error, 'Failed to load skills.');
  }
});

apiRouter.post('/skills', async (req: AuthRequest, res) => {
  try {
    const parsed = skillSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid skill data.', issues: parsed.error.flatten() }); return; }
    const [created] = await db.insert(skills).values({ userId: req.dbUserId!, ...parsed.data }).returning();
    await recordAudit(req.dbUserId!, 'CREATE', 'skill', created.id);
    res.status(201).json({ item: { ...created, assessments: [], linkedProjects: [], linkedLearningCount: 0 } });
  } catch (error) {
    handleError(res, error, 'Failed to create skill.');
  }
});

apiRouter.patch('/skills/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = skillSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid skill update.' }); return; }
    const [updated] = await db
      .update(skills)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(skills.id, id), eq(skills.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Skill not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'skill', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update skill.');
  }
});

apiRouter.delete('/skills/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(skills).where(and(eq(skills.id, id), eq(skills.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Skill not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'skill', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete skill.');
  }
});

apiRouter.post('/skills/:skillId/assessments', async (req: AuthRequest, res) => {
  try {
    const skillId = parseUuid(String(req.params.skillId));
    if (!skillId) { res.status(400).json({ error: 'Invalid skill ID.' }); return; }
    const [sk] = await db.select().from(skills).where(and(eq(skills.id, skillId), eq(skills.userId, req.dbUserId!)));
    if (!sk) { res.status(404).json({ error: 'Skill not found.' }); return; }
    const parsed = skillAssessmentSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid assessment data.' }); return; }
    const [created] = await db.insert(skillAssessments).values({ userId: req.dbUserId!, skillId, ...parsed.data }).returning();
    await db
      .update(skills)
      .set({ stage: parsed.data.stage, lastPracticedAt: parsed.data.assessedDate, updatedAt: new Date() })
      .where(and(eq(skills.id, skillId), eq(skills.userId, req.dbUserId!)));
    await recordAudit(req.dbUserId!, 'CREATE', 'skill_assessment', created.id, { skillId, stage: parsed.data.stage });
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to log skill assessment.');
  }
});

// ---------- Learning & Sessions ----------

apiRouter.get('/learning', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [records, sessions, links] = await Promise.all([
      db.select().from(learningRecords).where(eq(learningRecords.userId, userId)).orderBy(desc(learningRecords.updatedAt)),
      db.select().from(learningSessions).where(eq(learningSessions.userId, userId)).orderBy(desc(learningSessions.sessionDate)),
      db.select().from(learningSkills).where(eq(learningSkills.userId, userId)),
    ]);

    const items = records.map((r) => {
      const recSessions = sessions.filter((s) => s.learningRecordId === r.id);
      return {
        ...r,
        totalMinutes: recSessions.reduce((sum, s) => sum + s.durationMinutes, 0),
        sessions: recSessions,
        skillIds: links.filter((l) => l.learningRecordId === r.id).map((l) => l.skillId),
      };
    });

    res.json({ items, sessions });
  } catch (error) {
    handleError(res, error, 'Failed to load learning records.');
  }
});

apiRouter.post('/learning', async (req: AuthRequest, res) => {
  try {
    const parsed = learningRecordSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid learning record.', issues: parsed.error.flatten() }); return; }
    const { skillIds, ...recordData } = parsed.data;
    const [created] = await db
      .insert(learningRecords)
      .values({
        userId: req.dbUserId!,
        ...recordData,
        completedAt: recordData.status === 'Completed' ? new Date() : null,
      })
      .returning();
    if (skillIds && skillIds.length) {
      for (const skillId of skillIds) {
        const [ownedSkill] = await db.select({ id: skills.id }).from(skills).where(and(eq(skills.id, skillId), eq(skills.userId, req.dbUserId!)));
        if (ownedSkill) {
          await db.insert(learningSkills).values({ learningRecordId: created.id, skillId, userId: req.dbUserId! }).onConflictDoNothing();
        }
      }
    }
    await recordAudit(req.dbUserId!, 'CREATE', 'learning_record', created.id);
    res.status(201).json({ item: { ...created, totalMinutes: 0, sessions: [], skillIds: skillIds ?? [] } });
  } catch (error) {
    handleError(res, error, 'Failed to create learning record.');
  }
});

apiRouter.patch('/learning/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = learningRecordSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid update.' }); return; }
    const { skillIds: _ignored, ...recordData } = parsed.data;
    const [updated] = await db
      .update(learningRecords)
      .set({
        ...recordData,
        completedAt: recordData.status === 'Completed' ? new Date() : recordData.status ? null : undefined,
        updatedAt: new Date(),
      })
      .where(and(eq(learningRecords.id, id), eq(learningRecords.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Learning record not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'learning_record', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update learning record.');
  }
});

apiRouter.delete('/learning/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(learningRecords).where(and(eq(learningRecords.id, id), eq(learningRecords.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Record not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'learning_record', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete learning record.');
  }
});

apiRouter.post('/learning/sessions', async (req: AuthRequest, res) => {
  try {
    const parsed = learningSessionSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid session data.', issues: parsed.error.flatten() }); return; }
    if (parsed.data.learningRecordId) {
      const [rec] = await db
        .select({ id: learningRecords.id })
        .from(learningRecords)
        .where(and(eq(learningRecords.id, parsed.data.learningRecordId), eq(learningRecords.userId, req.dbUserId!)));
      if (!rec) { res.status(404).json({ error: 'Learning record not found.' }); return; }
    }
    const [created] = await db.insert(learningSessions).values({ userId: req.dbUserId!, ...parsed.data }).returning();
    await recordAudit(req.dbUserId!, 'CREATE', 'learning_session', created.id);
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to log learning session.');
  }
});

// ---------- Projects, Milestones & Updates ----------

apiRouter.get('/projects', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [pRows, mRows, uRows, psRows] = await Promise.all([
      db.select().from(projects).where(eq(projects.userId, userId)).orderBy(desc(projects.updatedAt)),
      db.select().from(projectMilestones).where(eq(projectMilestones.userId, userId)),
      db.select().from(projectUpdates).where(eq(projectUpdates.userId, userId)).orderBy(desc(projectUpdates.updateDate)),
      db.select().from(projectSkills).where(eq(projectSkills.userId, userId)),
    ]);

    const items = pRows.map((p) => ({
      ...p,
      milestones: mRows.filter((m) => m.projectId === p.id),
      updates: uRows.filter((u) => u.projectId === p.id),
      skillIds: psRows.filter((ps) => ps.projectId === p.id).map((ps) => ps.skillId),
    }));
    res.json({ items });
  } catch (error) {
    handleError(res, error, 'Failed to load projects.');
  }
});

apiRouter.post('/projects', async (req: AuthRequest, res) => {
  try {
    const parsed = projectSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid project data.', issues: parsed.error.flatten() }); return; }
    const { skillIds, ...projectData } = parsed.data;
    const [created] = await db.insert(projects).values({ userId: req.dbUserId!, ...projectData }).returning();
    if (skillIds && skillIds.length) {
      for (const skillId of skillIds) {
        const [ownedSkill] = await db.select({ id: skills.id }).from(skills).where(and(eq(skills.id, skillId), eq(skills.userId, req.dbUserId!)));
        if (ownedSkill) {
          await db.insert(projectSkills).values({ projectId: created.id, skillId, userId: req.dbUserId! }).onConflictDoNothing();
        }
      }
    }
    await recordAudit(req.dbUserId!, 'CREATE', 'project', created.id);
    res.status(201).json({ item: { ...created, milestones: [], updates: [], skillIds: skillIds ?? [] } });
  } catch (error) {
    handleError(res, error, 'Failed to create project.');
  }
});

apiRouter.patch('/projects/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = projectSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid project update.' }); return; }
    const { skillIds: _ignored, ...projectData } = parsed.data;
    const [updated] = await db
      .update(projects)
      .set({ ...projectData, updatedAt: new Date() })
      .where(and(eq(projects.id, id), eq(projects.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Project not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'project', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update project.');
  }
});

apiRouter.delete('/projects/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(projects).where(and(eq(projects.id, id), eq(projects.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Project not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'project', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete project.');
  }
});

apiRouter.post('/projects/:projectId/milestones', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.projectId));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const [p] = await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, req.dbUserId!)));
    if (!p) { res.status(404).json({ error: 'Project not found.' }); return; }
    const parsed = projectMilestoneSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid milestone data.' }); return; }
    const [created] = await db.insert(projectMilestones).values({ userId: req.dbUserId!, projectId, ...parsed.data }).returning();
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to add project milestone.');
  }
});

apiRouter.patch('/projects/:projectId/milestones/:milestoneId', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.projectId));
    const milestoneId = parseUuid(String(req.params.milestoneId));
    if (!projectId || !milestoneId) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = projectMilestoneSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid update.' }); return; }
    const [updated] = await db
      .update(projectMilestones)
      .set({
        ...parsed.data,
        completedAt: parsed.data.isCompleted ? new Date() : parsed.data.isCompleted === false ? null : undefined,
      })
      .where(and(eq(projectMilestones.id, milestoneId), eq(projectMilestones.projectId, projectId), eq(projectMilestones.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Milestone not found.' }); return; }
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update project milestone.');
  }
});

apiRouter.post('/projects/:projectId/updates', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.projectId));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const [p] = await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, req.dbUserId!)));
    if (!p) { res.status(404).json({ error: 'Project not found.' }); return; }
    const parsed = projectUpdateSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid project update.' }); return; }
    const [created] = await db.insert(projectUpdates).values({ userId: req.dbUserId!, projectId, ...parsed.data }).returning();
    await db.update(projects).set({ updatedAt: new Date() }).where(and(eq(projects.id, projectId), eq(projects.userId, req.dbUserId!)));
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to post project update.');
  }
});

// ---------- Daily Activities & Offline Sync ----------

apiRouter.get('/activities', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(activities)
      .where(eq(activities.userId, req.dbUserId!))
      .orderBy(desc(activities.activityDate), desc(activities.createdAt));
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load activities.');
  }
});

apiRouter.post('/activities', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = activitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid activity data.', issues: parsed.error.flatten() });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(parsed.data.activityDate)) {
      res.status(400).json({ error: 'activityDate must use YYYY-MM-DD format.' });
      return;
    }
    const { clientDraftId: rawDraftId, baseUpdatedAt: _ignoreBase, ...activityData } = parsed.data;
    const scopedDraftId = rawDraftId
      ? rawDraftId.startsWith(`${userId}:`)
        ? rawDraftId
        : `${userId}:${rawDraftId}`
      : null;

    if (scopedDraftId) {
      const [inserted] = await db
        .insert(activities)
        .values({ userId, ...activityData, clientDraftId: scopedDraftId })
        .onConflictDoNothing({ target: activities.clientDraftId })
        .returning();

      if (!inserted) {
        const [existing] = await db
          .select()
          .from(activities)
          .where(and(eq(activities.userId, userId), eq(activities.clientDraftId, scopedDraftId)))
          .limit(1);
        if (existing) {
          res.status(200).json({ id: existing.id, item: existing, duplicate: true });
          return;
        }
        res.status(409).json({ error: 'Duplicate activity identifier conflict.' });
        return;
      }

      await recordAudit(userId, 'CREATE', 'activity', inserted.id);
      res.status(201).json({ id: inserted.id, item: inserted, duplicate: false });
      return;
    }

    const [created] = await db
      .insert(activities)
      .values({ userId, ...activityData, clientDraftId: null })
      .returning();
    await recordAudit(userId, 'CREATE', 'activity', created.id);
    res.status(201).json({ id: created.id, item: created, duplicate: false });
  } catch (error) {
    handleError(res, error, 'Failed to log activity.');
  }
});

apiRouter.post('/activities/sync', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const drafts = Array.isArray(req.body?.drafts) ? req.body.drafts : [];
    const synced: string[] = [];
    const results: Array<{ clientDraftId: string; id: string; status: 'applied' | 'duplicate' }> = [];
    const failed: { clientDraftId: string; error: string }[] = [];

    for (const draft of drafts.slice(0, 50)) {
      const parsed = activitySchema.safeParse(draft);
      const draftId = typeof draft?.clientDraftId === 'string' ? draft.clientDraftId.trim() : '';
      if (!parsed.success || !draftId || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.data.activityDate)) {
        failed.push({ clientDraftId: draftId || 'unknown', error: 'Validation failed' });
        continue;
      }
      const scopedDraftId = draftId.startsWith(`${userId}:`) ? draftId : `${userId}:${draftId}`;
      const { clientDraftId: _c, baseUpdatedAt: _b, ...cleanData } = parsed.data;
      try {
        const [inserted] = await db
          .insert(activities)
          .values({ userId, ...cleanData, clientDraftId: scopedDraftId })
          .onConflictDoNothing({ target: activities.clientDraftId })
          .returning({ id: activities.id });

        if (inserted) {
          synced.push(draftId);
          results.push({ clientDraftId: draftId, id: inserted.id, status: 'applied' });
        } else {
          const [existing] = await db
            .select({ id: activities.id })
            .from(activities)
            .where(and(eq(activities.userId, userId), eq(activities.clientDraftId, scopedDraftId)))
            .limit(1);
          if (existing) {
            synced.push(draftId);
            results.push({ clientDraftId: draftId, id: existing.id, status: 'duplicate' });
          } else {
            failed.push({ clientDraftId: draftId, error: 'Identifier conflict' });
          }
        }
      } catch (err) {
        console.error('Offline draft sync error:', err);
        failed.push({ clientDraftId: draftId, error: 'Database write failed' });
      }
    }

    res.json({ synced, results, failed });
  } catch (error) {
    handleError(res, error, 'Failed to sync offline drafts.');
  }
});

apiRouter.patch('/activities/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = activitySchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid activity update.' }); return; }
    const { clientDraftId: _ignore, baseUpdatedAt, ...data } = parsed.data;
    if (baseUpdatedAt) {
      const [current] = await db
        .select()
        .from(activities)
        .where(and(eq(activities.id, id), eq(activities.userId, req.dbUserId!)));
      if (!current) { res.status(404).json({ error: 'Activity not found.' }); return; }
      const baseMs = Date.parse(baseUpdatedAt);
      if (!Number.isNaN(baseMs) && current.updatedAt.getTime() > baseMs + 1000) {
        res.status(409).json({ error: 'This record was updated on another device.', serverRecord: current });
        return;
      }
    }
    const [updated] = await db
      .update(activities)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(activities.id, id), eq(activities.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Activity not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'activity', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update activity.');
  }
});

apiRouter.delete('/activities/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(activities).where(and(eq(activities.id, id), eq(activities.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Activity not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'activity', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete activity.');
  }
});

// ---------- Achievements ----------

apiRouter.get('/achievements', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(achievements)
      .where(eq(achievements.userId, req.dbUserId!))
      .orderBy(desc(achievements.achievedDate));
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load achievements.');
  }
});

apiRouter.post('/achievements', async (req: AuthRequest, res) => {
  try {
    const parsed = achievementSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid achievement data.', issues: parsed.error.flatten() }); return; }
    const [created] = await db.insert(achievements).values({ userId: req.dbUserId!, ...parsed.data }).returning();
    await recordAudit(req.dbUserId!, 'CREATE', 'achievement', created.id);
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to create achievement.');
  }
});

apiRouter.patch('/achievements/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = achievementSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid achievement update.' }); return; }
    const [updated] = await db
      .update(achievements)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(achievements.id, id), eq(achievements.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Achievement not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'achievement', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update achievement.');
  }
});

apiRouter.delete('/achievements/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(achievements).where(and(eq(achievements.id, id), eq(achievements.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Achievement not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'achievement', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete achievement.');
  }
});

// ---------- Opportunities & Applications ----------

apiRouter.get('/opportunities', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [opps, apps] = await Promise.all([
      db.select().from(opportunities).where(eq(opportunities.userId, userId)).orderBy(desc(opportunities.createdAt)),
      db.select().from(applications).where(eq(applications.userId, userId)).orderBy(desc(applications.appliedDate)),
    ]);
    const items = opps.map((o) => ({
      ...o,
      applications: apps.filter((a) => a.opportunityId === o.id),
    }));
    res.json({ items });
  } catch (error) {
    handleError(res, error, 'Failed to load opportunities.');
  }
});

apiRouter.post('/opportunities', async (req: AuthRequest, res) => {
  try {
    const parsed = opportunitySchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid opportunity data.', issues: parsed.error.flatten() }); return; }
    const [created] = await db.insert(opportunities).values({ userId: req.dbUserId!, ...parsed.data }).returning();
    await recordAudit(req.dbUserId!, 'CREATE', 'opportunity', created.id);
    res.status(201).json({ item: { ...created, applications: [] } });
  } catch (error) {
    handleError(res, error, 'Failed to create opportunity.');
  }
});

apiRouter.patch('/opportunities/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = opportunitySchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid update.' }); return; }
    const [updated] = await db
      .update(opportunities)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(opportunities.id, id), eq(opportunities.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Opportunity not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'opportunity', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update opportunity.');
  }
});

apiRouter.delete('/opportunities/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(opportunities).where(and(eq(opportunities.id, id), eq(opportunities.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Opportunity not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'opportunity', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete opportunity.');
  }
});

apiRouter.post('/applications', async (req: AuthRequest, res) => {
  try {
    const parsed = applicationSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid application data.' }); return; }
    const [opp] = await db.select().from(opportunities).where(and(eq(opportunities.id, parsed.data.opportunityId), eq(opportunities.userId, req.dbUserId!)));
    if (!opp) { res.status(404).json({ error: 'Opportunity not found.' }); return; }
    if (parsed.data.resumeVersionId) {
      const [rv] = await db
        .select({ id: resumeVersions.id })
        .from(resumeVersions)
        .where(and(eq(resumeVersions.id, parsed.data.resumeVersionId), eq(resumeVersions.userId, req.dbUserId!)));
      if (!rv) { res.status(404).json({ error: 'Resume version not found.' }); return; }
    }
    const [created] = await db.insert(applications).values({ userId: req.dbUserId!, ...parsed.data }).returning();
    await db.update(opportunities).set({ status: 'Applied', updatedAt: new Date() }).where(and(eq(opportunities.id, opp.id), eq(opportunities.userId, req.dbUserId!)));
    await recordAudit(req.dbUserId!, 'CREATE', 'application', created.id);
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to record application.');
  }
});

// ---------- Communication ----------

apiRouter.get('/communication', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(communicationSessions)
      .where(eq(communicationSessions.userId, req.dbUserId!))
      .orderBy(desc(communicationSessions.sessionDate));
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load communication sessions.');
  }
});

apiRouter.post('/communication', async (req: AuthRequest, res) => {
  try {
    const parsed = communicationSessionSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid communication session.', issues: parsed.error.flatten() }); return; }
    const [created] = await db.insert(communicationSessions).values({ userId: req.dbUserId!, ...parsed.data }).returning();
    await recordAudit(req.dbUserId!, 'CREATE', 'communication_session', created.id);
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to log communication session.');
  }
});

apiRouter.patch('/communication/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = communicationSessionSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid session update.' }); return; }
    const [updated] = await db
      .update(communicationSessions)
      .set(parsed.data)
      .where(and(eq(communicationSessions.id, id), eq(communicationSessions.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Session not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'communication_session', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update session.');
  }
});

apiRouter.delete('/communication/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(communicationSessions).where(and(eq(communicationSessions.id, id), eq(communicationSessions.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Session not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'communication_session', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete session.');
  }
});

// ---------- Networking & Outreach ----------

apiRouter.get('/contacts', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [cRows, oRows] = await Promise.all([
      db.select().from(contacts).where(eq(contacts.userId, userId)).orderBy(desc(contacts.createdAt)),
      db.select().from(outreachRecords).where(eq(outreachRecords.userId, userId)).orderBy(desc(outreachRecords.outreachDate)),
    ]);
    const items = cRows.map((c) => ({
      ...c,
      outreach: oRows.filter((o) => o.contactId === c.id),
    }));
    res.json({ items });
  } catch (error) {
    handleError(res, error, 'Failed to load contacts.');
  }
});

apiRouter.post('/contacts', async (req: AuthRequest, res) => {
  try {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid contact data.', issues: parsed.error.flatten() }); return; }
    const [created] = await db.insert(contacts).values({ userId: req.dbUserId!, ...parsed.data }).returning();
    await recordAudit(req.dbUserId!, 'CREATE', 'contact', created.id);
    res.status(201).json({ item: { ...created, outreach: [] } });
  } catch (error) {
    handleError(res, error, 'Failed to create contact.');
  }
});

apiRouter.patch('/contacts/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = contactSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid contact update.' }); return; }
    const [updated] = await db
      .update(contacts)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(contacts.id, id), eq(contacts.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Contact not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'contact', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update contact.');
  }
});

apiRouter.delete('/contacts/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(contacts).where(and(eq(contacts.id, id), eq(contacts.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Contact not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'contact', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete contact.');
  }
});

apiRouter.post('/contacts/:contactId/outreach', async (req: AuthRequest, res) => {
  try {
    const contactId = parseUuid(String(req.params.contactId));
    if (!contactId) { res.status(400).json({ error: 'Invalid contact ID.' }); return; }
    const [c] = await db.select().from(contacts).where(and(eq(contacts.id, contactId), eq(contacts.userId, req.dbUserId!)));
    if (!c) { res.status(404).json({ error: 'Contact not found.' }); return; }
    const parsed = outreachSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid outreach data.' }); return; }
    const [created] = await db.insert(outreachRecords).values({ userId: req.dbUserId!, contactId, ...parsed.data }).returning();
    if (parsed.data.nextActionDate) {
      await db.update(contacts).set({ followUpDate: parsed.data.nextActionDate, updatedAt: new Date() }).where(and(eq(contacts.id, contactId), eq(contacts.userId, req.dbUserId!)));
    }
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to log outreach.');
  }
});

// ---------- Knowledge Vault ----------

apiRouter.get('/knowledge', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const rows = await db
      .select()
      .from(knowledgeItems)
      .where(eq(knowledgeItems.userId, userId))
      .orderBy(desc(knowledgeItems.isPinned), desc(knowledgeItems.updatedAt));
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load knowledge vault.');
  }
});

apiRouter.post('/knowledge', async (req: AuthRequest, res) => {
  try {
    const parsed = knowledgeItemSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid knowledge item.', issues: parsed.error.flatten() }); return; }
    const [created] = await db.insert(knowledgeItems).values({ userId: req.dbUserId!, ...parsed.data }).returning();
    await recordAudit(req.dbUserId!, 'CREATE', 'knowledge_item', created.id);
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to create knowledge item.');
  }
});

apiRouter.patch('/knowledge/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = knowledgeItemSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid update.' }); return; }
    const [updated] = await db
      .update(knowledgeItems)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(knowledgeItems.id, id), eq(knowledgeItems.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Item not found.' }); return; }
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update knowledge item.');
  }
});

apiRouter.delete('/knowledge/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(knowledgeItems).where(and(eq(knowledgeItems.id, id), eq(knowledgeItems.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Item not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'knowledge_item', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete knowledge item.');
  }
});

// ---------- Resumes ----------

apiRouter.get('/resumes', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(resumeVersions)
      .where(eq(resumeVersions.userId, req.dbUserId!))
      .orderBy(desc(resumeVersions.isPrimary), desc(resumeVersions.updatedAt));
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load resumes.');
  }
});

apiRouter.post('/resumes', async (req: AuthRequest, res) => {
  try {
    const parsed = resumeVersionSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid resume data.', issues: parsed.error.flatten() }); return; }
    if (parsed.data.isPrimary) {
      await db.update(resumeVersions).set({ isPrimary: false }).where(eq(resumeVersions.userId, req.dbUserId!));
    }
    const [created] = await db.insert(resumeVersions).values({ userId: req.dbUserId!, ...parsed.data }).returning();
    await recordAudit(req.dbUserId!, 'CREATE', 'resume_version', created.id);
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to create resume version.');
  }
});

apiRouter.get('/resumes/autofill', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [prof, edu, sk, proj, achs] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.userId, userId)),
      db.select().from(education).where(eq(education.userId, userId)).orderBy(desc(education.startDate)),
      db.select().from(skills).where(eq(skills.userId, userId)),
      db.select().from(projects).where(eq(projects.userId, userId)).orderBy(desc(projects.updatedAt)),
      db.select().from(achievements).where(eq(achievements.userId, userId)).orderBy(desc(achievements.achievedDate)),
    ]);

    const p = prof[0];
    const skillsByCategory = new Map<string, string[]>();
    for (const s of sk) {
      const list = skillsByCategory.get(s.category) ?? [];
      list.push(`${s.name} (${s.stage})`);
      skillsByCategory.set(s.category, list);
    }
    const skillsText = Array.from(skillsByCategory.entries())
      .map(([cat, names]) => `${cat}: ${names.join(', ')}`)
      .join('\n');

    const projectsText = proj
      .map((item) => {
        const tech = item.technologies.length ? ` [${item.technologies.join(', ')}]` : '';
        const body = item.outcomes || item.summary || item.description;
        return `• ${item.title}${tech} (${item.status})${body ? `\n  ${body}` : ''}`;
      })
      .join('\n\n');

    const educationText = edu
      .map((e) => {
        const dates = `${e.startDate || ''}${e.endDate ? ` – ${e.endDate}` : ''}`.trim();
        return `• ${e.degree}${e.fieldOfStudy ? ` in ${e.fieldOfStudy}` : ''}, ${e.institution}${dates ? ` (${dates})` : ''}${e.grade ? ` — ${e.grade}` : ''}`;
      })
      .join('\n');

    const achievementsText = achs
      .map((a) => `• ${a.title}${a.issuer ? ` — ${a.issuer}` : ''} (${a.achievedDate})`)
      .join('\n');

    res.json({
      targetRole: p?.targetRole || '',
      summary: p?.bio || p?.headline || '',
      sectionsJson: {
        skillsText,
        projectsText,
        educationText,
        achievementsText,
      },
    });
  } catch (error) {
    handleError(res, error, 'Failed to build resume autofill.');
  }
});

apiRouter.patch('/resumes/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = resumeVersionSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid resume update.' }); return; }
    if (parsed.data.isPrimary) {
      await db.update(resumeVersions).set({ isPrimary: false }).where(eq(resumeVersions.userId, req.dbUserId!));
    }
    const [updated] = await db
      .update(resumeVersions)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(resumeVersions.id, id), eq(resumeVersions.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Resume version not found.' }); return; }
    await recordAudit(req.dbUserId!, 'UPDATE', 'resume_version', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update resume version.');
  }
});

apiRouter.delete('/resumes/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db.delete(resumeVersions).where(and(eq(resumeVersions.id, id), eq(resumeVersions.userId, req.dbUserId!))).returning();
    if (!deleted.length) { res.status(404).json({ error: 'Resume version not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'resume_version', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete resume version.');
  }
});

// ---------- Private File Uploads & Previews ----------

apiRouter.get('/files', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : '';
    const entityIdRaw = typeof req.query.entityId === 'string' ? req.query.entityId : '';
    const conditions = [eq(uploadedFiles.userId, userId)];
    if (entityType) conditions.push(eq(uploadedFiles.entityType, entityType));
    if (entityIdRaw) {
      const parsedId = parseUuid(entityIdRaw);
      if (!parsedId) { res.status(400).json({ error: 'Invalid entity ID.' }); return; }
      conditions.push(eq(uploadedFiles.entityId, parsedId));
    }
    const rows = await db
      .select({
        id: uploadedFiles.id,
        entityType: uploadedFiles.entityType,
        entityId: uploadedFiles.entityId,
        fileName: uploadedFiles.fileName,
        mimeType: uploadedFiles.mimeType,
        sizeBytes: uploadedFiles.sizeBytes,
        createdAt: uploadedFiles.createdAt,
      })
      .from(uploadedFiles)
      .where(and(...conditions))
      .orderBy(desc(uploadedFiles.createdAt));
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load files.');
  }
});

apiRouter.post('/files', async (req: AuthRequest, res) => {
  try {
    const parsed = fileUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid file upload. Supported: PDF, PNG, JPEG, WebP, TXT, MD up to 5MB.', issues: parsed.error.flatten() });
      return;
    }
    const scopedMutId = parsed.data.clientMutationId
      ? `${req.dbUserId!}:${parsed.data.clientMutationId}`
      : null;
    if (scopedMutId) {
      const existing = await db
        .select()
        .from(syncMutations)
        .where(eq(syncMutations.clientMutationId, scopedMutId));
      if (existing.length > 0) {
        res.json({ duplicate: true, id: existing[0].entityId });
        return;
      }
    }
    const rawBase64 = parsed.data.dataBase64.includes(',')
      ? parsed.data.dataBase64.slice(parsed.data.dataBase64.indexOf(',') + 1)
      : parsed.data.dataBase64;
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'File must be between 1 byte and 5 MB.' });
      return;
    }
    const safeFileName = parsed.data.fileName.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 160);
    const [created] = await db
      .insert(uploadedFiles)
      .values({
        userId: req.dbUserId!,
        entityType: parsed.data.entityType,
        entityId: parsed.data.entityId ?? null,
        fileName: safeFileName,
        mimeType: parsed.data.mimeType,
        sizeBytes: buffer.length,
        dataBase64: rawBase64,
      })
      .returning({
        id: uploadedFiles.id,
        entityType: uploadedFiles.entityType,
        entityId: uploadedFiles.entityId,
        fileName: uploadedFiles.fileName,
        mimeType: uploadedFiles.mimeType,
        sizeBytes: uploadedFiles.sizeBytes,
        createdAt: uploadedFiles.createdAt,
      });
    if (scopedMutId) {
      await db
        .insert(syncMutations)
        .values({
          userId: req.dbUserId!,
          clientMutationId: scopedMutId,
          entityType: 'file',
          entityId: created.id,
          method: 'POST',
          responseStatus: 201,
        })
        .onConflictDoNothing({ target: syncMutations.clientMutationId });
    }
    await recordAudit(req.dbUserId!, 'UPLOAD_FILE', parsed.data.entityType, created.id, { fileName: safeFileName, sizeBytes: buffer.length });
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to store uploaded file.');
  }
});

apiRouter.get('/files/:id/content', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid file ID.' }); return; }
    const [fileRow] = await db
      .select()
      .from(uploadedFiles)
      .where(and(eq(uploadedFiles.id, id), eq(uploadedFiles.userId, req.dbUserId!)));
    if (!fileRow) { res.status(404).json({ error: 'File not found.' }); return; }
    const buffer = Buffer.from(fileRow.dataBase64, 'base64');
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', fileRow.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${disposition}; filename="${fileRow.fileName.replace(/"/g, '')}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (error) {
    handleError(res, error, 'Failed to retrieve file.');
  }
});

apiRouter.delete('/files/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid file ID.' }); return; }
    const deleted = await db
      .delete(uploadedFiles)
      .where(and(eq(uploadedFiles.id, id), eq(uploadedFiles.userId, req.dbUserId!)))
      .returning({ id: uploadedFiles.id });
    if (!deleted.length) { res.status(404).json({ error: 'File not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE_FILE', 'uploaded_file', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete file.');
  }
});

// ---------- Evidence & Audit Logs ----------

apiRouter.get('/evidence', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(evidenceItems)
      .where(eq(evidenceItems.userId, req.dbUserId!))
      .orderBy(desc(evidenceItems.capturedDate));
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load evidence items.');
  }
});

apiRouter.post('/evidence', async (req: AuthRequest, res) => {
  try {
    const parsed = evidenceItemSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid evidence data.', issues: parsed.error.flatten() }); return; }
    const { baseUpdatedAt: _b, ...data } = parsed.data;
    const historyJson = [{ at: new Date().toISOString(), action: 'Created', toStatus: data.status, note: data.notes ? data.notes.slice(0, 120) : '' }];
    const [created] = await db.insert(evidenceItems).values({ userId: req.dbUserId!, ...data, historyJson }).returning();
    if (data.entityType === 'achievement' && data.entityId) {
      await db
        .update(achievements)
        .set({ evidenceStatus: data.status, updatedAt: new Date() })
        .where(and(eq(achievements.id, data.entityId), eq(achievements.userId, req.dbUserId!)));
    }
    if (data.entityType === 'activity' && data.entityId) {
      await db
        .update(activities)
        .set({ evidenceStatus: data.status, isSelfReported: data.isSelfReported, updatedAt: new Date() })
        .where(and(eq(activities.id, data.entityId), eq(activities.userId, req.dbUserId!)));
    }
    await recordAudit(req.dbUserId!, 'CREATE', 'evidence_item', created.id);
    res.status(201).json({ item: created });
  } catch (error) {
    handleError(res, error, 'Failed to save evidence item.');
  }
});

apiRouter.patch('/evidence/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const parsed = evidenceItemSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid evidence update.' }); return; }
    const [current] = await db
      .select()
      .from(evidenceItems)
      .where(and(eq(evidenceItems.id, id), eq(evidenceItems.userId, req.dbUserId!)));
    if (!current) { res.status(404).json({ error: 'Evidence item not found.' }); return; }
    const { baseUpdatedAt: _b, ...data } = parsed.data;
    const prevHistory = Array.isArray(current.historyJson) ? current.historyJson : [];
    const nextStatus = data.status ?? current.status;
    const nextHistory = [
      ...prevHistory,
      {
        at: new Date().toISOString(),
        action: nextStatus !== current.status ? 'Status Changed' : 'Updated',
        fromStatus: current.status,
        toStatus: nextStatus,
      },
    ];
    const [updated] = await db
      .update(evidenceItems)
      .set({ ...data, historyJson: nextHistory, updatedAt: new Date() })
      .where(and(eq(evidenceItems.id, id), eq(evidenceItems.userId, req.dbUserId!)))
      .returning();
    if (updated.entityType === 'achievement' && updated.entityId && data.status) {
      await db
        .update(achievements)
        .set({ evidenceStatus: data.status, updatedAt: new Date() })
        .where(and(eq(achievements.id, updated.entityId), eq(achievements.userId, req.dbUserId!)));
    }
    if (updated.entityType === 'activity' && updated.entityId && data.status) {
      await db
        .update(activities)
        .set({ evidenceStatus: data.status, updatedAt: new Date() })
        .where(and(eq(activities.id, updated.entityId), eq(activities.userId, req.dbUserId!)));
    }
    await recordAudit(req.dbUserId!, 'UPDATE', 'evidence_item', id);
    res.json({ item: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update evidence item.');
  }
});

apiRouter.delete('/evidence/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const deleted = await db
      .delete(evidenceItems)
      .where(and(eq(evidenceItems.id, id), eq(evidenceItems.userId, req.dbUserId!)))
      .returning();
    if (!deleted.length) { res.status(404).json({ error: 'Evidence item not found.' }); return; }
    await recordAudit(req.dbUserId!, 'DELETE', 'evidence_item', id);
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete evidence item.');
  }
});

apiRouter.get('/audit-logs', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, req.dbUserId!))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load audit logs.');
  }
});

// ---------- Full Data Export ----------

apiRouter.get('/export', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [
      prof,
      edu,
      goals,
      milestones,
      sk,
      assess,
      learn,
      lSess,
      proj,
      pMile,
      pUpd,
      acts,
      achs,
      opps,
      apps,
      comm,
      cts,
      outs,
      know,
      resumes,
      evid,
      remPrefs,
      checkIns,
      dReviews,
      accReports,
      filesMeta,
      gStages,
      gConcepts,
      gDailyLogs,
      gDailyPlans,
      hTimeEntries,
      mUsageRecords,
      mUsageSettings,
    ] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.userId, userId)),
      db.select().from(education).where(eq(education.userId, userId)),
      db.select().from(careerGoals).where(eq(careerGoals.userId, userId)),
      db.select().from(goalMilestones).where(eq(goalMilestones.userId, userId)),
      db.select().from(skills).where(eq(skills.userId, userId)),
      db.select().from(skillAssessments).where(eq(skillAssessments.userId, userId)),
      db.select().from(learningRecords).where(eq(learningRecords.userId, userId)),
      db.select().from(learningSessions).where(eq(learningSessions.userId, userId)),
      db.select().from(projects).where(eq(projects.userId, userId)),
      db.select().from(projectMilestones).where(eq(projectMilestones.userId, userId)),
      db.select().from(projectUpdates).where(eq(projectUpdates.userId, userId)),
      db.select().from(activities).where(eq(activities.userId, userId)),
      db.select().from(achievements).where(eq(achievements.userId, userId)),
      db.select().from(opportunities).where(eq(opportunities.userId, userId)),
      db.select().from(applications).where(eq(applications.userId, userId)),
      db.select().from(communicationSessions).where(eq(communicationSessions.userId, userId)),
      db.select().from(contacts).where(eq(contacts.userId, userId)),
      db.select().from(outreachRecords).where(eq(outreachRecords.userId, userId)),
      db.select().from(knowledgeItems).where(eq(knowledgeItems.userId, userId)),
      db.select().from(resumeVersions).where(eq(resumeVersions.userId, userId)),
      db.select().from(evidenceItems).where(eq(evidenceItems.userId, userId)),
      db.select().from(reminderPreferences).where(eq(reminderPreferences.userId, userId)),
      db.select().from(hourlyCheckIns).where(eq(hourlyCheckIns.userId, userId)),
      db.select().from(dailyReviews).where(eq(dailyReviews.userId, userId)),
      db.select().from(accountabilityReports).where(eq(accountabilityReports.userId, userId)),
      db
        .select({
          id: uploadedFiles.id,
          entityType: uploadedFiles.entityType,
          entityId: uploadedFiles.entityId,
          fileName: uploadedFiles.fileName,
          mimeType: uploadedFiles.mimeType,
          sizeBytes: uploadedFiles.sizeBytes,
          createdAt: uploadedFiles.createdAt,
        })
        .from(uploadedFiles)
        .where(eq(uploadedFiles.userId, userId)),
      db.select().from(goalRoadmapStages).where(eq(goalRoadmapStages.userId, userId)),
      db.select().from(goalConcepts).where(eq(goalConcepts.userId, userId)),
      db.select().from(goalDailyLogs).where(eq(goalDailyLogs.userId, userId)),
      db.select().from(goalDailyPlans).where(eq(goalDailyPlans.userId, userId)),
      db.select().from(hourlyTimeEntries).where(eq(hourlyTimeEntries.userId, userId)),
      db.select().from(mobileUsageRecords).where(eq(mobileUsageRecords.userId, userId)),
      db.select().from(mobileUsageSettings).where(eq(mobileUsageSettings.userId, userId)),
    ]);

    await recordAudit(userId, 'EXPORT', 'account', userId);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="careeros-export-${toIsoDate(new Date())}.json"`);
    res.json({
      schemaVersion: '3.0',
      source: 'online-postgresql',
      exportedAt: new Date().toISOString(),
      profile: prof[0] ?? null,
      education: edu,
      careerGoals: goals,
      goalMilestones: milestones,
      goalRoadmapStages: gStages,
      goalConcepts: gConcepts,
      goalDailyLogs: gDailyLogs,
      goalDailyPlans: gDailyPlans,
      hourlyTimeEntries: hTimeEntries,
      mobileUsageRecords: mUsageRecords,
      mobileUsageSettings: mUsageSettings[0] ?? null,
      skills: sk,
      skillAssessments: assess,
      learningRecords: learn,
      learningSessions: lSess,
      projects: proj,
      projectMilestones: pMile,
      projectUpdates: pUpd,
      activities: acts,
      achievements: achs,
      opportunities: opps,
      applications: apps,
      communicationSessions: comm,
      contacts: cts,
      outreachRecords: outs,
      knowledgeItems: know,
      resumeVersions: resumes,
      evidenceItems: evid,
      reminderPreferences: remPrefs[0] ?? null,
      hourlyCheckIns: checkIns,
      dailyReviews: dReviews,
      accountabilityReports: accReports,
      uploadedFilesMetadata: filesMeta,
    });
  } catch (error) {
    handleError(res, error, 'Failed to export data.');
  }
});

// ---------- AI Career Assistant ----------

apiRouter.get('/ai/history', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(aiGenerations)
      .where(eq(aiGenerations.userId, req.dbUserId!))
      .orderBy(desc(aiGenerations.createdAt))
      .limit(25);
    res.json({ items: rows });
  } catch (error) {
    handleError(res, error, 'Failed to load AI history.');
  }
});

apiRouter.post('/ai/assist', async (req: AuthRequest, res) => {
  try {
    const parsed = aiAssistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI request.', issues: parsed.error.flatten() });
      return;
    }
    const userId = req.dbUserId!;
    const { mode, targetRole, projectId, jobDescription, question, notes, engine } = parsed.data;

    const [prof, sk, proj, achs, acts, learn, goals, comms, concepts, ttRows, devIntel] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.userId, userId)),
      db.select().from(skills).where(eq(skills.userId, userId)),
      db.select().from(projects).where(eq(projects.userId, userId)),
      db.select().from(achievements).where(eq(achievements.userId, userId)),
      db.select().from(activities).where(eq(activities.userId, userId)).orderBy(desc(activities.activityDate)).limit(40),
      db.select().from(learningRecords).where(eq(learningRecords.userId, userId)),
      db.select().from(careerGoals).where(eq(careerGoals.userId, userId)),
      db.select().from(communicationSessions).where(eq(communicationSessions.userId, userId)).orderBy(desc(communicationSessions.sessionDate)).limit(10),
      db.select().from(goalConcepts).where(eq(goalConcepts.userId, userId)).limit(120),
      db.select().from(hourlyTimeEntries).where(eq(hourlyTimeEntries.userId, userId)).orderBy(desc(hourlyTimeEntries.entryDate)).limit(200),
      getDevIntelligenceContextForAI(userId),
    ]);

    const selectedProject = projectId ? proj.find((p) => p.id === projectId) : undefined;
    const projTitleMap = new Map(proj.map((p) => [p.id, p.title]));
    const devRaw = devIntel as Record<string, unknown> | null;
    const offlineCtx: OfflineAiContext = {
      todayDate: getIstIsoDate(new Date()),
      profile: prof[0]
        ? { fullName: prof[0].fullName, headline: prof[0].headline, targetRole: targetRole || prof[0].targetRole, bio: prof[0].bio }
        : null,
      skills: sk.map((s) => ({ name: s.name, category: s.category, stage: s.stage, targetStage: s.targetStage })),
      projects: (selectedProject ? [selectedProject] : proj.slice(0, 20)).map((p) => ({
        id: p.id,
        title: p.title,
        status: p.status,
        technologies: p.technologies,
        summary: p.summary,
        description: p.description,
        challenges: p.challenges,
        outcomes: p.outcomes,
        testingNotes: p.testingNotes,
      })),
      achievements: achs.slice(0, 20).map((a) => ({ title: a.title, type: a.type, issuer: a.issuer, date: a.achievedDate })),
      recentActivities: acts.map((a) => ({
        date: a.activityDate,
        category: a.category,
        title: a.title,
        minutes: a.durationMinutes,
        isSelfReported: a.isSelfReported,
        accomplishments: a.accomplishments,
      })),
      learningRecords: learn.slice(0, 20).map((l) => ({ title: l.title, category: l.category, status: l.status })),
      roadmapConceptsSummary: {
        totalLoaded: concepts.length,
        completed: concepts.filter((c) => c.status === 'Completed').map((c) => c.title).slice(0, 30),
        inProgress: concepts
          .filter((c) => c.status !== 'Not Started' && c.status !== 'Completed')
          .map((c) => ({ title: c.title, status: c.status }))
          .slice(0, 30),
      },
      goals: goals
        .filter((g) => g.status === 'Active')
        .map((g) => ({ title: g.title, priority: g.priority, progressPct: g.progressPct, targetDate: g.targetDate, status: g.status })),
      communicationPractice: comms.map((c) => ({
        date: c.sessionDate,
        type: c.type,
        topic: c.topic,
        confidence: c.confidenceRating,
      })),
      timeEntries: ttRows.map((e) => ({
        entryDate: e.entryDate,
        category: e.category,
        activityName: e.activityName,
        durationMinutes: e.durationMinutes,
        entryStatus: e.entryStatus,
        linkedProjectTitle: e.linkedProjectId ? projTitleMap.get(e.linkedProjectId) : undefined,
      })),
      developmentIntelligence: {
        todayCodingMinutes: typeof devRaw?.todayCodingMinutes === 'number' ? devRaw.todayCodingMinutes : 0,
        totalCodingMinutes: typeof devRaw?.totalCodingMinutes === 'number' ? devRaw.totalCodingMinutes : 0,
        commitsCount: Array.isArray(devRaw?.recentCommits) ? devRaw.recentCommits.length : 0,
        connectedWorkspaces: Array.isArray(devRaw?.connectedWorkspaces) ? devRaw.connectedWorkspaces.length : 0,
        incompleteFeatures: Array.isArray(devRaw?.incompleteFeatures)
          ? (devRaw.incompleteFeatures as Array<{ projectTitle?: string; title?: string; status?: string }>).map((f) => ({
              projectTitle: f.projectTitle || 'Project',
              title: f.title || 'Feature',
              status: f.status || 'Needs review',
            }))
          : [],
      },
    };

    const wantsCloud = engine === 'cloud' && Boolean(process.env.GEMINI_API_KEY);
    let outputText = '';
    let engineUsed: 'offline' | 'cloud' = 'offline';

    if (wantsCloud) {
      try {
        const context = JSON.stringify(offlineCtx, null, 2);
        const taskPrompts: Record<string, string> = {
          career_coach: `Answer the user's specific question strictly using their real CareerOS learning goals, roadmap concepts, project features, coding sessions, daily dev reports, and practical skill mappings.\n\nUSER QUESTION:\n${question || notes || 'What did I accomplish recently and what should I focus on next?'}`,
          progress_summary: `Provide an honest, evidence-backed career progress summary using ONLY the user's persisted records below.`,
          skill_gap: `Analyze the user's recorded skills, projects, feature evidence, and learning records against the target role "${targetRole || prof[0]?.targetRole || 'Software Engineer'}".`,
          project_docs: `Draft crisp, structured portfolio documentation strictly from the selected project record(s).`,
          resume_bullets: `Draft concise, impact-oriented resume bullet points strictly grounded in the user's recorded projects and achievements.`,
          jd_compare: `Compare the user's recorded skills, projects, and achievements against the provided Job Description.\n\nJOB DESCRIPTION:\n${jobDescription || 'Not provided'}`,
        };
        outputText = await runCareerAI(`${taskPrompts[mode]}\n${notes ? `\nUSER NOTES:\n${notes}\n` : ''}\nPERSISTED CAREEROS RECORDS:\n${context}`);
        engineUsed = 'cloud';
      } catch {
        outputText = runOfflineCareerAI({ mode, question, targetRole, projectId, jobDescription, notes, context: offlineCtx });
        engineUsed = 'offline';
      }
    } else {
      outputText = runOfflineCareerAI({ mode, question, targetRole, projectId, jobDescription, notes, context: offlineCtx });
      engineUsed = 'offline';
    }

    const [saved] = await db
      .insert(aiGenerations)
      .values({
        userId,
        mode,
        promptSummary: (question || targetRole || selectedProject?.title || (jobDescription ? jobDescription.slice(0, 100) : mode)).slice(0, 140),
        outputText,
      })
      .returning();

    await recordAudit(userId, 'AI_GENERATE', 'ai_generation', saved.id, { mode, engineUsed });
    res.json({ item: saved, engineUsed, offlineReady: true });
  } catch (error) {
    console.error('AI assist error:', error);
    const msg = error instanceof Error ? error.message : 'Failed to generate AI insight.';
    res.status(500).json({ error: msg });
  }
});
