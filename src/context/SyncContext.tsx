import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext.tsx';
import { useToast } from './ToastContext.tsx';
import {
  type PendingOfflineFile,
  type QueuedMutation,
  type SyncConflictRecord,
} from '../lib/offlineDb.ts';
import {
  deletePendingFile,
  deleteQueuedMutation,
  getLocalKV,
  listSyncState,
  resolveConflict,
  retryFailedMutations,
  runFullSync,
} from '../lib/syncEngine.ts';
import { useOnlineStatus } from '../lib/usePWAInstall.ts';

export type OverallSyncStatus = 'online' | 'offline' | 'syncing' | 'synced' | 'failed';

interface SyncContextValue {
  isOnline: boolean;
  syncStatus: OverallSyncStatus;
  mutations: QueuedMutation[];
  pendingFiles: PendingOfflineFile[];
  conflicts: SyncConflictRecord[];
  pendingCount: number;
  failedCount: number;
  conflictCount: number;
  lastSyncedAt: string | null;
  panelOpen: boolean;
  openPanel: () => void;
  closePanel: () => void;
  syncNow: () => Promise<void>;
  retryFailed: () => Promise<void>;
  removeMutation: (id: number) => Promise<void>;
  removePendingFile: (id: number) => Promise<void>;
  resolveConflictItem: (conflict: SyncConflictRecord, choice: 'keep_local' | 'keep_server') => Promise<void>;
  refreshState: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const isOnline = useOnlineStatus();

  const [mutations, setMutations] = useState<QueuedMutation[]>([]);
  const [pendingFiles, setPendingFiles] = useState<PendingOfflineFile[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflictRecord[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  const userId = user?.uid || '';

  const refreshState = useCallback(async () => {
    if (!userId) {
      setMutations([]);
      setPendingFiles([]);
      setConflicts([]);
      return;
    }
    const [state, lastSync] = await Promise.all([
      listSyncState(userId),
      getLocalKV<string>(userId, 'lastSyncedAt'),
    ]);
    setMutations(state.mutations);
    setPendingFiles(state.pendingFiles);
    setConflicts(state.conflicts);
    setLastSyncedAt(lastSync);
  }, [userId]);

  useEffect(() => {
    refreshState();
    const handler = () => {
      refreshState();
    };
    window.addEventListener('careeros-sync-updated', handler);
    window.addEventListener('careeros-queue-updated', handler);
    return () => {
      window.removeEventListener('careeros-sync-updated', handler);
      window.removeEventListener('careeros-queue-updated', handler);
    };
  }, [refreshState]);

  const broadcastCrossDeviceRefresh = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event('careeros-cross-device-sync'));
    window.dispatchEvent(new Event('careeros-time-tracker-updated'));
    window.dispatchEvent(new Event('careeros-goals-updated'));
    window.dispatchEvent(new Event('careeros-projects-updated'));
  }, []);

  const syncNow = useCallback(async () => {
    if (!userId || !isOnline) return;
    setSyncing(true);
    try {
      const result = await runFullSync(userId);
      await refreshState();
      broadcastCrossDeviceRefresh();
      const totalApplied = result.synced + result.filesUploaded;
      if (result.conflicts > 0) {
        toast.error(`${result.conflicts} sync ${result.conflicts === 1 ? 'conflict needs' : 'conflicts need'} review`);
        setPanelOpen(true);
      } else if (result.failed + result.filesFailed > 0) {
        toast.error('Some offline items could not sync yet. They remain safely queued.');
      } else if (totalApplied > 0) {
        toast.success(`Synced ${totalApplied} offline ${totalApplied === 1 ? 'item' : 'items'}`);
      }
    } catch {
      toast.error('Sync failed. Offline records remain safely stored.');
    } finally {
      setSyncing(false);
    }
  }, [userId, isOnline, refreshState, broadcastCrossDeviceRefresh, toast]);

  // Auto-sync when coming back online or on initial signed-in load
  useEffect(() => {
    if (!userId || !isOnline) return;
    const hasPending =
      mutations.some((m) => m.status === 'pending') ||
      pendingFiles.some((f) => f.status === 'pending');
    if (hasPending && !syncing) {
      const t = window.setTimeout(() => {
        syncNow();
      }, 600);
      return () => window.clearTimeout(t);
    }
  }, [userId, isOnline, mutations.length, pendingFiles.length]);

  // Pull fresh server progress across devices when returning to this app/tab
  useEffect(() => {
    if (!userId || !isOnline) return;
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt > 0 && Date.now() - hiddenAt >= 20_000) {
        hiddenAt = 0;
        broadcastCrossDeviceRefresh();
      }
    };
    const onOnline = () => {
      broadcastCrossDeviceRefresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [userId, isOnline, broadcastCrossDeviceRefresh]);

  const retryFailed = useCallback(async () => {
    if (!userId) return;
    await retryFailedMutations(userId);
    await refreshState();
    await syncNow();
  }, [userId, refreshState, syncNow]);

  const removeMutation = useCallback(
    async (id: number) => {
      await deleteQueuedMutation(id);
      await refreshState();
      toast.info('Queued item removed');
    },
    [refreshState, toast],
  );

  const removePendingFile = useCallback(
    async (id: number) => {
      await deletePendingFile(id);
      await refreshState();
      toast.info('Queued file removed');
    },
    [refreshState, toast],
  );

  const resolveConflictItem = useCallback(
    async (conflict: SyncConflictRecord, choice: 'keep_local' | 'keep_server') => {
      if (!userId) return;
      await resolveConflict(userId, conflict, choice);
      await refreshState();
      toast.success(choice === 'keep_local' ? 'Applied your local version' : 'Kept the server version');
    },
    [userId, refreshState, toast],
  );

  const pendingCount = useMemo(
    () =>
      mutations.filter((m) => m.status === 'pending' || m.status === 'syncing').length +
      pendingFiles.filter((f) => f.status === 'pending' || f.status === 'uploading').length,
    [mutations, pendingFiles],
  );

  const failedCount = useMemo(
    () =>
      mutations.filter((m) => m.status === 'failed').length +
      pendingFiles.filter((f) => f.status === 'failed').length,
    [mutations, pendingFiles],
  );

  const conflictCount = conflicts.length;

  const syncStatus: OverallSyncStatus = useMemo(() => {
    if (syncing) return 'syncing';
    if (!isOnline) return 'offline';
    if (failedCount > 0 || conflictCount > 0) return 'failed';
    if (pendingCount === 0 && lastSyncedAt) return 'synced';
    return 'online';
  }, [syncing, isOnline, failedCount, conflictCount, pendingCount, lastSyncedAt]);

  return (
    <SyncContext.Provider
      value={{
        isOnline,
        syncStatus,
        mutations,
        pendingFiles,
        conflicts,
        pendingCount,
        failedCount,
        conflictCount,
        lastSyncedAt,
        panelOpen,
        openPanel: () => setPanelOpen(true),
        closePanel: () => setPanelOpen(false),
        syncNow,
        retryFailed,
        removeMutation,
        removePendingFile,
        resolveConflictItem,
        refreshState,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useSync must be used within SyncProvider');
  return ctx;
}
