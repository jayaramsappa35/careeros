import { auth } from './firebase.ts';
import { offlineDb } from './offlineDb.ts';
import {
  migrateLegacyLocalStorageQueue,
  queueMutation,
  runFullSync,
} from './syncEngine.ts';

export interface OfflineActivityDraft {
  clientDraftId: string;
  activityDate: string;
  title: string;
  category: string;
  durationMinutes: number;
  learningNotes: string;
  accomplishments: string;
  challenges: string;
  nextActions: string;
  queuedAt: string;
}

const LEGACY_QUEUE_KEY = 'careeros_offline_activity_queue_v1';

export function getOfflineDrafts(): OfflineActivityDraft[] {
  try {
    const raw = window.localStorage.getItem(LEGACY_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineDraft(
  draft: Omit<OfflineActivityDraft, 'clientDraftId' | 'queuedAt'>,
): OfflineActivityDraft {
  const entry: OfflineActivityDraft = {
    ...draft,
    clientDraftId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: new Date().toISOString(),
  };

  const uid = auth.currentUser?.uid || '';
  if (uid) {
    queueMutation({
      userId: uid,
      entityType: 'activity',
      method: 'POST',
      clientMutationId: entry.clientDraftId,
      label: entry.title,
      payload: {
        ...draft,
        clientDraftId: entry.clientDraftId,
      },
    }).catch(() => {});
  } else {
    const current = getOfflineDrafts();
    window.localStorage.setItem(LEGACY_QUEUE_KEY, JSON.stringify([entry, ...current]));
    window.dispatchEvent(new CustomEvent('careeros-queue-updated'));
  }

  return entry;
}

export function removeOfflineDraft(clientDraftId: string): void {
  offlineDb.syncQueue
    .where('clientMutationId')
    .equals(clientDraftId)
    .delete()
    .catch(() => {});
  const next = getOfflineDrafts().filter((d) => d.clientDraftId !== clientDraftId);
  window.localStorage.setItem(LEGACY_QUEUE_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent('careeros-queue-updated'));
}

export async function flushOfflineQueue(): Promise<{ synced: number; failed: number }> {
  const uid = auth.currentUser?.uid || '';
  if (!uid) return { synced: 0, failed: 0 };
  await migrateLegacyLocalStorageQueue(uid);
  const res = await runFullSync(uid);
  return { synced: res.synced, failed: res.failed + res.conflicts };
}
