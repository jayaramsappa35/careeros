import React, { useEffect, useState } from 'react';
import { Cpu, Pencil, Plus, Trash2, ClipboardCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import { FileAttachments } from '../components/FileAttachments.tsx';
import type { Skill } from '../types/career.ts';
import type { PersonalGoalsState } from '../types/personalGoals.ts';
import { handleLocalPersonalGoalsRequest } from '../lib/localPersonalGoalsApi.ts';
import {
  computeProficiencySummary,
  matchDomainsForSkill,
  stageBadgeClass,
} from '../lib/proficiencyAnalytics.ts';
import { SkillProficiencyPanel } from '../components/analytics/SkillProficiencyPanel.tsx';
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

const STAGES = ['Awareness', 'Foundations', 'Intermediate', 'Proficient', 'Advanced', 'Expert'] as const;

export function SkillsPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [items, setItems] = useState<Skill[]>([]);
  const [pgState, setPgState] = useState<PersonalGoalsState | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [assessSkill, setAssessSkill] = useState<Skill | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Technical');
  const [stage, setStage] = useState('Foundations');
  const [targetStage, setTargetStage] = useState('Proficient');
  const [summary, setSummary] = useState('');

  const [aDate, setADate] = useState(todayIso());
  const [aStage, setAStage] = useState('Intermediate');
  const [aScore, setAScore] = useState('70');
  const [aType, setAType] = useState('Project');
  const [aNotes, setANotes] = useState('');
  const [aEvidence, setAEvidence] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchWithOfflineCache<{ items: Skill[] }>(userId, 'skills', '/api/v1/skills');
      setItems(res.data.items ?? []);
      setFromCache(res.fromCache);
      setCachedAt(res.cachedAt);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load skills.');
    } finally {
      setLoading(false);
    }
  };

  const loadRoadmapState = async () => {
    try {
      const res = await authFetch('/api/v1/personal-goals/state');
      if (res.ok && res.headers.get('x-careeros-source') !== 'local-db') {
        setPgState((await res.json()) as PersonalGoalsState);
        return;
      }
    } catch {
      // fallback to local DB
    }
    try {
      if (!userId) return;
      const local = await handleLocalPersonalGoalsRequest(userId, 'GET', '/api/v1/personal-goals/state', {});
      if (local?.ok) setPgState((await local.json()) as PersonalGoalsState);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
    loadRoadmapState();
    const onGoalsUpdated = () => {
      loadRoadmapState();
    };
    window.addEventListener('careeros-goals-updated', onGoalsUpdated);
    return () => window.removeEventListener('careeros-goals-updated', onGoalsUpdated);
  }, [userId]);

  const proficiencySummary = computeProficiencySummary(pgState);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCategory('Technical');
    setStage('Foundations');
    setTargetStage('Proficient');
    setSummary('');
  };

  const openCreate = () => {
    resetForm();
    setOpenAdd(true);
  };

  const openEdit = (sk: Skill) => {
    setEditingId(sk.id);
    setName(sk.name);
    setCategory(sk.category || 'Technical');
    setStage(sk.stage);
    setTargetStage(sk.targetStage || 'Proficient');
    setSummary(sk.summary || '');
    setOpenAdd(true);
  };

  const saveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { name, category, stage, targetStage, summary };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'skill',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/skills/${editingId}` : '/api/v1/skills',
        entityId: editingId,
        payload,
        label: name || 'Skill',
      });
      if (result.queued) {
        const typedStage = stage as Skill['stage'];
        const updated: Skill[] = editingId
          ? items.map((it) => (it.id === editingId ? { ...it, ...payload, stage: typedStage } : it))
          : [
              {
                id: `local-${Date.now()}`,
                name,
                category,
                stage: typedStage,
                targetStage,
                summary,
                yearsPractice: 0,
                lastPracticedAt: '',
                assessments: [],
                linkedProjects: [],
                linkedLearningCount: 0,
              },
              ...items,
            ];
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'skills', { items: updated });
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Skill updated' : 'Skill added');
        await load();
        onDataChanged();
      }
      resetForm();
      setOpenAdd(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save skill.';
      setError(msg);
      toast.error(msg);
    }
  };

  const submitAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assessSkill) return;
    const res = await authFetch(`/api/v1/skills/${assessSkill.id}/assessments`, {
      method: 'POST',
      body: JSON.stringify({
        assessedDate: aDate,
        stage: aStage,
        score: Number(aScore) || 0,
        assessorType: aType,
        notes: aNotes,
        evidenceUrl: aEvidence,
      }),
    });
    if (!res.ok) {
      setError('Could not save assessment.');
      toast.error('Could not save assessment');
      return;
    }
    toast.success('Assessment recorded');
    setANotes('');
    setAEvidence('');
    setAssessSkill(null);
    await load();
    onDataChanged();
  };

  const deleteSkill = async (id: string) => {
    const existing = items.find((it) => it.id === id);
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'skill',
        method: 'DELETE',
        url: `/api/v1/skills/${id}`,
        entityId: id,
        label: `Delete ${existing?.name || 'skill'}`,
      });
      if (result.queued) {
        const updated = items.filter((it) => it.id !== id);
        setItems(updated);
        if (userId) await cacheSnapshot(userId, 'skills', { items: updated });
        toast.info('Deletion queued offline — will sync when online');
      } else {
        toast.success('Skill removed');
        await load();
        onDataChanged();
      }
    } catch {
      toast.error('Could not delete skill');
    }
  };

  return (
    <div>
      <PageHeader
        title="Skills Intelligence"
        subtitle="Track competency stages backed by assessments, evidence links, and real project usage."
        action={
          <PrimaryButton onClick={openCreate}>
            <Plus className="w-4 h-4" /> Add Skill
          </PrimaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      <div className="mb-6">
        <SkillProficiencyPanel
          externalState={pgState}
          onExternalStateChange={setPgState}
          allowInteractiveCheckboxes
          onProgressChanged={onDataChanged}
        />
      </div>

      {loading ? (
        <SkeletonRows />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Cpu}
          title="No custom tracked skills recorded yet"
          description="Add technical, analytical, or communication skills to record assessments alongside your live roadmap proficiency above."
          actionLabel="Add First Skill"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((sk) => {
            const stageIdx = Math.max(1, STAGES.indexOf(sk.stage) + 1);
            const pct = Math.round((stageIdx / STAGES.length) * 100);
            const matchedDomains = matchDomainsForSkill(sk.name, sk.category, proficiencySummary.domains);
            return (
              <SurfaceCard key={sk.id} className="p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold">{sk.name}</h3>
                      <div className="mt-1 text-xs text-[#6E7A70]">
                        {sk.category} · {sk.stage} → {sk.targetStage}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={() => openEdit(sk)}
                        aria-label="Edit skill"
                        className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => deleteSkill(sk.id)}
                        aria-label="Delete skill"
                        className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 h-1.5 w-full rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                    <div className="h-full rounded-full bg-[#B9FF62]" style={{ width: `${pct}%` }} />
                  </div>

                  {sk.summary && <p className="mt-3 text-sm text-[#4F5B51] dark:text-[#B0B9B1]">{sk.summary}</p>}

                  <div className="mt-3 text-xs text-[#6E7A70] tabular-nums">
                    {sk.assessments.length} assessments · {sk.linkedProjects.length} linked projects · {sk.linkedLearningCount} resources
                  </div>
                  {sk.assessments[0] && (
                    <div className="mt-2 text-xs text-[#556157] dark:text-[#9AA39C]">
                      Latest: {sk.assessments[0].assessorType} ({sk.assessments[0].score}/100) · {formatShortDate(sk.assessments[0].assessedDate)}
                    </div>
                  )}
                  {matchedDomains.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-[#EAEEE9] dark:border-[#202621] space-y-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
                        Linked Roadmap Mastery
                      </div>
                      {matchedDomains.map((md) => (
                        <div key={md.stageId} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate text-[#3F4A41] dark:text-[#C5CFC7]">{md.title}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold tabular-nums shrink-0 ${stageBadgeClass(
                              md.proficiencyStage,
                            )}`}
                          >
                            {md.skillsChecked}/{md.skillsTotal} · {md.proficiencyScore}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
                  <SecondaryButton
                    className="w-full min-h-[38px] text-xs"
                    onClick={() => {
                      setAssessSkill(sk);
                      setAStage(sk.stage);
                    }}
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" /> Record Assessment
                  </SecondaryButton>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); resetForm(); }} title={editingId ? 'Edit Skill' : 'Add Skill'} wide={Boolean(editingId)}>
        <form onSubmit={saveSkill} className="space-y-4">
          <Field label="Skill Name">
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required placeholder="PostgreSQL" />
          </Field>
          <Field label="Category">
            <input className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Database, Backend, Cloud, Communication..." />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Current Stage">
              <select className={inputClass} value={stage} onChange={(e) => setStage(e.target.value)}>
                {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Target Stage">
              <select className={inputClass} value={targetStage} onChange={(e) => setTargetStage(e.target.value)}>
                {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Evidence Summary">
            <textarea className={textareaClass} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="What real work supports this stage?" />
          </Field>
          {editingId && (
            <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
              <FileAttachments entityType="skill" entityId={editingId} title="Evidence Files & Certificates" />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAdd(false); resetForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Skill'}</PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal open={!!assessSkill} onClose={() => setAssessSkill(null)} title={`Assess ${assessSkill?.name ?? ''}`} wide>
        <form onSubmit={submitAssessment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Assessed Date">
              <input type="date" className={inputClass} value={aDate} onChange={(e) => setADate(e.target.value)} />
            </Field>
            <Field label="Method">
              <select className={inputClass} value={aType} onChange={(e) => setAType(e.target.value)}>
                {['Self', 'Peer', 'Mentor', 'Interview', 'Project', 'Exam'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Demonstrated Stage">
              <select className={inputClass} value={aStage} onChange={(e) => setAStage(e.target.value)}>
                {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Score (0–100)">
              <input type="number" min={0} max={100} className={inputClass} value={aScore} onChange={(e) => setAScore(e.target.value)} />
            </Field>
          </div>
          <Field label="Evidence URL (optional)">
            <input type="url" className={inputClass} value={aEvidence} onChange={(e) => setAEvidence(e.target.value)} placeholder="https://github.com/..." />
          </Field>
          <Field label="Assessment Notes">
            <textarea className={textareaClass} value={aNotes} onChange={(e) => setANotes(e.target.value)} />
          </Field>
          {assessSkill && (
            <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
              <FileAttachments entityType="skill" entityId={assessSkill.id} title="Evidence Files" />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setAssessSkill(null)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Save Assessment</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
