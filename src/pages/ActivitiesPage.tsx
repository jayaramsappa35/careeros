import React, { useEffect, useMemo, useState } from 'react';
import { Activity as ActivityIcon, Pencil, Plus, Trash2, RefreshCw, CloudOff, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useSync } from '../context/SyncContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
  createMutationId,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import {
  flushOfflineQueue,
  getOfflineDrafts,
  removeOfflineDraft,
  type OfflineActivityDraft,
} from '../lib/offlineQueue.ts';
import type { Activity } from '../types/career.ts';
import { ACTIVITY_CATEGORIES } from '../types/timeTracker.ts';
import { normalizeToFixedCategory } from '../lib/timeTrackerSync.ts';
import {
  EmptyState,
  ErrorBanner,
  Field,
  formatShortDate,
  inputClass,
  Modal,
  OfflineNotice,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SkeletonRows,
  SurfaceCard,
  textareaClass,
  todayIso,
} from '../components/ui/Primitives.tsx';

export function ActivitiesPage({ onDataChanged, embedded = false }: { onDataChanged: () => void; embedded?: boolean }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const { mutations, syncNow, retryFailed, removeMutation } = useSync();
  const [items, setItems] = useState<Activity[]>([]);
  const [drafts, setDrafts] = useState<OfflineActivityDraft[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingUpdatedAt, setEditingUpdatedAt] = useState<string | null>(null);
  const [pendingDraftId, setPendingDraftId] = useState<string>(() => createMutationId('act'));

  const [activityDate, setActivityDate] = useState(todayIso());
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('Full-Stack Development');
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [learningNotes, setLearningNotes] = useState('');
  const [accomplishments, setAccomplishments] = useState('');
  const [challenges, setChallenges] = useState('');
  const [nextActions, setNextActions] = useState('');

  const queuedActivityMutations = useMemo(
    () => mutations.filter((m) => m.entityType === 'activity'),
    [mutations],
  );
  const hasFailedQueued = queuedActivityMutations.some((m) => m.status === 'failed');

  const load = async () => {
    setDrafts(getOfflineDrafts());
    setLoading(true);
    try {
      const res = await fetchWithOfflineCache<{ items: Activity[] }>(
        userId,
        'activities',
        '/api/v1/activities',
      );
      setItems(res.data.items ?? []);
      setFromCache(res.fromCache);
      setCachedAt(res.cachedAt);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to reach server. Offline drafts remain safe.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const onQueue = () => setDrafts(getOfflineDrafts());
    window.addEventListener('careeros-queue-updated', onQueue);
    return () => window.removeEventListener('careeros-queue-updated', onQueue);
  }, [userId]);

  const resetForm = () => {
    setEditingId(null);
    setEditingUpdatedAt(null);
    setPendingDraftId(createMutationId('act'));
    setActivityDate(todayIso());
    setTitle('');
    setCategory('Full-Stack Development');
    setDurationMinutes('60');
    setLearningNotes('');
    setAccomplishments('');
    setChallenges('');
    setNextActions('');
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (a: Activity) => {
    setEditingId(a.id);
    setEditingUpdatedAt(a.updatedAt || null);
    setPendingDraftId(createMutationId('act-edit'));
    setActivityDate(a.activityDate || todayIso());
    setTitle(a.title);
    setCategory(normalizeToFixedCategory(a.category, `${a.title} ${a.learningNotes || ''}`));
    setDurationMinutes(String(a.durationMinutes || 30));
    setLearningNotes(a.learningNotes || '');
    setAccomplishments(a.accomplishments || '');
    setChallenges(a.challenges || '');
    setNextActions(a.nextActions || '');
    setOpenAdd(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const payload = {
      activityDate,
      title: title.trim(),
      category,
      durationMinutes: Number(durationMinutes) || 30,
      learningNotes,
      accomplishments,
      challenges,
      nextActions,
      ...(!editingId ? { clientDraftId: pendingDraftId } : {}),
    };

    setSaving(true);
    try {
      const result = await mutateWithOfflineQueue<{ id?: string; item?: Activity; duplicate?: boolean }>({
        userId,
        entityType: 'activity',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/activities/${editingId}` : '/api/v1/activities',
        entityId: editingId,
        baseUpdatedAt: editingUpdatedAt,
        payload,
        label: payload.title || 'Activity',
        clientMutationId: pendingDraftId,
      });

      if (result.queued) {
        const nowIso = new Date().toISOString();
        const updated = editingId
          ? items.map((it) => (it.id === editingId ? { ...it, ...payload, updatedAt: nowIso } : it))
          : [
              {
                id: `queued-${pendingDraftId}`,
                ...payload,
                estimatedMinutes: null,
                status: 'Completed' as const,
                evidenceStatus: 'Not Attached' as const,
                isSelfReported: false,
                createdAt: nowIso,
                updatedAt: nowIso,
              },
              ...items,
            ];
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'activities', { items: updated });
        toast.info('Queued offline — will sync to database when online');
      } else {
        const confirmedId = result.data?.id || result.data?.item?.id;
        if (!confirmedId) {
          throw new Error('Server did not return a confirmed database record ID. Please retry.');
        }
        toast.success(
          editingId
            ? 'Activity updated in database'
            : result.data?.duplicate
            ? 'Activity already saved in database (duplicate prevented)'
            : 'Activity saved to database',
        );
        await load();
        onDataChanged();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save activity.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const syncDrafts = async () => {
    setSyncingQueue(true);
    try {
      if (drafts.length > 0) {
        await flushOfflineQueue();
      }
      if (hasFailedQueued) {
        await retryFailed();
      } else {
        await syncNow();
      }
      await load();
      onDataChanged();
    } catch {
      setError('Still unable to sync offline activities. They remain queued safely.');
      toast.error('Could not sync offline activities');
    } finally {
      setSyncingQueue(false);
    }
  };

  const removeItem = async (id: string) => {
    if (deletingId) return;
    const existing = items.find((it) => it.id === id);
    setDeletingId(id);
    try {
      const result = await mutateWithOfflineQueue<{ deleted?: boolean }>({
        userId,
        entityType: 'activity',
        method: 'DELETE',
        url: `/api/v1/activities/${id}`,
        entityId: id,
        label: `Delete ${existing?.title || 'activity'}`,
      });
      if (result.queued) {
        const updated = items.filter((it) => it.id !== id);
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'activities', { items: updated });
        toast.info('Deletion queued offline — will sync to database when online');
      } else {
        toast.success('Activity deleted from database');
        await load();
        onDataChanged();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete activity';
      setError(msg);
      toast.error(msg);
    } finally {
      setDeletingId(null);
    }
  };

  const pendingCount = drafts.length + queuedActivityMutations.length;

  return (
    <div className="space-y-5">
      {!embedded ? (
        <PageHeader
          title="Daily Activity Journal"
          subtitle="Record daily engineering work, study, challenges, and next actions. Synced directly to PostgreSQL with offline queuing."
          action={
            <PrimaryButton onClick={openCreate}>
              <Plus className="w-4 h-4" /> Log Activity
            </PrimaryButton>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#58635A] dark:text-[#96A198]">
            Record daily engineering work, study, challenges, and next actions. Synced to database with offline queue.
          </p>
          <PrimaryButton onClick={openCreate}>
            <Plus className="w-4 h-4" /> Log Activity
          </PrimaryButton>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <ErrorBanner message={error} onDismiss={() => setError('')} />
          </div>
          <SecondaryButton className="min-h-[40px] text-xs shrink-0" onClick={load}>
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </SecondaryButton>
        </div>
      )}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {pendingCount > 0 && (
        <SurfaceCard className="p-4 mb-5 border-[#FF7A3D]/50 bg-[#FF7A3D]/5">
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#D15115] dark:text-[#FF7A3D]">
              <CloudOff className="w-4 h-4" />
              <span>
                {pendingCount} Offline Activity Change{pendingCount > 1 ? 's' : ''} Pending Database Sync
              </span>
            </div>
            <SecondaryButton className="min-h-[36px] text-xs" onClick={syncDrafts} disabled={syncingQueue}>
              <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
              {hasFailedQueued ? 'Retry Sync' : 'Sync Now'}
            </SecondaryButton>
          </div>
          <div className="divide-y divide-[#FF7A3D]/20">
            {queuedActivityMutations.map((m) => (
              <div key={m.clientMutationId} className="py-2 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <span className="font-medium">{m.label}</span>
                  <span className="ml-2 text-[#6E7A70] uppercase text-[10px]">
                    {m.method} · {m.status}
                  </span>
                  {m.errorMessage && (
                    <div className="mt-0.5 flex items-center gap-1 text-red-500">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span className="truncate">{m.errorMessage}</span>
                    </div>
                  )}
                </div>
                {m.id !== undefined && (
                  <button
                    onClick={() => removeMutation(m.id!)}
                    className="text-red-500 hover:underline cursor-pointer shrink-0"
                  >
                    Discard
                  </button>
                )}
              </div>
            ))}
            {drafts.map((d) => (
              <div key={d.clientDraftId} className="py-2 flex items-center justify-between text-xs">
                <span>{d.title} · {d.durationMinutes}m · {formatShortDate(d.activityDate)}</span>
                <button
                  onClick={() => removeOfflineDraft(d.clientDraftId)}
                  className="text-red-500 hover:underline cursor-pointer"
                >
                  Discard
                </button>
              </div>
            ))}
          </div>
        </SurfaceCard>
      )}

      {loading ? (
        <SkeletonRows />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ActivityIcon}
          title="No daily activities logged"
          description="Daily logs build your real streak, category analytics, and AI progress summaries."
          actionLabel="Log First Activity"
          onAction={openCreate}
        />
      ) : (
        <div className="space-y-3">
          {items.map((a) => (
            <SurfaceCard key={a.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">{a.title}</h3>
                  <div className="mt-1 text-xs text-[#6E7A70] tabular-nums">
                    {formatShortDate(a.activityDate)} · {a.category} · {a.durationMinutes} min
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    onClick={() => openEdit(a)}
                    aria-label="Edit activity"
                    className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => removeItem(a.id)} disabled={deletingId === a.id} aria-label="Delete activity" className="p-2 text-[#7A857C] hover:text-red-500 disabled:opacity-40 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-[#4F5B51] dark:text-[#B4BEB6]">
                {a.accomplishments && <div><span className="font-semibold text-[#101411] dark:text-[#F4F6F4]">Accomplished:</span> {a.accomplishments}</div>}
                {a.learningNotes && <div><span className="font-semibold text-[#101411] dark:text-[#F4F6F4]">Learned:</span> {a.learningNotes}</div>}
                {a.challenges && <div><span className="font-semibold text-[#101411] dark:text-[#F4F6F4]">Challenges:</span> {a.challenges}</div>}
                {a.nextActions && <div><span className="font-semibold text-[#101411] dark:text-[#F4F6F4]">Next:</span> {a.nextActions}</div>}
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Daily Activity' : 'Log Daily Activity'} wide>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Title">
            <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Implemented API pagination and unit tests" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Date">
              <input type="date" className={inputClass} value={activityDate} onChange={(e) => setActivityDate(e.target.value)} />
            </Field>
            <Field label="Category">
              <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
                {ACTIVITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Minutes">
              <input type="number" min={1} max={1440} className={inputClass} value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Accomplishments">
              <textarea className={textareaClass} value={accomplishments} onChange={(e) => setAccomplishments(e.target.value)} />
            </Field>
            <Field label="Learning Notes">
              <textarea className={textareaClass} value={learningNotes} onChange={(e) => setLearningNotes(e.target.value)} />
            </Field>
            <Field label="Challenges">
              <textarea className={textareaClass} value={challenges} onChange={(e) => setChallenges(e.target.value)} />
            </Field>
            <Field label="Next Actions">
              <textarea className={textareaClass} value={nextActions} onChange={(e) => setNextActions(e.target.value)} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }} disabled={saving}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Activity'}</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
