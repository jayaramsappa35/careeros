import React, { useEffect, useState } from 'react';
import { Users, Pencil, Plus, Trash2, MessageCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import type { Contact } from '../types/career.ts';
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

export function NetworkingPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [items, setItems] = useState<Contact[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [outreachContact, setOutreachContact] = useState<Contact | null>(null);

  const [fullName, setFullName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [organization, setOrganization] = useState('');
  const [relationship, setRelationship] = useState('Mentor');
  const [email, setEmail] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');

  const [oDate, setODate] = useState(todayIso());
  const [oChannel, setOChannel] = useState('LinkedIn');
  const [oSubject, setOSubject] = useState('');
  const [oStatus, setOStatus] = useState('Sent');
  const [oNext, setONext] = useState('');
  const [oSummary, setOSummary] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchWithOfflineCache<{ items: Contact[] }>(
        userId,
        'contacts',
        '/api/v1/contacts',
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
    setFullName('');
    setRoleTitle('');
    setOrganization('');
    setRelationship('Mentor');
    setEmail('');
    setLinkedinUrl('');
    setFollowUpDate('');
    setNotes('');
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (c: Contact) => {
    setEditingId(c.id);
    setFullName(c.fullName);
    setRoleTitle(c.roleTitle || '');
    setOrganization(c.organization || '');
    setRelationship(c.relationship || 'Mentor');
    setEmail(c.email || '');
    setLinkedinUrl(c.linkedinUrl || '');
    setFollowUpDate(c.followUpDate || '');
    setNotes(c.notes || '');
    setOpenAdd(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { fullName, roleTitle, organization, relationship, email, linkedinUrl, followUpDate, notes };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'contact',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/contacts/${editingId}` : '/api/v1/contacts',
        entityId: editingId,
        payload,
        label: fullName || 'Contact',
      });
      if (result.queued) {
        const updated: Contact[] = editingId
          ? items.map((it) => (it.id === editingId ? { ...it, ...payload } : it))
          : [{ id: `local-${Date.now()}`, ...payload, metContext: '', outreach: [] }, ...items];
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'contacts', { items: updated });
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Contact updated' : 'Contact added');
        await load();
        onDataChanged();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save contact.';
      setError(msg);
      toast.error(msg);
    }
  };

  const logOutreach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outreachContact) return;
    if (!navigator.onLine) {
      toast.error('Connect to the internet to log outreach messages.');
      return;
    }
    const res = await authFetch(`/api/v1/contacts/${outreachContact.id}/outreach`, {
      method: 'POST',
      body: JSON.stringify({
        outreachDate: oDate,
        channel: oChannel,
        subject: oSubject,
        responseStatus: oStatus,
        nextActionDate: oNext,
        summary: oSummary,
      }),
    });
    if (!res.ok) {
      setError('Could not log outreach.');
      toast.error('Could not log outreach');
      return;
    }
    toast.success('Outreach logged');
    setOSubject('');
    setOSummary('');
    setONext('');
    setOutreachContact(null);
    await load();
    onDataChanged();
  };

  const remove = async (id: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'contact',
        method: 'DELETE',
        url: `/api/v1/contacts/${id}`,
        entityId: id,
        label: `Delete ${existing?.fullName || 'contact'}`,
      });
      if (result.queued) {
        const updated = items.filter((it) => it.id !== id);
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'contacts', { items: updated });
        toast.info('Deletion queued offline — will sync when online');
      } else {
        toast.success('Contact removed');
        await load();
        onDataChanged();
      }
    } catch {
      toast.error('Could not delete contact');
    }
  };

  return (
    <div>
      <PageHeader
        title="Networking Manager"
        subtitle="Organize mentors, alumni, recruiters, outreach logs, and follow-up dates."
        action={
          <PrimaryButton onClick={openCreate}>
            <Plus className="w-4 h-4" /> Add Contact
          </PrimaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {loading ? (
        <SkeletonRows />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No contacts added yet"
          description="Keep track of mentors, recruiters, and peers along with your outreach notes and scheduled follow-ups."
          actionLabel="Add First Contact"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((c) => (
            <SurfaceCard key={c.id} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold">{c.fullName}</h3>
                    <div className="mt-0.5 text-xs text-[#6E7A70]">
                      {c.relationship}
                      {c.roleTitle ? ` · ${c.roleTitle}` : ''}
                      {c.organization ? ` @ ${c.organization}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={() => openEdit(c)}
                      aria-label="Edit contact"
                      className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => remove(c.id)} aria-label="Delete contact" className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {c.followUpDate && (
                  <div className="mt-2 text-xs text-[#FF7A3D]">Follow-up: {formatShortDate(c.followUpDate)}</div>
                )}
                {c.notes && <p className="mt-2 text-sm text-[#4F5B51] dark:text-[#B4BEB6]">{c.notes}</p>}
                {c.outreach.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-[#EAEEE9] dark:border-[#202621] space-y-1.5">
                    {c.outreach.slice(0, 2).map((o) => (
                      <div key={o.id} className="text-xs text-[#647066] dark:text-[#98A49A]">
                        {formatShortDate(o.outreachDate)} · {o.channel} · {o.subject} ({o.responseStatus})
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="pt-2 border-t border-[#EAEEE9] dark:border-[#202621]">
                <SecondaryButton className="w-full min-h-[38px] text-xs" onClick={() => setOutreachContact(c)}>
                  <MessageCircle className="w-3.5 h-3.5" /> Log Outreach
                </SecondaryButton>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Contact' : 'Add Contact'}>
        <form onSubmit={save} className="space-y-4">
          <Field label="Full Name">
            <input className={inputClass} value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role">
              <input className={inputClass} value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} />
            </Field>
            <Field label="Organization">
              <input className={inputClass} value={organization} onChange={(e) => setOrganization(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Relationship">
              <select className={inputClass} value={relationship} onChange={(e) => setRelationship(e.target.value)}>
                {['Mentor', 'Peer', 'Recruiter', 'Alumni', 'Collaborator', 'Industry Lead'].map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </Field>
            <Field label="Follow-up Date">
              <input type="date" className={inputClass} value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Email">
              <input type="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="LinkedIn URL">
              <input type="url" className={inputClass} value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/in/..." />
            </Field>
          </div>
          <Field label="Notes">
            <textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Contact'}</PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal open={!!outreachContact} onClose={() => setOutreachContact(null)} title={`Log Outreach — ${outreachContact?.fullName ?? ''}`}>
        <form onSubmit={logOutreach} className="space-y-4">
          <Field label="Subject / Topic">
            <input className={inputClass} value={oSubject} onChange={(e) => setOSubject(e.target.value)} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date">
              <input type="date" className={inputClass} value={oDate} onChange={(e) => setODate(e.target.value)} />
            </Field>
            <Field label="Channel">
              <select className={inputClass} value={oChannel} onChange={(e) => setOChannel(e.target.value)}>
                {['LinkedIn', 'Email', 'Call', 'In-Person', 'Message'].map((ch) => <option key={ch} value={ch}>{ch}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Status">
              <select className={inputClass} value={oStatus} onChange={(e) => setOStatus(e.target.value)}>
                {['Sent', 'Replied', 'Scheduled', 'Follow-Up Needed', 'Closed'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Next Follow-Up">
              <input type="date" className={inputClass} value={oNext} onChange={(e) => setONext(e.target.value)} />
            </Field>
          </div>
          <Field label="Summary">
            <textarea className={textareaClass} value={oSummary} onChange={(e) => setOSummary(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setOutreachContact(null)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Save Outreach</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
