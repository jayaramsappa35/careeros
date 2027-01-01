import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Cpu,
  FileCode2,
  FileText,
  GitBranch,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TestTube2,
  Trash2,
} from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts';
import { authFetch } from '../../lib/firebase.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { SafeMarkdown } from '../SafeMarkdown.tsx';
import {
  FEATURE_STATUSES,
  LEARNING_EVIDENCE_STAGES,
} from '../../lib/devIntelligenceConstants.ts';
import type {
  FeatureStatus,
  LearningEvidenceStage,
  ProjectIntelligencePayload,
} from '../../types/devIntelligence.ts';
import {
  formatShortDate,
  inputClass,
  Modal,
  PrimaryButton,
  SecondaryButton,
  textareaClass,
} from '../ui/Primitives.tsx';

type IntelTab = 'overview' | 'features' | 'analysis' | 'tests-issues' | 'reports' | 'learning' | 'workspace';

const TABS: Array<{ id: IntelTab; label: string; icon: typeof Layers }> = [
  { id: 'overview', label: 'Overview', icon: Layers },
  { id: 'features', label: 'Requirements & Features', icon: CheckCircle2 },
  { id: 'analysis', label: 'AI Code Analysis', icon: Sparkles },
  { id: 'tests-issues', label: 'Tests & Issues', icon: TestTube2 },
  { id: 'reports', label: 'Reports & Git', icon: FileText },
  { id: 'learning', label: 'Learning Links', icon: BookOpen },
  { id: 'workspace', label: 'Workspace & Privacy', icon: ShieldCheck },
];

const CATEGORIES = ['AI Engineering', 'Full-Stack Development', 'DSA', 'Communication', 'Others'];

function statusBadge(status: string): string {
  switch (status) {
    case 'Verified':
      return 'bg-[#B9FF62]/20 text-[#3E6E00] dark:text-[#B9FF62]';
    case 'Tested':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    case 'Implemented':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
    case 'Partially implemented':
    case 'In development':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
    case 'Blocked':
      return 'bg-red-500/15 text-red-700 dark:text-red-300';
    case 'Needs review':
      return 'bg-orange-500/15 text-orange-700 dark:text-orange-300';
    default:
      return 'bg-[#EEF2ED] dark:bg-[#1E241F] text-[#5E6A60] dark:text-[#98A49A]';
  }
}

export function ProjectIntelligenceModal({
  projectId,
  projectTitle,
  open,
  onClose,
  onUpdated,
}: {
  projectId: string | null;
  projectTitle: string;
  open: boolean;
  onClose: () => void;
  onUpdated?: () => void;
}) {
  const { toast } = useToast();
  const [tab, setTab] = useState<IntelTab>('overview');
  const [data, setData] = useState<ProjectIntelligencePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Form states
  const [reqTitle, setReqTitle] = useState('');
  const [reqProblem, setReqProblem] = useState('');
  const [modName, setModName] = useState('');
  const [featTitle, setFeatTitle] = useState('');
  const [featModuleId, setFeatModuleId] = useState('');
  const [featWeight, setFeatWeight] = useState('10');

  const [analysisTree, setAnalysisTree] = useState('');
  const [analysisDiff, setAnalysisDiff] = useState('');
  const [analysisTests, setAnalysisTests] = useState('');
  const [analyzing, setAnalyzing] = useState(false);

  const [suiteName, setSuiteName] = useState('Unit & Integration');
  const [totalTests, setTotalTests] = useState('');
  const [passedTests, setPassedTests] = useState('');
  const [failedTests, setFailedTests] = useState('0');
  const [testFeatureId, setTestFeatureId] = useState('');

  const [issueTitle, setIssueTitle] = useState('');
  const [issueSeverity, setIssueSeverity] = useState<'Low' | 'Medium' | 'High' | 'Critical'>('Medium');
  const [issueDesc, setIssueDesc] = useState('');

  const [mapCategory, setMapCategory] = useState('Full-Stack Development');
  const [mapConcept, setMapConcept] = useState('');
  const [mapStage, setMapStage] = useState<LearningEvidenceStage>('Practised');
  const [mapNotes, setMapNotes] = useState('');

  const [generatingReport, setGeneratingReport] = useState(false);

  const load = async () => {
    if (!projectId) return;
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(`/api/v1/projects/${projectId}/intelligence`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load project intelligence.');
      setData(json as ProjectIntelligencePayload);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load intelligence.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && projectId) {
      setTab('overview');
      load();
    } else {
      setData(null);
    }
  }, [open, projectId]);

  const addRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !reqTitle.trim()) return;
    const res = await authFetch(`/api/v1/projects/${projectId}/requirements`, {
      method: 'POST',
      body: JSON.stringify({ title: reqTitle.trim(), problemStatement: reqProblem.trim() }),
    });
    if (!res.ok) { toast.error('Could not add requirement'); return; }
    setReqTitle('');
    setReqProblem('');
    toast.success('Requirement added');
    await load();
  };

  const addModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !modName.trim()) return;
    const res = await authFetch(`/api/v1/projects/${projectId}/modules`, {
      method: 'POST',
      body: JSON.stringify({ name: modName.trim() }),
    });
    if (!res.ok) { toast.error('Could not add module'); return; }
    setModName('');
    toast.success('Module added');
    await load();
  };

  const addFeature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !featTitle.trim()) return;
    const res = await authFetch(`/api/v1/projects/${projectId}/features`, {
      method: 'POST',
      body: JSON.stringify({
        title: featTitle.trim(),
        moduleId: featModuleId || null,
        weight: Math.max(1, Math.min(100, Number(featWeight) || 10)),
      }),
    });
    if (!res.ok) { toast.error('Could not add feature'); return; }
    setFeatTitle('');
    toast.success('Feature added');
    await load();
    onUpdated?.();
  };

  const updateFeatureStatus = async (featureId: string, status: FeatureStatus) => {
    if (!projectId) return;
    const res = await authFetch(`/api/v1/projects/${projectId}/features/${featureId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        verificationNote: status === 'Verified' ? 'Manually verified in CareerOS Project Intelligence.' : undefined,
      }),
    });
    if (!res.ok) { toast.error('Could not update feature'); return; }
    toast.success(`Feature marked ${status}`);
    await load();
    onUpdated?.();
  };

  const deleteFeature = async (featureId: string) => {
    if (!projectId) return;
    const res = await authFetch(`/api/v1/projects/${projectId}/features/${featureId}`, { method: 'DELETE' });
    if (!res.ok) { toast.error('Could not delete feature'); return; }
    await load();
    onUpdated?.();
  };

  const toggleWorkspaceSetting = async (patch: { isPaused?: boolean; trackingEnabled?: boolean; aiCodeConsent?: boolean }) => {
    if (!projectId) return;
    const res = await authFetch(`/api/v1/projects/${projectId}/workspace-settings`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.ok) { toast.error('Could not update settings'); return; }
    toast.success('Workspace settings saved');
    await load();
    onUpdated?.();
  };

  const runAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
    setAnalyzing(true);
    try {
      const fileTree = analysisTree
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await authFetch(`/api/v1/projects/${projectId}/analyze`, {
        method: 'POST',
        body: JSON.stringify({
          triggerSource: 'manual',
          fileTree,
          gitDiffSummary: analysisDiff.trim(),
          testSummary: analysisTests.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Analysis failed.');
      toast.success(`Analyzed (${json.evidenceAdded ?? 0} evidence items, ${json.secretsRedacted ?? 0} secrets redacted)`);
      setAnalysisDiff('');
      setAnalysisTests('');
      await load();
      onUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const logTestRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !totalTests) return;
    const res = await authFetch(`/api/v1/projects/${projectId}/test-runs`, {
      method: 'POST',
      body: JSON.stringify({
        suiteName: suiteName.trim() || 'Test Suite',
        totalTests: Number(totalTests) || 0,
        passedTests: Number(passedTests) || 0,
        failedTests: Number(failedTests) || 0,
        featureId: testFeatureId || null,
      }),
    });
    if (!res.ok) { toast.error('Could not record test run'); return; }
    setTotalTests('');
    setPassedTests('');
    setFailedTests('0');
    toast.success('Test run recorded');
    await load();
    onUpdated?.();
  };

  const addIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !issueTitle.trim()) return;
    const res = await authFetch(`/api/v1/projects/${projectId}/issues`, {
      method: 'POST',
      body: JSON.stringify({
        title: issueTitle.trim(),
        severity: issueSeverity,
        description: issueDesc.trim(),
      }),
    });
    if (!res.ok) { toast.error('Could not create issue'); return; }
    setIssueTitle('');
    setIssueDesc('');
    toast.success('Issue logged');
    await load();
  };

  const toggleIssueResolved = async (issueId: string, nextStatus: 'Open' | 'Resolved') => {
    if (!projectId) return;
    const res = await authFetch(`/api/v1/projects/${projectId}/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) { toast.error('Could not update issue'); return; }
    await load();
  };

  const addLearningLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !mapConcept.trim()) return;
    const res = await authFetch(`/api/v1/projects/${projectId}/learning-mappings`, {
      method: 'POST',
      body: JSON.stringify({
        learningCategory: mapCategory,
        conceptLabel: mapConcept.trim(),
        evidenceStage: mapStage,
        evidenceNotes: mapNotes.trim(),
      }),
    });
    if (!res.ok) { toast.error('Could not link learning concept'); return; }
    setMapConcept('');
    setMapNotes('');
    toast.success('Learning evidence linked');
    await load();
  };

  const generateReport = async () => {
    if (!projectId) return;
    setGeneratingReport(true);
    try {
      const res = await authFetch(`/api/v1/projects/${projectId}/reports/generate`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error('Could not generate report');
      toast.success('Daily development report generated');
      await load();
    } catch {
      toast.error('Failed to generate report');
    } finally {
      setGeneratingReport(false);
    }
  };

  const primaryWs = data?.workspaces?.[0] || null;
  const chartData = (data?.snapshots || [])
    .slice()
    .reverse()
    .map((s) => ({
      date: s.snapshotDate.slice(5),
      overall: s.overallPct,
      impl: s.implementationPct,
      test: s.testingPct,
      verified: s.verificationPct,
    }));

  return (
    <Modal open={open} onClose={onClose} title={`${projectTitle} — Intelligence`} subtitle="Requirements, evidence, AI code analysis & daily dev reports" wide>
      <div className="space-y-4">
        <div className="flex overflow-x-auto no-scrollbar gap-1.5 pb-2 border-b border-[#EAEEE9] dark:border-[#202621]">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition ${
                  active
                    ? 'bg-[#B9FF62] text-[#0B0D0C]'
                    : 'text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {loading && <div className="py-10 text-center text-xs text-[#6E7A70]">Loading project intelligence…</div>}
        {error && <div className="p-3 rounded-xl bg-red-500/10 text-red-600 dark:text-red-300 text-xs">{error}</div>}

        {data && !loading && (
          <>
            {tab === 'overview' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Overall Progress', value: `${data.progress.overallPct}%`, sub: `Confidence: ${data.progress.confidenceLevel}` },
                    { label: 'Implementation', value: `${data.progress.implementationPct}%`, sub: `${data.progress.implementedCount}/${data.progress.totalFeatures} features` },
                    { label: 'Testing', value: `${data.progress.testingPct}%`, sub: `${data.progress.testedCount} tested` },
                    { label: 'Verified', value: `${data.progress.verificationPct}%`, sub: `${data.progress.verifiedCount} verified` },
                  ].map((k) => (
                    <div key={k.label} className="rounded-xl p-3 bg-[#F6F8F5] dark:bg-[#0F1210] border border-[#E2E7E1] dark:border-[#242A25]">
                      <div className="text-[11px] text-[#6E7A70]">{k.label}</div>
                      <div className="mt-1 text-xl font-bold tabular-nums">{k.value}</div>
                      <div className="text-[11px] text-[#6E7A70]">{k.sub}</div>
                    </div>
                  ))}
                </div>

                <div className="text-xs text-[#5E6A60] dark:text-[#98A49A] flex flex-wrap gap-3">
                  <span>Pending: <strong>{data.progress.pendingCount}</strong></span>
                  <span>Blocked: <strong>{data.progress.blockedCount}</strong></span>
                  <span>Needs review: <strong>{data.progress.needsReviewCount}</strong></span>
                  <span>Evidence records: <strong>{data.evidence.length}</strong></span>
                  <span>VS Code: <strong>{primaryWs ? (primaryWs.isPaused ? 'Paused' : 'Connected') : 'Not connected'}</strong></span>
                </div>

                {data.progress.modules.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[#6E7A70]">Module Breakdown</h4>
                    {data.progress.modules.map((m) => (
                      <div key={m.moduleId} className="p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25]">
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-semibold">{m.name}</span>
                          <span className="tabular-nums text-[#6E7A70]">
                            {m.overallPct}% · {m.verifiedCount}/{m.featureCount} verified
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#EAEEE9] dark:bg-[#1E241F] overflow-hidden">
                          <div className="h-full bg-[#B9FF62] transition-all" style={{ width: `${m.overallPct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {chartData.length > 1 && (
                  <div className="p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25]">
                    <div className="text-xs font-semibold mb-2">Progress History</div>
                    <div className="h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#2A312C" opacity={0.25} />
                          <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Line type="monotone" dataKey="overall" name="Overall %" stroke="#B9FF62" strokeWidth={2} dot={false} />
                          <Line type="monotone" dataKey="impl" name="Impl %" stroke="#38bdf8" strokeWidth={1.5} dot={false} />
                          <Line type="monotone" dataKey="verified" name="Verified %" stroke="#22c55e" strokeWidth={1.5} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'features' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <form onSubmit={addRequirement} className="space-y-2 p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25]">
                    <h4 className="text-xs font-semibold">Add Requirement</h4>
                    <input className={inputClass} value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} placeholder="Requirement title" />
                    <input className={inputClass} value={reqProblem} onChange={(e) => setReqProblem(e.target.value)} placeholder="Problem statement (optional)" />
                    <SecondaryButton type="submit" className="text-xs py-1.5 min-h-[36px]"><Plus className="w-3.5 h-3.5" /> Add Requirement</SecondaryButton>
                  </form>
                  <form onSubmit={addModule} className="space-y-2 p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25]">
                    <h4 className="text-xs font-semibold">Add Module</h4>
                    <input className={inputClass} value={modName} onChange={(e) => setModName(e.target.value)} placeholder="e.g. Authentication, Core API" />
                    <SecondaryButton type="submit" className="text-xs py-1.5 min-h-[36px]"><Plus className="w-3.5 h-3.5" /> Add Module</SecondaryButton>
                  </form>
                </div>

                <form onSubmit={addFeature} className="p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input className={`${inputClass} sm:col-span-2`} value={featTitle} onChange={(e) => setFeatTitle(e.target.value)} placeholder="New feature (e.g. Password hashing)" required />
                  <select className={inputClass} value={featModuleId} onChange={(e) => setFeatModuleId(e.target.value)}>
                    <option value="">No module</option>
                    {data.modules.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <input type="number" min={1} max={100} className={`${inputClass} w-20`} value={featWeight} onChange={(e) => setFeatWeight(e.target.value)} title="Weight" />
                    <PrimaryButton type="submit" className="text-xs min-h-[40px] px-3"><Plus className="w-3.5 h-3.5" /> Add</PrimaryButton>
                  </div>
                </form>

                <div className="space-y-2">
                  {data.features.length === 0 ? (
                    <div className="text-xs text-[#6E7A70] py-4 text-center">No features registered yet. Add modules and weighted features to track real implementation, testing, and verification progress.</div>
                  ) : (
                    data.features.map((f) => (
                      <div key={f.id} className="p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold">{f.title}</span>
                            <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${statusBadge(f.status)}`}>{f.status}</span>
                            <span className="text-[11px] text-[#6E7A70]">w:{f.weight} · {f.evidenceCount} evidence</span>
                          </div>
                          <div className="text-[11px] text-[#6E7A70] mt-1 tabular-nums">
                            Impl {f.implementationScore}% · Test {f.testingScore}% · Verify {f.verificationScore}% · Confidence: {f.confidenceLevel}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            className="text-xs rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] px-2 py-1.5"
                            value={f.status}
                            onChange={(e) => updateFeatureStatus(f.id, e.target.value as FeatureStatus)}
                          >
                            {FEATURE_STATUSES.map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                          <button type="button" onClick={() => deleteFeature(f.id)} className="p-1.5 text-[#7A857C] hover:text-red-500 cursor-pointer" aria-label="Delete feature">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === 'analysis' && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] bg-[#F6F8F5] dark:bg-[#0F1210] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold">AI Source-Code Consent</div>
                    <div className="text-[#6E7A70]">Secrets and `.env*` files are always redacted before Gemini evaluates evidence.</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleWorkspaceSetting({ aiCodeConsent: !(primaryWs?.aiCodeConsent) })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      primaryWs?.aiCodeConsent ? 'bg-[#B9FF62] text-[#0B0D0C]' : 'bg-[#EEF2ED] dark:bg-[#1E241F]'
                    }`}
                  >
                    {primaryWs?.aiCodeConsent ? 'Consent Enabled' : 'Enable AI Consent'}
                  </button>
                </div>

                <form onSubmit={runAnalysis} className="space-y-2">
                  <textarea className={textareaClass} rows={3} value={analysisTree} onChange={(e) => setAnalysisTree(e.target.value)} placeholder="Optional file paths (one per line), e.g. src/auth/login.ts&#10;tests/auth.test.ts" />
                  <textarea className={textareaClass} rows={3} value={analysisDiff} onChange={(e) => setAnalysisDiff(e.target.value)} placeholder="Optional git diff or change summary (requires AI consent; secrets auto-redacted)" />
                  <input className={inputClass} value={analysisTests} onChange={(e) => setAnalysisTests(e.target.value)} placeholder="Optional test output summary (e.g. 12 passed, 0 failed)" />
                  <PrimaryButton type="submit" disabled={analyzing}>
                    <Sparkles className="w-4 h-4" />
                    {analyzing ? 'Analyzing with Gemini…' : 'Run Evidence-Based AI Analysis'}
                  </PrimaryButton>
                </form>

                {data.evidence.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[#6E7A70]">Recent Evidence References</h4>
                    {data.evidence.slice(0, 12).map((ev) => (
                      <div key={ev.id} className="p-2.5 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] text-xs">
                        <div className="flex flex-wrap items-center gap-2 font-medium">
                          <FileCode2 className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
                          <span>{ev.evidenceKind.replace(/_/g, ' ')}</span>
                          {ev.filePath && <code className="text-[11px] font-mono text-[#6E7A70]">{ev.filePath}</code>}
                          <span className="ml-auto text-[10px] text-[#6E7A70]">{ev.confidence} confidence</span>
                        </div>
                        <p className="mt-1 text-[#5E6A60] dark:text-[#98A49A]">{ev.reasoning}</p>
                      </div>
                    ))}
                  </div>
                )}

                {data.analysisRuns.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[#6E7A70]">Analysis Run History</h4>
                    {data.analysisRuns.map((run) => (
                      <div key={run.id} className="p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] text-xs">
                        <div className="flex justify-between">
                          <span className="font-semibold">{run.status === 'completed' ? 'Completed' : 'Failed'} · {run.filesAnalyzedCount} file(s) · {run.secretsRedactedCount} redacted</span>
                          <span className="font-mono text-[#6E7A70]">{run.overallScoreBefore}% → {run.overallScoreAfter}%</span>
                        </div>
                        {run.summary && <p className="mt-1 text-[#5E6A60] dark:text-[#98A49A]">{run.summary}</p>}
                        {run.errorMessage && <p className="mt-1 text-red-500">{run.errorMessage}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'tests-issues' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <form onSubmit={logTestRun} className="p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] space-y-2">
                    <h4 className="text-xs font-semibold flex items-center gap-1.5"><TestTube2 className="w-3.5 h-3.5" /> Record Test Run</h4>
                    <input className={inputClass} value={suiteName} onChange={(e) => setSuiteName(e.target.value)} placeholder="Suite name" />
                    <div className="grid grid-cols-3 gap-2">
                      <input type="number" min={0} className={inputClass} value={totalTests} onChange={(e) => setTotalTests(e.target.value)} placeholder="Total" required />
                      <input type="number" min={0} className={inputClass} value={passedTests} onChange={(e) => setPassedTests(e.target.value)} placeholder="Passed" required />
                      <input type="number" min={0} className={inputClass} value={failedTests} onChange={(e) => setFailedTests(e.target.value)} placeholder="Failed" />
                    </div>
                    <select className={inputClass} value={testFeatureId} onChange={(e) => setTestFeatureId(e.target.value)}>
                      <option value="">Link to feature (optional)</option>
                      {data.features.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
                    </select>
                    <PrimaryButton type="submit" className="text-xs min-h-[38px]">Log Test Result</PrimaryButton>
                  </form>
                  <div className="space-y-1.5">
                    {data.testRuns.map((t) => (
                      <div key={t.id} className="p-2.5 rounded-lg border border-[#E2E7E1] dark:border-[#242A25] text-xs flex justify-between">
                        <span>{t.suiteName} ({t.passedTests}/{t.totalTests} passed)</span>
                        <span className="font-mono text-[#6E7A70]">{formatShortDate(t.runDate)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <form onSubmit={addIssue} className="p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] space-y-2">
                    <h4 className="text-xs font-semibold flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5" /> Track Technical Issue</h4>
                    <input className={inputClass} value={issueTitle} onChange={(e) => setIssueTitle(e.target.value)} placeholder="Issue summary" required />
                    <select className={inputClass} value={issueSeverity} onChange={(e) => setIssueSeverity(e.target.value as 'Low' | 'Medium' | 'High' | 'Critical')}>
                      {['Low', 'Medium', 'High', 'Critical'].map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <input className={inputClass} value={issueDesc} onChange={(e) => setIssueDesc(e.target.value)} placeholder="Details" />
                    <SecondaryButton type="submit" className="text-xs min-h-[38px]">Add Issue</SecondaryButton>
                  </form>
                  <div className="space-y-1.5">
                    {data.issues.map((iss) => (
                      <div key={iss.id} className="p-2.5 rounded-lg border border-[#E2E7E1] dark:border-[#242A25] text-xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className={`font-semibold ${iss.status === 'Resolved' ? 'line-through text-[#6E7A70]' : ''}`}>
                            [{iss.severity}] {iss.title}
                          </div>
                          {iss.description && <div className="text-[#6E7A70] truncate">{iss.description}</div>}
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleIssueResolved(iss.id, iss.status === 'Resolved' ? 'Open' : 'Resolved')}
                          className="text-[11px] font-semibold px-2 py-1 rounded bg-[#EEF2ED] dark:bg-[#1E241F] cursor-pointer shrink-0"
                        >
                          {iss.status === 'Resolved' ? 'Reopen' : 'Resolve'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'reports' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-[#6E7A70] flex items-center gap-2">
                    <GitBranch className="w-3.5 h-3.5" />
                    <span>Branch: <strong>{data.repository?.currentBranch || '—'}</strong></span>
                    {data.repository?.lastCommitSha && (
                      <code className="font-mono">{data.repository.lastCommitSha.slice(0, 7)}</code>
                    )}
                  </div>
                  <SecondaryButton type="button" onClick={generateReport} disabled={generatingReport} className="text-xs min-h-[38px]">
                    <RefreshCw className={`w-3.5 h-3.5 ${generatingReport ? 'animate-spin' : ''}`} />
                    Generate Today&apos;s Report
                  </SecondaryButton>
                </div>

                {data.dailyReports.length === 0 ? (
                  <div className="text-xs text-[#6E7A70] py-4 text-center">No daily development reports yet. Generate one or connect VS Code to auto-generate daily reports.</div>
                ) : (
                  <div className="space-y-3">
                    {data.dailyReports.map((r) => (
                      <div key={r.id} className="p-4 rounded-xl border border-[#E2E7E1] dark:border-[#242A25]">
                        <SafeMarkdown content={r.reportMarkdown} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'learning' && (
              <div className="space-y-4">
                <form onSubmit={addLearningLink} className="p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select className={inputClass} value={mapCategory} onChange={(e) => setMapCategory(e.target.value)}>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select className={inputClass} value={mapStage} onChange={(e) => setMapStage(e.target.value as LearningEvidenceStage)}>
                    {LEARNING_EVIDENCE_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input className={inputClass} value={mapConcept} onChange={(e) => setMapConcept(e.target.value)} placeholder="Practised concept (e.g. Prompt engineering)" required />
                  <input className={inputClass} value={mapNotes} onChange={(e) => setMapNotes(e.target.value)} placeholder="Evidence note" />
                  <div className="sm:col-span-2">
                    <PrimaryButton type="submit" className="text-xs min-h-[38px]"><Cpu className="w-3.5 h-3.5" /> Link Concept Evidence</PrimaryButton>
                  </div>
                </form>

                <div className="space-y-2">
                  {data.learningMappings.map((m) => (
                    <div key={m.id} className="p-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] text-xs flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold">{m.conceptLabel}</div>
                        <div className="text-[#6E7A70] mt-0.5">{m.learningCategory} · {m.evidenceStage}{m.autoDetected ? ' · Auto-detected' : ''}</div>
                        {m.evidenceNotes && <div className="text-[#5E6A60] dark:text-[#98A49A] mt-1">{m.evidenceNotes}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'workspace' && (
              <div className="space-y-3 text-xs">
                <div className="p-4 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm">VS Code Tracking Status</div>
                    <div className="text-[#6E7A70] mt-0.5">
                      {primaryWs
                        ? `Workspace "${primaryWs.workspaceName}" · Last seen ${primaryWs.lastSeenAt ? formatShortDate(primaryWs.lastSeenAt) : 'never'}`
                        : 'No VS Code workspace connected yet. Open Development Activity to generate a tracker token.'}
                    </div>
                  </div>
                  <SecondaryButton
                    type="button"
                    onClick={() => toggleWorkspaceSetting({ isPaused: !(primaryWs?.isPaused) })}
                    className="text-xs min-h-[38px]"
                  >
                    {primaryWs?.isPaused ? <><Play className="w-3.5 h-3.5" /> Resume</> : <><Pause className="w-3.5 h-3.5" /> Pause</>}
                  </SecondaryButton>
                </div>

                <div className="p-4 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm">Allow AI Analysis of Redacted Code Snippets</div>
                    <div className="text-[#6E7A70] mt-0.5">Off by default. Sensitive files (`.env*`, keys, certificates) are always excluded.</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleWorkspaceSetting({ aiCodeConsent: !(primaryWs?.aiCodeConsent) })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      primaryWs?.aiCodeConsent ? 'bg-[#B9FF62] text-[#0B0D0C]' : 'bg-[#EEF2ED] dark:bg-[#1E241F]'
                    }`}
                  >
                    {primaryWs?.aiCodeConsent ? 'Allowed' : 'Blocked'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
