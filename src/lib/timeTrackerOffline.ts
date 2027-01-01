import { offlineDb } from './offlineDb.ts';
import type {
  ActivityCategory,
  HourlyTimeEntry,
  HourEntryStatus,
  TimeTrackerDayResponse,
} from '../types/timeTracker.ts';
import {
  build24HourSlots,
  CATEGORY_TO_GOAL_KEY,
  computeCategoryTotals,
  getIstNowParts,
} from './timeTrackerUtils.ts';

export interface QueuedTimeTrackerMutation {
  op: 'create' | 'update' | 'delete' | 'mark';
  clientMutationId: string;
  id?: string;
  payload?: Record<string, unknown>;
  createdAt: string;
}

const DAY_CACHE_PREFIX = ':tt_day_v1:';
const QUEUE_SUFFIX = ':tt_pending_queue_v1';

function emitSyncUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('careeros-sync-updated'));
    window.dispatchEvent(new CustomEvent('careeros-queue-updated'));
    window.dispatchEvent(new CustomEvent('careeros-time-tracker-updated'));
  }
}

export function createTtMutationId(prefix = 'tt'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  return `${prefix}-${rand}`;
}

export async function cacheTimeTrackerDay(
  userId: string | null,
  data: TimeTrackerDayResponse,
): Promise<void> {
  if (!userId) return;
  try {
    await offlineDb.localKV.put({
      key: `${userId}${DAY_CACHE_PREFIX}${data.date}`,
      userId,
      value: data,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Ignore storage quota errors
  }
}

export async function getCachedTimeTrackerDay(
  userId: string | null,
  date: string,
): Promise<TimeTrackerDayResponse | null> {
  if (!userId) return null;
  try {
    const row = await offlineDb.localKV.get(`${userId}${DAY_CACHE_PREFIX}${date}`);
    return row?.value ? (row.value as TimeTrackerDayResponse) : null;
  } catch {
    return null;
  }
}

export async function getPendingTtMutations(
  userId: string | null,
): Promise<QueuedTimeTrackerMutation[]> {
  if (!userId) return [];
  try {
    const row = await offlineDb.localKV.get(`${userId}${QUEUE_SUFFIX}`);
    return Array.isArray(row?.value) ? (row!.value as QueuedTimeTrackerMutation[]) : [];
  } catch {
    return [];
  }
}

export async function enqueueTtMutation(
  userId: string | null,
  mutation: Omit<QueuedTimeTrackerMutation, 'createdAt'>,
): Promise<void> {
  if (!userId) return;
  try {
    const list = await getPendingTtMutations(userId);
    const next = [...list, { ...mutation, createdAt: new Date().toISOString() }].slice(-200);
    await offlineDb.localKV.put({
      key: `${userId}${QUEUE_SUFFIX}`,
      userId,
      value: next,
      updatedAt: new Date().toISOString(),
    });
    emitSyncUpdated();
  } catch {
    // Ignore storage errors
  }
}

export function rebuildDaySnapshotWithEntries(
  base: TimeTrackerDayResponse | null,
  date: string,
  entries: HourlyTimeEntry[],
): TimeTrackerDayResponse {
  const nowIst = getIstNowParts();
  const {
    slots,
    accountedHoursCount,
    pendingHoursCount,
    unrecordedHoursCount,
    unavailableHoursCount,
  } = build24HourSlots(date, entries);
  const categoryTotals = computeCategoryTotals(entries);
  const totalRecordedMinutes = categoryTotals.reduce((s, c) => s + c.minutes, 0);
  const totalLearningMinutes = categoryTotals.filter((c) => c.isLearning).reduce((s, c) => s + c.minutes, 0);
  const totalOthersMinutes = categoryTotals.filter((c) => !c.isLearning).reduce((s, c) => s + c.minutes, 0);

  return {
    date,
    timezone: 'Asia/Kolkata',
    nowDate: nowIst.date,
    nowHour: nowIst.hour,
    slots,
    entries,
    categoryTotals,
    totalRecordedMinutes,
    totalLearningMinutes,
    totalOthersMinutes,
    accountedHoursCount,
    pendingHoursCount,
    unrecordedHoursCount,
    unavailableHoursCount,
    concepts: base?.concepts || [],
    goals: base?.goals || [],
    dailyPlan: base?.dailyPlan || null,
  };
}

export async function saveOfflineEntryLocally(params: {
  userId: string | null;
  base: TimeTrackerDayResponse | null;
  entryDate: string;
  hourSlot: number;
  category: ActivityCategory;
  activityName: string;
  description: string;
  durationMinutes: number;
  startTime?: string;
  endTime?: string;
  source?: 'manual' | 'automatic';
  linkedGoalId?: string | null;
  linkedConceptId: string | null;
  linkedProjectId?: string | null;
  clientMutationId: string;
}): Promise<TimeTrackerDayResponse> {
  const nowIso = new Date().toISOString();
  const goalKey = CATEGORY_TO_GOAL_KEY[params.category];
  const linkedGoalId =
    params.linkedGoalId ||
    (goalKey ? params.base?.goals.find((g) => g.goalKey === goalKey)?.id || null : null);
  const linkedProjectTitle = params.linkedProjectId
    ? params.base?.projects?.find((p) => p.id === params.linkedProjectId)?.title ?? null
    : null;
  const localEntry: HourlyTimeEntry = {
    id: `local-${params.clientMutationId}`,
    entryDate: params.entryDate,
    hourSlot: params.hourSlot,
    entryStatus: 'logged',
    category: params.category,
    activityName: params.activityName,
    description: params.description,
    durationMinutes: params.durationMinutes,
    startTime: params.startTime || '',
    endTime: params.endTime || '',
    source: params.source || 'manual',
    linkedGoalId,
    linkedConceptId: params.category === 'Others' && !params.linkedGoalId ? null : params.linkedConceptId,
    linkedProjectId: params.linkedProjectId ?? null,
    linkedProjectTitle,
    changeHistory: [
      {
        at: nowIso,
        action: 'created',
        note: 'Saved offline — pending sync',
        next: {
          hourSlot: params.hourSlot,
          category: params.category,
          activityName: params.activityName,
          description: params.description,
          durationMinutes: params.durationMinutes,
          entryStatus: 'logged',
          linkedConceptId: params.category === 'Others' && !params.linkedGoalId ? null : params.linkedConceptId,
        },
      },
    ],
    clientMutationId: params.clientMutationId,
    createdAt: nowIso,
    updatedAt: nowIso,
    pendingSync: true,
  };
  const filtered = (params.base?.entries || []).filter(
    (e) => !(e.hourSlot === params.hourSlot && (e.entryStatus === 'unavailable' || e.entryStatus === 'unrecorded')),
  );
  const next = rebuildDaySnapshotWithEntries(params.base, params.entryDate, [...filtered, localEntry]);
  await cacheTimeTrackerDay(params.userId, next);
  await enqueueTtMutation(params.userId, {
    op: 'create',
    clientMutationId: params.clientMutationId,
    payload: {
      entryDate: params.entryDate,
      hourSlot: params.hourSlot,
      category: params.category,
      activityName: params.activityName,
      description: params.description,
      durationMinutes: params.durationMinutes,
      startTime: params.startTime || '',
      endTime: params.endTime || '',
      source: params.source || 'manual',
      linkedGoalId,
      linkedConceptId: params.category === 'Others' && !params.linkedGoalId ? null : params.linkedConceptId,
      linkedProjectId: params.linkedProjectId ?? null,
      clientMutationId: params.clientMutationId,
    },
  });
  return next;
}

export async function markOfflineHourLocally(params: {
  userId: string | null;
  base: TimeTrackerDayResponse | null;
  entryDate: string;
  hourSlot: number;
  status: Exclude<HourEntryStatus, 'logged'>;
  reason: string;
  clientMutationId: string;
}): Promise<TimeTrackerDayResponse> {
  const nowIso = new Date().toISOString();
  const label = params.status === 'unavailable' ? 'Unavailable' : 'Not recorded';
  const localEntry: HourlyTimeEntry = {
    id: `local-${params.clientMutationId}`,
    entryDate: params.entryDate,
    hourSlot: params.hourSlot,
    entryStatus: params.status,
    category: 'Others',
    activityName: label,
    description: params.reason,
    durationMinutes: 0,
    linkedGoalId: null,
    linkedConceptId: null,
    changeHistory: [{ at: nowIso, action: 'marked', note: params.reason || `Marked ${label} offline` }],
    clientMutationId: params.clientMutationId,
    createdAt: nowIso,
    updatedAt: nowIso,
    pendingSync: true,
  };
  const filtered = (params.base?.entries || []).filter((e) => e.hourSlot !== params.hourSlot);
  const next = rebuildDaySnapshotWithEntries(params.base, params.entryDate, [...filtered, localEntry]);
  await cacheTimeTrackerDay(params.userId, next);
  await enqueueTtMutation(params.userId, {
    op: 'mark',
    clientMutationId: params.clientMutationId,
    payload: {
      entryDate: params.entryDate,
      hourSlot: params.hourSlot,
      status: params.status,
      reason: params.reason,
      clientMutationId: params.clientMutationId,
    },
  });
  return next;
}

export async function replayTtMutations(
  userId: string,
  fetchFn: (input: string, init?: RequestInit) => Promise<Response>,
): Promise<{ synced: number; remaining: number }> {
  if (!userId) return { synced: 0, remaining: 0 };
  const queue = await getPendingTtMutations(userId);
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  try {
    const res = await fetchFn('/api/v1/time-tracker/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mutations: queue }),
    });
    if (res.headers.get('x-careeros-source') === 'local-db' || !res.ok) {
      return { synced: 0, remaining: queue.length };
    }
    const data = (await res.json()) as {
      synced?: number;
      results?: Array<{
        clientMutationId: string;
        status: 'applied' | 'duplicate' | 'failed';
        id?: string;
        error?: string;
      }>;
    };
    const confirmedIds = new Set<string>();
    let syncedCount = 0;
    if (Array.isArray(data.results)) {
      for (const r of data.results) {
        if (r && (r.status === 'applied' || r.status === 'duplicate')) {
          confirmedIds.add(r.clientMutationId);
          syncedCount++;
        }
      }
    } else if ((data.synced ?? 0) > 0) {
      for (const item of queue) {
        confirmedIds.add(item.clientMutationId);
      }
      syncedCount = data.synced ?? queue.length;
    }

    // Re-read the live queue so mutations added during sync are never lost.
    const latestQueue = await getPendingTtMutations(userId);
    const remaining = latestQueue.filter((item) => !confirmedIds.has(item.clientMutationId));
    await offlineDb.localKV.put({
      key: `${userId}${QUEUE_SUFFIX}`,
      userId,
      value: remaining,
      updatedAt: new Date().toISOString(),
    });
    emitSyncUpdated();
    return { synced: syncedCount, remaining: remaining.length };
  } catch {
    return { synced: 0, remaining: queue.length };
  }
}
