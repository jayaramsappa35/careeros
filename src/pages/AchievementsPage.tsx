import React, { useEffect, useState } from 'react';
import { Award, Pencil, Plus, Trash2, ExternalLink } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import { FileAttachments } from '../components/FileAttachments.tsx';
import type { Achievement } from '../types/career.ts';
import {
  EmptyState,
  ErrorBanner,
  Field,
  formatShortDate,
  inputClass,
  Modal,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SkeletonRows,
  SurfaceCard,
  textareaClass,
  todayIso,
} from '../components/ui/Primitives.tsx';

export function AchievementsPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { toast } = useToast();
  const [items, setItems] = useState<Achievement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [type, setType] = useState('Certificate');
  const [issuer, setIssuer] = useState('');
  const [achievedDate, setAchievedDate] = useState(todayIso());
  const [credentialId, setCredentialId] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [description, setDescription] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/achievements');
      if (!res.ok) throw new Error('Failed to load achievements.');
      const d = await res.json();
      setItems(d.items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setType('Certificate');
    setIssuer('');
    setAchievedDate(todayIso());
    setCredentialId('');
    setEvidenceUrl('');
    setDescription('');
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (a: Achievement) => {
    setEditingId(a.id);
    setTitle(a.title);
    setType(a.type || 'Certificate');
    setIssuer(a.issuer || '');
    setAchievedDate(a.achievedDate || todayIso());
    setCredentialId(a.credentialId || '');
    setEvidenceUrl(a.evidenceUrl || '');
    setDescription(a.description || '');
    setOpenAdd(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingId ? `/api/v1/achievements/${editingId}` : '/api/v1/achievements';
    const method = editingId ? 'PATCH' : 'POST';
    const res = await authFetch(url, {
      method,
      body: JSON.stringify({ title, type, issuer, achievedDate, credentialId, evidenceUrl, description }),
    });
    if (!res.ok) {
      setError('Could not save achievement.');
      toast.error('Could not save achievement');
      return;
    }
    toast.success(editingId ? 'Achievement updated' : 'Achievement recorded');
    resetForm();
    setOpenAdd(false);
    await load();
    onDataChanged();
  };

  const remove = async (id: string) => {
    const res = await authFetch(`/api/v1/achievements/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      toast.error('Could not delete achievement');
      return;
    }
    toast.success('Achievement removed');
    await load();
    onDataChanged();
  };

  return (
    <div>
      <PageHeader
        title="Achievement Journal"
        subtitle="Preserve verified certificates, hackathons, awards, workshops, events, and recognitions."
        action={
          <PrimaryButton onClick={openCreate}>
            <Plus className="w-4 h-4" /> Add Achievement
          </PrimaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {loading ? (
        <SkeletonRows />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Award}
          title="No achievements recorded yet"
          description="Keep earned recognitions separate from daily study logs, complete with credential IDs and evidence links."
          actionLabel="Record First Achievement"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((a) => (
            <SurfaceCard key={a.id} className="p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold">{a.title}</h3>
                    <div className="mt-1 text-xs text-[#6E7A70]">
                      {a.type}
                      {a.issuer ? ` · ${a.issuer}` : ''} · {formatShortDate(a.achievedDate)}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={() => openEdit(a)}
                      aria-label="Edit achievement"
                      className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => remove(a.id)} aria-label="Delete achievement" className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {a.description && <p className="mt-3 text-sm text-[#4F5B51] dark:text-[#B4BEB6]">{a.description}</p>}
              </div>
              <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-[#6E7A70]">{a.credentialId ? `ID: ${a.credentialId}` : 'No credential ID'}</span>
                  {a.evidenceUrl && (
                    <a href={a.evidenceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#3E6E00] dark:text-[#B9FF62] hover:underline">
                      Evidence <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <FileAttachments entityType="achievement" entityId={a.id} title="Certificate & Files" compact />
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Achievement' : 'Record Achievement'} wide={Boolean(editingId)}>
        <form onSubmit={save} className="space-y-4">
          <Field label="Title">
            <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="National Hackathon Finalist" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>
                {['Certificate', 'Hackathon', 'Award', 'Workshop', 'Event', 'Recognition', 'Publication'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input type="date" className={inputClass} value={achievedDate} onChange={(e) => setAchievedDate(e.target.value)} />
            </Field>
          </div>
          <Field label="Issuer / Organization">
            <input className={inputClass} value={issuer} onChange={(e) => setIssuer(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Credential ID (optional)">
              <input className={inputClass} value={credentialId} onChange={(e) => setCredentialId(e.target.value)} />
            </Field>
            <Field label="Evidence URL (optional)">
              <input type="url" className={inputClass} value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)} placeholder="https://..." />
            </Field>
          </div>
          <Field label="Description">
            <textarea className={textareaClass} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          {editingId && (
            <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
              <FileAttachments entityType="achievement" entityId={editingId} title="Certificate & Supporting Files" />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Achievement'}</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
