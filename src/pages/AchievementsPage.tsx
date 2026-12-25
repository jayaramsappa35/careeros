import React, { useEffect, useState } from 'react';
import { Award, Pencil, Plus, Trash2, ExternalLink } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import { FileAttachments } from '../components/FileAttachments.tsx';
import type { Achievement } from '../types/career.ts';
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

export function AchievementsPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [items, setItems] = useState<Achievement[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingUpdatedAt, setEditingUpdatedAt] = useState<string | null>(null);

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
      const res = await fetchWithOfflineCache<{ items: Achievement[] }>(
        userId,
        'achievements',
        '/api/v1/achievements',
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
    setEditingUpdatedAt(null);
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
    setEditingUpdatedAt((a as Achievement & { updatedAt?: string }).updatedAt || null);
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
    const payload = { title, type, issuer, achievedDate, credentialId, evidenceUrl, description };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'achievement',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/achievements/${editingId}` : '/api/v1/achievements',
        entityId: editingId,
        baseUpdatedAt: editingUpdatedAt,
        payload,
        label: title || 'Achievement',
      });
      if (result.queued) {
        const nowIso = new Date().toISOString();
        const updated = editingId
          ? items.map((it) => (it.id === editingId ? { ...it, ...payload } : it))
          : [
              {
                id: `local-${Date.now()}`,
                ...payload,
                evidenceStatus: evidenceUrl ? ('Pending Verification' as const) : ('Not Attached' as const),
                createdAt: nowIso,
              },
              ...items,
            ];
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'achievements', { items: updated });
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Achievement updated' : 'Achievement recorded');
        await load();
        onDataChanged();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save achievement.';
      setError(msg);
      toast.error(msg);
    }
  };

  const remove = async (id: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'achievement',
        method: 'DELETE',
        url: `/api/v1/achievements/${id}`,
        entityId: id,
        label: `Delete ${existing?.title || 'achievement'}`,
      });
      if (result.queued) {
        const updated = items.filter((it) => it.id !== id);
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'achievements', { items: updated });
        toast.info('Deletion queued offline — will sync when online');
      } else {
        toast.success('Achievement removed');
        await load();
        onDataChanged();
      }
    } catch {
      toast.error('Could not delete achievement');
    }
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
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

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
