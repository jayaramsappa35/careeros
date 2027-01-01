import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  BellRing,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  History,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { useReminders } from '../context/ReminderContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import {
  ACTIVITY_CATEGORIES,
  type ActivityCategory,
  type HourlyTimeEntry,
  type HourSlotSummary,
  type TimeTrackerDayResponse,
} from '../types/timeTracker.ts';
import {
  CATEGORY_META,
  formatHourSlot,
  formatMinutes,
  getIstNowParts,
  shiftIsoDate,
} from '../lib/timeTrackerUtils.ts';
import {
  cacheTimeTrackerDay,
  createTtMutationId,
  enqueueTtMutation,
  getCachedTimeTrackerDay,
  getPendingTtMutations,
  markOfflineHourLocally,
  rebuildDaySnapshotWithEntries,
  replayTtMutations,
  saveOfflineEntryLocally,
} from '../lib/timeTrackerOffline.ts';
import {
  ErrorBanner,
  Modal,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SkeletonRows,
  SurfaceCard,
  inputClass,
} from '../components/ui/Primitives.tsx';
import { HourEntryModal } from '../components/time-tracker/HourEntryModal.tsx';
import { DayTemplatesBar } from '../components/time-tracker/DayTemplatesBar.tsx';
import { TimeTrackerReportsTab } from '../components/time-tracker/TimeTrackerReportsTab.tsx';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';

type TrackerTab = 'day' | 'history' | 'reports' | 'alerts';

export function TimeTrackerPage({ onDataChanged, embedded = false }: { onDataChanged?: () => void; embedded?: boolean }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const reminders = useReminders();

  const todayIst = getIstNowParts().date;
  const [selectedDate, setSelectedDate] = useState(todayIst);
  const [tab, setTab] = useState<TrackerTab>('day');
  const [dayData, setDayData] = useState<TimeTrackerDayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Hour entry modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [activeSlot, setActiveSlot] = useState<HourSlotSummary | null>(null);
  const [editingEntry, setEditingEntry] = useState<HourlyTimeEntry | null>(null);
  const [prefillTemplate, setPrefillTemplate] = useState<HourlyTimeEntry | null>(null);
  const [bulkModeInit, setBulkModeInit] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<HourlyTimeEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  // History tab state
  const [historyItems, setHistoryItems] = useState<HourlyTimeEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyCat, setHistoryCat] = useState<'All' | ActivityCategory>('All');
  const [historyStart, setHistoryStart] = useState(shiftIsoDate(todayIst, -14));
  const [historyEnd, setHistoryEnd] = useState(todayIst);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  const notifyTrackerUpdated = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('careeros-time-tracker-updated'));
    }
    onDataChanged?.();
  }, [onDataChanged]);

  const loadDay = useCallback(async () => {
    setLoading(true);
    try {
      const pending = await getPendingTtMutations(userId);
      setPendingSyncCount(pending.length);
      const cached = await getCachedTimeTrackerDay(userId, selectedDate);
      if (cached) setDayData(cached);

      const res = await authFetch(`/api/v1/time-tracker/day?date=${encodeURIComponent(selectedDate)}`);
      if (res.headers.get('x-careeros-source') === 'local-db') {
        if (!cached) {
          setDayData(rebuildDaySnapshotWithEntries(null, selectedDate, []));
        }
        setError('Unable to reach database — showing last cached view. Changes will queue offline until reconnected.');
        return;
      }
      if (!res.ok) throw new Error(`Could not load 24-hour tracker (HTTP ${res.status}).`);
      const data = (await res.json()) as TimeTrackerDayResponse;
      setDayData(data);
      await cacheTimeTrackerDay(userId, data);
      setError('');
    } catch (err) {
      const cached = await getCachedTimeTrackerDay(userId, selectedDate);
      if (cached) {
        setDayData(cached);
        setError('Showing cached view while server is unreachable.');
      } else {
        setDayData(rebuildDaySnapshotWithEntries(null, selectedDate, []));
        setError(err instanceof Error ? err.message : 'Unable to reach server; showing offline view.');
      }
    } finally {
      setLoading(false);
    }
  }, [userId, selectedDate]);

  useEffect(() => {
    loadDay();
  }, [loadDay, refreshTick]);

  useEffect(() => {
    const handler = () => setRefreshTick((t) => t + 1);
    window.addEventListener('careeros-time-tracker-updated', handler);
    window.addEventListener('careeros-sync-updated', handler);
    return () => {
      window.removeEventListener('careeros-time-tracker-updated', handler);
      window.removeEventListener('careeros-sync-updated', handler);
    };
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const qs = new URLSearchParams({
        startDate: historyStart,
        endDate: historyEnd,
        category: historyCat,
        q: historyQuery.trim(),
      });
      const res = await authFetch(`/api/v1/time-tracker/history?${qs.toString()}`);
      if (!res.ok || res.headers.get('x-careeros-source') === 'local-db') {
        const local = dayData?.entries || [];
        setHistoryItems(
          local.filter(
            (e) =>
              (historyCat === 'All' || e.category === historyCat) &&
              (!historyQuery.trim() ||
                e.activityName.toLowerCase().includes(historyQuery.trim().toLowerCase()) ||
                e.description.toLowerCase().includes(historyQuery.trim().toLowerCase())),
          ),
        );
        return;
      }
      const data = (await res.json()) as { items: HourlyTimeEntry[] };
      setHistoryItems(data.items || []);
    } catch {
      setHistoryItems(dayData?.entries || []);
    } finally {
      setHistoryLoading(false);
    }
  }, [historyStart, historyEnd, historyCat, historyQuery, dayData?.entries]);

  useEffect(() => {
    if (tab === 'history') loadHistory();
  }, [tab, loadHistory, refreshTick]);

  const openSlot = (slot: HourSlotSummary, bulk = false) => {
    setEditingEntry(null);
    setPrefillTemplate(null);
    setBulkModeInit(bulk);
    setActiveSlot(slot);
    setModalOpen(true);
  };

  const openRepeatEntry = (entry: HourlyTimeEntry) => {
    const slotMatch =
      dayData?.date === entry.entryDate
        ? dayData.slots.find((s) => s.hourSlot === entry.hourSlot) || null
        : dayData?.slots[0] || null;
    setEditingEntry(null);
    setPrefillTemplate(entry);
    setBulkModeInit(true);
    setActiveSlot(slotMatch);
    setModalOpen(true);
  };

  const openEditFromHistory = (entry: HourlyTimeEntry) => {
    const slotMatch =
      dayData?.date === entry.entryDate
        ? dayData.slots.find((s) => s.hourSlot === entry.hourSlot) || null
        : null;
    setPrefillTemplate(null);
    setBulkModeInit(false);
    setActiveSlot(slotMatch);
    setEditingEntry(entry);
    setModalOpen(true);
  };

  const recentTemplates: HourlyTimeEntry[] = (() => {
    const seen = new Set<string>();
    const out: HourlyTimeEntry[] = [];
    const pool = [...(dayData?.entries || [])]
      .filter((e) => e.entryStatus === 'logged')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const e of pool) {
      const k = `${e.category}::${e.activityName.trim().toLowerCase()}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(e);
      if (out.length >= 5) break;
    }
    return out;
  })();

  const syncPendingNow = async () => {
    if (!userId || syncingQueue) return;
    setSyncingQueue(true);
    try {
      const res = await replayTtMutations(userId, authFetch);
      setPendingSyncCount(res.remaining);
      if (res.synced > 0) {
        toast.success(`Synced ${res.synced} queued tracker change(s) to database.`);
        notifyTrackerUpdated();
      } else if (res.remaining > 0) {
        toast.error(`${res.remaining} item(s) still waiting to sync. Check connection and retry.`);
      } else {
        toast.success('All tracker changes are synced.');
      }
      setRefreshTick((t) => t + 1);
    } finally {
      setSyncingQueue(false);
    }
  };

  const handleSaveNew = async (payload: {
    entryDate: string;
    hourSlot: number;
    category: ActivityCategory;
    activityName: string;
    description: string;
    durationMinutes: number;
    startTime?: string;
    endTime?: string;
    linkedGoalId?: string | null;
    linkedConceptId: string | null;
    linkedProjectId?: string | null;
    source?: 'manual' | 'automatic';
  }): Promise<boolean> => {
    const clientMutationId = createTtMutationId('create');
    try {
      const res = await authFetch('/api/v1/time-tracker/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, clientMutationId }),
      });
      if (res.headers.get('x-careeros-source') === 'local-db') {
        const next = await saveOfflineEntryLocally({
          userId,
          base: dayData,
          ...payload,
          clientMutationId,
        });
        setDayData(next);
        setPendingSyncCount((c) => c + 1);
        toast.info('Queued offline — will sync to database when online.');
        return true;
      }
      const data = (await res.json().catch(() => ({}))) as { id?: string; entry?: { id?: string }; error?: string };
      if (!res.ok) {
        toast.error(data.error || 'Could not save activity.');
        return false;
      }
      if (!(data.id || data.entry?.id)) {
        toast.error('Server did not return a confirmed database record ID.');
        return false;
      }
      toast.success(`Saved ${payload.durationMinutes}m in ${payload.category} to database.`);
      notifyTrackerUpdated();
      return true;
    } catch {
      const next = await saveOfflineEntryLocally({
        userId,
        base: dayData,
        ...payload,
        clientMutationId,
      });
      setDayData(next);
      setPendingSyncCount((c) => c + 1);
      toast.info('Queued offline — will sync to database when online.');
      return true;
    }
  };

  const handleSaveBulk = async (payload: {
    entryDate: string;
    hourSlots: number[];
    category: ActivityCategory;
    activityName: string;
    description: string;
    durationMinutes: number;
    fillRemainingOnly: boolean;
    startTime?: string;
    endTime?: string;
    linkedGoalId?: string | null;
    linkedConceptId: string | null;
    linkedProjectId?: string | null;
    source?: 'manual' | 'automatic';
  }): Promise<boolean> => {
    const prefix = createTtMutationId('bulk');
    try {
      const res = await authFetch('/api/v1/time-tracker/entries/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, clientMutationIdPrefix: prefix }),
      });
      if (res.headers.get('x-careeros-source') === 'local-db') {
        let nextBase = dayData;
        let queuedCount = 0;
        for (const h of payload.hourSlots) {
          const rem = nextBase?.slots.find((s) => s.hourSlot === h)?.remainingMinutes ?? 60;
          if (rem <= 0) continue;
          const mins = payload.fillRemainingOnly ? Math.min(payload.durationMinutes, rem) : payload.durationMinutes;
          if (mins > rem) continue;
          nextBase = await saveOfflineEntryLocally({
            userId,
            base: nextBase,
            entryDate: payload.entryDate,
            hourSlot: h,
            category: payload.category,
            activityName: payload.activityName,
            description: payload.description,
            durationMinutes: mins,
            startTime: payload.startTime,
            endTime: payload.endTime,
            source: payload.source,
            linkedGoalId: payload.linkedGoalId,
            linkedConceptId: payload.linkedConceptId,
            linkedProjectId: payload.linkedProjectId ?? null,
            clientMutationId: `${prefix}-h${h}`,
          });
          queuedCount++;
        }
        if (nextBase) setDayData(nextBase);
        setPendingSyncCount((c) => c + queuedCount);
        toast.info(`Queued ${queuedCount} hour slot(s) offline — will sync to database when online.`);
        return queuedCount > 0;
      }
      const data = (await res.json().catch(() => ({}))) as {
        createdCount?: number;
        skippedCount?: number;
        totalMinutesAdded?: number;
        createdIds?: string[];
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error || 'Could not save multi-hour entries.');
        return false;
      }
      const created = data.createdCount ?? data.createdIds?.length ?? 0;
      const skipped = data.skippedCount ?? 0;
      const totalMins = data.totalMinutesAdded ?? 0;
      toast.success(
        skipped > 0
          ? `Saved ${created} hour(s) (${formatMinutes(totalMins)}) to database · ${skipped} full hour(s) skipped.`
          : `Saved ${created} hour(s) (${formatMinutes(totalMins)}) to database.`,
      );
      notifyTrackerUpdated();
      return true;
    } catch {
      let nextBase = dayData;
      let queuedCount = 0;
      for (const h of payload.hourSlots) {
        const rem = nextBase?.slots.find((s) => s.hourSlot === h)?.remainingMinutes ?? 60;
        if (rem <= 0) continue;
        const mins = payload.fillRemainingOnly ? Math.min(payload.durationMinutes, rem) : payload.durationMinutes;
        if (mins > rem) continue;
        nextBase = await saveOfflineEntryLocally({
          userId,
          base: nextBase,
          entryDate: payload.entryDate,
          hourSlot: h,
          category: payload.category,
          activityName: payload.activityName,
          description: payload.description,
          durationMinutes: mins,
          startTime: payload.startTime,
          endTime: payload.endTime,
          source: payload.source,
          linkedGoalId: payload.linkedGoalId,
          linkedConceptId: payload.linkedConceptId,
          linkedProjectId: payload.linkedProjectId ?? null,
          clientMutationId: `${prefix}-h${h}`,
        });
        queuedCount++;
      }
      if (nextBase) setDayData(nextBase);
      setPendingSyncCount((c) => c + queuedCount);
      toast.info(`Queued ${queuedCount} hour slot(s) offline — will sync when online.`);
      return queuedCount > 0;
    }
  };

  const handleSaveEdit = async (
    id: string,
    payload: {
      hourSlot: number;
      category: ActivityCategory;
      activityName: string;
      description: string;
      durationMinutes: number;
      startTime?: string;
      endTime?: string;
      linkedGoalId?: string | null;
      linkedConceptId: string | null;
      linkedProjectId?: string | null;
      note?: string;
    },
  ): Promise<boolean> => {
    if (id.startsWith('local-')) {
      toast.info('Sync this offline entry before editing it.');
      return false;
    }
    try {
      const res = await authFetch(`/api/v1/time-tracker/entries/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.headers.get('x-careeros-source') === 'local-db') {
        toast.error('Database unreachable — your edit was not saved. Reconnect and retry.');
        return false;
      }
      const data = (await res.json().catch(() => ({}))) as { id?: string; entry?: { id?: string }; error?: string };
      if (!res.ok) {
        toast.error(data.error || 'Could not update entry.');
        return false;
      }
      if (!(data.id || data.entry?.id)) {
        toast.error('Server did not confirm the updated record ID.');
        return false;
      }
      toast.success('Activity updated in database and totals recalculated.');
      notifyTrackerUpdated();
      return true;
    } catch {
      toast.error('Requires internet connection to edit a synced entry.');
      return false;
    }
  };

  const handleMarkHour = async (
    entryDate: string,
    hourSlot: number,
    status: 'unavailable' | 'unrecorded',
    reason: string,
  ): Promise<boolean> => {
    const clientMutationId = createTtMutationId('mark');
    try {
      const res = await authFetch('/api/v1/time-tracker/hours/mark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryDate, hourSlot, status, reason, clientMutationId }),
      });
      if (res.headers.get('x-careeros-source') === 'local-db') {
        const next = await markOfflineHourLocally({
          userId,
          base: dayData,
          entryDate,
          hourSlot,
          status,
          reason,
          clientMutationId,
        });
        setDayData(next);
        setPendingSyncCount((c) => c + 1);
        toast.info(`Marked ${status} offline — will sync to database when online.`);
        return true;
      }
      const data = (await res.json().catch(() => ({}))) as { id?: string; entry?: { id?: string }; error?: string };
      if (!res.ok) {
        toast.error(data.error || 'Could not mark hour.');
        return false;
      }
      if (!(data.id || data.entry?.id)) {
        toast.error('Server did not confirm the marked hour record.');
        return false;
      }
      toast.success(`Hour marked as ${status} in database.`);
      notifyTrackerUpdated();
      return true;
    } catch {
      const next = await markOfflineHourLocally({
        userId,
        base: dayData,
        entryDate,
        hourSlot,
        status,
        reason,
        clientMutationId,
      });
      setDayData(next);
      setPendingSyncCount((c) => c + 1);
      toast.info(`Marked ${status} offline — will sync to database when online.`);
      return true;
    }
  };

  const confirmDeleteEntry = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.id.startsWith('local-')) {
        const filtered = (dayData?.entries || []).filter((e) => e.id !== deleteTarget.id);
        const next = rebuildDaySnapshotWithEntries(dayData, selectedDate, filtered);
        setDayData(next);
        await cacheTimeTrackerDay(userId, next);
        toast.success('Removed local entry.');
        setDeleteTarget(null);
        setModalOpen(false);
        return;
      }
      const res = await authFetch(`/api/v1/time-tracker/entries/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      if (res.headers.get('x-careeros-source') === 'local-db') {
        await enqueueTtMutation(userId, {
          op: 'delete',
          id: deleteTarget.id,
          clientMutationId: createTtMutationId('del'),
        });
        const filtered = (dayData?.entries || []).filter((e) => e.id !== deleteTarget.id);
        const next = rebuildDaySnapshotWithEntries(dayData, selectedDate, filtered);
        setDayData(next);
        setPendingSyncCount((c) => c + 1);
        toast.info('Deletion queued offline — will sync to database when online.');
      } else if (!res.ok) {
        toast.error('Could not delete entry.');
        return;
      } else {
        toast.success('Entry deleted from database and category totals updated.');
        notifyTrackerUpdated();
      }
      setDeleteTarget(null);
      setModalOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const slotBadge = (slot: HourSlotSummary) => {
    switch (slot.state) {
      case 'complete':
        return { label: '60/60m', cls: 'bg-[#B9FF62]/20 text-[#2F5700] dark:text-[#B9FF62]' };
      case 'partial':
        return { label: `${slot.loggedMinutes}/60m`, cls: 'bg-[#38BDF8]/15 text-[#0369A1] dark:text-[#7DD3FC]' };
      case 'unavailable':
        return { label: 'Unavailable', cls: 'bg-[#8E9990]/20 text-[#4D584F] dark:text-[#C5CFC7]' };
      case 'unrecorded':
        return { label: 'Not recorded', cls: 'bg-[#8E9990]/20 text-[#4D584F] dark:text-[#C5CFC7]' };
      case 'pending':
        return { label: 'Pending', cls: 'bg-[#FF7A3D]/20 text-[#A83C09] dark:text-[#FF9D70]' };
      case 'current':
        return { label: 'Now', cls: 'bg-[#B9FF62]/15 text-[#365F00] dark:text-[#B9FF62] border border-[#B9FF62]/45' };
      default:
        return { label: 'Upcoming', cls: 'bg-[#EEF2ED] dark:bg-[#1C211D] text-[#6E7A70]' };
    }
  };

  const is24hEnabled =
    reminders.preferences.activeStartHour === 0 &&
    reminders.preferences.activeEndHour === 24 &&
    reminders.preferences.quietStartHour === reminders.preferences.quietEndHour;

  const enable24HourAlerts = async () => {
    await reminders.savePreferences({
      enabled: true,
      paused: false,
      intervalMinutes: 60,
      activeStartHour: 0,
      activeEndHour: 24,
      quietStartHour: 0,
      quietEndHour: 0,
      timezone: 'Asia/Kolkata',
    });
  };

  const plannedTotal = dayData?.dailyPlan?.plannedTotalMinutes || 0;
  const actualLearning = dayData?.totalLearningMinutes || 0;

  return (
    <div className={embedded ? 'space-y-5' : 'space-y-5 pb-20'}>
      {!embedded ? (
        <PageHeader
          title="24-Hour Time Tracker"
          subtitle="Record what you actually do every hour across Communication, Full-Stack Development, AI Engineering, DSA, and Others (Asia/Kolkata)."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <SecondaryButton
                type="button"
                onClick={() => {
                  const nowIst = getIstNowParts();
                  const targetSlot =
                    dayData?.slots.find((s) => s.hourSlot === (selectedDate === nowIst.date ? nowIst.hour : 9)) ||
                    dayData?.slots[0] ||
                    null;
                  if (targetSlot) openSlot(targetSlot, true);
                }}
              >
                <Layers className="w-4 h-4" /> Fill Multiple Hours
              </SecondaryButton>
              <PrimaryButton
                type="button"
                onClick={() => {
                  const nowIst = getIstNowParts();
                  const targetSlot =
                    dayData?.slots.find((s) => s.hourSlot === (selectedDate === nowIst.date ? nowIst.hour : 9)) ||
                    dayData?.slots[0] ||
                    null;
                  if (targetSlot) openSlot(targetSlot, false);
                }}
              >
                <Plus className="w-4 h-4" /> Log Hour
              </PrimaryButton>
            </div>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#58635A] dark:text-[#96A198]">
            Record what you actually do every hour (00:00–23:59 IST). Use &ldquo;Fill Multiple Hours&rdquo; for blocks.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton
              type="button"
              onClick={() => {
                const nowIst = getIstNowParts();
                const targetSlot =
                  dayData?.slots.find((s) => s.hourSlot === (selectedDate === nowIst.date ? nowIst.hour : 9)) ||
                  dayData?.slots[0] ||
                  null;
                if (targetSlot) openSlot(targetSlot, true);
              }}
            >
              <Layers className="w-4 h-4" /> Fill Multiple Hours
            </SecondaryButton>
            <PrimaryButton
              type="button"
              onClick={() => {
                const nowIst = getIstNowParts();
                const targetSlot =
                  dayData?.slots.find((s) => s.hourSlot === (selectedDate === nowIst.date ? nowIst.hour : 9)) ||
                  dayData?.slots[0] ||
                  null;
                if (targetSlot) openSlot(targetSlot, false);
              }}
            >
              <Plus className="w-4 h-4" /> Log Hour
            </PrimaryButton>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <ErrorBanner message={error} onDismiss={() => setError('')} />
          </div>
          <SecondaryButton type="button" className="min-h-[40px] text-xs shrink-0" onClick={loadDay}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Retry
          </SecondaryButton>
        </div>
      )}

      {pendingSyncCount > 0 && (
        <div className="rounded-xl bg-[#FF7A3D]/12 border border-[#FF7A3D]/35 px-4 py-2.5 text-sm text-[#A83C09] dark:text-[#FF9D70] flex flex-wrap items-center justify-between gap-2">
          <span>
            {pendingSyncCount} offline change(s) queued — waiting to sync to database.
          </span>
          <SecondaryButton
            type="button"
            disabled={syncingQueue}
            onClick={syncPendingNow}
            className="min-h-[34px] py-1 px-3 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
            {syncingQueue ? 'Syncing…' : 'Sync Now'}
          </SecondaryButton>
        </div>
      )}

      {/* Tabs */}
      <div className="flex overflow-x-auto no-scrollbar snap-x flex-nowrap sm:flex-wrap gap-2 border-b border-[#EAEEE9] dark:border-[#202621] pb-3 -mx-1 px-1">
        {(
          [
            { id: 'day', label: '24-Hour Day', icon: Clock },
            { id: 'history', label: 'Activity History', icon: History },
            { id: 'reports', label: 'Reports', icon: BarChart3 },
            { id: 'alerts', label: 'Alerts & Plan', icon: BellRing },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`snap-start inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                tab === t.id
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── TAB 1: 24-HOUR DAY TIMELINE ───────────────────────────────────── */}
      {tab === 'day' && (
        <div className="space-y-5">
          {/* Date Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <SecondaryButton
                type="button"
                onClick={() => setSelectedDate(shiftIsoDate(selectedDate, -1))}
                aria-label="Previous day"
                className="min-w-[44px] px-3"
              >
                <ChevronLeft className="w-4 h-4" />
              </SecondaryButton>
              <input
                type="date"
                className={`${inputClass} flex-1 min-w-0 sm:w-auto`}
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
              <SecondaryButton
                type="button"
                onClick={() => setSelectedDate(shiftIsoDate(selectedDate, 1))}
                aria-label="Next day"
                className="min-w-[44px] px-3"
              >
                <ChevronRight className="w-4 h-4" />
              </SecondaryButton>
              {selectedDate !== todayIst && (
                <SecondaryButton type="button" onClick={() => setSelectedDate(todayIst)}>
                  Today
                </SecondaryButton>
              )}
            </div>
            <div className="text-sm text-[#58635A] dark:text-[#9AA39C] tabular-nums">
              IST (Asia/Kolkata) · Total recorded:{' '}
              <span className="font-semibold text-[#101411] dark:text-[#F4F6F4]">
                {formatMinutes(dayData?.totalRecordedMinutes || 0)}
              </span>
            </div>
          </div>

          {loading && !dayData ? (
            <SkeletonRows />
          ) : dayData ? (
            <>
              {/* Accounted / Pending / Unrecorded Summary */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <SurfaceCard className="p-4">
                  <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">Total Accounted</div>
                  <div className="text-2xl font-bold font-display tabular-nums mt-1 text-[#4B8200] dark:text-[#B9FF62]">
                    {formatMinutes(dayData.totalRecordedMinutes)}
                  </div>
                  <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                    {dayData.accountedHoursCount}/24 hours logged
                  </div>
                </SurfaceCard>
                <SurfaceCard className="p-4">
                  <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">Pending Hours</div>
                  <div className={`text-2xl font-bold font-display tabular-nums mt-1 ${dayData.pendingHoursCount > 0 ? 'text-[#C2410C] dark:text-[#FF7A3D]' : ''}`}>
                    {dayData.pendingHoursCount}
                  </div>
                  <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">Click any slot to log</div>
                </SurfaceCard>
                <SurfaceCard className="p-4">
                  <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">Unrecorded / Unavailable</div>
                  <div className="text-2xl font-bold font-display tabular-nums mt-1">
                    {dayData.unrecordedHoursCount + dayData.unavailableHoursCount}
                  </div>
                  <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                    {dayData.unavailableHoursCount} unavailable · {dayData.unrecordedHoursCount} unrecorded
                  </div>
                </SurfaceCard>
                <SurfaceCard className="p-4">
                  <div className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">Learning vs Planned</div>
                  <div className="text-2xl font-bold font-display tabular-nums mt-1">
                    {formatMinutes(actualLearning)}{' '}
                    <span className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">
                      / {formatMinutes(plannedTotal)}
                    </span>
                  </div>
                  <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                    Others: {formatMinutes(dayData.totalOthersMinutes)} (excluded from goals)
                  </div>
                </SurfaceCard>
              </div>

              {/* Five Category Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {(dayData.categoryTotals || []).map((ct) => (
                  <SurfaceCard key={ct.category} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{ct.category}</span>
                      <span className="font-mono text-xs font-bold tabular-nums text-[#58635A] dark:text-[#9AA39C]">
                        {ct.percentage}%
                      </span>
                    </div>
                    <div className="font-mono text-xl font-bold tabular-nums">
                      {formatMinutes(ct.minutes)}
                    </div>
                    <div className="h-2 rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${(CATEGORY_META[ct.category] || CATEGORY_META.Others).barClass}`}
                        style={{ width: `${ct.percentage}%` }}
                      />
                    </div>
                    <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                      {ct.entryCount} entry(s){!ct.isLearning ? ' · non-goal' : ''}
                    </div>
                  </SurfaceCard>
                ))}
              </div>

              {/* Weekly Goal & Auto-Linked Projects Payoff */}
              {dayData.weeklySummary && (
                <SurfaceCard className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5 flex-1 min-w-[220px]">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span className="text-[#2F5700] dark:text-[#B9FF62]">
                        Weekly Learning Goal ({dayData.weeklySummary.weekStart} → {dayData.weeklySummary.weekEnd})
                      </span>
                      <span className="font-mono tabular-nums">
                        {(dayData.weeklySummary.loggedLearningMinutes / 60).toFixed(1)}h / {dayData.weeklySummary.targetHours}h ({dayData.weeklySummary.completionPct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#63B000] dark:bg-[#B9FF62] transition-all duration-300"
                        style={{ width: `${dayData.weeklySummary.completionPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {dayData.weeklySummary.projectsBreakdown.length > 0 ? (
                      dayData.weeklySummary.projectsBreakdown.map((proj) => (
                        <span
                          key={proj.projectId}
                          className="px-2.5 py-1 rounded-lg bg-[#B9FF62]/15 border border-[#6EA900]/35 text-xs font-semibold text-[#2F5700] dark:text-[#B9FF62] tabular-nums"
                        >
                          {proj.title} · {formatMinutes(proj.minutes)}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                        Link any hour to a project to track weekly project hours automatically.
                      </span>
                    )}
                  </div>
                </SurfaceCard>
              )}

              {/* Reusable Day Templates (Weekday, Sprint, Deep Work & custom) */}
              <ErrorBoundary compact resetKey={`tpl-${selectedDate}`} fallbackTitle="Could not display day templates">
                <DayTemplatesBar
                  date={selectedDate}
                  slots={dayData.slots || []}
                  entries={dayData.entries || []}
                  onApplied={() => {
                    notifyTrackerUpdated();
                    setRefreshTick((t) => t + 1);
                  }}
                />
              </ErrorBoundary>

              {/* 24-Hour Visual Timeline */}
              <SurfaceCard className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold font-display">All 24 Hours (00:00 – 23:59)</h2>
                  <span className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                    Tap any hour to add, split, edit, or mark unavailable
                  </span>
                </div>

                <div className="space-y-2">
                  {(dayData.slots || []).map((slot) => {
                    const badge = slotBadge(slot);
                    const logged = (slot.entries || []).filter((e) => e.entryStatus === 'logged');
                    const marker = (slot.entries || []).find((e) => e.entryStatus !== 'logged');
                    return (
                      <button
                        key={slot.hourSlot}
                        type="button"
                        onClick={() => openSlot(slot)}
                        className={`w-full text-left rounded-xl border px-3.5 py-2.5 transition cursor-pointer flex flex-col sm:flex-row sm:items-center gap-2.5 ${
                          slot.state === 'pending'
                            ? 'border-[#FF7A3D]/40 bg-[#FF7A3D]/5 hover:border-[#FF7A3D]'
                            : slot.state === 'current'
                            ? 'border-[#B9FF62]/60 bg-[#B9FF62]/5 hover:border-[#B9FF62]'
                            : 'border-[#E2E7E1] dark:border-[#232924] bg-[#FAFBF9] dark:bg-[#0E110F] hover:border-[#B9FF62]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between sm:w-44 shrink-0 gap-2">
                          <span className="font-mono text-sm font-semibold tabular-nums">{slot.label}</span>
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-md tabular-nums ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>

                        <div className="flex-1 min-w-0 space-y-1.5">
                          {/* Proportional 60m stacked bar */}
                          <div className="h-2.5 rounded-full bg-[#E8EDE7] dark:bg-[#1E241F] overflow-hidden flex">
                            {logged.map((ent) => (
                              <div
                                key={ent.id}
                                className={(CATEGORY_META[ent.category] || CATEGORY_META.Others).barClass}
                                style={{ width: `${Math.min(100, (ent.durationMinutes / 60) * 100)}%` }}
                                title={`${ent.category}: ${ent.activityName} (${ent.durationMinutes}m)`}
                              />
                            ))}
                          </div>
                          {logged.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5 text-xs">
                              {logged.map((ent) => (
                                <span
                                  key={ent.id}
                                  className={`px-2 py-0.5 rounded border ${(CATEGORY_META[ent.category] || CATEGORY_META.Others).badgeClass}`}
                                >
                                  {ent.category}: {ent.activityName} ({ent.durationMinutes}m)
                                </span>
                              ))}
                            </div>
                          ) : marker ? (
                            <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                              {marker.activityName}
                              {marker.description ? ` — ${marker.description}` : ''}
                            </div>
                          ) : slot.state === 'pending' ? (
                            <div className="text-xs text-[#C2410C] dark:text-[#FF9D70]">
                              Pending — click to log actual activity or mark unavailable
                            </div>
                          ) : (
                            <div className="text-xs text-[#7B867D]">No activity recorded yet</div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </SurfaceCard>
            </>
          ) : (
            <SurfaceCard className="p-6 text-center text-sm text-[#58635A] dark:text-[#9AA39C]">
              Unable to load time tracker data for this date.
            </SurfaceCard>
          )}
        </div>
      )}

      {/* ── TAB 2: EDITABLE ACTIVITY HISTORY ──────────────────────────────── */}
      {tab === 'history' && (
        <div className="space-y-4">
          <SurfaceCard className="p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4 relative">
              <Search className="w-4 h-4 text-[#6E7A70] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                className={`${inputClass} pl-9`}
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="Search activities or descriptions..."
              />
            </div>
            <div className="md:col-span-3">
              <select
                className={inputClass}
                value={historyCat}
                onChange={(e) => setHistoryCat(e.target.value as 'All' | ActivityCategory)}
              >
                <option value="All">All 5 categories</option>
                {ACTIVITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <input
                type="date"
                className={inputClass}
                value={historyStart}
                onChange={(e) => setHistoryStart(e.target.value)}
              />
            </div>
            <div className="md:col-span-2">
              <input
                type="date"
                className={inputClass}
                value={historyEnd}
                onChange={(e) => setHistoryEnd(e.target.value)}
              />
            </div>
            <div className="md:col-span-1">
              <SecondaryButton type="button" onClick={loadHistory}>
                Go
              </SecondaryButton>
            </div>
          </SurfaceCard>

          {historyLoading ? (
            <SkeletonRows />
          ) : historyItems.length === 0 ? (
            <SurfaceCard className="p-8 text-center text-sm text-[#58635A] dark:text-[#9AA39C]">
              No activity entries match your filters yet.
            </SurfaceCard>
          ) : (
            <div className="space-y-2.5">
              {historyItems.map((ent) => {
                const expanded = expandedHistoryId === ent.id;
                return (
                  <SurfaceCard key={ent.id} className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold tabular-nums text-[#58635A] dark:text-[#9AA39C]">
                            {ent.entryDate} · {formatHourSlot(ent.hourSlot)}
                          </span>
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded border ${(CATEGORY_META[ent.category] || CATEGORY_META.Others).badgeClass}`}>
                            {ent.category}
                          </span>
                          <span
                            className={`text-xs font-medium px-2 py-0.5 rounded ${
                              ent.source === 'automatic'
                                ? 'bg-[#38BDF8]/15 text-[#0369A1] dark:text-[#7DD3FC]'
                                : 'bg-[#8E9990]/15 text-[#4D584F] dark:text-[#B4BEB6]'
                            }`}
                          >
                            {ent.source === 'automatic' ? 'Measured' : 'Manual'}
                          </span>
                          {ent.startTime && ent.endTime && (
                            <span className="font-mono text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                              {ent.startTime}–{ent.endTime}
                            </span>
                          )}
                          {ent.entryStatus !== 'logged' && (
                            <span className="text-xs px-2 py-0.5 rounded bg-[#8E9990]/20">
                              {ent.entryStatus}
                            </span>
                          )}
                          {ent.linkedProjectTitle && (
                            <span className="text-xs px-2 py-0.5 rounded bg-[#B9FF62]/15 border border-[#6EA900]/35 text-[#2F5700] dark:text-[#B9FF62] font-semibold">
                              {ent.linkedProjectTitle}
                            </span>
                          )}
                          {ent.pendingSync && (
                            <span className="text-xs px-2 py-0.5 rounded bg-[#FF7A3D]/20 text-[#A83C09] dark:text-[#FF9D70]">
                              Pending sync
                            </span>
                          )}
                        </div>
                        <div className="text-base font-semibold">{ent.activityName}</div>
                        {ent.description && (
                          <p className="text-sm text-[#4D584F] dark:text-[#B4BEB6] leading-relaxed">
                            {ent.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="font-mono text-sm font-bold tabular-nums text-[#4B8200] dark:text-[#B9FF62] mr-1">
                          {ent.durationMinutes}m
                        </span>
                        {ent.entryStatus === 'logged' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openRepeatEntry(ent)}
                              title="Repeat across multiple hours"
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#6E7A70] hover:text-[#4B8200] dark:hover:text-[#B9FF62] hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] cursor-pointer"
                              aria-label="Repeat activity across multiple hours"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditFromHistory(ent)}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#6E7A70] hover:text-[#4B8200] dark:hover:text-[#B9FF62] hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] cursor-pointer"
                              aria-label="Edit activity"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ent)}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#6E7A70] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                          aria-label="Delete activity"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedHistoryId(expanded ? null : ent.id)}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#6E7A70] hover:text-[#101411] dark:hover:text-white hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] cursor-pointer"
                          aria-label="Toggle change history"
                        >
                          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="pt-2.5 border-t border-[#EAEEE9] dark:border-[#202621] space-y-1.5 text-xs">
                        <div className="font-semibold text-[#58635A] dark:text-[#9AA39C]">
                          Change History ({ent.changeHistory.length})
                        </div>
                        {ent.changeHistory.length === 0 ? (
                          <div className="text-[#58635A] dark:text-[#9AA39C]">
                            Created {new Date(ent.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                          </div>
                        ) : (
                          ent.changeHistory.map((h, i) => (
                            <div key={i} className="text-[#4D584F] dark:text-[#B4BEB6] leading-relaxed">
                              <span className="font-mono">
                                {new Date(h.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                              </span>{' '}
                              — <span className="font-semibold capitalize">{h.action}</span>
                              {h.previous && h.next && (
                                <>
                                  {' '}
                                  ({h.previous.category} {h.previous.durationMinutes}m → {h.next.category}{' '}
                                  {h.next.durationMinutes}m)
                                </>
                              )}
                              {h.note ? ` · ${h.note}` : ''}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </SurfaceCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 3: REPORTS ────────────────────────────────────────────────── */}
      {tab === 'reports' && (
        <ErrorBoundary compact resetKey={`reports-${selectedDate}`} fallbackTitle="Unable to render Time Tracker reports">
          <TimeTrackerReportsTab defaultDate={selectedDate} refreshKey={refreshTick} />
        </ErrorBoundary>
      )}

      {/* ── TAB 4: ALERTS & PLANNED VS ACTUAL ─────────────────────────────── */}
      {tab === 'alerts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <SurfaceCard className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <BellRing className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
              <h2 className="text-base font-bold">24-Hour Check-In Notifications</h2>
            </div>
            <p className="text-sm text-[#4D584F] dark:text-[#B4BEB6] leading-relaxed">
              Current window: <span className="font-semibold">{reminders.preferences.activeStartHour}:00–{reminders.preferences.activeEndHour}:00</span>{' '}
              (every {reminders.preferences.intervalMinutes}m, timezone Asia/Kolkata).
            </p>
            <div className="text-sm">
              Notification permission:{' '}
              <span className="font-semibold capitalize">{reminders.permission}</span>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <PrimaryButton type="button" onClick={reminders.enableNotifications}>
                Enable Notifications
              </PrimaryButton>
              <SecondaryButton type="button" onClick={enable24HourAlerts}>
                {is24hEnabled ? '24-Hour Mode Active' : 'Switch to Full 24-Hour Alerts'}
              </SecondaryButton>
            </div>
            <p className="text-xs text-[#58635A] dark:text-[#9AA39C] leading-relaxed">
              Web browsers deliver hourly notifications only while permission is granted and the tab/browser is active (OS battery optimization can suppress background alerts). The Android app schedules local alarms inside device notification permissions.
            </p>
          </SurfaceCard>

          <SurfaceCard className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
                <h2 className="text-base font-bold">Planned vs Actual ({selectedDate})</h2>
              </div>
              <Link
                to="/goals?tab=daily-plan"
                className="text-sm font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline"
              >
                Edit plan
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-3 text-sm">
              <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-3.5">
                <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">Planned Learning</div>
                <div className="text-xl font-bold font-mono tabular-nums mt-0.5">
                  {formatMinutes(plannedTotal)}
                </div>
              </div>
              <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-3.5">
                <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">Actual Learning</div>
                <div className="text-xl font-bold font-mono tabular-nums mt-0.5 text-[#4B8200] dark:text-[#B9FF62]">
                  {formatMinutes(actualLearning)}
                </div>
              </div>
              <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-3.5">
                <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">Others (Non-Goal)</div>
                <div className="text-xl font-bold font-mono tabular-nums mt-0.5">
                  {formatMinutes(dayData?.totalOthersMinutes || 0)}
                </div>
              </div>
            </div>

            <p className="text-xs text-[#58635A] dark:text-[#9AA39C] leading-relaxed">
              Your daily plan allocates study time across the four learning categories (Communication, Full-Stack Development, AI Engineering, DSA). Others records college, personal time, breaks, and travel separately.
            </p>
          </SurfaceCard>
        </div>
      )}

      {/* Hour Entry Modal */}
      <ErrorBoundary compact resetKey={modalOpen ? 'open' : 'closed'} fallbackTitle="Unable to open hour entry form">
        <HourEntryModal
          open={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditingEntry(null);
            setPrefillTemplate(null);
            setBulkModeInit(false);
          }}
          date={editingEntry?.entryDate || prefillTemplate?.entryDate || selectedDate}
          slot={activeSlot}
          allSlots={dayData?.slots || []}
          recentTemplates={recentTemplates}
          concepts={dayData?.concepts || []}
          goals={dayData?.goals || []}
          projects={dayData?.projects || []}
          initialEditEntry={editingEntry}
          prefillTemplate={prefillTemplate}
          openBulkModeInitially={bulkModeInit}
          onSaveNew={handleSaveNew}
          onSaveBulk={handleSaveBulk}
          onSaveEdit={handleSaveEdit}
          onDeleteEntry={(ent) => setDeleteTarget(ent)}
          onMarkHour={handleMarkHour}
        />
      </ErrorBoundary>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Activity Entry?"
        subtitle="Category and linked goal totals will be recalculated automatically."
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-4 text-sm space-y-1">
              <div className="font-semibold">
                {deleteTarget.category} · {deleteTarget.activityName} ({deleteTarget.durationMinutes}m)
              </div>
              <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                {deleteTarget.entryDate} · {formatHourSlot(deleteTarget.hourSlot)}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={() => setDeleteTarget(null)}>
                Cancel
              </SecondaryButton>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteEntry}
                className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                {deleting ? 'Deleting…' : 'Delete Entry'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
