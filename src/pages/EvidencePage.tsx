import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, History, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { fetchWithOfflineCache, queueMutation } from '../lib/syncEngine.ts';
import { FileAttachments } from '../components/FileAttachments.tsx';
import type { EvidenceItem } from '../types/career.ts';
import {
  SurfaceCard,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  formatShortDate,
  inputClass,
  textareaClass,
  todayIso,
} from '../components/ui/Primitives.tsx';

const EVIDENCE_TYPES = [
  'GitHub Link',
  'Commit',
  'Screenshot',
  'Certificate',
  'PDF',
  'Project URL',
  'Assessment',
  'Reflection',
] as const;

const EVIDENCE_STATUSES = [
  'Not Attached',
  'Pending Verification',
  'Verified',
  'Needs Review',
] as const;

const ENTITY_TYPES = [
  'achievement',
  'project',
  'skill',
  'activity',
  'goal',
  'learning',
  'general',
] as const;

export function EvidencePage({ onDataChanged }: { onDataChanged?: () => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const userId = user?.uid || '';

  const [items, setItems] = useState<EvidenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EvidenceItem | null>(null);
  const [historyItem, setHistoryItem] = useState<EvidenceItem | null>(null);

  const [title, setTitle] = useState('');
  const [entityType, setEntityType] = useState<(typeof ENTITY_TYPES)[number]>('achievement');
  const [evidenceType, setEvidenceType] = useState<(typeof EVIDENCE_TYPES)[number]>('GitHub Link');
  const [status, setStatus] = useState<(typeof EVIDENCE_STATUSES)[number]>('Pending Verification');
  const [isSelfReported, setIsSelfReported] = useState(false);
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [capturedDate, setCapturedDate] = useState(todayIso());
  const [saving, setSaving] = useState(false);

  const loadEvidence = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const { data } = await fetchWithOfflineCache<{ items: EvidenceItem[] }>(
        userId,
        'evidence',
        '/api/v1/evidence',
      );
      setItems(data.items ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load evidence');
    } finally {
      setLoading(false);
    }
  }, [userId, toast]);

  useEffect(() => {
    loadEvidence();
  }, [loadEvidence]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setEntityType('achievement');
    setEvidenceType('GitHub Link');
    setStatus('Pending Verification');
    setIsSelfReported(false);
    setEvidenceUrl('');
    setNotes('');
    setCapturedDate(todayIso());
    setModalOpen(true);
  };

  const openEdit = (item: EvidenceItem) => {
    setEditing(item);
    setTitle(item.title);
    setEntityType((item.entityType as (typeof ENTITY_TYPES)[number]) || 'general');
    setEvidenceType((item.evidenceType as (typeof EVIDENCE_TYPES)[number]) || 'Project URL');
    setStatus((item.status as (typeof EVIDENCE_STATUSES)[number]) || 'Pending Verification');
    setIsSelfReported(Boolean(item.isSelfReported));
    setEvidenceUrl(item.evidenceUrl || '');
    setNotes(item.notes || '');
    setCapturedDate(item.capturedDate || todayIso());
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const payload = {
      title: title.trim(),
      entityType,
      evidenceType,
      status,
      isSelfReported,
      evidenceUrl: evidenceUrl.trim(),
      notes: notes.trim(),
      capturedDate,
    };
    setSaving(true);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await queueMutation({
        userId,
        entityType: 'evidence',
        method: editing ? 'PATCH' : 'POST',
        entityId: editing?.id ?? null,
        baseUpdatedAt: editing?.updatedAt ?? null,
        label: payload.title,
        payload,
      });
      toast.info('Evidence saved offline — will sync when online');
      setModalOpen(false);
      setSaving(false);
      return;
    }

    try {
      const r = await authFetch(editing ? `/api/v1/evidence/${editing.id}` : '/api/v1/evidence', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.error || 'Could not save evidence');
      }
      toast.success(editing ? 'Evidence updated' : 'Evidence added');
      setModalOpen(false);
      await loadEvidence();
      onDataChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const quickUpdateStatus = async (item: EvidenceItem, nextStatus: (typeof EVIDENCE_STATUSES)[number]) => {
    try {
      const r = await authFetch(`/api/v1/evidence/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!r.ok) throw new Error('Could not update status');
      toast.success(`Marked ${nextStatus}`);
      loadEvidence();
      onDataChanged?.();
    } catch {
      toast.error('Status update failed');
    }
  };

  const handleDelete = async (item: EvidenceItem) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await queueMutation({
        userId,
        entityType: 'evidence',
        method: 'DELETE',
        entityId: item.id,
        label: `Delete ${item.title}`,
        payload: {},
      });
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      toast.info('Delete queued offline');
      return;
    }
    try {
      const r = await authFetch(`/api/v1/evidence/${item.id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error('Delete failed');
      toast.success('Evidence deleted');
      loadEvidence();
      onDataChanged?.();
    } catch {
      toast.error('Could not delete evidence');
    }
  };

  const filtered = statusFilter === 'All' ? items : items.filter((i) => (i.status || 'Pending Verification') === statusFilter);

  const counts = {
    All: items.length,
    'Not Attached': items.filter((i) => i.status === 'Not Attached').length,
    'Pending Verification': items.filter((i) => (i.status || 'Pending Verification') === 'Pending Verification').length,
    Verified: items.filter((i) => i.status === 'Verified').length,
    'Needs Review': items.filter((i) => i.status === 'Needs Review').length,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Evidence Vault"
        subtitle="Verify achievements, projects, skills, and reflections with links, certificates, screenshots, and audit history."
        action={
          <PrimaryButton type="button" onClick={openCreate}>
            <Plus className="w-4 h-4" />
            <span>Add Evidence</span>
          </PrimaryButton>
        }
      />

      <div className="flex flex-wrap gap-2">
        {(['All', ...EVIDENCE_STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter(s)}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition cursor-pointer tabular-nums ${
              statusFilter === s
                ? 'bg-[#B9FF62] text-[#0B0D0C]'
                : 'bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] text-[#4D584F] dark:text-[#A4AEA6]'
            }`}
          >
            {s} ({counts[s]})
          </button>
        ))}
      </div>

      {loading ? (
        <SurfaceCard className="p-8 text-center text-sm text-[#6E7A70]">Loading evidence records…</SurfaceCard>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No evidence records match this filter"
          description="Attach GitHub links, commits, certificates, PDFs, screenshots, assessments, or reflections to back up your career history."
          actionLabel="Add First Evidence"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <SurfaceCard key={item.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{item.title}</div>
                  <div className="mt-0.5 text-xs text-[#6E7A70] tabular-nums">
                    {item.evidenceType || 'Project URL'} · {item.entityType} · {formatShortDate(item.capturedDate)}
                    {item.isSelfReported ? ' · Self-Reported' : ''}
                  </div>
                </div>
                <select
                  value={item.status || 'Pending Verification'}
                  onChange={(e) => quickUpdateStatus(item, e.target.value as (typeof EVIDENCE_STATUSES)[number])}
                  aria-label="Evidence verification status"
                  className="h-8 rounded-lg bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-2 text-[11px] font-semibold text-[#101411] dark:text-[#F4F6F4] cursor-pointer shrink-0"
                >
                  {EVIDENCE_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              {item.notes && (
                <p className="text-xs text-[#4D584F] dark:text-[#A4AEA6] line-clamp-3">{item.notes}</p>
              )}

              {item.evidenceUrl && (
                <a
                  href={item.evidenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3E6E00] dark:text-[#B9FF62] hover:underline break-all"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.evidenceUrl}</span>
                </a>
              )}

              <FileAttachments entityType="evidence" entityId={item.id} title="Files" compact />

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EAEEE9] dark:border-[#202621]">
                <button
                  type="button"
                  onClick={() => setHistoryItem(item)}
                  className="inline-flex items-center gap-1 text-xs text-[#6E7A70] hover:text-[#101411] dark:hover:text-[#F4F6F4] cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>History ({Array.isArray(item.historyJson) ? item.historyJson.length : 1})</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="text-xs font-medium text-[#4D584F] dark:text-[#A4AEA6] hover:text-[#101411] dark:hover:text-white cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    aria-label={`Delete ${item.title}`}
                    className="p-1.5 rounded-lg text-[#6E7A70] hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Evidence' : 'Add Evidence'}
        subtitle="Attach proof to activities, skills, projects, goals, or achievements."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Title">
            <input className={inputClass} required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="AWS Solutions Architect certificate PDF" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Linked Area">
              <select className={inputClass} value={entityType} onChange={(e) => setEntityType(e.target.value as (typeof ENTITY_TYPES)[number])}>
                {ENTITY_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Evidence Type">
              <select className={inputClass} value={evidenceType} onChange={(e) => setEvidenceType(e.target.value as (typeof EVIDENCE_TYPES)[number])}>
                {EVIDENCE_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Captured Date">
              <input type="date" className={inputClass} value={capturedDate} onChange={(e) => setCapturedDate(e.target.value)} />
            </Field>
          </div>
          <Field label="Verification Status">
            <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as (typeof EVIDENCE_STATUSES)[number])}>
              {EVIDENCE_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field label="Evidence URL (GitHub, commit, live app, credential)">
            <input type="url" className={inputClass} value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)} placeholder="https://github.com/..." />
          </Field>
          <Field label="Notes / Reflection">
            <textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Context, score, or verification notes..." />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[#4D584F] dark:text-[#A4AEA6] cursor-pointer">
            <input
              type="checkbox"
              checked={isSelfReported}
              onChange={(e) => setIsSelfReported(e.target.checked)}
              className="accent-[#B9FF62]"
            />
            <span>Self-reported private learning (external proof optional)</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <SecondaryButton type="button" onClick={() => setModalOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" disabled={saving}>
              <ShieldCheck className="w-4 h-4" />
              <span>{saving ? 'Saving…' : 'Save Evidence'}</span>
            </PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(historyItem)}
        onClose={() => setHistoryItem(null)}
        title="Evidence History"
        subtitle={historyItem?.title}
      >
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {(Array.isArray(historyItem?.historyJson) && historyItem.historyJson.length > 0
            ? historyItem.historyJson
            : [{ at: historyItem?.createdAt || '', action: 'Created', toStatus: historyItem?.status || 'Pending Verification' }]
          ).map((entry, idx) => (
            <div
              key={`${entry.at}-${idx}`}
              className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3.5 py-2.5 text-xs"
            >
              <div className="font-semibold">
                {entry.action}
                {entry.toStatus ? ` → ${entry.toStatus}` : ''}
              </div>
              <div className="text-[11px] text-[#6E7A70] tabular-nums">
                {entry.at ? new Date(entry.at).toLocaleString() : 'Timestamp unavailable'}
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
