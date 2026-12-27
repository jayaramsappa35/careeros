import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Sparkles,
  Target,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { handleLocalPersonalGoalsRequest } from '../../lib/localPersonalGoalsApi.ts';
import { getConceptSkillStats, subtopicCheckKey, formatMinutesAsHours } from '../../lib/skillProgress.ts';
import {
  computeProficiencySummary,
  stageBadgeClass,
  type DomainProficiency,
} from '../../lib/proficiencyAnalytics.ts';
import type { GoalConceptRecord, PersonalGoalsState } from '../../types/personalGoals.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

interface SkillProficiencyPanelProps {
  refreshKey?: number;
  allowInteractiveCheckboxes?: boolean;
  onProgressChanged?: () => void;
  externalState?: PersonalGoalsState | null;
  onExternalStateChange?: (next: PersonalGoalsState) => void;
  compact?: boolean;
}

export function SkillProficiencyPanel({
  refreshKey = 0,
  allowInteractiveCheckboxes = false,
  onProgressChanged,
  externalState,
  onExternalStateChange,
  compact = false,
}: SkillProficiencyPanelProps) {
  const { user } = useAuth();
  const userId = user?.uid || null;

  const [internalState, setInternalState] = useState<PersonalGoalsState | null>(null);
  const [loading, setLoading] = useState(!externalState);
  const [selectedGoalFilter, setSelectedGoalFilter] = useState<string>('all');
  const [expandedStageId, setExpandedStageId] = useState<string>('');
  const [busyConceptId, setBusyConceptId] = useState<string | null>(null);

  const pgState = externalState !== undefined ? externalState : internalState;

  const updateState = (next: PersonalGoalsState) => {
    if (onExternalStateChange) onExternalStateChange(next);
    else setInternalState(next);
  };

  useEffect(() => {
    if (externalState !== undefined) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const load = async () => {
      try {
        const res = await authFetch('/api/v1/personal-goals/state');
        if (res.ok && res.headers.get('x-careeros-source') !== 'local-db') {
          const data = (await res.json()) as PersonalGoalsState;
          if (active) setInternalState(data);
          return;
        }
      } catch {
        // fallback to local DB below
      }
      try {
        if (!userId) return;
        const local = await handleLocalPersonalGoalsRequest(userId, 'GET', '/api/v1/personal-goals/state', {});
        if (active && local?.ok) {
          const data = (await local.json()) as PersonalGoalsState;
          setInternalState(data);
        }
      } catch {
        // ignore
      } finally {
        if (active) setLoading(false);
      }
    };
    load().finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [userId, refreshKey, externalState]);

  const summary = useMemo(() => computeProficiencySummary(pgState), [pgState]);

  const filteredDomains = useMemo<DomainProficiency[]>(() => {
    const base =
      selectedGoalFilter === 'all'
        ? summary.domains
        : summary.domains.filter((d) => d.goalId === selectedGoalFilter);
    return base;
  }, [summary.domains, selectedGoalFilter]);

  const handleToggleSubtopic = async (concept: GoalConceptRecord, idx: number) => {
    if (!pgState) return;
    const key = subtopicCheckKey(idx);
    const prevChecks =
      concept.dsaStats?.milestoneChecks && typeof concept.dsaStats.milestoneChecks === 'object'
        ? concept.dsaStats.milestoneChecks
        : {};
    const nextVal = !prevChecks[key];
    const nextChecks = { ...prevChecks, [key]: nextVal };
    const nextStatus =
      nextVal && concept.status === 'Not Started' ? 'In Progress' : concept.status;

    const updatedConcept: GoalConceptRecord = {
      ...concept,
      status: nextStatus,
      dsaStats: {
        ...(concept.dsaStats || {}),
        milestoneChecks: nextChecks,
      },
    };

    const optimistic: PersonalGoalsState = {
      ...pgState,
      concepts: pgState.concepts.map((c) => (c.id === concept.id ? updatedConcept : c)),
    };
    updateState(optimistic);
    setBusyConceptId(concept.id);

    const patchBody = {
      dsaStats: { ...(concept.dsaStats || {}), milestoneChecks: nextChecks },
      ...(nextStatus !== concept.status ? { status: nextStatus } : {}),
    };

    try {
      const res = await authFetch(`/api/v1/personal-goals/concepts/${encodeURIComponent(concept.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patchBody),
      });
      if (!res.ok || res.headers.get('x-careeros-source') === 'local-db') {
        if (userId) {
          await handleLocalPersonalGoalsRequest(
            userId,
            'PATCH',
            `/api/v1/personal-goals/concepts/${encodeURIComponent(concept.id)}`,
            patchBody,
          );
        }
      }
      window.dispatchEvent(new Event('careeros-goals-updated'));
      onProgressChanged?.();
    } catch {
      try {
        if (userId) {
          await handleLocalPersonalGoalsRequest(
            userId,
            'PATCH',
            `/api/v1/personal-goals/concepts/${encodeURIComponent(concept.id)}`,
            patchBody,
          );
        }
        onProgressChanged?.();
      } catch {
        // revert if local also failed
        updateState(pgState);
      }
    } finally {
      setBusyConceptId(null);
    }
  };

  if (loading) {
    return (
      <SurfaceCard className="p-5 text-xs text-[#6E7A70]">
        Computing skill proficiency analytics…
      </SurfaceCard>
    );
  }

  if (!pgState || summary.totalConcepts === 0) {
    return null;
  }

  return (
    <SurfaceCard className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-base sm:text-lg font-bold font-display">
            <Award className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Skill Proficiency &amp; Completion Analytics</span>
          </div>
          <p className="text-xs sm:text-sm text-[#58635A] dark:text-[#9AA39C] mt-0.5">
            Live proficiency calculated from sub-topic checkboxes (55%), verified concepts (35%), and study time (10%).
          </p>
        </div>
        <Link
          to="/goals"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline"
        >
          <span>Open Roadmaps</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
            <Target className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Overall Proficiency</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums">{summary.overallProficiencyScore}</span>
            <span className="text-xs text-[#58635A] dark:text-[#9AA39C]">/ 100</span>
          </div>
          <span
            className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${stageBadgeClass(
              summary.overallStage,
            )}`}
          >
            {summary.overallStage}
          </span>
        </div>

        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
            <Sparkles className="w-3.5 h-3.5 text-[#3B82F6]" />
            <span>Skills Checked</span>
          </div>
          <div className="text-2xl font-bold tabular-nums">
            {summary.checkedSubSkills}
            <span className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">
              {' '}/ {summary.totalSubSkills}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#3B82F6] transition-all duration-300"
              style={{ width: `${summary.overallSkillsPct}%` }}
            />
          </div>
          <div className="text-[11px] font-semibold text-[#1D4ED8] dark:text-[#93C5FD] tabular-nums">
            {summary.overallSkillsPct}% sub-skills mastered
          </div>
        </div>

        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Concepts Verified</span>
          </div>
          <div className="text-2xl font-bold tabular-nums">
            {summary.completedConcepts}
            <span className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">
              {' '}/ {summary.totalConcepts}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#63B000] dark:bg-[#B9FF62] transition-all duration-300"
              style={{ width: `${summary.overallConceptsPct}%` }}
            />
          </div>
          <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C] tabular-nums">
            {summary.revisionDueTotal} revision due
          </div>
        </div>

        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
            Practice Investment
          </div>
          <div className="text-2xl font-bold tabular-nums">
            {formatMinutesAsHours(summary.totalActualMinutes)}
          </div>
          <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C] tabular-nums">
            vs {formatMinutesAsHours(summary.totalEstimatedMinutes)} target
          </div>
        </div>
      </div>

      {/* Goal Filter Chips + Proficiency Distribution Chart */}
      {!compact && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-xl border border-[#E2E7E1] dark:border-[#232924] bg-[#FAFBF9] dark:bg-[#0E110F] p-4 min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C] mb-3">
              Proficiency Stage Distribution (Domains)
            </div>
            <div className="h-44 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.stageDistribution} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(130,145,134,0.16)" vertical={false} />
                  <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#88948A' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#88948A' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#141715',
                      borderColor: '#2A322B',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#F4F6F4',
                    }}
                  />
                  <Bar dataKey="count" name="Domains" fill="#B9FF62" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] bg-[#FAFBF9] dark:bg-[#0E110F] p-4 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
              Mastery by Roadmap
            </div>
            <div className="space-y-2.5 max-h-44 overflow-y-auto pr-1">
              {summary.byGoal.map((bg) => (
                <div key={bg.goal.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold truncate">{bg.goal.title}</span>
                    <span className="font-mono tabular-nums text-[#3E6E00] dark:text-[#B9FF62] shrink-0">
                      {bg.proficiencyScore}/100
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#3B82F6] transition-all duration-300"
                      style={{ width: `${bg.proficiencyScore}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                    <span>
                      {bg.skillsChecked}/{bg.skillsTotal} skills
                    </span>
                    <span>{bg.proficiencyStage}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Goal Filter Row */}
      <div className="flex overflow-x-auto no-scrollbar gap-2 pb-1">
        <button
          type="button"
          onClick={() => setSelectedGoalFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border cursor-pointer transition ${
            selectedGoalFilter === 'all'
              ? 'bg-[#B9FF62] text-[#0B0D0C] border-[#B9FF62]'
              : 'border-[#E2E7E1] dark:border-[#232924] text-[#556157] dark:text-[#9AA39C]'
          }`}
        >
          All Roadmaps ({summary.domains.length})
        </button>
        {summary.byGoal.map((bg) => (
          <button
            key={bg.goal.id}
            type="button"
            onClick={() => setSelectedGoalFilter(bg.goal.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border cursor-pointer transition tabular-nums ${
              selectedGoalFilter === bg.goal.id
                ? 'bg-[#B9FF62] text-[#0B0D0C] border-[#B9FF62]'
                : 'border-[#E2E7E1] dark:border-[#232924] text-[#556157] dark:text-[#9AA39C]'
            }`}
          >
            {bg.goal.title.replace(/^Become an? /i, '')} · {bg.proficiencyScore}%
          </button>
        ))}
      </div>

      {/* Domain Cards with Interactive Checkboxes when enabled */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[540px] overflow-y-auto pr-1">
        {filteredDomains.map((d) => {
          const open = expandedStageId === d.stageId;
          return (
            <div
              key={d.stageId}
              className={`rounded-xl border transition bg-[#FAFBF9] dark:bg-[#0E110F] ${
                open
                  ? 'border-[#6EA900] md:col-span-2 xl:col-span-3'
                  : 'border-[#E2E7E1] dark:border-[#232924] hover:border-[#6EA900]/55'
              }`}
            >
              <button
                type="button"
                onClick={() => setExpandedStageId(open ? '' : d.stageId)}
                className="w-full text-left p-3.5 space-y-2 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C] truncate">
                      {d.goalTitle.replace(/^Become an? /i, '')} · Stage {d.stageNumber}
                    </div>
                    <div className="text-sm font-bold leading-snug mt-0.5 flex items-center gap-1.5">
                      {open ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#4B8200] dark:text-[#B9FF62]" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#58635A]" />
                      )}
                      <span className="truncate">{d.title}</span>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${stageBadgeClass(
                      d.proficiencyStage,
                    )}`}
                  >
                    {d.proficiencyScore}/100 · {d.proficiencyStage}
                  </span>
                </div>

                <div className="h-1.5 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#3B82F6] transition-all duration-300"
                    style={{ width: `${d.proficiencyScore}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                  <span>
                    {d.skillsChecked}/{d.skillsTotal} skills ({d.skillsPct}%)
                  </span>
                  <span>
                    {d.conceptsDone}/{d.conceptsTotal} concepts
                  </span>
                </div>
              </button>

              {open && (
                <div className="px-3.5 pb-4 pt-2 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3">
                  {!allowInteractiveCheckboxes && (
                    <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                      Open the <Link to="/skills" className="text-[#3E6E00] dark:text-[#B9FF62] font-semibold underline">Skills</Link> or <Link to="/goals" className="text-[#3E6E00] dark:text-[#B9FF62] font-semibold underline">Roadmaps</Link> page to check off individual sub-topic skills.
                    </div>
                  )}
                  {d.concepts.map((c) => {
                    const sk = getConceptSkillStats(c);
                    return (
                      <div
                        key={c.id}
                        className="rounded-lg bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs sm:text-sm font-semibold">{c.title}</div>
                          <span className="text-[11px] font-semibold tabular-nums text-[#1D4ED8] dark:text-[#93C5FD]">
                            {sk.checked}/{sk.total} ({sk.pct}%) · {c.status}
                          </span>
                        </div>
                        {allowInteractiveCheckboxes && c.smallerConcepts.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                            {c.smallerConcepts.map((topic, tIdx) => {
                              const checked = Boolean(sk.checkedMap[subtopicCheckKey(tIdx)]);
                              return (
                                <button
                                  key={tIdx}
                                  type="button"
                                  disabled={busyConceptId === c.id}
                                  onClick={() => handleToggleSubtopic(c, tIdx)}
                                  className={`text-left flex items-start gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition cursor-pointer ${
                                    checked
                                      ? 'border-[#6EA900]/50 bg-[#B9FF62]/10 text-[#2F5700] dark:text-[#D9FFAD]'
                                      : 'border-[#E2E7E1] dark:border-[#232924] hover:border-[#6EA900]/50'
                                  }`}
                                >
                                  <span
                                    className={`mt-0.5 w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                                      checked
                                        ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                                        : 'border-[#C9D2C8] dark:border-[#343E36]'
                                    }`}
                                  >
                                    {checked && <Check className="w-2.5 h-2.5" />}
                                  </span>
                                  <span className={checked ? 'line-through opacity-80' : ''}>{topic}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </SurfaceCard>
  );
}
