import React, { useEffect, useState } from 'react';
import { Vault, Pencil, Plus, Trash2, Pin, ExternalLink, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import { FileAttachments } from '../components/FileAttachments.tsx';
import type { KnowledgeItem } from '../types/career.ts';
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

export function KnowledgePage() {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [itemType, setItemType] = useState('Note');
  const [content, setContent] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [tagsInput, setTagsInput] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchWithOfflineCache<{ items: KnowledgeItem[] }>(
        userId,
        'knowledge',
        '/api/v1/knowledge',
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
    setTitle('');
    setItemType('Note');
    setContent('');
    setSourceUrl('');
    setFileName('');
    setTagsInput('');
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (item: KnowledgeItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setItemType(item.itemType || 'Note');
    setContent(item.content || '');
    setSourceUrl(item.sourceUrl || '');
    setFileName(item.fileName || '');
    setTagsInput((item.tags || []).join(', '));
    setOpenAdd(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const tags = tagsInput.split(',').map((t) => t.trim()).filter(Boolean);
    const payload = { title, itemType, content, sourceUrl, fileName, tags };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'knowledge',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/knowledge/${editingId}` : '/api/v1/knowledge',
        entityId: editingId,
        payload,
        label: title || 'Knowledge item',
      });
      if (result.queued) {
        const nowIso = new Date().toISOString();
        const updated: KnowledgeItem[] = editingId
          ? items.map((it) => (it.id === editingId ? { ...it, ...payload, updatedAt: nowIso } : it))
          : [
              {
                id: `local-${Date.now()}`,
                ...payload,
                fileMimeType: '',
                fileSizeBytes: 0,
                isPinned: false,
                updatedAt: nowIso,
              },
              ...items,
            ];
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'knowledge', { items: updated });
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Knowledge item updated' : 'Saved to Knowledge Vault');
        await load();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save knowledge item.';
      setError(msg);
      toast.error(msg);
    }
  };

  const togglePin = async (item: KnowledgeItem) => {
    const nextPinned = !item.isPinned;
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'knowledge',
        method: 'PATCH',
        url: `/api/v1/knowledge/${item.id}`,
        entityId: item.id,
        payload: { isPinned: nextPinned },
        label: `${nextPinned ? 'Pin' : 'Unpin'} ${item.title}`,
      });
      if (result.queued) {
        const updated = items.map((it) => (it.id === item.id ? { ...it, isPinned: nextPinned } : it));
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'knowledge', { items: updated });
        toast.info('Pin updated offline — will sync when online');
      } else {
        toast.success(nextPinned ? 'Pinned note' : 'Unpinned note');
        await load();
      }
    } catch {
      toast.error('Could not update pin');
    }
  };

  const remove = async (id: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'knowledge',
        method: 'DELETE',
        url: `/api/v1/knowledge/${id}`,
        entityId: id,
        label: `Delete ${existing?.title || 'item'}`,
      });
      if (result.queued) {
        const updated = items.filter((it) => it.id !== id);
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'knowledge', { items: updated });
        toast.info('Deletion queued offline — will sync when online');
      } else {
        toast.success('Removed from Knowledge Vault');
        await load();
      }
    } catch {
      toast.error('Could not delete item');
    }
  };

  const filtered = query.trim()
    ? items.filter((i) =>
        `${i.title} ${i.content} ${i.tags.join(' ')} ${i.itemType}`.toLowerCase().includes(query.toLowerCase()),
      )
    : items;

  return (
    <div>
      <PageHeader
        title="Knowledge Vault"
        subtitle="Store searchable technical notes, cheat sheets, PDF references, articles, and tagged career resources."
        action={
          <PrimaryButton onClick={openCreate}>
            <Plus className="w-4 h-4" /> Add Item
          </PrimaryButton>
        }
      />

      <div className="relative mb-5 max-w-md">
        <Search className="w-4 h-4 text-[#6E7A70] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          className={`${inputClass} pl-10`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search notes, PDFs, tags..."
        />
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {loading ? (
        <SkeletonRows />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Vault}
          title="Knowledge vault is empty"
          description="Save study notes, reference URLs, PDF metadata, and tags to build a searchable personal archive."
          actionLabel="Add First Note"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <SurfaceCard key={item.id} className="p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold">{item.title}</h3>
                    <div className="mt-1 text-xs text-[#6E7A70]">
                      {item.itemType} · Updated {formatShortDate(item.updatedAt)}
                      {item.isPinned ? ' · Pinned' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={() => togglePin(item)}
                      aria-label="Toggle pin"
                      className={`p-2 rounded-lg cursor-pointer ${item.isPinned ? 'text-[#B9FF62]' : 'text-[#7A857C] hover:text-[#101411] dark:hover:text-white'}`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => openEdit(item)}
                      aria-label="Edit item"
                      className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => remove(item.id)} aria-label="Delete item" className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {item.content && <p className="mt-3 text-sm text-[#4F5B51] dark:text-[#B4BEB6] whitespace-pre-wrap line-clamp-4">{item.content}</p>}
              </div>
              <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[#6E7A70] truncate">
                    {item.tags.length ? item.tags.join(' · ') : item.fileName || 'No tags'}
                  </span>
                  {item.sourceUrl && (
                    <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#3E6E00] dark:text-[#B9FF62] shrink-0">
                      Open <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <FileAttachments entityType="knowledge" entityId={item.id} title="Attached PDFs & Files" compact />
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Knowledge Item' : 'Add Knowledge Item'} wide>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Field label="Title">
                <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required />
              </Field>
            </div>
            <Field label="Type">
              <select className={inputClass} value={itemType} onChange={(e) => setItemType(e.target.value)}>
                {['Note', 'PDF Reference', 'Article', 'Video', 'Book', 'Template', 'Cheat Sheet'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Notes / Content">
            <textarea className={`${textareaClass} min-h-[140px]`} value={content} onChange={(e) => setContent(e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Source URL (optional)">
              <input type="url" className={inputClass} value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://..." />
            </Field>
            <Field label="Attachment / PDF Reference Name">
              <input className={inputClass} value={fileName} onChange={(e) => setFileName(e.target.value)} placeholder="system-design-notes.pdf" />
            </Field>
          </div>
          <Field label="Tags (comma-separated)">
            <input className={inputClass} value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="sql, architecture, interview" />
          </Field>
          {editingId && (
            <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
              <FileAttachments entityType="knowledge" entityId={editingId} title="Attached PDFs & Files" />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save to Vault'}</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
