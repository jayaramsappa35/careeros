import React, { useEffect, useState } from 'react';
import { Target, Pencil, Plus, Trash2, CheckCircle2, Circle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import type { CareerGoal } from '../types/career.ts';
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
} from '../components/ui/Primitives.tsx';

export function GoalsPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [items, setItems] = useState<CareerGoal[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingUpdatedAt, setEditingUpdatedAt] = useState<string | null>(null);
  const [milestoneInputs, setMilestoneInputs] = useState<Record<string, string>>({});

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Career');
  const [priority, setPriority] = useState('High');
  const [status, setStatus] = useState('Active');
  const [targetDate, setTargetDate] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchWithOfflineCache<{ items: CareerGoal[] }>(userId, 'goals', '/api/v1/goals');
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
    setEditingUpdatedAt(null);
    setTitle('');
    setDescription('');
    setCategory('Career');
    setPriority('High');
    setStatus('Active');
    setTargetDate('');
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (g: CareerGoal) => {
    setEditingId(g.id);
    setEditingUpdatedAt((g as CareerGoal & { updatedAt?: string }).updatedAt || null);
    setTitle(g.title);
    setDescription(g.description || '');
    setCategory(g.category || 'Career');
    setPriority(g.priority || 'High');
    setStatus(g.status || 'Active');
    setTargetDate(g.targetDate || '');
    setOpenAdd(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { title, description, category, priority, status, targetDate };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'goal',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/goals/${editingId}` : '/api/v1/goals',
        entityId: editingId,
        baseUpdatedAt: editingUpdatedAt,
        payload,
        label: title || 'Goal',
      });
      if (result.queued) {
        const typedPriority = priority as CareerGoal['priority'];
        const typedStatus = status as CareerGoal['status'];
        const updated: CareerGoal[] = editingId
          ? items.map((it) =>
              it.id === editingId ? { ...it, ...payload, priority: typedPriority, status: typedStatus } : it,
            )
          : [
              {
                id: `local-${Date.now()}`,
                ...payload,
                priority: typedPriority,
                status: typedStatus,
                progressPct: 0,
                milestones: [],
              },
              ...items,
            ];
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'goals', { items: updated });
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Goal updated' : 'Goal created');
        await load();
        onDataChanged();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save goal.';
      setError(msg);
      toast.error(msg);
    }
  };

  const addMilestone = async (goalId: string) => {
    const mTitle = (milestoneInputs[goalId] ?? '').trim();
    if (!mTitle) return;
    if (!navigator.onLine) {
      toast.error('Connect to the internet to add goal milestones.');
      return;
    }
    const res = await authFetch(`/api/v1/goals/${goalId}/milestones`, {
      method: 'POST',
      body: JSON.stringify({ title: mTitle }),
    });
    if (!res.ok) {
      toast.error('Could not add milestone');
      return;
    }
    toast.success('Milestone added');
    setMilestoneInputs((prev) => ({ ...prev, [goalId]: '' }));
    await load();
    onDataChanged();
  };

  const toggleMilestone = async (goalId: string, milestoneId: string, isCompleted: boolean) => {
    if (!navigator.onLine) {
      toast.error('Connect to the internet to update goal milestones.');
      return;
    }
    const res = await authFetch(`/api/v1/goals/${goalId}/milestones/${milestoneId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isCompleted }),
    });
    if (!res.ok) {
      toast.error('Could not update milestone');
      return;
    }
    await load();
    onDataChanged();
  };

  const remove = async (id: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'goal',
        method: 'DELETE',
        url: `/api/v1/goals/${id}`,
        entityId: id,
        label: `Delete ${existing?.title || 'goal'}`,
      });
      if (result.queued) {
        const updated = items.filter((it) => it.id !== id);
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'goals', { items: updated });
        toast.info('Deletion queued offline — will sync when online');
      } else {
        toast.success('Goal removed');
        await load();
        onDataChanged();
      }
    } catch {
      toast.error('Could not delete goal');
    }
  };

  return (
    <div>
      <PageHeader
        title="Career Goals & Roadmaps"
        subtitle="Break long-term targets into verifiable milestones. Progress calculates automatically from completed milestones."
        action={
          <PrimaryButton onClick={openCreate}>
            <Plus className="w-4 h-4" /> New Goal
          </PrimaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {loading ? (
        <SkeletonRows />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Target}
          title="No career goals set yet"
          description="Create a roadmap goal with priorities, target dates, and actionable milestones."
          actionLabel="Create First Goal"
          onAction={openCreate}
        />
      ) : (
        <div className="space-y-4">
          {items.map((g) => (
            <SurfaceCard key={g.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">{g.title}</h3>
                  <div className="mt-1 text-xs text-[#6E7A70] tabular-nums">
                    {g.priority} · {g.category} · {g.status}
                    {g.targetDate ? ` · Target ${formatShortDate(g.targetDate)}` : ''} · {g.progressPct}% complete
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    onClick={() => openEdit(g)}
                    aria-label="Edit goal"
                    className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => remove(g.id)} aria-label="Delete goal" className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {g.description && <p className="mt-2 text-sm text-[#4F5B51] dark:text-[#B4BEB6]">{g.description}</p>}
              <div className="mt-3 h-1.5 rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                <div className="h-full bg-[#B9FF62] rounded-full transition-all" style={{ width: `${g.progressPct}%` }} />
              </div>

              <div className="mt-4 space-y-2">
                {g.milestones.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => toggleMilestone(g.id, m.id, !m.isCompleted)}
                    className="w-full flex items-center gap-2.5 text-left text-sm py-1 hover:opacity-80 cursor-pointer"
                  >
                    {m.isCompleted ? (
                      <CheckCircle2 className="w-4 h-4 text-[#B9FF62] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#6E7A70] shrink-0" />
                    )}
                    <span className={m.isCompleted ? 'line-through text-[#6E7A70]' : ''}>{m.title}</span>
                  </button>
                ))}
              </div>

              <div className="mt-4 flex gap-2">
                <input
                  className={inputClass}
                  value={milestoneInputs[g.id] ?? ''}
                  onChange={(e) => setMilestoneInputs((prev) => ({ ...prev, [g.id]: e.target.value }))}
                  placeholder="Add milestone step..."
                />
                <SecondaryButton onClick={() => addMilestone(g.id)}>Add</SecondaryButton>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Career Goal' : 'Create Career Goal'}>
        <form onSubmit={save} className="space-y-4">
          <Field label="Goal Title">
            <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Land Backend Engineering Internship" />
          </Field>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Category">
              <input className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)} />
            </Field>
            <Field label="Priority">
              <select className={inputClass} value={priority} onChange={(e) => setPriority(e.target.value)}>
                {['Low', 'Medium', 'High', 'Critical'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
                {['Active', 'Paused', 'Completed', 'Archived'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Target Date">
              <input type="date" className={inputClass} value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
            </Field>
          </div>
          <Field label="Description">
            <textarea className={textareaClass} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Goal'}</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
