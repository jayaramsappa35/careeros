import { offlineDb } from './offlineDb.ts';
import type { PersonalGoalsState } from '../types/personalGoals.ts';

export interface PendingPgMutation {
  id: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  label: string;
  createdAt: string;
}

const PG_STATE_KV_SUFFIX = ':ldb:personal_goals_state_v1';
const PG_QUEUE_KV_SUFFIX = ':pg_pending_queue_v1';

function emitSyncUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('careeros-sync-updated'));
    window.dispatchEvent(new CustomEvent('careeros-queue-updated'));
  }
}

/**
 * Mirrors a fresh server PersonalGoalsState (with real PostgreSQL UUIDs) into IndexedDB
 * so offline browsing, editing, and daily-plan viewing always use real latest data.
 */
export async function mirrorPersonalGoalsSnapshot(
  userId: string | null,
  state: PersonalGoalsState,
): Promise<void> {
  if (!userId || state.source === 'local-db') return;
  try {
    await offlineDb.localKV.put({
      key: `${userId}${PG_STATE_KV_SUFFIX}`,
      userId,
      value: state,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

export async function enqueuePgMutation(
  userId: string | null,
  entry: Omit<PendingPgMutation, 'id' | 'createdAt'>,
): Promise<void> {
  if (!userId) return;
  const key = `${userId}${PG_QUEUE_KV_SUFFIX}`;
  try {
    const existing = await offlineDb.localKV.get(key);
    const list: PendingPgMutation[] = Array.isArray(existing?.value)
      ? (existing!.value as PendingPgMutation[])
      : [];

    // Deduplicate consecutive PUT daily-plan / daily-log updates for the same date+goal
    const nextItem: PendingPgMutation = {
      ...entry,
      id: `pgm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };

    let nextList = list;
    if (entry.method === 'PUT' && entry.path === '/api/v1/personal-goals/daily-plan') {
      const planDate =
        entry.body && typeof entry.body === 'object'
          ? (entry.body as { planDate?: string }).planDate
          : undefined;
      if (planDate) {
        nextList = list.filter(
          (m) =>
            !(
              m.method === 'PUT' &&
              m.path === '/api/v1/personal-goals/daily-plan' &&
              m.body &&
              typeof m.body === 'object' &&
              (m.body as { planDate?: string }).planDate === planDate
            ),
        );
      }
    }

    nextList = [...nextList, nextItem].slice(-200);
    await offlineDb.localKV.put({
      key,
      userId,
      value: nextList,
      updatedAt: new Date().toISOString(),
    });
    emitSyncUpdated();
  } catch {
    // Ignore storage errors
  }
}

export async function getPendingPgMutations(userId: string | null): Promise<PendingPgMutation[]> {
  if (!userId) return [];
  try {
    const row = await offlineDb.localKV.get(`${userId}${PG_QUEUE_KV_SUFFIX}`);
    return Array.isArray(row?.value) ? (row!.value as PendingPgMutation[]) : [];
  } catch {
    return [];
  }
}

/**
 * Replays queued offline Personal Goals mutations sequentially to the live backend.
 * Stops immediately if the backend is still unreachable (x-careeros-source: local-db).
 */
export async function replayPgMutations(
  userId: string,
  fetchFn: (input: string, init?: RequestInit) => Promise<Response>,
): Promise<{ synced: number; remaining: number }> {
  if (!userId) return { synced: 0, remaining: 0 };
  const key = `${userId}${PG_QUEUE_KV_SUFFIX}`;
  const queue = await getPendingPgMutations(userId);
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  let synced = 0;
  const remaining: PendingPgMutation[] = [];
  let stopped = false;

  for (const item of queue) {
    if (stopped) {
      remaining.push(item);
      continue;
    }
    try {
      const res = await fetchFn(item.path, {
        method: item.method,
        headers: item.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
      });

      if (res.headers.get('x-careeros-source') === 'local-db') {
        remaining.push(item);
        stopped = true;
        continue;
      }

      // Drop cleanly on 2xx or unrecoverable client validation/not-found errors (avoid blocking queue)
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 429)) {
        if (res.ok) synced++;
      } else {
        remaining.push(item);
        stopped = true;
      }
    } catch {
      remaining.push(item);
      stopped = true;
    }
  }

  try {
    await offlineDb.localKV.put({
      key,
      userId,
      value: remaining,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Ignore storage errors
  }

  if (synced > 0) emitSyncUpdated();
  return { synced, remaining: remaining.length };
}
