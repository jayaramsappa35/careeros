import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, FolderPlus, Pause, Play, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatClock, useFocusTimer } from '../context/FocusTimerContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { createTtMutationId, getCachedTimeTrackerDay, saveOfflineEntryLocally } from '../lib/timeTrackerOffline.ts';
import { formatMinutes, getIstNowParts } from '../lib/timeTrackerUtils.ts';
import { findBestProjectAndGoalMatch, loadDailyAutomationSettings } from '../lib/dailyAutomations.ts';
import { ACTIVITY_CATEGORIES, type ActivityCategory } from '../types/timeTracker.ts';
import type { PersonalGoalsState } from '../types/personalGoals.ts';
import { QuickAddProjectInline } from './projects/QuickAddProjectInline.tsx';
import { Field, Modal, PrimaryButton, SecondaryButton, inputClass, textareaClass } from './ui/Primitives.tsx';

export function PendingSessionPromptModal({
  onLogged,
}: {
  onLogged?: () => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const {
    pendingReturnPrompt,
    elapsedSeconds,
    screenOffSeconds,
    pausedByScreenOff,
    label,
    category,
    linkedProjectId: timerProjectId,
    linkedGoalId: timerGoalId,
    dismissReturnPrompt,
    start,
    reset,
  } = useFocusTimer();

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedCat, setSelectedCat] = useState<ActivityCategory>('AI Engineering');
  const [durationMins, setDurationMins] = useState('15');
  const [projectId, setProjectId] = useState('');
  const [goalId, setGoalId] = useState('');
  const [projectAutoHint, setProjectAutoHint] = useState(false);
  const [goalAutoHint, setGoalAutoHint] = useState(false);
  const [conceptId, setConceptId] = useState('');
  const [markConceptDone, setMarkConceptDone] = useState(false);
  const [showAddProject, setShowAddProject] = useState(false);
  const [saving, setSaving] = useState(false);

  const [projects, setProjects] = useState<Array<{ id: string; title: string; status: string; category?: string; techStack?: string[] }>>([]);
  const [pgState, setPgState] = useState<PersonalGoalsState | null>(null);

  useEffect(() => {
    if (!pendingReturnPrompt) return;
    setTitle(label.trim());
    setNotes('');
    const validCat = ACTIVITY_CATEGORIES.includes(category as ActivityCategory)
      ? (category as ActivityCategory)
      : 'AI Engineering';
    setSelectedCat(validCat);
    const mins = elapsedSeconds > 0 ? Math.max(1, Math.min(720, Math.ceil(elapsedSeconds / 60))) : 15;
    setDurationMins(String(mins));
    setMarkConceptDone(false);
    setShowAddProject(false);
    setProjectAutoHint(false);
    setGoalAutoHint(false);

    // Load live projects and goals cleanly + auto-link matching session target
    Promise.allSettled([
      authFetch('/api/v1/projects').then(async (r) => (r.ok ? r.json() : null)),
      authFetch('/api/v1/personal-goals/state').then(async (r) => (r.ok ? r.json() : null)),
    ]).then(([pRes, gRes]) => {
      const loadedProjects =
        pRes.status === 'fulfilled' && Array.isArray(pRes.value?.items)
          ? (pRes.value.items as Array<{ id: string; title: string; status: string; category?: string; techStack?: string[] }>).map((p) => ({
              id: p.id,
              title: p.title,
              status: p.status,
              category: p.category,
              techStack: p.techStack,
            }))
          : [];
      setProjects(loadedProjects);

      const loadedGoalsState =
        gRes.status === 'fulfilled' && gRes.value ? (gRes.value as PersonalGoalsState) : null;
      if (loadedGoalsState) setPgState(loadedGoalsState);

      const match = findBestProjectAndGoalMatch({
        label: label.trim(),
        category: validCat,
        projects: loadedProjects,
        goals: loadedGoalsState?.goals || [],
        settings: loadDailyAutomationSettings(user?.uid || null),
        explicitProjectId: timerProjectId,
        explicitGoalId: timerGoalId,
      });
      if (match.projectId) {
        setProjectId(match.projectId);
        setProjectAutoHint(match.projectAutoMatched);
      }
      if (match.goalId) {
        setGoalId(match.goalId);
        setGoalAutoHint(match.goalAutoMatched);
      }
    });
  }, [pendingReturnPrompt, label, category, elapsedSeconds, timerProjectId, timerGoalId, user?.uid]);

  const matchingConcepts = useMemo(() => {
    if (!pgState?.concepts) return [];
    if (!goalId) return [];
    return pgState.concepts.filter((c) => c.goalId === goalId);
  }, [pgState, goalId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Math.max(1, Math.min(720, Math.round(Number(durationMins) || 0)));
    const cleanTitle = title.trim() || `${selectedCat} learning session`;
    const istNow = getIstNowParts();
    setSaving(true);

    try {
      // Split across consecutive hours automatically when duration > 60m
      const slots: number[] = [];
      let remaining = mins;
      let cursor = istNow.hour;
      while (remaining > 0 && slots.length < 12) {
        slots.push(cursor);
        remaining -= Math.min(60, remaining);
        cursor = (cursor - 1 + 24) % 24;
      }

      const prefix = createTtMutationId('screen-timer');
      const descParts = [notes.trim()];
      if (screenOffSeconds >= 30) {
        descParts.push(`Screen-on session (${formatMinutes(Math.round(screenOffSeconds / 60))} screen-off excluded)`);
      } else {
        descParts.push('Tracked with screen-on learning timer');
      }
      const description = descParts.filter(Boolean).join(' · ');

      if (slots.length === 1) {
        const res = await authFetch('/api/v1/time-tracker/entries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entryDate: istNow.date,
            hourSlot: slots[0],
            category: selectedCat,
            activityName: cleanTitle,
            description,
            durationMinutes: Math.min(60, mins),
            source: 'manual',
            linkedGoalId: goalId || null,
            linkedConceptId: conceptId || null,
            linkedProjectId: projectId || null,
            clientMutationId: prefix,
          }),
        });

        if (res.headers.get('x-careeros-source') === 'local-db') {
          const base = await getCachedTimeTrackerDay(user?.uid || null, istNow.date);
          await saveOfflineEntryLocally({
            userId: user?.uid || null,
            base,
            entryDate: istNow.date,
            hourSlot: slots[0],
            category: selectedCat,
            activityName: cleanTitle,
            description,
            durationMinutes: Math.min(60, mins),
            source: 'manual',
            linkedGoalId: goalId || null,
            linkedConceptId: conceptId || null,
            linkedProjectId: projectId || null,
            clientMutationId: prefix,
          });
          toast.info(`Saved ${mins}m offline — will sync to database when online.`);
          reset();
          onLogged?.();
          return;
        }

        const data = (await res.json().catch(() => ({}))) as { error?: string; id?: string; entry?: { id?: string } };
        if (!res.ok) {
          toast.error(data.error || 'Could not log session — this hour may already be full.');
          return;
        }
        if (!(data.id || data.entry?.id)) {
          toast.error('Server did not return a confirmed database ID.');
          return;
        }
      } else {
        const res = await authFetch('/api/v1/time-tracker/entries/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entryDate: istNow.date,
            hourSlots: slots,
            category: selectedCat,
            activityName: cleanTitle,
            description,
            durationMinutes: 60,
            fillRemainingOnly: true,
            source: 'manual',
            linkedGoalId: goalId || null,
            linkedConceptId: conceptId || null,
            linkedProjectId: projectId || null,
            clientMutationIdPrefix: prefix,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          createdCount?: number;
          totalMinutesAdded?: number;
          error?: string;
        };
        if (!res.ok) {
          toast.error(data.error || 'Could not log multi-hour session.');
          return;
        }
      }

      // If user checked "Mark concept Completed", update goal concept & recalculate progressPct immediately!
      let goalProgressMsg = '';
      if (markConceptDone && conceptId) {
        const cRes = await authFetch(`/api/v1/personal-goals/concepts/${encodeURIComponent(conceptId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'Completed' }),
        });
        if (cRes.ok) {
          const cData = (await cRes.json().catch(() => ({}))) as { progressPct?: number };
          if (typeof cData.progressPct === 'number') {
            goalProgressMsg = ` · Goal progress now ${cData.progressPct}%`;
          }
        }
      }

      window.dispatchEvent(new Event('careeros-time-tracker-updated'));
      window.dispatchEvent(new Event('careeros-goals-updated'));
      toast.success(`Logged ${formatMinutes(mins)} to your day${goalProgressMsg}!`);
      reset();
      onLogged?.();
    } catch {
      toast.error('Could not save session — check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={pendingReturnPrompt}
      onClose={() => !saving && dismissReturnPrompt()}
      title="Welcome Back — Log Learning Session"
      subtitle={
        pausedByScreenOff
          ? 'Timer paused automatically when your screen turned off.'
          : 'Add quick details so your timeline, projects, and goals stay updated.'
      }
    >
      <form onSubmit={handleSave} className="space-y-4">
        {/* Measured Screen-On Summary */}
        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#B9FF62]/20 text-[#3B6B00] dark:text-[#B9FF62] flex items-center justify-center">
              {pausedByScreenOff ? <Pause className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
            </span>
            <div>
              <div className="font-mono text-base font-bold tabular-nums">
                {formatClock(elapsedSeconds)} active
              </div>
              <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C]">
                {screenOffSeconds >= 30
                  ? `${formatClock(screenOffSeconds)} screen-off excluded`
                  : 'Exact screen-on learning time'}
              </div>
            </div>
          </div>
          <SecondaryButton
            type="button"
            disabled={saving}
            onClick={() => start()}
            className="min-h-[34px] py-1 px-3 text-xs"
          >
            <Play className="w-3.5 h-3.5" /> Resume Timer
          </SecondaryButton>
        </div>

        <Field label="What did you learn or build?">
          <input
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. RAG chunking, Graph BFS practice, Auth API"
            required
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <Field label="Category">
              <select
                className={inputClass}
                value={selectedCat}
                onChange={(e) => setSelectedCat(e.target.value as ActivityCategory)}
              >
                {ACTIVITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Minutes">
            <input
              type="number"
              min={1}
              max={720}
              className={`${inputClass} tabular-nums`}
              value={durationMins}
              onChange={(e) => setDurationMins(e.target.value)}
              required
            />
          </Field>
        </div>

        {/* Project selector + inline quick add */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[#4D584F] dark:text-[#B4BEB6] inline-flex items-center gap-1.5">
              <span>Project (optional)</span>
              {projectAutoHint && projectId && (
                <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#B9FF62]/20 text-[#2F5700] dark:text-[#B9FF62]">
                  Auto-linked
                </span>
              )}
            </label>
            {!showAddProject && (
              <button
                type="button"
                onClick={() => setShowAddProject(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#3B6B00] dark:text-[#B9FF62] hover:underline cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" /> + Add New Project
              </button>
            )}
          </div>
          {showAddProject ? (
            <QuickAddProjectInline
              onCancel={() => setShowAddProject(false)}
              onCreated={(created) => {
                setProjects((prev) => [created, ...prev]);
                setProjectId(created.id);
                setShowAddProject(false);
              }}
            />
          ) : (
            <select
              className={inputClass}
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">No project linked</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.status})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Goal & Concept Progress Update */}
        {pgState && pgState.goals.length > 0 && (
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Field label={goalAutoHint && goalId ? 'Update Goal Progress (Auto-linked)' : 'Update Goal Progress'}>
                <select
                  className={inputClass}
                  value={goalId}
                  onChange={(e) => {
                    setGoalId(e.target.value);
                    setGoalAutoHint(false);
                    setConceptId('');
                    setMarkConceptDone(false);
                  }}
                >
                  <option value="">Auto from category</option>
                  {pgState.goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title} ({g.progressPct}%)
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Roadmap Concept (optional)">
                <select
                  className={inputClass}
                  value={conceptId}
                  onChange={(e) => setConceptId(e.target.value)}
                  disabled={!goalId}
                >
                  <option value="">Add minutes to goal total</option>
                  {matchingConcepts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.status})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {conceptId && (
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#2F5700] dark:text-[#B9FF62] cursor-pointer">
                <input
                  type="checkbox"
                  checked={markConceptDone}
                  onChange={(e) => setMarkConceptDone(e.target.checked)}
                />
                <span>Also mark this concept Completed (updates goal % immediately)</span>
              </label>
            )}
          </div>
        )}

        <Field label="Quick Notes (optional)">
          <textarea
            rows={2}
            className={textareaClass}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key takeaways, links, or next step…"
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E6EBE5] dark:border-[#202621]">
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              reset();
              toast.info('Session discarded.');
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#6E7A70] hover:text-red-500 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Discard
          </button>
          <div className="flex items-center gap-2">
            <SecondaryButton type="button" disabled={saving} onClick={dismissReturnPrompt}>
              Later
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={saving}>
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Saving…' : 'Save & Update Goals'}
            </PrimaryButton>
          </div>
        </div>
      </form>
    </Modal>
  );
}
