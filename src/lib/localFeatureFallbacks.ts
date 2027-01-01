import { offlineDb } from './offlineDb.ts';
import { handleLocalPersonalGoalsRequest } from './localPersonalGoalsApi.ts';
import {
  buildDailyComparisonSeries,
  CATEGORY_TO_GOAL_KEY,
  computeCategoryTotals,
  formatHourSlot,
  getDateRangeForPeriod,
  getIstNowParts,
  isLearningCategory,
  isValidActivityCategory,
  LEARNING_CATEGORIES,
} from './timeTrackerUtils.ts';
import { getCachedTimeTrackerDay, rebuildDaySnapshotWithEntries } from './timeTrackerOffline.ts';
import type {
  ActivityCategory,
  DailyPlan24hRecord,
  DayPlanBlockItem,
  DayTemplate,
  HourlyTimeEntry,
  HourEntryStatus,
  TimeTrackerDayResponse,
  TimeTrackerReportResponse,
  WrapUpSummary,
} from '../types/timeTracker.ts';
import type { PersonalGoalsState } from '../types/personalGoals.ts';
import type { GithubBuildEvent, GithubSyncConfig, GithubSyncStatusResponse } from '../types/githubSync.ts';
import {
  DEFAULT_GUARDIAN_CONFIG,
  normalizeGuardianConfig,
  type FocusGuardianConfig,
} from './nativeGuardian.ts';

function jsonResp(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-CareerOS-Source': 'local-db',
    },
  });
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

async function readKV<T>(userId: string, name: string, fallback: T): Promise<T> {
  try {
    const row = await offlineDb.localKV.get(`${userId}:ldb:${name}`);
    return row ? (row.value as T) : fallback;
  } catch {
    return fallback;
  }
}

async function writeKV<T>(userId: string, name: string, value: T): Promise<void> {
  try {
    await offlineDb.localKV.put({
      key: `${userId}:ldb:${name}`,
      userId,
      value,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Ignore storage quota errors
  }
}

function createDefaultGithubConfig(): GithubSyncConfig {
  return {
    repoOwner: '',
    repoName: '',
    branch: 'main',
    autoSyncEnabled: true,
    pollIntervalMinutes: 5,
    webhookToken: uid('ghw'),
    hasWebhookSecret: false,
    hasAccessToken: false,
    lastCommitSha: '',
    lastCommitMessage: '',
    lastCommitAuthor: '',
    lastCommitUrl: '',
    lastCommitAt: null,
    lastBuildStatus: '',
    lastBuildName: '',
    lastBuildUrl: '',
    lastBuildSteps: [],
    lastEventSource: 'local-cache',
    lastSyncedAt: null,
    lastError: '',
  };
}

async function readLocalPgState(userId: string): Promise<PersonalGoalsState | null> {
  try {
    const resp = await handleLocalPersonalGoalsRequest(userId, 'GET', '/api/v1/personal-goals/state', {});
    if (resp && resp.ok) {
      return (await resp.json()) as PersonalGoalsState;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function handleLocalFeatureRoutes(params: {
  userId: string;
  email: string;
  method: string;
  pathname: string;
  sp: URLSearchParams;
  body: Record<string, unknown>;
  headers?: HeadersInit;
}): Promise<Response | null> {
  const { userId, method, pathname, sp, body } = params;
  const nowIso = new Date().toISOString();

  // ── GitHub Sync & Build Status ───────────────────────────────────────────
  if (pathname.startsWith('/api/v1/github-sync')) {
    const config = await readKV<GithubSyncConfig>(userId, 'github_sync_config', createDefaultGithubConfig());
    const events = await readKV<GithubBuildEvent[]>(userId, 'github_sync_events', []);

    if (pathname === '/api/v1/github-sync/status' && method === 'GET') {
      const resp: GithubSyncStatusResponse = {
        config,
        events,
        suggestedRepository: config.repoOwner && config.repoName ? `${config.repoOwner}/${config.repoName}` : '',
      };
      return jsonResp(resp);
    }

    if (pathname === '/api/v1/github-sync/config' && method === 'PUT') {
      const repoRaw = typeof body.repository === 'string' ? body.repository.trim() : '';
      let repoOwner = config.repoOwner;
      let repoName = config.repoName;
      if (repoRaw) {
        const cleaned = repoRaw
          .replace(/^https?:\/\/github\.com\//i, '')
          .replace(/\.git$/i, '')
          .replace(/^\/+|\/+$/g, '');
        const parts = cleaned.split('/');
        if (parts.length >= 2 && parts[0] && parts[1]) {
          repoOwner = parts[0];
          repoName = parts[1];
        }
      } else if (body.repository === '') {
        repoOwner = '';
        repoName = '';
      }

      const next: GithubSyncConfig = {
        ...config,
        repoOwner,
        repoName,
        branch: typeof body.branch === 'string' && body.branch.trim() ? body.branch.trim() : config.branch,
        autoSyncEnabled:
          typeof body.autoSyncEnabled === 'boolean' ? body.autoSyncEnabled : config.autoSyncEnabled,
        pollIntervalMinutes:
          typeof body.pollIntervalMinutes === 'number'
            ? Math.max(1, Math.min(60, body.pollIntervalMinutes))
            : config.pollIntervalMinutes,
        hasAccessToken: body.clearAccessToken
          ? false
          : typeof body.accessToken === 'string' && body.accessToken.trim()
            ? true
            : config.hasAccessToken,
        lastError: '',
      };
      await writeKV(userId, 'github_sync_config', next);
      return jsonResp({
        config: next,
        events,
        suggestedRepository: repoOwner && repoName ? `${repoOwner}/${repoName}` : '',
      } satisfies GithubSyncStatusResponse);
    }

    if (pathname === '/api/v1/github-sync/sync' && method === 'POST') {
      return jsonResp({
        config,
        events,
        suggestedRepository: config.repoOwner && config.repoName ? `${config.repoOwner}/${config.repoName}` : '',
        syncWarning: 'Showing cached GitHub status while offline.',
      } satisfies GithubSyncStatusResponse);
    }

    if (pathname === '/api/v1/github-sync/webhook/rotate-secret' && method === 'POST') {
      const next: GithubSyncConfig = { ...config, hasWebhookSecret: true };
      await writeKV(userId, 'github_sync_config', next);
      return jsonResp({
        webhookSecret: uid('ghsec'),
        webhookToken: next.webhookToken,
      });
    }

    if (pathname === '/api/v1/github-sync/test-webhook' && method === 'POST') {
      const sampleEvent: GithubBuildEvent = {
        id: uid('ghb'),
        deliveryId: uid('del'),
        eventType: 'workflow_run',
        source: 'local-test',
        repoFullName: config.repoOwner && config.repoName ? `${config.repoOwner}/${config.repoName}` : 'local/careeros',
        branch: config.branch || 'main',
        commitSha: config.lastCommitSha || 'local00',
        commitMessage: 'Local webhook connectivity test',
        actor: 'local-user',
        workflowName: 'CareerOS Build Check',
        runNumber: events.length + 1,
        runId: '',
        status: 'completed',
        conclusion: 'success',
        durationSeconds: 12,
        htmlUrl: '',
        steps: [
          {
            jobName: 'verify',
            name: 'Local preview webhook test',
            status: 'completed',
            conclusion: 'success',
            number: 1,
            durationSeconds: 12,
          },
        ],
        createdAt: nowIso,
      };
      const nextEvents = [sampleEvent, ...events].slice(0, 30);
      await writeKV(userId, 'github_sync_events', nextEvents);
      return jsonResp({
        config: { ...config, lastBuildStatus: 'success', lastBuildName: sampleEvent.workflowName, lastSyncedAt: nowIso },
        events: nextEvents,
        suggestedRepository: config.repoOwner && config.repoName ? `${config.repoOwner}/${config.repoName}` : '',
      } satisfies GithubSyncStatusResponse);
    }

    if (pathname.match(/^\/api\/v1\/github-sync\/runs\/[^/]+\/logs$/) && method === 'GET') {
      return jsonResp({ steps: [] });
    }
  }

  // ── 24-Hour Time Tracker ─────────────────────────────────────────────────
  if (pathname.startsWith('/api/v1/time-tracker')) {
    const entries = await readKV<HourlyTimeEntry[]>(userId, 'tt_entries', []);
    const pgState = await readLocalPgState(userId);
    const todayIst = getIstNowParts().date;

    const enrichBase = (dateStr: string, cachedDay: TimeTrackerDayResponse | null): TimeTrackerDayResponse | null => {
      const goals = (pgState?.goals || []).map((g) => ({ id: g.id, goalKey: g.goalKey, title: g.title }));
      const concepts = (pgState?.concepts || []).map((c) => {
        const g = pgState?.goals.find((x) => x.id === c.goalId);
        return {
          id: c.id,
          goalId: c.goalId,
          goalKey: g?.goalKey || '',
          title: c.title,
          status: c.status,
        };
      });
      const plan =
        pgState?.dailyPlan && pgState.dailyPlan.planDate === dateStr
          ? {
              planDate: pgState.dailyPlan.planDate,
              availableMinutes: pgState.dailyPlan.availableMinutes,
              plannedTotalMinutes: pgState.dailyPlan.items.reduce((s, it) => s + (it.plannedMinutes || 0), 0),
              items: pgState.dailyPlan.items.map((it) => ({
                id: it.id,
                goalId: it.goalId,
                goalKey: it.goalKey,
                goalTitle: it.goalTitle,
                conceptId: it.conceptId ?? null,
                title: it.title,
                plannedMinutes: it.plannedMinutes,
                done: it.done,
              })),
            }
          : cachedDay?.dailyPlan || null;

      return {
        ...(cachedDay || rebuildDaySnapshotWithEntries(null, dateStr, [])),
        goals: goals.length > 0 ? goals : cachedDay?.goals || [],
        concepts: concepts.length > 0 ? concepts : cachedDay?.concepts || [],
        dailyPlan: plan,
      };
    };

    if (pathname === '/api/v1/time-tracker/day' && method === 'GET') {
      const dateStr = sp.get('date') || todayIst;
      const cached = await getCachedTimeTrackerDay(userId, dateStr);
      const dayEntries =
        entries.filter((e) => e.entryDate === dateStr).length > 0
          ? entries.filter((e) => e.entryDate === dateStr)
          : cached?.entries || [];
      const base = enrichBase(dateStr, cached);
      return jsonResp(rebuildDaySnapshotWithEntries(base, dateStr, dayEntries));
    }

    if (pathname === '/api/v1/time-tracker/entries' && method === 'POST') {
      const entryDate = typeof body.entryDate === 'string' && body.entryDate ? body.entryDate : todayIst;
      const hourSlot = Math.max(0, Math.min(23, Number(body.hourSlot) || 0));
      const rawCat = typeof body.category === 'string' ? body.category : 'Others';
      const category: ActivityCategory = isValidActivityCategory(rawCat) ? rawCat : 'Others';
      const durationMinutes = Math.max(1, Math.min(60, Number(body.durationMinutes) || 30));
      const goalKey = CATEGORY_TO_GOAL_KEY[category];
      const linkedGoalId =
        typeof body.linkedGoalId === 'string' && body.linkedGoalId
          ? body.linkedGoalId
          : goalKey
            ? pgState?.goals.find((g) => g.goalKey === goalKey)?.id || null
            : null;

      const created: HourlyTimeEntry = {
        id: uid('tt'),
        entryDate,
        hourSlot,
        entryStatus: 'logged',
        category,
        activityName: typeof body.activityName === 'string' && body.activityName.trim() ? body.activityName.trim() : category,
        description: typeof body.description === 'string' ? body.description : '',
        durationMinutes,
        startTime: typeof body.startTime === 'string' ? body.startTime : '',
        endTime: typeof body.endTime === 'string' ? body.endTime : '',
        source: body.source === 'automatic' ? 'automatic' : 'manual',
        linkedGoalId,
        linkedConceptId: category === 'Others' || typeof body.linkedConceptId !== 'string' ? null : body.linkedConceptId,
        linkedProjectId: typeof body.linkedProjectId === 'string' && body.linkedProjectId ? body.linkedProjectId : null,
        changeHistory: [{ at: nowIso, action: 'created', note: 'Saved locally' }],
        clientMutationId: typeof body.clientMutationId === 'string' ? body.clientMutationId : null,
        createdAt: nowIso,
        updatedAt: nowIso,
        pendingSync: true,
      };
      const filtered = entries.filter(
        (e) =>
          !(
            e.entryDate === entryDate &&
            e.hourSlot === hourSlot &&
            (e.entryStatus === 'unavailable' || e.entryStatus === 'unrecorded')
          ),
      );
      filtered.push(created);
      await writeKV(userId, 'tt_entries', filtered);
      return jsonResp({ id: created.id, entry: created }, 201);
    }

    if (pathname === '/api/v1/time-tracker/entries/bulk' && method === 'POST') {
      const entryDate = typeof body.entryDate === 'string' && body.entryDate ? body.entryDate : todayIst;
      const rawSlots = Array.isArray(body.hourSlots) ? body.hourSlots : [];
      const uniqueSlots = Array.from(
        new Set(rawSlots.map((s) => Math.max(0, Math.min(23, Number(s) || 0)))),
      ).sort((a, b) => a - b);
      if (uniqueSlots.length === 0) {
        return jsonResp({ error: 'Select at least one hour slot.' }, 400);
      }
      const rawCat = typeof body.category === 'string' ? body.category : 'Others';
      const category: ActivityCategory = isValidActivityCategory(rawCat) ? rawCat : 'Others';
      const requestedMins = Math.max(1, Math.min(60, Number(body.durationMinutes) || 30));
      const fillRemainingOnly = Boolean(body.fillRemainingOnly);
      const baseMutId = typeof body.clientMutationId === 'string' && body.clientMutationId.trim() ? body.clientMutationId.trim() : '';
      const goalKey = CATEGORY_TO_GOAL_KEY[category];
      const linkedGoalId =
        typeof body.linkedGoalId === 'string' && body.linkedGoalId
          ? body.linkedGoalId
          : goalKey
            ? pgState?.goals.find((g) => g.goalKey === goalKey)?.id || null
            : null;
      const linkedProjectId =
        typeof body.linkedProjectId === 'string' && body.linkedProjectId ? body.linkedProjectId : null;

      let working = [...entries];
      const createdRows: HourlyTimeEntry[] = [];
      const skipped: Array<{ hourSlot: number; reason: string }> = [];
      let duplicateCount = 0;
      let totalMinutesAdded = 0;

      for (const slot of uniqueSlots) {
        const scopedMutId = baseMutId ? `${baseMutId}:h${slot}` : null;
        if (scopedMutId) {
          const dup = working.find((e) => e.clientMutationId === scopedMutId);
          if (dup) {
            duplicateCount++;
            createdRows.push(dup);
            continue;
          }
        }
        const existingInSlot = working.filter((e) => e.entryDate === entryDate && e.hourSlot === slot);
        const usedMins = existingInSlot
          .filter((e) => e.entryStatus === 'logged')
          .reduce((s, e) => s + Math.max(0, e.durationMinutes), 0);
        const remaining = Math.max(0, 60 - usedMins);
        if (remaining <= 0) {
          skipped.push({ hourSlot: slot, reason: `${String(slot).padStart(2, '0')}:00 is already full (60/60m).` });
          continue;
        }
        let minsToLog = requestedMins;
        if (minsToLog > remaining) {
          if (!fillRemainingOnly) {
            skipped.push({ hourSlot: slot, reason: `Only ${remaining}m left in ${String(slot).padStart(2, '0')}:00.` });
            continue;
          }
          minsToLog = remaining;
        }
        working = working.filter(
          (e) =>
            !(
              e.entryDate === entryDate &&
              e.hourSlot === slot &&
              (e.entryStatus === 'unavailable' || e.entryStatus === 'unrecorded')
            ),
        );
        const row: HourlyTimeEntry = {
          id: uid('tt'),
          entryDate,
          hourSlot: slot,
          entryStatus: 'logged',
          category,
          activityName: typeof body.activityName === 'string' && body.activityName.trim() ? body.activityName.trim() : category,
          description: typeof body.description === 'string' ? body.description : '',
          durationMinutes: minsToLog,
          startTime: typeof body.startTime === 'string' ? body.startTime : '',
          endTime: typeof body.endTime === 'string' ? body.endTime : '',
          source: body.source === 'automatic' ? 'automatic' : 'manual',
          linkedGoalId,
          linkedConceptId: category === 'Others' || typeof body.linkedConceptId !== 'string' ? null : body.linkedConceptId,
          linkedProjectId,
          changeHistory: [{ at: nowIso, action: 'created', note: `Bulk logged locally across ${uniqueSlots.length} hours` }],
          clientMutationId: scopedMutId,
          createdAt: nowIso,
          updatedAt: nowIso,
          pendingSync: true,
        };
        working.push(row);
        createdRows.push(row);
        totalMinutesAdded += minsToLog;
      }

      await writeKV(userId, 'tt_entries', working);
      const createdCount = createdRows.length - duplicateCount;
      if (createdCount === 0 && duplicateCount === 0 && skipped.length > 0) {
        return jsonResp(
          { error: skipped[0].reason, createdCount: 0, duplicateCount: 0, skippedCount: skipped.length, totalMinutesAdded: 0, createdIds: [], entries: [], skipped },
          400,
        );
      }
      return jsonResp(
        {
          createdCount,
          duplicateCount,
          skippedCount: skipped.length,
          totalMinutesAdded,
          createdIds: createdRows.map((r) => r.id),
          entries: createdRows,
          skipped,
        },
        createdCount > 0 ? 201 : 200,
      );
    }

    const ttEntryMatch = pathname.match(/^\/api\/v1\/time-tracker\/entries\/([^/]+)$/);
    if (ttEntryMatch && method === 'PATCH') {
      const id = decodeURIComponent(ttEntryMatch[1]);
      const idx = entries.findIndex((e) => e.id === id);
      if (idx === -1) return jsonResp({ error: 'Entry not found locally.' }, 404);
      const cur = entries[idx];
      const rawCat = typeof body.category === 'string' ? body.category : cur.category;
      const category: ActivityCategory = isValidActivityCategory(rawCat) ? rawCat : cur.category;
      const next: HourlyTimeEntry = {
        ...cur,
        hourSlot: typeof body.hourSlot === 'number' ? Math.max(0, Math.min(23, body.hourSlot)) : cur.hourSlot,
        category,
        activityName: typeof body.activityName === 'string' ? body.activityName : cur.activityName,
        description: typeof body.description === 'string' ? body.description : cur.description,
        durationMinutes:
          typeof body.durationMinutes === 'number'
            ? Math.max(1, Math.min(60, body.durationMinutes))
            : cur.durationMinutes,
        linkedConceptId:
          category === 'Others'
            ? null
            : body.linkedConceptId !== undefined
              ? (body.linkedConceptId as string | null)
              : cur.linkedConceptId,
        updatedAt: nowIso,
      };
      entries[idx] = next;
      await writeKV(userId, 'tt_entries', entries);
      return jsonResp({ entry: next });
    }

    if (ttEntryMatch && method === 'DELETE') {
      const id = decodeURIComponent(ttEntryMatch[1]);
      const next = entries.filter((e) => e.id !== id);
      await writeKV(userId, 'tt_entries', next);
      return jsonResp({ deleted: true });
    }

    if (pathname === '/api/v1/time-tracker/hours/mark' && method === 'POST') {
      const entryDate = typeof body.entryDate === 'string' && body.entryDate ? body.entryDate : todayIst;
      const hourSlot = Math.max(0, Math.min(23, Number(body.hourSlot) || 0));
      const status: Exclude<HourEntryStatus, 'logged'> =
        body.status === 'unavailable' ? 'unavailable' : 'unrecorded';
      const created: HourlyTimeEntry = {
        id: uid('ttm'),
        entryDate,
        hourSlot,
        entryStatus: status,
        category: 'Others',
        activityName: status === 'unavailable' ? 'Unavailable' : 'Not recorded',
        description: typeof body.reason === 'string' ? body.reason : '',
        durationMinutes: 0,
        linkedGoalId: null,
        linkedConceptId: null,
        changeHistory: [{ at: nowIso, action: 'marked', note: typeof body.reason === 'string' ? body.reason : '' }],
        clientMutationId: typeof body.clientMutationId === 'string' ? body.clientMutationId : null,
        createdAt: nowIso,
        updatedAt: nowIso,
        pendingSync: true,
      };
      const next = entries.filter((e) => !(e.entryDate === entryDate && e.hourSlot === hourSlot));
      next.push(created);
      await writeKV(userId, 'tt_entries', next);
      return jsonResp({ entry: created }, 201);
    }

    if (pathname === '/api/v1/time-tracker/history' && method === 'GET') {
      const startDate = sp.get('startDate') || '0000-01-01';
      const endDate = sp.get('endDate') || '9999-12-31';
      const cat = sp.get('category') || 'All';
      const q = (sp.get('q') || '').trim().toLowerCase();
      const filtered = entries
        .filter((e) => {
          if (e.entryDate < startDate || e.entryDate > endDate) return false;
          if (cat !== 'All' && e.category !== cat) return false;
          if (q && !e.activityName.toLowerCase().includes(q) && !e.description.toLowerCase().includes(q)) return false;
          return true;
        })
        .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.hourSlot - a.hourSlot);
      return jsonResp({ items: filtered });
    }

    if (pathname === '/api/v1/time-tracker/report' && method === 'GET') {
      const rawPeriod = sp.get('period');
      const period: 'daily' | 'weekly' | 'monthly' =
        rawPeriod === 'weekly' || rawPeriod === 'monthly' ? rawPeriod : 'daily';
      const anchorDate = sp.get('date') || todayIst;
      const { start, end, dates } = getDateRangeForPeriod(period, anchorDate);

      const inRange = entries.filter((e) => e.entryDate >= start && e.entryDate <= end);
      const loggedEntries = inRange.filter((e) => e.entryStatus === 'logged');
      const categoryTotals = computeCategoryTotals(inRange);
      const totalRecordedMinutes = categoryTotals.reduce((s, c) => s + c.minutes, 0);
      const totalLearningMinutes = categoryTotals.filter((c) => c.isLearning).reduce((s, c) => s + c.minutes, 0);
      const totalOthersMinutes = categoryTotals.filter((c) => !c.isLearning).reduce((s, c) => s + c.minutes, 0);
      const dailySeries = buildDailyComparisonSeries(dates, inRange);
      const activeDaysCount = dailySeries.filter((d) => d.learningMinutes > 0).length;
      const totalDaysInRange = dates.length || 1;
      const consistencyPct = Math.round((activeDaysCount / totalDaysInRange) * 100);

      let mostActiveLearningCategory: ActivityCategory | null = null;
      let maxLearningMins = 0;
      for (const ct of categoryTotals) {
        if (ct.isLearning && ct.minutes > maxLearningMins) {
          maxLearningMins = ct.minutes;
          mostActiveLearningCategory = ct.category;
        }
      }

      const daySnap = rebuildDaySnapshotWithEntries(null, anchorDate, inRange.filter((e) => e.entryDate === anchorDate));
      const missedSlots = daySnap.slots.filter((s) => s.state === 'pending');

      const goalProgress = LEARNING_CATEGORIES.map((cat) => {
        const gKey = CATEGORY_TO_GOAL_KEY[cat];
        const goal = pgState?.goals.find((g) => g.goalKey === gKey);
        const goalConcepts = goal ? (pgState?.concepts || []).filter((c) => c.goalId === goal.id) : [];
        const completedConcepts = goalConcepts.filter((c) => c.status === 'Completed').length;
        const catTotal = categoryTotals.find((c) => c.category === cat)?.minutes || 0;
        return {
          goalId: goal?.id || gKey || cat,
          goalKey: gKey || '',
          category: cat,
          title: goal?.title || cat,
          recordedMinutes: catTotal,
          completedConcepts,
          totalConcepts: goalConcepts.length,
          progressPct: goal?.progressPct || 0,
        };
      });

      const unfinishedConcepts = (pgState?.concepts || [])
        .filter((c) => c.status !== 'Completed')
        .slice(0, 20)
        .map((c) => ({
          id: c.id,
          goalTitle: pgState?.goals.find((g) => g.id === c.goalId)?.title || 'Goal',
          title: c.title,
          status: c.status,
          actualMinutes: c.actualMinutes,
        }));

      const learningNotes = loggedEntries
        .filter((e) => isLearningCategory(e.category) && e.description.trim())
        .slice(-25)
        .reverse()
        .map((e) => ({
          date: e.entryDate,
          title: `${e.category}: ${e.activityName}`,
          detail: e.description.trim(),
        }));

      const report: TimeTrackerReportResponse = {
        period,
        anchorDate,
        rangeStart: start,
        rangeEnd: end,
        timezone: 'Asia/Kolkata',
        categoryTotals,
        totalRecordedMinutes,
        totalLearningMinutes,
        totalOthersMinutes,
        dailySeries,
        activeDaysCount,
        totalDaysInRange,
        consistencyPct,
        mostActiveLearningCategory,
        activitiesCount: loggedEntries.length,
        missedHoursCount: missedSlots.length,
        missedHourLabels: missedSlots.map((s) => s.label || formatHourSlot(s.hourSlot)),
        learningNotes,
        goalProgress,
        unfinishedConcepts,
        recentEntries: loggedEntries.slice(-20).reverse(),
      };
      return jsonResp(report);
    }

    // Saved Day Templates (local offline fallback)
    const templates = await readKV<DayTemplate[]>(userId, 'day_templates', []);
    if (pathname === '/api/v1/time-tracker/templates' && method === 'GET') {
      return jsonResp({ items: templates });
    }
    if (pathname === '/api/v1/time-tracker/templates' && method === 'POST') {
      const blocks = Array.isArray(body.blocks) ? (body.blocks as DayPlanBlockItem[]) : [];
      const created: DayTemplate = {
        id: uid('tpl'),
        name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Saved Template',
        description: typeof body.description === 'string' ? body.description.trim() : '',
        blocks,
        isDefault: Boolean(body.isDefault),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const next = [created, ...templates];
      await writeKV(userId, 'day_templates', next);
      return jsonResp({ id: created.id, template: created }, 201);
    }
    const tplMatch = pathname.match(/^\/api\/v1\/time-tracker\/templates\/([^/]+)$/);
    if (tplMatch && method === 'PATCH') {
      const id = decodeURIComponent(tplMatch[1]);
      const idx = templates.findIndex((t) => t.id === id);
      if (idx === -1) return jsonResp({ error: 'Template not found locally.' }, 404);
      const updated: DayTemplate = {
        ...templates[idx],
        name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : templates[idx].name,
        description: typeof body.description === 'string' ? body.description : templates[idx].description,
        blocks: Array.isArray(body.blocks) ? (body.blocks as DayPlanBlockItem[]) : templates[idx].blocks,
        isDefault: typeof body.isDefault === 'boolean' ? body.isDefault : templates[idx].isDefault,
        updatedAt: nowIso,
      };
      templates[idx] = updated;
      await writeKV(userId, 'day_templates', templates);
      return jsonResp({ template: updated });
    }
    if (tplMatch && method === 'DELETE') {
      const id = decodeURIComponent(tplMatch[1]);
      await writeKV(userId, 'day_templates', templates.filter((t) => t.id !== id));
      return jsonResp({ deleted: true });
    }

    // 24-Hour Plans (local offline fallback)
    const plansMap = await readKV<Record<string, DailyPlan24hRecord>>(userId, 'daily_plan_24h', {});
    if (pathname === '/api/v1/time-tracker/plan-24h' && method === 'GET') {
      const dateStr = sp.get('date') || todayIst;
      return jsonResp({ plan: plansMap[dateStr] || null });
    }
    const planPutMatch = pathname.match(/^\/api\/v1\/time-tracker\/plan-24h\/([^/]+)$/);
    if (planPutMatch && method === 'PUT') {
      const planDate = decodeURIComponent(planPutMatch[1]);
      const saved: DailyPlan24hRecord = {
        id: plansMap[planDate]?.id || uid('plan24'),
        planDate,
        templateId: typeof body.templateId === 'string' ? body.templateId : null,
        templateName: typeof body.templateName === 'string' ? body.templateName : '',
        blocks: Array.isArray(body.blocks) ? (body.blocks as DayPlanBlockItem[]) : [],
        notes: typeof body.notes === 'string' ? body.notes : '',
        updatedAt: nowIso,
      };
      plansMap[planDate] = saved;
      await writeKV(userId, 'daily_plan_24h', plansMap);
      return jsonResp({ plan: saved });
    }

    // 5-Minute Evening Wrap-Up (local offline fallback)
    if (pathname === '/api/v1/time-tracker/wrap-up' && method === 'GET') {
      const dateStr = sp.get('date') || todayIst;
      const dObj = new Date(`${dateStr}T00:00:00Z`);
      dObj.setUTCDate(dObj.getUTCDate() + 1);
      const tomorrowDate = dObj.toISOString().slice(0, 10);
      const dayEntries = entries.filter((e) => e.entryDate === dateStr);
      const snap = rebuildDaySnapshotWithEntries(enrichBase(dateStr, null), dateStr, dayEntries);
      const pendingHourSlots = snap.slots.filter((s) => s.state === 'pending').map((s) => s.hourSlot);
      const categoryTotals = computeCategoryTotals(dayEntries);
      const totalRecordedMinutes = categoryTotals.reduce((s, c) => s + c.minutes, 0);
      const totalLearningMinutes = categoryTotals.filter((c) => c.isLearning).reduce((s, c) => s + c.minutes, 0);
      const totalOthersMinutes = categoryTotals.filter((c) => !c.isLearning).reduce((s, c) => s + c.minutes, 0);
      const { start: weekStart, end: weekEnd } = getDateRangeForPeriod('weekly', dateStr);
      const weeklyLearningMinutes = entries
        .filter((e) => e.entryDate >= weekStart && e.entryDate <= weekEnd && e.entryStatus === 'logged' && isLearningCategory(e.category))
        .reduce((s, e) => s + Math.max(0, e.durationMinutes), 0);
      const weeklyTargetHours = 10;
      const wrapSummary: WrapUpSummary = {
        date: dateStr,
        tomorrowDate,
        totalRecordedMinutes,
        totalLearningMinutes,
        totalOthersMinutes,
        accountedHoursCount: snap.accountedHoursCount,
        pendingHoursCount: snap.pendingHoursCount,
        pendingHourSlots,
        categoryTotals,
        topProjects: [],
        weeklyTargetHours,
        weeklyLearningMinutes,
        weeklyCompletionPct: Math.min(100, Math.round((weeklyLearningMinutes / (weeklyTargetHours * 60)) * 100)),
        existingReview: null,
        tomorrowPlanTemplateName: plansMap[tomorrowDate]?.templateName || '',
        suggestedLearnedText: dayEntries
          .filter((e) => e.entryStatus === 'logged' && isLearningCategory(e.category) && e.category !== 'Full-Stack Development')
          .map((e) => e.activityName)
          .slice(0, 5)
          .join(', '),
        suggestedBuiltText: dayEntries
          .filter((e) => e.entryStatus === 'logged' && (e.category === 'Full-Stack Development' || e.linkedProjectId))
          .map((e) => e.activityName)
          .slice(0, 5)
          .join(', '),
      };
      return jsonResp(wrapSummary);
    }
  }

  // ── Mobile Usage & Screen Time ───────────────────────────────────────────
  if (pathname.startsWith('/api/v1/mobile-usage')) {
    type LocalMobileRecord = {
      id: string;
      usageDate: string;
      hourSlot: number | null;
      packageName: string;
      appName: string;
      category: string;
      isLearning: boolean;
      durationMinutes: number;
      startTime: string;
      endTime: string;
      source: 'automatic' | 'manual';
      notes: string;
    };
    type LocalMobileSettings = {
      trackingEnabled: boolean;
      permissionStatus: 'granted' | 'not-granted' | 'unavailable-web';
      autoSyncEnabled: boolean;
      dailyScreenLimitMinutes: number;
      appCategoryRules: Record<string, { category: string; isLearning: boolean }>;
      guardianConfig: FocusGuardianConfig;
      lastSyncedAt: string | null;
    };

    const records = await readKV<LocalMobileRecord[]>(userId, 'mobile_usage_records', []);
    const rawSettings = await readKV<Partial<LocalMobileSettings>>(userId, 'mobile_usage_settings', {
      trackingEnabled: false,
      permissionStatus: 'unavailable-web',
      autoSyncEnabled: false,
      dailyScreenLimitMinutes: 180,
      appCategoryRules: {},
      guardianConfig: DEFAULT_GUARDIAN_CONFIG,
      lastSyncedAt: null,
    });
    const settings: LocalMobileSettings = {
      trackingEnabled: Boolean(rawSettings.trackingEnabled),
      permissionStatus: rawSettings.permissionStatus || 'unavailable-web',
      autoSyncEnabled: Boolean(rawSettings.autoSyncEnabled),
      dailyScreenLimitMinutes: rawSettings.dailyScreenLimitMinutes ?? 180,
      appCategoryRules: rawSettings.appCategoryRules || {},
      guardianConfig: normalizeGuardianConfig(rawSettings.guardianConfig),
      lastSyncedAt: rawSettings.lastSyncedAt ?? null,
    };
    const todayIst = getIstNowParts().date;

    if (pathname === '/api/v1/mobile-usage/summary' && method === 'GET') {
      const period = sp.get('period') === 'weekly' ? 'weekly' : 'daily';
      const anchorDate = sp.get('date') || todayIst;
      const { start, end, dates } = getDateRangeForPeriod(period, anchorDate);
      const inRange = records.filter((r) => r.usageDate >= start && r.usageDate <= end);

      let totalMinutes = 0;
      let learningMinutes = 0;
      let nonLearningMinutes = 0;
      let automaticMinutes = 0;
      let manualMinutes = 0;

      const appMap = new Map<
        string,
        {
          appName: string;
          packageName: string;
          category: string;
          isLearning: boolean;
          minutes: number;
          automaticMinutes: number;
          manualMinutes: number;
        }
      >();
      const catMap = new Map<string, { category: string; minutes: number; isLearning: boolean }>();
      const hourlyMap = new Map<number, { learningMinutes: number; nonLearningMinutes: number }>();
      for (let h = 0; h < 24; h++) hourlyMap.set(h, { learningMinutes: 0, nonLearningMinutes: 0 });
      const dailyMap = new Map<string, { learningMinutes: number; nonLearningMinutes: number }>();
      for (const dt of dates) dailyMap.set(dt, { learningMinutes: 0, nonLearningMinutes: 0 });

      for (const r of inRange) {
        const mins = Math.max(0, r.durationMinutes);
        totalMinutes += mins;
        if (r.isLearning) learningMinutes += mins;
        else nonLearningMinutes += mins;
        if (r.source === 'automatic') automaticMinutes += mins;
        else manualMinutes += mins;

        const aKey = `${r.appName}::${r.packageName}`;
        const prevApp = appMap.get(aKey) || {
          appName: r.appName,
          packageName: r.packageName,
          category: r.category,
          isLearning: r.isLearning,
          minutes: 0,
          automaticMinutes: 0,
          manualMinutes: 0,
        };
        prevApp.minutes += mins;
        if (r.source === 'automatic') prevApp.automaticMinutes += mins;
        else prevApp.manualMinutes += mins;
        appMap.set(aKey, prevApp);

        const prevCat = catMap.get(r.category) || { category: r.category, minutes: 0, isLearning: r.isLearning };
        prevCat.minutes += mins;
        catMap.set(r.category, prevCat);

        if (r.hourSlot !== null && r.hourSlot >= 0 && r.hourSlot <= 23) {
          const hs = hourlyMap.get(r.hourSlot)!;
          if (r.isLearning) hs.learningMinutes += mins;
          else hs.nonLearningMinutes += mins;
        }
        const ds = dailyMap.get(r.usageDate);
        if (ds) {
          if (r.isLearning) ds.learningMinutes += mins;
          else ds.nonLearningMinutes += mins;
        }
      }

      return jsonResp({
        period,
        anchorDate,
        rangeStart: start,
        rangeEnd: end,
        settings,
        totals: {
          totalMinutes,
          learningMinutes,
          nonLearningMinutes,
          automaticMinutes,
          manualMinutes,
          learningPct: totalMinutes > 0 ? Math.round((learningMinutes / totalMinutes) * 100) : 0,
        },
        byApp: Array.from(appMap.values()).sort((a, b) => b.minutes - a.minutes),
        byCategory: Array.from(catMap.values()).sort((a, b) => b.minutes - a.minutes),
        hourlySeries: Array.from(hourlyMap.entries()).map(([hourSlot, val]) => ({
          hourSlot,
          learningMinutes: val.learningMinutes,
          nonLearningMinutes: val.nonLearningMinutes,
          totalMinutes: val.learningMinutes + val.nonLearningMinutes,
        })),
        dailySeries: dates.map((dt) => {
          const val = dailyMap.get(dt)!;
          const [, mm, dd] = dt.split('-');
          return {
            date: dt,
            label: `${mm}/${dd}`,
            learningMinutes: val.learningMinutes,
            nonLearningMinutes: val.nonLearningMinutes,
            totalMinutes: val.learningMinutes + val.nonLearningMinutes,
          };
        }),
        records: inRange.slice().reverse(),
      });
    }

    if (pathname === '/api/v1/mobile-usage/settings' && method === 'PUT') {
      const next: LocalMobileSettings = {
        ...settings,
        trackingEnabled:
          typeof body.trackingEnabled === 'boolean' ? body.trackingEnabled : settings.trackingEnabled,
        permissionStatus:
          body.permissionStatus === 'granted' ||
          body.permissionStatus === 'not-granted' ||
          body.permissionStatus === 'unavailable-web'
            ? body.permissionStatus
            : settings.permissionStatus,
        autoSyncEnabled:
          typeof body.autoSyncEnabled === 'boolean' ? body.autoSyncEnabled : settings.autoSyncEnabled,
        dailyScreenLimitMinutes:
          typeof body.dailyScreenLimitMinutes === 'number'
            ? body.dailyScreenLimitMinutes
            : settings.dailyScreenLimitMinutes,
        guardianConfig:
          body.guardianConfig && typeof body.guardianConfig === 'object'
            ? normalizeGuardianConfig({ ...settings.guardianConfig, ...(body.guardianConfig as Partial<FocusGuardianConfig>) })
            : settings.guardianConfig,
      };
      await writeKV(userId, 'mobile_usage_settings', next);
      return jsonResp({ settings: next });
    }

    if (pathname === '/api/v1/mobile-usage/guardian/event' && method === 'POST') {
      const base = normalizeGuardianConfig(settings.guardianConfig, todayIst);
      const nextGuardian =
        body.type === 'rescue'
          ? normalizeGuardianConfig(
              {
                ...base,
                statsDate: todayIst,
                rescuesCount: (base.rescuesCount || 0) + 1,
                minutesSaved: (base.minutesSaved || 0) + (typeof body.minutesSaved === 'number' ? body.minutesSaved : 15),
                lastRescueApp: typeof body.appName === 'string' && body.appName ? body.appName : base.lastRescueApp,
              },
              todayIst,
            )
          : normalizeGuardianConfig(
              {
                ...base,
                statsDate: todayIst,
                passesCount: (base.passesCount || 0) + 1,
                lastPassReason: typeof body.passReason === 'string' ? body.passReason : base.lastPassReason,
                lastRescueApp: typeof body.appName === 'string' && body.appName ? body.appName : base.lastRescueApp,
                activePassUntilMs:
                  typeof body.activePassUntilMs === 'number' || body.activePassUntilMs === null
                    ? body.activePassUntilMs
                    : Date.now() + 5 * 60 * 1000,
              },
              todayIst,
            );
      const next: LocalMobileSettings = { ...settings, guardianConfig: nextGuardian };
      await writeKV(userId, 'mobile_usage_settings', next);
      return jsonResp({ guardianConfig: nextGuardian });
    }

    if (pathname === '/api/v1/mobile-usage/records' && method === 'POST') {
      const rec: LocalMobileRecord = {
        id: uid('mu'),
        usageDate: typeof body.usageDate === 'string' && body.usageDate ? body.usageDate : todayIst,
        hourSlot: typeof body.hourSlot === 'number' ? body.hourSlot : null,
        packageName: typeof body.packageName === 'string' ? body.packageName : '',
        appName: typeof body.appName === 'string' ? body.appName : 'App',
        category: typeof body.category === 'string' ? body.category : 'Others',
        isLearning: Boolean(body.isLearning),
        durationMinutes: Math.max(1, Math.min(1440, Number(body.durationMinutes) || 1)),
        startTime: typeof body.startTime === 'string' ? body.startTime : '',
        endTime: typeof body.endTime === 'string' ? body.endTime : '',
        source: body.source === 'automatic' ? 'automatic' : 'manual',
        notes: typeof body.notes === 'string' ? body.notes : '',
      };
      records.push(rec);
      await writeKV(userId, 'mobile_usage_records', records);
      return jsonResp({ record: rec }, 201);
    }

    if (pathname === '/api/v1/mobile-usage/sync-batch' && method === 'POST') {
      const incoming = Array.isArray(body.records) ? (body.records as Record<string, unknown>[]) : [];
      let inserted = 0;
      let updated = 0;
      let skipped = 0;
      for (const r of incoming) {
        const usageDate = typeof r.usageDate === 'string' && r.usageDate ? r.usageDate : todayIst;
        const hourSlot = typeof r.hourSlot === 'number' ? r.hourSlot : null;
        const packageName = typeof r.packageName === 'string' ? r.packageName : '';
        const appName = typeof r.appName === 'string' ? r.appName : 'App';
        const durationMinutes = Math.max(1, Math.min(1440, Number(r.durationMinutes) || 1));
        const source: 'automatic' | 'manual' = r.source === 'automatic' ? 'automatic' : 'manual';
        const matchIdx =
          source === 'automatic'
            ? records.findIndex(
                (ex) =>
                  ex.source === 'automatic' &&
                  ex.usageDate === usageDate &&
                  ex.hourSlot === hourSlot &&
                  (packageName
                    ? ex.packageName.toLowerCase() === packageName.toLowerCase()
                    : ex.appName.toLowerCase() === appName.toLowerCase()),
              )
            : -1;
        if (matchIdx >= 0) {
          if (records[matchIdx].durationMinutes !== durationMinutes) {
            records[matchIdx] = {
              ...records[matchIdx],
              durationMinutes,
              category: typeof r.category === 'string' ? r.category : records[matchIdx].category,
              isLearning: typeof r.isLearning === 'boolean' ? r.isLearning : records[matchIdx].isLearning,
            };
            updated++;
          } else {
            skipped++;
          }
          continue;
        }
        records.push({
          id: uid('mu'),
          usageDate,
          hourSlot,
          packageName,
          appName,
          category: typeof r.category === 'string' ? r.category : 'Others',
          isLearning: Boolean(r.isLearning),
          durationMinutes,
          startTime: typeof r.startTime === 'string' ? r.startTime : '',
          endTime: typeof r.endTime === 'string' ? r.endTime : '',
          source,
          notes: typeof r.notes === 'string' ? r.notes : '',
        });
        inserted++;
      }
      await writeKV(userId, 'mobile_usage_records', records);
      return jsonResp({ inserted, updated, skipped });
    }

    const delMatch = pathname.match(/^\/api\/v1\/mobile-usage\/records\/([^/]+)$/);
    if (delMatch && method === 'DELETE') {
      const id = decodeURIComponent(delMatch[1]);
      const next = records.filter((r) => r.id !== id);
      await writeKV(userId, 'mobile_usage_records', next);
      return jsonResp({ deleted: true });
    }
  }

  // ── Security & Privacy Overview ──────────────────────────────────────────
  if (pathname.startsWith('/api/v1/security')) {
    const secSettings = await readKV(userId, 'security_settings', {
      idleTimeoutMinutes: 60,
      twoFactorEnabled: false,
      requireMfaForSensitive: false,
      remainingRecoveryCodes: 0,
      last2faVerifiedAt: null as string | null,
    });
    const sessionList = await readKV<
      Array<{
        id: string;
        deviceLabel: string;
        browserOrOs: string;
        ipMasked: string;
        isRevoked: boolean;
        isExpired: boolean;
        isCurrent: boolean;
        lastActiveAt: string;
        expiresAt: string;
        createdAt: string;
      }>
    >(userId, 'security_sessions', [
      {
        id: 'local-current-device',
        deviceLabel: typeof navigator !== 'undefined' ? navigator.platform || 'Current Device' : 'Current Device',
        browserOrOs: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 48) : 'Browser',
        ipMasked: 'on-device',
        isRevoked: false,
        isExpired: false,
        isCurrent: true,
        lastActiveAt: nowIso,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        createdAt: nowIso,
      },
    ]);

    if (pathname === '/api/v1/security/sessions/heartbeat' && method === 'POST') {
      return jsonResp({ ok: true });
    }
    if (pathname === '/api/v1/security/overview' && method === 'GET') {
      return jsonResp({
        settings: secSettings,
        sessions: sessionList,
        authProvider: 'firebase',
        emailVerified: true,
        encryptionKeyConfigured: false,
      });
    }
    if (pathname === '/api/v1/security/settings' && method === 'PATCH') {
      const next = {
        ...secSettings,
        idleTimeoutMinutes:
          typeof body.idleTimeoutMinutes === 'number'
            ? Math.max(5, Math.min(1440, body.idleTimeoutMinutes))
            : secSettings.idleTimeoutMinutes,
      };
      await writeKV(userId, 'security_settings', next);
      return jsonResp({ settings: next });
    }
  }

  return null;
}
