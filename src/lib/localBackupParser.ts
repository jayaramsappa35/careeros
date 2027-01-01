export interface LocalSnapshotBackupPayload {
  format: 'careeros-local-snapshot';
  schemaVersion: '3.0';
  exportedAt: string;
  userId: string;
  snapshots: Array<{ key: string; collection: string; data: unknown; cachedAt: string }>;
  localKV: Array<{ key: string; value: unknown; updatedAt: string }>;
  localSettings: Record<string, string>;
}

export interface LocalBackupPreview {
  exportedAt: string;
  snapshotsCount: number;
  kvCount: number;
  settingsCount: number;
  estimatedRecords: number;
  payload: LocalSnapshotBackupPayload;
}

export function parseLocalBackupPayload(rawJson: unknown): LocalBackupPreview | null {
  if (!rawJson || typeof rawJson !== 'object') return null;
  const obj = rawJson as Partial<LocalSnapshotBackupPayload>;
  if (obj.format !== 'careeros-local-snapshot' || !Array.isArray(obj.snapshots) || !Array.isArray(obj.localKV)) {
    return null;
  }
  const settings =
    obj.localSettings && typeof obj.localSettings === 'object' ? obj.localSettings : {};
  let estimatedRecords = 0;
  for (const s of obj.snapshots) {
    const d = s?.data as Record<string, unknown> | null;
    if (d && Array.isArray(d.items)) estimatedRecords += d.items.length;
    else if (d && Array.isArray(d.slots)) estimatedRecords += d.slots.length;
    else if (d && Array.isArray(d.hours)) estimatedRecords += d.hours.length;
  }
  return {
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    snapshotsCount: obj.snapshots.length,
    kvCount: obj.localKV.length,
    settingsCount: Object.keys(settings).length,
    estimatedRecords,
    payload: {
      format: 'careeros-local-snapshot',
      schemaVersion: '3.0',
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      userId: typeof obj.userId === 'string' ? obj.userId : '',
      snapshots: obj.snapshots,
      localKV: obj.localKV,
      localSettings: settings,
    },
  };
}
