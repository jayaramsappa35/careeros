import React, { useEffect, useState } from 'react';
import { Briefcase, LayoutGrid, List, Pencil, Plus, Trash2, ExternalLink, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import type { Opportunity } from '../types/career.ts';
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

const STATUSES = ['Saved', 'Preparing', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn'] as const;
const KANBAN_COLUMNS = ['Saved', 'Preparing', 'Applied', 'Interviewing', 'Offer'] as const;

export function OpportunitiesPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [items, setItems] = useState<Opportunity[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [applyTarget, setApplyTarget] = useState<Opportunity | null>(null);

  const [company, setCompany] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [type, setType] = useState('Internship');
  const [location, setLocation] = useState('');
  const [workMode, setWorkMode] = useState('Remote');
  const [eligibility, setEligibility] = useState('');
  const [deadline, setDeadline] = useState('');
  const [status, setStatus] = useState('Saved');
  const [sourceUrl, setSourceUrl] = useState('');
  const [notes, setNotes] = useState('');

  const [appliedDate, setAppliedDate] = useState(todayIso());
  const [stage, setStage] = useState('Submitted');
  const [interviewDate, setInterviewDate] = useState('');
  const [outcomeNotes, setOutcomeNotes] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchWithOfflineCache<{ items: Opportunity[] }>(
        userId,
        'opportunities',
        '/api/v1/opportunities',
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

  useEffect(() => {
    load();
  }, [userId]);

  const resetForm = () => {
    setEditingId(null);
    setCompany('');
    setRoleTitle('');
    setType('Internship');
    setLocation('');
    setWorkMode('Remote');
    setEligibility('');
    setDeadline('');
    setStatus('Saved');
    setSourceUrl('');
    setNotes('');
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (o: Opportunity) => {
    setEditingId(o.id);
    setCompany(o.company);
    setRoleTitle(o.roleTitle);
    setType(o.type || 'Internship');
    setLocation(o.location || '');
    setWorkMode(o.workMode || 'Remote');
    setEligibility(o.eligibility || '');
    setDeadline(o.deadline || '');
    setStatus(o.status || 'Saved');
    setSourceUrl(o.sourceUrl || '');
    setNotes(o.notes || '');
    setOpenAdd(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { company, roleTitle, type, location, workMode, eligibility, deadline, status, sourceUrl, notes };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'opportunity',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/opportunities/${editingId}` : '/api/v1/opportunities',
        entityId: editingId,
        payload,
        label: `${company} — ${roleTitle}`,
      });
      if (result.queued) {
        const updated: Opportunity[] = editingId
          ? items.map((it) => (it.id === editingId ? { ...it, ...payload } : it))
          : [{ id: `local-${Date.now()}`, ...payload, compensation: '', applications: [] }, ...items];
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'opportunities', { items: updated });
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Opportunity updated' : 'Opportunity added');
        await load();
        onDataChanged();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save opportunity.';
      setError(msg);
      toast.error(msg);
    }
  };

  const changeStatus = async (id: string, nextStatus: string) => {
    const prev = items;
    const target = items.find((item) => item.id === id);
    const updated = items.map((item) => (item.id === id ? { ...item, status: nextStatus } : item));
    setItems(updated);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'opportunity',
        method: 'PATCH',
        url: `/api/v1/opportunities/${id}`,
        entityId: id,
        payload: { status: nextStatus },
        label: `Move ${target?.company || 'opportunity'} to ${nextStatus}`,
      });
      if (result.queued) {
        if (userId) await cacheSnapshot(userId, 'opportunities', { items: updated });
        toast.info(`Moved to ${nextStatus} offline — will sync when online`);
      } else {
        toast.success(`Moved to ${nextStatus}`);
        onDataChanged();
      }
    } catch {
      setItems(prev);
      toast.error('Could not update stage');
    }
  };

  const submitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyTarget) return;
    if (!navigator.onLine) {
      toast.error('Connect to the internet to log job applications.');
      return;
    }
    const res = await authFetch('/api/v1/applications', {
      method: 'POST',
      body: JSON.stringify({ opportunityId: applyTarget.id, appliedDate, currentStage: stage, interviewDate, outcomeNotes }),
    });
    if (!res.ok) {
      setError('Failed to log application.');
      toast.error('Failed to log application');
      return;
    }
    toast.success('Application logged');
    setInterviewDate('');
    setOutcomeNotes('');
    setApplyTarget(null);
    await load();
    onDataChanged();
  };

  const remove = async (id: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'opportunity',
        method: 'DELETE',
        url: `/api/v1/opportunities/${id}`,
        entityId: id,
        label: `Delete ${existing?.company || 'opportunity'}`,
      });
      if (result.queued) {
        const updated = items.filter((it) => it.id !== id);
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'opportunities', { items: updated });
        toast.info('Deletion queued offline — will sync when online');
      } else {
        toast.success('Opportunity removed');
        await load();
        onDataChanged();
      }
    } catch {
      toast.error('Could not delete opportunity');
    }
  };

  const closedItems = items.filter((i) => i.status === 'Rejected' || i.status === 'Withdrawn');

  return (
    <div>
      <PageHeader
        title="Career Opportunities"
        subtitle="Track internships, full-time roles, eligibility, deadlines, applications, interviews, and outcomes."
        action={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                aria-label="Kanban view"
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'kanban'
                    ? 'bg-[#B9FF62] text-[#0B0D0C]'
                    : 'text-[#556157] dark:text-[#9AA39C]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Kanban</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-[#B9FF62] text-[#0B0D0C]'
                    : 'text-[#556157] dark:text-[#9AA39C]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>List</span>
              </button>
            </div>
            <PrimaryButton onClick={openCreate}>
              <Plus className="w-4 h-4" /> Add Opportunity
            </PrimaryButton>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {loading ? (
        <SkeletonRows />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No opportunities tracked yet"
          description="Save target internships and jobs here to manage your pipeline via Kanban or list view and surface deadlines automatically."
          actionLabel="Add First Opportunity"
          onAction={openCreate}
        />
      ) : viewMode === 'kanban' ? (
        <div className="space-y-6">
          <div className="overflow-x-auto pb-2">
            <div className="grid grid-flow-col auto-cols-[minmax(256px,1fr)] gap-3 min-w-full">
              {KANBAN_COLUMNS.map((col) => {
                const colItems = items.filter((i) => i.status === col);
                const isOver = dragOverCol === col;
                return (
                  <div
                    key={col}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverCol(col);
                    }}
                    onDragLeave={() => setDragOverCol((curr) => (curr === col ? null : curr))}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverCol(null);
                      const id = e.dataTransfer.getData('text/plain') || draggingId;
                      setDraggingId(null);
                      if (id) {
                        const existing = items.find((i) => i.id === id);
                        if (existing && existing.status !== col) {
                          changeStatus(id, col);
                        }
                      }
                    }}
                    className={`rounded-2xl border p-3 min-h-[280px] flex flex-col gap-2.5 transition ${
                      isOver
                        ? 'border-[#B9FF62] bg-[#B9FF62]/10'
                        : 'border-[#E2E7E1] dark:border-[#242A25] bg-[#EFF2EE]/70 dark:bg-[#101311]'
                    }`}
                  >
                    <div className="flex items-center justify-between px-1 pb-1 border-b border-[#E2E7E1] dark:border-[#202621]">
                      <span className="text-xs font-semibold text-[#101411] dark:text-[#F4F6F4]">{col}</span>
                      <span className="font-mono text-xs text-[#6E7A70] tabular-nums">{colItems.length}</span>
                    </div>

                    {colItems.length === 0 ? (
                      <div className="flex-1 flex items-center justify-center text-center text-xs text-[#7B867D] py-8 px-2">
                        Drop roles here
                      </div>
                    ) : (
                      colItems.map((o) => (
                        <div
                          key={o.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggingId(o.id);
                            e.dataTransfer.setData('text/plain', o.id);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDragOverCol(null);
                          }}
                          className={`rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] p-3.5 space-y-2.5 cursor-grab active:cursor-grabbing ${
                            draggingId === o.id ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-semibold truncate">{o.company}</div>
                              <div className="text-xs text-[#5E6A60] dark:text-[#A4AEA6] truncate">{o.roleTitle}</div>
                            </div>
                            <div className="flex items-center shrink-0">
                              <button
                                onClick={() => openEdit(o)}
                                aria-label="Edit opportunity"
                                className="p-1.5 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => remove(o.id)}
                                aria-label="Delete opportunity"
                                className="p-1.5 text-[#7A857C] hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="text-[11px] text-[#6E7A70] tabular-nums">
                            {o.type} · {o.workMode}
                            {o.deadline ? ` · Due ${formatShortDate(o.deadline)}` : ''}
                          </div>

                          {o.applications[0] && (
                            <div className="text-[11px] text-[#3E6E00] dark:text-[#B9FF62]">
                              App: {o.applications[0].currentStage}
                              {o.applications[0].interviewDate
                                ? ` · Int. ${formatShortDate(o.applications[0].interviewDate)}`
                                : ''}
                            </div>
                          )}

                          <div className="pt-2 border-t border-[#EAEEE9] dark:border-[#202621] flex items-center justify-between gap-1.5">
                            <select
                              value={o.status}
                              onChange={(e) => changeStatus(o.id, e.target.value)}
                              aria-label="Move stage"
                              className="h-8 px-2 rounded-lg bg-[#F5F8F4] dark:bg-[#0E110F] border border-[#D4DBD3] dark:border-[#2A312B] text-[11px] font-medium min-w-0 flex-1"
                            >
                              {STATUSES.map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>
                            <button
                              onClick={() => setApplyTarget(o)}
                              title="Log application"
                              aria-label="Log application"
                              className="h-8 px-2 rounded-lg bg-[#EEF2ED] dark:bg-[#1E241F] text-[#101411] dark:text-[#E7ECE8] hover:bg-[#B9FF62] hover:text-[#0B0D0C] transition cursor-pointer shrink-0"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                            {o.sourceUrl && (
                              <a
                                href={o.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                aria-label="Open listing"
                                className="h-8 w-8 flex items-center justify-center rounded-lg text-[#6E7A70] hover:text-[#B9FF62] shrink-0"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {closedItems.length > 0 && (
            <SurfaceCard className="p-4">
              <div className="text-xs font-semibold text-[#6E7A70] mb-3 tabular-nums">
                Closed / Archived ({closedItems.length})
              </div>
              <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                {closedItems.map((o) => (
                  <div key={o.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <span className="font-medium">{o.company} — {o.roleTitle}</span>
                      <span className="ml-2 text-xs text-[#6E7A70]">{o.status}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={o.status}
                        onChange={(e) => changeStatus(o.id, e.target.value)}
                        aria-label="Restore status"
                        className="h-8 px-2 rounded-lg bg-[#F5F8F4] dark:bg-[#0E110F] border border-[#D4DBD3] dark:border-[#2A312B] text-xs"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      <button
                        onClick={() => openEdit(o)}
                        aria-label="Edit opportunity"
                        className="p-1.5 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => remove(o.id)}
                        aria-label="Delete opportunity"
                        className="p-1.5 text-[#7A857C] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((o) => (
            <SurfaceCard key={o.id} className="p-5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold">{o.company} — {o.roleTitle}</h3>
                  <div className="mt-1 text-xs text-[#6E7A70]">
                    {o.type} · {o.workMode}
                    {o.location ? ` · ${o.location}` : ''}
                    {o.deadline ? ` · Deadline ${formatShortDate(o.deadline)}` : ''}
                  </div>
                  {o.eligibility && <p className="mt-2 text-xs text-[#556157] dark:text-[#A4AEA6]">Eligibility: {o.eligibility}</p>}
                  {o.applications.length > 0 && (
                    <div className="mt-2 text-xs text-[#4B8200] dark:text-[#B9FF62]">
                      Latest application: {o.applications[0].currentStage} · Applied {formatShortDate(o.applications[0].appliedDate)}
                      {o.applications[0].interviewDate ? ` · Interview ${formatShortDate(o.applications[0].interviewDate)}` : ''}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <select
                    value={o.status}
                    onChange={(e) => changeStatus(o.id, e.target.value)}
                    aria-label="Opportunity status"
                    className="h-9 px-2.5 rounded-lg bg-[#F5F8F4] dark:bg-[#0E110F] border border-[#D4DBD3] dark:border-[#2A312B] text-xs font-medium"
                  >
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <button
                    onClick={() => setApplyTarget(o)}
                    className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-[#EEF2ED] dark:bg-[#1E241F] text-xs font-semibold hover:bg-[#B9FF62] hover:text-[#0B0D0C] transition cursor-pointer"
                  >
                    <Send className="w-3 h-3" /> Log App
                  </button>
                  {o.sourceUrl && (
                    <a href={o.sourceUrl} target="_blank" rel="noreferrer" aria-label="Open listing" className="p-2 text-[#6E7A70] hover:text-[#B9FF62]">
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                  <button
                    onClick={() => openEdit(o)}
                    aria-label="Edit opportunity"
                    className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => remove(o.id)} aria-label="Delete opportunity" className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Opportunity' : 'Add Opportunity'} wide>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Company">
              <input className={inputClass} value={company} onChange={(e) => setCompany(e.target.value)} required />
            </Field>
            <Field label="Role Title">
              <input className={inputClass} value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} required />
            </Field>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Type">
              <select className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>
                {['Internship', 'Full-Time', 'Contract', 'Fellowship', 'Research'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Work Mode">
              <select className={inputClass} value={workMode} onChange={(e) => setWorkMode(e.target.value)}>
                {['Remote', 'Hybrid', 'On-Site'].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="Pipeline Stage">
              <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Deadline">
              <input type="date" className={inputClass} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Location">
              <input className={inputClass} value={location} onChange={(e) => setLocation(e.target.value)} />
            </Field>
            <Field label="Application URL">
              <input type="url" className={inputClass} value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://..." />
            </Field>
          </div>
          <Field label="Eligibility Criteria">
            <input className={inputClass} value={eligibility} onChange={(e) => setEligibility(e.target.value)} />
          </Field>
          <Field label="Notes">
            <textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Opportunity'}</PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal open={!!applyTarget} onClose={() => setApplyTarget(null)} title={`Log Application — ${applyTarget?.company ?? ''}`}>
        <form onSubmit={submitApplication} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Applied Date">
              <input type="date" className={inputClass} value={appliedDate} onChange={(e) => setAppliedDate(e.target.value)} />
            </Field>
            <Field label="Stage">
              <select className={inputClass} value={stage} onChange={(e) => setStage(e.target.value)}>
                {['Submitted', 'Screening', 'Technical', 'System Design', 'HR', 'Final', 'Offer', 'Rejected'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Interview Date (optional)">
            <input type="date" className={inputClass} value={interviewDate} onChange={(e) => setInterviewDate(e.target.value)} />
          </Field>
          <Field label="Outcome / Prep Notes">
            <textarea className={textareaClass} value={outcomeNotes} onChange={(e) => setOutcomeNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setApplyTarget(null)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Save Application</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
