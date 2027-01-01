import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  FolderKanban,
  MoonStar,
  Sparkles,
  Target,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { formatHourSlot, formatMinutes } from '../../lib/timeTrackerUtils.ts';
import type { DayTemplate, WrapUpSummary } from '../../types/timeTracker.ts';
import { buildPreset24hBlocks } from './Daily24HourPlanPanel.tsx';
import { Modal, PrimaryButton, SecondaryButton, textareaClass } from '../ui/Primitives.tsx';

export function EveningWrapUpModal({
  open,
  onClose,
  date,
  onComplete,
}: {
  open: boolean;
  onClose: () => void;
  date: string;
  onComplete?: () => void;
}) {
  const { toast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<WrapUpSummary | null>(null);
  const [templates, setTemplates] = useState<DayTemplate[]>([]);

  // Step 2: Gap quick-mark state
  const [markingSlots, setMarkingSlots] = useState(false);
  const [markedSet, setMarkedSet] = useState<Set<number>>(new Set());

  // Step 3: 2-minute reflection
  const [learnedText, setLearnedText] = useState('');
  const [builtText, setBuiltText] = useState('');
  const [struggledText, setStruggledText] = useState('');
  const [nextPlanText, setNextPlanText] = useState('');

  // Step 4: Tomorrow template choice
  const [tomorrowChoice, setTomorrowChoice] = useState<string>('preset:builder');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [wrapRes, tplRes] = await Promise.all([
        authFetch(`/api/v1/time-tracker/wrap-up?date=${encodeURIComponent(date)}`),
        authFetch('/api/v1/time-tracker/templates'),
      ]);
      if (wrapRes.ok && wrapRes.headers.get('x-careeros-source') !== 'local-db') {
        const w = (await wrapRes.json()) as WrapUpSummary;
        setSummary(w);
        setLearnedText(w.existingReview?.learnedText || w.suggestedLearnedText || '');
        setBuiltText(w.existingReview?.builtText || w.suggestedBuiltText || '');
        setStruggledText(w.existingReview?.struggledText || '');
        setNextPlanText(w.existingReview?.nextPlanText || '');
      } else {
        setSummary(null);
      }
      if (tplRes.ok && tplRes.headers.get('x-careeros-source') !== 'local-db') {
        const t = (await tplRes.json()) as { items?: DayTemplate[] };
        const items = Array.isArray(t.items) ? t.items : [];
        setTemplates(items);
        const def = items.find((i) => i.isDefault);
        if (def) setTomorrowChoice(`tpl:${def.id}`);
      }
    } catch {
      toast.error('Could not load today’s wrap-up summary.');
    } finally {
      setLoading(false);
    }
  }, [date, toast]);

  useEffect(() => {
    if (open) {
      setStep(1);
      setMarkedSet(new Set());
      void loadData();
    }
  }, [open, loadData]);

  const markRemainingAsUnrecorded = async (status: 'unavailable' | 'unrecorded') => {
    if (!summary || summary.pendingHourSlots.length === 0) return;
    setMarkingSlots(true);
    const newlyMarked = new Set(markedSet);
    let okCount = 0;
    try {
      for (const slot of summary.pendingHourSlots) {
        if (newlyMarked.has(slot)) continue;
        const res = await authFetch('/api/v1/time-tracker/mark', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entryDate: date,
            hourSlot: slot,
            status,
            reason: status === 'unavailable' ? 'Marked unavailable during wrap-up' : 'Closed during wrap-up',
          }),
        });
        if (res.ok && res.headers.get('x-careeros-source') !== 'local-db') {
          newlyMarked.add(slot);
          okCount++;
        }
      }
      setMarkedSet(newlyMarked);
      if (okCount > 0) {
        toast.success(`Marked ${okCount} open hour(s) as ${status}`);
        window.dispatchEvent(new Event('careeros-time-tracker-updated'));
      }
    } finally {
      setMarkingSlots(false);
    }
  };

  const handleFinishWrapUp = async () => {
    if (!summary) {
      toast.error('Wrap-up data is unavailable offline. Please reconnect to save.');
      return;
    }
    setSaving(true);
    try {
      // 1. Save & finalize today's daily_reviews record
      const reviewPayload = {
        reviewDate: date,
        learnedText: learnedText.trim(),
        builtText: builtText.trim(),
        completedText: `${summary.accountedHoursCount}/24 hours accounted (${formatMinutes(summary.totalLearningMinutes)} learning).`,
        struggledText: struggledText.trim(),
        nextPlanText: nextPlanText.trim(),
        status: 'finalized',
      };
      const patchRes = await authFetch(`/api/v1/daily-reviews/${encodeURIComponent(date)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reviewPayload),
      });
      if (!patchRes.ok || patchRes.headers.get('x-careeros-source') === 'local-db') {
        throw new Error('Could not save daily review to database.');
      }
      const finalizeRes = await authFetch(`/api/v1/daily-reviews/${encodeURIComponent(date)}/finalize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reviewPayload),
      });
      if (!finalizeRes.ok) {
        throw new Error('Saved draft, but finalizing daily review failed.');
      }

      // 2. Apply chosen template to tomorrow's 24-hour DB plan
      let tomorrowAppliedLabel = '';
      if (tomorrowChoice !== 'skip') {
        let blocks = buildPreset24hBlocks('builder');
        let templateId: string | null = null;
        let templateName = 'AI + FS Builder';

        if (tomorrowChoice.startsWith('tpl:')) {
          const tplId = tomorrowChoice.slice(4);
          const found = templates.find((t) => t.id === tplId);
          if (found && found.blocks.length === 24) {
            blocks = found.blocks.map((b) => ({ ...b, done: false, loggedToTracker: false })) as typeof blocks;
            templateId = found.id;
            templateName = found.name;
          }
        } else if (tomorrowChoice === 'preset:workday') {
          blocks = buildPreset24hBlocks('workday');
          templateName = 'Workday + Study';
        } else if (tomorrowChoice === 'preset:sprint') {
          blocks = buildPreset24hBlocks('sprint');
          templateName = 'Deep Sprint';
        }

        const planRes = await authFetch(
          `/api/v1/time-tracker/plan-24h/${encodeURIComponent(summary.tomorrowDate)}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              templateId,
              templateName,
              blocks,
              notes: nextPlanText.trim(),
            }),
          },
        );
        if (planRes.ok) tomorrowAppliedLabel = templateName;
      }

      window.dispatchEvent(new Event('careeros-time-tracker-updated'));
      onComplete?.();
      toast.success(
        tomorrowAppliedLabel
          ? `Day wrapped! Tomorrow (${summary.tomorrowDate}) prepped with "${tomorrowAppliedLabel}".`
          : 'Day wrapped and saved to Daily Review archive!',
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to complete wrap-up.');
    } finally {
      setSaving(false);
    }
  };

  const remainingUnmarked = (summary?.pendingHourSlots || []).filter((h) => !markedSet.has(h));

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title="5-Minute Evening Wrap-Up"
      subtitle={`Close out ${date} and prepare tomorrow in four quick steps`}
    >
      {loading ? (
        <div className="py-10 text-center text-sm text-[#58635A] dark:text-[#9AA39C]">
          Loading today’s real numbers…
        </div>
      ) : !summary ? (
        <div className="py-8 space-y-3 text-center">
          <p className="text-sm text-[#58635A] dark:text-[#9AA39C]">
            Could not load live database summary for {date}. Reconnect and try again.
          </p>
          <SecondaryButton type="button" onClick={() => void loadData()}>
            Retry
          </SecondaryButton>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Progress indicator */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#58635A] dark:text-[#9AA39C]">
              <span>Step {step} of 4</span>
              <span>
                {step === 1
                  ? 'Today’s Snapshot'
                  : step === 2
                    ? 'Quick Gap Check'
                    : step === 3
                      ? '2-Minute Reflection'
                      : 'Prep Tomorrow'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((s) => (
                <div
                  key={s}
                  className={`h-1.5 rounded-full transition-all ${
                    s <= step ? 'bg-[#63B000] dark:bg-[#B9FF62]' : 'bg-[#E2E7E1] dark:bg-[#232924]'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Step 1: Real Snapshot */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
                    Recorded Today
                  </div>
                  <div className="text-xl font-bold tabular-nums mt-0.5 text-[#3E6E00] dark:text-[#B9FF62]">
                    {formatMinutes(summary.totalRecordedMinutes)}
                  </div>
                  <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                    {summary.accountedHoursCount}/24 hrs accounted
                  </div>
                </div>
                <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
                    Deep Learning
                  </div>
                  <div className="text-xl font-bold tabular-nums mt-0.5">
                    {formatMinutes(summary.totalLearningMinutes)}
                  </div>
                  <div className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                    Others: {formatMinutes(summary.totalOthersMinutes)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
                    Weekly Study Goal
                  </span>
                  <span className="tabular-nums">
                    {(summary.weeklyLearningMinutes / 60).toFixed(1)} / {summary.weeklyTargetHours}h ({summary.weeklyCompletionPct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#63B000] dark:bg-[#B9FF62]"
                    style={{ width: `${summary.weeklyCompletionPct}%` }}
                  />
                </div>
              </div>

              {summary.topProjects.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold inline-flex items-center gap-1.5 text-[#58635A] dark:text-[#9AA39C]">
                    <FolderKanban className="w-3.5 h-3.5" /> Projects Linked Today
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {summary.topProjects.map((p) => (
                      <span
                        key={p.projectId}
                        className="px-2.5 py-1 rounded-lg bg-[#B9FF62]/15 border border-[#6EA900]/35 text-xs font-semibold text-[#2F5700] dark:text-[#B9FF62]"
                      >
                        {p.title} · {formatMinutes(p.minutes)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 2: Quick Gap Check */}
          {step === 2 && (
            <div className="space-y-4">
              {remainingUnmarked.length === 0 ? (
                <div className="rounded-xl bg-[#F4FAF0] dark:bg-[#111711] border border-[#6EA900]/40 p-5 text-center space-y-2">
                  <CheckCircle2 className="w-7 h-7 text-[#4B8200] dark:text-[#B9FF62] mx-auto" />
                  <div className="text-sm font-bold">All elapsed hours are accounted for!</div>
                  <p className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                    You can move straight to your 2-minute reflection.
                  </p>
                </div>
              ) : (
                <>
                  <p className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                    You have <strong className="text-[#101411] dark:text-[#F4F6F4]">{remainingUnmarked.length} open elapsed hour(s)</strong> today. Close them cleanly so your daily report stays honest:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {remainingUnmarked.slice(0, 12).map((h) => (
                      <span
                        key={h}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF2ED] dark:bg-[#1C211D] text-xs font-mono font-semibold"
                      >
                        <Clock className="w-3 h-3" />
                        {formatHourSlot(h)}
                      </span>
                    ))}
                    {remainingUnmarked.length > 12 && (
                      <span className="px-2 py-1 text-xs text-[#58635A]">
                        +{remainingUnmarked.length - 12} more
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <SecondaryButton
                      type="button"
                      disabled={markingSlots}
                      onClick={() => void markRemainingAsUnrecorded('unavailable')}
                    >
                      Mark Remaining Unavailable
                    </SecondaryButton>
                    <SecondaryButton
                      type="button"
                      disabled={markingSlots}
                      onClick={() => void markRemainingAsUnrecorded('unrecorded')}
                    >
                      Mark Remaining Not Recorded
                    </SecondaryButton>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Step 3: 2-Minute Reflection */}
          {step === 3 && (
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold">What did I learn today?</label>
                <textarea
                  rows={2}
                  value={learnedText}
                  onChange={(e) => setLearnedText(e.target.value)}
                  placeholder="Key concept, topic, or takeaway…"
                  className={textareaClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">What did I build or complete?</label>
                <textarea
                  rows={2}
                  value={builtText}
                  onChange={(e) => setBuiltText(e.target.value)}
                  placeholder="Feature shipped, PR merged, or problem solved…"
                  className={textareaClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">What slowed me down? (optional)</label>
                <textarea
                  rows={2}
                  value={struggledText}
                  onChange={(e) => setStruggledText(e.target.value)}
                  placeholder="Distraction, blocker, or energy dip…"
                  className={textareaClass}
                />
              </div>
            </div>
          )}

          {/* Step 4: Prep Tomorrow */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold inline-flex items-center gap-1.5">
                  <CalendarCheck2 className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
                  Choose tomorrow’s 24-hour template ({summary.tomorrowDate})
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {templates.map((tpl) => {
                    const id = `tpl:${tpl.id}`;
                    const selected = tomorrowChoice === id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setTomorrowChoice(id)}
                        className={`text-left px-3 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                          selected
                            ? 'border-[#6EA900] bg-[#B9FF62]/18 text-[#2F5700] dark:text-[#B9FF62]'
                            : 'border-[#DCE1DB] dark:border-[#2A312C] hover:border-[#6EA900]'
                        }`}
                      >
                        <div className="inline-flex items-center gap-1">
                          <Sparkles className="w-3 h-3" /> {tpl.name}
                          {tpl.isDefault ? ' ★' : ''}
                        </div>
                        <div className="text-[11px] font-normal text-[#58635A] dark:text-[#9AA39C] mt-0.5 truncate">
                          {tpl.description || 'Your saved 24-hour template'}
                        </div>
                      </button>
                    );
                  })}
                  {[
                    { id: 'preset:builder', label: 'AI + FS Builder', sub: 'Balanced deep study + project day' },
                    { id: 'preset:workday', label: 'Workday + Study', sub: 'Work hours + morning/evening study' },
                    { id: 'preset:sprint', label: 'Deep Sprint', sub: 'High-intensity coding & DSA sprint' },
                    { id: 'skip', label: 'Leave tomorrow as-is', sub: 'Don’t overwrite tomorrow’s plan' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTomorrowChoice(opt.id)}
                      className={`text-left px-3 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                        tomorrowChoice === opt.id
                          ? 'border-[#6EA900] bg-[#B9FF62]/18 text-[#2F5700] dark:text-[#B9FF62]'
                          : 'border-[#DCE1DB] dark:border-[#2A312C] hover:border-[#6EA900]'
                      }`}
                    >
                      <div>{opt.label}</div>
                      <div className="text-[11px] font-normal text-[#58635A] dark:text-[#9AA39C] mt-0.5">
                        {opt.sub}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold">Top 1–3 priorities for tomorrow</label>
                <textarea
                  rows={2}
                  value={nextPlanText}
                  onChange={(e) => setNextPlanText(e.target.value)}
                  placeholder="1. Finish API tests  2. Solve 2 graph problems…"
                  className={textareaClass}
                />
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E6EBE5] dark:border-[#202621]">
            <SecondaryButton
              type="button"
              disabled={saving || step === 1}
              onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </SecondaryButton>

            {step < 4 ? (
              <PrimaryButton
                type="button"
                onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s))}
              >
                Next <ArrowRight className="w-3.5 h-3.5" />
              </PrimaryButton>
            ) : (
              <PrimaryButton
                type="button"
                disabled={saving}
                onClick={() => void handleFinishWrapUp()}
              >
                <MoonStar className="w-3.5 h-3.5" />
                {saving ? 'Finalizing…' : 'Complete Wrap-Up'}
              </PrimaryButton>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
