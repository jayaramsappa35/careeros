import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Compass,
  FileText,
  GitBranch,
  Layers,
  Pencil,
  Play,
  Plus,
  Search,
  Target,
  Trash2,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import {
  computeGoalContinuity,
  computeGoalInsights,
  computeLastCompletedConcept,
  computeResumeTarget,
  getTodayInTimezone,
} from '../lib/personalGoalsEngine.ts';
import {
  enqueuePgMutation,
  mirrorPersonalGoalsSnapshot,
} from '../lib/personalGoalsOfflineSync.ts';
import {
  cacheSnapshot,
  fetchWithOfflineCache,
  mutateWithOfflineQueue,
} from '../lib/syncEngine.ts';
import type { CareerGoal } from '../types/career.ts';
import type {
  ConceptStatus,
  GoalConceptRecord,
  GoalDailyLogRecord,
  GoalDailyPlanRecord,
  PersonalGoalsState,
} from '../types/personalGoals.ts';
import {
  ConfirmModal,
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
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import { RoadmapSkillBreakdown } from '../components/goals/RoadmapSkillBreakdown.tsx';
import {
  getConceptSkillStats,
  getStageSkillBreakdown,
  subtopicCheckKey,
} from '../lib/skillProgress.ts';
import { getDeepPracticeGuide } from '../data/personalGoals/deepPractice.ts';
import { handleLocalPersonalGoalsRequest } from '../lib/localPersonalGoalsApi.ts';

function normalizePgState(raw: Partial<PersonalGoalsState> | null | undefined): PersonalGoalsState {
  return {
    goals: Array.isArray(raw?.goals) ? raw.goals : [],
    archivedGoals: Array.isArray(raw?.archivedGoals) ? raw.archivedGoals : [],
    customGoals: Array.isArray(raw?.customGoals) ? raw.customGoals : [],
    stages: Array.isArray(raw?.stages) ? raw.stages : [],
    concepts: Array.isArray(raw?.concepts) ? raw.concepts : [],
    verifications: Array.isArray(raw?.verifications) ? raw.verifications : [],
    dailyLogs: Array.isArray(raw?.dailyLogs) ? raw.dailyLogs : [],
    dailyPlan: raw?.dailyPlan ?? null,
    source: raw?.source,
  };
}

type GoalsTab =
  | 'overview'
  | 'roadmaps'
  | 'concepts-notes'
  | 'system-design'
  | 'daily-plan'
  | 'tracker'
  | 'reviews'
  | 'custom';

function normalizeGoalsTab(qp: string | null): GoalsTab {
  if (
    qp === 'roadmaps' ||
    qp === 'concepts-notes' ||
    qp === 'system-design' ||
    qp === 'daily-plan' ||
    qp === 'tracker' ||
    qp === 'reviews' ||
    qp === 'custom'
  ) {
    return qp;
  }
  return 'overview';
}

export function GoalsPage({ onDataChanged }: { onDataChanged: () => void }) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<GoalsTab>(() => normalizeGoalsTab(searchParams.get('tab')));
  const [pgState, setPgState] = useState<PersonalGoalsState | null>(null);
  const [customItems, setCustomItems] = useState<CareerGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Roadmap drill-down state
  const [selectedGoalId, setSelectedGoalId] = useState<string>('');
  const [expandedStageId, setExpandedStageId] = useState<string>('');
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);
  const [expandedSkillConceptIds, setExpandedSkillConceptIds] = useState<Record<string, boolean>>({});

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
  const [roadmapTypeFilter, setRoadmapTypeFilter] = useState<'all' | 'concepts' | 'projects' | 'papers'>('all');
  const [expandAllStages, setExpandAllStages] = useState(false);
  const [notesQuery, setNotesQuery] = useState('');
  const [notesGoalFilter, setNotesGoalFilter] = useState<string>('ALL');
  const [notesOnlyWithContent, setNotesOnlyWithContent] = useState(false);

  const [addConceptStageId, setAddConceptStageId] = useState<string | null>(null);
  const [cTitle, setCTitle] = useState('');
  const [cExplain, setCExplain] = useState('');
  const [cOutcome, setCOutcome] = useState('');
  const [cExercise, setCExercise] = useState('');

  // Dynamic personal goal CRUD / archive / delete state
  const [pgGoalModalOpen, setPgGoalModalOpen] = useState(false);
  const [editingPgGoalId, setEditingPgGoalId] = useState<string | null>(null);
  const [pgTitle, setPgTitle] = useState('');
  const [pgDescription, setPgDescription] = useState('');
  const [pgCategory, setPgCategory] = useState('Personal Goal');
  const [pgPriority, setPgPriority] = useState<'Critical' | 'High' | 'Medium' | 'Low'>('High');
  const [pgStatus, setPgStatus] = useState<'Active' | 'Paused' | 'Completed'>('Active');
  const [pgTargetDate, setPgTargetDate] = useState('');
  const [pgInitialStage, setPgInitialStage] = useState('Stage 1: Foundations');
  const [deleteGoalTarget, setDeleteGoalTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleteStageTarget, setDeleteStageTarget] = useState<{ id: string; title: string } | null>(null);
  const [showArchived, setShowArchived] = useState(false);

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
      const stateUrl = `/api/v1/personal-goals/state?date=${encodeURIComponent(today)}`;
      const [pgRes, legacyRes] = await Promise.all([
        authFetch(stateUrl),
        fetchWithOfflineCache<{ items: CareerGoal[] }>(userId, 'goals', '/api/v1/goals').catch(() => ({
          data: { items: [] as CareerGoal[] },
          fromCache: true,
          cachedAt: null,
        })),
      ]);

      let pgData: PersonalGoalsState;
      if (!pgRes.ok) {
        const localRes = await handleLocalPersonalGoalsRequest(
          userId || 'local-user',
          'GET',
          '/api/v1/personal-goals/state',
          {},
        );
        pgData = normalizePgState(localRes ? ((await localRes.json()) as Partial<PersonalGoalsState>) : null);
      } else {
        pgData = normalizePgState((await pgRes.json()) as Partial<PersonalGoalsState>);
        if (pgRes.headers.get('x-careeros-source') !== 'local-db') {
          mirrorPersonalGoalsSnapshot(userId, pgData).catch(() => {});
        }
      }

      setPgState(pgData);
      setSelectedGoalId((prev) => prev || pgData.goals[0]?.id || '');

      const personalIds = new Set(pgData.goals.map((g) => g.id));
      const allLegacy = Array.isArray(legacyRes?.data?.items) ? legacyRes.data.items : [];
      setCustomItems(allLegacy.filter((g) => !personalIds.has(g.id)));
      setError('');
    } catch (err) {
      try {
        const localRes = await handleLocalPersonalGoalsRequest(
          userId || 'local-user',
          'GET',
          '/api/v1/personal-goals/state',
          {},
        );
        const fallbackData = normalizePgState(
          localRes ? ((await localRes.json()) as Partial<PersonalGoalsState>) : null,
        );
        setPgState(fallbackData);
        setSelectedGoalId((prev) => prev || fallbackData.goals[0]?.id || '');
        setError('');
      } catch {
        setError(err instanceof Error ? err.message : 'Unable to load goals.');
      }
    } finally {
      setLoading(false);
    }
  }, [userId, today]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Live refresh when timer prompt, Focus Timer, or 24h timeline updates goals/minutes
  useEffect(() => {
    const refresh = () => {
      void loadAll();
    };
    window.addEventListener('careeros-goals-updated', refresh);
    window.addEventListener('careeros-time-tracker-updated', refresh);
    return () => {
      window.removeEventListener('careeros-goals-updated', refresh);
      window.removeEventListener('careeros-time-tracker-updated', refresh);
    };
  }, [loadAll]);

  // Sync URL ?tab=... changes (e.g. clicking sidebar sub-items)
  useEffect(() => {
    const nextTab = normalizeGoalsTab(searchParams.get('tab'));
    setTab(nextTab);
  }, [searchParams]);

  const selectTab = (next: GoalsTab) => {
    setTab(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'overview') nextParams.delete('tab');
    else nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: true });
  };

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
  const archivedGoals = pgState?.archivedGoals || [];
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
  const systemDesignGoal = useMemo(
    () =>
      goals.find(
        (g) =>
          g.goalKey === 'goal-system-design' ||
          (g.category || '').toLowerCase() === 'system design' ||
          (g.title || '').toLowerCase().includes('system design'),
      ) || null,
    [goals],
  );

  const activeRoadmapGoal =
    tab === 'system-design' ? systemDesignGoal : selectedGoal;

  const selectedGoalStages = useMemo(
    () =>
      activeRoadmapGoal
        ? stages
            .filter((s) => s.goalId === activeRoadmapGoal.id)
            .sort((a, b) => a.sortOrder - b.sortOrder || a.stageNumber - b.stageNumber)
        : [],
    [activeRoadmapGoal, stages],
  );

  const activeContinuity = useMemo(
    () =>
      activeRoadmapGoal
        ? computeGoalContinuity({
            goal: activeRoadmapGoal,
            stages,
            concepts,
            verifications,
            todayStr: today,
          })
        : null,
    [activeRoadmapGoal, stages, concepts, verifications, today],
  );

  const autoExpandedGoalRef = React.useRef<string>('');
  useEffect(() => {
    if (!activeRoadmapGoal || selectedGoalStages.length === 0) return;
    if (autoExpandedGoalRef.current === activeRoadmapGoal.id) return;
    autoExpandedGoalRef.current = activeRoadmapGoal.id;
    const targetStageId = activeContinuity?.currentStage?.id || selectedGoalStages[0]?.id || '';
    if (targetStageId) setExpandedStageId(targetStageId);
  }, [activeRoadmapGoal, selectedGoalStages, activeContinuity]);

  const selectedConcept = selectedConceptId
    ? concepts.find((c) => c.id === selectedConceptId) || null
    : null;
  const selectedConceptGoal = selectedConcept
    ? goals.find((g) => g.id === selectedConcept.goalId) || null
    : null;

  const selectedConceptOrderedList = useMemo(() => {
    if (!selectedConcept) return [];
    const goalStages = stages
      .filter((s) => s.goalId === selectedConcept.goalId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.stageNumber - b.stageNumber);
    const list: GoalConceptRecord[] = [];
    for (const st of goalStages) {
      const stItems = concepts
        .filter((c) => c.stageId === st.id)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      list.push(...stItems);
    }
    return list;
  }, [selectedConcept, stages, concepts]);

  const selectedConceptIdx = selectedConcept
    ? selectedConceptOrderedList.findIndex((c) => c.id === selectedConcept.id)
    : -1;
  const prevConceptItem =
    selectedConceptIdx > 0 ? selectedConceptOrderedList[selectedConceptIdx - 1] : null;
  const nextConceptItem =
    selectedConceptIdx >= 0 && selectedConceptIdx < selectedConceptOrderedList.length - 1
      ? selectedConceptOrderedList[selectedConceptIdx + 1]
      : null;
  const selectedConceptStage = selectedConcept
    ? stages.find((s) => s.id === selectedConcept.stageId) || null
    : null;
  const conceptPositionLabel =
    selectedConceptIdx >= 0
      ? `${selectedConceptStage ? `Stage ${selectedConceptStage.stageNumber} · ` : ''}${selectedConceptIdx + 1} of ${selectedConceptOrderedList.length}`
      : '';

  const handleNavigateConcept = useCallback(
    (targetId: string) => {
      setSelectedConceptId(targetId);
      const target = concepts.find((c) => c.id === targetId);
      if (target) {
        setExpandedStageId(target.stageId);
      }
    },
    [concepts],
  );

  const openGoalRoadmap = (goalId: string) => {
    setSelectedGoalId(goalId);
    autoExpandedGoalRef.current = goalId;
    const goalObj = goals.find((g) => g.id === goalId);
    const goalCont = goalObj
      ? computeGoalContinuity({
          goal: goalObj,
          stages,
          concepts,
          verifications,
          todayStr: today,
        })
      : null;
    const firstStage = stages
      .filter((s) => s.goalId === goalId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.stageNumber - b.stageNumber)[0];
    const targetStageId = goalCont?.currentStage?.id || firstStage?.id;
    if (targetStageId) setExpandedStageId(targetStageId);
    selectTab('roadmaps');
  };

  // Concept & Stage API mutations
  const handlePatchConcept = async (id: string, patch: Record<string, unknown>) => {
    const path = `/api/v1/personal-goals/concepts/${encodeURIComponent(id)}`;
    const res = await authFetch(path, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      toast.error('Could not update concept.');
      return;
    }
    if (res.headers.get('x-careeros-source') === 'local-db') {
      await enqueuePgMutation(userId, { method: 'PATCH', path, body: patch, label: 'Concept update' });
      toast.info('Saved offline — will sync when online');
    } else {
      toast.success('Concept updated.');
    }
    await loadAll();
    onDataChanged();
  };

  const handleToggleSubtopicSkill = async (concept: GoalConceptRecord, idx: number) => {
    const key = subtopicCheckKey(idx);
    const prevChecks =
      concept.dsaStats?.milestoneChecks && typeof concept.dsaStats.milestoneChecks === 'object'
        ? concept.dsaStats.milestoneChecks
        : {};
    const nextVal = !prevChecks[key];
    const nextChecks = { ...prevChecks, [key]: nextVal };
    const nextStatus: ConceptStatus =
      nextVal && concept.status === 'Not Started' ? 'In Progress' : concept.status;

    setPgState((prev) =>
      prev
        ? {
            ...prev,
            concepts: prev.concepts.map((item) =>
              item.id === concept.id
                ? {
                    ...item,
                    status: nextStatus,
                    dsaStats: { ...(item.dsaStats || {}), milestoneChecks: nextChecks },
                  }
                : item,
            ),
          }
        : prev,
    );

    const patch: Record<string, unknown> = {
      dsaStats: { ...(concept.dsaStats || {}), milestoneChecks: nextChecks },
    };
    if (nextStatus !== concept.status) {
      patch.status = nextStatus;
    }

    const path = `/api/v1/personal-goals/concepts/${encodeURIComponent(concept.id)}`;
    const res = await authFetch(path, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      toast.error('Could not save skill progress.');
      await loadAll();
      return;
    }
    if (res.headers.get('x-careeros-source') === 'local-db') {
      await enqueuePgMutation(userId, { method: 'PATCH', path, body: patch, label: 'Skill check' });
    }
    onDataChanged();
  };

  const handleDeleteConcept = async (id: string) => {
    const path = `/api/v1/personal-goals/concepts/${encodeURIComponent(id)}`;
    const res = await authFetch(path, {
      method: 'DELETE',
    });
    if (!res.ok) {
      toast.error('Could not delete concept.');
      return;
    }
    if (res.headers.get('x-careeros-source') === 'local-db') {
      await enqueuePgMutation(userId, { method: 'DELETE', path, label: 'Delete concept' });
      toast.info('Removed offline — will sync when online');
    } else {
      toast.success('Concept removed.');
    }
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
      const path = `/api/v1/personal-goals/concepts/${encodeURIComponent(id)}/verify`;
      const res = await authFetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) return { error: data.error || 'Verification failed.' };
      if (res.headers.get('x-careeros-source') === 'local-db') {
        await enqueuePgMutation(userId, { method: 'POST', path, body: payload, label: 'Concept verification' });
        toast.info('Verification saved offline — will sync when online');
      } else {
        toast.success(`Concept status updated: ${data.verification?.resultingStatus}`);
      }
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
    const payload = {
      goalId: selectedGoal.id,
      title: stageTitle.trim(),
      summary: stageSummary.trim(),
    };
    const res = await authFetch('/api/v1/personal-goals/stages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      toast.error('Could not add stage.');
      return;
    }
    if (res.headers.get('x-careeros-source') === 'local-db') {
      await enqueuePgMutation(userId, { method: 'POST', path: '/api/v1/personal-goals/stages', body: payload, label: 'Add stage' });
      toast.info('Saved offline — will sync when online');
    } else {
      toast.success('Stage added to roadmap.');
    }
    setStageTitle('');
    setStageSummary('');
    setAddStageOpen(false);
    await loadAll();
  };

  const handlePatchStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStageId || !editStageTitle.trim()) return;
    const path = `/api/v1/personal-goals/stages/${encodeURIComponent(editingStageId)}`;
    const payload = {
      title: editStageTitle.trim(),
      summary: editStageSummary.trim(),
    };
    const res = await authFetch(path, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      toast.error('Could not update stage.');
      return;
    }
    if (res.headers.get('x-careeros-source') === 'local-db') {
      await enqueuePgMutation(userId, { method: 'PATCH', path, body: payload, label: 'Update stage' });
      toast.info('Saved offline — will sync when online');
    } else {
      toast.success('Stage updated.');
    }
    setEditingStageId(null);
    await loadAll();
  };

  const resetPgGoalForm = () => {
    setEditingPgGoalId(null);
    setPgTitle('');
    setPgDescription('');
    setPgCategory('Personal Goal');
    setPgPriority('High');
    setPgStatus('Active');
    setPgTargetDate('');
    setPgInitialStage('Stage 1: Foundations');
  };

  const handleSavePgGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pgTitle.trim()) return;
    if (editingPgGoalId) {
      const path = `/api/v1/personal-goals/goals/${encodeURIComponent(editingPgGoalId)}`;
      const payload = {
        title: pgTitle.trim(),
        description: pgDescription.trim(),
        category: pgCategory.trim() || 'Personal Goal',
        priority: pgPriority,
        status: pgStatus,
        targetDate: pgTargetDate,
      };
      const res = await authFetch(path, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || 'Could not update goal.');
        return;
      }
      toast.success('Goal updated.');
    } else {
      const payload = {
        title: pgTitle.trim(),
        description: pgDescription.trim(),
        category: pgCategory.trim() || 'Personal Goal',
        priority: pgPriority,
        targetDate: pgTargetDate,
        initialStageTitle: pgInitialStage.trim() || 'Stage 1: Foundations',
      };
      const res = await authFetch('/api/v1/personal-goals/goals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || 'Could not create goal.');
        return;
      }
      const created = await res.json().catch(() => ({}));
      if (created?.goal?.id) setSelectedGoalId(created.goal.id);
      toast.success('New learning goal created.');
    }
    setPgGoalModalOpen(false);
    resetPgGoalForm();
    await loadAll();
    onDataChanged();
  };

  const handleArchivePgGoal = async (goalId: string, archive: boolean) => {
    const res = await authFetch(`/api/v1/personal-goals/goals/${encodeURIComponent(goalId)}/archive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archive }),
    });
    if (!res.ok) {
      toast.error(archive ? 'Could not archive goal.' : 'Could not restore goal.');
      return;
    }
    toast.success(archive ? 'Goal archived.' : 'Goal restored to active list.');
    if (archive && selectedGoalId === goalId) setSelectedGoalId('');
    await loadAll();
    onDataChanged();
  };

  const handleConfirmDeletePgGoal = async () => {
    if (!deleteGoalTarget) return;
    const res = await authFetch(`/api/v1/personal-goals/goals/${encodeURIComponent(deleteGoalTarget.id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      toast.error('Could not delete goal.');
      return;
    }
    toast.success('Goal deleted.');
    if (selectedGoalId === deleteGoalTarget.id) setSelectedGoalId('');
    setDeleteGoalTarget(null);
    await loadAll();
    onDataChanged();
  };

  const handleConfirmDeleteStage = async () => {
    if (!deleteStageTarget) return;
    const res = await authFetch(`/api/v1/personal-goals/stages/${encodeURIComponent(deleteStageTarget.id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      toast.error('Could not delete stage.');
      return;
    }
    toast.success('Stage deleted.');
    setDeleteStageTarget(null);
    await loadAll();
    onDataChanged();
  };

  const handleMoveStage = async (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= selectedGoalStages.length) return;
    const reordered = selectedGoalStages.slice();
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    const res = await authFetch('/api/v1/personal-goals/stages/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: reordered.map((s) => s.id) }),
    });
    if (!res.ok) {
      toast.error('Could not reorder stages.');
      return;
    }
    await loadAll();
  };

  const handleMoveConcept = async (stageConcepts: typeof concepts, idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= stageConcepts.length) return;
    const reordered = stageConcepts.slice();
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    const res = await authFetch('/api/v1/personal-goals/concepts/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: reordered.map((c) => c.id) }),
    });
    if (!res.ok) {
      toast.error('Could not reorder concepts.');
      return;
    }
    await loadAll();
  };

  const handleAddConcept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGoal || !addConceptStageId || !cTitle.trim() || !cOutcome.trim()) return;
    const payload = {
      goalId: selectedGoal.id,
      stageId: addConceptStageId,
      title: cTitle.trim(),
      simpleExplanation: cExplain.trim(),
      expectedOutcome: cOutcome.trim(),
      exercises: cExercise.trim() ? [cExercise.trim()] : [],
    };
    const res = await authFetch('/api/v1/personal-goals/concepts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      toast.error('Could not add concept.');
      return;
    }
    if (res.headers.get('x-careeros-source') === 'local-db') {
      await enqueuePgMutation(userId, { method: 'POST', path: '/api/v1/personal-goals/concepts', body: payload, label: 'Add concept' });
      toast.info('Saved offline — will sync when online');
    } else {
      toast.success('Concept added.');
    }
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
    if (res.headers.get('x-careeros-source') === 'local-db') {
      await enqueuePgMutation(userId, { method: 'PUT', path: '/api/v1/personal-goals/daily-log', body: payload, label: `Daily log (${payload.logDate})` });
      toast.info('Log saved offline — will sync when online');
    } else {
      toast.success(`Saved daily log for ${payload.logDate}.`);
    }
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
    if (res.headers.get('x-careeros-source') === 'local-db') {
      await enqueuePgMutation(userId, { method: 'PUT', path: '/api/v1/personal-goals/daily-plan', body: plan, label: `Daily plan (${plan.planDate})` });
      toast.info('Plan saved offline — will sync when online');
    } else {
      toast.success('Daily plan saved.');
    }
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
  const lastCompleted = useMemo(() => computeLastCompletedConcept(concepts), [concepts]);
  const resumeConcept = useMemo(() => computeResumeTarget(concepts), [concepts]);
  const overviewFocusGoal = useMemo(() => {
    if (resumeConcept) {
      return goals.find((g) => g.id === resumeConcept.goalId) || goals[0] || null;
    }
    return goals.find((g) => g.goalKey === 'goal-ai-engineer') || goals[0] || null;
  }, [goals, resumeConcept]);
  const overviewContinuity = useMemo(
    () =>
      overviewFocusGoal
        ? computeGoalContinuity({
            goal: overviewFocusGoal,
            stages,
            concepts,
            verifications,
            todayStr: today,
          })
        : null,
    [overviewFocusGoal, stages, concepts, verifications, today],
  );
  const unfinishedPlanTasks = (pgState?.dailyPlan?.items || []).filter((it) => !it.done);
  const resumeNotePreview =
    overviewContinuity?.lastSavedNotes?.preview ||
    resumeConcept?.learningNotes?.whatILearned?.trim() ||
    resumeConcept?.learningNotes?.nextAction?.trim() ||
    resumeConcept?.expectedOutcome?.trim() ||
    '';

  return (
    <div className="space-y-6 pb-24">
      <PageHeader
        title="Personal Goals & Daily Progress"
        subtitle="Create, organize, and track your custom learning goals with flexible roadmaps, concept verification, daily plans, and reviews."
        action={
          <div className="flex flex-wrap gap-2.5">
            <SecondaryButton
              type="button"
              onClick={() => {
                resetPgGoalForm();
                setPgGoalModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" /> New Goal
            </SecondaryButton>
            <PrimaryButton onClick={() => selectTab('tracker')}>
              <Plus className="w-4 h-4" /> Log Today
            </PrimaryButton>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* Navigation Tabs */}
      <div className="flex overflow-x-auto flex-nowrap sm:flex-wrap gap-2 border-b border-[#EAEEE9] dark:border-[#202621] pb-3.5 -mx-1 px-1">
        {(
          [
            { id: 'overview', label: `Add / Edit Goals (${goals.length})`, icon: Target },
            { id: 'roadmaps', label: 'Learning Roadmaps', icon: Compass },
            { id: 'concepts-notes', label: 'Concepts & Notes', icon: FileText },
            { id: 'system-design', label: 'System Design', icon: Layers },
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
              onClick={() => selectTab(t.id)}
              className={`inline-flex items-center gap-2 min-h-[46px] px-5 rounded-xl text-[15px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                tab === t.id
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

      {loading ? (
        <SkeletonRows />
      ) : (
        <>
          {/* ── OVERVIEW: FIVE PERSONAL GOALS DASHBOARD ────────────── */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
                <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 sm:p-6">
                  <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Active Personal Goals</div>
                  <div className="text-3xl sm:text-4xl font-bold font-display tabular-nums mt-2">{goals.length}</div>
                </div>
                <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 sm:p-6">
                  <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Concepts Verified</div>
                  <div className="text-3xl sm:text-4xl font-bold font-display tabular-nums mt-2 text-[#4B8200] dark:text-[#B9FF62]">
                    {totalCompletedConcepts}/{totalConcepts}
                  </div>
                </div>
                <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 sm:p-6">
                  <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Logged Today ({today})</div>
                  <div className="text-3xl sm:text-4xl font-bold font-display tabular-nums mt-2">{totalTodayMinutes}m</div>
                </div>
                <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 sm:p-6">
                  <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Revisions Due</div>
                  <div className="text-3xl sm:text-4xl font-bold font-display tabular-nums mt-2 text-[#C2410C] dark:text-[#FF7A3D]">
                    {totalRevisionsDue}
                  </div>
                </div>
              </div>

              {(lastCompleted || resumeConcept || overviewContinuity || unfinishedPlanTasks.length > 0) && (
                <SurfaceCard className="p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-lg sm:text-xl font-bold font-display">Where You Left Off</div>
                      {overviewContinuity?.currentStage && (
                        <div className="text-xs sm:text-sm text-[#58635A] dark:text-[#9AA39C] mt-0.5">
                          {overviewContinuity.goal.title} · Stage {overviewContinuity.currentStage.stageNumber}:{' '}
                          {overviewContinuity.currentStage.title}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2.5 w-full sm:w-auto">
                      {resumeConcept && (
                        <PrimaryButton
                          type="button"
                          onClick={() => setSelectedConceptId(resumeConcept.id)}
                          className="flex-1 sm:flex-initial"
                        >
                          <Play className="w-4 h-4" />
                          <span>Resume Concept</span>
                        </PrimaryButton>
                      )}
                      <SecondaryButton type="button" onClick={() => selectTab('daily-plan')} className="flex-1 sm:flex-initial">
                        Daily Plan ({unfinishedPlanTasks.length} left)
                      </SecondaryButton>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-4 sm:p-5 space-y-1.5">
                      <div className="text-xs uppercase tracking-wider font-semibold text-[#58635A] dark:text-[#9AA39C]">
                        Last Completed Concept
                      </div>
                      <div className="text-[15px] font-semibold leading-snug">
                        {lastCompleted ? lastCompleted.title : 'No concept verified yet'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-4 sm:p-5 space-y-1.5">
                      <div className="text-xs uppercase tracking-wider font-semibold text-[#58635A] dark:text-[#9AA39C]">
                        Current Concept{resumeConcept ? ` · ${resumeConcept.status}` : ''}
                      </div>
                      <div className="text-[15px] font-semibold leading-snug">
                        {resumeConcept ? resumeConcept.title : 'All concepts completed'}
                      </div>
                      {overviewContinuity?.nextRecommendedConcept &&
                        overviewContinuity.nextRecommendedConcept.id !== resumeConcept?.id && (
                          <button
                            type="button"
                            onClick={() => setSelectedConceptId(overviewContinuity.nextRecommendedConcept!.id)}
                            className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline text-left cursor-pointer"
                          >
                            Next up: {overviewContinuity.nextRecommendedConcept.title}
                          </button>
                        )}
                    </div>
                    <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-4 sm:p-5 space-y-1.5">
                      <div className="text-xs uppercase tracking-wider font-semibold text-[#58635A] dark:text-[#9AA39C]">
                        Last Saved Notes
                      </div>
                      <div className="text-[15px] font-semibold leading-snug">
                        {overviewContinuity?.lastSavedNotes
                          ? overviewContinuity.lastSavedNotes.concept.title
                          : 'No study notes saved yet'}
                      </div>
                      {resumeNotePreview && (
                        <div className="text-sm text-[#58635A] dark:text-[#9AA39C] leading-relaxed line-clamp-2">
                          {resumeNotePreview}
                        </div>
                      )}
                    </div>
                    <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-4 sm:p-5 space-y-1.5">
                      <div className="text-xs uppercase tracking-wider font-semibold text-[#58635A] dark:text-[#9AA39C]">
                        Assessment Results
                      </div>
                      <div className="text-[15px] font-semibold leading-snug">
                        {overviewContinuity?.latestAssessment
                          ? `${overviewContinuity.latestAssessment.conceptTitle}: ${overviewContinuity.latestAssessment.passed ? 'Passed' : 'Needs Review'}${overviewContinuity.latestAssessment.scorePct !== null ? ` (${overviewContinuity.latestAssessment.scorePct}%)` : ''}`
                          : 'No assessments recorded yet'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-4 sm:p-5 space-y-1.5">
                      <div className="text-xs uppercase tracking-wider font-semibold text-[#58635A] dark:text-[#9AA39C]">
                        Weak &amp; Revision Due
                      </div>
                      <div className="text-[15px] font-semibold leading-snug">
                        {allWeakItems.length > 0
                          ? `${allWeakItems.length} concept(s) — ${allWeakItems[0].concept.title}`
                          : 'No weak concepts flagged'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-4 sm:p-5 space-y-1.5">
                      <div className="text-xs uppercase tracking-wider font-semibold text-[#58635A] dark:text-[#9AA39C]">
                        Unfinished Tasks Today
                      </div>
                      <div className="text-[15px] font-semibold leading-snug">
                        {unfinishedPlanTasks.length > 0
                          ? `${unfinishedPlanTasks.length} remaining — next: ${unfinishedPlanTasks[0].title}`
                          : 'No pending plan tasks saved yet'}
                      </div>
                    </div>
                  </div>
                </SurfaceCard>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {insights.map((ins) => (
                  <SurfaceCard key={ins.goal.id} className="p-6 sm:p-7 flex flex-col justify-between gap-6">
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1.5 min-w-0">
                          <h3 className="text-[22px] sm:text-2xl font-display font-bold leading-snug">{ins.goal.title}</h3>
                          <p className="text-[15px] leading-relaxed text-[#556157] dark:text-[#A4AEA6]">
                            {ins.goal.description}
                          </p>
                        </div>
                        <span className="text-3xl font-bold font-display tabular-nums text-[#4B8200] dark:text-[#B9FF62] shrink-0">
                          {ins.progressPct}%
                        </span>
                      </div>

                      <div className="h-3 rounded-full bg-[#E8EDE7] dark:bg-[#232924] overflow-hidden">
                        <div
                          className="h-full bg-[#B9FF62] rounded-full transition-all"
                          style={{ width: `${ins.progressPct}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[15px] leading-relaxed">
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
                        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-4 sm:p-5 space-y-1.5">
                          <div className="text-sm font-semibold text-[#556157] dark:text-[#96A198]">
                            Next Recommended Action
                          </div>
                          <div className="text-[15px] font-medium leading-relaxed">{ins.nextRecommendedAction}</div>
                        </div>
                      )}

                      {ins.weakConcepts.length > 0 && (
                        <div className="text-[15px] text-[#C2410C] dark:text-[#FF9D70] flex items-start gap-2.5 font-medium leading-snug">
                          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                          <span>
                            {ins.weakConcepts.length} weak/revision concept(s):{' '}
                            {ins.weakConcepts.slice(0, 2).map((w) => w.title).join(', ')}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#EAEEE9] dark:border-[#202621]">
                      <div className="flex flex-wrap gap-2.5">
                        <PrimaryButton type="button" onClick={() => openGoalRoadmap(ins.goal.id)} className="flex-1 sm:flex-initial">
                          <span>Open Roadmap</span>
                          <ArrowRight className="w-4 h-4" />
                        </PrimaryButton>
                        {ins.currentConcept && (
                          <SecondaryButton
                            type="button"
                            onClick={() => setSelectedConceptId(ins.currentConcept!.id)}
                            className="flex-1 sm:flex-initial"
                          >
                            Current Concept
                          </SecondaryButton>
                        )}
                      </div>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPgGoalId(ins.goal.id);
                            setPgTitle(ins.goal.title);
                            setPgDescription(ins.goal.description || '');
                            setPgCategory(ins.goal.category || 'Personal Goal');
                            setPgPriority((ins.goal.priority as 'Critical' | 'High' | 'Medium' | 'Low') || 'High');
                            setPgStatus((ins.goal.status as 'Active' | 'Paused' | 'Completed') || 'Active');
                            setPgTargetDate(ins.goal.targetDate || '');
                            setPgGoalModalOpen(true);
                          }}
                          aria-label={`Edit ${ins.goal.title}`}
                          title="Edit goal"
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#6E7A70] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D] hover:text-[#4B8200] dark:hover:text-[#B9FF62] transition cursor-pointer"
                        >
                          <Pencil className="w-[18px] h-[18px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleArchivePgGoal(ins.goal.id, true)}
                          aria-label={`Archive ${ins.goal.title}`}
                          title="Archive goal"
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#6E7A70] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D] hover:text-[#D97706] dark:hover:text-[#FBBF24] transition cursor-pointer"
                        >
                          <Archive className="w-[18px] h-[18px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteGoalTarget({ id: ins.goal.id, title: ins.goal.title })}
                          aria-label={`Delete ${ins.goal.title}`}
                          title="Delete goal"
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#6E7A70] hover:bg-red-500/10 hover:text-red-500 transition cursor-pointer"
                        >
                          <Trash2 className="w-[18px] h-[18px]" />
                        </button>
                      </div>
                    </div>
                  </SurfaceCard>
                ))}
              </div>

              {archivedGoals.length > 0 && (
                <SurfaceCard className="p-5 sm:p-6 space-y-3.5">
                  <button
                    type="button"
                    onClick={() => setShowArchived((v) => !v)}
                    className="w-full min-h-[44px] flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="text-[15px] font-semibold inline-flex items-center gap-2.5 text-[#556157] dark:text-[#A4AEA6]">
                      <Archive className="w-5 h-5" />
                      <span>Archived Goals ({archivedGoals.length})</span>
                    </span>
                    {showArchived ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
                  </button>
                  {showArchived && (
                    <div className="space-y-2.5 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
                      {archivedGoals.map((ag) => (
                        <div
                          key={ag.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E7E1] dark:border-[#242A25] p-4"
                        >
                          <div className="min-w-0">
                            <div className="text-[15px] font-semibold truncate">{ag.title}</div>
                            <div className="text-sm text-[#58635A] dark:text-[#9AA39C] mt-0.5 tabular-nums">
                              {ag.category} · {ag.progressPct}% complete
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <SecondaryButton type="button" onClick={() => handleArchivePgGoal(ag.id, false)}>
                              <ArchiveRestore className="w-4 h-4" /> Restore
                            </SecondaryButton>
                            <button
                              type="button"
                              onClick={() => setDeleteGoalTarget({ id: ag.id, title: ag.title })}
                              aria-label={`Delete ${ag.title}`}
                              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#6E7A70] hover:bg-red-500/10 hover:text-red-500 transition cursor-pointer"
                            >
                              <Trash2 className="w-[18px] h-[18px]" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </SurfaceCard>
              )}

              {allWeakItems.length > 0 && (
                <SurfaceCard className="p-5 sm:p-6 space-y-4">
                  <div className="text-lg font-semibold inline-flex items-center gap-2.5 text-[#C2410C] dark:text-[#FF9D70]">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span>Upcoming Revisions &amp; Weak Areas ({allWeakItems.length})</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {allWeakItems.slice(0, 6).map(({ goalTitle, concept }) => (
                      <button
                        key={concept.id}
                        type="button"
                        onClick={() => setSelectedConceptId(concept.id)}
                        className="text-left rounded-xl border border-[#E2E7E1] dark:border-[#262C27] p-4 sm:p-5 min-h-[84px] hover:border-[#FF7A3D]/60 transition cursor-pointer"
                      >
                        <div className="text-sm text-[#58635A] dark:text-[#96A198] truncate">{goalTitle}</div>
                        <div className="text-[15px] font-semibold truncate mt-1">{concept.title}</div>
                        <div className={`text-sm font-semibold mt-1.5 tabular-nums ${conceptStatusClass(concept.status)}`}>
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

          {/* ── ROADMAPS & SYSTEM DESIGN: GOAL -> STAGE -> CONCEPT DRILL-DOWN ── */}
          {(tab === 'roadmaps' || tab === 'system-design') && (
            <div className="space-y-5">
              {tab === 'roadmaps' ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex overflow-x-auto flex-nowrap sm:flex-wrap gap-2 pb-1 -mx-1 px-1">
                    {goals.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setSelectedGoalId(g.id)}
                        className={`min-h-[46px] px-4 rounded-xl text-[15px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition ${
                          activeRoadmapGoal?.id === g.id
                            ? 'bg-[#101412] text-[#B9FF62] dark:bg-[#B9FF62] dark:text-[#0B0D0C]'
                            : 'border border-[#D4DBD3] dark:border-[#2C332D] text-[#3F4A41] dark:text-[#B8C2BA] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D]'
                        }`}
                      >
                        {g.title}
                      </button>
                    ))}
                  </div>
                  {activeRoadmapGoal && (
                    <SecondaryButton
                      type="button"
                      onClick={() => {
                        setSelectedGoalId(activeRoadmapGoal.id);
                        setAddStageOpen(true);
                      }}
                      className="w-full sm:w-auto shrink-0"
                    >
                      <Plus className="w-4 h-4" /> Add Stage
                    </SecondaryButton>
                  )}
                </div>
              ) : (
                <SurfaceCard className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold flex items-center gap-2">
                      <Layers className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
                      <span>{activeRoadmapGoal ? activeRoadmapGoal.title : 'System Design'}</span>
                    </h2>
                    <p className="text-sm text-[#58635A] dark:text-[#9AA39C]">
                      {activeRoadmapGoal
                        ? activeRoadmapGoal.description || 'Stage-by-stage scalability, distributed storage, caching, and architecture mastery.'
                        : 'Create a System Design goal to start tracking architecture stages and concepts.'}
                    </p>
                  </div>
                  {activeRoadmapGoal ? (
                    <SecondaryButton
                      type="button"
                      onClick={() => {
                        setSelectedGoalId(activeRoadmapGoal.id);
                        setAddStageOpen(true);
                      }}
                      className="w-full sm:w-auto shrink-0"
                    >
                      <Plus className="w-4 h-4" /> Add Stage
                    </SecondaryButton>
                  ) : (
                    <PrimaryButton
                      type="button"
                      onClick={() => {
                        resetPgGoalForm();
                        setPgTitle('System Design');
                        setPgCategory('System Design');
                        setPgGoalModalOpen(true);
                      }}
                    >
                      <Plus className="w-4 h-4" /> Create System Design Goal
                    </PrimaryButton>
                  )}
                </SurfaceCard>
              )}

              {activeRoadmapGoal && activeContinuity && (
                <SurfaceCard className="p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-base sm:text-lg font-bold font-display">
                        Learning Continuity · {activeContinuity.goal.title}
                      </div>
                      <div className="text-sm text-[#58635A] dark:text-[#9AA39C] mt-0.5">
                        {activeContinuity.currentStage
                          ? `Current Stage: Stage ${activeContinuity.currentStage.stageNumber} — ${activeContinuity.currentStage.title}`
                          : 'Ready to begin'}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {activeContinuity.currentStage && (
                        <SecondaryButton
                          type="button"
                          onClick={() => setExpandedStageId(activeContinuity.currentStage!.id)}
                        >
                          Jump to Current Stage
                        </SecondaryButton>
                      )}
                      {activeContinuity.currentConcept && (
                        <PrimaryButton
                          type="button"
                          onClick={() => {
                            if (activeContinuity.currentStage) {
                              setExpandedStageId(activeContinuity.currentStage.id);
                            }
                            setSelectedConceptId(activeContinuity.currentConcept!.id);
                          }}
                        >
                          <Play className="w-4 h-4" />
                          <span>Resume Where I Stopped</span>
                        </PrimaryButton>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                    <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
                        Current &amp; Next Concept
                      </div>
                      <div className="font-semibold leading-snug">
                        {activeContinuity.currentConcept
                          ? `${activeContinuity.currentConcept.title} (${activeContinuity.currentConcept.status})`
                          : 'Completed'}
                      </div>
                      {activeContinuity.nextRecommendedConcept &&
                        activeContinuity.nextRecommendedConcept.id !== activeContinuity.currentConcept?.id && (
                          <button
                            type="button"
                            onClick={() => setSelectedConceptId(activeContinuity.nextRecommendedConcept!.id)}
                            className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline text-left cursor-pointer"
                          >
                            Next recommended: {activeContinuity.nextRecommendedConcept.title}
                          </button>
                        )}
                    </div>

                    <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
                        Last Completed Concept
                      </div>
                      <div className="font-semibold leading-snug">
                        {activeContinuity.lastCompletedConcept
                          ? activeContinuity.lastCompletedConcept.title
                          : 'None verified yet'}
                      </div>
                      {activeContinuity.lastCompletedConcept && (
                        <button
                          type="button"
                          onClick={() => setSelectedConceptId(activeContinuity.lastCompletedConcept!.id)}
                          className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline cursor-pointer"
                        >
                          Review completed item
                        </button>
                      )}
                    </div>

                    <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
                        Last Saved Notes
                      </div>
                      {activeContinuity.lastSavedNotes ? (
                        <>
                          <div className="font-semibold leading-snug">
                            {activeContinuity.lastSavedNotes.concept.title}
                          </div>
                          <div className="text-xs text-[#58635A] dark:text-[#9AA39C] line-clamp-2">
                            {activeContinuity.lastSavedNotes.preview}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedConceptId(activeContinuity.lastSavedNotes!.concept.id)}
                            className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline cursor-pointer"
                          >
                            Open notes
                          </button>
                        </>
                      ) : (
                        <div className="text-[#58635A] dark:text-[#9AA39C]">
                          Open any concept to record study notes and mistakes.
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
                        Assessments &amp; Weak Areas
                      </div>
                      <div className="font-semibold leading-snug">
                        {activeContinuity.latestAssessment
                          ? `${activeContinuity.latestAssessment.conceptTitle}: ${activeContinuity.latestAssessment.passed ? 'Pass' : 'Revise'}${activeContinuity.latestAssessment.scorePct !== null ? ` (${activeContinuity.latestAssessment.scorePct}%)` : ''}`
                          : 'No assessments logged yet'}
                      </div>
                      <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                        {activeContinuity.weakConcepts.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setSelectedConceptId(activeContinuity.weakConcepts[0].id)}
                            className="font-semibold text-[#C2410C] dark:text-[#FF9D70] hover:underline text-left cursor-pointer"
                          >
                            {activeContinuity.weakConcepts.length} weak/revision item(s):{' '}
                            {activeContinuity.weakConcepts[0].title}
                          </button>
                        ) : (
                          <span>0 weak concepts · {activeContinuity.assessmentsCount} total check(s)</span>
                        )}
                      </div>
                    </div>
                  </div>
                </SurfaceCard>
              )}

              {activeRoadmapGoal && (
                <RoadmapSkillBreakdown
                  goal={activeRoadmapGoal}
                  stages={selectedGoalStages}
                  concepts={concepts}
                  activeStatusFilter={roadmapStatusFilter}
                  onSelectStatusFilter={(nextStatus) => setRoadmapStatusFilter(nextStatus)}
                  expandedStageId={expandedStageId}
                  onJumpToStage={(stageId) => {
                    setExpandAllStages(false);
                    setExpandedStageId(stageId);
                    setTimeout(() => {
                      document.getElementById(`roadmap-stage-${stageId}`)?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                      });
                    }, 60);
                  }}
                />
              )}

              {activeRoadmapGoal && (() => {
                const isFiltering =
                  Boolean(roadmapQuery.trim()) ||
                  roadmapStatusFilter !== 'All' ||
                  roadmapTypeFilter !== 'all';
                const totalGoalConcepts = concepts.filter((c) => c.goalId === activeRoadmapGoal.id);
                const qLower = roadmapQuery.trim().toLowerCase();
                const stageMapById = new Map(selectedGoalStages.map((s) => [s.id, s]));
                const matchCount = totalGoalConcepts.filter((c) => {
                  const isProj = c.conceptKey.startsWith('ai-p-') || c.conceptKey.startsWith('fs-cp-');
                  const isPaper = c.conceptKey.startsWith('ai-rp-');
                  if (roadmapTypeFilter === 'projects' && !isProj) return false;
                  if (roadmapTypeFilter === 'papers' && !isPaper) return false;
                  if (roadmapTypeFilter === 'concepts' && (isProj || isPaper)) return false;
                  if (roadmapStatusFilter !== 'All' && c.status !== roadmapStatusFilter) return false;
                  if (!qLower) return true;
                  const st = stageMapById.get(c.stageId);
                  return (
                    (st?.title || '').toLowerCase().includes(qLower) ||
                    (c.title || '').toLowerCase().includes(qLower) ||
                    (c.expectedOutcome || '').toLowerCase().includes(qLower) ||
                    (Array.isArray(c.smallerConcepts) ? c.smallerConcepts : []).some((sc) =>
                      (sc || '').toLowerCase().includes(qLower),
                    )
                  );
                }).length;

                return (
                  <div className="space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                      <div className="relative flex-1 min-w-[220px]">
                        <Search className="w-[18px] h-[18px] text-[#6E7A70] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          className={`${inputClass} pl-11 min-h-[46px] text-base sm:text-sm`}
                          value={roadmapQuery}
                          onChange={(e) => setRoadmapQuery(e.target.value)}
                          placeholder="Search stages, concepts, or outcomes..."
                        />
                      </div>
                      <select
                        aria-label="Filter by status"
                        className={`${inputClass} w-full sm:w-auto min-h-[46px] text-base sm:text-sm`}
                        value={roadmapStatusFilter}
                        onChange={(e) => setRoadmapStatusFilter(e.target.value as 'All' | ConceptStatus)}
                      >
                        {['All', 'Not Started', 'In Progress', 'Practice Required', 'Assessment Pending', 'Completed', 'Revision Due'].map((s) => (
                          <option key={s} value={s}>
                            {s === 'All' ? 'All statuses' : s}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Jump to stage"
                        className={`${inputClass} w-full sm:w-auto min-h-[46px] text-base sm:text-sm max-w-full lg:max-w-[240px]`}
                        value=""
                        onChange={(e) => {
                          const stageId = e.target.value;
                          if (!stageId) return;
                          setExpandAllStages(false);
                          setExpandedStageId(stageId);
                          window.setTimeout(() => {
                            document
                              .getElementById(`roadmap-stage-${stageId}`)
                              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }, 60);
                        }}
                      >
                        <option value="">Jump to stage…</option>
                        {selectedGoalStages.map((s) => (
                          <option key={s.id} value={s.id}>
                            Stage {s.stageNumber}: {s.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EAEEE9] dark:bg-[#171B18] overflow-x-auto flex-nowrap">
                        {(
                          [
                            { id: 'all', label: 'All items' },
                            { id: 'concepts', label: 'Concepts' },
                            { id: 'projects', label: 'Projects & Checkpoints' },
                            { id: 'papers', label: 'Research Papers' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setRoadmapTypeFilter(opt.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                              roadmapTypeFilter === opt.id
                                ? 'bg-white dark:bg-[#0B0D0C] text-[#151A16] dark:text-[#F4F6F4] shadow-sm'
                                : 'text-[#556157] dark:text-[#9AA39C] hover:text-[#151A16] dark:hover:text-[#F4F6F4]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 text-xs font-medium text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                        <span>
                          {isFiltering
                            ? `Showing ${matchCount} of ${totalGoalConcepts.length}`
                            : `${selectedGoalStages.length} stages · ${totalGoalConcepts.length} items`}
                        </span>
                        {isFiltering && (
                          <button
                            type="button"
                            onClick={() => {
                              setRoadmapQuery('');
                              setRoadmapStatusFilter('All');
                              setRoadmapTypeFilter('all');
                            }}
                            className="font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Clear filters
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandAllStages((v) => !v)}
                          className="font-semibold text-[#3F4A41] dark:text-[#DCE4DD] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {expandAllStages ? 'Collapse all' : 'Expand all'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {activeRoadmapGoal && (
                <div className="space-y-4">
                  {(() => {
                    const q = roadmapQuery.trim().toLowerCase();
                    const isFiltering =
                      Boolean(q) || roadmapStatusFilter !== 'All' || roadmapTypeFilter !== 'all';
                    const visibleStages = selectedGoalStages.map((stage, stageIdx) => {
                      const allStageConcepts = concepts
                        .filter((c) => c.stageId === stage.id)
                        .sort((a, b) => a.sortOrder - b.sortOrder);
                      const stConcepts = allStageConcepts.filter((c) => {
                        const isProj = c.conceptKey.startsWith('ai-p-') || c.conceptKey.startsWith('fs-cp-');
                        const isPaper = c.conceptKey.startsWith('ai-rp-');
                        if (roadmapTypeFilter === 'projects' && !isProj) return false;
                        if (roadmapTypeFilter === 'papers' && !isPaper) return false;
                        if (roadmapTypeFilter === 'concepts' && (isProj || isPaper)) return false;
                        const matchesStatus = roadmapStatusFilter === 'All' || c.status === roadmapStatusFilter;
                        const matchesQ =
                          !q ||
                          (stage.title || '').toLowerCase().includes(q) ||
                          (c.title || '').toLowerCase().includes(q) ||
                          (c.expectedOutcome || '').toLowerCase().includes(q) ||
                          (Array.isArray(c.smallerConcepts) ? c.smallerConcepts : []).some((sc) =>
                            (sc || '').toLowerCase().includes(q),
                          );
                        return matchesStatus && matchesQ;
                      });
                      return { stage, stageIdx, allStageConcepts, stConcepts };
                    }).filter((entry) => !isFiltering || entry.stConcepts.length > 0);

                    if (visibleStages.length === 0) {
                      return (
                        <SurfaceCard className="p-8 text-center space-y-3">
                          <div className="text-base font-semibold">No matching items found</div>
                          <p className="text-sm text-[#58635A] dark:text-[#9AA39C]">
                            Try clearing your search or switching status/type filters to view all roadmap items.
                          </p>
                          <div className="pt-1">
                            <SecondaryButton
                              type="button"
                              onClick={() => {
                                setRoadmapQuery('');
                                setRoadmapStatusFilter('All');
                                setRoadmapTypeFilter('all');
                              }}
                            >
                              Reset filters
                            </SecondaryButton>
                          </div>
                        </SurfaceCard>
                      );
                    }

                    return visibleStages.map(({ stage, stageIdx, allStageConcepts, stConcepts }) => {
                    const stStats = getStageSkillBreakdown(stage, allStageConcepts);
                    const doneCount = stStats.conceptsDone;
                    const stagePct = stStats.conceptsPct;
                    const isOpen =
                      expandAllStages ||
                      expandedStageId === stage.id ||
                      Boolean(q) ||
                      roadmapStatusFilter !== 'All' ||
                      roadmapTypeFilter !== 'all';

                    return (
                      <div
                        key={stage.id}
                        id={`roadmap-stage-${stage.id}`}
                        className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] overflow-hidden scroll-mt-24"
                      >
                        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAF7] dark:hover:bg-[#181C19] transition">
                          <button
                            type="button"
                            onClick={() => {
                              if (expandAllStages) setExpandAllStages(false);
                              setExpandedStageId(isOpen ? '' : stage.id);
                            }}
                            className="flex-1 text-left flex items-start gap-3 min-w-0 cursor-pointer"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-5 h-5 mt-1 shrink-0 text-[#4B8200] dark:text-[#B9FF62]" />
                            ) : (
                              <ChevronRight className="w-5 h-5 mt-1 shrink-0 text-[#6E7A70]" />
                            )}
                            <div className="min-w-0 flex-1 space-y-2">
                              <div>
                                <div className="text-lg sm:text-xl font-bold leading-snug">
                                  Stage {stage.stageNumber}: {stage.title}
                                </div>
                                <div className="text-[15px] text-[#58635A] dark:text-[#9AA39C] mt-1 leading-relaxed">
                                  {stage.summary}
                                </div>
                              </div>
                              <div className="flex items-center gap-3 max-w-sm">
                                <div className="flex-1 h-1.5 rounded-full bg-[#EAEEE9] dark:bg-[#232924] overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-[#63B000] dark:bg-[#B9FF62] transition-all duration-300"
                                    style={{ width: `${stagePct}%` }}
                                  />
                                </div>
                                <span className="text-xs font-semibold tabular-nums text-[#58635A] dark:text-[#9AA39C] whitespace-nowrap shrink-0">
                                  {stagePct}%
                                </span>
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center justify-between sm:justify-end gap-1 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#EAEEE9] dark:border-[#202621]">
                            <div className="text-right mr-2">
                              <div className="text-sm font-semibold tabular-nums text-[#556157] dark:text-[#A4AEA6]">
                                {doneCount}/{allStageConcepts.length} done
                              </div>
                              {stStats.skillsTotal > 0 && (
                                <div className="text-[11px] font-medium tabular-nums text-[#1D4ED8] dark:text-[#93C5FD]">
                                  {stStats.skillsChecked}/{stStats.skillsTotal} skills
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={stageIdx === 0}
                                onClick={() => handleMoveStage(stageIdx, -1)}
                                aria-label="Move stage up"
                                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#6E7A70] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D] hover:text-[#4B8200] dark:hover:text-[#B9FF62] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-[18px] h-[18px]" />
                              </button>
                              <button
                                type="button"
                                disabled={stageIdx === selectedGoalStages.length - 1}
                                onClick={() => handleMoveStage(stageIdx, 1)}
                                aria-label="Move stage down"
                                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#6E7A70] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D] hover:text-[#4B8200] dark:hover:text-[#B9FF62] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-[18px] h-[18px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStageId(stage.id);
                                  setEditStageTitle(stage.title);
                                  setEditStageSummary(stage.summary);
                                }}
                                aria-label="Edit stage"
                                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#6E7A70] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D] hover:text-[#4B8200] dark:hover:text-[#B9FF62] cursor-pointer"
                              >
                                <Pencil className="w-[18px] h-[18px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteStageTarget({ id: stage.id, title: stage.title })}
                                aria-label="Delete stage"
                                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#6E7A70] hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-[18px] h-[18px]" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {isOpen && (
                          <div className="border-t border-[#EAEEE9] dark:border-[#202621] p-4 sm:p-5 space-y-3.5 bg-[#FAFBF9] dark:bg-[#101311]">
                            {stConcepts.map((c) => {
                              const fullIdx = allStageConcepts.findIndex((item) => item.id === c.id);
                              const canReorder = !q && roadmapStatusFilter === 'All' && roadmapTypeFilter === 'all';
                              const skStats = getConceptSkillStats(c);
                              const skillsOpen = Boolean(expandedSkillConceptIds[c.id]);
                              const subtopics = Array.isArray(c.smallerConcepts) ? c.smallerConcepts : [];
                              return (
                                <div
                                  key={c.id}
                                  className="rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 sm:p-6 space-y-4"
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="space-y-2 min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2.5">
                                        <span className="text-[17px] sm:text-lg font-semibold leading-snug">{c.title}</span>
                                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                                          <span className={`w-2.5 h-2.5 rounded-full ${conceptDotClass(c.status)}`} />
                                          <span className={conceptStatusClass(c.status)}>{c.status}</span>
                                        </span>
                                      </div>
                                      <p className="text-[15px] leading-relaxed text-[#556157] dark:text-[#A4AEA6]">
                                        Outcome: {c.expectedOutcome}
                                      </p>
                                      {skStats.total > 0 && (
                                        <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedSkillConceptIds((prev) => ({
                                                ...prev,
                                                [c.id]: !prev[c.id],
                                              }))
                                            }
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D7E2D3] dark:border-[#2A332B] bg-[#F4F6F3] dark:bg-[#0E110F] text-xs font-semibold text-[#1D4ED8] dark:text-[#93C5FD] hover:border-[#3B82F6]/60 cursor-pointer tabular-nums"
                                          >
                                            {skillsOpen ? (
                                              <ChevronDown className="w-3.5 h-3.5" />
                                            ) : (
                                              <ChevronRight className="w-3.5 h-3.5" />
                                            )}
                                            <span>
                                              Skills: {skStats.checked}/{skStats.total} ({skStats.pct}%)
                                            </span>
                                          </button>
                                          <div className="w-28 h-1.5 rounded-full bg-[#EAEEE9] dark:bg-[#232924] overflow-hidden">
                                            <div
                                              className="h-full rounded-full bg-[#3B82F6] transition-all duration-300"
                                              style={{ width: `${skStats.pct}%` }}
                                            />
                                          </div>
                                        </div>
                                      )}
                                      {(c.conceptKey.startsWith('ai-p-') ||
                                        c.conceptKey.startsWith('fs-cp-') ||
                                        c.conceptKey.startsWith('ai-rp-') ||
                                        (c.prerequisites && c.prerequisites.length > 0) ||
                                        c.evidenceUrl ||
                                        c.learningNotes?.whatILearned?.trim()) && (
                                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-medium text-[#58635A] dark:text-[#9AA39C] pt-0.5">
                                          {(c.conceptKey.startsWith('ai-p-') || c.conceptKey.startsWith('fs-cp-')) && (() => {
                                            const totalM = Math.max(1, (c.exercises || []).length);
                                            const doneM = Object.entries(c.dsaStats?.milestoneChecks || {}).filter(
                                              ([k, v]) => !k.startsWith('sub:') && Boolean(v),
                                            ).length;
                                            return (
                                              <span className="text-[#3E6E00] dark:text-[#B9FF62] font-semibold">
                                                {c.conceptKey.startsWith('fs-cp-') ? 'Checkpoint' : 'Project'} Milestones: {doneM}/{totalM}
                                              </span>
                                            );
                                          })()}
                                          {c.conceptKey.startsWith('ai-rp-') && (() => {
                                            const pt = c.dsaStats?.paperTracking;
                                            const phases = [pt?.read, pt?.understood, pt?.implemented].filter(Boolean).length;
                                            return (
                                              <span className="text-[#3E6E00] dark:text-[#B9FF62] font-semibold">
                                                Paper Study: {phases}/3 phases
                                              </span>
                                            );
                                          })()}
                                          {c.evidenceUrl && (
                                            <span className="inline-flex items-center gap-1 text-[#3E6E00] dark:text-[#B9FF62]">
                                              <GitBranch className="w-3.5 h-3.5" />
                                              <span>Repo/Link attached</span>
                                            </span>
                                          )}
                                          {Array.isArray(c.prerequisites) && c.prerequisites.length > 0 && (
                                            <span>Prereqs: {c.prerequisites.slice(0, 2).join(', ')}{c.prerequisites.length > 2 ? ` +${c.prerequisites.length - 2}` : ''}</span>
                                          )}
                                          {c.learningNotes?.whatILearned?.trim() && (
                                            <span>Notes saved</span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-2.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#EAEEE9] dark:border-[#202621]">
                                      <div className="flex items-center gap-1.5">
                                        {canReorder && (
                                          <div className="flex items-center gap-0.5">
                                            <button
                                              type="button"
                                              disabled={fullIdx <= 0}
                                              onClick={() => handleMoveConcept(allStageConcepts, fullIdx, -1)}
                                              aria-label={`Move ${c.title} up`}
                                              className="min-w-[42px] min-h-[42px] inline-flex items-center justify-center rounded-xl text-[#6E7A70] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D] hover:text-[#4B8200] dark:hover:text-[#B9FF62] disabled:opacity-30 cursor-pointer"
                                            >
                                              <ArrowUp className="w-4 h-4" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={fullIdx >= allStageConcepts.length - 1}
                                              onClick={() => handleMoveConcept(allStageConcepts, fullIdx, 1)}
                                              aria-label={`Move ${c.title} down`}
                                              className="min-w-[42px] min-h-[42px] inline-flex items-center justify-center rounded-xl text-[#6E7A70] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D] hover:text-[#4B8200] dark:hover:text-[#B9FF62] disabled:opacity-30 cursor-pointer"
                                            >
                                              <ArrowDown className="w-4 h-4" />
                                            </button>
                                          </div>
                                        )}
                                        <span className="text-sm font-semibold text-[#58635A] dark:text-[#9AA39C] tabular-nums px-1">
                                          {c.actualMinutes}m
                                        </span>
                                      </div>
                                      <PrimaryButton
                                        type="button"
                                        onClick={() => setSelectedConceptId(c.id)}
                                        className="w-full sm:w-auto min-h-[46px]"
                                      >
                                        Open / Done
                                      </PrimaryButton>
                                    </div>
                                  </div>

                                  {skillsOpen && subtopics.length > 0 && (() => {
                                    const guide = getDeepPracticeGuide(
                                      c.conceptKey,
                                      activeRoadmapGoal?.goalKey || '',
                                      c.title,
                                    );
                                    return (
                                      <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3.5">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                          {subtopics.map((topic, tIdx) => {
                                            const checked = Boolean(skStats.checkedMap[subtopicCheckKey(tIdx)]);
                                            return (
                                              <button
                                                key={tIdx}
                                                type="button"
                                                onClick={() => handleToggleSubtopicSkill(c, tIdx)}
                                                className={`text-left flex items-start gap-2.5 px-3 py-2 rounded-lg border text-xs sm:text-sm transition cursor-pointer ${
                                                  checked
                                                    ? 'border-[#6EA900]/50 bg-[#B9FF62]/10 text-[#2F5700] dark:text-[#D9FFAD]'
                                                    : 'border-[#E2E7E1] dark:border-[#232924] bg-[#FAFBF9] dark:bg-[#0E110F] text-[#2C352E] dark:text-[#DCE4DD] hover:border-[#6EA900]/50'
                                                }`}
                                              >
                                                <span
                                                  className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                                    checked
                                                      ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                                                      : 'border-[#C9D2C8] dark:border-[#343E36]'
                                                  }`}
                                                >
                                                  {checked && <Check className="w-3 h-3" />}
                                                </span>
                                                <span className={checked ? 'line-through opacity-80' : ''}>{topic}</span>
                                              </button>
                                            );
                                          })}
                                        </div>

                                        {guide.keyParts && guide.keyParts.length > 0 && (
                                          <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] bg-[#FAFBF9] dark:bg-[#0E110F] p-3.5 space-y-2.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                              <span className="text-[11px] font-bold uppercase tracking-wider text-[#3E6E00] dark:text-[#B9FF62]">
                                                Important Parts Breakdown ({guide.keyParts.length})
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => setSelectedConceptId(c.id)}
                                                className="text-xs font-semibold text-[#1D4ED8] dark:text-[#93C5FD] hover:underline cursor-pointer"
                                              >
                                                View full code, cheat sheet &amp; interview Qs →
                                              </button>
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                              {guide.keyParts.map((kp, kIdx) => (
                                                <div
                                                  key={kIdx}
                                                  className="rounded-lg bg-white dark:bg-[#141715] border border-[#EAEEE9] dark:border-[#202621] p-2.5 text-xs leading-relaxed"
                                                >
                                                  <div className="font-bold text-[#1F2721] dark:text-[#E8EDE9]">
                                                    {kp.label}
                                                  </div>
                                                  <div className="text-[#4D584F] dark:text-[#B8C2BA] mt-0.5">
                                                    {kp.detail}
                                                  </div>
                                                </div>
                                              ))}
                                            </div>
                                            {guide.cheatSheet && guide.cheatSheet.length > 0 && (
                                              <div className="text-xs text-[#2F5700] dark:text-[#D9FFAD] bg-[#B9FF62]/10 border border-[#6EA900]/30 rounded-lg px-3 py-2">
                                                <span className="font-bold">Key rule: </span>
                                                {guide.cheatSheet[0]}
                                              </div>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </div>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => setAddConceptStageId(stage.id)}
                              className="inline-flex items-center gap-2 min-h-[44px] text-[15px] font-semibold text-[#4B8200] dark:text-[#B9FF62] px-1 cursor-pointer hover:underline"
                            >
                              <Plus className="w-4 h-4" /> Add concept to Stage {stage.stageNumber}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  });
                  })()}
                </div>
              )}
            </div>
          )}

          {/* ── CONCEPTS & NOTES TAB ──────────────────────────────── */}
          {tab === 'concepts-notes' && (
            <div className="space-y-5">
              <SurfaceCard className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold flex items-center gap-2">
                      <FileText className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
                      <span>Concepts &amp; Learning Notes</span>
                    </h2>
                    <p className="text-sm text-[#58635A] dark:text-[#9AA39C] mt-1">
                      Search across every goal&apos;s concepts, lessons, mistakes logged, and personal takeaways. Tap any card to edit notes or verify mastery.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={notesOnlyWithContent}
                      onChange={(e) => setNotesOnlyWithContent(e.target.checked)}
                      className="w-4 h-4 accent-[#B9FF62]"
                    />
                    <span>With written notes only</span>
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-[18px] h-[18px] text-[#6E7A70] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      className={`${inputClass} pl-11 min-h-[48px] text-base sm:text-sm`}
                      value={notesQuery}
                      onChange={(e) => setNotesQuery(e.target.value)}
                      placeholder="Search concept titles, takeaways, mistakes, or next actions..."
                    />
                  </div>
                  <select
                    className={`${inputClass} w-full sm:w-auto min-h-[48px] text-base sm:text-sm`}
                    value={notesGoalFilter}
                    onChange={(e) => setNotesGoalFilter(e.target.value)}
                  >
                    <option value="ALL">All Goals ({goals.length})</option>
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </div>
              </SurfaceCard>

              {(() => {
                const nq = notesQuery.trim().toLowerCase();
                const goalMap = new Map(goals.map((g) => [g.id, g.title]));
                const stageMap = new Map(stages.map((s) => [s.id, `Stage ${s.stageNumber}: ${s.title}`]));
                const matched = concepts.filter((c) => {
                  if (notesGoalFilter !== 'ALL' && c.goalId !== notesGoalFilter) return false;
                  const n = c.learningNotes;
                  const hasNotes = Boolean(
                    n?.whatILearned?.trim() ||
                      n?.conceptsUnderstood?.trim() ||
                      n?.examplesPractised?.trim() ||
                      n?.problemsSolved?.trim() ||
                      n?.mistakesMade?.trim() ||
                      n?.nextAction?.trim(),
                  );
                  if (notesOnlyWithContent && !hasNotes) return false;
                  if (!nq) return true;
                  return (
                    (c.title || '').toLowerCase().includes(nq) ||
                    (c.expectedOutcome || '').toLowerCase().includes(nq) ||
                    (n?.whatILearned || '').toLowerCase().includes(nq) ||
                    (n?.conceptsUnderstood || '').toLowerCase().includes(nq) ||
                    (n?.examplesPractised || '').toLowerCase().includes(nq) ||
                    (n?.problemsSolved || '').toLowerCase().includes(nq) ||
                    (n?.mistakesMade || '').toLowerCase().includes(nq) ||
                    (n?.nextAction || '').toLowerCase().includes(nq) ||
                    (goalMap.get(c.goalId) || '').toLowerCase().includes(nq)
                  );
                });

                if (matched.length === 0) {
                  return (
                    <SurfaceCard className="p-8 text-center text-[15px] text-[#58635A] dark:text-[#9AA39C]">
                      No matching concepts or notes found. Clear filters or tap any concept inside Learning Roadmaps to add notes.
                    </SurfaceCard>
                  );
                }

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {matched.slice(0, 60).map((c) => {
                      const n = c.learningNotes;
                      const snippet =
                        n?.whatILearned?.trim() ||
                        n?.conceptsUnderstood?.trim() ||
                        n?.examplesPractised?.trim() ||
                        n?.problemsSolved?.trim() ||
                        n?.nextAction?.trim() ||
                        '';
                      return (
                        <SurfaceCard
                          key={c.id}
                          className="p-5 flex flex-col justify-between gap-4 hover:border-[#B9FF62]/60 transition"
                        >
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#58635A] dark:text-[#9AA39C]">
                              <span className="truncate">
                                {goalMap.get(c.goalId) || 'Goal'} · {stageMap.get(c.stageId) || 'Stage'}
                              </span>
                              <span className={`inline-flex items-center gap-1.5 ${conceptStatusClass(c.status)}`}>
                                <span className={`w-2 h-2 rounded-full ${conceptDotClass(c.status)}`} />
                                {c.status}
                              </span>
                            </div>
                            <h3 className="text-lg font-semibold leading-snug">{c.title}</h3>
                            {snippet ? (
                              <p className="text-sm text-[#3F4A41] dark:text-[#C5CFC7] line-clamp-3 leading-relaxed">
                                {snippet}
                              </p>
                            ) : (
                              <p className="text-sm text-[#6E7A70] italic line-clamp-2">
                                Outcome: {c.expectedOutcome}
                              </p>
                            )}
                            {n?.mistakesMade?.trim() && (
                              <div className="text-xs text-[#C2410C] dark:text-[#FF9D70] line-clamp-1">
                                Mistake noted: {n.mistakesMade.trim()}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#EAEEE9] dark:border-[#202621]">
                            <span className="text-xs font-semibold text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                              {c.actualMinutes}m logged
                            </span>
                            <PrimaryButton
                              type="button"
                              onClick={() => setSelectedConceptId(c.id)}
                              className="min-h-[42px] text-sm"
                            >
                              <Pencil className="w-3.5 h-3.5" /> Open Notes &amp; Verify
                            </PrimaryButton>
                          </div>
                        </SurfaceCard>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {/* ── DAILY PLAN TAB ─────────────────────────────────────── */}
          {tab === 'daily-plan' && (
            <ErrorBoundary compact resetKey="daily-plan" fallbackTitle="Unable to render Daily Plan">
              <GoalDailyPlanTab
                insights={insights}
                concepts={concepts}
                stages={stages}
                dailyLogs={dailyLogs}
                dailyPlan={pgState?.dailyPlan || null}
                onSavePlan={handleSaveDailyPlan}
                onOpenConcept={(cid) => setSelectedConceptId(cid)}
              />
            </ErrorBoundary>
          )}

          {/* ── DAILY TRACKER TAB ──────────────────────────────────── */}
          {tab === 'tracker' && (
            <ErrorBoundary compact resetKey="tracker" fallbackTitle="Unable to render Daily Tracker">
              <GoalDailyTrackerTab
                goals={goals}
                dailyLogs={dailyLogs}
                onSaveLog={handleSaveDailyLog}
              />
            </ErrorBoundary>
          )}

          {/* ── REVIEWS TAB (DAILY / WEEKLY / MONTHLY) ─────────────── */}
          {tab === 'reviews' && (
            <ErrorBoundary compact resetKey="reviews" fallbackTitle="Unable to render Goal Reviews">
              <GoalReviewsTab
                goals={goals}
                concepts={concepts}
                dailyLogs={dailyLogs}
                verifications={verifications}
                dailyPlan={pgState?.dailyPlan || null}
                onSavePlan={handleSaveDailyPlan}
              />
            </ErrorBoundary>
          )}

          {/* ── OTHER / CUSTOM CAREER GOALS (PRESERVED) ────────────── */}
          {tab === 'custom' && (
            <div className="space-y-5">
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
                <SurfaceCard className="p-8 text-center text-[15px] leading-relaxed text-[#58635A] dark:text-[#9AA39C]">
                  No additional milestone goals yet. Your main learning goals live inside the “My Goals ({goals.length})” tab.
                </SurfaceCard>
              ) : (
                customItems.map((g) => (
                  <SurfaceCard key={g.id} className="p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-xl font-semibold leading-snug">{g.title}</h3>
                        <div className="mt-1.5 text-sm text-[#58635A] dark:text-[#9AA39C] tabular-nums leading-relaxed">
                          {g.priority} · {g.category} · {g.status}
                          {g.targetDate ? ` · Target ${formatShortDate(g.targetDate)}` : ''} · {g.progressPct}% complete
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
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
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#7A857C] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D] hover:text-[#4B8200] dark:hover:text-[#B9FF62] transition cursor-pointer"
                        >
                          <Pencil className="w-[18px] h-[18px]" />
                        </button>
                        <button
                          onClick={() => removeCustom(g.id)}
                          aria-label="Delete goal"
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#7A857C] hover:bg-red-500/10 hover:text-red-500 transition cursor-pointer"
                        >
                          <Trash2 className="w-[18px] h-[18px]" />
                        </button>
                      </div>
                    </div>
                    {g.description && <p className="mt-3 text-[15px] leading-relaxed text-[#4F5B51] dark:text-[#B4BEB6]">{g.description}</p>}
                    <div className="mt-4 space-y-1">
                      {g.milestones.map((m) => (
                        <button
                          key={m.id}
                          onClick={() => toggleMilestone(g.id, m.id, !m.isCompleted)}
                          className="w-full min-h-[44px] flex items-center gap-3 text-left text-[15px] px-2 rounded-xl hover:bg-[#F4F6F3] dark:hover:bg-[#181C19] transition cursor-pointer"
                        >
                          {m.isCompleted ? <CheckCircle2 className="w-5 h-5 shrink-0 text-[#4B8200] dark:text-[#B9FF62]" /> : <Circle className="w-5 h-5 shrink-0 text-[#6E7A70]" />}
                          <span className={m.isCompleted ? 'line-through text-[#6E7A70]' : ''}>{m.title}</span>
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 flex flex-col sm:flex-row gap-2.5">
                      <input
                        className={`${inputClass} flex-1`}
                        value={milestoneInputs[g.id] ?? ''}
                        onChange={(e) => setMilestoneInputs((prev) => ({ ...prev, [g.id]: e.target.value }))}
                        placeholder="Add milestone step..."
                      />
                      <SecondaryButton onClick={() => addMilestone(g.id)} className="w-full sm:w-auto">Add</SecondaryButton>
                    </div>
                  </SurfaceCard>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* Concept Learning & Done Verification Modal */}
      <ErrorBoundary compact resetKey={selectedConceptId || 'modal'} fallbackTitle="Unable to open concept details">
        <ConceptDetailModal
          concept={selectedConcept}
          goalKey={selectedConceptGoal?.goalKey || ''}
          goalTitle={selectedConceptGoal?.title || ''}
          verifications={verifications}
          onClose={() => setSelectedConceptId(null)}
          onPatchConcept={handlePatchConcept}
          onDeleteConcept={handleDeleteConcept}
          onVerifyConcept={handleVerifyConcept}
          prevConcept={prevConceptItem ? { id: prevConceptItem.id, title: prevConceptItem.title } : null}
          nextConcept={nextConceptItem ? { id: nextConceptItem.id, title: nextConceptItem.title } : null}
          conceptPositionLabel={conceptPositionLabel}
          onNavigateConcept={handleNavigateConcept}
        />
      </ErrorBoundary>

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

      {/* Dynamic Personal Goal Create / Edit Modal */}
      <Modal
        open={pgGoalModalOpen}
        onClose={() => {
          setPgGoalModalOpen(false);
          resetPgGoalForm();
        }}
        title={editingPgGoalId ? 'Edit Learning Goal' : 'Create New Learning Goal'}
        subtitle="You have full control over goals, stages, concepts, prerequisites, and progress."
      >
        <form onSubmit={handleSavePgGoal} className="space-y-4">
          <Field label="Goal Title *">
            <input
              className={inputClass}
              value={pgTitle}
              onChange={(e) => setPgTitle(e.target.value)}
              placeholder="e.g. Cloud Architecture (AWS)"
              required
            />
          </Field>
          <Field label="Description">
            <textarea
              className={textareaClass}
              value={pgDescription}
              onChange={(e) => setPgDescription(e.target.value)}
              placeholder="What you want to achieve and build..."
            />
          </Field>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Category">
              <input className={inputClass} value={pgCategory} onChange={(e) => setPgCategory(e.target.value)} />
            </Field>
            <Field label="Priority">
              <select className={inputClass} value={pgPriority} onChange={(e) => setPgPriority(e.target.value as 'Critical' | 'High' | 'Medium' | 'Low')}>
                {['Critical', 'High', 'Medium', 'Low'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
            {editingPgGoalId && (
              <Field label="Status">
                <select className={inputClass} value={pgStatus} onChange={(e) => setPgStatus(e.target.value as 'Active' | 'Paused' | 'Completed')}>
                  {['Active', 'Paused', 'Completed'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
            )}
            <Field label="Target Date">
              <input type="date" className={inputClass} value={pgTargetDate} onChange={(e) => setPgTargetDate(e.target.value)} />
            </Field>
          </div>
          {!editingPgGoalId && (
            <Field label="Initial Stage Title">
              <input
                className={inputClass}
                value={pgInitialStage}
                onChange={(e) => setPgInitialStage(e.target.value)}
                placeholder="Stage 1: Foundations"
              />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <SecondaryButton
              type="button"
              onClick={() => {
                setPgGoalModalOpen(false);
                resetPgGoalForm();
              }}
            >
              Cancel
            </SecondaryButton>
            <PrimaryButton type="submit">{editingPgGoalId ? 'Save Changes' : 'Create Goal'}</PrimaryButton>
          </div>
        </form>
      </Modal>

      {/* Delete Personal Goal Confirmation */}
      <ConfirmModal
        open={Boolean(deleteGoalTarget)}
        title="Delete Learning Goal?"
        message={`Permanently delete "${deleteGoalTarget?.title || ''}" and all of its stages and concepts? You can also archive it instead to keep your history.`}
        confirmLabel="Delete Goal"
        onConfirm={handleConfirmDeletePgGoal}
        onClose={() => setDeleteGoalTarget(null)}
      />

      {/* Delete Stage Confirmation */}
      <ConfirmModal
        open={Boolean(deleteStageTarget)}
        title="Delete Roadmap Stage?"
        message={`Delete stage "${deleteStageTarget?.title || ''}" and all concepts inside it? Goal completion percentage will recalculate automatically.`}
        confirmLabel="Delete Stage"
        onConfirm={handleConfirmDeleteStage}
        onClose={() => setDeleteStageTarget(null)}
      />
    </div>
  );
}
