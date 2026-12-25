import Dexie, { type Table } from 'dexie';

export type SyncEntityType =
  | 'activity'
  | 'learning'
  | 'learning_session'
  | 'project'
  | 'goal'
  | 'achievement'
  | 'skill'
  | 'communication'
  | 'contact'
  | 'opportunity'
  | 'knowledge'
  | 'resume'
  | 'evidence'
  | 'check_in'
  | 'daily_review'
  | 'accountability_report';

export type SyncMutationStatus = 'pending' | 'syncing' | 'failed' | 'conflict';

export interface CachedSnapshot {
  key: string; // `${userId}:${collection}`
  userId: string;
  collection: string;
  data: unknown;
  cachedAt: string;
}

export interface QueuedMutation {
  id?: number;
  clientMutationId: string;
  userId: string;
  entityType: SyncEntityType;
  method: 'POST' | 'PATCH' | 'DELETE';
  entityId: string | null;
  baseUpdatedAt: string | null;
  payload: Record<string, unknown>;
  label: string;
  status: SyncMutationStatus;
  errorMessage: string;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PendingOfflineFile {
  id?: number;
  clientMutationId: string;
  userId: string;
  entityType: string;
  entityId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
  status: 'pending' | 'uploading' | 'failed';
  errorMessage: string;
  createdAt: string;
}

export interface SyncConflictRecord {
  id?: number;
  clientMutationId: string;
  userId: string;
  entityType: SyncEntityType;
  entityId: string;
  label: string;
  localPayload: Record<string, unknown>;
  serverRecord: Record<string, unknown>;
  detectedAt: string;
}

export interface LocalKV {
  key: string; // `${userId}:${name}`
  userId: string;
  value: unknown;
  updatedAt: string;
}

class CareerOSOfflineDB extends Dexie {
  cachedSnapshots!: Table<CachedSnapshot, string>;
  syncQueue!: Table<QueuedMutation, number>;
  pendingFiles!: Table<PendingOfflineFile, number>;
  conflicts!: Table<SyncConflictRecord, number>;
  localKV!: Table<LocalKV, string>;

  constructor() {
    super('careeros_offline_v1');
    this.version(1).stores({
      cachedSnapshots: 'key, userId, collection, cachedAt',
      syncQueue: '++id, &clientMutationId, userId, entityType, status, createdAt',
      pendingFiles: '++id, &clientMutationId, userId, entityType, entityId, status, createdAt',
      conflicts: '++id, &clientMutationId, userId, entityType, entityId, detectedAt',
      localKV: 'key, userId, updatedAt',
    });
  }
}

export const offlineDb = new CareerOSOfflineDB();
