import React, { useEffect, useState } from 'react';
import { FolderKanban, Pencil, Plus, Trash2, ExternalLink, CheckCircle2, Circle } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import { FileAttachments } from '../components/FileAttachments.tsx';
import type { Project, Skill } from '../types/career.ts';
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

export function ProjectsPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { toast } = useToast();
  const [items, setItems] = useState<Project[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Project | null>(null);

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('Active');
  const [techInput, setTechInput] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [testingNotes, setTestingNotes] = useState('');
  const [challenges, setChallenges] = useState('');
  const [outcomes, setOutcomes] = useState('');
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);

  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [updateTitle, setUpdateTitle] = useState('');
  const [updateBody, setUpdateBody] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [pRes, sRes] = await Promise.all([
        authFetch('/api/v1/projects'),
        authFetch('/api/v1/skills'),
      ]);
      if (!pRes.ok) throw new Error('Failed to load projects.');
      const pData = await pRes.json();
      setItems(pData.items ?? []);
      if (sRes.ok) {
        const sData = await sRes.json();
        setSkills(sData.items ?? []);
      }
      if (selected) {
        const refreshed = (pData.items ?? []).find((p: Project) => p.id === selected.id) ?? null;
        setSelected(refreshed);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load projects.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setSummary('');
    setDescription('');
    setStatus('Active');
    setTechInput('');
    setGithubUrl('');
    setLiveUrl('');
    setTestingNotes('');
    setChallenges('');
    setOutcomes('');
    setSelectedSkillIds([]);
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (p: Project) => {
    setEditingId(p.id);
    setTitle(p.title);
    setSummary(p.summary || '');
    setDescription(p.description || '');
    setStatus(p.status || 'Active');
    setTechInput((p.technologies || []).join(', '));
    setGithubUrl(p.githubUrl || '');
    setLiveUrl(p.liveUrl || '');
    setTestingNotes(p.testingNotes || '');
    setChallenges(p.challenges || '');
    setOutcomes(p.outcomes || '');
    setSelectedSkillIds(p.skillIds || []);
    setOpenAdd(true);
  };

  const saveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const technologies = techInput.split(',').map((t) => t.trim()).filter(Boolean);
    const url = editingId ? `/api/v1/projects/${editingId}` : '/api/v1/projects';
    const method = editingId ? 'PATCH' : 'POST';
    const res = await authFetch(url, {
      method,
      body: JSON.stringify({
        title,
        summary,
        description,
        status,
        technologies,
        githubUrl,
        liveUrl,
        testingNotes,
        challenges,
        outcomes,
        skillIds: selectedSkillIds,
      }),
    });
    if (!res.ok) {
      setError('Could not save project. Verify URLs start with https://.');
      toast.error('Could not save project');
      return;
    }
    toast.success(editingId ? 'Project updated' : 'Project created');
    resetForm();
    setOpenAdd(false);
    await load();
    onDataChanged();
  };

  const deleteProject = async (id: string) => {
    const res = await authFetch(`/api/v1/projects/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      toast.error('Could not delete project');
      return;
    }
    toast.success('Project removed');
    setSelected(null);
    await load();
    onDataChanged();
  };

  const addMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !milestoneTitle.trim()) return;
    await authFetch(`/api/v1/projects/${selected.id}/milestones`, {
      method: 'POST',
      body: JSON.stringify({ title: milestoneTitle.trim() }),
    });
    toast.success('Milestone added');
    setMilestoneTitle('');
    await load();
  };

  const toggleMilestone = async (projectId: string, milestoneId: string, isCompleted: boolean) => {
    await authFetch(`/api/v1/projects/${projectId}/milestones/${milestoneId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isCompleted }),
    });
    await load();
  };

  const addUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !updateTitle.trim()) return;
    await authFetch(`/api/v1/projects/${selected.id}/updates`, {
      method: 'POST',
      body: JSON.stringify({ updateDate: todayIso(), title: updateTitle.trim(), body: updateBody.trim(), updateType: 'Progress' }),
    });
    toast.success('Project update posted');
    setUpdateTitle('');
    setUpdateBody('');
    await load();
    onDataChanged();
  };

  return (
    <div>
      <PageHeader
        title="Project Portfolio"
        subtitle="Document real engineering builds with tech stack, deployments, milestones, testing notes, and updates."
        action={
          <PrimaryButton onClick={openCreate}>
            <Plus className="w-4 h-4" /> New Project
          </PrimaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {loading ? (
        <SkeletonRows />
      ) : items.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects documented yet"
          description="Record your software, research, or academic projects with GitHub links, milestones, challenges, and outcomes."
          actionLabel="Create First Project"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((p) => {
            const doneMs = p.milestones.filter((m) => m.isCompleted).length;
            return (
              <SurfaceCard key={p.id} className="p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold truncate">{p.title}</h3>
                      <div className="mt-1 text-xs text-[#6E7A70]">
                        {p.status}
                        {p.milestones.length > 0 ? ` · ${doneMs}/${p.milestones.length} milestones` : ''}
                        {p.updates.length > 0 ? ` · ${p.updates.length} updates` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={() => openEdit(p)}
                        aria-label="Edit project"
                        className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => deleteProject(p.id)}
                        aria-label="Delete project"
                        className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {(p.summary || p.description) && (
                    <p className="mt-3 text-sm text-[#4F5B51] dark:text-[#B0B9B1] line-clamp-2">
                      {p.summary || p.description}
                    </p>
                  )}
                  {p.technologies.length > 0 && (
                    <div className="mt-3 text-xs font-mono text-[#5E6A60] dark:text-[#98A49A]">
                      {p.technologies.join(' · ')}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
                  <div className="flex items-center gap-3 text-xs">
                    {p.githubUrl && (
                      <a href={p.githubUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline text-[#3E6E00] dark:text-[#B9FF62]">
                        GitHub <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {p.liveUrl && (
                      <a href={p.liveUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline text-[#FF7A3D]">
                        Live <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <button
                    onClick={() => setSelected(p)}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#EEF2ED] dark:bg-[#1E241F] hover:bg-[#B9FF62] hover:text-[#0B0D0C] transition cursor-pointer"
                  >
                    Manage Details
                  </button>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Project' : 'Create Project'} wide>
        <form onSubmit={saveProject} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Field label="Project Title">
                <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Distributed Task Queue" />
              </Field>
            </div>
            <Field label="Status">
              <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
                {['Idea', 'Active', 'Testing', 'Completed', 'Archived'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Short Summary">
            <input className={inputClass} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="One-line description for portfolio lists" />
          </Field>
          <Field label="Detailed Description">
            <textarea className={textareaClass} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label="Technologies (comma-separated)">
            <input className={inputClass} value={techInput} onChange={(e) => setTechInput(e.target.value)} placeholder="TypeScript, React, PostgreSQL, Express" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="GitHub URL">
              <input type="url" className={inputClass} value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/..." />
            </Field>
            <Field label="Live Deployment URL">
              <input type="url" className={inputClass} value={liveUrl} onChange={(e) => setLiveUrl(e.target.value)} placeholder="https://..." />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Testing Notes">
              <textarea className={textareaClass} value={testingNotes} onChange={(e) => setTestingNotes(e.target.value)} />
            </Field>
            <Field label="Challenges">
              <textarea className={textareaClass} value={challenges} onChange={(e) => setChallenges(e.target.value)} />
            </Field>
          </div>
          <Field label="Verified Outcomes">
            <textarea className={textareaClass} value={outcomes} onChange={(e) => setOutcomes(e.target.value)} />
          </Field>
          {skills.length > 0 && (
            <Field label="Link Skills">
              <div className="flex flex-wrap gap-1.5">
                {skills.map((sk) => {
                  const active = selectedSkillIds.includes(sk.id);
                  return (
                    <button
                      type="button"
                      key={sk.id}
                      onClick={() =>
                        setSelectedSkillIds((prev) =>
                          prev.includes(sk.id) ? prev.filter((x) => x !== sk.id) : [...prev, sk.id],
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                        active ? 'bg-[#B9FF62] text-[#0B0D0C]' : 'bg-[#EEF2ED] dark:bg-[#1E241F]'
                      }`}
                    >
                      {sk.name}
                    </button>
                  );
                })}
              </div>
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Project'}</PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.title ?? 'Project'} subtitle={selected?.status} wide>
        {selected && (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-semibold mb-2">Milestones</h3>
              <div className="space-y-2 mb-3">
                {selected.milestones.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => toggleMilestone(selected.id, m.id, !m.isCompleted)}
                    className="w-full flex items-center gap-2.5 text-left text-sm py-1.5 hover:opacity-80 cursor-pointer"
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
              <form onSubmit={addMilestone} className="flex gap-2">
                <input className={inputClass} value={milestoneTitle} onChange={(e) => setMilestoneTitle(e.target.value)} placeholder="Add milestone..." />
                <PrimaryButton type="submit">Add</PrimaryButton>
              </form>
            </div>

            <div className="pt-4 border-t border-[#EAEEE9] dark:border-[#202621]">
              <h3 className="text-sm font-semibold mb-2">Progress Updates</h3>
              <form onSubmit={addUpdate} className="space-y-2 mb-4">
                <input className={inputClass} value={updateTitle} onChange={(e) => setUpdateTitle(e.target.value)} placeholder="Update headline" />
                <textarea className={textareaClass} value={updateBody} onChange={(e) => setUpdateBody(e.target.value)} placeholder="What changed, broke, or shipped?" />
                <PrimaryButton type="submit">Post Update</PrimaryButton>
              </form>
              <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                {selected.updates.map((u) => (
                  <div key={u.id} className="py-2.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{u.title}</span>
                      <span className="font-mono text-xs text-[#6E7A70]">{formatShortDate(u.updateDate)}</span>
                    </div>
                    {u.body && <p className="text-xs text-[#6E7A70] mt-1">{u.body}</p>}
                  </div>
                ))}
              </div>
            </div>
            <div className="pt-4 border-t border-[#EAEEE9] dark:border-[#202621]">
              <FileAttachments entityType="project" entityId={selected.id} title="Project Screenshots, Specs & PDFs" />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
