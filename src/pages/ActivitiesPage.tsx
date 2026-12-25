import React, { useEffect, useState } from 'react';
import { Activity as ActivityIcon, Pencil, Plus, Trash2, RefreshCw, CloudOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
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
  const [items, setItems] = useState<Activity[]>([]);
  const [drafts, setDrafts] = useState<OfflineActivityDraft[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingUpdatedAt, setEditingUpdatedAt] = useState<string | null>(null);

  const [activityDate, setActivityDate] = useState(todayIso());
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('Full-Stack Development');
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [learningNotes, setLearningNotes] = useState('');
  const [accomplishments, setAccomplishments] = useState('');
  const [challenges, setChallenges] = useState('');
  const [nextActions, setNextActions] = useState('');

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
    const payload = {
      activityDate,
      title: title.trim(),
      category,
      durationMinutes: Number(durationMinutes) || 30,
      learningNotes,
      accomplishments,
      challenges,
      nextActions,
    };

    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'activity',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/activities/${editingId}` : '/api/v1/activities',
        entityId: editingId,
        baseUpdatedAt: editingUpdatedAt,
        payload,
        label: payload.title || 'Activity',
      });

      if (result.queued) {
        const nowIso = new Date().toISOString();
        const updated = editingId
          ? items.map((it) => (it.id === editingId ? { ...it, ...payload, updatedAt: nowIso } : it))
          : [
              {
                id: `local-${Date.now()}`,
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
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Activity updated' : 'Activity logged');
        await load();
        onDataChanged();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save activity.';
      setError(msg);
      toast.error(msg);
    }
  };

  const syncDrafts = async () => {
    try {
      const res = await flushOfflineQueue();
      toast.success(res.synced > 0 ? `Synced ${res.synced} draft(s)` : 'All drafts synced');
      await load();
      onDataChanged();
    } catch {
      setError('Still unable to sync offline drafts.');
      toast.error('Could not sync offline drafts');
    }
  };

  const removeItem = async (id: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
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
        toast.info('Deletion queued offline — will sync when online');
      } else {
        toast.success('Activity removed');
        await load();
        onDataChanged();
      }
    } catch {
      toast.error('Could not delete activity');
    }
  };

  return (
    <div className="space-y-5">
      {!embedded ? (
        <PageHeader
          title="Daily Activity Journal"
          subtitle="Record daily engineering work, study, challenges, and next actions. Supports offline draft queuing."
          action={
            <PrimaryButton onClick={openCreate}>
              <Plus className="w-4 h-4" /> Log Activity
            </PrimaryButton>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#58635A] dark:text-[#96A198]">
            Record daily engineering work, study, challenges, and next actions. Supports offline drafts.
          </p>
          <PrimaryButton onClick={openCreate}>
            <Plus className="w-4 h-4" /> Log Activity
          </PrimaryButton>
        </div>
      )}

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {drafts.length > 0 && (
        <SurfaceCard className="p-4 mb-5 border-[#FF7A3D]/50 bg-[#FF7A3D]/5">
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#D15115] dark:text-[#FF7A3D]">
              <CloudOff className="w-4 h-4" />
              <span>{drafts.length} Offline Draft{drafts.length > 1 ? 's' : ''} Pending Sync</span>
            </div>
            <SecondaryButton className="min-h-[36px] text-xs" onClick={syncDrafts}>
              <RefreshCw className="w-3.5 h-3.5" /> Sync Now
            </SecondaryButton>
          </div>
          <div className="divide-y divide-[#FF7A3D]/20">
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
                  <button onClick={() => removeItem(a.id)} aria-label="Delete activity" className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer">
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
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Activity'}</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
