import { useEffect, useMemo, useState } from 'react';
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
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  addDaysIso,
  buildPeriodReview,
  generateSmartDailyPlan,
  getTodayInTimezone,
  type GoalInsightSummary,
} from '../../lib/personalGoalsEngine.ts';
import { useReminders } from '../../context/ReminderContext.tsx';
import type {
  GoalConceptRecord,
  GoalDailyLogRecord,
  GoalDailyPlanItem,
  GoalDailyPlanRecord,
  GoalVerificationRecord,
  PersonalGoalRecord,
} from '../../types/personalGoals.ts';
import { Field, PrimaryButton, SecondaryButton, inputClass, textareaClass } from '../ui/Primitives.tsx';

// ── DAILY PLAN TAB ──────────────────────────────────────────────────────────
export function GoalDailyPlanTab({
  insights,
  dailyLogs,
  dailyPlan,
  onSavePlan,
  onOpenConcept,
}: {
  insights: GoalInsightSummary[];
  dailyLogs: GoalDailyLogRecord[];
  dailyPlan: GoalDailyPlanRecord | null;
  onSavePlan: (plan: GoalDailyPlanRecord) => Promise<void>;
  onOpenConcept: (conceptId: string) => void;
}) {
  const today = getTodayInTimezone('Asia/Kolkata');
  const [availMins, setAvailMins] = useState(dailyPlan?.availableMinutes || 180);
  const [items, setItems] = useState<GoalDailyPlanItem[]>(dailyPlan?.items || []);
  const [notes, setNotes] = useState(dailyPlan?.notes || '');
  const [saving, setSaving] = useState(false);

  // Add custom task state
  const [customGoalId, setCustomGoalId] = useState(insights[0]?.goal.id || '');
  const [customTitle, setCustomTitle] = useState('');
  const [customMins, setCustomMins] = useState('30');

  // Inline edit / reschedule state
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskMins, setEditTaskMins] = useState('30');
  const [editTaskReason, setEditTaskReason] = useState('');
  const [editTaskDate, setEditTaskDate] = useState('');

  useEffect(() => {
    if (dailyPlan) {
      setAvailMins(dailyPlan.availableMinutes);
      setItems(dailyPlan.items);
      setNotes(dailyPlan.notes || '');
    } else if (insights.length > 0 && items.length === 0) {
      const auto = generateSmartDailyPlan({ insights, availableMinutes: availMins, previousLogs: dailyLogs });
      setItems(auto);
      onSavePlan({
        planDate: today,
        availableMinutes: availMins,
        items: auto,
        notes: '',
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }
    if (!customGoalId && insights[0]?.goal.id) setCustomGoalId(insights[0].goal.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyPlan, insights.length]);

  const persist = async (nextItems: GoalDailyPlanItem[], nextAvail = availMins, nextNotes = notes) => {
    setSaving(true);
    try {
      await onSavePlan({
        planDate: today,
        availableMinutes: nextAvail,
        items: nextItems,
        notes: nextNotes,
        missedReasons: dailyPlan?.missedReasons,
        confirmedAt: dailyPlan?.confirmedAt,
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setItems(next);
    await persist(next);
  };

  const handleGenerate = async () => {
    const generated = generateSmartDailyPlan({
      insights,
      availableMinutes: availMins,
      previousLogs: dailyLogs,
    });
    setItems(generated);
    await persist(generated);
  };

  const handleToggle = async (id: string) => {
    const next = items.map((i) => (i.id === id ? { ...i, done: !i.done } : i));
    setItems(next);
    await persist(next);
  };

  const startEditTask = (item: GoalDailyPlanItem) => {
    setEditingTaskId(item.id);
    setEditTaskTitle(item.title);
    setEditTaskMins(String(item.plannedMinutes));
    setEditTaskReason(item.reason);
    setEditTaskDate(item.rescheduledTo || addDaysIso(today, 1));
  };

  const handleSaveTaskEdit = async (id: string) => {
    const next = items.map((i) =>
      i.id === id
        ? {
            ...i,
            title: editTaskTitle.trim() || i.title,
            plannedMinutes: Math.max(5, Math.min(480, Number(editTaskMins) || i.plannedMinutes)),
            reason: editTaskReason.trim() || i.reason,
            rescheduledTo: editTaskDate || undefined,
          }
        : i,
    );
    setItems(next);
    setEditingTaskId(null);
    await persist(next);
  };

  const handleReschedule = async (id: string, targetDate?: string) => {
    const dest = targetDate || addDaysIso(today, 1);
    const next = items.map((i) => (i.id === id ? { ...i, rescheduledTo: dest } : i));
    setItems(next);
    await persist(next);
  };

  const handleRemove = async (id: string) => {
    const next = items.filter((i) => i.id !== id);
    setItems(next);
    await persist(next);
  };

  const handleAddCustom = async () => {
    const g = insights.find((x) => x.goal.id === customGoalId)?.goal;
    if (!g || !customTitle.trim()) return;
    const item: GoalDailyPlanItem = {
      id: `gdp-custom-${Date.now().toString(36)}`,
      goalId: g.id,
      goalKey: g.goalKey,
      goalTitle: g.title,
      conceptId: null,
      title: customTitle.trim(),
      plannedMinutes: Math.max(5, Math.min(240, Number(customMins) || 30)),
      reason: 'Added manually',
      category: 'custom',
      done: false,
    };
    const next = [...items, item];
    setItems(next);
    setCustomTitle('');
    await persist(next);
  };

  const plannedTotal = items.reduce((s, i) => s + i.plannedMinutes, 0);
  const doneTotal = items.filter((i) => i.done).reduce((s, i) => s + i.plannedMinutes, 0);
  const completedCount = items.filter((i) => i.done).length;
  const postponedCount = items.filter((i) => !i.done && Boolean(i.rescheduledTo)).length;
  const pendingCount = items.length - completedCount - postponedCount;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-base font-semibold inline-flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>Smart Daily Plan ({today})</span>
            </div>
            <p className="text-sm text-[#58635A] dark:text-[#9AA39C] tabular-nums">
              {completedCount} completed · {pendingCount} pending · {postponedCount} postponed · {doneTotal}m done / {plannedTotal}m planned
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <input
              type="number"
              min={30}
              max={600}
              step={15}
              className={`${inputClass} w-24 tabular-nums`}
              value={availMins}
              onChange={(e) => setAvailMins(Math.max(30, Math.min(600, Number(e.target.value) || 180)))}
            />
            <span className="text-sm text-[#58635A] dark:text-[#9AA39C]">min</span>
            <PrimaryButton type="button" onClick={handleGenerate} disabled={saving}>
              <RefreshCw className="w-4 h-4" />
              <span>Generate</span>
            </PrimaryButton>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {items.map((item, idx) => (
          <div
            key={item.id}
            className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => handleToggle(item.id)}
                  className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                    item.done
                      ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                      : 'border-[#C9D2C8] dark:border-[#343E36]'
                  }`}
                >
                  {item.done && <Check className="w-4 h-4" />}
                </button>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-base font-semibold leading-snug ${item.done ? 'line-through opacity-70' : ''}`}>
                      {item.goalTitle}: {item.title}
                    </span>
                    {item.taskType && (
                      <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded bg-[#EEF2ED] dark:bg-[#1C211D] text-[#3F4A41] dark:text-[#C5CFC7]">
                        {item.taskType}
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-[#58635A] dark:text-[#9AA39C]">
                    {item.reason}
                    {item.rescheduledTo ? ` · Postponed to ${item.rescheduledTo}` : ''}
                  </div>
                  {(item.completionCriteria || item.expectedOutcome) && (
                    <div className="text-xs text-[#4D584F] dark:text-[#B4BEB6] space-y-0.5 pt-0.5">
                      {item.completionCriteria && (
                        <div><span className="font-semibold">Done when:</span> {item.completionCriteria}</div>
                      )}
                      {item.expectedOutcome && (
                        <div><span className="font-semibold">Demonstrate:</span> {item.expectedOutcome}</div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold tabular-nums text-[#4B8200] dark:text-[#B9FF62] mr-1">
                  {item.plannedMinutes}m
                </span>
                <button
                  type="button"
                  disabled={idx === 0 || saving}
                  onClick={() => handleMove(idx, -1)}
                  className="p-2 text-[#6E7A70] hover:text-[#4B8200] dark:hover:text-[#B9FF62] disabled:opacity-30 cursor-pointer"
                  aria-label="Move task up"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={idx === items.length - 1 || saving}
                  onClick={() => handleMove(idx, 1)}
                  className="p-2 text-[#6E7A70] hover:text-[#4B8200] dark:hover:text-[#B9FF62] disabled:opacity-30 cursor-pointer"
                  aria-label="Move task down"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                {item.conceptId && (
                  <SecondaryButton type="button" onClick={() => onOpenConcept(item.conceptId!)}>
                    Open
                  </SecondaryButton>
                )}
                <button
                  type="button"
                  onClick={() => (editingTaskId === item.id ? setEditingTaskId(null) : startEditTask(item))}
                  className="p-2 text-[#6E7A70] hover:text-[#4B8200] dark:hover:text-[#B9FF62] cursor-pointer"
                  aria-label="Edit or reschedule task"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <SecondaryButton type="button" onClick={() => handleReschedule(item.id)}>
                  Tomorrow
                </SecondaryButton>
                <button
                  type="button"
                  onClick={() => handleRemove(item.id)}
                  className="p-2 text-[#6E7A70] hover:text-red-500 cursor-pointer"
                  aria-label="Remove plan item"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {editingTaskId === item.id && (
              <div className="pt-2.5 border-t border-[#EAEEE9] dark:border-[#202621] grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
                <div className="md:col-span-4">
                  <Field label="Task title">
                    <input className={inputClass} value={editTaskTitle} onChange={(e) => setEditTaskTitle(e.target.value)} />
                  </Field>
                </div>
                <div className="md:col-span-2">
                  <Field label="Minutes">
                    <input type="number" min={5} max={480} className={`${inputClass} tabular-nums`} value={editTaskMins} onChange={(e) => setEditTaskMins(e.target.value)} />
                  </Field>
                </div>
                <div className="md:col-span-3">
                  <Field label="Reschedule date">
                    <input type="date" className={inputClass} value={editTaskDate} onChange={(e) => setEditTaskDate(e.target.value)} />
                  </Field>
                </div>
                <div className="md:col-span-3 flex gap-1.5 justify-end">
                  <SecondaryButton type="button" onClick={() => setEditingTaskId(null)}>
                    Cancel
                  </SecondaryButton>
                  <PrimaryButton type="button" disabled={saving} onClick={() => handleSaveTaskEdit(item.id)}>
                    Save
                  </PrimaryButton>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Add custom plan task */}
      <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
        <div className="md:col-span-3">
          <Field label="Goal">
            <select className={inputClass} value={customGoalId} onChange={(e) => setCustomGoalId(e.target.value)}>
              {insights.map((ins) => (
                <option key={ins.goal.id} value={ins.goal.id}>
                  {ins.goal.title}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="md:col-span-6">
          <Field label="Custom task">
            <input className={inputClass} value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} placeholder="e.g. Solve 2 sliding window problems" />
          </Field>
        </div>
        <div className="md:col-span-1">
          <Field label="Min">
            <input type="number" min={5} max={240} className={`${inputClass} tabular-nums`} value={customMins} onChange={(e) => setCustomMins(e.target.value)} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <SecondaryButton type="button" onClick={handleAddCustom}>
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </SecondaryButton>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-4 space-y-2">
        <Field label="Plan notes">
          <input className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Constraints or focus reminder for today..." />
        </Field>
        <SecondaryButton type="button" disabled={saving} onClick={() => persist(items)}>
          Save Notes
        </SecondaryButton>
      </div>
    </div>
  );
}

// ── DAILY TRACKER TAB (PRESERVES HISTORY BY DATE) ───────────────────────────
export function GoalDailyTrackerTab({
  goals,
  dailyLogs,
  onSaveLog,
}: {
  goals: PersonalGoalRecord[];
  dailyLogs: GoalDailyLogRecord[];
  onSaveLog: (payload: Omit<GoalDailyLogRecord, 'id' | 'updatedAt'>) => Promise<void>;
}) {
  const [logDate, setLogDate] = useState(new Date().toISOString().slice(0, 10));
  const [goalId, setGoalId] = useState(goals[0]?.id || '');
  const [saving, setSaving] = useState(false);

  const [planned, setPlanned] = useState('');
  const [actual, setActual] = useState('');
  const [completed, setCompleted] = useState('');
  const [practice, setPractice] = useState('');
  const [timeMins, setTimeMins] = useState('0');
  const [problems, setProblems] = useState('0');
  const [assessments, setAssessments] = useState('0');
  const [evidence, setEvidence] = useState('');
  const [pending, setPending] = useState('');
  const [weak, setWeak] = useState('');

  useEffect(() => {
    if (!goalId && goals[0]?.id) setGoalId(goals[0].id);
  }, [goals, goalId]);

  useEffect(() => {
    const existing = dailyLogs.find((l) => l.goalId === goalId && l.logDate === logDate);
    setPlanned(existing?.plannedText || '');
    setActual(existing?.actualLearnedText || '');
    setCompleted((existing?.conceptsCompleted || []).join(', '));
    setPractice(existing?.practiceCompletedText || '');
    setTimeMins(String(existing?.timeSpentMinutes ?? 0));
    setProblems(String(existing?.problemsSolved ?? 0));
    setAssessments(String(existing?.assessmentsAttempted ?? 0));
    setEvidence(existing?.evidenceSubmittedText || '');
    setPending(existing?.pendingActivitiesText || '');
    setWeak(existing?.weakConceptsText || '');
  }, [goalId, logDate, dailyLogs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalId) return;
    setSaving(true);
    try {
      await onSaveLog({
        goalId,
        logDate,
        plannedText: planned,
        actualLearnedText: actual,
        conceptsCompleted: completed
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        practiceCompletedText: practice,
        timeSpentMinutes: Math.max(0, Number(timeMins) || 0),
        problemsSolved: Math.max(0, Number(problems) || 0),
        assessmentsAttempted: Math.max(0, Number(assessments) || 0),
        evidenceSubmittedText: evidence,
        pendingActivitiesText: pending,
        weakConceptsText: weak,
      });
    } finally {
      setSaving(false);
    }
  };

  const historyForDate = dailyLogs.filter((l) => l.logDate === logDate);

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-base font-semibold">Date-Indexed Daily Goal Progress</div>
            <p className="text-sm text-[#58635A] dark:text-[#9AA39C]">
              Each date is saved separately so previous days are permanently preserved for comparison.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="date"
              className={inputClass}
              value={logDate}
              onChange={(e) => setLogDate(e.target.value)}
            />
            <select
              className={inputClass}
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
            >
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="What I planned to learn">
            <textarea className={textareaClass} value={planned} onChange={(e) => setPlanned(e.target.value)} />
          </Field>
          <Field label="What I actually learned">
            <textarea className={textareaClass} value={actual} onChange={(e) => setActual(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Concepts completed (comma-separated)">
            <input className={inputClass} value={completed} onChange={(e) => setCompleted(e.target.value)} placeholder="e.g. Python Functions, Two Pointers" />
          </Field>
          <Field label="Practice completed">
            <input className={inputClass} value={practice} onChange={(e) => setPractice(e.target.value)} placeholder="Exercises, speaking drills, builds..." />
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Time spent (min)">
            <input type="number" min={0} className={`${inputClass} tabular-nums`} value={timeMins} onChange={(e) => setTimeMins(e.target.value)} />
          </Field>
          <Field label="Problems solved">
            <input type="number" min={0} className={`${inputClass} tabular-nums`} value={problems} onChange={(e) => setProblems(e.target.value)} />
          </Field>
          <Field label="Assessments attempted">
            <input type="number" min={0} className={`${inputClass} tabular-nums`} value={assessments} onChange={(e) => setAssessments(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Field label="Evidence submitted">
            <input className={inputClass} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="PR link, repo, notes..." />
          </Field>
          <Field label="Pending activities">
            <input className={inputClass} value={pending} onChange={(e) => setPending(e.target.value)} placeholder="Carries into tomorrow's plan" />
          </Field>
          <Field label="Weak concepts noticed">
            <input className={inputClass} value={weak} onChange={(e) => setWeak(e.target.value)} placeholder="Flagged in reviews" />
          </Field>
        </div>

        <div className="flex justify-end">
          <PrimaryButton type="submit" disabled={saving}>
            {saving ? 'Saving…' : `Save ${logDate} Log`}
          </PrimaryButton>
        </div>
      </form>

      {historyForDate.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-3 text-sm">
          <div className="text-base font-semibold">Recorded on {logDate}</div>
          {historyForDate.map((l) => {
            const gTitle = goals.find((g) => g.id === l.goalId)?.title || 'Goal';
            return (
              <div key={l.id} className="border-t border-[#EAEEE9] dark:border-[#202621] pt-2.5 first:border-0 first:pt-0 space-y-0.5">
                <div className="font-semibold">
                  {gTitle} · <span className="tabular-nums">{l.timeSpentMinutes}m</span> · {l.problemsSolved} problems
                </div>
                {l.actualLearnedText && <div className="text-[#4D584F] dark:text-[#B4BEB6] leading-relaxed">{l.actualLearnedText}</div>}
              </div>
            );
          })}
        </div>
      )}

      {dailyLogs.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-3 text-sm overflow-x-auto">
          <div className="text-base font-semibold">Recent Daily History (Click a row to load date)</div>
          <table className="w-full text-left border-collapse min-w-[560px]">
            <thead>
              <tr className="border-b border-[#EAEEE9] dark:border-[#202621] text-[#58635A] dark:text-[#9AA39C]">
                <th className="py-2.5 pr-4">Date</th>
                <th className="py-2.5 pr-4">Goal</th>
                <th className="py-2.5 pr-4">Time</th>
                <th className="py-2.5 pr-4">Problems</th>
                <th className="py-2.5 pr-4">Checks</th>
                <th className="py-2.5">Learned</th>
              </tr>
            </thead>
            <tbody>
              {[...dailyLogs]
                .sort((a, b) => b.logDate.localeCompare(a.logDate))
                .slice(0, 20)
                .map((l) => {
                  const gTitle = goals.find((g) => g.id === l.goalId)?.title || 'Goal';
                  return (
                    <tr
                      key={l.id}
                      onClick={() => {
                        setLogDate(l.logDate);
                        setGoalId(l.goalId);
                      }}
                      className="border-b border-[#F1F4F0] dark:border-[#1B201C] hover:bg-[#F8FAF7] dark:hover:bg-[#181C19] cursor-pointer"
                    >
                      <td className="py-3 pr-4 font-semibold tabular-nums whitespace-nowrap">{l.logDate}</td>
                      <td className="py-3 pr-4 whitespace-nowrap">{gTitle}</td>
                      <td className="py-3 pr-4 tabular-nums">{l.timeSpentMinutes}m</td>
                      <td className="py-3 pr-4 tabular-nums">{l.problemsSolved}</td>
                      <td className="py-3 pr-4 tabular-nums">{l.assessmentsAttempted}</td>
                      <td className="py-3 max-w-[280px] truncate text-[#4D584F] dark:text-[#B4BEB6]">
                        {l.actualLearnedText || '—'}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── DAILY / WEEKLY / MONTHLY REVIEWS TAB ────────────────────────────────────
export function GoalReviewsTab({
  goals,
  concepts,
  dailyLogs,
  verifications,
  dailyPlan,
  onSavePlan,
}: {
  goals: PersonalGoalRecord[];
  concepts: GoalConceptRecord[];
  dailyLogs: GoalDailyLogRecord[];
  verifications: GoalVerificationRecord[];
  dailyPlan?: GoalDailyPlanRecord | null;
  onSavePlan?: (plan: GoalDailyPlanRecord) => Promise<void>;
}) {
  const { todayCheckIns, overdueSlots } = useReminders();
  const today = getTodayInTimezone('Asia/Kolkata');
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [anchorDate, setAnchorDate] = useState(today);
  const [missedReasons, setMissedReasons] = useState(dailyPlan?.missedReasons || '');
  const [honestAck, setHonestAck] = useState(Boolean(dailyPlan?.confirmedAt));
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setMissedReasons(dailyPlan?.missedReasons || '');
    setHonestAck(Boolean(dailyPlan?.confirmedAt));
  }, [dailyPlan?.planDate, dailyPlan?.missedReasons, dailyPlan?.confirmedAt]);

  const review = useMemo(
    () =>
      buildPeriodReview({
        period,
        anchorDate,
        goals,
        concepts,
        dailyLogs,
        verifications,
      }),
    [period, anchorDate, goals, concepts, dailyLogs, verifications],
  );

  const chartData = review.byGoal.map((b) => ({
    name: b.goalTitle.replace('Become an ', '').replace('Become a ', '').replace('Improve ', '').replace('Master ', ''),
    minutes: b.minutes,
    concepts: b.conceptsCompleted,
  }));

  // Live check-in accountability figures for today
  const checkInsCompletedCount = todayCheckIns.filter(
    (c) =>
      c.accountabilityStatus === 'Evidence submitted' ||
      c.accountabilityStatus === 'Under review' ||
      c.accountabilityStatus === 'Verified' ||
      c.accountabilityStatus === 'Evidence required',
  ).length;
  const unavailableCount = todayCheckIns.filter(
    (c) => c.accountabilityStatus === 'On hold' || (c.holdReason || '').includes('Unavailable'),
  ).length;
  const plannedItems = dailyPlan?.items || [];
  const plannedDone = plannedItems.filter((i) => i.done).length;
  const plannedMinutes = plannedItems.reduce((s, i) => s + i.plannedMinutes, 0);
  const evidenceSubmittedToday = todayCheckIns.filter((c) => Boolean(c.evidenceUrl || c.hasUploadedFile)).length +
    dailyLogs.filter((l) => l.logDate === today && l.evidenceSubmittedText.trim().length > 0).length;

  const handleConfirmEod = async () => {
    if (!onSavePlan || !honestAck) return;
    setConfirming(true);
    try {
      await onSavePlan({
        planDate: dailyPlan?.planDate || today,
        availableMinutes: dailyPlan?.availableMinutes || 180,
        items: plannedItems,
        notes: dailyPlan?.notes || '',
        missedReasons: missedReasons.trim(),
        confirmedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* End-of-Day Accountability Report & Explicit Confirmation */}
      <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-base font-bold inline-flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>End-of-Day Accountability Report ({today})</span>
            </div>
            <p className="text-sm text-[#58635A] dark:text-[#9AA39C]">
              Live figures from your saved plan, hourly check-ins, daily logs, and concept verifications.
            </p>
          </div>
          {dailyPlan?.confirmedAt ? (
            <span className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#B9FF62]/20 text-[#2F5700] dark:text-[#B9FF62]">
              Confirmed {new Date(dailyPlan.confirmedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          ) : (
            <span className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#FF7A3D]/15 text-[#A83C09] dark:text-[#FF9D70]">
              Awaiting confirmation
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-3.5">
            <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">Plan Tasks Done</div>
            <div className="text-2xl font-bold tabular-nums mt-0.5">{plannedDone}/{plannedItems.length}</div>
            <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">{plannedMinutes}m planned</div>
          </div>
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-3.5">
            <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">Check-Ins Completed</div>
            <div className="text-2xl font-bold tabular-nums mt-0.5 text-[#4B8200] dark:text-[#B9FF62]">{checkInsCompletedCount}</div>
            <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">{unavailableCount} interrupted / hold</div>
          </div>
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-3.5">
            <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">Overdue / Missed</div>
            <div className={`text-2xl font-bold tabular-nums mt-0.5 ${overdueSlots.length > 0 ? 'text-[#C2410C] dark:text-[#FF7A3D]' : ''}`}>
              {overdueSlots.length}
            </div>
            <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">Never auto-completed</div>
          </div>
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-3.5">
            <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">Evidence Submitted</div>
            <div className="text-2xl font-bold tabular-nums mt-0.5">{evidenceSubmittedToday}</div>
            <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">Check-ins &amp; daily logs</div>
          </div>
        </div>

        <Field label="Reasons for missed tasks / overdue check-ins / interruptions (saved permanently)">
          <textarea
            className={`${textareaClass} text-sm`}
            value={missedReasons}
            onChange={(e) => setMissedReasons(e.target.value)}
            placeholder="Record honest reasons for any skipped tasks, unfinished exercises, or overdue check-ins..."
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAEEE9] dark:border-[#202621]">
          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={honestAck}
              onChange={(e) => setHonestAck(e.target.checked)}
              className="w-4 h-4 accent-[#B9FF62]"
            />
            <span>I reviewed this report honestly without fabricating completion or evidence.</span>
          </label>
          <PrimaryButton
            type="button"
            disabled={!onSavePlan || !honestAck || confirming}
            onClick={handleConfirmEod}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{confirming ? 'Saving…' : 'Confirm & Save Daily Report'}</span>
          </PrimaryButton>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['daily', 'weekly', 'monthly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`h-11 px-4 rounded-xl text-sm font-semibold capitalize cursor-pointer ${
                period === p
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'border border-[#D4DBD3] dark:border-[#2C332D] text-[#4D584F] dark:text-[#A4AEA6]'
              }`}
            >
              {p} Review
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2.5 text-sm text-[#58635A] dark:text-[#9AA39C]">
          <span>Range: {review.rangeStart} → {review.rangeEnd}</span>
          <input type="date" className={`${inputClass} w-auto`} value={anchorDate} onChange={(e) => setAnchorDate(e.target.value)} />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5">
          <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Time Spent</div>
          <div className="text-3xl font-bold font-display tabular-nums mt-1.5">{review.totalMinutes}m</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5">
          <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Concepts Completed</div>
          <div className="text-3xl font-bold font-display tabular-nums mt-1.5 text-[#4B8200] dark:text-[#B9FF62]">{review.conceptsCompletedCount}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5">
          <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Problems Solved</div>
          <div className="text-3xl font-bold font-display tabular-nums mt-1.5">{review.problemsSolved}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5">
          <div className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C]">Checks / Assessments</div>
          <div className="text-3xl font-bold font-display tabular-nums mt-1.5">{review.assessmentsAttempted}</div>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5">
        <div className="text-base font-semibold mb-3">Time Invested Across Your Five Goals</div>
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="name" tick={{ fontSize: 13 }} />
              <YAxis tick={{ fontSize: 13 }} />
              <Tooltip />
              <Bar dataKey="minutes" name="Minutes" fill="#B9FF62" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 overflow-x-auto text-sm">
        <div className="text-base font-semibold mb-3">Goal-by-Goal Breakdown</div>
        <table className="w-full text-left border-collapse min-w-[500px]">
          <thead>
            <tr className="border-b border-[#EAEEE9] dark:border-[#202621] text-[#58635A] dark:text-[#9AA39C]">
              <th className="py-2.5 pr-4">Personal Goal</th>
              <th className="py-2.5 pr-4">Time</th>
              <th className="py-2.5 pr-4">Concepts Done</th>
              <th className="py-2.5 pr-4">Problems</th>
              <th className="py-2.5">Checks</th>
            </tr>
          </thead>
          <tbody>
            {review.byGoal.map((b) => (
              <tr key={b.goalId} className="border-b border-[#F1F4F0] dark:border-[#1B201C] last:border-0">
                <td className="py-3 pr-4 font-semibold">{b.goalTitle}</td>
                <td className="py-3 pr-4 tabular-nums">{b.minutes}m</td>
                <td className="py-3 pr-4 tabular-nums text-[#4B8200] dark:text-[#B9FF62] font-semibold">{b.conceptsCompleted}</td>
                <td className="py-3 pr-4 tabular-nums">{b.problemsSolved}</td>
                <td className="py-3 tabular-nums">{b.assessments}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
        <ReviewCard title="What I Learned" items={review.learnedHighlights} empty="No daily notes logged in this range yet." />
        <ReviewCard title="What I Practiced" items={review.practicedHighlights} empty="No practice logged in this range yet." />
        <ReviewCard title="Completed Concepts" items={review.completedConcepts} empty="Verify concepts using the Done button to populate." />
        <ReviewCard title="What Improved" items={review.improvements} empty="Complete verification checks with practice notes to track improvements." />
        <ReviewCard title="Unfinished / Failed to Complete" items={review.unfinishedItems} empty="No unfinished tasks logged." />
        <ReviewCard title="Weak Areas & Revisions" items={review.weakAreas} empty="No weak areas flagged right now." />
        <ReviewCard title="Tomorrow's Recommended Priorities" items={review.nextSteps} empty="Keep progressing through your roadmaps." />
      </div>
    </div>
  );
}

function ReviewCard({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-2.5">
      <div className="font-semibold text-base">{title}</div>
      {items.length === 0 ? (
        <p className="text-sm text-[#58635A] dark:text-[#9AA39C] leading-relaxed">{empty}</p>
      ) : (
        <ul className="space-y-2 text-sm text-[#3C463E] dark:text-[#C5CFC7] leading-relaxed">
          {items.map((it, i) => (
            <li key={i}>• {it}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
