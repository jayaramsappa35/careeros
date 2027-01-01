import { authFetch } from './firebase.ts';
import { replayPgMutations } from './personalGoalsOfflineSync.ts';
import { replayTtMutations } from './timeTrackerOffline.ts';
import {
  offlineDb,
  type PendingOfflineFile,
  type QueuedMutation,
  type SyncConflictRecord,
  type SyncEntityType,
} from './offlineDb.ts';

export type SyncEngineEvent = 'careeros-sync-updated';

function emitSyncUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('careeros-sync-updated'));
    window.dispatchEvent(new CustomEvent('careeros-queue-updated'));
  }
}

export function createMutationId(prefix = 'mut'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export async function cacheSnapshot<T>(userId: string, collection: string, data: T): Promise<void> {
  if (!userId) return;
  try {
    await offlineDb.cachedSnapshots.put({
      key: `${userId}:${collection}`,
      userId,
      collection,
      data,
      cachedAt: new Date().toISOString(),
    });
  } catch {
    // Storage quota or private browsing mode
  }
}

export async function getCachedSnapshot<T>(
  userId: string,
  collection: string,
): Promise<{ data: T; cachedAt: string } | null> {
  if (!userId) return null;
  try {
    const row = await offlineDb.cachedSnapshots.get(`${userId}:${collection}`);
    if (!row) return null;
    return { data: row.data as T, cachedAt: row.cachedAt };
  } catch {
    return null;
  }
}

export async function setLocalKV<T>(userId: string, name: string, value: T): Promise<void> {
  if (!userId) return;
  try {
    await offlineDb.localKV.put({
      key: `${userId}:${name}`,
      userId,
      value,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // ignore
  }
}

export async function getLocalKV<T>(userId: string, name: string): Promise<T | null> {
  if (!userId) return null;
  try {
    const row = await offlineDb.localKV.get(`${userId}:${name}`);
    return row ? (row.value as T) : null;
  } catch {
    return null;
  }
}

export async function queueMutation(input: {
  userId: string;
  entityType: SyncEntityType;
  method: 'POST' | 'PATCH' | 'DELETE';
  entityId?: string | null;
  baseUpdatedAt?: string | null;
  payload: Record<string, unknown>;
  label: string;
  clientMutationId?: string;
}): Promise<QueuedMutation> {
  const now = new Date().toISOString();
  const clientMutationId = input.clientMutationId || createMutationId(input.entityType);
  const record: QueuedMutation = {
    clientMutationId,
    userId: input.userId,
    entityType: input.entityType,
    method: input.method,
    entityId: input.entityId ?? null,
    baseUpdatedAt: input.baseUpdatedAt ?? null,
    payload: input.payload,
    label: input.label.slice(0, 120),
    status: 'pending',
    errorMessage: '',
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  await offlineDb.syncQueue.put(record);
  emitSyncUpdated();
  return record;
}

export async function queuePendingFile(input: {
  userId: string;
  entityType: string;
  entityId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}): Promise<PendingOfflineFile> {
  const record: PendingOfflineFile = {
    clientMutationId: createMutationId('file'),
    userId: input.userId,
    entityType: input.entityType,
    entityId: input.entityId,
    fileName: input.fileName,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    dataBase64: input.dataBase64,
    status: 'pending',
    errorMessage: '',
    createdAt: new Date().toISOString(),
  };
  await offlineDb.pendingFiles.put(record);
  emitSyncUpdated();
  return record;
}

export async function listSyncState(userId: string): Promise<{
  mutations: QueuedMutation[];
  pendingFiles: PendingOfflineFile[];
  conflicts: SyncConflictRecord[];
}> {
  if (!userId) return { mutations: [], pendingFiles: [], conflicts: [] };
  const [mutations, pendingFiles, conflicts] = await Promise.all([
    offlineDb.syncQueue.where('userId').equals(userId).sortBy('createdAt'),
    offlineDb.pendingFiles.where('userId').equals(userId).sortBy('createdAt'),
    offlineDb.conflicts.where('userId').equals(userId).sortBy('detectedAt'),
  ]);
  return { mutations, pendingFiles, conflicts };
}

export async function deleteQueuedMutation(id: number): Promise<void> {
  await offlineDb.syncQueue.delete(id);
  emitSyncUpdated();
}

export async function deletePendingFile(id: number): Promise<void> {
  await offlineDb.pendingFiles.delete(id);
  emitSyncUpdated();
}

export async function retryFailedMutations(userId: string): Promise<void> {
  const failed = await offlineDb.syncQueue
    .where('userId')
    .equals(userId)
    .filter((m) => m.status === 'failed')
    .toArray();
  for (const item of failed) {
    if (item.id !== undefined) {
      await offlineDb.syncQueue.update(item.id, {
        status: 'pending',
        errorMessage: '',
        retryCount: 0,
        updatedAt: new Date().toISOString(),
      });
    }
  }
  const failedFiles = await offlineDb.pendingFiles
    .where('userId')
    .equals(userId)
    .filter((f) => f.status === 'failed')
    .toArray();
  for (const f of failedFiles) {
    if (f.id !== undefined) {
      await offlineDb.pendingFiles.update(f.id, { status: 'pending', errorMessage: '' });
    }
  }
  emitSyncUpdated();
}

export async function migrateLegacyLocalStorageQueue(userId: string): Promise<number> {
  if (!userId || typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem('careeros_offline_activity_queue_v1');
    if (!raw) return 0;
    const legacy = JSON.parse(raw) as Array<Record<string, unknown>>;
    if (!Array.isArray(legacy) || legacy.length === 0) return 0;

    let migrated = 0;
    for (const draft of legacy) {
      const draftId = typeof draft.clientDraftId === 'string' ? draft.clientDraftId : createMutationId('legacy');
      const existing = await offlineDb.syncQueue.where('clientMutationId').equals(draftId).first();
      if (existing) continue;
      await queueMutation({
        userId,
        entityType: 'activity',
        method: 'POST',
        clientMutationId: draftId,
        label: String(draft.title || 'Activity draft'),
        payload: {
          activityDate: draft.activityDate,
          title: draft.title,
          category: draft.category,
          durationMinutes: draft.durationMinutes,
          learningNotes: draft.learningNotes || '',
          accomplishments: draft.accomplishments || '',
          challenges: draft.challenges || '',
          nextActions: draft.nextActions || '',
          clientDraftId: draftId,
        },
      });
      migrated++;
    }
    window.localStorage.removeItem('careeros_offline_activity_queue_v1');
    return migrated;
  } catch {
    return 0;
  }
}

export interface SyncRunResult {
  synced: number;
  failed: number;
  conflicts: number;
  filesUploaded: number;
  filesFailed: number;
}

let inFlightSync: Promise<SyncRunResult> | null = null;

export async function runFullSync(userId: string): Promise<SyncRunResult> {
  if (!userId) return { synced: 0, failed: 0, conflicts: 0, filesUploaded: 0, filesFailed: 0 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0, conflicts: 0, filesUploaded: 0, filesFailed: 0 };
  }
  if (inFlightSync) return inFlightSync;

  inFlightSync = (async () => {
    let synced = 0;
    let failed = 0;
    let conflicts = 0;
    let filesUploaded = 0;
    let filesFailed = 0;

    try {
      await migrateLegacyLocalStorageQueue(userId);

      const pendingMutations = await offlineDb.syncQueue
        .where('userId')
        .equals(userId)
        .filter((m) => m.status === 'pending' || (m.status === 'failed' && m.retryCount < 5))
        .sortBy('createdAt');

      if (pendingMutations.length > 0) {
        const batch = pendingMutations.slice(0, 50);
        for (const item of batch) {
          if (item.id !== undefined) {
            await offlineDb.syncQueue.update(item.id, { status: 'syncing', updatedAt: new Date().toISOString() });
          }
        }
        emitSyncUpdated();

        const res = await authFetch('/api/v1/sync/batch', {
          method: 'POST',
          body: JSON.stringify({
            mutations: batch.map((m) => ({
              clientMutationId: m.clientMutationId,
              entityType: m.entityType,
              method: m.method,
              entityId: m.entityId,
              baseUpdatedAt: m.baseUpdatedAt,
              payload: m.payload,
            })),
          }),
        });

        if (res.headers.get('x-careeros-source') === 'local-db') {
          for (const item of batch) {
            if (item.id !== undefined) {
              await offlineDb.syncQueue.update(item.id, {
                status: 'pending',
                errorMessage: '',
                updatedAt: new Date().toISOString(),
              });
            }
          }
          emitSyncUpdated();
          return { synced: 0, failed: 0, conflicts: 0, filesUploaded: 0, filesFailed: 0 };
        }

        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          const msg = errBody.error || `Server returned ${res.status}`;
          for (const item of batch) {
            if (item.id !== undefined) {
              await offlineDb.syncQueue.update(item.id, {
                status: 'failed',
                errorMessage: msg,
                retryCount: item.retryCount + 1,
                updatedAt: new Date().toISOString(),
              });
            }
          }
          failed += batch.length;
        } else {
          const body = (await res.json()) as {
            results: Array<{
              clientMutationId: string;
              status: 'applied' | 'duplicate' | 'conflict' | 'failed';
              error?: string;
              serverRecord?: Record<string, unknown>;
            }>;
          };

          const byId = new Map(batch.map((m) => [m.clientMutationId, m]));
          for (const outcome of body.results ?? []) {
            const orig = byId.get(outcome.clientMutationId);
            if (!orig || orig.id === undefined) continue;

            if (outcome.status === 'applied' || outcome.status === 'duplicate') {
              await offlineDb.syncQueue.delete(orig.id);
              synced++;
            } else if (outcome.status === 'conflict') {
              await offlineDb.syncQueue.update(orig.id, {
                status: 'conflict',
                errorMessage: 'Record changed on server while offline.',
                updatedAt: new Date().toISOString(),
              });
              await offlineDb.conflicts.put({
                clientMutationId: orig.clientMutationId,
                userId,
                entityType: orig.entityType,
                entityId: orig.entityId || '',
                label: orig.label,
                localPayload: orig.payload,
                serverRecord: outcome.serverRecord || {},
                detectedAt: new Date().toISOString(),
              });
              conflicts++;
            } else {
              await offlineDb.syncQueue.update(orig.id, {
                status: 'failed',
                errorMessage: outcome.error || 'Sync failed',
                retryCount: orig.retryCount + 1,
                updatedAt: new Date().toISOString(),
              });
              failed++;
            }
          }
        }
      }

      // Sync pending offline file attachments sequentially
      const pendingFiles = await offlineDb.pendingFiles
        .where('userId')
        .equals(userId)
        .filter((f) => f.status === 'pending' || f.status === 'failed')
        .sortBy('createdAt');

      for (const file of pendingFiles) {
        if (file.id === undefined) continue;
        await offlineDb.pendingFiles.update(file.id, { status: 'uploading' });
        emitSyncUpdated();
        try {
          const r = await authFetch('/api/v1/files', {
            method: 'POST',
            body: JSON.stringify({
              entityType: file.entityType,
              entityId: file.entityId,
              fileName: file.fileName,
              mimeType: file.mimeType,
              dataBase64: file.dataBase64,
              clientMutationId: file.clientMutationId,
            }),
          });
          if (r.headers.get('x-careeros-source') === 'local-db') {
            await offlineDb.pendingFiles.update(file.id, { status: 'pending', errorMessage: '' });
            break;
          }
          if (!r.ok) {
            const err = await r.json().catch(() => ({}));
            throw new Error(err.error || `Upload failed (${r.status})`);
          }
          await offlineDb.pendingFiles.delete(file.id);
          filesUploaded++;
        } catch (err) {
          await offlineDb.pendingFiles.update(file.id, {
            status: 'failed',
            errorMessage: err instanceof Error ? err.message : 'Upload failed',
          });
          filesFailed++;
        }
      }

      // Replay queued offline Personal Goals mutations (notes, status, daily plan, logs)
      try {
        const pgResult = await replayPgMutations(userId, authFetch);
        synced += pgResult.synced;
      } catch {
        // Keep queued items for next retry
      }

      // Replay queued offline 24-hour Time Tracker mutations
      try {
        const ttResult = await replayTtMutations(userId, authFetch);
        synced += ttResult.synced;
      } catch {
        // Keep queued items for next retry
      }

      await setLocalKV(userId, 'lastSyncedAt', new Date().toISOString());
    } finally {
      emitSyncUpdated();
      inFlightSync = null;
    }

    return { synced, failed, conflicts, filesUploaded, filesFailed };
  })();

  return inFlightSync;
}

export async function resolveConflict(
  userId: string,
  conflict: SyncConflictRecord,
  resolution: 'keep_local' | 'keep_server',
): Promise<void> {
  if (resolution === 'keep_server') {
    if (conflict.id !== undefined) {
      await offlineDb.conflicts.delete(conflict.id);
    }
    const matching = await offlineDb.syncQueue
      .where('clientMutationId')
      .equals(conflict.clientMutationId)
      .first();
    if (matching?.id !== undefined) {
      await offlineDb.syncQueue.delete(matching.id);
    }
    emitSyncUpdated();
    return;
  }

  // Force-apply local payload by using latest server updatedAt as baseUpdatedAt
  const freshMutationId = createMutationId(`${conflict.entityType}-resolve`);
  const serverUpdatedAt =
    typeof conflict.serverRecord.updatedAt === 'string'
      ? conflict.serverRecord.updatedAt
      : null;

  await queueMutation({
    userId,
    entityType: conflict.entityType,
    method: 'PATCH',
    entityId: conflict.entityId,
    baseUpdatedAt: serverUpdatedAt,
    payload: conflict.localPayload,
    label: `${conflict.label} (resolved)`,
    clientMutationId: freshMutationId,
  });

  if (conflict.id !== undefined) {
    await offlineDb.conflicts.delete(conflict.id);
  }
  const matching = await offlineDb.syncQueue
    .where('clientMutationId')
    .equals(conflict.clientMutationId)
    .first();
  if (matching?.id !== undefined) {
    await offlineDb.syncQueue.delete(matching.id);
  }
  emitSyncUpdated();
  await runFullSync(userId);
}

/**
 * Fetches GET data with automatic IndexedDB snapshot caching and seamless offline fallback.
 */
export async function fetchWithOfflineCache<T>(
  userId: string | null,
  collection: string,
  url: string,
): Promise<{ data: T; fromCache: boolean; cachedAt: string | null }> {
  let lastError: Error | null = null;
  let isNetworkFailure = false;
  let shouldUseCacheOnFailure = true;

  try {
    const res = await authFetch(url);
    const contentType = res.headers.get('content-type') || '';

    if (res.ok) {
      if (!contentType.includes('application/json')) {
        lastError = new Error(
          'CareerOS API returned an unexpected non-JSON response. Using on-device storage.',
        );
        shouldUseCacheOnFailure = true;
      } else {
        const isLocalDb = res.headers.get('x-careeros-source') === 'local-db';
        const json = (await res.json()) as T;
        if (userId && !isLocalDb) {
          await cacheSnapshot(userId, collection, json);
        }
        return { data: json, fromCache: isLocalDb, cachedAt: new Date().toISOString() };
      }
    } else {
      let serverMsg = '';
      if (contentType.includes('application/json')) {
        try {
          const errBody = (await res.json()) as { error?: string; message?: string };
          serverMsg = errBody.error || errBody.message || '';
        } catch {
          // ignore body parse failure
        }
      }
      lastError = new Error(serverMsg || `Request failed (HTTP ${res.status}).`);
      // Only fall back to cache on server/gateway/rate-limit errors; surface 401/403/404 directly
      shouldUseCacheOnFailure = res.status >= 500 || res.status === 429;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    const looksLikeAuthError = message.toLowerCase().includes('sign in');
    if (looksLikeAuthError) {
      throw err instanceof Error ? err : new Error('Please sign in to continue.');
    }
    isNetworkFailure = true;
    lastError = err instanceof Error ? err : new Error('Unable to reach CareerOS server.');
    shouldUseCacheOnFailure = true;
  }

  if (userId && shouldUseCacheOnFailure) {
    const cached = await getCachedSnapshot<T>(userId, collection);
    if (cached) {
      return { data: cached.data, fromCache: true, cachedAt: cached.cachedAt };
    }
  }

  if (isNetworkFailure && typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('You are offline and this section has not been synced to this device yet.');
  }

  if (lastError) {
    throw lastError;
  }

  throw new Error('Unable to load this section right now. Please refresh and try again.');
}

export interface OfflineMutateOptions {
  userId: string | null;
  entityType: SyncEntityType;
  method: 'POST' | 'PATCH' | 'DELETE';
  url: string;
  entityId?: string | null;
  baseUpdatedAt?: string | null;
  payload?: Record<string, unknown>;
  label: string;
  clientMutationId?: string;
}

export interface OfflineMutateResult<T = Record<string, unknown>> {
  queued: boolean;
  data?: T;
}

/**
 * Executes a create/update/delete mutation online via authFetch, surfacing server validation
 * errors (4xx/5xx). If the browser is offline or the network request fails, queues the mutation
 * safely in IndexedDB via Dexie so no offline edit is ever silently discarded.
 */
export async function mutateWithOfflineQueue<T = Record<string, unknown>>(
  opts: OfflineMutateOptions,
): Promise<OfflineMutateResult<T>> {
  const payload = opts.payload ?? {};

  let response: Response | null = null;
  try {
    response = await authFetch(opts.url, {
      method: opts.method,
      body: opts.method === 'DELETE' ? undefined : JSON.stringify(payload),
    });
  } catch {
    response = null;
  }

  if (response && response.headers.get('x-careeros-source') === 'local-db') {
    // Backend was unreachable and authFetch fell back to localApi.
    // Never report fake DB success — queue in IndexedDB for real backend sync.
    response = null;
  }

  if (response) {
    if (response.ok) {
      const json = (await response.json().catch(() => undefined)) as T | undefined;
      return { queued: false, data: json };
    }
    const errBody = await response.json().catch(() => ({}));
    if (response.status === 409) {
      throw new Error(
        errBody.error ||
          'This record changed on the server while you were editing. Refresh and try again.',
      );
    }
    throw new Error(errBody.error || `Request failed (${response.status})`);
  }

  if (!opts.userId) {
    throw new Error('You are offline. Sign in while online to sync changes.');
  }

  await queueMutation({
    userId: opts.userId,
    entityType: opts.entityType,
    method: opts.method,
    entityId: opts.entityId ?? null,
    baseUpdatedAt: opts.baseUpdatedAt ?? null,
    payload,
    label: opts.label,
    clientMutationId: opts.clientMutationId,
  });

  return { queued: true };
}

/**
 * Clears all locally cached snapshots, queued mutations, pending files, conflicts,
 * and key-value preferences for a specific user from IndexedDB.
 */
export async function clearUserOfflineData(userId: string): Promise<void> {
  if (!userId) return;
  try {
    await Promise.all([
      offlineDb.cachedSnapshots.where('userId').equals(userId).delete(),
      offlineDb.syncQueue.where('userId').equals(userId).delete(),
      offlineDb.pendingFiles.where('userId').equals(userId).delete(),
      offlineDb.conflicts.where('userId').equals(userId).delete(),
      offlineDb.localKV.where('userId').equals(userId).delete(),
    ]);
  } catch {
    // Ignore storage deletion errors in restricted contexts
  }
  emitSyncUpdated();
}

