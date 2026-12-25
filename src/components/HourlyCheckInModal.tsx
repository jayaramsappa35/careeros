import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Clock,
  FileUp,
  History,
  Link2,
  Pause,
  PauseCircle,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useReminders, type PendingCheckInFile } from '../context/ReminderContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { fetchWithOfflineCache } from '../lib/syncEngine.ts';
import { authFetch } from '../lib/firebase.ts';
import { enqueuePgMutation } from '../lib/personalGoalsOfflineSync.ts';
import type { CheckInCompletionStatus, CareerGoal, Project, Skill } from '../types/career.ts';
import type { PersonalGoalsState } from '../types/personalGoals.ts';
import { ACTIVITY_CATEGORIES, type ActivityCategory } from '../types/timeTracker.ts';
import { normalizeToFixedCategory } from '../lib/timeTrackerSync.ts';
import {
  Field,
  Modal,
  PrimaryButton,
  SecondaryButton,
  inputClass,
  textareaClass,
} from './ui/Primitives.tsx';

const COMPLETION_STATUSES: CheckInCompletionStatus[] = [
  'Planned',
  'In Progress',
  'Completed',
  'Blocked',
  'Not Started',
];

const EVIDENCE_TYPES = [
  'GitHub Link',
  'Commit',
  'PR',
  'Screenshot',
  'Screen Recording',
  'Project URL',
  'Document',
  'PDF',
  'Certificate',
  'Assessment',
  'Learning Notes',
  'Reflection',
] as const;

const ALLOWED_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
]);

export function HourlyCheckInModal({ onLogged }: { onLogged?: () => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const {
    modalOpen,
    closeCheckIn,
    currentWindow,
    targetCheckIn,
    preferences,
    submitCheckIn,
    snoozeCheckIn,
    holdCheckIn,
    pauseReminders,
    resumeReminders,
  } = useReminders();

  const userId = user?.uid || null;

  const [category, setCategory] = useState<ActivityCategory>('Full-Stack Development');
  const [activityPerformed, setActivityPerformed] = useState('');
  const [workCompleted, setWorkCompleted] = useState('');
  const [remainingText, setRemainingText] = useState('');
  const [actualMinutes, setActualMinutes] = useState(String(preferences.intervalMinutes || 60));
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [completionStatus, setCompletionStatus] = useState<CheckInCompletionStatus>('Completed');
  const [linkedSkillId, setLinkedSkillId] = useState('');
  const [linkedProjectId, setLinkedProjectId] = useState('');
  const [linkedGoalId, setLinkedGoalId] = useState('');
  const [linkedTrackSlug, setLinkedTrackSlug] = useState('');
  const [linkedTopicSlug, setLinkedTopicSlug] = useState('');
  const [evidenceType, setEvidenceType] = useState<string>('GitHub Link');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [noEvidenceReason, setNoEvidenceReason] = useState('');
  const [attachment, setAttachment] = useState<PendingCheckInFile | null>(null);
  const [alsoLogActivity, setAlsoLogActivity] = useState(true);
  const [showExtras, setShowExtras] = useState(false);

  const [showHoldBox, setShowHoldBox] = useState(false);
  const [holdMode, setHoldMode] = useState<'hold' | 'unavailable'>('hold');
  const [holdReason, setHoldReason] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState('');

  const [skills, setSkills] = useState<Skill[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [goals, setGoals] = useState<CareerGoal[]>([]);
  const [pgState, setPgState] = useState<PersonalGoalsState | null>(null);
  const [linkedConceptId, setLinkedConceptId] = useState('');

  // Populate form when opening for a specific pending/snoozed/on-hold record or fresh window
  useEffect(() => {
    if (!modalOpen) return;
    setValidationError('');
    setShowHoldBox(false);
    setShowHistory(false);
    setAttachment(null);

    if (targetCheckIn) {
      setCategory(normalizeToFixedCategory(targetCheckIn.category, targetCheckIn.activityPerformed));
      setActivityPerformed(targetCheckIn.activityPerformed || targetCheckIn.summary || '');
      const rawComp = targetCheckIn.workCompleted || '';
      const remSplit = rawComp.split(/\nRemaining:\s*/i);
      setWorkCompleted(remSplit[0] || '');
      setRemainingText(remSplit[1] || '');
      setActualMinutes(String(targetCheckIn.actualMinutes || preferences.intervalMinutes || 60));
      setEstimatedMinutes(
        targetCheckIn.estimatedMinutes !== null && targetCheckIn.estimatedMinutes !== undefined
          ? String(targetCheckIn.estimatedMinutes)
          : '',
      );
      setCompletionStatus(targetCheckIn.completionStatus || 'Completed');
      setLinkedSkillId(targetCheckIn.linkedSkillId || '');
      setLinkedProjectId(targetCheckIn.linkedProjectId || '');
      setLinkedGoalId(targetCheckIn.linkedGoalId || '');
      setLinkedTrackSlug(targetCheckIn.linkedTrackSlug || '');
      setLinkedTopicSlug(targetCheckIn.linkedTopicSlug || '');
      setEvidenceType(targetCheckIn.evidenceType || 'GitHub Link');
      setEvidenceUrl(targetCheckIn.evidenceUrl || '');
      setNoEvidenceReason(targetCheckIn.noEvidenceReason || '');
      setHoldReason(targetCheckIn.holdReason || '');
      setShowExtras(Boolean(targetCheckIn.evidenceUrl || targetCheckIn.hasUploadedFile));
    } else {
      setCategory('Full-Stack Development');
      setActivityPerformed('');
      setWorkCompleted('');
      setRemainingText('');
      setActualMinutes(String(preferences.intervalMinutes || 60));
      setEstimatedMinutes('');
      setCompletionStatus('Completed');
      setLinkedSkillId('');
      setLinkedProjectId('');
      setLinkedGoalId('');
      setLinkedConceptId('');
      setLinkedTrackSlug('');
      setLinkedTopicSlug('');
      setEvidenceType('GitHub Link');
      setEvidenceUrl('');
      setNoEvidenceReason('');
      setHoldReason('');
      setShowExtras(false);
    }
  }, [modalOpen, targetCheckIn, preferences.intervalMinutes]);

  // Load skills, projects, goals from offline cache so dropdowns work offline
  useEffect(() => {
    if (!modalOpen || !userId) return;
    let active = true;
    Promise.allSettled([
      fetchWithOfflineCache<{ items: Skill[] }>(userId, 'skills', '/api/v1/skills'),
      fetchWithOfflineCache<{ items: Project[] }>(userId, 'projects', '/api/v1/projects'),
      fetchWithOfflineCache<{ items: CareerGoal[] }>(userId, 'goals', '/api/v1/goals'),
      authFetch('/api/v1/personal-goals/state').then((r) => (r.ok ? r.json() : null)),
    ]).then(([sRes, pRes, gRes, pgRes]) => {
      if (!active) return;
      if (sRes.status === 'fulfilled') setSkills(sRes.value.data.items ?? []);
      if (pRes.status === 'fulfilled') setProjects(pRes.value.data.items ?? []);
      if (gRes.status === 'fulfilled') setGoals(gRes.value.data.items ?? []);
      if (pgRes.status === 'fulfilled' && pgRes.value) {
        setPgState(pgRes.value as PersonalGoalsState);
      }
    });
    return () => {
      active = false;
    };
  }, [modalOpen, userId]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_MIMES.has(file.type)) {
      toast.error('Only PDF, PNG, JPG, WebP, TXT, or Markdown files are supported.');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Attachment must be 5 MB or smaller.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setAttachment({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        dataBase64: base64,
      });
    };
    reader.readAsDataURL(file);
  };

  const hasEvidence = Boolean(
    evidenceUrl.trim() || attachment || targetCheckIn?.hasUploadedFile,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');

    if (!activityPerformed.trim()) {
      setValidationError('Answer "What did you work on?" before saving.');
      return;
    }
    if (!workCompleted.trim()) {
      setValidationError('Answer "What did you complete?" before saving.');
      return;
    }
    if (evidenceUrl.trim() && !/^https?:\/\/\S+$/i.test(evidenceUrl.trim())) {
      setValidationError('Evidence URL must start with https:// or http://.');
      return;
    }

    const combinedCompleted = remainingText.trim()
      ? `${workCompleted.trim()}\nRemaining: ${remainingText.trim()}`
      : workCompleted.trim();
    const effectiveNoEvidence =
      hasEvidence
        ? noEvidenceReason.trim()
        : noEvidenceReason.trim() || 'Quick text check-in (self-reported, pending evidence)';

    setSaving(true);
    try {
      const minsNum = Math.max(1, Math.min(240, Number(actualMinutes) || 30));
      const submitResult = await submitCheckIn({
        category,
        activityPerformed: activityPerformed.trim(),
        workCompleted: combinedCompleted,
        actualMinutes: minsNum,
        estimatedMinutes: estimatedMinutes.trim()
          ? Math.max(0, Math.min(240, Number(estimatedMinutes) || 0))
          : null,
        linkedSkillId: linkedSkillId || null,
        linkedProjectId: linkedProjectId || null,
        linkedGoalId: linkedGoalId || null,
        linkedConceptId: linkedConceptId || null,
        linkedTrackSlug: linkedTrackSlug || null,
        linkedTopicSlug: linkedTopicSlug || null,
        evidenceType: evidenceType || 'Learning Notes',
        evidenceUrl: evidenceUrl.trim(),
        noEvidenceReason: effectiveNoEvidence,
        completionStatus,
        alsoLogActivity,
        attachment,
      });

      // Fallback goal sync only if TimeTracker auto-sync didn't already credit a learning goal
      if (
        !submitResult.appliedGoalUpdate &&
        linkedGoalId &&
        Array.isArray(pgState?.goals) &&
        pgState.goals.some((g) => g.id === linkedGoalId)
      ) {
        const logBody = {
          goalId: linkedGoalId,
          conceptId: linkedConceptId || null,
          minutes: minsNum,
          note: activityPerformed.trim(),
          source: 'check-in',
        };
        const logRes = await authFetch('/api/v1/personal-goals/log-time', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(logBody),
        }).catch(() => null);
        if (!logRes || logRes.headers.get('x-careeros-source') === 'local-db') {
          await enqueuePgMutation(userId, {
            method: 'POST',
            path: '/api/v1/personal-goals/log-time',
            body: logBody,
            label: `Check-in ${minsNum}m`,
          });
        }
      }
      onLogged?.();
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Unable to save check-in.');
    } finally {
      setSaving(false);
    }
  };

  const handleSnooze = async (minutes: 15 | 30 | 60) => {
    setSaving(true);
    try {
      await snoozeCheckIn(minutes, targetCheckIn);
      onLogged?.();
    } finally {
      setSaving(false);
    }
  };

  const handleHoldConfirm = async () => {
    const clean = holdReason.trim();
    if (!clean) {
      setValidationError(
        holdMode === 'unavailable'
          ? 'Please explain why you were unavailable or interrupted.'
          : 'Please provide a reason for keeping this check-in on hold.',
      );
      return;
    }
    setValidationError('');
    setSaving(true);
    try {
      const formattedReason =
        holdMode === 'unavailable' && !clean.startsWith('[Unavailable / Interrupted]')
          ? `[Unavailable / Interrupted] ${clean}`
          : clean;
      await holdCheckIn(formattedReason, targetCheckIn);
      onLogged?.();
    } finally {
      setSaving(false);
    }
  };

  const windowTitle = targetCheckIn
    ? `${targetCheckIn.checkInDate} · ${targetCheckIn.windowStart}–${targetCheckIn.windowEnd}`
    : `${currentWindow.checkInDate} · ${currentWindow.label}`;

  return (
    <Modal
      open={modalOpen}
      onClose={closeCheckIn}
      title={targetCheckIn ? 'Resume Hourly Accountability' : 'Mandatory Hourly Check-In'}
      subtitle={`Interval: ${windowTitle} (${preferences.timezone || 'Asia/Kolkata'})`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {targetCheckIn && targetCheckIn.id.startsWith('local-overdue-') && (
          <div className="rounded-xl bg-[#FF7A3D]/12 border border-[#FF7A3D]/40 p-3.5 text-sm text-[#A83C09] dark:text-[#FF9D70]">
            <div className="font-semibold">OVERDUE Check-In — Catch-Up Required</div>
            <p className="text-xs mt-1">
              Window {targetCheckIn.windowStart}–{targetCheckIn.windowEnd} elapsed without a report. Submit what you did or log &ldquo;Unavailable / Interrupted&rdquo; with an honest reason. It will never be marked completed automatically.
            </p>
          </div>
        )}

        {targetCheckIn && (
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold">
                Status: <span className="text-[#C24A10] dark:text-[#FF7A3D]">{targetCheckIn.accountabilityStatus}</span>
              </div>
              <div className="text-[#647066] dark:text-[#8E9890] tabular-nums">
                Preserved original record · Snoozed {targetCheckIn.snoozeCount}×
                {targetCheckIn.holdReason ? ` · Reason: ${targetCheckIn.holdReason}` : ''}
              </div>
            </div>
            {targetCheckIn.historyJson.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                <span>{showHistory ? 'Hide log' : 'History'}</span>
              </button>
            )}
          </div>
        )}

        {showHistory && targetCheckIn && targetCheckIn.historyJson.length > 0 && (
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3 space-y-1.5 max-h-36 overflow-y-auto text-xs">
            {targetCheckIn.historyJson.map((h, i) => (
              <div key={`${h.at}-${i}`} className="flex items-start justify-between gap-2">
                <span className="font-medium">
                  {h.action}
                  {h.toStatus ? ` → ${h.toStatus}` : ''}
                  {h.note ? ` (${h.note})` : ''}
                </span>
                <span className="text-[#6E7A70] tabular-nums shrink-0">
                  {new Date(h.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        )}

        {validationError && (
          <div className="rounded-xl bg-[#FF7A3D]/12 border border-[#FF7A3D]/40 px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#A83C09] dark:text-[#FF9D70]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Fixed 5-Category Quick Picker */}
        <Field label="Activity category (auto-syncs to 24h timeline)">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            {ACTIVITY_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  category === c
                    ? 'bg-[#B9FF62] text-[#0B0D0C]'
                    : 'bg-[#EEF2ED] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] text-[#4D584F] dark:text-[#9AA39C]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </Field>

        {/* 4 Simple Check-In Questions */}
        <Field label="1. What did you work on? *">
          <input
            type="text"
            className={`${inputClass} text-sm`}
            value={activityPerformed}
            onChange={(e) => setActivityPerformed(e.target.value)}
            placeholder="e.g. DSA Time Complexity / React Auth / Speaking drill"
          />
        </Field>

        <Field label="2. What did you complete? *">
          <textarea
            className={`${textareaClass} text-sm min-h-[84px]`}
            value={workCompleted}
            onChange={(e) => setWorkCompleted(e.target.value)}
            placeholder="Simple summary of what you finished during this hour..."
          />
        </Field>

        <Field label="3. What is remaining?">
          <input
            type="text"
            className={`${inputClass} text-sm`}
            value={remainingText}
            onChange={(e) => setRemainingText(e.target.value)}
            placeholder="Anything unfinished that should carry over..."
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="4. Time spent (min) *">
            <input
              type="number"
              min={1}
              max={240}
              className={`${inputClass} tabular-nums text-sm`}
              value={actualMinutes}
              onChange={(e) => setActualMinutes(e.target.value)}
            />
          </Field>
          <Field label="Goal">
            <select
              className={`${inputClass} text-sm`}
              value={linkedGoalId}
              onChange={(e) => {
                setLinkedGoalId(e.target.value);
                setLinkedConceptId('');
              }}
            >
              <option value="">Select goal (optional)</option>
              {[
                ...(Array.isArray(pgState?.goals) ? pgState.goals : []),
                ...goals.filter((g) => !(Array.isArray(pgState?.goals) ? pgState.goals : []).some((pg) => pg.id === g.id)),
              ].map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Completion status">
            <select
              className={`${inputClass} text-sm`}
              value={completionStatus}
              onChange={(e) => setCompletionStatus(e.target.value as CheckInCompletionStatus)}
            >
              {COMPLETION_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {/* Linked Personal Goal Concept */}
        {pgState && linkedGoalId && Array.isArray(pgState.goals) && pgState.goals.some((g) => g.id === linkedGoalId) && (
          <Field label="Concept worked on (auto-adds minutes to this concept)">
            <select
              className={`${inputClass} text-sm`}
              value={linkedConceptId}
              onChange={(e) => setLinkedConceptId(e.target.value)}
            >
              <option value="">General goal progress</option>
              {(Array.isArray(pgState.concepts) ? pgState.concepts : [])
                .filter((c) => c.goalId === linkedGoalId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
            </select>
          </Field>
        )}

        <button
          type="button"
          onClick={() => setShowExtras((v) => !v)}
          className="text-sm font-semibold text-[#4B8200] dark:text-[#B9FF62] hover:underline cursor-pointer"
        >
          {showExtras ? 'Hide optional evidence & links' : '+ Add optional evidence, screenshot, or links'}
        </button>

        {showExtras && (
          <div className="space-y-4">
        {/* Linked Skill / Project / Planned */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Planned (optional)">
            <input
              type="number"
              min={0}
              max={240}
              className={`${inputClass} tabular-nums`}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(e.target.value)}
              placeholder="e.g. 60"
            />
          </Field>
          <Field label="Related skill">
            <select
              className={inputClass}
              value={linkedSkillId}
              onChange={(e) => setLinkedSkillId(e.target.value)}
            >
              <option value="">None</option>
              {skills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Related project">
            <select
              className={inputClass}
              value={linkedProjectId}
              onChange={(e) => setLinkedProjectId(e.target.value)}
            >
              <option value="">None</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {/* Strict Evidence Block */}
        <div className="rounded-2xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              Supporting Evidence
            </span>
            <span className="text-xs font-medium text-[#647066] dark:text-[#8E9890]">
              {hasEvidence ? 'Will submit as: Evidence submitted' : 'Will submit as: Evidence required'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Evidence type">
              <select
                className={inputClass}
                value={evidenceType}
                onChange={(e) => setEvidenceType(e.target.value)}
              >
                {EVIDENCE_TYPES.map((et) => (
                  <option key={et} value={et}>
                    {et}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Evidence URL (GitHub, commit, PR, deployment, doc)">
              <div className="relative">
                <Link2 className="w-3.5 h-3.5 text-[#6E7A70] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="url"
                  className={`${inputClass} pl-8`}
                  value={evidenceUrl}
                  onChange={(e) => setEvidenceUrl(e.target.value)}
                  placeholder="https://github.com/..."
                />
              </div>
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 min-h-[38px] px-3 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-xs font-medium cursor-pointer hover:border-[#B9FF62]">
              <FileUp className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>Attach screenshot / PDF / notes (≤5 MB)</span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {attachment && (
              <div className="inline-flex items-center gap-1.5 text-xs text-[#3E6E00] dark:text-[#B9FF62]">
                <span className="truncate max-w-[180px]">{attachment.fileName}</span>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="p-0.5 cursor-pointer"
                  aria-label="Remove attachment"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {!attachment && targetCheckIn?.hasUploadedFile && (
              <span className="text-xs text-[#3E6E00] dark:text-[#B9FF62]">
                File already attached to this check-in
              </span>
            )}
          </div>

          <Field
            label={
              hasEvidence
                ? 'Additional evidence notes (optional)'
                : 'Why is evidence unavailable right now? *'
            }
          >
            <input
              type="text"
              className={inputClass}
              value={noEvidenceReason}
              onChange={(e) => setNoEvidenceReason(e.target.value)}
              placeholder={
                hasEvidence
                  ? 'e.g. PR #42 covers the backend changes'
                  : 'e.g. Reading textbook offline; notes will be uploaded tonight'
              }
            />
          </Field>

          <p className="text-xs text-[#647066] dark:text-[#8A958C]">
            Nothing is labeled Verified without real attached evidence and explicit review.
          </p>
        </div>

        <label className="flex items-center gap-2.5 text-xs text-[#4D584F] dark:text-[#A4AEA6] cursor-pointer">
          <input
            type="checkbox"
            checked={alsoLogActivity}
            onChange={(e) => setAlsoLogActivity(e.target.checked)}
            className="rounded border-[#242A25] accent-[#B9FF62]"
          />
          <span>Also record in Daily Log & Analytics (keeps exact evidence status)</span>
        </label>
          </div>
        )}

        {/* Inline Hold / Unavailable Box */}
        {showHoldBox && (
          <div className="rounded-xl bg-[#FF7A3D]/10 border border-[#FF7A3D]/35 p-3.5 space-y-2.5">
            <Field
              label={
                holdMode === 'unavailable'
                  ? 'Why were you unavailable or interrupted? * (kept non-completed)'
                  : 'Reason for keeping on hold * (preserved in Progress Monitor)'
              }
            >
              <input
                type="text"
                className={inputClass}
                value={holdReason}
                onChange={(e) => setHoldReason(e.target.value)}
                placeholder={
                  holdMode === 'unavailable'
                    ? 'e.g. College exam, power cut, medical appointment, family work'
                    : 'e.g. In class / travel / awaiting lab result'
                }
              />
            </Field>
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={() => setShowHoldBox(false)}>
                Cancel
              </SecondaryButton>
              <PrimaryButton type="button" onClick={handleHoldConfirm} disabled={saving}>
                {holdMode === 'unavailable' ? 'Log Unavailable / Interrupted' : 'Confirm Keep on Hold'}
              </PrimaryButton>
            </div>
          </div>
        )}

        {/* Footer Controls: Snooze 15 / 30 / 60, Unavailable/Interrupted, Hold, Pause, Submit */}
        <div className="space-y-3 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#6E7A70] w-full sm:w-auto sm:mr-1">Can’t respond now?</span>
            {([15, 30, 60] as const).map((m) => (
              <button
                key={m}
                type="button"
                disabled={saving}
                onClick={() => handleSnooze(m)}
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] text-xs font-medium text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1E241F] cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Snooze {m}m</span>
              </button>
            ))}
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setHoldMode('unavailable');
                setShowHoldBox(true);
              }}
              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[#FF7A3D]/50 bg-[#FF7A3D]/10 text-xs font-semibold text-[#A83C09] dark:text-[#FF9D70] hover:bg-[#FF7A3D]/20 cursor-pointer"
            >
              <AlertCircle className="w-3.5 h-3.5" />
              <span>Unavailable</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setHoldMode('hold');
                setShowHoldBox((v) => !v);
              }}
              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[#FF7A3D]/40 text-xs font-medium text-[#C24A10] dark:text-[#FF7A3D] hover:bg-[#FF7A3D]/10 cursor-pointer"
            >
              <PauseCircle className="w-3.5 h-3.5" />
              <span>Keep on Hold</span>
            </button>
            <button
              type="button"
              onClick={preferences.paused ? resumeReminders : pauseReminders}
              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] text-xs text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1E241F] cursor-pointer"
            >
              {preferences.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{preferences.paused ? 'Resume' : 'Pause'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-1">
            <SecondaryButton type="button" onClick={closeCheckIn}>
              Close
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Submit Report'}
            </PrimaryButton>
          </div>
        </div>
      </form>
    </Modal>
  );
}
