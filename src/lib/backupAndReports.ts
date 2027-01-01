import { authFetch } from './firebase.ts';
import { offlineDb } from './offlineDb.ts';
import { getLocalKV } from './syncEngine.ts';
import { getLocalIsoDate } from './dateUtils.ts';
import type {
  AccountabilityRollup,
  AccountabilityRollupItem,
  Activity,
  DailyReview,
  EvidenceItem,
  HourlyCheckIn,
  LearningRecord,
  PeriodReportType,
  SavedAccountabilityReport,
} from '../types/career.ts';

function csvEscape(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function triggerFileDownload(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function buildRollupMarkdown(
  rollup: AccountabilityRollup,
  reflections?: { wins?: string; gaps?: string; nextFocus?: string },
): string {
  const m = rollup.metrics;
  const vHours = (m.verifiedMinutes / 60).toFixed(1);
  const uHours = (m.unverifiedMinutes / 60).toFixed(1);
  const pHours = (m.totalPlannedMinutes / 60).toFixed(1);

  const lines: string[] = [
    `# CareerOS ${rollup.periodType === 'weekly' ? 'Weekly' : 'Monthly'} Accountability Report`,
    `**Period:** ${rollup.label} (${rollup.rangeStart} to ${rollup.rangeEnd})`,
    `**Key:** ${rollup.periodKey} · **Timezone:** ${rollup.timezone} · **Data Source:** ${rollup.source === 'online' ? 'Online (PostgreSQL)' : 'Offline (Device Cache)'}`,
    '',
    '## Verified Metrics (Strict Verified-Only)',
    `- **Verified Check-Ins:** ${m.verifiedCheckInsCount}`,
    `- **Verified Time:** ${m.verifiedMinutes} min (${vHours} hrs)`,
    `- **Verified Evidence Items:** ${m.verifiedEvidenceCount}`,
    `- **Verification Rate (of reported):** ${m.verifiedRateOfReportedPct}%`,
    `- **Finalized Daily Reviews:** ${m.dailyReviewsCompleted}`,
    '',
    '## Unverified & Pending Totals (Excluded from Verified Metrics)',
    `- **Unverified Reported Check-Ins:** ${m.unverifiedCheckInsCount}`,
    `- **Unverified Time:** ${m.unverifiedMinutes} min (${uHours} hrs)`,
    `- **Awaiting Verification (Evidence Submitted / Under Review):** ${m.evidenceSubmittedAwaitingVerificationCount}`,
    `- **Evidence Required / Needs Correction:** ${m.evidenceRequiredOrNeedsCorrectionCount}`,
    `- **Snoozed / On Hold:** ${m.snoozedOrHoldCount}`,
    `- **Awaiting Response:** ${m.awaitingResponseCount}`,
    `- **Planned Minutes (for reference):** ${m.totalPlannedMinutes} min (${pHours} hrs)`,
    '',
    '## Self-Logged Module Activity (Unverified Reference)',
    `- **Daily Log Activity Minutes:** ${m.totalSelfLoggedActivityMinutes} min`,
    `- **Learning Session Minutes:** ${m.totalSelfLoggedLearningMinutes} min`,
    '',
    '## Category Breakdown (Verified vs Unverified)',
    '| Category | Verified (min) | Unverified (min) | Verified Count | Unverified Count |',
    '|---|---:|---:|---:|---:|',
  ];

  if (rollup.categoryBreakdown.length === 0) {
    lines.push('| None recorded | 0 | 0 | 0 | 0 |');
  } else {
    for (const c of rollup.categoryBreakdown) {
      lines.push(
        `| ${c.category} | ${c.verifiedMinutes} | ${c.unverifiedMinutes} | ${c.verifiedCount} | ${c.unverifiedCount} |`,
      );
    }
  }

  lines.push('', '## Verified Check-Ins');
  if (rollup.verifiedItems.length === 0) {
    lines.push('_No verified check-ins in this period._');
  } else {
    for (const item of rollup.verifiedItems) {
      const proof = item.evidenceUrl ? ` — [Evidence](${item.evidenceUrl})` : item.evidenceType ? ` — ${item.evidenceType}` : '';
      lines.push(
        `- **${item.date} ${item.windowStart}–${item.windowEnd}** [${item.category}] ${item.activityPerformed || item.workCompleted} (${item.actualMinutes} min)${proof}`,
      );
    }
  }

  lines.push('', '## Unverified / Pending Check-Ins');
  if (rollup.unverifiedItems.length === 0 && rollup.pendingItems.length === 0) {
    lines.push('_No unverified or pending check-ins in this period._');
  } else {
    const seen = new Set<string>();
    for (const item of [...rollup.unverifiedItems, ...rollup.pendingItems]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const reason = item.noEvidenceReason
        ? ` (No proof reason: ${item.noEvidenceReason})`
        : item.holdReason
        ? ` (Hold: ${item.holdReason})`
        : '';
      lines.push(
        `- **${item.date} ${item.windowStart}–${item.windowEnd}** [${item.accountabilityStatus}] ${item.activityPerformed || '(No report yet)'} — ${item.actualMinutes} min${reason}`,
      );
    }
  }

  const wins = reflections?.wins ?? rollup.savedReport?.reflectionWins ?? '';
  const gaps = reflections?.gaps ?? rollup.savedReport?.reflectionGaps ?? '';
  const next = reflections?.nextFocus ?? rollup.savedReport?.nextFocus ?? '';
  lines.push(
    '',
    '## Reflections',
    '### What Worked',
    wins.trim() || '_Not recorded yet._',
    '',
    '### Gaps & Blockers',
    gaps.trim() || '_Not recorded yet._',
    '',
    '### Focus for Next Period',
    next.trim() || '_Not recorded yet._',
    '',
  );

  return lines.join('\n');
}

export function buildRollupCsv(rollup: AccountabilityRollup): string {
  const headers = [
    'Bucket',
    'Date',
    'WindowStart',
    'WindowEnd',
    'Category',
    'Status',
    'ActualMinutes',
    'ActivityPerformed',
    'WorkCompleted',
    'EvidenceType',
    'EvidenceUrl',
    'NoEvidenceReason',
    'SnoozeCount',
    'HoldReason',
  ];

  const rows: string[] = [headers.map(csvEscape).join(',')];
  const pushItem = (bucket: string, item: AccountabilityRollupItem) => {
    rows.push(
      [
        bucket,
        item.date,
        item.windowStart,
        item.windowEnd,
        item.category,
        item.accountabilityStatus,
        item.actualMinutes,
        item.activityPerformed,
        item.workCompleted,
        item.evidenceType,
        item.evidenceUrl,
        item.noEvidenceReason,
        item.snoozeCount,
        item.holdReason,
      ]
        .map(csvEscape)
        .join(','),
    );
  };

  const seen = new Set<string>();
  for (const item of rollup.verifiedItems) {
    seen.add(item.id);
    pushItem('VERIFIED', item);
  }
  for (const item of rollup.unverifiedItems) {
    seen.add(item.id);
    pushItem('UNVERIFIED', item);
  }
  for (const item of rollup.pendingItems) {
    if (!seen.has(item.id)) {
      pushItem('PENDING', item);
    }
  }
  return rows.join('\n');
}

function addDaysUtc(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + delta));
  return dt.toISOString().slice(0, 10);
}

function getIsoWeekKey(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export async function buildOfflineRollupFromCache(
  userId: string,
  periodType: PeriodReportType,
  anchorDate: string,
  timezone: string,
): Promise<AccountabilityRollup> {
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [y, m, d] = anchorDate.split('-').map(Number);

  let rangeStart = anchorDate;
  let rangeEnd = anchorDate;
  let periodKey = anchorDate;
  let label = anchorDate;

  if (periodType === 'monthly') {
    rangeStart = `${y}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    rangeEnd = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    periodKey = `${y}-${String(m).padStart(2, '0')}`;
    label = `${MONTH_NAMES[(m || 1) - 1]} ${y}`;
  } else {
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    const isoDay = dt.getUTCDay() || 7;
    rangeStart = addDaysUtc(anchorDate, 1 - isoDay);
    rangeEnd = addDaysUtc(rangeStart, 6);
    periodKey = getIsoWeekKey(rangeStart);
    const [, sm, sd] = rangeStart.split('-').map(Number);
    const [, em, ed] = rangeEnd.split('-').map(Number);
    label = `${MONTH_NAMES[(sm || 1) - 1]} ${sd} – ${MONTH_NAMES[(em || 1) - 1]} ${ed}, ${y}`;
  }

  // Gather all cached check-ins stored locally in IndexedDB KV + snapshots
  const allKv = await offlineDb.localKV.where('userId').equals(userId).toArray();
  const byId = new Map<string, HourlyCheckIn>();
  for (const kv of allKv) {
    if (kv.key.includes(':checkIns:') || kv.key.endsWith(':pendingCheckIns')) {
      const list = Array.isArray(kv.value) ? (kv.value as HourlyCheckIn[]) : [];
      for (const c of list) {
        if (c?.id) byId.set(c.id, c);
      }
    }
  }

  const allSnapshots = await offlineDb.cachedSnapshots.where('userId').equals(userId).toArray();
  const snapMap = new Map(allSnapshots.map((s) => [s.collection, s.data]));

  const actSnap = snapMap.get('activities') as { items?: Activity[] } | undefined;
  const learnSnap = snapMap.get('learning') as { sessions?: { sessionDate: string; durationMinutes: number }[] } | undefined;
  const evidSnap = snapMap.get('evidence') as { items?: EvidenceItem[] } | undefined;
  const reviewSnap = snapMap.get('dailyReviews') as { items?: DailyReview[] } | undefined;
  const savedSnap = (await getLocalKV<SavedAccountabilityReport[]>(userId, 'savedReports')) || [];
  const cachedExact = await getLocalKV<AccountabilityRollup>(userId, `rollup:${periodType}:${periodKey}`);

  // If we have zero raw cached check-ins but we DO have an exact cached rollup snapshot, return it directly
  if (byId.size === 0 && cachedExact) {
    return { ...cachedExact, source: 'offline-cache' };
  }

  const dayMap = new Map<
    string,
    {
      date: string;
      label: string;
      verifiedMinutes: number;
      unverifiedMinutes: number;
      verifiedCount: number;
      unverifiedCount: number;
      pendingCount: number;
      plannedMinutes: number;
    }
  >();

  let cur = rangeStart;
  while (cur <= rangeEnd) {
    const [cy, cm, cd] = cur.split('-').map(Number);
    const dayLabel =
      periodType === 'weekly'
        ? `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(cy, cm - 1, cd)).getUTCDay()]} ${cd}`
        : `${cd}`;
    dayMap.set(cur, {
      date: cur,
      label: dayLabel,
      verifiedMinutes: 0,
      unverifiedMinutes: 0,
      verifiedCount: 0,
      unverifiedCount: 0,
      pendingCount: 0,
      plannedMinutes: 0,
    });
    cur = addDaysUtc(cur, 1);
  }

  const catMap = new Map<
    string,
    { category: string; verifiedMinutes: number; unverifiedMinutes: number; verifiedCount: number; unverifiedCount: number }
  >();
  const verifiedItems: AccountabilityRollupItem[] = [];
  const unverifiedItems: AccountabilityRollupItem[] = [];
  const pendingItems: AccountabilityRollupItem[] = [];

  let verifiedCheckInsCount = 0;
  let verifiedMinutes = 0;
  let unverifiedCheckInsCount = 0;
  let unverifiedMinutes = 0;
  let evidenceSubmittedAwaitingVerificationCount = 0;
  let evidenceRequiredOrNeedsCorrectionCount = 0;
  let snoozedOrHoldCount = 0;
  let awaitingResponseCount = 0;
  let totalPlannedMinutes = 0;

  for (const c of byId.values()) {
    if (c.checkInDate < rangeStart || c.checkInDate > rangeEnd) continue;
    const mins = Math.max(0, c.actualMinutes || 0);
    const planned = Math.max(0, c.estimatedMinutes ?? 0);
    totalPlannedMinutes += planned;
    const item: AccountabilityRollupItem = {
      id: c.id,
      date: c.checkInDate,
      windowStart: c.windowStart,
      windowEnd: c.windowEnd,
      category: c.category || 'Other',
      activityPerformed: c.activityPerformed || c.summary || '',
      workCompleted: c.workCompleted || '',
      actualMinutes: mins,
      accountabilityStatus: c.accountabilityStatus,
      evidenceType: c.evidenceType || '',
      evidenceUrl: c.evidenceUrl || '',
      noEvidenceReason: c.noEvidenceReason || '',
      snoozeCount: c.snoozeCount || 0,
      holdReason: c.holdReason || '',
    };
    const dayEntry = dayMap.get(c.checkInDate);
    if (dayEntry) dayEntry.plannedMinutes += planned;
    const catKey = c.category || 'Other';
    const catEntry =
      catMap.get(catKey) || { category: catKey, verifiedMinutes: 0, unverifiedMinutes: 0, verifiedCount: 0, unverifiedCount: 0 };

    if (c.accountabilityStatus === 'Verified') {
      verifiedCheckInsCount++;
      verifiedMinutes += mins;
      verifiedItems.push(item);
      if (dayEntry) {
        dayEntry.verifiedMinutes += mins;
        dayEntry.verifiedCount += 1;
      }
      catEntry.verifiedMinutes += mins;
      catEntry.verifiedCount += 1;
      catMap.set(catKey, catEntry);
    } else if (c.accountabilityStatus === 'Evidence submitted' || c.accountabilityStatus === 'Under review') {
      evidenceSubmittedAwaitingVerificationCount++;
      unverifiedCheckInsCount++;
      unverifiedMinutes += mins;
      unverifiedItems.push(item);
      if (dayEntry) {
        dayEntry.unverifiedMinutes += mins;
        dayEntry.unverifiedCount += 1;
      }
      catEntry.unverifiedMinutes += mins;
      catEntry.unverifiedCount += 1;
      catMap.set(catKey, catEntry);
    } else if (c.accountabilityStatus === 'Evidence required' || c.accountabilityStatus === 'Needs correction') {
      evidenceRequiredOrNeedsCorrectionCount++;
      unverifiedCheckInsCount++;
      unverifiedMinutes += mins;
      unverifiedItems.push(item);
      pendingItems.push(item);
      if (dayEntry) {
        dayEntry.unverifiedMinutes += mins;
        dayEntry.unverifiedCount += 1;
        dayEntry.pendingCount += 1;
      }
      catEntry.unverifiedMinutes += mins;
      catEntry.unverifiedCount += 1;
      catMap.set(catKey, catEntry);
    } else if (c.accountabilityStatus === 'Snoozed' || c.accountabilityStatus === 'On hold') {
      snoozedOrHoldCount++;
      pendingItems.push(item);
      if (dayEntry) dayEntry.pendingCount += 1;
    } else {
      awaitingResponseCount++;
      pendingItems.push(item);
      if (dayEntry) dayEntry.pendingCount += 1;
    }
  }

  const acts = (actSnap?.items ?? []).filter((a) => a.activityDate >= rangeStart && a.activityDate <= rangeEnd);
  const sessions = (learnSnap?.sessions ?? []).filter((s) => s.sessionDate >= rangeStart && s.sessionDate <= rangeEnd);
  const evids = (evidSnap?.items ?? []).filter((e) => e.capturedDate >= rangeStart && e.capturedDate <= rangeEnd);
  const revs = (reviewSnap?.items ?? []).filter((r) => r.reviewDate >= rangeStart && r.reviewDate <= rangeEnd);

  const totalReported = verifiedCheckInsCount + unverifiedCheckInsCount;
  const savedMatch = savedSnap.find((r) => r.periodType === periodType && r.periodKey === periodKey) || null;

  return {
    periodType,
    periodKey,
    label,
    rangeStart,
    rangeEnd,
    timezone,
    source: 'offline-cache',
    metrics: {
      verifiedCheckInsCount,
      verifiedMinutes,
      verifiedEvidenceCount: evids.filter((e) => e.status === 'Verified').length,
      verifiedRateOfReportedPct: totalReported > 0 ? Math.round((verifiedCheckInsCount / totalReported) * 100) : 0,
      unverifiedCheckInsCount,
      unverifiedMinutes,
      evidenceSubmittedAwaitingVerificationCount,
      evidenceRequiredOrNeedsCorrectionCount,
      snoozedOrHoldCount,
      awaitingResponseCount,
      totalReportedCheckInsCount: totalReported,
      totalPlannedMinutes,
      totalSelfLoggedActivityMinutes: acts.reduce((s, a) => s + Math.max(0, a.durationMinutes || 0), 0),
      totalSelfLoggedLearningMinutes: sessions.reduce((s, l) => s + Math.max(0, l.durationMinutes || 0), 0),
      dailyReviewsCompleted: revs.filter((r) => r.status === 'finalized').length,
    },
    dailySeries: Array.from(dayMap.values()),
    categoryBreakdown: Array.from(catMap.values()).sort(
      (a, b) => b.verifiedMinutes + b.unverifiedMinutes - (a.verifiedMinutes + a.unverifiedMinutes),
    ),
    verifiedItems,
    unverifiedItems,
    pendingItems,
    savedReport: savedMatch,
  };
}

export async function exportBackupOnline(): Promise<{ fileName: string; recordCount: number }> {
  const res = await authFetch('/api/v1/export');
  if (!res.ok) throw new Error('Could not export online backup.');
  const data = (await res.json()) as Record<string, unknown>;
  const fileName = `careeros-online-backup-${getLocalIsoDate()}.json`;
  triggerFileDownload(JSON.stringify(data, null, 2), fileName, 'application/json');
  const count = Object.values(data).reduce<number>((sum, val) => (Array.isArray(val) ? sum + val.length : sum), 0);
  return { fileName, recordCount: count };
}

export async function exportBackupOffline(userId: string): Promise<{ fileName: string; recordCount: number }> {
  const [snapshots, kvs, queue, pendingFiles] = await Promise.all([
    offlineDb.cachedSnapshots.where('userId').equals(userId).toArray(),
    offlineDb.localKV.where('userId').equals(userId).toArray(),
    offlineDb.syncQueue.where('userId').equals(userId).toArray(),
    offlineDb.pendingFiles.where('userId').equals(userId).toArray(),
  ]);

  const snapByName = new Map(snapshots.map((s) => [s.collection, s.data as Record<string, unknown>]));
  const pickItems = (col: string, key = 'items'): unknown[] => {
    const val = snapByName.get(col)?.[key];
    return Array.isArray(val) ? val : [];
  };

  const checkInMap = new Map<string, HourlyCheckIn>();
  for (const kv of kvs) {
    if (kv.key.includes(':checkIns:') || kv.key.endsWith(':pendingCheckIns')) {
      const list = Array.isArray(kv.value) ? (kv.value as HourlyCheckIn[]) : [];
      for (const c of list) {
        if (c?.id) checkInMap.set(c.id, c);
      }
    }
  }

  const savedReports = (await getLocalKV<SavedAccountabilityReport[]>(userId, 'savedReports')) || [];
  const reminderPrefs = await getLocalKV(userId, 'reminderPrefs');

  const payload = {
    schemaVersion: '2.0',
    source: 'offline-device-cache',
    exportedAt: new Date().toISOString(),
    note: 'Generated directly from on-device IndexedDB offline cache including pending unsynced changes.',
    profile: snapByName.get('profile')?.profile ?? null,
    activities: pickItems('activities'),
    learningRecords: pickItems('learning'),
    skills: pickItems('skills'),
    projects: pickItems('projects'),
    careerGoals: pickItems('goals'),
    achievements: pickItems('achievements'),
    opportunities: pickItems('opportunities'),
    communicationSessions: pickItems('communication'),
    contacts: pickItems('contacts'),
    knowledgeItems: pickItems('knowledge'),
    resumeVersions: pickItems('resumes'),
    evidenceItems: pickItems('evidence'),
    dailyReviews: pickItems('dailyReviews'),
    hourlyCheckIns: Array.from(checkInMap.values()),
    accountabilityReports: savedReports,
    reminderPreferences: reminderPrefs ?? null,
    pendingOfflineMutations: queue,
    pendingOfflineFilesMetadata: pendingFiles.map((f) => ({
      fileName: f.fileName,
      entityType: f.entityType,
      entityId: f.entityId,
      sizeBytes: f.sizeBytes,
      status: f.status,
      createdAt: f.createdAt,
    })),
  };

  const fileName = `careeros-offline-backup-${getLocalIsoDate()}.json`;
  triggerFileDownload(JSON.stringify(payload, null, 2), fileName, 'application/json');
  const recordCount = Object.values(payload).reduce<number>(
    (sum, val) => (Array.isArray(val) ? sum + val.length : sum),
    0,
  );
  return { fileName, recordCount };
}

export async function getOfflineCacheStats(userId: string): Promise<{
  cachedCollections: number;
  cachedRecords: number;
  pendingMutations: number;
  savedReportsLocal: number;
}> {
  if (!userId) {
    return { cachedCollections: 0, cachedRecords: 0, pendingMutations: 0, savedReportsLocal: 0 };
  }
  const [snapshots, pendingMutations, savedReports] = await Promise.all([
    offlineDb.cachedSnapshots.where('userId').equals(userId).toArray(),
    offlineDb.syncQueue.where('userId').equals(userId).count(),
    getLocalKV<SavedAccountabilityReport[]>(userId, 'savedReports'),
  ]);

  let cachedRecords = 0;
  for (const s of snapshots) {
    const d = s.data as Record<string, unknown> | null;
    if (d && Array.isArray(d.items)) cachedRecords += d.items.length;
  }

  return {
    cachedCollections: snapshots.length,
    cachedRecords,
    pendingMutations,
    savedReportsLocal: Array.isArray(savedReports) ? savedReports.length : 0,
  };
}

export {
  parseLocalBackupPayload,
  type LocalBackupPreview,
  type LocalSnapshotBackupPayload,
} from './localBackupParser.ts';
import type { LocalSnapshotBackupPayload } from './localBackupParser.ts';

/**
 * Exports a complete zero-API device snapshot (IndexedDB snapshots, localKV, and all careeros_* settings).
 */
export async function exportCompleteLocalBackup(userId: string): Promise<{
  fileName: string;
  snapshotsCount: number;
  kvCount: number;
  settingsCount: number;
}> {
  const [snapshots, kvs] = await Promise.all([
    offlineDb.cachedSnapshots.where('userId').equals(userId).toArray(),
    offlineDb.localKV.where('userId').equals(userId).toArray(),
  ]);

  const localSettings: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('careeros_')) {
        const val = localStorage.getItem(k);
        if (typeof val === 'string') localSettings[k] = val;
      }
    }
  } catch {
    // ignore storage access issues
  }

  const payload: LocalSnapshotBackupPayload = {
    format: 'careeros-local-snapshot',
    schemaVersion: '3.0',
    exportedAt: new Date().toISOString(),
    userId,
    snapshots: snapshots.map((s) => ({
      key: s.key,
      collection: s.collection,
      data: s.data,
      cachedAt: s.cachedAt,
    })),
    localKV: kvs.map((kv) => ({
      key: kv.key,
      value: kv.value,
      updatedAt: kv.updatedAt,
    })),
    localSettings,
  };

  const fileName = `careeros-complete-local-backup-${getLocalIsoDate()}.json`;
  triggerFileDownload(JSON.stringify(payload, null, 2), fileName, 'application/json');

  return {
    fileName,
    snapshotsCount: payload.snapshots.length,
    kvCount: payload.localKV.length,
    settingsCount: Object.keys(localSettings).length,
  };
}

/**
 * Safely merges a local snapshot backup back into IndexedDB + localStorage for the active user.
 * Never deletes unrelated existing records.
 */
export async function restoreCompleteLocalBackup(
  userId: string,
  payload: LocalSnapshotBackupPayload,
): Promise<{ restoredSnapshots: number; restoredKV: number; restoredSettings: number }> {
  const nowIso = new Date().toISOString();
  let restoredSnapshots = 0;
  let restoredKV = 0;
  let restoredSettings = 0;

  for (const s of payload.snapshots) {
    if (!s || typeof s.collection !== 'string') continue;
    await offlineDb.cachedSnapshots.put({
      key: `${userId}:${s.collection}`,
      userId,
      collection: s.collection,
      data: s.data,
      cachedAt: s.cachedAt || nowIso,
    });
    restoredSnapshots++;
  }

  for (const kv of payload.localKV) {
    if (!kv || typeof kv.key !== 'string') continue;
    const rawSuffix = kv.key.includes(':') ? kv.key.slice(kv.key.indexOf(':') + 1) : kv.key;
    await offlineDb.localKV.put({
      key: `${userId}:${rawSuffix}`,
      userId,
      value: kv.value,
      updatedAt: kv.updatedAt || nowIso,
    });
    restoredKV++;
  }

  try {
    for (const [k, v] of Object.entries(payload.localSettings || {})) {
      if (k.startsWith('careeros_') && typeof v === 'string') {
        localStorage.setItem(k, v);
        restoredSettings++;
      }
    }
  } catch {
    // ignore storage quota errors
  }

  window.dispatchEvent(new Event('careeros-time-tracker-updated'));
  window.dispatchEvent(new Event('careeros-goals-updated'));
  window.dispatchEvent(new Event('careeros-sync-updated'));
  window.dispatchEvent(new Event('careeros-daily-automations-updated'));

  return { restoredSnapshots, restoredKV, restoredSettings };
}

