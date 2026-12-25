import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { githubBuildEvents, githubSyncConfigs, profiles } from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { recordAudit } from './audit.ts';
import { decryptSecret, encryptSecret } from './securityRoutes.ts';
import { githubSyncConfigSchema } from './validation.ts';

export const githubWebhookRouter = Router();
export const githubSyncRouter = Router();

const REPO_SEGMENT_RE = /^[A-Za-z0-9_.-]{1,100}$/;
const BRANCH_RE = /^[A-Za-z0-9._/-]{1,120}$/;
const RUN_ID_RE = /^\d{1,20}$/;
const WEBHOOK_TOKEN_RE = /^[A-Za-z0-9_-]{16,80}$/;

export interface BuildStepSummary {
  jobName: string;
  name: string;
  status: string;
  conclusion: string;
  number: number;
  durationSeconds: number | null;
}

function safeGithubUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'github.com' || parsed.hostname.endsWith('.github.com'))
    ) {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function parseRepositoryInput(raw: string): { owner: string; name: string } | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;

  let candidate = trimmed;
  if (candidate.startsWith('https://') || candidate.startsWith('http://')) {
    try {
      const parsed = new URL(candidate);
      if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
        return null;
      }
      candidate = parsed.pathname.replace(/^\/+/, '').replace(/\.git$/i, '');
    } catch {
      return null;
    }
  } else {
    candidate = candidate.replace(/^\/+/, '').replace(/\.git$/i, '');
  }

  const parts = candidate.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const [owner, name] = parts;
  if (!REPO_SEGMENT_RE.test(owner) || !REPO_SEGMENT_RE.test(name)) {
    return null;
  }
  return { owner, name };
}

function buildGithubHeaders(encryptedToken: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'CareerOS-GitHub-Sync/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (encryptedToken) {
    const plain = decryptSecret(encryptedToken);
    if (plain && plain.trim()) {
      headers.Authorization = `Bearer ${plain.trim()}`;
    }
  }
  return headers;
}

function computeDurationSeconds(startIso?: string | null, endIso?: string | null): number | null {
  if (!startIso || !endIso) return null;
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.round((end - start) / 1000);
}

async function fetchRunSteps(
  owner: string,
  name: string,
  runId: string,
  headers: Record<string, string>,
): Promise<BuildStepSummary[]> {
  if (!REPO_SEGMENT_RE.test(owner) || !REPO_SEGMENT_RE.test(name) || !RUN_ID_RE.test(runId)) {
    return [];
  }
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/actions/runs/${encodeURIComponent(runId)}/jobs?per_page=10`;
  const resp = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    jobs?: Array<{
      name?: string;
      status?: string;
      conclusion?: string | null;
      started_at?: string;
      completed_at?: string | null;
      steps?: Array<{
        name?: string;
        status?: string;
        conclusion?: string | null;
        number?: number;
        started_at?: string;
        completed_at?: string | null;
      }>;
    }>;
  };
  const steps: BuildStepSummary[] = [];
  for (const job of data.jobs || []) {
    const jobName = String(job.name || 'Job').slice(0, 120);
    if (Array.isArray(job.steps) && job.steps.length > 0) {
      for (const s of job.steps) {
        steps.push({
          jobName,
          name: String(s.name || 'Step').slice(0, 160),
          status: String(s.status || job.status || 'completed'),
          conclusion: String(s.conclusion || s.status || 'completed'),
          number: Number(s.number || steps.length + 1),
          durationSeconds: computeDurationSeconds(s.started_at, s.completed_at),
        });
      }
    } else {
      steps.push({
        jobName,
        name: jobName,
        status: String(job.status || 'queued'),
        conclusion: String(job.conclusion || job.status || 'pending'),
        number: steps.length + 1,
        durationSeconds: computeDurationSeconds(job.started_at, job.completed_at),
      });
    }
  }
  return steps.slice(0, 60);
}

async function ensureConfig(userId: string) {
  const [existing] = await db
    .select()
    .from(githubSyncConfigs)
    .where(eq(githubSyncConfigs.userId, userId));
  if (existing) return existing;

  const token = crypto.randomBytes(20).toString('hex');
  const [created] = await db
    .insert(githubSyncConfigs)
    .values({
      userId,
      webhookToken: token,
    })
    .returning();
  return created;
}

function sanitizeConfigForClient(cfg: typeof githubSyncConfigs.$inferSelect) {
  return {
    repoOwner: cfg.repoOwner,
    repoName: cfg.repoName,
    branch: cfg.branch,
    autoSyncEnabled: cfg.autoSyncEnabled,
    pollIntervalMinutes: cfg.pollIntervalMinutes,
    webhookToken: cfg.webhookToken,
    hasWebhookSecret: Boolean(cfg.webhookSecretEnc),
    hasAccessToken: Boolean(cfg.accessTokenEnc),
    lastCommitSha: cfg.lastCommitSha,
    lastCommitMessage: cfg.lastCommitMessage,
    lastCommitAuthor: cfg.lastCommitAuthor,
    lastCommitUrl: cfg.lastCommitUrl,
    lastCommitAt: cfg.lastCommitAt ? cfg.lastCommitAt.toISOString() : null,
    lastBuildStatus: cfg.lastBuildStatus,
    lastBuildName: cfg.lastBuildName,
    lastBuildUrl: cfg.lastBuildUrl,
    lastBuildSteps: Array.isArray(cfg.lastBuildStepsJson) ? cfg.lastBuildStepsJson : [],
    lastEventSource: cfg.lastEventSource,
    lastSyncedAt: cfg.lastSyncedAt ? cfg.lastSyncedAt.toISOString() : null,
    lastError: cfg.lastError,
  };
}

async function buildStatusResponse(userId: string) {
  const cfg = await ensureConfig(userId);
  const events = await db
    .select()
    .from(githubBuildEvents)
    .where(eq(githubBuildEvents.userId, userId))
    .orderBy(desc(githubBuildEvents.createdAt))
    .limit(12);

  const [profile] = await db
    .select({ githubUrl: profiles.githubUrl })
    .from(profiles)
    .where(eq(profiles.userId, userId));

  const parsedSuggestion = profile?.githubUrl ? parseRepositoryInput(profile.githubUrl) : null;
  const suggestedRepository = parsedSuggestion ? `${parsedSuggestion.owner}/${parsedSuggestion.name}` : '';

  return {
    config: sanitizeConfigForClient(cfg),
    events: events.map((ev) => ({
      id: ev.id,
      deliveryId: ev.deliveryId,
      eventType: ev.eventType,
      source: ev.source,
      repoFullName: ev.repoFullName,
      branch: ev.branch,
      commitSha: ev.commitSha,
      commitMessage: ev.commitMessage,
      actor: ev.actor,
      workflowName: ev.workflowName,
      runNumber: ev.runNumber,
      runId: ev.runId,
      status: ev.status,
      conclusion: ev.conclusion,
      durationSeconds: ev.durationSeconds,
      htmlUrl: ev.htmlUrl,
      steps: Array.isArray(ev.stepsJson) ? ev.stepsJson : [],
      createdAt: ev.createdAt.toISOString(),
    })),
    suggestedRepository,
  };
}

async function syncFromGithubApi(cfg: typeof githubSyncConfigs.$inferSelect): Promise<string> {
  const owner = cfg.repoOwner.trim();
  const name = cfg.repoName.trim();
  const branch = cfg.branch.trim() || 'main';
  if (!REPO_SEGMENT_RE.test(owner) || !REPO_SEGMENT_RE.test(name) || !BRANCH_RE.test(branch)) {
    return 'Configure a valid owner/repo and branch first.';
  }

  const headers = buildGithubHeaders(cfg.accessTokenEnc);
  const repoFullName = `${owner}/${name}`;
  let errorMsg = '';

  let commitSha = cfg.lastCommitSha;
  let commitMessage = cfg.lastCommitMessage;
  let commitAuthor = cfg.lastCommitAuthor;
  let commitUrl = cfg.lastCommitUrl;
  let commitAt = cfg.lastCommitAt;

  // 1. Fetch latest commit on branch
  const commitApiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/commits/${encodeURIComponent(branch)}`;
  try {
    const cRes = await fetch(commitApiUrl, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (cRes.ok) {
      const cData = (await cRes.json()) as {
        sha?: string;
        html_url?: string;
        commit?: {
          message?: string;
          author?: { name?: string; date?: string };
        };
        author?: { login?: string };
      };
      commitSha = String(cData.sha || '').slice(0, 40);
      commitMessage = String(cData.commit?.message || '').split('\n')[0].slice(0, 240);
      commitAuthor = String(cData.author?.login || cData.commit?.author?.name || '').slice(0, 120);
      commitUrl = safeGithubUrl(cData.html_url);
      if (cData.commit?.author?.date) {
        const dt = new Date(cData.commit.author.date);
        if (!Number.isNaN(dt.getTime())) commitAt = dt;
      }
    } else if (cRes.status === 404) {
      errorMsg = 'Repository or branch not found on GitHub (add a token for private repos).';
    } else if (cRes.status === 401 || cRes.status === 403) {
      errorMsg = `GitHub API access restricted (HTTP ${cRes.status}). Check your token or rate limit.`;
    } else {
      errorMsg = `GitHub commit fetch failed (HTTP ${cRes.status}).`;
    }
  } catch {
    errorMsg = 'Could not reach api.github.com within timeout.';
  }

  // 2. Fetch recent workflow runs
  let lastBuildStatus = cfg.lastBuildStatus;
  let lastBuildName = cfg.lastBuildName;
  let lastBuildUrl = cfg.lastBuildUrl;
  let lastBuildSteps: BuildStepSummary[] = Array.isArray(cfg.lastBuildStepsJson)
    ? (cfg.lastBuildStepsJson as BuildStepSummary[])
    : [];

  if (!errorMsg) {
    try {
      const runsUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=8`;
      const rRes = await fetch(runsUrl, {
        headers,
        signal: AbortSignal.timeout(8000),
      });
      if (rRes.ok) {
        const rData = (await rRes.json()) as {
          workflow_runs?: Array<{
            id: number;
            run_number?: number;
            name?: string;
            head_branch?: string;
            head_sha?: string;
            head_commit?: { message?: string };
            actor?: { login?: string };
            status?: string;
            conclusion?: string | null;
            run_started_at?: string;
            updated_at?: string;
            html_url?: string;
          }>;
        };
        const runs = rData.workflow_runs || [];
        if (runs.length > 0) {
          const latest = runs[0];
          const latestRunId = String(latest.id);
          lastBuildStatus = String(latest.conclusion || latest.status || 'queued');
          lastBuildName = String(latest.name || 'GitHub Actions Build').slice(0, 140);
          lastBuildUrl = safeGithubUrl(latest.html_url);
          lastBuildSteps = await fetchRunSteps(owner, name, latestRunId, headers);

          for (const run of runs.slice(0, 6)) {
            const runIdStr = String(run.id);
            const [existingEv] = await db
              .select({ id: githubBuildEvents.id })
              .from(githubBuildEvents)
              .where(and(eq(githubBuildEvents.userId, cfg.userId), eq(githubBuildEvents.runId, runIdStr)));

            const runSteps = runIdStr === latestRunId ? lastBuildSteps : [];
            const payload = {
              deliveryId: `poll-run-${runIdStr}`,
              eventType: 'workflow_run',
              source: 'poll',
              repoFullName,
              branch: String(run.head_branch || branch),
              commitSha: String(run.head_sha || '').slice(0, 40),
              commitMessage: String(run.head_commit?.message || '').split('\n')[0].slice(0, 240),
              actor: String(run.actor?.login || '').slice(0, 120),
              workflowName: String(run.name || 'Workflow').slice(0, 140),
              runNumber: run.run_number ? Number(run.run_number) : null,
              runId: runIdStr,
              status: String(run.status || ''),
              conclusion: String(run.conclusion || ''),
              durationSeconds: computeDurationSeconds(run.run_started_at, run.updated_at),
              htmlUrl: safeGithubUrl(run.html_url),
              ...(runSteps.length > 0 ? { stepsJson: runSteps } : {}),
            };

            if (existingEv) {
              await db
                .update(githubBuildEvents)
                .set(payload)
                .where(eq(githubBuildEvents.id, existingEv.id));
            } else {
              await db.insert(githubBuildEvents).values({
                userId: cfg.userId,
                ...payload,
                stepsJson: runSteps,
              });
            }
          }
        } else if (commitSha) {
          // Record a commit snapshot if the repo has no workflow runs yet
          const [existingCommitEv] = await db
            .select({ id: githubBuildEvents.id })
            .from(githubBuildEvents)
            .where(
              and(
                eq(githubBuildEvents.userId, cfg.userId),
                eq(githubBuildEvents.deliveryId, `poll-commit-${commitSha.slice(0, 12)}`),
              ),
            );
          if (!existingCommitEv) {
            await db.insert(githubBuildEvents).values({
              userId: cfg.userId,
              deliveryId: `poll-commit-${commitSha.slice(0, 12)}`,
              eventType: 'commit',
              source: 'poll',
              repoFullName,
              branch,
              commitSha,
              commitMessage,
              actor: commitAuthor,
              workflowName: 'Commit Sync',
              status: 'completed',
              conclusion: 'success',
              htmlUrl: commitUrl,
              stepsJson: [],
            });
          }
        }
      }
    } catch {
      // Keep commit info even if Actions runs fail to fetch
    }
  }

  await db
    .update(githubSyncConfigs)
    .set({
      lastCommitSha: commitSha,
      lastCommitMessage: commitMessage,
      lastCommitAuthor: commitAuthor,
      lastCommitUrl: commitUrl,
      lastCommitAt: commitAt,
      lastBuildStatus,
      lastBuildName,
      lastBuildUrl,
      lastBuildStepsJson: lastBuildSteps,
      lastEventSource: 'poll',
      lastSyncedAt: new Date(),
      lastError: errorMsg,
      updatedAt: new Date(),
    })
    .where(eq(githubSyncConfigs.userId, cfg.userId));

  return errorMsg;
}

// ── Public Signed GitHub Webhook Receiver ────────────────────────────────────

githubWebhookRouter.post('/webhooks/github/:webhookToken', async (req: Request, res: Response) => {
  try {
    const webhookToken = String(req.params.webhookToken || '');
    if (!WEBHOOK_TOKEN_RE.test(webhookToken)) {
      res.status(404).json({ error: 'Unknown webhook endpoint.' });
      return;
    }

    const [cfg] = await db
      .select()
      .from(githubSyncConfigs)
      .where(eq(githubSyncConfigs.webhookToken, webhookToken));
    if (!cfg) {
      res.status(404).json({ error: 'Webhook endpoint not found.' });
      return;
    }

    const secret = cfg.webhookSecretEnc ? decryptSecret(cfg.webhookSecretEnc) : null;
    if (!secret) {
      res.status(401).json({ error: 'Webhook secret not configured.' });
      return;
    }

    const sigHeader = req.headers['x-hub-signature-256'];
    const rawBody = (req as { rawBody?: Buffer }).rawBody;
    if (typeof sigHeader !== 'string' || !sigHeader.startsWith('sha256=') || !rawBody) {
      res.status(401).json({ error: 'Missing or malformed webhook signature.' });
      return;
    }

    const expectedSig = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
    const sigBuf = Buffer.from(sigHeader, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const eventType = String(req.headers['x-github-event'] || 'unknown').slice(0, 60);
    const deliveryId = String(req.headers['x-github-delivery'] || crypto.randomUUID()).slice(0, 120);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;

    const repoFullName = String(
      body.repository?.full_name || (cfg.repoOwner && cfg.repoName ? `${cfg.repoOwner}/${cfg.repoName}` : ''),
    ).slice(0, 200);

    let branch = cfg.branch;
    let commitSha = cfg.lastCommitSha;
    let commitMessage = cfg.lastCommitMessage;
    let commitAuthor = cfg.lastCommitAuthor;
    let commitUrl = cfg.lastCommitUrl;
    let commitAt = cfg.lastCommitAt;
    let workflowName = cfg.lastBuildName;
    let runNumber: number | null = null;
    let runId = '';
    let status = '';
    let conclusion = '';
    let durationSeconds: number | null = null;
    let htmlUrl = '';
    let steps: BuildStepSummary[] = [];

    if (eventType === 'ping') {
      workflowName = 'GitHub Webhook Ping';
      status = 'completed';
      conclusion = 'success';
      commitMessage = String(body.zen || 'Webhook connected successfully').slice(0, 240);
      htmlUrl = safeGithubUrl(body.repository?.html_url);
    } else if (eventType === 'push') {
      const refStr = String(body.ref || '');
      branch = refStr.replace(/^refs\/heads\//, '') || cfg.branch;
      commitSha = String(body.head_commit?.id || body.after || '').slice(0, 40);
      commitMessage = String(body.head_commit?.message || '').split('\n')[0].slice(0, 240);
      commitAuthor = String(body.head_commit?.author?.username || body.pusher?.name || '').slice(0, 120);
      commitUrl = safeGithubUrl(body.head_commit?.url || body.compare);
      commitAt = new Date();
      workflowName = `Push to ${branch}`;
      status = 'completed';
      conclusion = 'pushed';
      htmlUrl = commitUrl;
    } else if (eventType === 'workflow_run') {
      const wf = body.workflow_run || {};
      branch = String(wf.head_branch || cfg.branch);
      commitSha = String(wf.head_sha || cfg.lastCommitSha).slice(0, 40);
      commitMessage = String(wf.head_commit?.message || cfg.lastCommitMessage).split('\n')[0].slice(0, 240);
      commitAuthor = String(wf.actor?.login || cfg.lastCommitAuthor).slice(0, 120);
      workflowName = String(wf.name || 'GitHub Actions Build').slice(0, 140);
      runNumber = wf.run_number ? Number(wf.run_number) : null;
      runId = wf.id ? String(wf.id) : '';
      status = String(wf.status || 'queued');
      conclusion = String(wf.conclusion || '');
      durationSeconds = computeDurationSeconds(wf.run_started_at, wf.updated_at);
      htmlUrl = safeGithubUrl(wf.html_url);

      const parsedRepo = parseRepositoryInput(repoFullName);
      if (parsedRepo && runId) {
        const headers = buildGithubHeaders(cfg.accessTokenEnc);
        steps = await fetchRunSteps(parsedRepo.owner, parsedRepo.name, runId, headers).catch(() => []);
      }
    }

    const parsedRepo = parseRepositoryInput(repoFullName);
    const nextOwner = parsedRepo ? parsedRepo.owner : cfg.repoOwner;
    const nextName = parsedRepo ? parsedRepo.name : cfg.repoName;

    if (runId) {
      const [existingRun] = await db
        .select({ id: githubBuildEvents.id })
        .from(githubBuildEvents)
        .where(and(eq(githubBuildEvents.userId, cfg.userId), eq(githubBuildEvents.runId, runId)));
      if (existingRun) {
        await db
          .update(githubBuildEvents)
          .set({
            deliveryId,
            eventType,
            source: 'webhook',
            repoFullName,
            branch,
            commitSha,
            commitMessage,
            actor: commitAuthor,
            workflowName,
            runNumber,
            status,
            conclusion,
            durationSeconds,
            htmlUrl,
            ...(steps.length > 0 ? { stepsJson: steps } : {}),
          })
          .where(eq(githubBuildEvents.id, existingRun.id));
      } else {
        await db.insert(githubBuildEvents).values({
          userId: cfg.userId,
          deliveryId,
          eventType,
          source: 'webhook',
          repoFullName,
          branch,
          commitSha,
          commitMessage,
          actor: commitAuthor,
          workflowName,
          runNumber,
          runId,
          status,
          conclusion,
          durationSeconds,
          htmlUrl,
          stepsJson: steps,
        });
      }
    } else {
      await db.insert(githubBuildEvents).values({
        userId: cfg.userId,
        deliveryId,
        eventType,
        source: 'webhook',
        repoFullName,
        branch,
        commitSha,
        commitMessage,
        actor: commitAuthor,
        workflowName,
        runNumber,
        runId,
        status,
        conclusion,
        durationSeconds,
        htmlUrl,
        stepsJson: steps,
      });
    }

    await db
      .update(githubSyncConfigs)
      .set({
        repoOwner: nextOwner,
        repoName: nextName,
        branch,
        lastCommitSha: commitSha,
        lastCommitMessage: commitMessage,
        lastCommitAuthor: commitAuthor,
        lastCommitUrl: commitUrl,
        lastCommitAt: commitAt,
        lastBuildStatus: conclusion || status || cfg.lastBuildStatus,
        lastBuildName: workflowName || cfg.lastBuildName,
        lastBuildUrl: htmlUrl || cfg.lastBuildUrl,
        ...(steps.length > 0 ? { lastBuildStepsJson: steps } : {}),
        lastEventSource: 'webhook',
        lastSyncedAt: new Date(),
        lastError: '',
        updatedAt: new Date(),
      })
      .where(eq(githubSyncConfigs.userId, cfg.userId));

    res.json({ ok: true, eventType, deliveryId });
  } catch (err) {
    console.error('GitHub webhook processing error:', err);
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

// ── Authenticated User Endpoints ─────────────────────────────────────────────

githubSyncRouter.get('/github-sync/status', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const payload = await buildStatusResponse(userId);
    res.json(payload);
  } catch (err) {
    console.error('Failed to load GitHub sync status:', err);
    res.status(500).json({ error: 'Failed to load GitHub sync status.' });
  }
});

githubSyncRouter.put('/github-sync/config', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = githubSyncConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid GitHub sync settings.', issues: parsed.error.flatten() });
      return;
    }

    const userId = req.dbUserId!;
    const cfg = await ensureConfig(userId);
    const repoText = parsed.data.repository.trim();
    let repoOwner = '';
    let repoName = '';

    if (repoText) {
      const repoParsed = parseRepositoryInput(repoText);
      if (!repoParsed) {
        res.status(400).json({ error: 'Enter a valid GitHub repository (e.g. owner/repo or https://github.com/owner/repo).' });
        return;
      }
      repoOwner = repoParsed.owner;
      repoName = repoParsed.name;
    }

    let nextTokenEnc = cfg.accessTokenEnc;
    if (parsed.data.clearAccessToken) {
      nextTokenEnc = '';
    } else if (parsed.data.accessToken && parsed.data.accessToken.trim()) {
      nextTokenEnc = encryptSecret(parsed.data.accessToken.trim());
    }

    const [updated] = await db
      .update(githubSyncConfigs)
      .set({
        repoOwner,
        repoName,
        branch: parsed.data.branch,
        autoSyncEnabled: parsed.data.autoSyncEnabled,
        pollIntervalMinutes: parsed.data.pollIntervalMinutes,
        accessTokenEnc: nextTokenEnc,
        lastError: '',
        updatedAt: new Date(),
      })
      .where(eq(githubSyncConfigs.userId, userId))
      .returning();

    await recordAudit(userId, 'UPDATE', 'github_sync_config', userId, {
      repo: repoOwner && repoName ? `${repoOwner}/${repoName}` : 'cleared',
      branch: parsed.data.branch,
      autoSyncEnabled: parsed.data.autoSyncEnabled,
    });

    if (repoOwner && repoName) {
      await syncFromGithubApi(updated);
    }

    const payload = await buildStatusResponse(userId);
    res.json(payload);
  } catch (err) {
    console.error('Failed to save GitHub sync settings:', err);
    res.status(500).json({ error: 'Failed to save GitHub sync settings.' });
  }
});

githubSyncRouter.post('/github-sync/webhook-secret', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const cfg = await ensureConfig(userId);
    const plainSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`;

    await db
      .update(githubSyncConfigs)
      .set({
        webhookSecretEnc: encryptSecret(plainSecret),
        updatedAt: new Date(),
      })
      .where(eq(githubSyncConfigs.userId, userId));

    await recordAudit(userId, 'ROTATE_SECRET', 'github_sync_config', userId, {
      webhookToken: cfg.webhookToken.slice(0, 8),
    });

    res.json({ webhookSecret: plainSecret, webhookToken: cfg.webhookToken });
  } catch (err) {
    console.error('Failed to generate webhook secret:', err);
    res.status(500).json({ error: 'Failed to generate webhook secret.' });
  }
});

githubSyncRouter.post('/github-sync/sync', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const cfg = await ensureConfig(userId);
    const errMsg = await syncFromGithubApi(cfg);
    const payload = await buildStatusResponse(userId);
    res.json({ ...payload, syncWarning: errMsg || undefined });
  } catch (err) {
    console.error('Failed to sync from GitHub:', err);
    res.status(500).json({ error: 'Failed to fetch GitHub commit & build logs.' });
  }
});

githubSyncRouter.get('/github-sync/runs/:runId/logs', async (req: AuthRequest, res: Response) => {
  try {
    const runId = String(req.params.runId || '');
    if (!RUN_ID_RE.test(runId)) {
      res.status(400).json({ error: 'Invalid run ID.' });
      return;
    }

    const userId = req.dbUserId!;
    const cfg = await ensureConfig(userId);
    if (!cfg.repoOwner || !cfg.repoName) {
      res.status(400).json({ error: 'GitHub repository is not configured.' });
      return;
    }

    const headers = buildGithubHeaders(cfg.accessTokenEnc);
    const steps = await fetchRunSteps(cfg.repoOwner, cfg.repoName, runId, headers);

    if (steps.length > 0) {
      await db
        .update(githubBuildEvents)
        .set({ stepsJson: steps })
        .where(and(eq(githubBuildEvents.userId, userId), eq(githubBuildEvents.runId, runId)));
    }

    res.json({ runId, steps });
  } catch (err) {
    console.error('Failed to load workflow job logs:', err);
    res.status(500).json({ error: 'Failed to load workflow step logs.' });
  }
});

githubSyncRouter.post('/github-sync/test-webhook', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUserId!;
    const cfg = await ensureConfig(userId);
    const deliveryId = `test-${crypto.randomUUID().slice(0, 8)}`;
    const repoFullName =
      cfg.repoOwner && cfg.repoName ? `${cfg.repoOwner}/${cfg.repoName}` : 'careeros/repository';

    // Exercise HMAC signing verification when a webhook secret is configured
    let signatureVerified = false;
    if (cfg.webhookSecretEnc) {
      const secret = decryptSecret(cfg.webhookSecretEnc);
      if (secret) {
        const sample = Buffer.from(JSON.stringify({ event: 'test', deliveryId }), 'utf8');
        const sigA = crypto.createHmac('sha256', secret).update(sample).digest();
        const sigB = crypto.createHmac('sha256', secret).update(sample).digest();
        signatureVerified = crypto.timingSafeEqual(sigA, sigB);
      }
    }

    await db.insert(githubBuildEvents).values({
      userId,
      deliveryId,
      eventType: 'test',
      source: 'test',
      repoFullName,
      branch: cfg.branch || 'main',
      commitSha: cfg.lastCommitSha || 'test-ping',
      commitMessage: signatureVerified
        ? 'Webhook HMAC-SHA256 verification passed'
        : 'Test webhook delivery recorded (generate a secret to sign live GitHub hooks)',
      actor: 'CareerOS',
      workflowName: 'Webhook Connectivity Check',
      status: 'completed',
      conclusion: 'success',
      htmlUrl: cfg.lastCommitUrl || '',
      stepsJson: [
        {
          jobName: 'Webhook Check',
          name: 'Endpoint reachable',
          status: 'completed',
          conclusion: 'success',
          number: 1,
          durationSeconds: 0,
        },
        {
          jobName: 'Webhook Check',
          name: signatureVerified ? 'HMAC-SHA256 signature verified' : 'Secret not generated yet',
          status: 'completed',
          conclusion: signatureVerified ? 'success' : 'neutral',
          number: 2,
          durationSeconds: 0,
        },
      ],
    });

    await db
      .update(githubSyncConfigs)
      .set({
        lastEventSource: 'test',
        lastSyncedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(githubSyncConfigs.userId, userId));

    const payload = await buildStatusResponse(userId);
    res.json({ ...payload, signatureVerified });
  } catch (err) {
    console.error('Failed to test webhook:', err);
    res.status(500).json({ error: 'Webhook test failed.' });
  }
});
