import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, GitBranch, Pencil, Plus, Trash2, ExternalLink, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import type { LearningRecord, LearningSession } from '../types/career.ts';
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

export function LearningPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [items, setItems] = useState<LearningRecord[]>([]);
  const [sessions, setSessions] = useState<LearningSession[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingUpdatedAt, setEditingUpdatedAt] = useState<string | null>(null);
  const [openSession, setOpenSession] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('All');

  // New learning record form
  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState('');
  const [category, setCategory] = useState('Course');
  const [resourceUrl, setResourceUrl] = useState('');
  const [status, setStatus] = useState('In Progress');
  const [targetDate, setTargetDate] = useState('');
  const [notes, setNotes] = useState('');

  // New session form
  const [sDate, setSDate] = useState(todayIso());
  const [sDuration, setSDuration] = useState('45');
  const [sTopic, setSTopic] = useState('');
  const [sTakeaways, setSTakeaways] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchWithOfflineCache<{ items: LearningRecord[]; sessions: LearningSession[] }>(
        userId,
        'learning',
        '/api/v1/learning',
      );
      setItems(res.data.items ?? []);
      setSessions(res.data.sessions ?? []);
      setFromCache(res.fromCache);
      setCachedAt(res.cachedAt);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [userId]);

  const resetForm = () => {
    setEditingId(null);
    setEditingUpdatedAt(null);
    setTitle('');
    setProvider('');
    setCategory('Course');
    setResourceUrl('');
    setStatus('In Progress');
    setTargetDate('');
    setNotes('');
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (item: LearningRecord) => {
    setEditingId(item.id);
    setEditingUpdatedAt((item as LearningRecord & { updatedAt?: string }).updatedAt || null);
    setTitle(item.title);
    setProvider(item.provider || '');
    setCategory(item.category || 'Course');
    setResourceUrl(item.resourceUrl || '');
    setStatus(item.status || 'In Progress');
    setTargetDate(item.targetCompletionDate || '');
    setNotes(item.notes || '');
    setOpenAdd(true);
  };

  const saveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) return;
    const payload = { title, provider, category, resourceUrl, status, targetCompletionDate: targetDate, notes };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'learning',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/learning/${editingId}` : '/api/v1/learning',
        entityId: editingId,
        baseUpdatedAt: editingUpdatedAt,
        payload,
        label: title.trim() || 'Learning resource',
      });
      if (result.queued) {
        const typedStatus = status as LearningRecord['status'];
        const updated: LearningRecord[] = editingId
          ? items.map((it) => (it.id === editingId ? { ...it, ...payload, status: typedStatus } : it))
          : [
              {
                id: `local-${Date.now()}`,
                ...payload,
                status: typedStatus,
                totalMinutes: 0,
                sessions: [],
                skillIds: [],
              },
              ...items,
            ];
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'learning', { items: updated, sessions });
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Learning resource updated' : 'Learning resource added');
        await load();
        onDataChanged();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save learning record.';
      setError(msg);
      toast.error(msg);
    }
  };

  const updateStatus = async (id: string, nextStatus: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'learning',
        method: 'PATCH',
        url: `/api/v1/learning/${id}`,
        entityId: id,
        baseUpdatedAt: (existing as (LearningRecord & { updatedAt?: string }) | undefined)?.updatedAt || null,
        payload: { status: nextStatus },
        label: `Update ${existing?.title || 'resource'} status`,
      });
      if (result.queued) {
        const typedStatus = nextStatus as LearningRecord['status'];
        const updated: LearningRecord[] = items.map((it) =>
          it.id === id ? { ...it, status: typedStatus } : it,
        );
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'learning', { items: updated, sessions });
        toast.info('Status saved offline — will sync when online');
      } else {
        toast.success(`Status updated to ${nextStatus}`);
        await load();
        onDataChanged();
      }
    } catch {
      toast.error('Could not update status');
    }
  };

  const deleteRecord = async (id: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'learning',
        method: 'DELETE',
        url: `/api/v1/learning/${id}`,
        entityId: id,
        label: `Delete ${existing?.title || 'resource'}`,
      });
      if (result.queued) {
        const updated = items.filter((it) => it.id !== id);
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'learning', { items: updated, sessions });
        toast.info('Deletion queued offline — will sync when online');
      } else {
        toast.success('Learning resource removed');
        await load();
        onDataChanged();
      }
    } catch {
      toast.error('Could not delete learning resource');
    }
  };

  const logSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sTopic.trim()) return;
    const payload = {
      learningRecordId: openSession === 'general' ? null : openSession,
      sessionDate: sDate,
      durationMinutes: Number(sDuration) || 30,
      topicCovered: sTopic.trim(),
      keyTakeaways: sTakeaways.trim(),
    };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'learning_session',
        method: 'POST',
        url: '/api/v1/learning/sessions',
        payload,
        label: payload.topicCovered,
      });
      if (result.queued) {
        const newSession: LearningSession = {
          id: `local-${Date.now()}`,
          learningRecordId: payload.learningRecordId,
          sessionDate: payload.sessionDate,
          durationMinutes: payload.durationMinutes,
          topicCovered: payload.topicCovered,
          keyTakeaways: payload.keyTakeaways,
        };
        const updatedSessions = [newSession, ...sessions];
        const updatedItems = payload.learningRecordId
          ? items.map((it) =>
              it.id === payload.learningRecordId
                ? { ...it, totalMinutes: it.totalMinutes + payload.durationMinutes }
                : it,
            )
          : items;
        setSessions(updatedSessions);
        setItems(updatedItems);
        if (userId) await cacheSnapshot(userId, 'learning', { items: updatedItems, sessions: updatedSessions });
        toast.info('Study session saved offline — will sync when online');
      } else {
        toast.success('Study session logged');
        await load();
        onDataChanged();
      }
      setSTopic('');
      setSTakeaways('');
      setOpenSession(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to log session.';
      setError(msg);
      toast.error(msg);
    }
  };

  const filtered = statusFilter === 'All' ? items : items.filter((i) => i.status === statusFilter);
  const totalStudyHours = (sessions.reduce((s, x) => s + x.durationMinutes, 0) / 60).toFixed(1);

  return (
    <div>
      <PageHeader
        title="Learning Tracker"
        subtitle="Track courses, topics, resources, and study sessions separately from demonstrated skill proficiency."
        action={
          <div className="flex items-center gap-2">
            <SecondaryButton onClick={() => setOpenSession('general')}>
              <Clock className="w-4 h-4" /> Log Session
            </SecondaryButton>
            <PrimaryButton onClick={openCreate}>
              <Plus className="w-4 h-4" /> Add Resource
            </PrimaryButton>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      <SurfaceCard className="p-5 mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <GitBranch className="w-5 h-5 mt-0.5 shrink-0 text-[#5C7A22] dark:text-[#B9FF62]" />
          <div className="min-w-0">
            <div className="text-base font-semibold text-[#101411] dark:text-[#F4F6F4]">
              Personal Goals &amp; Roadmaps
            </div>
            <div className="text-sm text-[#58635A] dark:text-[#8E9890] leading-relaxed">
              5 career goals · 60 ordered stages · 166 concepts with daily plans, practice trackers &amp; reviews.
            </div>
          </div>
        </div>
        <Link
          to="/goals"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#3D6A12] dark:text-[#B9FF62] hover:underline whitespace-nowrap shrink-0"
        >
          Open Goals
          <ArrowRight className="w-4 h-4" />
        </Link>
      </SurfaceCard>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {['All', 'In Progress', 'Planned', 'Completed', 'Paused'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] text-[#556157] dark:text-[#9AA39C]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="text-xs text-[#6E7A70] font-mono tabular-nums">
          {totalStudyHours}h total study time · {sessions.length} sessions
        </div>
      </div>

      {loading ? (
        <SkeletonRows />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No learning records yet"
          description="Add a course, book, documentation track, or workshop to start logging study sessions and notes."
          actionLabel="Add First Learning Resource"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <SurfaceCard key={item.id} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold truncate">{item.title}</h3>
                    <div className="mt-1 text-xs text-[#6E7A70]">
                      {item.category}
                      {item.provider ? ` · ${item.provider}` : ''} ·{' '}
                      <span className="font-mono tabular-nums">{(item.totalMinutes / 60).toFixed(1)}h</span> logged
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={() => openEdit(item)}
                      aria-label="Edit learning record"
                      className="p-2 rounded-lg text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => deleteRecord(item.id)}
                      aria-label="Delete learning record"
                      className="p-2 rounded-lg text-[#7A857C] hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {item.notes && <p className="mt-3 text-sm text-[#4F5B51] dark:text-[#B0B9B1] line-clamp-2">{item.notes}</p>}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
                <select
                  value={item.status}
                  onChange={(e) => updateStatus(item.id, e.target.value)}
                  aria-label="Learning status"
                  className="h-9 px-2.5 rounded-lg bg-[#F5F8F4] dark:bg-[#0E110F] border border-[#D4DBD3] dark:border-[#2A312B] text-xs font-medium"
                >
                  {['Planned', 'In Progress', 'Completed', 'Paused'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>

                <div className="flex items-center gap-2">
                  {item.resourceUrl && (
                    <a
                      href={item.resourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#3E6E00] dark:text-[#B9FF62] hover:underline"
                    >
                      Open <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    onClick={() => setOpenSession(item.id)}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#EEF2ED] dark:bg-[#1E241F] hover:bg-[#B9FF62] hover:text-[#0B0D0C] transition cursor-pointer"
                  >
                    + Session
                  </button>
                </div>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      {sessions.length > 0 && (
        <SurfaceCard className="mt-6 p-5">
          <h2 className="text-base font-semibold mb-3">Recent Study Sessions</h2>
          <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
            {sessions.slice(0, 10).map((s) => (
              <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <div>
                  <div className="text-sm font-medium">{s.topicCovered}</div>
                  {s.keyTakeaways && <div className="text-xs text-[#6E7A70] mt-0.5">{s.keyTakeaways}</div>}
                </div>
                <div className="font-mono text-xs text-[#6E7A70] tabular-nums shrink-0">
                  {formatShortDate(s.sessionDate)} · {s.durationMinutes} min
                </div>
              </div>
            ))}
          </div>
        </SurfaceCard>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Learning Resource' : 'Add Learning Resource'}>
        <form onSubmit={saveRecord} className="space-y-4">
          <Field label="Title">
            <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Designing Data-Intensive Applications" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Provider / Author">
              <input className={inputClass} value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="Martin Kleppmann" />
            </Field>
            <Field label="Category">
              <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
                {['Course', 'Book', 'Documentation', 'Video Series', 'Workshop', 'Topic', 'Certification Prep'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Status">
              <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
                {['Planned', 'In Progress', 'Completed', 'Paused'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Target Completion">
              <input type="date" className={inputClass} value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
            </Field>
          </div>
          <Field label="Resource URL (optional)">
            <input type="url" className={inputClass} value={resourceUrl} onChange={(e) => setResourceUrl(e.target.value)} placeholder="https://..." />
          </Field>
          <Field label="Notes">
            <textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Resource'}</PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal open={!!openSession} onClose={() => setOpenSession(null)} title="Log Study Session">
        <form onSubmit={logSession} className="space-y-4">
          <Field label="Topic Covered">
            <input className={inputClass} value={sTopic} onChange={(e) => setSTopic(e.target.value)} required placeholder="Replication & partitioning strategies" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date">
              <input type="date" className={inputClass} value={sDate} onChange={(e) => setSDate(e.target.value)} />
            </Field>
            <Field label="Duration (min)">
              <input type="number" min={1} max={1440} className={inputClass} value={sDuration} onChange={(e) => setSDuration(e.target.value)} />
            </Field>
          </div>
          <Field label="Key Takeaways">
            <textarea className={textareaClass} value={sTakeaways} onChange={(e) => setSTakeaways(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <SecondaryButton type="button" onClick={() => setOpenSession(null)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Save Session</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
