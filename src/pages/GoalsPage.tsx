import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Compass,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import { computeGoalInsights, getTodayInTimezone } from '../lib/personalGoalsEngine.ts';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import type { CareerGoal } from '../types/career.ts';
import type {
  ConceptStatus,
  GoalDailyLogRecord,
  GoalDailyPlanRecord,
  PersonalGoalsState,
} from '../types/personalGoals.ts';
import {
  ErrorBanner,
  Field,
  Modal,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SkeletonRows,
  SurfaceCard,
  formatShortDate,
  inputClass,
  textareaClass,
} from '../components/ui/Primitives.tsx';
import {
  ConceptDetailModal,
  conceptDotClass,
  conceptStatusClass,
} from '../components/goals/ConceptDetailModal.tsx';
import {
  GoalDailyPlanTab,
  GoalDailyTrackerTab,
  GoalReviewsTab,
} from '../components/goals/GoalDailyViews.tsx';

type GoalsTab = 'overview' | 'roadmaps' | 'daily-plan' | 'tracker' | 'reviews' | 'custom';

export function GoalsPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<GoalsTab>(() => {
    const qp = searchParams.get('tab');
    if (qp === 'roadmaps' || qp === 'daily-plan' || qp === 'tracker' || qp === 'reviews' || qp === 'custom') {
      return qp;
    }
    return 'overview';
  });
  const [pgState, setPgState] = useState<PersonalGoalsState | null>(null);
  const [customItems, setCustomItems] = useState<CareerGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Roadmap drill-down state
  const [selectedGoalId, setSelectedGoalId] = useState<string>('');
  const [expandedStageId, setExpandedStageId] = useState<string>('');
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);

  // Add / edit stage & concept modals
  const [addStageOpen, setAddStageOpen] = useState(false);
  const [stageTitle, setStageTitle] = useState('');
  const [stageSummary, setStageSummary] = useState('');
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [editStageTitle, setEditStageTitle] = useState('');
  const [editStageSummary, setEditStageSummary] = useState('');

  // Roadmap search & filter
  const [roadmapQuery, setRoadmapQuery] = useState('');
  const [roadmapStatusFilter, setRoadmapStatusFilter] = useState<'All' | ConceptStatus>('All');

  const [addConceptStageId, setAddConceptStageId] = useState<string | null>(null);
  const [cTitle, setCTitle] = useState('');
  const [cExplain, setCExplain] = useState('');
  const [cOutcome, setCOutcome] = useState('');
  const [cExercise, setCExercise] = useState('');

  // Legacy/custom career goal modal state
  const [openAddCustom, setOpenAddCustom] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingUpdatedAt, setEditingUpdatedAt] = useState<string | null>(null);
  const [milestoneInputs, setMilestoneInputs] = useState<Record<string, string>>({});
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Career');
  const [priority, setPriority] = useState('High');
  const [status, setStatus] = useState('Active');
  const [targetDate, setTargetDate] = useState('');

  const today = getTodayInTimezone('Asia/Kolkata');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pgRes, legacyRes] = await Promise.all([
        authFetch(`/api/v1/personal-goals/state?date=${encodeURIComponent(today)}`),
        fetchWithOfflineCache<{ items: CareerGoal[] }>(userId, 'goals', '/api/v1/goals'),
      ]);
      if (!pgRes.ok) throw new Error(`Failed to load personal goals (HTTP ${pgRes.status}).`);
      const pgData = (await pgRes.json()) as PersonalGoalsState;
      setPgState(pgData);
      setSelectedGoalId((prev) => prev || pgData.goals[0]?.id || '');

      const personalIds = new Set(pgData.goals.map((g) => g.id));
      const allLegacy = legacyRes.data.items ?? [];
      setCustomItems(allLegacy.filter((g) => !personalIds.has(g.id)));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load goals.');
    } finally {
      setLoading(false);
    }
  }, [userId, today]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Honor ?concept=<id> deep-link (e.g. Resume Last Concept from Home)
  useEffect(() => {
    const cid = searchParams.get('concept');
    if (!cid || !pgState) return;
    const match = pgState.concepts.find((c) => c.id === cid);
    if (match) {
      setSelectedConceptId(match.id);
      setSelectedGoalId(match.goalId);
      setExpandedStageId(match.stageId);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('concept');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, pgState, setSearchParams]);

  const goals = pgState?.goals || [];
  const stages = pgState?.stages || [];
  const concepts = pgState?.concepts || [];
  const verifications = pgState?.verifications || [];
  const dailyLogs = pgState?.dailyLogs || [];

  const insights = useMemo(
    () =>
      computeGoalInsights({
        goals,
        stages,
        concepts,
        dailyLogs,
        todayStr: today,
      }),
    [goals, stages, concepts, dailyLogs, today],
  );

  const selectedGoal = goals.find((g) => g.id === selectedGoalId) || goals[0] || null;
  const selectedGoalStages = useMemo(
    () =>
      selectedGoal
        ? stages
            .filter((s) => s.goalId === selectedGoal.id)
            .sort((a, b) => a.sortOrder - b.sortOrder || a.stageNumber - b.stageNumber)
        : [],
    [selectedGoal, stages],
  );

  const selectedConcept = selectedConceptId
    ? concepts.find((c) => c.id === selectedConceptId) || null
    : null;
  const selectedConceptGoal = selectedConcept
    ? goals.find((g) => g.id === selectedConcept.goalId) || null
    : null;

  const openGoalRoadmap = (goalId: string) => {
    setSelectedGoalId(goalId);
    const firstStage = stages
      .filter((s) => s.goalId === goalId)
      .sort((a, b) => a.stageNumber - b.stageNumber)[0];
    if (firstStage) setExpandedStageId(firstStage.id);
    setTab('roadmaps');
  };

  // Concept & Stage API mutations
  const handlePatchConcept = async (id: string, patch: Record<string, unknown>) => {
    const res = await authFetch(`/api/v1/personal-goals/concepts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      toast.error('Could not update concept.');
      return;
    }
    toast.success('Concept updated.');
    await loadAll();
    onDataChanged();
  };

  const handleDeleteConcept = async (id: string) => {
    const res = await authFetch(`/api/v1/personal-goals/concepts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      toast.error('Could not delete concept.');
      return;
    }
    toast.success('Concept removed.');
    await loadAll();
    onDataChanged();
  };

  const handleVerifyConcept = async (
    id: string,
    payload: {
      outcomesChecked: Record<string, boolean>;
      selectedOptionIndex: number | null;
      practiceNote: string;
      confidenceScore: number;
      minutesSpent: number;
    },
  ): Promise<{
    resultingStatus?: ConceptStatus;
    checkPassed?: boolean;
    explanation?: string;
    error?: string;
  }> => {
    try {
      const res = await authFetch(`/api/v1/personal-goals/concepts/${encodeURIComponent(id)}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) return { error: data.error || 'Verification failed.' };
      toast.success(`Concept status updated: ${data.verification?.resultingStatus}`);
      await loadAll();
      onDataChanged();
      return {
        resultingStatus: data.verification?.resultingStatus,
        checkPassed: data.verification?.checkPassed,
        explanation: data.explanation,
      };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Verification error.' };
    }
  };

  const handleAddStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGoal || !stageTitle.trim()) return;
    const res = await authFetch('/api/v1/personal-goals/stages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        goalId: selectedGoal.id,
        title: stageTitle.trim(),
        summary: stageSummary.trim(),
      }),
    });
    if (!res.ok) {
      toast.error('Could not add stage.');
      return;
    }
    toast.success('Stage added to roadmap.');
    setStageTitle('');
    setStageSummary('');
    setAddStageOpen(false);
    await loadAll();
  };

  const handlePatchStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStageId || !editStageTitle.trim()) return;
    const res = await authFetch(`/api/v1/personal-goals/stages/${encodeURIComponent(editingStageId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: editStageTitle.trim(),
        summary: editStageSummary.trim(),
      }),
    });
    if (!res.ok) {
      toast.error('Could not update stage.');
      return;
    }
    toast.success('Stage updated.');
    setEditingStageId(null);
    await loadAll();
  };

  const handleAddConcept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGoal || !addConceptStageId || !cTitle.trim() || !cOutcome.trim()) return;
    const res = await authFetch('/api/v1/personal-goals/concepts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        goalId: selectedGoal.id,
        stageId: addConceptStageId,
        title: cTitle.trim(),
        simpleExplanation: cExplain.trim(),
        expectedOutcome: cOutcome.trim(),
        exercises: cExercise.trim() ? [cExercise.trim()] : [],
      }),
    });
    if (!res.ok) {
      toast.error('Could not add concept.');
      return;
    }
    toast.success('Concept added.');
    setCTitle('');
    setCExplain('');
    setCOutcome('');
    setCExercise('');
    setAddConceptStageId(null);
    await loadAll();
    onDataChanged();
  };

  const handleSaveDailyLog = async (payload: Omit<GoalDailyLogRecord, 'id' | 'updatedAt'>) => {
    const res = await authFetch('/api/v1/personal-goals/daily-log', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      toast.error('Could not save daily log.');
      return;
    }
    toast.success(`Saved daily log for ${payload.logDate}.`);
    await loadAll();
    onDataChanged();
  };

  const handleSaveDailyPlan = async (plan: GoalDailyPlanRecord) => {
    const res = await authFetch('/api/v1/personal-goals/daily-plan', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(plan),
    });
    if (!res.ok) {
      toast.error('Could not save daily plan.');
      return;
    }
    toast.success('Daily plan saved.');
    await loadAll();
  };

  // Custom / additional career goals CRUD (preserved)
  const resetCustomForm = () => {
    setEditingId(null);
    setEditingUpdatedAt(null);
    setTitle('');
    setDescription('');
    setCategory('Career');
    setPriority('High');
    setStatus('Active');
    setTargetDate('');
  };

  const saveCustomGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { title, description, category, priority, status, targetDate };
    try {
      const result = await mutateWithOfflineQueue({
        userId,
        entityType: 'goal',
        method: editingId ? 'PATCH' : 'POST',
        url: editingId ? `/api/v1/goals/${editingId}` : '/api/v1/goals',
        entityId: editingId,
        baseUpdatedAt: editingUpdatedAt,
        payload,
        label: title || 'Goal',
      });
      if (result.queued) {
        const updated = [
          {
            id: `local-${Date.now()}`,
            ...payload,
            priority: priority as CareerGoal['priority'],
            status: status as CareerGoal['status'],
            progressPct: 0,
            milestones: [],
          },
          ...customItems,
        ];
        setCustomItems(updated);
        if (userId) await cacheSnapshot(userId, 'goals', { items: updated });
        toast.info('Saved offline — will sync when online');
      } else {
        toast.success(editingId ? 'Goal updated' : 'Goal created');
        await loadAll();
        onDataChanged();
      }
      resetCustomForm();
      setOpenAddCustom(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save goal.');
    }
  };

  const addMilestone = async (goalId: string) => {
    const mTitle = (milestoneInputs[goalId] ?? '').trim();
    if (!mTitle) return;
    const res = await authFetch(`/api/v1/goals/${goalId}/milestones`, {
      method: 'POST',
      body: JSON.stringify({ title: mTitle }),
    });
    if (!res.ok) {
      toast.error('Could not add milestone');
      return;
    }
    setMilestoneInputs((prev) => ({ ...prev, [goalId]: '' }));
    await loadAll();
    onDataChanged();
  };

  const toggleMilestone = async (goalId: string, milestoneId: string, isCompleted: boolean) => {
    const res = await authFetch(`/api/v1/goals/${goalId}/milestones/${milestoneId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isCompleted }),
    });
    if (!res.ok) return;
    await loadAll();
    onDataChanged();
  };

  const removeCustom = async (id: string) => {
    const res = await authFetch(`/api/v1/goals/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('Goal removed');
      await loadAll();
      onDataChanged();
    }
  };

  const totalCompletedConcepts = insights.reduce((s, i) => s + i.completedConcepts, 0);
  const totalConcepts = insights.reduce((s, i) => s + i.totalConcepts, 0);
  const totalTodayMinutes = insights.reduce((s, i) => s + i.todayMinutes, 0);
  const totalRevisionsDue = insights.reduce((s, i) => s + i.revisionDueConcepts, 0);
  const allWeakItems = insights.flatMap((ins) =>
    ins.weakConcepts.map((concept) => ({ goalTitle: ins.goal.title, concept })),
  );

  return (
    <div className="space-y-5 pb-20">
      <PageHeader
        title="Personal Goals & Daily Progress"
        subtitle="Your five personal long-term goals with ordered roadmaps, concept verification, daily plans, and reviews."
        action={
          <PrimaryButton onClick={() => setTab('tracker')}>
            <Plus className="w-4 h-4" /> Log Today
          </PrimaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#EAEEE9] dark:border-[#202621] pb-3">
        {(
          [
            { id: 'overview', label: 'My 5 Goals', icon: Target },
            { id: 'roadmaps', label: 'Roadmaps', icon: Compass },
            { id: 'daily-plan', label: 'Daily Plan', icon: CalendarClock },
            { id: 'tracker', label: 'Daily Tracker', icon: BookOpen },
            { id: 'reviews', label: 'Reviews', icon: BarChart3 },
            { id: 'custom', label: `Other Goals (${customItems.length})`, icon: Plus },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 h-11 px-4 rounded-xl text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                tab === t.id
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <SkeletonRows />
      ) : (
        <>
          {/* ── OVERVIEW: FIVE PERSONAL GOALS DASHBOARD ────────────── */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5">
                  <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Active Personal Goals</div>
                  <div className="text-3xl font-bold font-display tabular-nums mt-1.5">{goals.length}</div>
                </div>
                <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5">
                  <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Concepts Verified</div>
                  <div className="text-3xl font-bold font-display tabular-nums mt-1.5 text-[#4B8200] dark:text-[#B9FF62]">
                    {totalCompletedConcepts}/{totalConcepts}
                  </div>
                </div>
                <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5">
                  <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Logged Today ({today})</div>
                  <div className="text-3xl font-bold font-display tabular-nums mt-1.5">{totalTodayMinutes}m</div>
                </div>
                <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5">
                  <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Revisions Due</div>
                  <div className="text-3xl font-bold font-display tabular-nums mt-1.5 text-[#C2410C] dark:text-[#FF7A3D]">
                    {totalRevisionsDue}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {insights.map((ins) => (
                  <SurfaceCard key={ins.goal.id} className="p-6 flex flex-col justify-between gap-5">
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <h3 className="text-xl font-display font-bold leading-snug">{ins.goal.title}</h3>
                          <p className="text-sm leading-relaxed text-[#556157] dark:text-[#A4AEA6]">
                            {ins.goal.description}
                          </p>
                        </div>
                        <span className="text-2xl font-bold font-display tabular-nums text-[#4B8200] dark:text-[#B9FF62] shrink-0">
                          {ins.progressPct}%
                        </span>
                      </div>

                      <div className="h-2.5 rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                        <div
                          className="h-full bg-[#B9FF62] rounded-full transition-all"
                          style={{ width: `${ins.progressPct}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        <div>
                          <span className="text-[#58635A] dark:text-[#96A198]">Current stage:</span>{' '}
                          <span className="font-semibold">
                            {ins.currentStage
                              ? `Stage ${ins.currentStage.stageNumber}: ${ins.currentStage.title}`
                              : '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#58635A] dark:text-[#96A198]">Time invested:</span>{' '}
                          <span className="font-semibold tabular-nums">{ins.totalMinutes}m</span>
                        </div>
                        <div>
                          <span className="text-[#58635A] dark:text-[#96A198]">Completed / Pending:</span>{' '}
                          <span className="font-semibold tabular-nums">
                            {ins.completedConcepts} / {ins.pendingConcepts}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#58635A] dark:text-[#96A198]">Today:</span>{' '}
                          <span className="font-semibold tabular-nums">{ins.todayMinutes}m</span>
                        </div>
                      </div>

                      {ins.currentConcept && (
                        <div className="text-sm rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-4 space-y-1">
                          <div className="text-xs font-semibold uppercase tracking-wide text-[#556157] dark:text-[#96A198]">
                            Next Recommended Action
                          </div>
                          <div className="font-medium leading-relaxed">{ins.nextRecommendedAction}</div>
                        </div>
                      )}

                      {ins.weakConcepts.length > 0 && (
                        <div className="text-sm text-[#C2410C] dark:text-[#FF9D70] inline-flex items-center gap-2 font-medium">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>
                            {ins.weakConcepts.length} weak/revision concept(s):{' '}
                            {ins.weakConcepts.slice(0, 2).map((w) => w.title).join(', ')}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2.5 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
                      <PrimaryButton type="button" onClick={() => openGoalRoadmap(ins.goal.id)}>
                        <span>Open Roadmap</span>
                        <ArrowRight className="w-4 h-4" />
                      </PrimaryButton>
                      {ins.currentConcept && (
                        <SecondaryButton
                          type="button"
                          onClick={() => setSelectedConceptId(ins.currentConcept!.id)}
                        >
                          Open Current Concept
                        </SecondaryButton>
                      )}
                    </div>
                  </SurfaceCard>
                ))}
              </div>

              {allWeakItems.length > 0 && (
                <SurfaceCard className="p-5 space-y-3">
                  <div className="text-base font-semibold inline-flex items-center gap-2 text-[#C2410C] dark:text-[#FF9D70]">
                    <AlertTriangle className="w-5 h-5" />
                    <span>Upcoming Revisions &amp; Weak Areas ({allWeakItems.length})</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {allWeakItems.slice(0, 6).map(({ goalTitle, concept }) => (
                      <button
                        key={concept.id}
                        type="button"
                        onClick={() => setSelectedConceptId(concept.id)}
                        className="text-left rounded-xl border border-[#E2E7E1] dark:border-[#262C27] p-4 hover:border-[#FF7A3D]/60 transition cursor-pointer"
                      >
                        <div className="text-xs text-[#58635A] dark:text-[#96A198] truncate">{goalTitle}</div>
                        <div className="text-sm font-semibold truncate mt-1">{concept.title}</div>
                        <div className={`text-xs font-semibold mt-1.5 ${conceptStatusClass(concept.status)}`}>
                          {concept.status}
                          {concept.revisionDueDate ? ` · Due ${concept.revisionDueDate}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                </SurfaceCard>
              )}
            </div>
          )}

          {/* ── ROADMAPS: GOAL -> STAGE -> CONCEPT DRILL-DOWN ──────── */}
          {tab === 'roadmaps' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {goals.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSelectedGoalId(g.id)}
                      className={`h-10 px-4 rounded-xl text-sm font-semibold cursor-pointer ${
                        selectedGoal?.id === g.id
                          ? 'bg-[#101412] text-[#B9FF62] dark:bg-[#B9FF62] dark:text-[#0B0D0C]'
                          : 'border border-[#D4DBD3] dark:border-[#2C332D] text-[#3F4A41] dark:text-[#B8C2BA]'
                      }`}
                    >
                      {g.title}
                    </button>
                  ))}
                </div>
                {selectedGoal && (
                  <SecondaryButton type="button" onClick={() => setAddStageOpen(true)}>
                    <Plus className="w-4 h-4" /> Add Stage
                  </SecondaryButton>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-[#6E7A70] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    className={`${inputClass} pl-10 h-11 text-sm`}
                    value={roadmapQuery}
                    onChange={(e) => setRoadmapQuery(e.target.value)}
                    placeholder="Search stages, concepts, or outcomes..."
                  />
                </div>
                <select
                  className={`${inputClass} w-auto h-11 text-sm`}
                  value={roadmapStatusFilter}
                  onChange={(e) => setRoadmapStatusFilter(e.target.value as 'All' | ConceptStatus)}
                >
                  {['All', 'Not Started', 'In Progress', 'Practice Required', 'Assessment Pending', 'Completed', 'Revision Due'].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {selectedGoal && (
                <div className="space-y-3">
                  {selectedGoalStages.map((stage) => {
                    const q = roadmapQuery.trim().toLowerCase();
                    const allStageConcepts = concepts
                      .filter((c) => c.stageId === stage.id)
                      .sort((a, b) => a.sortOrder - b.sortOrder);
                    const stConcepts = allStageConcepts.filter((c) => {
                      const matchesStatus = roadmapStatusFilter === 'All' || c.status === roadmapStatusFilter;
                      const matchesQ =
                        !q ||
                        stage.title.toLowerCase().includes(q) ||
                        c.title.toLowerCase().includes(q) ||
                        c.expectedOutcome.toLowerCase().includes(q) ||
                        c.smallerConcepts.some((sc) => sc.toLowerCase().includes(q));
                      return matchesStatus && matchesQ;
                    });
                    if ((q || roadmapStatusFilter !== 'All') && stConcepts.length === 0) return null;
                    const doneCount = allStageConcepts.filter((c) => c.status === 'Completed').length;
                    const isOpen = expandedStageId === stage.id || Boolean(q) || roadmapStatusFilter !== 'All';

                    return (
                      <div
                        key={stage.id}
                        className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] overflow-hidden"
                      >
                        <div className="px-5 py-4 flex items-center justify-between gap-3 hover:bg-[#F8FAF7] dark:hover:bg-[#181C19]">
                          <button
                            type="button"
                            onClick={() => setExpandedStageId(isOpen ? '' : stage.id)}
                            className="flex-1 text-left flex items-center gap-3 min-w-0 cursor-pointer"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-5 h-5 shrink-0 text-[#4B8200] dark:text-[#B9FF62]" />
                            ) : (
                              <ChevronRight className="w-5 h-5 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="text-base font-bold leading-snug">
                                Stage {stage.stageNumber}: {stage.title}
                              </div>
                              <div className="text-sm text-[#58635A] dark:text-[#9AA39C] mt-0.5 leading-relaxed">
                                {stage.summary}
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-sm font-semibold tabular-nums text-[#556157] dark:text-[#A4AEA6]">
                              {doneCount}/{allStageConcepts.length} done
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStageId(stage.id);
                                setEditStageTitle(stage.title);
                                setEditStageSummary(stage.summary);
                              }}
                              aria-label="Edit stage"
                              className="p-2 text-[#6E7A70] hover:text-[#4B8200] dark:hover:text-[#B9FF62] cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {isOpen && (
                          <div className="border-t border-[#EAEEE9] dark:border-[#202621] p-4 space-y-3 bg-[#FAFBF9] dark:bg-[#101311]">
                            {stConcepts.map((c) => (
                              <div
                                key={c.id}
                                className="rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-4 flex flex-wrap items-center justify-between gap-4"
                              >
                                <div className="space-y-1.5 min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2.5">
                                    <span className="text-base font-semibold">{c.title}</span>
                                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                                      <span className={`w-2 h-2 rounded-full ${conceptDotClass(c.status)}`} />
                                      <span className={conceptStatusClass(c.status)}>{c.status}</span>
                                    </span>
                                  </div>
                                  <p className="text-sm leading-relaxed text-[#556157] dark:text-[#A4AEA6]">
                                    Outcome: {c.expectedOutcome}
                                  </p>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                  <span className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                                    {c.actualMinutes}m
                                  </span>
                                  <PrimaryButton
                                    type="button"
                                    onClick={() => setSelectedConceptId(c.id)}
                                  >
                                    Open / Done
                                  </PrimaryButton>
                                </div>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => setAddConceptStageId(stage.id)}
                              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4B8200] dark:text-[#B9FF62] pt-1.5 cursor-pointer hover:underline"
                            >
                              <Plus className="w-4 h-4" /> Add concept to Stage {stage.stageNumber}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── DAILY PLAN TAB ─────────────────────────────────────── */}
          {tab === 'daily-plan' && (
            <GoalDailyPlanTab
              insights={insights}
              dailyLogs={dailyLogs}
              dailyPlan={pgState?.dailyPlan || null}
              onSavePlan={handleSaveDailyPlan}
              onOpenConcept={(cid) => setSelectedConceptId(cid)}
            />
          )}

          {/* ── DAILY TRACKER TAB ──────────────────────────────────── */}
          {tab === 'tracker' && (
            <GoalDailyTrackerTab
              goals={goals}
              dailyLogs={dailyLogs}
              onSaveLog={handleSaveDailyLog}
            />
          )}

          {/* ── REVIEWS TAB (DAILY / WEEKLY / MONTHLY) ─────────────── */}
          {tab === 'reviews' && (
            <GoalReviewsTab
              goals={goals}
              concepts={concepts}
              dailyLogs={dailyLogs}
              verifications={verifications}
              dailyPlan={pgState?.dailyPlan || null}
              onSavePlan={handleSaveDailyPlan}
            />
          )}

          {/* ── OTHER / CUSTOM CAREER GOALS (PRESERVED) ────────────── */}
          {tab === 'custom' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <PrimaryButton
                  type="button"
                  onClick={() => {
                    resetCustomForm();
                    setOpenAddCustom(true);
                  }}
                >
                  <Plus className="w-4 h-4" /> New Custom Goal
                </PrimaryButton>
              </div>
              {customItems.length === 0 ? (
                <SurfaceCard className="p-8 text-center text-sm text-[#58635A] dark:text-[#9AA39C]">
                  No additional custom goals yet. Your five core personal goals live inside the “My 5 Goals” tab.
                </SurfaceCard>
              ) : (
                customItems.map((g) => (
                  <SurfaceCard key={g.id} className="p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold">{g.title}</h3>
                        <div className="mt-1 text-sm text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                          {g.priority} · {g.category} · {g.status}
                          {g.targetDate ? ` · Target ${formatShortDate(g.targetDate)}` : ''} · {g.progressPct}% complete
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          onClick={() => {
                            setEditingId(g.id);
                            setEditingUpdatedAt((g as CareerGoal & { updatedAt?: string }).updatedAt || null);
                            setTitle(g.title);
                            setDescription(g.description || '');
                            setCategory(g.category || 'Career');
                            setPriority(g.priority || 'High');
                            setStatus(g.status || 'Active');
                            setTargetDate(g.targetDate || '');
                            setOpenAddCustom(true);
                          }}
                          aria-label="Edit goal"
                          className="p-2 text-[#7A857C] hover:text-[#B9FF62] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button onClick={() => removeCustom(g.id)} aria-label="Delete goal" className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {g.description && <p className="mt-2 text-sm text-[#4F5B51] dark:text-[#B4BEB6]">{g.description}</p>}
                    <div className="mt-3 space-y-1.5">
                      {g.milestones.map((m) => (
                        <button
                          key={m.id}
                          onClick={() => toggleMilestone(g.id, m.id, !m.isCompleted)}
                          className="w-full flex items-center gap-2 text-left text-sm cursor-pointer"
                        >
                          {m.isCompleted ? <CheckCircle2 className="w-4 h-4 text-[#B9FF62]" /> : <Circle className="w-4 h-4 text-[#6E7A70]" />}
                          <span className={m.isCompleted ? 'line-through text-[#6E7A70]' : ''}>{m.title}</span>
                        </button>
                      ))}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <input
                        className={inputClass}
                        value={milestoneInputs[g.id] ?? ''}
                        onChange={(e) => setMilestoneInputs((prev) => ({ ...prev, [g.id]: e.target.value }))}
                        placeholder="Add milestone step..."
                      />
                      <SecondaryButton onClick={() => addMilestone(g.id)}>Add</SecondaryButton>
                    </div>
                  </SurfaceCard>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* Concept Learning & Done Verification Modal */}
      <ConceptDetailModal
        concept={selectedConcept}
        goalKey={selectedConceptGoal?.goalKey || ''}
        goalTitle={selectedConceptGoal?.title || ''}
        verifications={verifications}
        onClose={() => setSelectedConceptId(null)}
        onPatchConcept={handlePatchConcept}
        onDeleteConcept={handleDeleteConcept}
        onVerifyConcept={handleVerifyConcept}
      />

      {/* Add Stage Modal */}
      <Modal open={addStageOpen} onClose={() => setAddStageOpen(false)} title="Add Roadmap Stage">
        <form onSubmit={handleAddStage} className="space-y-3">
          <Field label="Stage Title *">
            <input className={inputClass} value={stageTitle} onChange={(e) => setStageTitle(e.target.value)} required placeholder="e.g. Capstone Projects" />
          </Field>
          <Field label="Summary">
            <textarea className={textareaClass} value={stageSummary} onChange={(e) => setStageSummary(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setAddStageOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Add Stage</PrimaryButton>
          </div>
        </form>
      </Modal>

      {/* Edit Stage Modal */}
      <Modal open={Boolean(editingStageId)} onClose={() => setEditingStageId(null)} title="Edit Roadmap Stage">
        <form onSubmit={handlePatchStage} className="space-y-3">
          <Field label="Stage Title *">
            <input className={inputClass} value={editStageTitle} onChange={(e) => setEditStageTitle(e.target.value)} required />
          </Field>
          <Field label="Summary">
            <textarea className={textareaClass} value={editStageSummary} onChange={(e) => setEditStageSummary(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setEditingStageId(null)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Save Stage</PrimaryButton>
          </div>
        </form>
      </Modal>

      {/* Add Concept Modal */}
      <Modal open={Boolean(addConceptStageId)} onClose={() => setAddConceptStageId(null)} title="Add Custom Concept">
        <form onSubmit={handleAddConcept} className="space-y-3">
          <Field label="Concept Title *">
            <input className={inputClass} value={cTitle} onChange={(e) => setCTitle(e.target.value)} required />
          </Field>
          <Field label="Simple Explanation">
            <textarea className={textareaClass} value={cExplain} onChange={(e) => setCExplain(e.target.value)} />
          </Field>
          <Field label="What should I be able to do after completing this concept? *">
            <textarea className={textareaClass} value={cOutcome} onChange={(e) => setCOutcome(e.target.value)} required />
          </Field>
          <Field label="Practical Exercise (optional)">
            <input className={inputClass} value={cExercise} onChange={(e) => setCExercise(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setAddConceptStageId(null)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Add Concept</PrimaryButton>
          </div>
        </form>
      </Modal>

      {/* Custom Goal Modal */}
      <Modal open={openAddCustom} onClose={() => { setOpenAddCustom(false); resetCustomForm(); }} title={editingId ? 'Edit Goal' : 'Create Custom Goal'}>
        <form onSubmit={saveCustomGoal} className="space-y-4">
          <Field label="Goal Title">
            <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required />
          </Field>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Category"><input className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)} /></Field>
            <Field label="Priority">
              <select className={inputClass} value={priority} onChange={(e) => setPriority(e.target.value)}>
                {['Low', 'Medium', 'High', 'Critical'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
                {['Active', 'Paused', 'Completed', 'Archived'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Target Date"><input type="date" className={inputClass} value={targetDate} onChange={(e) => setTargetDate(e.target.value)} /></Field>
          </div>
          <Field label="Description"><textarea className={textareaClass} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenAddCustom(false); resetCustomForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingId ? 'Save Changes' : 'Save Goal'}</PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
