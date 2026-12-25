import React, { useEffect, useState } from 'react';
import { MessageSquare, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import type { CommunicationSession } from '../types/career.ts';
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

export function CommunicationPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [items, setItems] = useState<CommunicationSession[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [sessionDate, setSessionDate] = useState(todayIso());
  const [type, setType] = useState('English Speaking');
  const [topic, setTopic] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('25');
  const [confidenceRating, setConfidenceRating] = useState('3');
  const [clarityNotes, setClarityNotes] = useState('');
  const [feedback, setFeedback] = useState('');
  const [nextFocus, setNextFocus] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchWithOfflineCache<{ items: CommunicationSession[] }>(
        userId,
        'communication',
        '/api/v1/communication',
      );
      setItems(res.data.items ?? []);
      setFromCache(res.fromCache);
      setCachedAt(res.cachedAt);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [userId]);

  const resetForm = () => {
    setEditingId(null);
    setSessionDate(todayIso());
    setType('English Speaking');
    setTopic('');
    setDurationMinutes('25');
    setConfidenceRating('3');
    setClarityNotes('');
    setFeedback('');
    setNextFocus('');
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (c: CommunicationSession) => {
    setEditingId(c.id);
    setSessionDate(c.sessionDate || todayIso());
    setType(c.type || 'English Speaking');
    setTopic(c.topic);
    setDurationMinutes(String(c.durationMinutes || 20));
    setConfidenceRating(String(c.confidenceRating || 3));
    setClarityNotes(c.clarityNotes || '');
    setFeedback(c.feedback || '');
    setNextFocus(c.nextFocus || '');
    setOpenAdd(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      sessionDate,
      type,
      topic,
      durationMinutes: Number(durationMinutes) || 20,
      confidenceRating: Number(confidenceRating) || 3,
      clarityNotes,
      feedback,
      nextFocus,
    };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'communication',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/communication/${editingId}` : '/api/v1/communication',
        entityId: editingId,
        payload,
        label: topic || 'Communication session',
      });
      if (result.queued) {
        const updated = editingId
          ? items.map((it) => (it.id === editingId ? { ...it, ...payload } : it))
          : [{ id: `local-${Date.now()}`, ...payload }, ...items];
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'communication', { items: updated });
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Practice session updated' : 'Practice session logged');
        await load();
        onDataChanged();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save practice session.';
      setError(msg);
      toast.error(msg);
    }
  };

  const remove = async (id: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'communication',
        method: 'DELETE',
        url: `/api/v1/communication/${id}`,
        entityId: id,
        label: `Delete ${existing?.topic || 'session'}`,
      });
      if (result.queued) {
        const updated = items.filter((it) => it.id !== id);
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'communication', { items: updated });
        toast.info('Deletion queued offline — will sync when online');
      } else {
        toast.success('Practice session removed');
        await load();
        onDataChanged();
      }
    } catch {
      toast.error('Could not delete practice session');
    }
  };

  return (
    <div>
      <PageHeader
        title="Communication Development"
        subtitle="Log English speaking, GD, JAM, seminars, presentations, and mock interviews with feedback history."
        action={
          <PrimaryButton onClick={openCreate}>
            <Plus className="w-4 h-4" /> Log Practice
          </PrimaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {loading ? (
        <SkeletonRows />
      ) : items.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No communication sessions logged"
          description="Track speaking drills, group discussions, JAM sessions, and mock interviews to measure confidence over time."
          actionLabel="Log First Practice"
          onAction={openCreate}
        />
      ) : (
        <div className="space-y-3">
          {items.map((c) => (
            <SurfaceCard key={c.id} className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold">{c.topic}</h3>
                  <div className="mt-1 text-xs text-[#6E7A70] tabular-nums">
                    {c.type} · {formatShortDate(c.sessionDate)} · {c.durationMinutes} min · Confidence {c.confidenceRating}/5
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    onClick={() => openEdit(c)}
                    aria-label="Edit session"
                    className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => remove(c.id)} aria-label="Delete session" className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-sm text-[#4F5B51] dark:text-[#B4BEB6]">
                {c.clarityNotes && <div><span className="font-semibold text-[#101411] dark:text-[#F4F6F4]">Clarity:</span> {c.clarityNotes}</div>}
                {c.feedback && <div><span className="font-semibold text-[#101411] dark:text-[#F4F6F4]">Feedback:</span> {c.feedback}</div>}
                {c.nextFocus && <div><span className="font-semibold text-[#101411] dark:text-[#F4F6F4]">Next Focus:</span> {c.nextFocus}</div>}
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Communication Session' : 'Log Communication Session'} wide>
        <form onSubmit={save} className="space-y-4">
          <Field label="Topic / Prompt">
            <input className={inputClass} value={topic} onChange={(e) => setTopic(e.target.value)} required placeholder="System design walkthrough — caching layers" />
          </Field>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Type">
              <select className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>
                {['English Speaking', 'GD', 'JAM', 'Seminar', 'Presentation', 'Mock Interview', 'Storytelling'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input type="date" className={inputClass} value={sessionDate} onChange={(e) => setSessionDate(e.target.value)} />
            </Field>
            <Field label="Minutes">
              <input type="number" min={1} max={600} className={inputClass} value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} />
            </Field>
            <Field label="Confidence (1–5)">
              <input type="number" min={1} max={5} className={inputClass} value={confidenceRating} onChange={(e) => setConfidenceRating(e.target.value)} />
            </Field>
          </div>
          <Field label="Clarity & Delivery Notes">
            <textarea className={textareaClass} value={clarityNotes} onChange={(e) => setClarityNotes(e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Feedback Received">
              <textarea className={textareaClass} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
            </Field>
            <Field label="Next Practice Focus">
              <textarea className={textareaClass} value={nextFocus} onChange={(e) => setNextFocus(e.target.value)} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Session'}</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
