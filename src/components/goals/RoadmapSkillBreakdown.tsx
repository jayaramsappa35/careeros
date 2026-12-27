import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Layers,
  Sparkles,
  Target,
} from 'lucide-react';
import type {
  ConceptStatus,
  GoalConceptRecord,
  GoalRoadmapStageRecord,
  PersonalGoalRecord,
} from '../../types/personalGoals.ts';
import {
  STATUS_META,
  formatMinutesAsHours,
  getGoalSkillBreakdown,
} from '../../lib/skillProgress.ts';
import {
  AI_MASTER_COMPLETION_RULE,
  AI_MASTER_FINAL_TARGETS,
  AI_MASTER_LEARNING_PRINCIPLE,
} from '../../data/personalGoals/aiEngineerRoadmap.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

interface RoadmapSkillBreakdownProps {
  goal: PersonalGoalRecord;
  stages: GoalRoadmapStageRecord[];
  concepts: GoalConceptRecord[];
  activeStatusFilter: 'All' | ConceptStatus;
  onSelectStatusFilter: (status: 'All' | ConceptStatus) => void;
  onJumpToStage: (stageId: string) => void;
  expandedStageId: string;
}

export function RoadmapSkillBreakdown({
  goal,
  stages,
  concepts,
  activeStatusFilter,
  onSelectStatusFilter,
  onJumpToStage,
  expandedStageId,
}: RoadmapSkillBreakdownProps) {
  const isAiMaster = goal.goalKey === 'goal-ai-engineer';
  const isKeyRoadmap =
    goal.goalKey === 'goal-ai-engineer' || goal.goalKey === 'goal-fullstack-dev';
  const [domainsExpanded, setDomainsExpanded] = useState(isKeyRoadmap);
  const [targetsExpanded, setTargetsExpanded] = useState(false);

  const breakdown = useMemo(
    () => getGoalSkillBreakdown(goal, stages, concepts),
    [goal, stages, concepts],
  );

  const activeCount =
    breakdown.statusCounts['In Progress'] +
    breakdown.statusCounts['Practice Required'] +
    breakdown.statusCounts['Assessment Pending'] +
    breakdown.statusCounts['Revision Due'];

  return (
    <SurfaceCard className="p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-base sm:text-lg font-bold font-display">
            <Layers className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Interactive Skill Progress Breakdown · {goal.title}</span>
          </div>
          <p className="text-xs sm:text-sm text-[#58635A] dark:text-[#9AA39C] mt-0.5">
            Track mastery across {breakdown.stagesTotal} stages, {breakdown.conceptsTotal} concepts, and{' '}
            {breakdown.skillsTotal} sub-topic skills. Click any status or domain below to filter or jump.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setDomainsExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold border border-[#E2E7E1] dark:border-[#232924] bg-[#F4F6F3] dark:bg-[#0E110F] hover:border-[#6EA900]/60 cursor-pointer transition"
        >
          {domainsExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[#58635A]" />
          )}
          <span>{domainsExpanded ? 'Hide Domains' : `Show All ${breakdown.stagesTotal} Domains`}</span>
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Concepts Done</span>
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums">
            {breakdown.conceptsDone}
            <span className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">
              {' '}/ {breakdown.conceptsTotal}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#63B000] dark:bg-[#B9FF62] transition-all duration-300"
              style={{ width: `${breakdown.conceptsPct}%` }}
            />
          </div>
          <div className="text-xs font-semibold tabular-nums text-[#3E6E00] dark:text-[#B9FF62]">
            {breakdown.conceptsPct}% complete · {breakdown.stagesCompleted}/{breakdown.stagesTotal} stages done
          </div>
        </div>

        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
            <Sparkles className="w-3.5 h-3.5 text-[#3B82F6]" />
            <span>Skills Mastered</span>
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums">
            {breakdown.skillsChecked}
            <span className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">
              {' '}/ {breakdown.skillsTotal}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#3B82F6] transition-all duration-300"
              style={{ width: `${breakdown.skillsPct}%` }}
            />
          </div>
          <div className="text-xs font-semibold tabular-nums text-[#1D4ED8] dark:text-[#93C5FD]">
            {breakdown.skillsPct}% sub-topics checked
          </div>
        </div>

        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
            Active &amp; Review
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums">{activeCount}</div>
          <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
            {breakdown.statusCounts['In Progress']} in progress ·{' '}
            {breakdown.statusCounts['Revision Due']} revision due
          </div>
          <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
            {breakdown.statusCounts['Practice Required']} practice ·{' '}
            {breakdown.statusCounts['Assessment Pending']} assessment
          </div>
        </div>

        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
            <Clock className="w-3.5 h-3.5 text-[#58635A] dark:text-[#9AA39C]" />
            <span>Study Time</span>
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums">
            {formatMinutesAsHours(breakdown.actualMinutes)}
            <span className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">
              {' '}/ {formatMinutesAsHours(breakdown.estimatedMinutes)}
            </span>
          </div>
          <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">
            Logged vs estimated curriculum time
          </div>
        </div>
      </div>

      {/* Interactive Segmented Status Progress Bar */}
      {breakdown.conceptsTotal > 0 && (
        <div className="space-y-2.5">
          <div className="h-3 rounded-full bg-[#EAEEE9] dark:bg-[#232924] overflow-hidden flex">
            {STATUS_META.map((meta) => {
              const count = breakdown.statusCounts[meta.status] || 0;
              if (count === 0) return null;
              const widthPct = (count / breakdown.conceptsTotal) * 100;
              return (
                <button
                  key={meta.status}
                  type="button"
                  title={`${meta.status}: ${count} (${Math.round(widthPct)}%) — click to filter`}
                  onClick={() =>
                    onSelectStatusFilter(activeStatusFilter === meta.status ? 'All' : meta.status)
                  }
                  className={`${meta.barClass} h-full transition-all duration-300 cursor-pointer hover:opacity-85 ${
                    activeStatusFilter !== 'All' && activeStatusFilter !== meta.status
                      ? 'opacity-35'
                      : ''
                  }`}
                  style={{ width: `${widthPct}%` }}
                  aria-label={`Filter by ${meta.status}: ${count}`}
                />
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {STATUS_META.map((meta) => {
              const count = breakdown.statusCounts[meta.status] || 0;
              const isSelected = activeStatusFilter === meta.status;
              return (
                <button
                  key={meta.status}
                  type="button"
                  onClick={() => onSelectStatusFilter(isSelected ? 'All' : meta.status)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer tabular-nums ${
                    isSelected
                      ? 'border-[#6EA900] bg-[#B9FF62]/15 text-[#2F5700] dark:text-[#B9FF62]'
                      : 'border-[#E2E7E1] dark:border-[#232924] bg-white dark:bg-[#141715] text-[#455047] dark:text-[#C5CFC7] hover:border-[#6EA900]/50'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
                  <span>{meta.label}</span>
                  <span className="opacity-75">{count}</span>
                </button>
              );
            })}
            {activeStatusFilter !== 'All' && (
              <button
                type="button"
                onClick={() => onSelectStatusFilter('All')}
                className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline px-1.5 cursor-pointer"
              >
                Show all
              </button>
            )}
          </div>
        </div>
      )}

      {/* Expandable Domain / Stage Breakdown Grid */}
      {domainsExpanded && breakdown.stageBreakdowns.length > 0 && (
        <div className="pt-2 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
            Domain &amp; Stage Mastery (Click any card to open)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {breakdown.stageBreakdowns.map((sb) => {
              const isActive = expandedStageId === sb.stage.id;
              const isDone = sb.conceptsTotal > 0 && sb.conceptsDone === sb.conceptsTotal;
              return (
                <button
                  key={sb.stage.id}
                  type="button"
                  onClick={() => onJumpToStage(sb.stage.id)}
                  className={`text-left rounded-xl p-3.5 border transition cursor-pointer space-y-2 ${
                    isActive
                      ? 'border-[#6EA900] bg-[#B9FF62]/10 dark:bg-[#B9FF62]/8'
                      : isDone
                        ? 'border-[#6EA900]/45 bg-[#F4FAF0] dark:bg-[#131A12] hover:border-[#6EA900]'
                        : 'border-[#E2E7E1] dark:border-[#232924] bg-[#FAFBF9] dark:bg-[#0E110F] hover:border-[#6EA900]/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
                        Stage {sb.stage.stageNumber}
                      </div>
                      <div className="text-sm font-bold leading-snug line-clamp-2 mt-0.5">
                        {sb.stage.title}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold tabular-nums shrink-0 ${
                        isDone
                          ? 'text-[#3E6E00] dark:text-[#B9FF62]'
                          : 'text-[#556157] dark:text-[#A4AEA6]'
                      }`}
                    >
                      {sb.conceptsPct}%
                    </span>
                  </div>

                  {/* Concept bar */}
                  <div className="space-y-1">
                    <div className="h-1.5 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#63B000] dark:bg-[#B9FF62] transition-all duration-300"
                        style={{ width: `${sb.conceptsPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                      <span>
                        {sb.conceptsDone}/{sb.conceptsTotal} concepts
                      </span>
                      <span>{formatMinutesAsHours(sb.actualMinutes)}</span>
                    </div>
                  </div>

                  {/* Sub-topic skill bar */}
                  {sb.skillsTotal > 0 && (
                    <div className="space-y-1 pt-0.5">
                      <div className="h-1 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#3B82F6] transition-all duration-300"
                          style={{ width: `${sb.skillsPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#1D4ED8] dark:text-[#93C5FD] font-medium tabular-nums">
                        <span>
                          {sb.skillsChecked}/{sb.skillsTotal} skills
                        </span>
                        <span>{sb.skillsPct}%</span>
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* AI Engineer Master Curriculum Final Learning Targets */}
      {isAiMaster && (
        <div className="pt-2 border-t border-[#EAEEE9] dark:border-[#202621] space-y-2.5">
          <button
            type="button"
            onClick={() => setTargetsExpanded((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
          >
            <div className="flex items-center gap-2 text-sm font-bold">
              <Target className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>Final Learning Target &amp; Mastery Principle</span>
            </div>
            <span className="text-xs font-semibold text-[#58635A] dark:text-[#9AA39C] group-hover:text-[#3E6E00] dark:group-hover:text-[#B9FF62] inline-flex items-center gap-1">
              {targetsExpanded ? 'Hide' : 'View 12 targets'}
              {targetsExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </span>
          </button>

          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#2F5700] dark:text-[#B9FF62]">
            {AI_MASTER_LEARNING_PRINCIPLE}
          </div>

          {targetsExpanded && (
            <div className="space-y-3 pt-1">
              <p className="text-xs sm:text-sm text-[#58635A] dark:text-[#9AA39C] leading-relaxed">
                {AI_MASTER_COMPLETION_RULE}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {AI_MASTER_FINAL_TARGETS.map((target, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 rounded-lg bg-[#FAFBF9] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] px-3 py-2 text-xs sm:text-sm"
                  >
                    <span className="font-bold tabular-nums text-[#3E6E00] dark:text-[#B9FF62] shrink-0">
                      {idx + 1}.
                    </span>
                    <span>{target}</span>
                  </div>
                ))}
              </div>
              <div className="text-xs font-semibold text-[#556157] dark:text-[#A4AEA6]">
                End goal: AI Engineer + AI Full-Stack Developer + Software Engineer.
              </div>
            </div>
          )}
        </div>
      )}
    </SurfaceCard>
  );
}
