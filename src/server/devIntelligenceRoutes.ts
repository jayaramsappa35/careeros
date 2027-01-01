import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  activities,
  careerGoals,
  codeAnalysisRuns,
  codeEvidence,
  developmentEvents,
  developmentSessions,
  devTrackerTokens,
  featureDependencies,
  goalConcepts,
  hourlyTimeEntries,
  learningProjectMappings,
  learningSessions,
  projectDailyReports,
  projectFeatures,
  projectIssues,
  projectModules,
  projectProgressSnapshots,
  projectRepositories,
  projectRequirements,
  projects,
  skills,
  testExecutionRecords,
  users,
} from '../db/schema.ts';
import { projectWorkspaces } from '../db/schema.ts';
import { getIstIsoDate } from '../lib/dateUtils.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { recordAudit } from './audit.ts';
import { runCareerAIJson } from './gemini.ts';
import { runLocalCodeAnalysis } from '../lib/offlineAiEngine.ts';
import { buildLaptopWatcherScript } from './watcherScript.ts';
import {
  computeProjectProgress,
  deriveScoresFromStatus,
  FEATURE_STATUSES,
  inferLearningCategory,
  LEARNING_EVIDENCE_STAGES,
  type FeatureStatus,
} from './progressEngine.ts';
import { isSensitiveFilePath, redactSecrets } from './secretRedactor.ts';

export const devTrackerIngestRouter = Router();
export const devIntelligenceRouter = Router();

const uuidSchema = z.string().uuid();
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const featureStatusSchema = z.enum(FEATURE_STATUSES);
const evidenceStageSchema = z.enum(LEARNING_EVIDENCE_STAGES);

interface TrackerAuthRequest extends Request {
  trackerUserId?: string;
  trackerTokenId?: string;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseUuid(raw: string): string | null {
  const r = uuidSchema.safeParse(raw);
  return r.success ? r.data : null;
}

function safeRemoteUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('git@')) return trimmed.slice(0, 300);
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return `${parsed.origin}${parsed.pathname}`.slice(0, 300);
    }
    return '';
  } catch {
    return '';
  }
}

function extractRepoSlug(remoteUrl: string): string {
  if (!remoteUrl) return '';
  const m = remoteUrl.match(/github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/i);
  if (m) return m[1];
  const tail = remoteUrl.replace(/\.git$/i, '').split('/').filter(Boolean);
  return tail.length >= 2 ? `${tail[tail.length - 2]}/${tail[tail.length - 1]}` : '';
}

function getIstHourSlot(date: Date): number {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  });
  const h = Number(fmt.format(date));
  return Number.isFinite(h) ? Math.max(0, Math.min(23, h)) : 0;
}

const requireTrackerAuth = async (
  req: TrackerAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const raw = req.headers['x-careeros-tracker-token'];
  const bearer = req.headers.authorization;
  const token =
    typeof raw === 'string' && raw.trim()
      ? raw.trim()
      : bearer && bearer.startsWith('Bearer cos_trk_')
        ? bearer.slice('Bearer '.length).trim()
        : '';

  if (!token || token.length < 24 || !token.startsWith('cos_trk_')) {
    res.status(401).json({ error: 'Missing or invalid CareerOS tracker token.' });
    return;
  }

  try {
    const tokenHash = hashToken(token);
    const [row] = await db
      .select({ id: devTrackerTokens.id, userId: devTrackerTokens.userId, isRevoked: devTrackerTokens.isRevoked })
      .from(devTrackerTokens)
      .where(eq(devTrackerTokens.tokenHash, tokenHash))
      .limit(1);

    if (!row || row.isRevoked) {
      res.status(401).json({ error: 'Tracker token is invalid or has been revoked.' });
      return;
    }

    const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.id, row.userId)).limit(1);
    if (!owner) {
      res.status(401).json({ error: 'Associated user account not found.' });
      return;
    }

    req.trackerUserId = row.userId;
    req.trackerTokenId = row.id;

    db.update(devTrackerTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(devTrackerTokens.id, row.id))
      .catch(() => {});

    next();
  } catch (err) {
    console.error('Tracker auth error:', err);
    res.status(500).json({ error: 'Could not verify tracker token.' });
  }
};

async function recordProgressSnapshot(
  userId: string,
  projectId: string,
  reason: string,
): Promise<{ previousPct: number; currentPct: number; progress: ReturnType<typeof computeProjectProgress> }> {
  const [fRows, mRows, prevSnaps] = await Promise.all([
    db.select().from(projectFeatures).where(and(eq(projectFeatures.userId, userId), eq(projectFeatures.projectId, projectId))),
    db.select().from(projectModules).where(and(eq(projectModules.userId, userId), eq(projectModules.projectId, projectId))),
    db
      .select({ overallPct: projectProgressSnapshots.overallPct })
      .from(projectProgressSnapshots)
      .where(and(eq(projectProgressSnapshots.userId, userId), eq(projectProgressSnapshots.projectId, projectId)))
      .orderBy(desc(projectProgressSnapshots.createdAt))
      .limit(1),
  ]);

  const progress = computeProjectProgress(
    fRows.map((f) => ({
      id: f.id,
      moduleId: f.moduleId,
      status: f.status,
      weight: f.weight,
      implementationScore: f.implementationScore,
      testingScore: f.testingScore,
      verificationScore: f.verificationScore,
      evidenceCount: f.evidenceCount,
    })),
    mRows.map((m) => ({ id: m.id, name: m.name, weight: m.weight })),
  );

  const previousPct = prevSnaps[0]?.overallPct ?? 0;
  const today = getIstIsoDate(new Date());

  await db.insert(projectProgressSnapshots).values({
    userId,
    projectId,
    snapshotDate: today,
    overallPct: progress.overallPct,
    implementationPct: progress.implementationPct,
    testingPct: progress.testingPct,
    verificationPct: progress.verificationPct,
    totalFeatures: progress.totalFeatures,
    verifiedFeatures: progress.verifiedCount,
    pendingFeatures: progress.pendingCount,
    blockedFeatures: progress.blockedCount,
    confidenceLevel: progress.confidenceLevel,
    reason: reason.slice(0, 200),
  });

  return { previousPct, currentPct: progress.overallPct, progress };
}

async function generateDailyReportForProject(userId: string, projectId: string, reportDate: string) {
  const [proj] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  if (!proj) return null;

  const [events, sessions, tests, issues, snaps, fRows, mRows] = await Promise.all([
    db
      .select()
      .from(developmentEvents)
      .where(
        and(
          eq(developmentEvents.userId, userId),
          eq(developmentEvents.projectId, projectId),
          eq(developmentEvents.eventDate, reportDate),
        ),
      )
      .orderBy(desc(developmentEvents.occurredAt)),
    db
      .select()
      .from(developmentSessions)
      .where(
        and(
          eq(developmentSessions.userId, userId),
          eq(developmentSessions.projectId, projectId),
          eq(developmentSessions.sessionDate, reportDate),
        ),
      ),
    db
      .select()
      .from(testExecutionRecords)
      .where(
        and(
          eq(testExecutionRecords.userId, userId),
          eq(testExecutionRecords.projectId, projectId),
          eq(testExecutionRecords.runDate, reportDate),
        ),
      ),
    db
      .select()
      .from(projectIssues)
      .where(and(eq(projectIssues.userId, userId), eq(projectIssues.projectId, projectId))),
    db
      .select()
      .from(projectProgressSnapshots)
      .where(and(eq(projectProgressSnapshots.userId, userId), eq(projectProgressSnapshots.projectId, projectId)))
      .orderBy(desc(projectProgressSnapshots.createdAt))
      .limit(10),
    db.select().from(projectFeatures).where(and(eq(projectFeatures.userId, userId), eq(projectFeatures.projectId, projectId))),
    db.select().from(projectModules).where(and(eq(projectModules.userId, userId), eq(projectModules.projectId, projectId))),
  ]);

  const filesCreatedCount = events.filter((e) => e.eventType === 'file_created').length;
  const filesModifiedCount = events.filter((e) => e.eventType === 'file_modified').length;
  const filesDeletedCount = events.filter((e) => e.eventType === 'file_deleted').length;
  const commitsCount = events.filter((e) => e.eventType === 'git_commit').length;
  const activeMinutes = sessions.reduce((s, x) => s + x.activeMinutes, 0);
  const testsExecutedCount = tests.reduce((s, x) => s + x.totalTests, 0);
  const testsPassedCount = tests.reduce((s, x) => s + x.passedTests, 0);

  const progress = computeProjectProgress(
    fRows.map((f) => ({
      id: f.id,
      moduleId: f.moduleId,
      status: f.status,
      weight: f.weight,
      implementationScore: f.implementationScore,
      testingScore: f.testingScore,
      verificationScore: f.verificationScore,
      evidenceCount: f.evidenceCount,
    })),
    mRows.map((m) => ({ id: m.id, name: m.name, weight: m.weight })),
  );

  const prevSnap = snaps.find((s) => s.snapshotDate < reportDate) || snaps[snaps.length - 1];
  const progressPreviousPct = prevSnap ? prevSnap.overallPct : progress.overallPct;
  const progressCurrentPct = progress.overallPct;

  const touchedFiles = Array.from(new Set(events.map((e) => e.filePath).filter(Boolean))).slice(0, 20);
  const commitLines = events
    .filter((e) => e.eventType === 'git_commit' && e.commitMessage)
    .map((e) => `Commit \`${(e.commitSha || '').slice(0, 7)}\`: ${e.commitMessage}`);
  const activitiesList: string[] = [];
  if (filesCreatedCount > 0) activitiesList.push(`Created ${filesCreatedCount} source file(s)`);
  if (filesModifiedCount > 0) activitiesList.push(`Modified ${filesModifiedCount} source file(s)`);
  if (filesDeletedCount > 0) activitiesList.push(`Deleted ${filesDeletedCount} file(s)`);
  for (const cl of commitLines.slice(0, 6)) activitiesList.push(cl);
  if (testsExecutedCount > 0) activitiesList.push(`Executed ${testsExecutedCount} tests (${testsPassedCount} passed)`);
  if (touchedFiles.length > 0) activitiesList.push(`Key files: ${touchedFiles.slice(0, 6).join(', ')}`);

  const modulesAffected = mRows
    .filter((m) => events.some((e) => e.filePath.toLowerCase().includes(m.name.toLowerCase().split(' ')[0])))
    .map((m) => m.name);

  const featuresWorkedOn = fRows
    .filter((f) => f.status === 'In development' || f.status === 'Partially implemented' || f.status === 'Implemented' || f.status === 'Tested')
    .slice(0, 10)
    .map((f) => `${f.title} (${f.status})`);

  const openIssues = issues.filter((i) => i.status !== 'Resolved').map((i) => `[${i.severity}] ${i.title}`);

  const md = [
    `## Daily Development Report — ${proj.title} (${reportDate})`,
    '',
    '### Sessions & Effort',
    `- Coding sessions: ${sessions.length} (${activeMinutes} active mins)`,
    `- Files: +${filesCreatedCount} created · ${filesModifiedCount} modified · -${filesDeletedCount} deleted`,
    `- Git commits detected: ${commitsCount}`,
    `- Tests executed: ${testsExecutedCount} (${testsPassedCount} passed)`,
    '',
    '### Project Progress',
    `- Previous: ${progressPreviousPct}%`,
    `- Current: ${progressCurrentPct}% (Implementation ${progress.implementationPct}% · Testing ${progress.testingPct}% · Verification ${progress.verificationPct}%)`,
    `- Confidence: ${progress.confidenceLevel}`,
    '',
    activitiesList.length ? `### Recorded Activities\n${activitiesList.map((a) => `- ${a}`).join('\n')}` : '### Recorded Activities\n- No development events recorded for this date.',
    openIssues.length ? `\n### Open Issues\n${openIssues.map((i) => `- ${i}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const [saved] = await db
    .insert(projectDailyReports)
    .values({
      userId,
      projectId,
      reportDate,
      sessionsCount: sessions.length,
      activeMinutes,
      filesCreatedCount,
      filesModifiedCount,
      filesDeletedCount,
      commitsCount,
      testsExecutedCount,
      testsPassedCount,
      modulesAffectedJson: modulesAffected,
      featuresWorkedOnJson: featuresWorkedOn,
      activitiesJson: activitiesList,
      issuesJson: openIssues,
      progressPreviousPct,
      progressCurrentPct,
      reportMarkdown: md,
      generatedAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [projectDailyReports.userId, projectDailyReports.projectId, projectDailyReports.reportDate],
      set: {
        sessionsCount: sessions.length,
        activeMinutes,
        filesCreatedCount,
        filesModifiedCount,
        filesDeletedCount,
        commitsCount,
        testsExecutedCount,
        testsPassedCount,
        modulesAffectedJson: modulesAffected,
        featuresWorkedOnJson: featuresWorkedOn,
        activitiesJson: activitiesList,
        issuesJson: openIssues,
        progressPreviousPct,
        progressCurrentPct,
        reportMarkdown: md,
        updatedAt: new Date(),
      },
    })
    .returning();

  return saved;
}

// ── Shared AI Codebase Analysis runner (consent-gated!) ──────────────────────

const analyzePayloadSchema = z.object({
  triggerSource: z.enum(['manual', 'vscode', 'git']).default('manual'),
  commitSha: z.string().trim().max(64).default(''),
  fileTree: z.array(z.string().trim().max(300)).max(400).default([]),
  codeSnippets: z
    .array(
      z.object({
        path: z.string().trim().max(300),
        content: z.string().max(15000),
      }),
    )
    .max(25)
    .default([]),
  gitDiffSummary: z.string().max(12000).default(''),
  testSummary: z.string().max(4000).default(''),
});

async function runProjectCodeAnalysis(
  userId: string,
  projectId: string,
  rawPayload: z.infer<typeof analyzePayloadSchema>,
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const [proj] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  if (!proj) return { statusCode: 404, body: { error: 'Project not found.' } };

  const wsRows = await db
    .select()
    .from(projectWorkspaces)
    .where(and(eq(projectWorkspaces.userId, userId), eq(projectWorkspaces.projectId, projectId)));

  // Require explicit consent before external AI processing of source code snippets
  const hasCodeContent = rawPayload.codeSnippets.length > 0 || rawPayload.gitDiffSummary.trim().length > 0;
  const hasConsent = wsRows.some((w) => w.aiCodeConsent);
  if (hasCodeContent && !hasConsent) {
    return {
      statusCode: 403,
      body: {
        error: 'Enable "Allow AI analysis of redacted code snippets" in this project\'s Workspace & Privacy settings before running AI code analysis.',
        requiresConsent: true,
      },
    };
  }

  const startedAt = Date.now();
  let secretsRedacted = 0;

  // Filter sensitive paths and redact secrets strictly before storing or calling Gemini
  const safeTree = rawPayload.fileTree.filter((p) => !isSensitiveFilePath(p));
  const safeSnippets = rawPayload.codeSnippets
    .filter((s) => !isSensitiveFilePath(s.path))
    .map((s) => {
      const r = redactSecrets(s.content);
      secretsRedacted += r.redactedCount;
      return { path: s.path, content: r.sanitized.slice(0, 4000) };
    });

  const safeDiffRes = redactSecrets(rawPayload.gitDiffSummary);
  secretsRedacted += safeDiffRes.redactedCount;
  const safeTestRes = redactSecrets(rawPayload.testSummary);
  secretsRedacted += safeTestRes.redactedCount;

  const [fRows, mRows, reqRows, recentEvents, recentTests] = await Promise.all([
    db.select().from(projectFeatures).where(and(eq(projectFeatures.userId, userId), eq(projectFeatures.projectId, projectId))),
    db.select().from(projectModules).where(and(eq(projectModules.userId, userId), eq(projectModules.projectId, projectId))),
    db.select().from(projectRequirements).where(and(eq(projectRequirements.userId, userId), eq(projectRequirements.projectId, projectId))),
    db
      .select()
      .from(developmentEvents)
      .where(and(eq(developmentEvents.userId, userId), eq(developmentEvents.projectId, projectId)))
      .orderBy(desc(developmentEvents.occurredAt))
      .limit(40),
    db
      .select()
      .from(testExecutionRecords)
      .where(and(eq(testExecutionRecords.userId, userId), eq(testExecutionRecords.projectId, projectId)))
      .orderBy(desc(testExecutionRecords.createdAt))
      .limit(10),
  ]);

  const beforeProgress = computeProjectProgress(
    fRows.map((f) => ({
      id: f.id,
      moduleId: f.moduleId,
      status: f.status,
      weight: f.weight,
      implementationScore: f.implementationScore,
      testingScore: f.testingScore,
      verificationScore: f.verificationScore,
      evidenceCount: f.evidenceCount,
    })),
    mRows.map((m) => ({ id: m.id, name: m.name, weight: m.weight })),
  );

  const analysisContext = {
    project: {
      title: proj.title,
      summary: proj.summary,
      description: proj.description,
      technologies: proj.technologies,
      testingNotes: proj.testingNotes,
    },
    requirements: reqRows.map((r) => ({ title: r.title, problemStatement: r.problemStatement, priority: r.priority })),
    modules: mRows.map((m) => ({ id: m.id, name: m.name })),
    features: fRows.map((f) => ({
      id: f.id,
      title: f.title,
      description: f.description,
      currentStatus: f.status,
      weight: f.weight,
      acceptanceCriteria: f.acceptanceCriteriaJson,
    })),
    fileTree: safeTree.slice(0, 200),
    codeSnippets: safeSnippets,
    gitDiffSummary: safeDiffRes.sanitized.slice(0, 6000),
    testSummary: safeTestRes.sanitized.slice(0, 2000),
    recentEvents: recentEvents.map((e) => ({
      date: e.eventDate,
      type: e.eventType,
      filePath: e.filePath,
      commitSha: e.commitSha,
      commitMessage: e.commitMessage,
    })),
    recentTestRuns: recentTests.map((t) => ({
      date: t.runDate,
      suite: t.suiteName,
      total: t.totalTests,
      passed: t.passedTests,
      failed: t.failedTests,
    })),
  };

  const schema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      detectedStack: { type: 'array', items: { type: 'string' } },
      detectedConcepts: { type: 'array', items: { type: 'string' } },
      featureEvaluations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            featureId: { type: 'string' },
            recommendedStatus: {
              type: 'string',
              enum: [...FEATURE_STATUSES],
            },
            implementationScore: { type: 'integer' },
            testingScore: { type: 'integer' },
            verificationScore: { type: 'integer' },
            confidence: { type: 'string', enum: ['Low', 'Medium', 'High'] },
            evidenceFilePath: { type: 'string' },
            evidenceSymbol: { type: 'string' },
            reasoning: { type: 'string' },
          },
          required: [
            'featureId',
            'recommendedStatus',
            'implementationScore',
            'testingScore',
            'verificationScore',
            'confidence',
            'reasoning',
          ],
        },
      },
      identifiedIssues: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            severity: { type: 'string', enum: ['Low', 'Medium', 'High', 'Critical'] },
            description: { type: 'string' },
          },
          required: ['title', 'severity', 'description'],
        },
      },
      nextActions: { type: 'array', items: { type: 'string' } },
    },
    required: ['summary', 'featureEvaluations', 'identifiedIssues', 'nextActions'],
  };

  const prompt = `Analyze this software project against its registered requirements and features using STRICT evidence discipline:
- NEVER mark a feature "Implemented", "Tested", or "Verified" solely from a filename, comment, or stub.
- If code exists without tests, cap testingScore at 0 and NEVER assign "Verified".
- Only evaluate featureIds that actually appear in the input context.
- If evidence is insufficient, keep the status conservative ("Not implemented" or "Needs review") and confidence "Low".
- Identify real technical issues and concrete next actions.

PROJECT CONTEXT:
${JSON.stringify(analysisContext)}`;

  try {
    let aiResult: {
      summary: string;
      detectedStack?: string[];
      detectedConcepts?: string[];
      featureEvaluations: Array<{
        featureId: string;
        recommendedStatus: FeatureStatus;
        implementationScore: number;
        testingScore: number;
        verificationScore: number;
        confidence: 'Low' | 'Medium' | 'High';
        evidenceFilePath?: string;
        evidenceSymbol?: string;
        reasoning: string;
      }>;
      identifiedIssues: Array<{ title: string; severity: 'Low' | 'Medium' | 'High' | 'Critical'; description: string }>;
      nextActions: string[];
    };
    let aiModelUsed = 'local-offline-engine';

    if (process.env.GEMINI_API_KEY) {
      try {
        aiResult = await runCareerAIJson<typeof aiResult>(
          prompt,
          schema,
          'You are CareerOS Code Intelligence Engine. Evaluate real code/evidence conservatively. Never fabricate test passes, file contents, or completion percentages.',
        );
        aiModelUsed = 'gemini-helium';
      } catch {
        aiResult = runLocalCodeAnalysis({
          projectTitle: proj.title,
          technologies: proj.technologies || [],
          fileTree: safeTree,
          codeSnippets: safeSnippets,
          features: fRows.map((f) => ({ id: f.id, title: f.title, description: f.description, status: f.status })),
        });
        aiModelUsed = 'local-offline-engine';
      }
    } else {
      aiResult = runLocalCodeAnalysis({
        projectTitle: proj.title,
        technologies: proj.technologies || [],
        fileTree: safeTree,
        codeSnippets: safeSnippets,
        features: fRows.map((f) => ({ id: f.id, title: f.title, description: f.description, status: f.status })),
      });
      aiModelUsed = 'local-offline-engine';
    }

    const [runRow] = await db
      .insert(codeAnalysisRuns)
      .values({
        userId,
        projectId,
        triggerSource: rawPayload.triggerSource,
        commitSha: rawPayload.commitSha,
        status: 'completed',
        aiModelUsed,
        filesAnalyzedCount: safeTree.length + safeSnippets.length,
        secretsRedactedCount: secretsRedacted,
        summary: aiResult.summary.slice(0, 3000),
        findingsJson: aiResult,
        overallScoreBefore: beforeProgress.overallPct,
        overallScoreAfter: beforeProgress.overallPct,
        durationMs: Date.now() - startedAt,
      })
      .returning();

    const ownedFeatureMap = new Map(fRows.map((f) => [f.id, f]));
    let evidenceAdded = 0;

    for (const ev of aiResult.featureEvaluations || []) {
      const feature = ownedFeatureMap.get(ev.featureId);
      if (!feature) continue;
      const clampedImpl = Math.max(0, Math.min(100, Math.round(ev.implementationScore)));
      const clampedTest = Math.max(0, Math.min(100, Math.round(ev.testingScore)));
      // Never grant Verified without test evidence
      const safeStatus: FeatureStatus =
        ev.recommendedStatus === 'Verified' && clampedTest < 50 ? 'Implemented' : ev.recommendedStatus;
      const clampedVerify = safeStatus === 'Verified' ? Math.max(0, Math.min(100, Math.round(ev.verificationScore))) : Math.min(60, Math.max(0, Math.round(ev.verificationScore)));

      await db.insert(codeEvidence).values({
        userId,
        projectId,
        featureId: feature.id,
        analysisRunId: runRow.id,
        evidenceKind: safeSnippets.length > 0 ? 'static_analysis' : 'git_diff',
        filePath: (ev.evidenceFilePath || '').slice(0, 300),
        symbolName: (ev.evidenceSymbol || '').slice(0, 120),
        commitSha: rawPayload.commitSha.slice(0, 64),
        reasoning: ev.reasoning.slice(0, 1500),
        confidence: ev.confidence,
        verified: safeStatus === 'Verified',
      });
      evidenceAdded += 1;

      await db
        .update(projectFeatures)
        .set({
          status: safeStatus,
          implementationScore: clampedImpl,
          testingScore: clampedTest,
          verificationScore: clampedVerify,
          confidenceLevel: ev.confidence,
          evidenceCount: feature.evidenceCount + 1,
          lastAnalyzedCommitSha: rawPayload.commitSha || feature.lastAnalyzedCommitSha,
          lastEvidenceAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(projectFeatures.id, feature.id), eq(projectFeatures.userId, userId)));
    }

    for (const iss of (aiResult.identifiedIssues || []).slice(0, 6)) {
      await db.insert(projectIssues).values({
        userId,
        projectId,
        title: iss.title.slice(0, 180),
        description: iss.description.slice(0, 1500),
        severity: iss.severity,
        status: 'Open',
        source: 'analysis',
      });
    }

    // Record auto-detected practised concepts (never auto-mark Mastered)
    if (Array.isArray(aiResult.detectedConcepts) && aiResult.detectedConcepts.length > 0) {
      const cat = inferLearningCategory({
        technologies: [...proj.technologies, ...(aiResult.detectedStack || [])],
        filePaths: safeTree,
        projectTitle: proj.title,
      });
      for (const concept of aiResult.detectedConcepts.slice(0, 12)) {
        const clean = concept.trim().slice(0, 120);
        if (!clean) continue;
        await db
          .insert(learningProjectMappings)
          .values({
            userId,
            projectId,
            learningCategory: cat.category,
            conceptLabel: clean,
            evidenceStage: 'Applied in a project',
            evidenceNotes: `Detected during AI code analysis run (${rawPayload.commitSha ? rawPayload.commitSha.slice(0, 7) : getIstIsoDate(new Date())}).`,
            autoDetected: true,
          })
          .onConflictDoNothing();
      }
    }

    const snap = await recordProgressSnapshot(userId, projectId, `AI code analysis (${evidenceAdded} evaluations)`);

    await db
      .update(codeAnalysisRuns)
      .set({ overallScoreAfter: snap.currentPct })
      .where(eq(codeAnalysisRuns.id, runRow.id));

    await recordAudit(userId, 'AI_CODE_ANALYSIS', 'project', projectId, {
      runId: runRow.id,
      filesAnalyzed: safeTree.length + safeSnippets.length,
      secretsRedacted,
      scoreBefore: beforeProgress.overallPct,
      scoreAfter: snap.currentPct,
    });

    return {
      statusCode: 200,
      body: {
        run: { ...runRow, overallScoreAfter: snap.currentPct },
        progress: snap.progress,
        evidenceAdded,
        secretsRedacted,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI analysis failed.';
    await db.insert(codeAnalysisRuns).values({
      userId,
      projectId,
      triggerSource: rawPayload.triggerSource,
      commitSha: rawPayload.commitSha,
      status: 'failed',
      aiModelUsed: 'gemini-helium',
      filesAnalyzedCount: safeTree.length + safeSnippets.length,
      secretsRedactedCount: secretsRedacted,
      errorMessage: msg.slice(0, 600),
      durationMs: Date.now() - startedAt,
    });
    return { statusCode: 502, body: { error: msg } };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC-TO-VSCODE INGEST ROUTES (Authenticated by scoped X-CareerOS-Tracker-Token)
// ─────────────────────────────────────────────────────────────────────────────

const workspaceSyncSchema = z.object({
  workspaceKey: z.string().trim().min(6).max(160),
  workspaceName: z.string().trim().min(1).max(160),
  localPathLabel: z.string().trim().max(260).default(''),
  primaryLanguage: z.string().trim().max(80).default(''),
  detectedLanguages: z.array(z.string().trim().max(60)).max(20).default([]),
  detectedFrameworks: z.array(z.string().trim().max(60)).max(20).default([]),
  gitRemoteUrl: z.string().trim().max(400).default(''),
  defaultBranch: z.string().trim().max(120).default('main'),
  currentBranch: z.string().trim().max(120).default('main'),
  lastCommitSha: z.string().trim().max(64).default(''),
  lastCommitMessage: z.string().trim().max(400).default(''),
  autoCreateIfMissing: z.boolean().default(true),
  description: z.string().trim().max(2000).default(''),
});

devTrackerIngestRouter.post('/dev-tracker/workspace/sync', requireTrackerAuth, async (req: TrackerAuthRequest, res) => {
  try {
    const parsed = workspaceSyncSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid workspace payload.', issues: parsed.error.flatten() });
      return;
    }
    const userId = req.trackerUserId!;
    const data = parsed.data;
    const cleanRemote = safeRemoteUrl(data.gitRemoteUrl);
    const repoSlug = extractRepoSlug(cleanRemote);

    // 1. Existing workspace match?
    const [existingWs] = await db
      .select()
      .from(projectWorkspaces)
      .where(and(eq(projectWorkspaces.userId, userId), eq(projectWorkspaces.workspaceKey, data.workspaceKey)))
      .limit(1);

    let projectId = existingWs?.projectId || null;

    // 2. Otherwise match by repository URL or exact project title (avoid duplicates!)
    if (!projectId && cleanRemote) {
      const [existingRepo] = await db
        .select({ projectId: projectRepositories.projectId })
        .from(projectRepositories)
        .where(and(eq(projectRepositories.userId, userId), eq(projectRepositories.remoteUrl, cleanRemote)))
        .limit(1);
      if (existingRepo) projectId = existingRepo.projectId;
    }

    if (!projectId) {
      const userProjects = await db.select().from(projects).where(eq(projects.userId, userId));
      const matched = userProjects.find(
        (p) =>
          (repoSlug && p.githubUrl && p.githubUrl.toLowerCase().includes(repoSlug.toLowerCase())) ||
          p.title.trim().toLowerCase() === data.workspaceName.trim().toLowerCase(),
      );
      if (matched) projectId = matched.id;
    }

    let createdProject = false;
    if (!projectId) {
      if (!data.autoCreateIfMissing) {
        res.status(404).json({ error: 'No matching CareerOS project found for this workspace.' });
        return;
      }
      const techs = Array.from(new Set([...data.detectedLanguages, ...data.detectedFrameworks])).slice(0, 20);
      const [created] = await db
        .insert(projects)
        .values({
          userId,
          title: data.workspaceName.slice(0, 180),
          summary: `Auto-registered from VS Code workspace (${data.primaryLanguage || 'Software Project'}).`,
          description: data.description.slice(0, 3000),
          status: 'Active',
          technologies: techs,
          githubUrl: cleanRemote.startsWith('https://') ? cleanRemote : '',
          startDate: getIstIsoDate(new Date()),
        })
        .returning();
      projectId = created.id;
      createdProject = true;
      await recordAudit(userId, 'CREATE', 'project', projectId, { source: 'vscode_auto_register' });
    }

    const [ws] = await db
      .insert(projectWorkspaces)
      .values({
        userId,
        projectId,
        workspaceKey: data.workspaceKey,
        workspaceName: data.workspaceName,
        localPathLabel: data.localPathLabel,
        primaryLanguage: data.primaryLanguage,
        detectedLanguagesJson: data.detectedLanguages,
        detectedFrameworksJson: data.detectedFrameworks,
        lastSeenAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [projectWorkspaces.userId, projectWorkspaces.workspaceKey],
        set: {
          projectId,
          workspaceName: data.workspaceName,
          localPathLabel: data.localPathLabel,
          primaryLanguage: data.primaryLanguage,
          detectedLanguagesJson: data.detectedLanguages,
          detectedFrameworksJson: data.detectedFrameworks,
          lastSeenAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    if (cleanRemote || data.lastCommitSha) {
      await db
        .insert(projectRepositories)
        .values({
          userId,
          projectId,
          remoteUrl: cleanRemote,
          repoSlug,
          defaultBranch: data.defaultBranch,
          currentBranch: data.currentBranch,
          lastCommitSha: data.lastCommitSha,
          lastCommitMessage: redactSecrets(data.lastCommitMessage).sanitized.slice(0, 400),
          lastCommitAt: data.lastCommitSha ? new Date() : null,
        })
        .onConflictDoUpdate({
          target: projectRepositories.projectId,
          set: {
            ...(cleanRemote ? { remoteUrl: cleanRemote, repoSlug } : {}),
            currentBranch: data.currentBranch,
            ...(data.lastCommitSha ? { lastCommitSha: data.lastCommitSha, lastCommitMessage: redactSecrets(data.lastCommitMessage).sanitized.slice(0, 400), lastCommitAt: new Date() } : {}),
            updatedAt: new Date(),
          },
        });
    }

    res.json({
      workspace: ws,
      projectId,
      createdProject,
      trackingEnabled: ws.trackingEnabled,
      isPaused: ws.isPaused,
      aiCodeConsent: ws.aiCodeConsent,
      excludedGlobs: ws.excludedGlobsJson,
    });
  } catch (err) {
    console.error('Workspace sync failed:', err);
    res.status(500).json({ error: 'Failed to synchronize workspace.' });
  }
});

const eventBatchSchema = z.object({
  workspaceKey: z.string().trim().min(6).max(160),
  events: z
    .array(
      z.object({
        eventUid: z.string().trim().min(8).max(180),
        eventType: z.enum([
          'file_created',
          'file_modified',
          'file_deleted',
          'file_renamed',
          'git_commit',
          'branch_changed',
          'test_run',
          'session_ping',
          'folder_changed',
        ]),
        filePath: z.string().trim().max(400).default(''),
        language: z.string().trim().max(60).default(''),
        branch: z.string().trim().max(120).default(''),
        commitSha: z.string().trim().max(64).default(''),
        commitMessage: z.string().trim().max(500).default(''),
        linesAdded: z.coerce.number().int().min(0).max(500000).default(0),
        linesRemoved: z.coerce.number().int().min(0).max(500000).default(0),
        summary: z.string().trim().max(500).default(''),
        activeMinutesDelta: z.coerce.number().int().min(0).max(120).default(0),
        idleMinutesDelta: z.coerce.number().int().min(0).max(240).default(0),
        occurredAt: z.string().trim().max(64).optional(),
        metadata: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .max(200),
});

export async function ingestDevEventsBatch(
  userId: string,
  workspaceKey: string,
  events: z.infer<typeof eventBatchSchema>['events'],
): Promise<{
  statusCode: number;
  body: Record<string, unknown>;
}> {
  const [ws] = await db
    .select()
    .from(projectWorkspaces)
    .where(and(eq(projectWorkspaces.userId, userId), eq(projectWorkspaces.workspaceKey, workspaceKey)))
    .limit(1);

  if (!ws) {
    return {
      statusCode: 404,
      body: { error: 'Workspace not registered. Call /dev-tracker/workspace/sync first.' },
    };
  }
  if (!ws.trackingEnabled || ws.isPaused) {
    return {
      statusCode: 200,
      body: {
        accepted: 0,
        skipped: events.length,
        duplicateCount: 0,
        paused: true,
        projectId: ws.projectId,
        eventIds: [],
        sessionIds: [],
        activityIds: [],
        timeEntryIds: [],
      },
    };
  }

  const [proj] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, ws.projectId), eq(projects.userId, userId)))
    .limit(1);

  const txResult = await db.transaction(async (tx) => {
    let accepted = 0;
    let skipped = 0;
    let duplicateCount = 0;
    const eventIds: string[] = [];
    const sessionIds: string[] = [];
    const activityIds: string[] = [];
    const timeEntryIds: string[] = [];
    const touchedDates = new Set<string>();
    const acceptedByDate = new Map<
      string,
      Array<{
        ev: z.infer<typeof eventBatchSchema>['events'][number];
        occurredDate: Date;
        safeCommitMsg: string;
        safeSummary: string;
      }>
    >();

    for (const ev of events) {
      if (ev.filePath && isSensitiveFilePath(ev.filePath)) {
        skipped += 1;
        continue;
      }

      const occurredDate =
        ev.occurredAt && !Number.isNaN(Date.parse(ev.occurredAt)) ? new Date(ev.occurredAt) : new Date();
      const eventDate = getIstIsoDate(occurredDate);
      const safeCommitMsg = redactSecrets(ev.commitMessage).sanitized.slice(0, 500);
      const safeSummary = redactSecrets(ev.summary).sanitized.slice(0, 500);
      const scopedEventUid = ev.eventUid.startsWith(`${userId}:`) ? ev.eventUid : `${userId}:${ev.eventUid}`;

      const inserted = await tx
        .insert(developmentEvents)
        .values({
          userId,
          projectId: ws.projectId,
          workspaceId: ws.id,
          eventUid: scopedEventUid,
          eventDate,
          eventType: ev.eventType,
          filePath: ev.filePath,
          language: ev.language,
          branch: ev.branch,
          commitSha: ev.commitSha,
          commitMessage: safeCommitMsg,
          linesAdded: ev.linesAdded,
          linesRemoved: ev.linesRemoved,
          summary: safeSummary || `${ev.eventType.replace(/_/g, ' ')}${ev.filePath ? `: ${ev.filePath}` : ''}`,
          metadataJson: ev.metadata || {},
          source: ev.eventType === 'git_commit' || ev.eventType === 'branch_changed' ? 'git' : 'vscode',
          occurredAt: occurredDate,
        })
        .onConflictDoNothing({ target: developmentEvents.eventUid })
        .returning({ id: developmentEvents.id });

      if (inserted.length === 0) {
        skipped += 1;
        duplicateCount += 1;
        continue;
      }

      accepted += 1;
      eventIds.push(inserted[0].id);
      touchedDates.add(eventDate);
      const dateBucket = acceptedByDate.get(eventDate) ?? [];
      dateBucket.push({ ev, occurredDate, safeCommitMsg, safeSummary });
      acceptedByDate.set(eventDate, dateBucket);

      if (ev.eventType === 'git_commit' && ev.commitSha) {
        await tx
          .insert(projectRepositories)
          .values({
            userId,
            projectId: ws.projectId,
            currentBranch: ev.branch || 'main',
            lastCommitSha: ev.commitSha,
            lastCommitMessage: safeCommitMsg,
            lastCommitAt: occurredDate,
          })
          .onConflictDoUpdate({
            target: projectRepositories.projectId,
            set: {
              ...(ev.branch ? { currentBranch: ev.branch } : {}),
              lastCommitSha: ev.commitSha,
              lastCommitMessage: safeCommitMsg,
              lastCommitAt: occurredDate,
              updatedAt: new Date(),
            },
          });
      }
    }

    for (const date of touchedDates) {
      const newlyAccepted = acceptedByDate.get(date) ?? [];
      if (newlyAccepted.length === 0) continue;

      // ONLY sum deltas from NEWLY ACCEPTED (non-duplicate) events
      const addedActive = newlyAccepted.reduce((s, x) => s + Math.max(0, x.ev.activeMinutesDelta || 0), 0);
      const addedIdle = newlyAccepted.reduce((s, x) => s + Math.max(0, x.ev.idleMinutesDelta || 0), 0);
      const commitsInBatch = newlyAccepted.filter((x) => x.ev.eventType === 'git_commit').length;
      const touchedPaths = newlyAccepted.map((x) => x.ev.filePath).filter(Boolean);
      const commitMsgs = newlyAccepted.map((x) => x.safeCommitMsg).filter(Boolean);

      // Recompute accurate distinct file & commit counts from persisted events (prevents double-counting across batches)
      const [aggRow] = await tx
        .select({
          distinctFiles: sql<number>`count(distinct nullif(${developmentEvents.filePath}, ''))::int`,
          distinctCommits: sql<number>`count(distinct nullif(${developmentEvents.commitSha}, '')) filter (where ${developmentEvents.eventType} = 'git_commit')::int`,
          minOccurred: sql<Date>`min(${developmentEvents.occurredAt})`,
          maxOccurred: sql<Date>`max(${developmentEvents.occurredAt})`,
        })
        .from(developmentEvents)
        .where(
          and(
            eq(developmentEvents.userId, userId),
            eq(developmentEvents.workspaceId, ws.id),
            eq(developmentEvents.eventDate, date),
          ),
        );

      const distinctFiles = Number(aggRow?.distinctFiles ?? 0);
      const distinctCommits = Number(aggRow?.distinctCommits ?? 0);

      const inference = inferLearningCategory({
        languages: Array.isArray(ws.detectedLanguagesJson) ? (ws.detectedLanguagesJson as string[]) : [],
        frameworks: Array.isArray(ws.detectedFrameworksJson) ? (ws.detectedFrameworksJson as string[]) : [],
        technologies: proj?.technologies || [],
        filePaths: touchedPaths,
        commitMessages: commitMsgs,
        projectTitle: proj?.title || ws.workspaceName,
      });

      const sessionUid = `dev-sess:${userId}:${ws.id}:${date}`;
      const [existingSession] = await tx
        .select()
        .from(developmentSessions)
        .where(and(eq(developmentSessions.userId, userId), eq(developmentSessions.sessionUid, sessionUid)))
        .limit(1);

      const nextActive = Math.min(1440, (existingSession?.activeMinutes ?? 0) + addedActive);
      const nextIdle = Math.min(1440, (existingSession?.idleMinutes ?? 0) + addedIdle);
      const category = existingSession?.categoryManuallyOverridden
        ? existingSession.mappedCategory
        : inference.category;

      const sessionSummary = `${proj?.title || ws.workspaceName}: ${distinctFiles} file(s), ${distinctCommits} commit(s) tracked from VS Code.`;

      const autoDraftId = `${userId}:vscode-auto:${ws.projectId}:${date}`;
      const safeActivityDuration = Math.max(1, Math.min(1440, nextActive || 1));

      // Upsert into existing activities table with isSelfReported: false so manual entries are NEVER overwritten
      const [autoAct] = await tx
        .insert(activities)
        .values({
          userId,
          activityDate: date,
          title: `Dev: ${proj?.title || ws.workspaceName}`.slice(0, 180),
          category,
          durationMinutes: safeActivityDuration,
          status: 'In Progress',
          evidenceStatus: distinctCommits > 0 ? 'Verified' : 'Pending Verification',
          isSelfReported: false,
          accomplishments: sessionSummary,
          clientDraftId: autoDraftId,
        })
        .onConflictDoUpdate({
          target: activities.clientDraftId,
          set: {
            durationMinutes: safeActivityDuration,
            category,
            accomplishments: sessionSummary,
            evidenceStatus: distinctCommits > 0 ? 'Verified' : 'Pending Verification',
            updatedAt: new Date(),
          },
        })
        .returning({ id: activities.id });

      if (autoAct?.id) activityIds.push(autoAct.id);

      // Bucket automatic hourly_time_entries by each event's actual IST hour slot & accumulate safely up to 60m
      const slotDeltas = new Map<number, number>();
      for (const item of newlyAccepted) {
        const slot = getIstHourSlot(item.occurredDate);
        const delta = Math.max(0, item.ev.activeMinutesDelta || 0);
        slotDeltas.set(slot, (slotDeltas.get(slot) ?? 0) + delta);
      }

      let lastTimeEntryId: string | null = null;
      for (const [slot, slotDelta] of slotDeltas.entries()) {
        if (slotDelta <= 0) continue;
        const timeMutId = `${userId}:vscode-hr:${ws.projectId}:${date}:${slot}`;
        const [existingHr] = await tx
          .select({ id: hourlyTimeEntries.id, durationMinutes: hourlyTimeEntries.durationMinutes })
          .from(hourlyTimeEntries)
          .where(and(eq(hourlyTimeEntries.userId, userId), eq(hourlyTimeEntries.clientMutationId, timeMutId)))
          .limit(1);

        const nextSlotDuration = Math.max(
          1,
          Math.min(60, (existingHr?.durationMinutes ?? 0) + slotDelta),
        );

        const [hrRow] = await tx
          .insert(hourlyTimeEntries)
          .values({
            userId,
            entryDate: date,
            hourSlot: slot,
            entryStatus: 'logged',
            category,
            activityName: `Dev: ${proj?.title || ws.workspaceName}`.slice(0, 120),
            description: sessionSummary,
            durationMinutes: nextSlotDuration,
            source: 'automatic',
            clientMutationId: timeMutId,
          })
          .onConflictDoUpdate({
            target: hourlyTimeEntries.clientMutationId,
            set: {
              category,
              description: sessionSummary,
              durationMinutes: nextSlotDuration,
              updatedAt: new Date(),
            },
          })
          .returning({ id: hourlyTimeEntries.id });

        if (hrRow?.id) {
          lastTimeEntryId = hrRow.id;
          timeEntryIds.push(hrRow.id);
        }
      }

      const [sessRow] = await tx
        .insert(developmentSessions)
        .values({
          userId,
          projectId: ws.projectId,
          workspaceId: ws.id,
          sessionDate: date,
          startedAt: aggRow?.minOccurred ? new Date(aggRow.minOccurred) : new Date(),
          endedAt: aggRow?.maxOccurred ? new Date(aggRow.maxOccurred) : new Date(),
          activeMinutes: nextActive,
          idleMinutes: nextIdle,
          filesTouchedCount: distinctFiles,
          commitsCount: distinctCommits,
          mappedCategory: category,
          summary: sessionSummary,
          linkedActivityId: autoAct?.id || existingSession?.linkedActivityId || null,
          linkedTimeEntryId: lastTimeEntryId || existingSession?.linkedTimeEntryId || null,
          sessionUid,
        })
        .onConflictDoUpdate({
          target: developmentSessions.sessionUid,
          set: {
            endedAt: aggRow?.maxOccurred ? new Date(aggRow.maxOccurred) : new Date(),
            activeMinutes: nextActive,
            idleMinutes: nextIdle,
            filesTouchedCount: distinctFiles,
            commitsCount: distinctCommits,
            mappedCategory: category,
            summary: sessionSummary,
            linkedActivityId: autoAct?.id || existingSession?.linkedActivityId || null,
            ...(lastTimeEntryId ? { linkedTimeEntryId: lastTimeEntryId } : {}),
            updatedAt: new Date(),
          },
        })
        .returning({ id: developmentSessions.id });

      if (sessRow?.id) sessionIds.push(sessRow.id);

      for (const concept of inference.concepts) {
        await tx
          .insert(learningProjectMappings)
          .values({
            userId,
            projectId: ws.projectId,
            learningCategory: inference.category,
            conceptLabel: concept,
            evidenceStage: commitsInBatch > 0 ? 'Applied in a project' : 'Practised',
            evidenceNotes: `Auto-detected from VS Code activity on ${date} (${touchedPaths.slice(0, 3).join(', ') || ws.workspaceName}).`,
            autoDetected: true,
          })
          .onConflictDoNothing();
      }
    }

    await tx
      .update(projectWorkspaces)
      .set({ lastSeenAt: new Date(), updatedAt: new Date() })
      .where(and(eq(projectWorkspaces.id, ws.id), eq(projectWorkspaces.userId, userId)));

    await tx
      .update(projects)
      .set({ updatedAt: new Date() })
      .where(and(eq(projects.id, ws.projectId), eq(projects.userId, userId)));

    return {
      accepted,
      skipped,
      duplicateCount,
      touchedDates: Array.from(touchedDates),
      eventIds,
      sessionIds,
      activityIds,
      timeEntryIds,
    };
  });

  // Regenerate daily project report after transaction commits so committed events are never rolled back by markdown generation
  for (const date of txResult.touchedDates) {
    try {
      await generateDailyReportForProject(userId, ws.projectId, date);
    } catch (reportErr) {
      console.error('Daily report refresh failed after dev event commit:', reportErr);
    }
  }

  return {
    statusCode: 200,
    body: {
      accepted: txResult.accepted,
      skipped: txResult.skipped,
      duplicateCount: txResult.duplicateCount,
      paused: false,
      projectId: ws.projectId,
      eventIds: txResult.eventIds,
      sessionIds: txResult.sessionIds,
      activityIds: txResult.activityIds,
      timeEntryIds: txResult.timeEntryIds,
    },
  };
}

devTrackerIngestRouter.post('/dev-tracker/events', requireTrackerAuth, async (req: TrackerAuthRequest, res) => {
  try {
    const parsed = eventBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid event batch.', issues: parsed.error.flatten() });
      return;
    }
    const result = await ingestDevEventsBatch(req.trackerUserId!, parsed.data.workspaceKey, parsed.data.events);
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    console.error('Dev events ingest failed:', err);
    res.status(500).json({ error: 'Failed to record development events.' });
  }
});

devTrackerIngestRouter.post('/dev-tracker/analyze', requireTrackerAuth, async (req: TrackerAuthRequest, res) => {
  const userId = req.trackerUserId!;
  const workspaceKey = typeof req.body?.workspaceKey === 'string' ? req.body.workspaceKey.trim() : '';
  const [ws] = await db
    .select()
    .from(projectWorkspaces)
    .where(and(eq(projectWorkspaces.userId, userId), eq(projectWorkspaces.workspaceKey, workspaceKey)))
    .limit(1);
  if (!ws) {
    res.status(404).json({ error: 'Workspace not found.' });
    return;
  }
  const parsed = analyzePayloadSchema.safeParse({ ...req.body, triggerSource: 'vscode' });
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid analysis payload.', issues: parsed.error.flatten() });
    return;
  }
  const result = await runProjectCodeAnalysis(userId, ws.projectId, parsed.data);
  res.status(result.statusCode).json(result.body);
});

// ─────────────────────────────────────────────────────────────────────────────
// AUTHENTICATED CAREEROS 2.0 ROUTES (Firebase Auth via requireAuth)
// ─────────────────────────────────────────────────────────────────────────────

// Tracker Tokens (for VS Code extension setup)
devIntelligenceRouter.get('/dev-tracker/watcher-script', (req: AuthRequest, res: Response) => {
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const defaultOrigin = `${proto}://${host}`;
  const script = buildLaptopWatcherScript(defaultOrigin);
  res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="careeros-watcher.mjs"');
  res.send(script);
});

devIntelligenceRouter.get('/dev-tracker/tokens', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: devTrackerTokens.id,
        label: devTrackerTokens.label,
        tokenPrefix: devTrackerTokens.tokenPrefix,
        isRevoked: devTrackerTokens.isRevoked,
        lastUsedAt: devTrackerTokens.lastUsedAt,
        createdAt: devTrackerTokens.createdAt,
        revokedAt: devTrackerTokens.revokedAt,
      })
      .from(devTrackerTokens)
      .where(eq(devTrackerTokens.userId, req.dbUserId!))
      .orderBy(desc(devTrackerTokens.createdAt));
    res.json({ items: rows });
  } catch (err) {
    console.error('List tracker tokens failed:', err);
    res.status(500).json({ error: 'Failed to load tracker tokens.' });
  }
});

devIntelligenceRouter.post('/dev-tracker/tokens', async (req: AuthRequest, res) => {
  try {
    const label = typeof req.body?.label === 'string' && req.body.label.trim() ? req.body.label.trim().slice(0, 80) : 'VS Code Extension';
    const rawToken = `cos_trk_${crypto.randomBytes(24).toString('base64url')}`;
    const tokenPrefix = rawToken.slice(0, 14);
    const tokenHash = hashToken(rawToken);
    const [created] = await db
      .insert(devTrackerTokens)
      .values({ userId: req.dbUserId!, label, tokenPrefix, tokenHash })
      .returning({
        id: devTrackerTokens.id,
        label: devTrackerTokens.label,
        tokenPrefix: devTrackerTokens.tokenPrefix,
        isRevoked: devTrackerTokens.isRevoked,
        lastUsedAt: devTrackerTokens.lastUsedAt,
        createdAt: devTrackerTokens.createdAt,
        revokedAt: devTrackerTokens.revokedAt,
      });
    await recordAudit(req.dbUserId!, 'CREATE', 'dev_tracker_token', created.id, { label });
    res.status(201).json({ item: created, plaintextToken: rawToken });
  } catch (err) {
    console.error('Create tracker token failed:', err);
    res.status(500).json({ error: 'Failed to generate tracker token.' });
  }
});

devIntelligenceRouter.delete('/dev-tracker/tokens/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid token ID.' }); return; }
    const [updated] = await db
      .update(devTrackerTokens)
      .set({ isRevoked: true, revokedAt: new Date() })
      .where(and(eq(devTrackerTokens.id, id), eq(devTrackerTokens.userId, req.dbUserId!)))
      .returning({ id: devTrackerTokens.id });
    if (!updated) { res.status(404).json({ error: 'Token not found.' }); return; }
    await recordAudit(req.dbUserId!, 'REVOKE', 'dev_tracker_token', id);
    res.json({ revoked: true });
  } catch (err) {
    console.error('Revoke tracker token failed:', err);
    res.status(500).json({ error: 'Failed to revoke token.' });
  }
});

// Summary of all projects with real weighted progress
devIntelligenceRouter.get('/projects/intelligence/summary', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [pRows, fRows, mRows, wsRows, repoRows] = await Promise.all([
      db.select().from(projects).where(eq(projects.userId, userId)).orderBy(desc(projects.updatedAt)),
      db.select().from(projectFeatures).where(eq(projectFeatures.userId, userId)),
      db.select().from(projectModules).where(eq(projectModules.userId, userId)),
      db.select().from(projectWorkspaces).where(eq(projectWorkspaces.userId, userId)),
      db.select().from(projectRepositories).where(eq(projectRepositories.userId, userId)),
    ]);

    const items = pRows.map((p) => {
      const pf = fRows.filter((f) => f.projectId === p.id);
      const pm = mRows.filter((m) => m.projectId === p.id);
      const progress = computeProjectProgress(
        pf.map((f) => ({
          id: f.id,
          moduleId: f.moduleId,
          status: f.status,
          weight: f.weight,
          implementationScore: f.implementationScore,
          testingScore: f.testingScore,
          verificationScore: f.verificationScore,
          evidenceCount: f.evidenceCount,
        })),
        pm.map((m) => ({ id: m.id, name: m.name, weight: m.weight })),
      );
      const ws = wsRows.filter((w) => w.projectId === p.id);
      const repo = repoRows.find((r) => r.projectId === p.id) || null;
      return {
        projectId: p.id,
        title: p.title,
        status: p.status,
        progress,
        workspaceConnected: ws.length > 0,
        isPaused: ws.some((w) => w.isPaused),
        lastSeenAt: ws[0]?.lastSeenAt ? ws[0].lastSeenAt.toISOString() : null,
        lastCommitSha: repo?.lastCommitSha || '',
        currentBranch: repo?.currentBranch || '',
      };
    });

    res.json({ items });
  } catch (err) {
    console.error('Intelligence summary error:', err);
    res.status(500).json({ error: 'Failed to load project intelligence summary.' });
  }
});

// Full intelligence payload for a single project
devIntelligenceRouter.get('/projects/:id/intelligence', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const userId = req.dbUserId!;
    const [proj] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    if (!proj) { res.status(404).json({ error: 'Project not found.' }); return; }

    const [
      wsRows,
      repoRows,
      reqRows,
      modRows,
      featRows,
      depRows,
      evidRows,
      runRows,
      snapRows,
      testRows,
      issueRows,
      mapRows,
      reportRows,
      devEvRows,
      sessRows,
    ] = await Promise.all([
      db.select().from(projectWorkspaces).where(and(eq(projectWorkspaces.userId, userId), eq(projectWorkspaces.projectId, projectId))),
      db.select().from(projectRepositories).where(and(eq(projectRepositories.userId, userId), eq(projectRepositories.projectId, projectId))),
      db.select().from(projectRequirements).where(and(eq(projectRequirements.userId, userId), eq(projectRequirements.projectId, projectId))).orderBy(desc(projectRequirements.createdAt)),
      db.select().from(projectModules).where(and(eq(projectModules.userId, userId), eq(projectModules.projectId, projectId))).orderBy(projectModules.sortOrder),
      db.select().from(projectFeatures).where(and(eq(projectFeatures.userId, userId), eq(projectFeatures.projectId, projectId))).orderBy(desc(projectFeatures.createdAt)),
      db.select().from(featureDependencies).where(eq(featureDependencies.userId, userId)),
      db.select().from(codeEvidence).where(and(eq(codeEvidence.userId, userId), eq(codeEvidence.projectId, projectId))).orderBy(desc(codeEvidence.createdAt)).limit(60),
      db.select().from(codeAnalysisRuns).where(and(eq(codeAnalysisRuns.userId, userId), eq(codeAnalysisRuns.projectId, projectId))).orderBy(desc(codeAnalysisRuns.createdAt)).limit(15),
      db.select().from(projectProgressSnapshots).where(and(eq(projectProgressSnapshots.userId, userId), eq(projectProgressSnapshots.projectId, projectId))).orderBy(desc(projectProgressSnapshots.createdAt)).limit(30),
      db.select().from(testExecutionRecords).where(and(eq(testExecutionRecords.userId, userId), eq(testExecutionRecords.projectId, projectId))).orderBy(desc(testExecutionRecords.createdAt)).limit(25),
      db.select().from(projectIssues).where(and(eq(projectIssues.userId, userId), eq(projectIssues.projectId, projectId))).orderBy(desc(projectIssues.createdAt)),
      db.select().from(learningProjectMappings).where(and(eq(learningProjectMappings.userId, userId), eq(learningProjectMappings.projectId, projectId))).orderBy(desc(learningProjectMappings.updatedAt)),
      db.select().from(projectDailyReports).where(and(eq(projectDailyReports.userId, userId), eq(projectDailyReports.projectId, projectId))).orderBy(desc(projectDailyReports.reportDate)).limit(14),
      db.select().from(developmentEvents).where(and(eq(developmentEvents.userId, userId), eq(developmentEvents.projectId, projectId))).orderBy(desc(developmentEvents.occurredAt)).limit(50),
      db.select().from(developmentSessions).where(and(eq(developmentSessions.userId, userId), eq(developmentSessions.projectId, projectId))).orderBy(desc(developmentSessions.sessionDate)).limit(20),
    ]);

    const progress = computeProjectProgress(
      featRows.map((f) => ({
        id: f.id,
        moduleId: f.moduleId,
        status: f.status,
        weight: f.weight,
        implementationScore: f.implementationScore,
        testingScore: f.testingScore,
        verificationScore: f.verificationScore,
        evidenceCount: f.evidenceCount,
      })),
      modRows.map((m) => ({ id: m.id, name: m.name, weight: m.weight })),
    );

    res.json({
      project: proj,
      progress,
      workspaces: wsRows.map((w) => ({
        id: w.id,
        projectId: w.projectId,
        workspaceKey: w.workspaceKey,
        workspaceName: w.workspaceName,
        localPathLabel: w.localPathLabel,
        primaryLanguage: w.primaryLanguage,
        detectedLanguages: w.detectedLanguagesJson,
        detectedFrameworks: w.detectedFrameworksJson,
        excludedGlobs: w.excludedGlobsJson,
        trackingEnabled: w.trackingEnabled,
        isPaused: w.isPaused,
        aiCodeConsent: w.aiCodeConsent,
        aiConsentUpdatedAt: w.aiConsentUpdatedAt?.toISOString() ?? null,
        lastSeenAt: w.lastSeenAt?.toISOString() ?? null,
      })),
      repository: repoRows[0]
        ? {
            ...repoRows[0],
            lastCommitAt: repoRows[0].lastCommitAt?.toISOString() ?? null,
          }
        : null,
      requirements: reqRows.map((r) => ({ ...r, acceptanceCriteria: r.acceptanceCriteriaJson })),
      modules: modRows,
      features: featRows.map((f) => ({
        ...f,
        subtasks: f.subtasksJson,
        acceptanceCriteria: f.acceptanceCriteriaJson,
        lastEvidenceAt: f.lastEvidenceAt?.toISOString() ?? null,
        dependsOnFeatureIds: depRows.filter((d) => d.featureId === f.id).map((d) => d.dependsOnFeatureId),
      })),
      evidence: evidRows.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
      analysisRuns: runRows.map((r) => ({ ...r, findings: r.findingsJson, createdAt: r.createdAt.toISOString() })),
      snapshots: snapRows.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
      testRuns: testRows.map((t) => ({ ...t, createdAt: t.createdAt.toISOString() })),
      issues: issueRows.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() })),
      learningMappings: mapRows.map((m) => ({ ...m, updatedAt: m.updatedAt.toISOString() })),
      dailyReports: reportRows.map((r) => ({
        ...r,
        modulesAffected: r.modulesAffectedJson,
        featuresWorkedOn: r.featuresWorkedOnJson,
        activities: r.activitiesJson,
        issues: r.issuesJson,
        generatedAt: r.generatedAt.toISOString(),
      })),
      recentEvents: devEvRows.map((e) => ({ ...e, occurredAt: e.occurredAt.toISOString() })),
      recentSessions: sessRows.map((s) => ({
        ...s,
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('Load project intelligence error:', err);
    res.status(500).json({ error: 'Failed to load project intelligence.' });
  }
});

// Workspace settings & AI consent
devIntelligenceRouter.patch('/projects/:id/workspace-settings', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const userId = req.dbUserId!;
    const [proj] = await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    if (!proj) { res.status(404).json({ error: 'Project not found.' }); return; }

    const schema = z.object({
      trackingEnabled: z.boolean().optional(),
      isPaused: z.boolean().optional(),
      aiCodeConsent: z.boolean().optional(),
      excludedGlobs: z.array(z.string().trim().max(180)).max(40).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid settings.' }); return; }

    const existing = await db
      .select()
      .from(projectWorkspaces)
      .where(and(eq(projectWorkspaces.userId, userId), eq(projectWorkspaces.projectId, projectId)));

    if (existing.length === 0) {
      const [created] = await db
        .insert(projectWorkspaces)
        .values({
          userId,
          projectId,
          workspaceKey: `manual:${projectId}`,
          workspaceName: proj.title,
          trackingEnabled: parsed.data.trackingEnabled ?? true,
          isPaused: parsed.data.isPaused ?? false,
          aiCodeConsent: parsed.data.aiCodeConsent ?? false,
          aiConsentUpdatedAt: parsed.data.aiCodeConsent !== undefined ? new Date() : null,
          ...(parsed.data.excludedGlobs ? { excludedGlobsJson: parsed.data.excludedGlobs } : {}),
        })
        .returning();
      res.json({ item: created });
      return;
    }

    const [updated] = await db
      .update(projectWorkspaces)
      .set({
        ...(parsed.data.trackingEnabled !== undefined ? { trackingEnabled: parsed.data.trackingEnabled } : {}),
        ...(parsed.data.isPaused !== undefined ? { isPaused: parsed.data.isPaused } : {}),
        ...(parsed.data.aiCodeConsent !== undefined ? { aiCodeConsent: parsed.data.aiCodeConsent, aiConsentUpdatedAt: new Date() } : {}),
        ...(parsed.data.excludedGlobs !== undefined ? { excludedGlobsJson: parsed.data.excludedGlobs } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(projectWorkspaces.userId, userId), eq(projectWorkspaces.projectId, projectId)))
      .returning();

    await recordAudit(userId, 'UPDATE_WORKSPACE_SETTINGS', 'project', projectId, parsed.data);
    res.json({ item: updated });
  } catch (err) {
    console.error('Update workspace settings failed:', err);
    res.status(500).json({ error: 'Failed to update workspace settings.' });
  }
});

// Requirements CRUD
devIntelligenceRouter.post('/projects/:id/requirements', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const userId = req.dbUserId!;
    const [proj] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    if (!proj) { res.status(404).json({ error: 'Project not found.' }); return; }
    const schema = z.object({
      title: z.string().trim().min(1).max(200),
      problemStatement: z.string().trim().max(2000).default(''),
      description: z.string().trim().max(2000).default(''),
      priority: z.enum(['Low', 'Medium', 'High', 'Critical']).default('Medium'),
      weight: z.coerce.number().int().min(1).max(100).default(10),
      acceptanceCriteria: z.array(z.string().trim().max(300)).max(25).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid requirement.' }); return; }
    const [created] = await db
      .insert(projectRequirements)
      .values({
        userId,
        projectId,
        title: parsed.data.title,
        problemStatement: parsed.data.problemStatement,
        description: parsed.data.description,
        priority: parsed.data.priority,
        weight: parsed.data.weight,
        acceptanceCriteriaJson: parsed.data.acceptanceCriteria,
      })
      .returning();
    res.status(201).json({ item: { ...created, acceptanceCriteria: created.acceptanceCriteriaJson } });
  } catch (err) {
    console.error('Create requirement failed:', err);
    res.status(500).json({ error: 'Failed to create requirement.' });
  }
});

// Modules CRUD
devIntelligenceRouter.post('/projects/:id/modules', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const userId = req.dbUserId!;
    const [proj] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    if (!proj) { res.status(404).json({ error: 'Project not found.' }); return; }
    const schema = z.object({
      name: z.string().trim().min(1).max(140),
      description: z.string().trim().max(1000).default(''),
      weight: z.coerce.number().int().min(1).max(100).default(10),
      requirementId: uuidSchema.nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid module.' }); return; }
    const [created] = await db
      .insert(projectModules)
      .values({
        userId,
        projectId,
        name: parsed.data.name,
        description: parsed.data.description,
        weight: parsed.data.weight,
        requirementId: parsed.data.requirementId ?? null,
      })
      .returning();
    res.status(201).json({ item: created });
  } catch (err) {
    console.error('Create module failed:', err);
    res.status(500).json({ error: 'Failed to create module.' });
  }
});

// Features CRUD
devIntelligenceRouter.post('/projects/:id/features', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const userId = req.dbUserId!;
    const [proj] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    if (!proj) { res.status(404).json({ error: 'Project not found.' }); return; }
    const schema = z.object({
      title: z.string().trim().min(1).max(180),
      description: z.string().trim().max(2000).default(''),
      moduleId: uuidSchema.nullable().optional(),
      status: featureStatusSchema.default('Not implemented'),
      weight: z.coerce.number().int().min(1).max(100).default(10),
      acceptanceCriteria: z.array(z.string().trim().max(300)).max(20).default([]),
      subtasks: z.array(z.object({ id: z.string(), title: z.string().trim().max(200), done: z.boolean() })).max(30).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid feature.' }); return; }
    const scores = deriveScoresFromStatus(parsed.data.status, { evidenceCount: 0 });
    const [created] = await db
      .insert(projectFeatures)
      .values({
        userId,
        projectId,
        moduleId: parsed.data.moduleId ?? null,
        title: parsed.data.title,
        description: parsed.data.description,
        status: parsed.data.status,
        weight: parsed.data.weight,
        implementationScore: scores.implementationScore,
        testingScore: scores.testingScore,
        verificationScore: scores.verificationScore,
        subtasksJson: parsed.data.subtasks,
        acceptanceCriteriaJson: parsed.data.acceptanceCriteria,
      })
      .returning();
    const snap = await recordProgressSnapshot(userId, projectId, `Feature added: ${created.title}`);
    res.status(201).json({ item: created, progress: snap.progress });
  } catch (err) {
    console.error('Create feature failed:', err);
    res.status(500).json({ error: 'Failed to create feature.' });
  }
});

devIntelligenceRouter.patch('/projects/:id/features/:featureId', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    const featureId = parseUuid(String(req.params.featureId));
    if (!projectId || !featureId) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const userId = req.dbUserId!;
    const [existing] = await db
      .select()
      .from(projectFeatures)
      .where(and(eq(projectFeatures.id, featureId), eq(projectFeatures.projectId, projectId), eq(projectFeatures.userId, userId)));
    if (!existing) { res.status(404).json({ error: 'Feature not found.' }); return; }

    const schema = z.object({
      title: z.string().trim().min(1).max(180).optional(),
      description: z.string().trim().max(2000).optional(),
      status: featureStatusSchema.optional(),
      weight: z.coerce.number().int().min(1).max(100).optional(),
      implementationScore: z.coerce.number().int().min(0).max(100).optional(),
      testingScore: z.coerce.number().int().min(0).max(100).optional(),
      verificationScore: z.coerce.number().int().min(0).max(100).optional(),
      subtasks: z.array(z.object({ id: z.string(), title: z.string().trim().max(200), done: z.boolean() })).max(30).optional(),
      verificationNote: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid feature update.' }); return; }

    const nextStatus = parsed.data.status ?? (existing.status as FeatureStatus);
    const derived = parsed.data.status
      ? deriveScoresFromStatus(nextStatus, {
          implementationScore: parsed.data.implementationScore ?? existing.implementationScore,
          testingScore: parsed.data.testingScore ?? existing.testingScore,
          verificationScore: parsed.data.verificationScore ?? existing.verificationScore,
          evidenceCount: existing.evidenceCount + (parsed.data.verificationNote ? 1 : 0),
        })
      : {
          implementationScore: parsed.data.implementationScore ?? existing.implementationScore,
          testingScore: parsed.data.testingScore ?? existing.testingScore,
          verificationScore: parsed.data.verificationScore ?? existing.verificationScore,
        };

    let nextEvCount = existing.evidenceCount;
    if (parsed.data.verificationNote) {
      await db.insert(codeEvidence).values({
        userId,
        projectId,
        featureId,
        evidenceKind: 'manual_verification',
        reasoning: parsed.data.verificationNote,
        confidence: 'High',
        verified: nextStatus === 'Verified',
      });
      nextEvCount += 1;
    }

    const [updated] = await db
      .update(projectFeatures)
      .set({
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        status: nextStatus,
        ...(parsed.data.weight !== undefined ? { weight: parsed.data.weight } : {}),
        implementationScore: derived.implementationScore,
        testingScore: derived.testingScore,
        verificationScore: derived.verificationScore,
        ...(parsed.data.subtasks !== undefined ? { subtasksJson: parsed.data.subtasks } : {}),
        evidenceCount: nextEvCount,
        ...(parsed.data.verificationNote ? { lastEvidenceAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(projectFeatures.id, featureId), eq(projectFeatures.userId, userId)))
      .returning();

    const snap = await recordProgressSnapshot(userId, projectId, `Updated ${updated.title} -> ${nextStatus}`);
    res.json({ item: updated, progress: snap.progress });
  } catch (err) {
    console.error('Update feature failed:', err);
    res.status(500).json({ error: 'Failed to update feature.' });
  }
});

devIntelligenceRouter.delete('/projects/:id/features/:featureId', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    const featureId = parseUuid(String(req.params.featureId));
    if (!projectId || !featureId) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const userId = req.dbUserId!;
    const del = await db
      .delete(projectFeatures)
      .where(and(eq(projectFeatures.id, featureId), eq(projectFeatures.projectId, projectId), eq(projectFeatures.userId, userId)))
      .returning({ id: projectFeatures.id });
    if (!del.length) { res.status(404).json({ error: 'Feature not found.' }); return; }
    const snap = await recordProgressSnapshot(userId, projectId, 'Feature removed');
    res.json({ deleted: true, progress: snap.progress });
  } catch (err) {
    console.error('Delete feature failed:', err);
    res.status(500).json({ error: 'Failed to delete feature.' });
  }
});

// Issues CRUD
devIntelligenceRouter.post('/projects/:id/issues', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const userId = req.dbUserId!;
    const schema = z.object({
      title: z.string().trim().min(1).max(180),
      description: z.string().trim().max(1500).default(''),
      severity: z.enum(['Low', 'Medium', 'High', 'Critical']).default('Medium'),
      featureId: uuidSchema.nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid issue.' }); return; }
    const [created] = await db
      .insert(projectIssues)
      .values({ userId, projectId, ...parsed.data, featureId: parsed.data.featureId ?? null, source: 'manual' })
      .returning();
    res.status(201).json({ item: created });
  } catch (err) {
    console.error('Create issue failed:', err);
    res.status(500).json({ error: 'Failed to create issue.' });
  }
});

devIntelligenceRouter.patch('/projects/:id/issues/:issueId', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    const issueId = parseUuid(String(req.params.issueId));
    if (!projectId || !issueId) { res.status(400).json({ error: 'Invalid ID.' }); return; }
    const status = req.body?.status;
    if (!['Open', 'Investigating', 'Resolved'].includes(status)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const [updated] = await db
      .update(projectIssues)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(projectIssues.id, issueId), eq(projectIssues.projectId, projectId), eq(projectIssues.userId, req.dbUserId!)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Issue not found.' }); return; }
    res.json({ item: updated });
  } catch (err) {
    console.error('Update issue failed:', err);
    res.status(500).json({ error: 'Failed to update issue.' });
  }
});

// Test Execution Records
devIntelligenceRouter.post('/projects/:id/test-runs', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const userId = req.dbUserId!;
    const schema = z.object({
      suiteName: z.string().trim().min(1).max(120).default('Test Suite'),
      framework: z.string().trim().max(60).default(''),
      totalTests: z.coerce.number().int().min(0).max(50000),
      passedTests: z.coerce.number().int().min(0).max(50000),
      failedTests: z.coerce.number().int().min(0).max(50000).default(0),
      skippedTests: z.coerce.number().int().min(0).max(50000).default(0),
      featureId: uuidSchema.nullable().optional(),
      commitSha: z.string().trim().max(64).default(''),
      summary: z.string().trim().max(1000).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid test run record.' }); return; }
    const runDate = getIstIsoDate(new Date());
    const [created] = await db
      .insert(testExecutionRecords)
      .values({ userId, projectId, runDate, ...parsed.data, featureId: parsed.data.featureId ?? null })
      .returning();

    if (parsed.data.featureId) {
      const passRate = parsed.data.totalTests > 0 ? Math.round((parsed.data.passedTests / parsed.data.totalTests) * 100) : 0;
      await db.insert(codeEvidence).values({
        userId,
        projectId,
        featureId: parsed.data.featureId,
        evidenceKind: 'test_result',
        commitSha: parsed.data.commitSha,
        reasoning: `${parsed.data.suiteName}: ${parsed.data.passedTests}/${parsed.data.totalTests} passed (${passRate}%).`,
        confidence: passRate === 100 ? 'High' : 'Medium',
        verified: parsed.data.failedTests === 0 && parsed.data.totalTests > 0,
      });
      await db
        .update(projectFeatures)
        .set({
          testingScore: passRate,
          ...(parsed.data.failedTests === 0 && parsed.data.totalTests > 0 ? { status: 'Tested' } : {}),
          lastEvidenceAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(projectFeatures.id, parsed.data.featureId), eq(projectFeatures.userId, userId)));
      await recordProgressSnapshot(userId, projectId, `Test run logged (${parsed.data.passedTests}/${parsed.data.totalTests})`);
    }

    await generateDailyReportForProject(userId, projectId, runDate);
    res.status(201).json({ item: created });
  } catch (err) {
    console.error('Log test run failed:', err);
    res.status(500).json({ error: 'Failed to record test run.' });
  }
});

// Learning <-> Project Mappings
devIntelligenceRouter.post('/projects/:id/learning-mappings', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const userId = req.dbUserId!;
    const schema = z.object({
      learningCategory: z.string().trim().min(1).max(80),
      conceptLabel: z.string().trim().min(1).max(120),
      evidenceStage: evidenceStageSchema.default('Practised'),
      evidenceNotes: z.string().trim().max(1000).default(''),
      goalId: uuidSchema.nullable().optional(),
      conceptId: uuidSchema.nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid learning mapping.' }); return; }
    const [saved] = await db
      .insert(learningProjectMappings)
      .values({
        userId,
        projectId,
        ...parsed.data,
        goalId: parsed.data.goalId ?? null,
        conceptId: parsed.data.conceptId ?? null,
        autoDetected: false,
      })
      .onConflictDoUpdate({
        target: [learningProjectMappings.projectId, learningProjectMappings.conceptLabel],
        set: {
          learningCategory: parsed.data.learningCategory,
          evidenceStage: parsed.data.evidenceStage,
          evidenceNotes: parsed.data.evidenceNotes,
          goalId: parsed.data.goalId ?? null,
          conceptId: parsed.data.conceptId ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    res.status(201).json({ item: saved });
  } catch (err) {
    console.error('Save learning mapping failed:', err);
    res.status(500).json({ error: 'Failed to save learning mapping.' });
  }
});

// Consent-gated AI Codebase Analysis
devIntelligenceRouter.post('/projects/:id/analyze', async (req: AuthRequest, res) => {
  const projectId = parseUuid(String(req.params.id));
  if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
  const parsed = analyzePayloadSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid analysis input.', issues: parsed.error.flatten() });
    return;
  }
  const result = await runProjectCodeAnalysis(req.dbUserId!, projectId, parsed.data);
  res.status(result.statusCode).json(result.body);
});

// Generate Daily Report on demand
devIntelligenceRouter.post('/projects/:id/reports/generate', async (req: AuthRequest, res) => {
  try {
    const projectId = parseUuid(String(req.params.id));
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
    const rawDate = typeof req.body?.reportDate === 'string' ? req.body.reportDate.trim() : '';
    const reportDate = dateSchema.safeParse(rawDate).success ? rawDate : getIstIsoDate(new Date());
    const report = await generateDailyReportForProject(req.dbUserId!, projectId, reportDate);
    if (!report) { res.status(404).json({ error: 'Project not found.' }); return; }
    res.json({
      item: {
        ...report,
        modulesAffected: report.modulesAffectedJson,
        featuresWorkedOn: report.featuresWorkedOnJson,
        activities: report.activitiesJson,
        issues: report.issuesJson,
      },
    });
  } catch (err) {
    console.error('Generate daily report failed:', err);
    res.status(500).json({ error: 'Failed to generate daily development report.' });
  }
});

// Development Activity Feed (events, sessions, daily reports)
devIntelligenceRouter.get('/dev-activity', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [pRows, evRows, sessRows, repRows, wsRows] = await Promise.all([
      db.select({ id: projects.id, title: projects.title }).from(projects).where(eq(projects.userId, userId)),
      db.select().from(developmentEvents).where(eq(developmentEvents.userId, userId)).orderBy(desc(developmentEvents.occurredAt)).limit(80),
      db.select().from(developmentSessions).where(eq(developmentSessions.userId, userId)).orderBy(desc(developmentSessions.sessionDate)).limit(40),
      db.select().from(projectDailyReports).where(eq(projectDailyReports.userId, userId)).orderBy(desc(projectDailyReports.reportDate)).limit(25),
      db.select().from(projectWorkspaces).where(eq(projectWorkspaces.userId, userId)),
    ]);

    const pMap = new Map(pRows.map((p) => [p.id, p.title]));
    const today = getIstIsoDate(new Date());
    const todaySessions = sessRows.filter((s) => s.sessionDate === today);

    res.json({
      todayDate: today,
      todayCodingMinutes: todaySessions.reduce((s, x) => s + x.activeMinutes, 0),
      todayCommits: evRows.filter((e) => e.eventDate === today && e.eventType === 'git_commit').length,
      todayFilesTouched: new Set(evRows.filter((e) => e.eventDate === today && e.filePath).map((e) => e.filePath)).size,
      workspaces: wsRows.map((w) => ({
        id: w.id,
        projectId: w.projectId,
        projectTitle: pMap.get(w.projectId) || w.workspaceName,
        workspaceName: w.workspaceName,
        primaryLanguage: w.primaryLanguage,
        trackingEnabled: w.trackingEnabled,
        isPaused: w.isPaused,
        aiCodeConsent: w.aiCodeConsent,
        lastSeenAt: w.lastSeenAt?.toISOString() ?? null,
      })),
      events: evRows.map((e) => ({
        ...e,
        projectTitle: e.projectId ? pMap.get(e.projectId) || '' : '',
        occurredAt: e.occurredAt.toISOString(),
      })),
      sessions: sessRows.map((s) => ({
        ...s,
        projectTitle: s.projectId ? pMap.get(s.projectId) || '' : '',
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt.toISOString(),
      })),
      dailyReports: repRows.map((r) => ({
        ...r,
        projectTitle: pMap.get(r.projectId) || '',
        modulesAffected: r.modulesAffectedJson,
        featuresWorkedOn: r.featuresWorkedOnJson,
        activities: r.activitiesJson,
        issues: r.issuesJson,
        generatedAt: r.generatedAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('Dev activity feed failed:', err);
    res.status(500).json({ error: 'Failed to load development activity.' });
  }
});

// Manual category correction for an auto-detected coding session
devIntelligenceRouter.patch('/dev-activity/sessions/:id/category', async (req: AuthRequest, res) => {
  try {
    const id = parseUuid(String(req.params.id));
    if (!id) { res.status(400).json({ error: 'Invalid session ID.' }); return; }
    const allowed = ['AI Engineering', 'Full-Stack Development', 'DSA', 'Communication', 'Others'];
    const category = typeof req.body?.mappedCategory === 'string' ? req.body.mappedCategory.trim() : '';
    if (!allowed.includes(category)) {
      res.status(400).json({ error: 'Invalid learning category.' });
      return;
    }
    const userId = req.dbUserId!;
    const [updated] = await db
      .update(developmentSessions)
      .set({ mappedCategory: category, categoryManuallyOverridden: true, updatedAt: new Date() })
      .where(and(eq(developmentSessions.id, id), eq(developmentSessions.userId, userId)))
      .returning();
    if (!updated) { res.status(404).json({ error: 'Session not found.' }); return; }

    // Update linked auto-activity (only when isSelfReported === false so manual logs are untouched)
    if (updated.linkedActivityId) {
      await db
        .update(activities)
        .set({ category, updatedAt: new Date() })
        .where(and(eq(activities.id, updated.linkedActivityId), eq(activities.userId, userId), eq(activities.isSelfReported, false)));
    }
    if (updated.linkedTimeEntryId) {
      await db
        .update(hourlyTimeEntries)
        .set({ category, updatedAt: new Date() })
        .where(and(eq(hourlyTimeEntries.id, updated.linkedTimeEntryId), eq(hourlyTimeEntries.userId, userId), eq(hourlyTimeEntries.source, 'automatic')));
    }
    res.json({ item: updated });
  } catch (err) {
    console.error('Update session category failed:', err);
    res.status(500).json({ error: 'Failed to update session category.' });
  }
});

// Unified Analytics (strictly separates Learning, Development, and Career metrics)
devIntelligenceRouter.get('/analytics/unified', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const period = typeof req.query.period === 'string' ? req.query.period : 'weekly';
    const today = getIstIsoDate(new Date());
    let rangeStart = typeof req.query.start === 'string' && dateSchema.safeParse(req.query.start).success ? req.query.start : '';
    let rangeEnd = typeof req.query.end === 'string' && dateSchema.safeParse(req.query.end).success ? req.query.end : today;

    if (!rangeStart) {
      const daysBack = period === 'daily' ? 0 : period === 'monthly' ? 29 : period === 'quarterly' ? 89 : 6;
      const d = new Date(`${rangeEnd}T00:00:00+05:30`);
      d.setDate(d.getDate() - daysBack);
      rangeStart = getIstIsoDate(d);
    }

    const [
      actRows,
      learnSessRows,
      devSessRows,
      devEvRows,
      projRows,
      featRows,
      modRows,
      goalRows,
      conceptRows,
      skillRows,
      mapRows,
    ] = await Promise.all([
      db
        .select()
        .from(activities)
        .where(and(eq(activities.userId, userId), gte(activities.activityDate, rangeStart), lte(activities.activityDate, rangeEnd))),
      db
        .select()
        .from(learningSessions)
        .where(and(eq(learningSessions.userId, userId), gte(learningSessions.sessionDate, rangeStart), lte(learningSessions.sessionDate, rangeEnd))),
      db
        .select()
        .from(developmentSessions)
        .where(and(eq(developmentSessions.userId, userId), gte(developmentSessions.sessionDate, rangeStart), lte(developmentSessions.sessionDate, rangeEnd))),
      db
        .select()
        .from(developmentEvents)
        .where(and(eq(developmentEvents.userId, userId), gte(developmentEvents.eventDate, rangeStart), lte(developmentEvents.eventDate, rangeEnd))),
      db.select().from(projects).where(eq(projects.userId, userId)),
      db.select().from(projectFeatures).where(eq(projectFeatures.userId, userId)),
      db.select().from(projectModules).where(eq(projectModules.userId, userId)),
      db.select().from(careerGoals).where(eq(careerGoals.userId, userId)),
      db.select().from(goalConcepts).where(eq(goalConcepts.userId, userId)),
      db.select().from(skills).where(eq(skills.userId, userId)),
      db.select().from(learningProjectMappings).where(eq(learningProjectMappings.userId, userId)),
    ]);

    // Learning metrics (strictly manual/learning records, excluding automatic VS Code rows)
    const manualActs = actRows.filter((a) => a.isSelfReported);
    const learnDailyMap = new Map<string, number>();
    const catMap = new Map<string, number>();
    for (const a of manualActs) {
      learnDailyMap.set(a.activityDate, (learnDailyMap.get(a.activityDate) ?? 0) + a.durationMinutes);
      catMap.set(a.category, (catMap.get(a.category) ?? 0) + a.durationMinutes);
    }
    for (const ls of learnSessRows) {
      learnDailyMap.set(ls.sessionDate, (learnDailyMap.get(ls.sessionDate) ?? 0) + ls.durationMinutes);
      catMap.set('Learning Sessions', (catMap.get('Learning Sessions') ?? 0) + ls.durationMinutes);
    }
    const learningTotalMins = Array.from(learnDailyMap.values()).reduce((s, v) => s + v, 0);

    // Development metrics (strictly from real dev sessions/events/features)
    const devDailyMap = new Map<string, { mins: number; commits: number }>();
    for (const ds of devSessRows) {
      const prev = devDailyMap.get(ds.sessionDate) || { mins: 0, commits: 0 };
      devDailyMap.set(ds.sessionDate, { mins: prev.mins + ds.activeMinutes, commits: prev.commits });
    }
    for (const de of devEvRows) {
      if (de.eventType === 'git_commit') {
        const prev = devDailyMap.get(de.eventDate) || { mins: 0, commits: 0 };
        devDailyMap.set(de.eventDate, { mins: prev.mins, commits: prev.commits + 1 });
      }
    }
    const devTotalMins = devSessRows.reduce((s, x) => s + x.activeMinutes, 0);

    const projectProgressTrends = projRows.slice(0, 12).map((p) => {
      const pf = featRows.filter((f) => f.projectId === p.id);
      const pm = modRows.filter((m) => m.projectId === p.id);
      const prog = computeProjectProgress(
        pf.map((f) => ({
          id: f.id,
          moduleId: f.moduleId,
          status: f.status,
          weight: f.weight,
          implementationScore: f.implementationScore,
          testingScore: f.testingScore,
          verificationScore: f.verificationScore,
          evidenceCount: f.evidenceCount,
        })),
        pm.map((m) => ({ id: m.id, name: m.name, weight: m.weight })),
      );
      return {
        projectId: p.id,
        title: p.title,
        overallPct: prog.overallPct,
        implementationPct: prog.implementationPct,
        testingPct: prog.testingPct,
        verificationPct: prog.verificationPct,
        confidenceLevel: prog.confidenceLevel,
      };
    });

    res.json({
      rangeStart,
      rangeEnd,
      period,
      learning: {
        totalHours: Number((learningTotalMins / 60).toFixed(1)),
        dailyLearningHours: Array.from(learnDailyMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, mins]) => ({ date, hours: Number((mins / 60).toFixed(1)) })),
        consistencyDays: learnDailyMap.size,
        categoryBreakdown: Array.from(catMap.entries())
          .map(([category, minutes]) => ({ category, minutes, hours: Number((minutes / 60).toFixed(1)) }))
          .sort((a, b) => b.minutes - a.minutes),
        completedTopics: conceptRows.filter((c) => c.status === 'Completed').length,
        practisedConcepts: conceptRows.filter((c) => c.status !== 'Not Started').length,
      },
      development: {
        activeCodingDays: new Set([...devSessRows.map((s) => s.sessionDate), ...devEvRows.map((e) => e.eventDate)]).size,
        totalCodingHours: Number((devTotalMins / 60).toFixed(1)),
        sessionsCount: devSessRows.length,
        projectsWorkedOn: new Set([...devSessRows.map((s) => s.projectId), ...devEvRows.map((e) => e.projectId)].filter(Boolean)).size,
        featuresImplemented: featRows.filter((f) => ['Implemented', 'Tested', 'Verified'].includes(f.status)).length,
        featuresVerified: featRows.filter((f) => f.status === 'Verified').length,
        commitsCount: devEvRows.filter((e) => e.eventType === 'git_commit').length,
        filesModifiedCount: devEvRows.filter((e) => e.eventType === 'file_modified' || e.eventType === 'file_created').length,
        dailyCodingHours: Array.from(devDailyMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, v]) => ({ date, hours: Number((v.mins / 60).toFixed(1)), commits: v.commits })),
        projectProgressTrends,
      },
      career: {
        activeGoalsCount: goalRows.filter((g) => g.status === 'Active').length,
        linkedConceptsApplied: mapRows.length,
        portfolioProjectsCount: projRows.length,
        activeProjectsCount: projRows.filter((p) => p.status === 'Active' || p.status === 'Testing').length,
        technicalSkillsCount: skillRows.length,
        skillsAppliedInProjects: new Set(mapRows.map((m) => m.conceptLabel.toLowerCase())).size,
      },
    });
  } catch (err) {
    console.error('Unified analytics error:', err);
    res.status(500).json({ error: 'Failed to load unified analytics.' });
  }
});

// Helper used by AI Assistant enrichment
export async function getDevIntelligenceContextForAI(userId: string) {
  const [fRows, sessRows, repRows, mapRows, evRows] = await Promise.all([
    db.select().from(projectFeatures).where(eq(projectFeatures.userId, userId)).orderBy(desc(projectFeatures.updatedAt)).limit(40),
    db.select().from(developmentSessions).where(eq(developmentSessions.userId, userId)).orderBy(desc(developmentSessions.sessionDate)).limit(20),
    db.select().from(projectDailyReports).where(eq(projectDailyReports.userId, userId)).orderBy(desc(projectDailyReports.reportDate)).limit(10),
    db.select().from(learningProjectMappings).where(eq(learningProjectMappings.userId, userId)).orderBy(desc(learningProjectMappings.updatedAt)).limit(40),
    db.select().from(developmentEvents).where(eq(developmentEvents.userId, userId)).orderBy(desc(developmentEvents.occurredAt)).limit(30),
  ]);
  const projIds = Array.from(new Set([...fRows.map((f) => f.projectId), ...sessRows.map((s) => s.projectId)].filter(Boolean))) as string[];
  const pRows = projIds.length
    ? await db.select({ id: projects.id, title: projects.title }).from(projects).where(and(eq(projects.userId, userId), inArray(projects.id, projIds)))
    : [];
  const pMap = new Map(pRows.map((p) => [p.id, p.title]));

  return {
    projectFeatures: fRows.map((f) => ({
      project: pMap.get(f.projectId) || '',
      title: f.title,
      status: f.status,
      implementationScore: f.implementationScore,
      testingScore: f.testingScore,
      verificationScore: f.verificationScore,
      evidenceCount: f.evidenceCount,
    })),
    recentCodingSessions: sessRows.map((s) => ({
      date: s.sessionDate,
      project: s.projectId ? pMap.get(s.projectId) || '' : '',
      activeMinutes: s.activeMinutes,
      category: s.mappedCategory,
      filesTouched: s.filesTouchedCount,
      commits: s.commitsCount,
    })),
    recentDailyDevReports: repRows.map((r) => ({
      date: r.reportDate,
      project: pMap.get(r.projectId) || '',
      commits: r.commitsCount,
      filesModified: r.filesModifiedCount,
      progressPreviousPct: r.progressPreviousPct,
      progressCurrentPct: r.progressCurrentPct,
      activities: r.activitiesJson,
    })),
    practisedConceptsInProjects: mapRows.map((m) => ({
      project: pMap.get(m.projectId) || '',
      category: m.learningCategory,
      concept: m.conceptLabel,
      evidenceStage: m.evidenceStage,
    })),
    recentCommitsAndChanges: evRows
      .filter((e) => e.eventType === 'git_commit' || e.eventType === 'file_created')
      .slice(0, 15)
      .map((e) => ({ date: e.eventDate, type: e.eventType, filePath: e.filePath, commitMessage: e.commitMessage })),
  };
}
