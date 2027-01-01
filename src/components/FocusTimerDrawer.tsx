import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Mic, Pause, PictureInPicture2, Play, Plus, RotateCcw, Smartphone, Target, Volume2, VolumeX } from 'lucide-react';
import {
  formatClock,
  useFocusTimer,
  type QuickAddPrefill,
  type TimerTargetTab,
} from '../context/FocusTimerContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { useToast } from '../context/ToastContext.tsx';
import { normalizeToFixedCategory, syncBlockToTimeTracker } from '../lib/timeTrackerSync.ts';
import { getIstNowParts } from '../lib/timeTrackerUtils.ts';
import { ACTIVITY_CATEGORIES } from '../types/timeTracker.ts';
import type { PersonalGoalsState } from '../types/personalGoals.ts';
import { Field, Modal, PrimaryButton, SecondaryButton, inputClass } from './ui/Primitives.tsx';
import { isDocumentPiPSupported, openTimerPipWindow } from '../lib/timerPipWindow.ts';

const POMODORO_PRESETS = [
  { label: '15m', minutes: 15, isBreak: false },
  { label: '25m', minutes: 25, isBreak: false },
  { label: '45m', minutes: 45, isBreak: false },
  { label: '50m', minutes: 50, isBreak: false },
  { label: '5m Break', minutes: 5, isBreak: true },
];

const TARGET_OPTIONS: { key: TimerTargetTab; label: string }[] = [
  { key: 'activity', label: 'Activity' },
  { key: 'learning', label: 'Study Session' },
  { key: 'communication', label: 'Speaking' },
];

export function FocusTimerDrawer({
  onLogToQuickAdd,
  onSyncedTimeline,
  onOpenVoice,
}: {
  onLogToQuickAdd: (prefill: QuickAddPrefill) => void;
  onSyncedTimeline?: () => void;
  onOpenVoice?: () => void;
}) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const {
    mode,
    presetMinutes,
    isBreak,
    targetTab,
    label,
    category,
    status,
    panelOpen,
    elapsedSeconds,
    screenOffSeconds,
    displaySeconds,
    progressPct,
    suggestedMinutes,
    soundEnabled,
    autoPauseOnScreenOff,
    pausedByScreenOff,
    setSoundEnabled,
    setAutoPauseOnScreenOff,
    setMode,
    setPreset,
    setTargetTab,
    setLabel,
    setCategory,
    start,
    pause,
    reset,
    closePanel,
    finishAndPrompt,
    buildPrefillAndReset,
  } = useFocusTimer();

  const { toast } = useToast();
  const [pgState, setPgState] = useState<PersonalGoalsState | null>(null);
  const [goalId, setGoalId] = useState('');
  const [conceptId, setConceptId] = useState('');
  const [syncingGoal, setSyncingGoal] = useState(false);
  const [syncingTimeline, setSyncingTimeline] = useState(false);

  useEffect(() => {
    if (!panelOpen) return;
    authFetch('/api/v1/personal-goals/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PersonalGoalsState | null) => {
        if (d) setPgState(d);
      })
      .catch(() => {});
  }, [panelOpen]);

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPct / 100) * circumference;
  const ringColor = isBreak ? '#FF7A3D' : '#B9FF62';
  const normalizedCategory = normalizeToFixedCategory(
    targetTab === 'communication' ? 'Communication' : category,
    label,
  );

  const handleLog = () => {
    const prefill = buildPrefillAndReset();
    onLogToQuickAdd({
      ...prefill,
      category: normalizedCategory,
    });
  };

  const handleLogToTimeline = async () => {
    setSyncingTimeline(true);
    try {
      const mins = Math.max(1, suggestedMinutes);
      const istNow = getIstNowParts();
      const cat = isBreak ? 'Others' : normalizedCategory;
      const sessionTitle = label.trim() || (isBreak ? 'Focus break' : `${cat} focus session`);
      const result = await syncBlockToTimeTracker({
        userId,
        entryDate: istNow.date,
        hourSlot: istNow.hour,
        category: cat,
        activityName: sessionTitle,
        description: `Logged directly from Focus Timer (${mode === 'pomodoro' ? 'Pomodoro' : 'Stopwatch'}).`,
        durationMinutes: mins,
        linkedConceptId: conceptId || null,
        source: 'manual',
      });
      if (result.syncedMinutes > 0) {
        toast.success(`Synced ${result.syncedMinutes}m to ${String(istNow.hour).padStart(2, '0')}:00 on your 24h timeline.`);
        onSyncedTimeline?.();
        reset();
        closePanel();
      } else {
        toast.error(result.skippedReason || 'Could not sync timer block to 24h timeline.');
      }
    } finally {
      setSyncingTimeline(false);
    }
  };

  const handleLogToGoal = async () => {
    if (!goalId) return;
    setSyncingGoal(true);
    try {
      const mins = Math.max(1, suggestedMinutes);
      const istNow = getIstNowParts();
      const selectedGoal = pgState?.goals.find((g) => g.id === goalId);
      const goalCat = normalizeToFixedCategory(
        normalizedCategory === 'Others' ? selectedGoal?.category || 'Full-Stack Development' : normalizedCategory,
        `${selectedGoal?.title || ''} ${label}`,
      );
      const effectiveCat = goalCat === 'Others' ? 'Full-Stack Development' : goalCat;

      const timelineRes = await syncBlockToTimeTracker({
        userId,
        entryDate: istNow.date,
        hourSlot: istNow.hour,
        category: effectiveCat,
        activityName: label.trim() || selectedGoal?.title || 'Goal focus session',
        description: `Focus timer synced with goal${selectedGoal ? ` (${selectedGoal.title})` : ''}.`,
        durationMinutes: mins,
        linkedConceptId: conceptId || null,
        source: 'manual',
      });

      if (!timelineRes.appliedGoalUpdate) {
        const res = await authFetch('/api/v1/personal-goals/log-time', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            goalId,
            conceptId: conceptId || null,
            minutes: mins,
            note: label.trim() || 'Focus timer session',
            source: 'timer',
          }),
        });
        if (!res.ok) {
          toast.error('Could not sync timer session to goal.');
          return;
        }
      }

      toast.success(
        timelineRes.syncedMinutes > 0
          ? `Logged ${mins}m to your goal & synced ${timelineRes.syncedMinutes}m to 24h timeline!`
          : `Logged ${mins}m directly to your goal!`,
      );
      onSyncedTimeline?.();
      reset();
      closePanel();
    } finally {
      setSyncingGoal(false);
    }
  };

  return (
    <Modal
      open={panelOpen}
      onClose={closePanel}
      title="Focus Timer"
      subtitle="Logs straight into your 24h timeline, Personal Goals, or Quick Add."
    >
      <div className="space-y-5">
        {/* Mode Switch */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-[#EEF2ED] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-1 flex-1">
            {(['pomodoro', 'stopwatch'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`flex-1 min-h-[36px] rounded-lg text-xs font-semibold capitalize transition cursor-pointer ${
                  mode === m
                    ? 'bg-[#B9FF62] text-[#0B0D0C]'
                    : 'text-[#556157] dark:text-[#9AA39C] hover:text-[#101411] dark:hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {mode === 'pomodoro' && (
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              aria-label={soundEnabled ? 'Mute completion chime' : 'Enable completion chime'}
              className="w-10 h-10 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] flex items-center justify-center text-[#556157] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1E241F] cursor-pointer shrink-0"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Pomodoro Presets */}
        {mode === 'pomodoro' && (
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {POMODORO_PRESETS.map((p) => {
              const active = presetMinutes === p.minutes && isBreak === p.isBreak;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPreset(p.minutes, p.isBreak)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    active
                      ? p.isBreak
                        ? 'bg-[#FF7A3D] text-[#0B0D0C]'
                        : 'bg-[#101411] dark:bg-[#222923] text-[#F4F6F4] border border-[#B9FF62]/70'
                      : 'bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] text-[#556157] dark:text-[#9AA39C]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Timer Readout Ring */}
        <div className="flex flex-col items-center justify-center py-2">
          <div className="relative w-48 h-48 flex items-center justify-center">
            <svg className="w-48 h-48 -rotate-90" viewBox="0 0 192 192" aria-hidden="true">
              <circle
                cx="96"
                cy="96"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                className="text-[#E6ECE5] dark:text-[#202621]"
              />
              <circle
                cx="96"
                cy="96"
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-[#101411] dark:text-[#F4F6F4]">
                {formatClock(displaySeconds)}
              </span>
              <span className="mt-1 text-xs text-[#6E7A70] tabular-nums">
                {status === 'completed'
                  ? isBreak
                    ? 'Break complete'
                    : 'Focus complete'
                  : status === 'running'
                  ? isBreak
                    ? 'Taking a break'
                    : 'In focus'
                  : status === 'paused'
                  ? 'Paused'
                  : mode === 'stopwatch'
                  ? 'Ready to track'
                  : `${presetMinutes}m ${isBreak ? 'break' : 'focus'}`}
              </span>
            </div>
          </div>

          {elapsedSeconds > 0 && (
            <div className="mt-2 text-xs text-[#647066] dark:text-[#8E9890] tabular-nums text-center">
              {formatClock(elapsedSeconds)} active · logs as {suggestedMinutes} min
              {screenOffSeconds >= 30 && (
                <span className="ml-1.5 text-[#C2410C] dark:text-[#FF7A3D]">
                  · {formatClock(screenOffSeconds)} screen-off excluded
                </span>
              )}
              {pausedByScreenOff && (
                <div className="text-[11px] font-semibold text-[#C2410C] dark:text-[#FF7A3D] mt-0.5">
                  Paused automatically when screen turned off
                </div>
              )}
            </div>
          )}
        </div>

        {/* Screen-on Auto-Pause Toggle */}
        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#101411] dark:text-[#F4F6F4]">
              Auto-pause when screen turns off
            </div>
            <div className="text-[11px] text-[#647066] dark:text-[#8E9890]">
              Tracks active screen-on time only and prompts for details when you return.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoPauseOnScreenOff}
            onClick={() => setAutoPauseOnScreenOff(!autoPauseOnScreenOff)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition cursor-pointer ${
              autoPauseOnScreenOff
                ? 'bg-[#B9FF62] border-[#6EA900]'
                : 'bg-[#DCE2DB] dark:bg-[#242A25] border-[#C5CCC4] dark:border-[#343C36]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-[#0B0D0C] dark:bg-[#F4F6F4] transition-transform ${
                autoPauseOnScreenOff ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Main Controls */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {status === 'running' ? (
            <PrimaryButton type="button" onClick={pause} className="min-w-[120px]">
              <Pause className="w-4 h-4" />
              <span>Pause</span>
            </PrimaryButton>
          ) : (
            <PrimaryButton type="button" onClick={start} className="min-w-[120px]">
              <Play className="w-4 h-4" />
              <span>{status === 'paused' ? 'Resume' : status === 'completed' ? 'Restart' : 'Start'}</span>
            </PrimaryButton>
          )}
          {onOpenVoice && (
            <SecondaryButton
              type="button"
              onClick={() => {
                closePanel();
                onOpenVoice();
              }}
            >
              <Mic className="w-4 h-4 text-[#3B6B00] dark:text-[#B9FF62]" />
              <span>Speak Update</span>
            </SecondaryButton>
          )}
          {isDocumentPiPSupported() && (
            <SecondaryButton
              type="button"
              onClick={async () => {
                const res = await openTimerPipWindow(
                  {
                    clock: formatClock(displaySeconds),
                    label: label.trim(),
                    isRunning: status === 'running',
                    pausedByScreenOff,
                    hasElapsed: elapsedSeconds > 0,
                    autoPause: autoPauseOnScreenOff,
                  },
                  {
                    onToggleRun: () => (status === 'running' ? pause() : start()),
                    onFinishLog: () => finishAndPrompt(),
                    onOpenVoice: () => onOpenVoice?.(),
                    onToggleAutoPause: () => setAutoPauseOnScreenOff(!autoPauseOnScreenOff),
                  },
                );
                if (res.opened) {
                  toast.success('Floating popup opened — stays on top over VS Code and other apps!');
                } else {
                  toast.info(res.reason || 'Popup requires Chrome/Edge desktop.');
                }
              }}
            >
              <PictureInPicture2 className="w-4 h-4" />
              <span>Always-on-Top Popup</span>
            </SecondaryButton>
          )}
          {elapsedSeconds > 0 && (
            <SecondaryButton
              type="button"
              onClick={finishAndPrompt}
              className="border-[#6EA900]/60 text-[#3B6B00] dark:text-[#B9FF62]"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Finish &amp; Log Details</span>
            </SecondaryButton>
          )}
          <SecondaryButton
            type="button"
            onClick={reset}
            disabled={status === 'idle' && elapsedSeconds === 0}
            aria-label="Reset timer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset</span>
          </SecondaryButton>
        </div>

        {/* Shortcut Info */}
        <div className="rounded-xl bg-[#F4F6F3]/70 dark:bg-[#0E110F]/70 border border-[#E2E7E1] dark:border-[#242A25] px-3 py-2 flex items-start gap-2 text-[11px] text-[#58635A] dark:text-[#9AA39C]">
          <Smartphone className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#4B8200] dark:text-[#B9FF62]" />
          <span>
            Keep the mini timer floating on every CareerOS page. Add CareerOS to your phone home screen to launch directly into this timer (<code className="font-mono text-[10px]">?action=timer</code>).
          </span>
        </div>

        {/* Session Details & Fast Log */}
        <div className="pt-4 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3">
          <Field label="Session Label (optional)">
            <input
              className={inputClass}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Implemented API rate limiter, studied SQL joins..."
            />
          </Field>

          {!isBreak ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="24h Timeline Category">
                  <select
                    className={inputClass}
                    value={normalizedCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setCategory(nextCat);
                      if (nextCat === 'Communication' && targetTab !== 'communication') {
                        setTargetTab('communication');
                      }
                    }}
                  >
                    {ACTIVITY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Quick Add Tab">
                  <select
                    className={inputClass}
                    value={targetTab}
                    onChange={(e) => {
                      const nextTab = e.target.value as TimerTargetTab;
                      setTargetTab(nextTab);
                      if (nextTab === 'communication') {
                        setCategory('Communication');
                      }
                    }}
                  >
                    {TARGET_OPTIONS.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {pgState && Array.isArray(pgState.goals) && pgState.goals.length > 0 && (
                <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3 space-y-2.5">
                  <div className="text-[11px] font-semibold inline-flex items-center gap-1.5 text-[#3E6E00] dark:text-[#B9FF62]">
                    <Target className="w-3.5 h-3.5" />
                    <span>Sync directly to a Personal Goal &amp; 24h Timeline</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      className={inputClass}
                      value={goalId}
                      onChange={(e) => {
                        setGoalId(e.target.value);
                        setConceptId('');
                      }}
                    >
                      <option value="">Select goal…</option>
                      {pgState.goals.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.title}
                        </option>
                      ))}
                    </select>
                    <select
                      className={inputClass}
                      value={conceptId}
                      onChange={(e) => setConceptId(e.target.value)}
                      disabled={!goalId}
                    >
                      <option value="">Goal total only</option>
                      {(Array.isArray(pgState.concepts) ? pgState.concepts : [])
                        .filter((c) => c.goalId === goalId)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                    </select>
                  </div>
                  <PrimaryButton
                    type="button"
                    onClick={handleLogToGoal}
                    disabled={!goalId || syncingGoal}
                    className="w-full"
                  >
                    {syncingGoal ? 'Syncing…' : `Log ${suggestedMinutes}m to Goal Concept`}
                  </PrimaryButton>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <PrimaryButton
                  type="button"
                  onClick={handleLogToTimeline}
                  disabled={syncingTimeline}
                  className="w-full"
                >
                  <Clock className="w-4 h-4" />
                  <span>{syncingTimeline ? 'Saving…' : `Save ${suggestedMinutes}m to 24h Timeline`}</span>
                </PrimaryButton>
                <SecondaryButton type="button" onClick={handleLog} className="w-full">
                  <Plus className="w-4 h-4 text-[#3E6E00] dark:text-[#B9FF62]" />
                  <span>Open in Quick Add</span>
                </SecondaryButton>
              </div>
            </>
          ) : (
            <SecondaryButton
              type="button"
              onClick={handleLogToTimeline}
              disabled={syncingTimeline}
              className="w-full"
            >
              <Clock className="w-4 h-4 text-[#FF7A3D]" />
              <span>{syncingTimeline ? 'Saving…' : `Log ${suggestedMinutes}m break to 24h Timeline (Others)`}</span>
            </SecondaryButton>
          )}
        </div>
      </div>
    </Modal>
  );
}
