import React, { useEffect, useState } from 'react';
import { FileText, Pencil, Plus, Sparkles, Trash2, Download, Printer } from 'lucide-react';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { saveAs } from 'file-saver';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import type { ResumeVersion } from '../types/career.ts';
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

export function ResumesPage() {
  const { profile, user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [items, setItems] = useState<ResumeVersion[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [autofilling, setAutofilling] = useState(false);
  const [preview, setPreview] = useState<ResumeVersion | null>(null);

  const [versionLabel, setVersionLabel] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [summary, setSummary] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [projectsText, setProjectsText] = useState('');
  const [educationText, setEducationText] = useState('');
  const [achievementsText, setAchievementsText] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchWithOfflineCache<{ items: ResumeVersion[] }>(
        userId,
        'resumes',
        '/api/v1/resumes',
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
    setVersionLabel('');
    setTargetRole('');
    setSummary('');
    setSkillsText('');
    setProjectsText('');
    setEducationText('');
    setAchievementsText('');
    setIsPrimary(true);
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (r: ResumeVersion) => {
    setEditingId(r.id);
    setVersionLabel(r.versionLabel);
    setTargetRole(r.targetRole || '');
    setSummary(r.summary || '');
    setSkillsText(r.sectionsJson.skillsText || '');
    setProjectsText(r.sectionsJson.projectsText || '');
    setEducationText(r.sectionsJson.educationText || '');
    setAchievementsText(r.sectionsJson.achievementsText || '');
    setIsPrimary(Boolean(r.isPrimary));
    setOpenAdd(true);
  };

  const handleAutofill = async () => {
    if (!navigator.onLine) {
      toast.error('Connect to the internet to auto-fill from CareerOS records.');
      return;
    }
    setAutofilling(true);
    try {
      const res = await authFetch('/api/v1/resumes/autofill');
      if (!res.ok) throw new Error('Could not load saved CareerOS data.');
      const data = await res.json();
      if (data.targetRole && !targetRole) setTargetRole(data.targetRole);
      if (data.summary) setSummary(data.summary);
      if (data.sectionsJson?.skillsText) setSkillsText(data.sectionsJson.skillsText);
      if (data.sectionsJson?.projectsText) setProjectsText(data.sectionsJson.projectsText);
      if (data.sectionsJson?.educationText) setEducationText(data.sectionsJson.educationText);
      if (data.sectionsJson?.achievementsText) setAchievementsText(data.sectionsJson.achievementsText);
      toast.success('Populated from your saved CareerOS records');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Auto-fill failed');
    } finally {
      setAutofilling(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      versionLabel,
      targetRole,
      summary,
      isPrimary,
      sectionsJson: { skillsText, projectsText, educationText, achievementsText },
    };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'resume',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/resumes/${editingId}` : '/api/v1/resumes',
        entityId: editingId,
        payload,
        label: versionLabel || 'Resume version',
      });
      if (result.queued) {
        const nowIso = new Date().toISOString();
        const updated = editingId
          ? items.map((it) => (it.id === editingId ? { ...it, ...payload, updatedAt: nowIso } : it))
          : [{ id: `local-${Date.now()}`, ...payload, updatedAt: nowIso }, ...items];
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'resumes', { items: updated });
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Resume version updated' : 'Resume version created');
        await load();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save resume version.';
      setError(msg);
      toast.error(msg);
    }
  };

  const remove = async (id: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'resume',
        method: 'DELETE',
        url: `/api/v1/resumes/${id}`,
        entityId: id,
        label: `Delete ${existing?.versionLabel || 'resume'}`,
      });
      if (result.queued) {
        const updated = items.filter((it) => it.id !== id);
        setItems(updated);
        if (preview?.id === id) setPreview(null);
        if (userId) await cacheSnapshot(userId, 'resumes', { items: updated });
        toast.info('Deletion queued offline — will sync when online');
      } else {
        toast.success('Resume version removed');
        if (preview?.id === id) setPreview(null);
        await load();
      }
    } catch {
      toast.error('Could not delete resume version');
    }
  };

  const exportDocx = async (r: ResumeVersion) => {
    const ownerName = profile?.fullName || user?.displayName || 'CareerOS User';
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: ownerName, heading: HeadingLevel.TITLE }),
            new Paragraph({
              children: [
                new TextRun({ text: `${r.targetRole || profile?.targetRole || ''} · ${user?.email || ''}`, color: '555555' }),
              ],
            }),
            new Paragraph({ text: 'Summary', heading: HeadingLevel.HEADING_1, spacing: { before: 240 } }),
            new Paragraph({ text: r.summary || '' }),
            ...(r.sectionsJson.skillsText
              ? [new Paragraph({ text: 'Skills', heading: HeadingLevel.HEADING_1, spacing: { before: 200 } }), new Paragraph({ text: r.sectionsJson.skillsText })]
              : []),
            ...(r.sectionsJson.projectsText
              ? [new Paragraph({ text: 'Projects', heading: HeadingLevel.HEADING_1, spacing: { before: 200 } }), new Paragraph({ text: r.sectionsJson.projectsText })]
              : []),
            ...(r.sectionsJson.educationText
              ? [new Paragraph({ text: 'Education', heading: HeadingLevel.HEADING_1, spacing: { before: 200 } }), new Paragraph({ text: r.sectionsJson.educationText })]
              : []),
            ...(r.sectionsJson.achievementsText
              ? [new Paragraph({ text: 'Achievements', heading: HeadingLevel.HEADING_1, spacing: { before: 200 } }), new Paragraph({ text: r.sectionsJson.achievementsText })]
              : []),
          ],
        },
      ],
    });
    const blob = await Packer.toBlob(doc);
    saveAs(blob, `${r.versionLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.docx`);
  };

  return (
    <div>
      <PageHeader
        title="Resume & Document Manager"
        subtitle="Maintain versioned resumes tailored by target role with instant DOCX and printable PDF export."
        action={
          <PrimaryButton onClick={openCreate}>
            <Plus className="w-4 h-4" /> New Version
          </PrimaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      {loading ? (
        <SkeletonRows />
      ) : items.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No resume versions created yet"
          description="Store role-specific versions of your resume and export clean DOCX or printable PDF documents."
          actionLabel="Create First Resume Version"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((r) => (
            <SurfaceCard key={r.id} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold">{r.versionLabel}</h3>
                    <div className="mt-1 text-xs text-[#6E7A70]">
                      {r.targetRole || 'General'} · Updated {formatShortDate(r.updatedAt)}
                      {r.isPrimary ? ' · Primary' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={() => openEdit(r)}
                      aria-label="Edit resume"
                      className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => remove(r.id)} aria-label="Delete resume" className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {r.summary && <p className="mt-3 text-sm text-[#4F5B51] dark:text-[#B4BEB6] line-clamp-3">{r.summary}</p>}
              </div>
              <div className="flex flex-wrap gap-2 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
                <SecondaryButton className="min-h-[38px] text-xs" onClick={() => exportDocx(r)}>
                  <Download className="w-3.5 h-3.5" /> Export DOCX
                </SecondaryButton>
                <SecondaryButton className="min-h-[38px] text-xs" onClick={() => setPreview(r)}>
                  <Printer className="w-3.5 h-3.5" /> Preview / PDF
                </SecondaryButton>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Resume Version' : 'Create Resume Version'} wide>
        <form onSubmit={save} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3">
            <span className="text-xs text-[#556157] dark:text-[#A4AEA6]">
              Pull your real profile, skills, projects, education, and achievements into this draft.
            </span>
            <SecondaryButton type="button" onClick={handleAutofill} disabled={autofilling} className="min-h-[36px] text-xs">
              <Sparkles className="w-3.5 h-3.5 text-[#3E6E00] dark:text-[#B9FF62]" />
              <span>{autofilling ? 'Populating…' : 'Auto-fill from CareerOS'}</span>
            </SecondaryButton>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Version Label">
              <input className={inputClass} value={versionLabel} onChange={(e) => setVersionLabel(e.target.value)} required placeholder="v1 — Backend Engineer" />
            </Field>
            <Field label="Target Role">
              <input className={inputClass} value={targetRole} onChange={(e) => setTargetRole(e.target.value)} placeholder="Backend Software Engineer" />
            </Field>
          </div>
          <Field label="Professional Summary">
            <textarea className={textareaClass} value={summary} onChange={(e) => setSummary(e.target.value)} />
          </Field>
          <Field label="Skills">
            <textarea className={textareaClass} value={skillsText} onChange={(e) => setSkillsText(e.target.value)} />
          </Field>
          <Field label="Projects">
            <textarea className={textareaClass} value={projectsText} onChange={(e) => setProjectsText(e.target.value)} />
          </Field>
          <Field label="Education">
            <textarea className={textareaClass} value={educationText} onChange={(e) => setEducationText(e.target.value)} />
          </Field>
          <Field label="Achievements & Certifications">
            <textarea className={textareaClass} value={achievementsText} onChange={(e) => setAchievementsText(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} className="accent-[#B9FF62]" />
            <span>Set as primary resume version</span>
          </label>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Version'}</PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview?.versionLabel ?? 'Preview'} wide>
        {preview && (
          <div className="space-y-4">
            <div className="print-area p-6 rounded-xl bg-white text-black border border-neutral-200 space-y-4">
              <div>
                <h2 className="text-2xl font-bold">{profile?.fullName || user?.displayName || 'Your Name'}</h2>
                <p className="text-sm text-neutral-600">{preview.targetRole} · {user?.email}</p>
              </div>
              {preview.summary && <div><h3 className="text-xs font-bold uppercase tracking-wide border-b pb-1">Summary</h3><p className="mt-1.5 text-sm whitespace-pre-wrap">{preview.summary}</p></div>}
              {preview.sectionsJson.skillsText && <div><h3 className="text-xs font-bold uppercase tracking-wide border-b pb-1">Skills</h3><p className="mt-1.5 text-sm whitespace-pre-wrap">{preview.sectionsJson.skillsText}</p></div>}
              {preview.sectionsJson.projectsText && <div><h3 className="text-xs font-bold uppercase tracking-wide border-b pb-1">Projects</h3><p className="mt-1.5 text-sm whitespace-pre-wrap">{preview.sectionsJson.projectsText}</p></div>}
              {preview.sectionsJson.educationText && <div><h3 className="text-xs font-bold uppercase tracking-wide border-b pb-1">Education</h3><p className="mt-1.5 text-sm whitespace-pre-wrap">{preview.sectionsJson.educationText}</p></div>}
              {preview.sectionsJson.achievementsText && <div><h3 className="text-xs font-bold uppercase tracking-wide border-b pb-1">Achievements</h3><p className="mt-1.5 text-sm whitespace-pre-wrap">{preview.sectionsJson.achievementsText}</p></div>}
            </div>
            <div className="flex justify-end gap-2 no-print">
              <SecondaryButton onClick={() => exportDocx(preview)}>Download DOCX</SecondaryButton>
              <PrimaryButton onClick={() => window.print()}>Print / Save PDF</PrimaryButton>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
