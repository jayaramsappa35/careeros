import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Flame, Lock, ShieldAlert, ShieldCheck, Timer, Wind, X } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { useFocusTimer } from '../../context/FocusTimerContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { computeResumeTarget } from '../../lib/personalGoalsEngine.ts';
import { getIstNowParts } from '../../lib/timeTrackerUtils.ts';
import {
  attachNativeRescueListener,
  consumePendingRescueLaunch,
  grantNativeTemporaryPass,
  normalizeGuardianConfig,
  OPEN_RESCUE_EVENT,
  type FocusGuardianConfig,
  type NativeRescueLaunchPayload,
} from '../../lib/nativeGuardian.ts';
import type { PersonalGoalsState } from '../../types/personalGoals.ts';

const PAUSE_SECONDS = 10;

const GROUNDING_PROMPTS = [
  'Is this app moving you closer to becoming an AI / Full-Stack Engineer?',
  'Five minutes of scrolling rarely stops at five minutes. Trade it for one real concept.',
  'Future you will thank you for closing the feed right here.',
  'Notice the urge to tap back — breathe once and take the driver’s seat.',
];

export function DistractionRescueOverlay() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const timer = useFocusTimer();

  const [payload, setPayload] = useState<NativeRescueLaunchPayload | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(PAUSE_SECONDS);
  const [showPassForm, setShowPassForm] = useState(false);
  const [passReason, setPassReason] = useState('');
  const [saving, setSaving] = useState(false);

  const [guardian, setGuardian] = useState<FocusGuardianConfig | null>(null);
  const [distractionUsed, setDistractionUsed] = useState(0);
  const [nextConcept, setNextConcept] = useState<{ title: string; goalTitle: string } | null>(null);

  const promptText = useMemo(() => {
    const idx = Math.floor((payload?.triggeredAtMs || Date.now()) / 1000) % GROUNDING_PROMPTS.length;
    return GROUNDING_PROMPTS[idx];
  }, [payload?.triggeredAtMs]);

  // Listen to native Android rescue launches + in-app rescue event
  useEffect(() => {
    const openWith = (p: NativeRescueLaunchPayload) => {
      setPayload(p);
      setSecondsLeft(PAUSE_SECONDS);
      setShowPassForm(false);
      setPassReason('');
    };

    const onWindowRescue = (e: Event) => {
      const custom = e as CustomEvent<NativeRescueLaunchPayload>;
      if (custom.detail?.openRescue) {
        openWith(custom.detail);
      }
    };
    window.addEventListener(OPEN_RESCUE_EVENT, onWindowRescue);

    consumePendingRescueLaunch().then((pending) => {
      if (pending?.openRescue) openWith(pending);
    });

    const detachNative = attachNativeRescueListener((nativePayload) => {
      if (nativePayload?.openRescue) openWith(nativePayload);
    });

    return () => {
      window.removeEventListener(OPEN_RESCUE_EVENT, onWindowRescue);
      detachNative();
    };
  }, []);

  // Load real mobile-usage budget + active roadmap next concept when rescue opens
  useEffect(() => {
    if (!payload) return;
    let cancelled = false;
    const today = getIstNowParts().date;

    Promise.all([
      authFetch(`/api/v1/mobile-usage/summary?period=daily&date=${today}`).then((r) => (r.ok ? r.json() : null)),
      authFetch(`/api/v1/personal-goals/state?date=${encodeURIComponent(today)}`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([usageData, goalsData]) => {
        if (cancelled) return;
        if (usageData?.settings) {
          setGuardian(normalizeGuardianConfig(usageData.settings.guardianConfig, today));
          setDistractionUsed(Number(usageData?.totals?.nonLearningMinutes) || 0);
        }
        if (goalsData && Array.isArray((goalsData as PersonalGoalsState).goals)) {
          const ps = goalsData as PersonalGoalsState;
          const aiGoal = ps.goals.find((g) => g.goalKey === 'goal-ai-engineer') || ps.goals[0];
          if (aiGoal) {
            const concepts = (ps.concepts || []).filter((c) => c.goalId === aiGoal.id);
            const resume = computeResumeTarget(concepts);
            if (resume) {
              setNextConcept({
                title: resume.title,
                goalTitle: aiGoal.title,
              });
            }
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [payload]);

  // 10-second breathing pause countdown
  useEffect(() => {
    if (!payload || secondsLeft <= 0) return;
    const t = window.setTimeout(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [payload, secondsLeft]);

  if (!payload) return null;

  const elapsed = PAUSE_SECONDS - secondsLeft;
  const breathPhase =
    secondsLeft === 0
      ? 'Pause complete — choose intentionally'
      : elapsed < 4
        ? 'Inhale slowly…'
        : elapsed < 6
          ? 'Hold gently…'
          : 'Exhale — drop the impulse';
  const progress = Math.min(1, elapsed / PAUSE_SECONDS);
  const ringRadius = 52;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = circumference * (1 - progress);

  const budget = guardian?.distractionBudgetMinutes ?? 45;
  const remaining = Math.max(0, budget - distractionUsed);
  const overBudget = distractionUsed > budget;

  const isLockdown = payload.mode === 'lockdown' || guardian?.mode === 'lockdown';
  const canDismiss = secondsLeft === 0 && !isLockdown;

  const recordGuardianEvent = async (body: {
    type: 'rescue' | 'pass';
    minutesSaved?: number;
    appName?: string;
    passReason?: string;
    activePassUntilMs?: number | null;
  }) => {
    try {
      const res = await authFetch('/api/v1/mobile-usage/guardian/event', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = (await res.json()) as { guardianConfig?: FocusGuardianConfig };
        if (data.guardianConfig) {
          setGuardian(normalizeGuardianConfig(data.guardianConfig, getIstNowParts().date));
        }
      }
    } catch {
      // Keep rescue flow smooth even if offline
    }
    window.dispatchEvent(new CustomEvent('careeros-mobile-usage-updated'));
  };

  const handleRescueToGoal = async (sprintMinutes: number) => {
    setSaving(true);
    try {
      const savedMinutes = Math.max(10, sprintMinutes);
      await recordGuardianEvent({
        type: 'rescue',
        minutesSaved: savedMinutes,
        appName: payload.appName || 'Distraction',
      });

      timer.setMode('pomodoro');
      timer.setPreset(sprintMinutes, false);
      timer.setTargetTab('learning');
      timer.setCategory(nextConcept?.goalTitle?.includes('Full-Stack') ? 'Full-Stack Development' : 'AI Engineering');
      timer.setLabel(nextConcept ? `Rescue Sprint: ${nextConcept.title}` : 'Focus Rescue Sprint');
      timer.start();
      timer.openPanel();

      toast.success(`Saved! +${savedMinutes}m protected — focus sprint started.`);
      setPayload(null);
      if (sprintMinutes === 15) {
        navigate('/goals');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleGrantPass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passReason.trim().length < 4) {
      toast.error('Write a quick honest reason (at least 4 characters) to unlock a 5-min pass.');
      return;
    }
    setSaving(true);
    try {
      const nativeUntil = await grantNativeTemporaryPass(5, passReason.trim());
      const untilMs = nativeUntil ?? Date.now() + 5 * 60 * 1000;
      await recordGuardianEvent({
        type: 'pass',
        passReason: passReason.trim().slice(0, 160),
        appName: payload.appName || 'Distraction',
        activePassUntilMs: untilMs,
      });
      toast.info('5-minute intentional pass unlocked. Shield resumes automatically after.');
      setPayload(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Focus Rescue Shield"
      className="fixed inset-0 z-[100] bg-[#070908]/95 backdrop-blur-xl text-[#F4F6F4] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#B9FF62]/30 bg-[#101412] shadow-2xl p-6 space-y-5 relative my-auto">
        {canDismiss && (
          <button
            type="button"
            onClick={() => setPayload(null)}
            aria-label="Close rescue shield"
            className="absolute top-4 right-4 min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#8E9890] hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        {/* Header */}
        <div className="flex items-center gap-3 pr-10">
          <div className="w-11 h-11 rounded-2xl bg-[#FF7A3D]/15 border border-[#FF7A3D]/40 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6 text-[#FF7A3D]" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#FF7A3D]">
              Focus Rescue Shield
            </div>
            <h2 className="text-lg font-bold tracking-tight truncate">
              Pause {payload.appName || 'the scroll'}?
            </h2>
            {typeof payload.continuousMinutes === 'number' && payload.continuousMinutes > 0 && (
              <p className="text-xs text-[#9AA39C]">
                {payload.continuousMinutes}m continuous session detected
              </p>
            )}
          </div>
        </div>

        {/* Breathing Pause Ring */}
        <div className="rounded-2xl bg-[#0B0D0C] border border-[#222823] p-5 flex flex-col items-center text-center gap-3">
          <div className="relative w-32 h-32 flex items-center justify-center">
            <svg className="w-32 h-32 -rotate-90" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r={ringRadius}
                fill="none"
                stroke="#1F2520"
                strokeWidth="8"
              />
              <circle
                cx="60"
                cy="60"
                r={ringRadius}
                fill="none"
                stroke={secondsLeft === 0 ? '#B9FF62' : '#FF7A3D'}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-1000 ease-linear"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              {secondsLeft > 0 ? (
                <>
                  <Wind className="w-4 h-4 text-[#B9FF62] mb-0.5" />
                  <span className="font-mono text-2xl font-bold tabular-nums">{secondsLeft}s</span>
                </>
              ) : (
                <ShieldCheck className="w-8 h-8 text-[#B9FF62]" />
              )}
            </div>
          </div>
          <div className="text-sm font-semibold text-[#E8EEE9]">{breathPhase}</div>
          <p className="text-xs text-[#9AA39C] leading-relaxed max-w-xs">{promptText}</p>
        </div>

        {/* Budget & Next Concept Anchor */}
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-2xl bg-[#161B17] border border-[#232A24] p-3 space-y-1">
            <div className="text-[#8E9890] flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-[#FF7A3D]" />
              <span>Budget left</span>
            </div>
            <div className={`font-mono text-base font-bold tabular-nums ${overBudget ? 'text-[#FF7A3D]' : 'text-[#B9FF62]'}`}>
              {overBudget ? `+${distractionUsed - budget}m over` : `${remaining}m`}
            </div>
          </div>
          <div className="rounded-2xl bg-[#161B17] border border-[#232A24] p-3 space-y-1">
            <div className="text-[#8E9890]">Next concept</div>
            <div className="font-semibold text-[#E8EEE9] line-clamp-2 leading-snug">
              {nextConcept?.title || 'Open your roadmap'}
            </div>
          </div>
        </div>

        {/* Escape Actions */}
        {!showPassForm ? (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleRescueToGoal(15)}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-[#B9FF62] hover:bg-[#a9f24e] text-[#0B0D0C] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-60"
            >
              <span>Save Me — 15m Micro-Sprint</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleRescueToGoal(25)}
              className="w-full min-h-[46px] px-4 rounded-2xl bg-[#191F1A] hover:bg-[#212922] border border-[#2D362E] text-[#E8EEE9] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-60"
            >
              <Timer className="w-4 h-4 text-[#B9FF62]" />
              <span>Lock In 25m Deep Focus</span>
            </button>
            <button
              type="button"
              disabled={secondsLeft > 0}
              onClick={() => setShowPassForm(true)}
              className="w-full min-h-[44px] px-4 rounded-2xl border border-[#242B25] text-[#9AA39C] hover:text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>
                {secondsLeft > 0
                  ? `Intentional 5-min pass unlocks in ${secondsLeft}s`
                  : 'I truly need 5 minutes (write reason)'}
              </span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleGrantPass} className="space-y-3 rounded-2xl bg-[#0B0D0C] border border-[#242B25] p-4">
            <label className="block text-xs font-semibold text-[#C5CFC7]">
              Why do you need this app right now?
              <input
                type="text"
                value={passReason}
                onChange={(e) => setPassReason(e.target.value)}
                placeholder="e.g., Replying to a teammate, checking an urgent update"
                autoFocus
                className="mt-2 w-full min-h-[44px] px-3 rounded-xl bg-[#141715] border border-[#2A312C] text-sm text-white placeholder-[#68736A] focus:outline-none focus:border-[#B9FF62]"
              />
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowPassForm(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#2A312C] text-xs font-semibold text-[#9AA39C] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || passReason.trim().length < 4}
                className="flex-1 min-h-[44px] rounded-xl bg-[#FF7A3D] text-[#0B0D0C] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Unlock 5-Min Pass
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
