import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Send,
  Vault,
  FileText,
  FolderKanban,
  Target,
  ShieldCheck,
  Mic,
  ListChecks,
  Printer,
  Briefcase,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import { runOfflineCareerAI } from '../lib/offlineAiEngine.ts';
import {
  buildAutoPortfolioMarkdown,
  buildPrintableDossierHtml,
  type CoachSuiteDataset,
} from '../lib/offlineCoachSuite.ts';
import { InterviewDrillsPanel } from '../components/ai-coach/InterviewDrillsPanel.tsx';
import { CoachChecklistsHub } from '../components/ai-coach/CoachChecklistsHub.tsx';
import { CopyMarkdownButton, SafeMarkdown } from '../components/SafeMarkdown.tsx';
import type { AIGeneration, Project } from '../types/career.ts';
import {
  ErrorBanner,
  Field,
  formatShortDate,
  inputClass,
  Modal,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SurfaceCard,
  textareaClass,
  todayIso,
} from '../components/ui/Primitives.tsx';

const MODES = [
  { key: 'career_coach', label: 'Ask About Your Progress', desc: 'Ask questions across your learning logs, roadmap concepts, projects, and live coding activity.' },
  { key: 'progress_summary', label: 'Progress Summary', desc: 'Honest review of your recent activities, learning, and verified achievements.' },
  { key: 'skill_gap', label: 'Skill-Gap Analysis', desc: 'Compare your recorded skills against a target role.' },
  { key: 'project_docs', label: 'Project Documentation', desc: 'Draft portfolio documentation from a saved project.' },
  { key: 'resume_bullets', label: 'Resume Bullet Drafts', desc: 'Draft impact bullets strictly from persisted records.' },
  { key: 'jd_compare', label: 'JD Comparison', desc: 'Match your CareerOS history against a job description.' },
] as const;

const COACH_QUICK_QUESTIONS = [
  'What did I accomplish today?',
  'Which features are incomplete?',
  'What Python/AI concepts did I practise?',
  'What should I build next?',
  'What did I build this month?',
];

export function AIAssistantPage() {
  const { toast } = useToast();
  const [hubTab, setHubTab] = useState<'coach' | 'drills' | 'checklists' | 'dossier'>('coach');
  const [mode, setMode] = useState<(typeof MODES)[number]['key']>('career_coach');
  const [targetRole, setTargetRole] = useState('');
  const [projectId, setProjectId] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [question, setQuestion] = useState('');
  const [notes, setNotes] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [dataset, setDataset] = useState<CoachSuiteDataset>(() => ({
    todayDate: todayIso(),
    profile: null,
    projects: [],
    skills: [],
    goals: [],
    achievements: [],
    opportunities: [],
    contacts: [],
    learningRecords: [],
    concepts: [],
    weeklyHours: 0,
    totalRecordedHours: 0,
    categoryHours: [],
  }));
  const [history, setHistory] = useState<AIGeneration[]>([]);
  const [activeOutput, setActiveOutput] = useState<AIGeneration | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  // Approve-to-save modal state
  const [saveProjectOpen, setSaveProjectOpen] = useState(false);
  const [saveProjectTargetId, setSaveProjectTargetId] = useState('');
  const [saveGoalOpen, setSaveGoalOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [savingAction, setSavingAction] = useState(false);

  useEffect(() => {
    const getJson = (url: string) =>
      authFetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

    Promise.allSettled([
      getJson('/api/v1/projects'),
      getJson('/api/v1/ai/history'),
      getJson('/api/v1/skills'),
      getJson('/api/v1/goals'),
      getJson('/api/v1/achievements'),
      getJson('/api/v1/opportunities'),
      getJson('/api/v1/contacts'),
      getJson('/api/v1/learning'),
      getJson('/api/v1/dashboard'),
      getJson('/api/v1/personal-goals/state'),
    ]).then(([projR, histR, skillsR, goalsR, achR, oppR, contR, learnR, dashR, pgR]) => {
      const projList: Project[] =
        projR.status === 'fulfilled' && Array.isArray(projR.value?.items) ? projR.value.items : [];
      setProjects(projList);
      if (projList[0]) setSaveProjectTargetId(projList[0].id);

      const histList: AIGeneration[] =
        histR.status === 'fulfilled' && Array.isArray(histR.value?.items) ? histR.value.items : [];
      setHistory(histList);
      if (histList[0]) setActiveOutput(histList[0]);

      const dash = dashR.status === 'fulfilled' ? dashR.value : null;
      const pg = pgR.status === 'fulfilled' ? pgR.value : null;
      const goalsArr = goalsR.status === 'fulfilled' && Array.isArray(goalsR.value?.items) ? goalsR.value.items : [];
      const pgGoals = Array.isArray(pg?.goals) ? pg.goals : [];
      const mergedGoals = pgGoals.length > 0 ? pgGoals : goalsArr;
      const pgGoalTitleMap = new Map<string, string>(
        pgGoals.map((g: { id: string; title: string }) => [g.id, g.title]),
      );

      const totalHrsFromCats = Array.isArray(dash?.categoryBreakdown)
        ? (dash.categoryBreakdown as Array<{ name: string; hours: number }>).reduce(
            (sum, c) => sum + (Number(c.hours) || 0),
            0,
          )
        : 0;

      setDataset({
        todayDate: todayIso(),
        profile: dash?.profile || null,
        projects: projList.map((p) => ({
          id: p.id,
          title: p.title,
          status: p.status,
          summary: p.summary,
          description: p.description,
          technologies: p.technologies,
          challenges: p.challenges,
          outcomes: p.outcomes,
        })),
        skills: skillsR.status === 'fulfilled' && Array.isArray(skillsR.value?.items) ? skillsR.value.items : [],
        goals: mergedGoals,
        achievements: achR.status === 'fulfilled' && Array.isArray(achR.value?.items) ? achR.value.items : [],
        opportunities: oppR.status === 'fulfilled' && Array.isArray(oppR.value?.items) ? oppR.value.items : [],
        contacts: contR.status === 'fulfilled' && Array.isArray(contR.value?.items) ? contR.value.items : [],
        learningRecords: learnR.status === 'fulfilled' && Array.isArray(learnR.value?.items) ? learnR.value.items : [],
        concepts: Array.isArray(pg?.concepts)
          ? pg.concepts.map((c: { id: string; title: string; status?: string; goalId?: string; updatedAt?: string }) => ({
              id: c.id,
              title: c.title,
              status: c.status,
              goalTitle: c.goalId ? pgGoalTitleMap.get(c.goalId) : undefined,
              updatedAt: c.updatedAt,
            }))
          : [],
        weeklyHours: Number(dash?.kpis?.weeklyHours) || 0,
        totalRecordedHours: totalHrsFromCats || Number(dash?.kpis?.monthlyHours) || Number(dash?.kpis?.weeklyHours) || 0,
        categoryHours: Array.isArray(dash?.categoryBreakdown)
          ? (dash.categoryBreakdown as Array<{ name: string; hours: number }>).map((c) => ({
              category: c.name,
              hours: Number(c.hours) || 0,
            }))
          : [],
      });
    });
  }, []);

  const portfolioMarkdown = useMemo(() => buildAutoPortfolioMarkdown(dataset), [dataset]);

  const printDossierPdf = () => {
    try {
      const html = buildPrintableDossierHtml(dataset);
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.srcdoc = html;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          toast.error('Print dialog could not open on this device.');
        } finally {
          window.setTimeout(() => {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 1500);
        }
      };
    } catch {
      toast.error('Could not generate printable PDF dossier.');
    }
  };

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setRunning(true);
    try {
      const res = await authFetch('/api/v1/ai/assist', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          targetRole: targetRole.trim() || undefined,
          projectId: projectId || undefined,
          jobDescription: jobDescription.trim() || undefined,
          question: question.trim() || undefined,
          notes: notes.trim() || undefined,
          engine: 'offline',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.item) {
        setActiveOutput(data.item);
        setHistory((prev) => [data.item, ...prev.filter((h) => h.id !== data.item.id)]);
        toast.success('Generated on-device (no API used)');
        return;
      }
      if (res.ok && typeof data.outputText === 'string') {
        const localItem: AIGeneration = {
          id: `local-${Date.now()}`,
          mode,
          promptSummary: (question || targetRole || mode).slice(0, 140),
          outputText: data.outputText,
          createdAt: new Date().toISOString(),
        };
        setActiveOutput(localItem);
        setHistory((prev) => [localItem, ...prev]);
        toast.success('Generated offline on-device');
        return;
      }
      throw new Error(data.error || 'Fallback to local engine');
    } catch {
      const fallbackText = runOfflineCareerAI({
        mode,
        question: question.trim() || undefined,
        targetRole: targetRole.trim() || undefined,
        projectId: projectId || undefined,
        jobDescription: jobDescription.trim() || undefined,
        notes: notes.trim() || undefined,
        context: {
          todayDate: todayIso(),
          projects: projects.map((p) => ({
            id: p.id,
            title: p.title,
            status: p.status,
            technologies: p.technologies,
            summary: p.summary,
            description: p.description,
            challenges: p.challenges,
            outcomes: p.outcomes,
            testingNotes: p.testingNotes,
            milestones: p.milestones?.map((m) => ({ title: m.title, isCompleted: m.isCompleted })),
          })),
        },
      });
      const localItem: AIGeneration = {
        id: `local-${Date.now()}`,
        mode,
        promptSummary: (question || targetRole || mode).slice(0, 140),
        outputText: fallbackText,
        createdAt: new Date().toISOString(),
      };
      setActiveOutput(localItem);
      setHistory((prev) => [localItem, ...prev]);
      toast.success('Generated offline (zero internet required)');
    } finally {
      setRunning(false);
    }
  };

  const saveToKnowledge = async () => {
    if (!activeOutput) return;
    setSavingAction(true);
    try {
      const label = activeOutput.mode.replace('_', ' ');
      const res = await authFetch('/api/v1/knowledge', {
        method: 'POST',
        body: JSON.stringify({
          title: `AI Draft — ${label} (${todayIso()})`,
          itemType: 'Note',
          content: activeOutput.outputText,
          tags: ['ai-draft', activeOutput.mode],
        }),
      });
      if (!res.ok) throw new Error('Could not save to Knowledge Vault');
      toast.success('Approved & saved to Knowledge Vault');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingAction(false);
    }
  };

  const saveAsResumeDraft = async () => {
    if (!activeOutput) return;
    setSavingAction(true);
    try {
      const res = await authFetch('/api/v1/resumes', {
        method: 'POST',
        body: JSON.stringify({
          versionLabel: `AI Draft (${todayIso()})`,
          targetRole: targetRole.trim() || 'General',
          summary: activeOutput.mode === 'progress_summary' ? activeOutput.outputText.slice(0, 1200) : '',
          isPrimary: false,
          sectionsJson: {
            projectsText: activeOutput.mode === 'resume_bullets' ? activeOutput.outputText : '',
            skillsText: activeOutput.mode === 'skill_gap' ? activeOutput.outputText : '',
            experienceText: activeOutput.mode !== 'resume_bullets' && activeOutput.mode !== 'skill_gap' ? activeOutput.outputText : '',
          },
        }),
      });
      if (!res.ok) throw new Error('Could not save resume draft');
      toast.success('Approved & saved as Resume Draft');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingAction(false);
    }
  };

  const appendToProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOutput || !saveProjectTargetId) return;
    setSavingAction(true);
    try {
      const res = await authFetch(`/api/v1/projects/${saveProjectTargetId}/updates`, {
        method: 'POST',
        body: JSON.stringify({
          updateDate: todayIso(),
          title: `AI Documentation Draft (${todayIso()})`,
          body: activeOutput.outputText,
          updateType: 'Documentation',
        }),
      });
      if (!res.ok) throw new Error('Could not append to project');
      toast.success('Appended draft to project updates');
      setSaveProjectOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Append failed');
    } finally {
      setSavingAction(false);
    }
  };

  const createGoalFromDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOutput || !goalTitle.trim()) return;
    setSavingAction(true);
    try {
      const res = await authFetch('/api/v1/goals', {
        method: 'POST',
        body: JSON.stringify({
          title: goalTitle.trim(),
          description: activeOutput.outputText.slice(0, 2000),
          category: 'Career',
          priority: 'High',
          status: 'Active',
        }),
      });
      if (!res.ok) throw new Error('Could not create goal');
      toast.success('Approved & created Career Goal');
      setGoalTitle('');
      setSaveGoalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Create failed');
    } finally {
      setSavingAction(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Offline AI Coach & Drills"
        subtitle="Zero API keys, zero internet required. Grounded strictly in your real CareerOS records."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton type="button" onClick={printDossierPdf} className="min-h-[38px] text-xs">
              <Printer className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>Print PDF Dossier</span>
            </SecondaryButton>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#B9FF62]/15 border border-[#6EA900]/40 text-xs font-semibold text-[#3B6B00] dark:text-[#B9FF62]">
              <ShieldCheck className="w-3.5 h-3.5" /> No API · Offline Ready
            </span>
          </div>
        }
      />

      <div className="flex overflow-x-auto no-scrollbar gap-2 border-b border-[#EAEEE9] dark:border-[#202621] pb-3 mb-5">
        {([
          { id: 'coach', label: 'AI Coach', icon: Sparkles },
          { id: 'drills', label: 'Interview Drills', icon: Mic },
          { id: 'checklists', label: 'Checklists & Alerts', icon: ListChecks },
          { id: 'dossier', label: 'Portfolio Dossier', icon: Briefcase },
        ] as const).map((t) => {
          const Icon = t.icon;
          const active = hubTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setHubTab(t.id)}
              className={`inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                active
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {hubTab === 'drills' && <InterviewDrillsPanel dataset={dataset} />}
      {hubTab === 'checklists' && <CoachChecklistsHub dataset={dataset} />}
      {hubTab === 'dossier' && (
        <SurfaceCard className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EAEEE9] dark:border-[#202621]">
            <div>
              <h2 className="text-base font-bold font-display">Auto-Generated Portfolio Summary</h2>
              <p className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                Built live from your logged hours, projects, skills, and achievements — zero fabricated claims.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CopyMarkdownButton markdown={portfolioMarkdown} />
              <PrimaryButton type="button" onClick={printDossierPdf} className="min-h-[38px] text-xs">
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF Dossier</span>
              </PrimaryButton>
            </div>
          </div>
          <SafeMarkdown content={portfolioMarkdown} />
        </SurfaceCard>
      )}

      {hubTab === 'coach' && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <SurfaceCard className="p-5 lg:col-span-1">
          <form onSubmit={run} className="space-y-4">
            <div className="space-y-1.5">
              {MODES.map((m) => (
                <button
                  type="button"
                  key={m.key}
                  onClick={() => setMode(m.key)}
                  className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                    mode === m.key
                      ? 'bg-[#B9FF62]/15 border-[#B9FF62] text-[#101411] dark:text-[#F4F6F4]'
                      : 'border-[#E2E7E1] dark:border-[#242A25] hover:bg-[#F5F8F4] dark:hover:bg-[#191D1A]'
                  }`}
                >
                  <div className="text-sm font-semibold">{m.label}</div>
                  <div className="text-xs text-[#6E7A70] mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>

            {mode === 'career_coach' && (
              <div className="space-y-2.5">
                <Field label="Ask CareerOS">
                  <textarea
                    className={`${textareaClass} min-h-[96px]`}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask about your coding progress, incomplete features, weak concepts, or next milestone..."
                  />
                </Field>
                <div className="flex flex-wrap gap-1.5">
                  {COACH_QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuestion(q)}
                      className="text-left text-[11px] font-medium px-2.5 py-1.5 rounded-lg bg-[#EEF2ED] dark:bg-[#1E241F] hover:bg-[#B9FF62] hover:text-[#0B0D0C] transition cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mode === 'skill_gap' && (
              <Field label="Target Role">
                <input className={inputClass} value={targetRole} onChange={(e) => setTargetRole(e.target.value)} placeholder="Full-Stack Software Engineer" />
              </Field>
            )}

            {mode === 'project_docs' && (
              <Field label="Select Project">
                <select className={inputClass} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">All saved projects</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              </Field>
            )}

            {mode === 'jd_compare' && (
              <Field label="Paste Job Description">
                <textarea className={`${textareaClass} min-h-[120px]`} value={jobDescription} onChange={(e) => setJobDescription(e.target.value)} placeholder="Paste requirements and responsibilities..." />
              </Field>
            )}

            <Field label="Additional Context (optional)">
              <textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Focus on backend roles or last 30 days..." />
            </Field>

            <PrimaryButton type="submit" disabled={running} className="w-full">
              {running ? <Sparkles className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{running ? 'Analyzing your records...' : 'Generate Draft'}</span>
            </PrimaryButton>
          </form>
        </SurfaceCard>

        <div className="lg:col-span-2 space-y-4">
          <SurfaceCard className="p-6 min-h-[360px] flex flex-col">
            {activeOutput ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-[#EAEEE9] dark:border-[#202621]">
                  <div>
                    <div className="text-sm font-semibold capitalize">{activeOutput.mode.replace('_', ' ')}</div>
                    <div className="font-mono text-[11px] text-[#6E7A70]">{formatShortDate(activeOutput.createdAt)}</div>
                  </div>
                  <CopyMarkdownButton markdown={activeOutput.outputText} />
                </div>

                <div className="flex-1 overflow-x-auto">
                  <SafeMarkdown content={activeOutput.outputText} />
                </div>

                <div className="mt-6 pt-4 border-t border-[#EAEEE9] dark:border-[#202621]">
                  <div className="text-xs font-medium text-[#647066] dark:text-[#8E9890] mb-2.5">
                    Approve & save this draft to CareerOS (nothing is saved automatically):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <SecondaryButton
                      type="button"
                      disabled={savingAction}
                      onClick={saveToKnowledge}
                      className="min-h-[36px] text-xs"
                    >
                      <Vault className="w-3.5 h-3.5" /> Save to Vault
                    </SecondaryButton>
                    <SecondaryButton
                      type="button"
                      disabled={savingAction}
                      onClick={saveAsResumeDraft}
                      className="min-h-[36px] text-xs"
                    >
                      <FileText className="w-3.5 h-3.5" /> Save as Resume Draft
                    </SecondaryButton>
                    {projects.length > 0 && (
                      <SecondaryButton
                        type="button"
                        disabled={savingAction}
                        onClick={() => setSaveProjectOpen(true)}
                        className="min-h-[36px] text-xs"
                      >
                        <FolderKanban className="w-3.5 h-3.5" /> Append to Project
                      </SecondaryButton>
                    )}
                    <SecondaryButton
                      type="button"
                      disabled={savingAction}
                      onClick={() => {
                        setGoalTitle(
                          activeOutput.mode === 'skill_gap'
                            ? `Close skill gaps for ${targetRole || 'target role'}`
                            : `Follow up on ${activeOutput.mode.replace('_', ' ')}`
                        );
                        setSaveGoalOpen(true);
                      }}
                      className="min-h-[36px] text-xs"
                    >
                      <Target className="w-3.5 h-3.5" /> Create Goal Draft
                    </SecondaryButton>
                  </div>
                </div>
              </>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center py-16">
                <Sparkles className="w-7 h-7 text-[#4B8200] dark:text-[#B9FF62] mb-3" />
                <h3 className="text-base font-semibold">Ready offline &amp; online</h3>
                <p className="mt-1 text-sm text-[#6E7A70] max-w-sm">
                  Choose any analysis mode and CareerOS analyzes your skills, projects, 24h logs, roadmap concepts, and coding activity locally with no API or internet required.
                </p>
              </div>
            )}
          </SurfaceCard>

          {history.length > 0 && (
            <SurfaceCard className="p-5">
              <h3 className="text-sm font-semibold mb-3">Saved Draft History</h3>
              <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                {history.slice(0, 8).map((h) => (
                  <button
                    key={h.id}
                    onClick={() => setActiveOutput(h)}
                    className="w-full py-2.5 text-left flex items-center justify-between gap-3 hover:opacity-80 cursor-pointer"
                  >
                    <span className="text-sm truncate capitalize">{h.mode.replace('_', ' ')} — {h.promptSummary}</span>
                    <span className="font-mono text-xs text-[#6E7A70] shrink-0">{formatShortDate(h.createdAt)}</span>
                  </button>
                ))}
              </div>
            </SurfaceCard>
          )}
        </div>
      </div>
      )}

      <Modal open={saveProjectOpen} onClose={() => setSaveProjectOpen(false)} title="Append Draft to Project Updates">
        <form onSubmit={appendToProject} className="space-y-4">
          <Field label="Choose Project">
            <select
              className={inputClass}
              value={saveProjectTargetId}
              onChange={(e) => setSaveProjectTargetId(e.target.value)}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </Field>
          <p className="text-xs text-[#6E7A70]">
            The full Markdown draft will be posted as a new Documentation update on this project.
          </p>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setSaveProjectOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" disabled={savingAction}>Approve & Append</PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal open={saveGoalOpen} onClose={() => setSaveGoalOpen(false)} title="Create Career Goal from Draft">
        <form onSubmit={createGoalFromDraft} className="space-y-4">
          <Field label="Goal Title">
            <input
              className={inputClass}
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              required
            />
          </Field>
          <p className="text-xs text-[#6E7A70]">
            The AI draft summary will be saved inside the goal description so you can break it into milestones.
          </p>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setSaveGoalOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" disabled={savingAction}>Approve & Create Goal</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
