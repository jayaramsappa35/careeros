import React, { useState } from 'react';
import { BellOff, Clock, Pause, Play } from 'lucide-react';
import { useReminders } from '../context/ReminderContext.tsx';
import {
  Field,
  Modal,
  PrimaryButton,
  SecondaryButton,
  inputClass,
  textareaClass,
} from './ui/Primitives.tsx';

const CATEGORIES = [
  'Learning',
  'Coding',
  'DSA',
  'Projects',
  'Research',
  'Communication',
  'Other',
] as const;

export function HourlyCheckInModal({ onLogged }: { onLogged?: () => void }) {
  const {
    modalOpen,
    closeCheckIn,
    currentWindow,
    preferences,
    submitCheckIn,
    snoozeCheckIn,
    skipCheckIn,
    pauseReminders,
    resumeReminders,
  } = useReminders();

  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('Coding');
  const [summary, setSummary] = useState('');
  const [actualMinutes, setActualMinutes] = useState(String(preferences.intervalMinutes || 60));
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [isSelfReported, setIsSelfReported] = useState(true);
  const [alsoLogActivity, setAlsoLogActivity] = useState(true);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim()) return;
    setSaving(true);
    try {
      await submitCheckIn({
        category,
        summary: summary.trim(),
        actualMinutes: Math.max(1, Math.min(240, Number(actualMinutes) || 30)),
        estimatedMinutes: estimatedMinutes.trim() ? Math.max(0, Math.min(240, Number(estimatedMinutes) || 0)) : null,
        isSelfReported,
        alsoLogActivity,
      });
      setSummary('');
      setEstimatedMinutes('');
      onLogged?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={modalOpen}
      onClose={closeCheckIn}
      title="Hourly Check-In"
      subtitle={`What did you accomplish during ${currentWindow.label}?`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                category === c
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'bg-[#EEF2ED] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] text-[#4D584F] dark:text-[#9AA39C]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <Field label="Accomplished in this interval">
          <textarea
            className={textareaClass}
            required
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Solved 2 graph problems, refactored auth middleware, practiced 15m system design..."
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Actual minutes">
            <input
              type="number"
              min={1}
              max={240}
              className={`${inputClass} tabular-nums`}
              value={actualMinutes}
              onChange={(e) => setActualMinutes(e.target.value)}
            />
          </Field>
          <Field label="Estimated (optional)">
            <input
              type="number"
              min={0}
              max={240}
              className={`${inputClass} tabular-nums`}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(e.target.value)}
              placeholder="e.g. 45"
            />
          </Field>
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-center gap-2.5 text-xs text-[#4D584F] dark:text-[#A4AEA6] cursor-pointer">
            <input
              type="checkbox"
              checked={alsoLogActivity}
              onChange={(e) => setAlsoLogActivity(e.target.checked)}
              className="rounded border-[#242A25] accent-[#B9FF62]"
            />
            <span>Also add to Daily Log & analytics</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-[#4D584F] dark:text-[#A4AEA6] cursor-pointer">
            <input
              type="checkbox"
              checked={isSelfReported}
              onChange={(e) => setIsSelfReported(e.target.checked)}
              className="rounded border-[#242A25] accent-[#B9FF62]"
            />
            <span>Mark as self-reported private learning (no external proof required)</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => snoozeCheckIn(15)}
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] text-xs text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1E241F] cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Snooze 15m</span>
            </button>
            <button
              type="button"
              onClick={skipCheckIn}
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] text-xs text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1E241F] cursor-pointer"
            >
              <BellOff className="w-3.5 h-3.5" />
              <span>Skip</span>
            </button>
            <button
              type="button"
              onClick={preferences.paused ? resumeReminders : pauseReminders}
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] text-xs text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EAEEE9] dark:hover:bg-[#1E241F] cursor-pointer"
            >
              {preferences.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{preferences.paused ? 'Resume' : 'Pause'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <SecondaryButton type="button" onClick={closeCheckIn}>Close</SecondaryButton>
            <PrimaryButton type="submit" disabled={saving || !summary.trim()}>
              {saving ? 'Saving…' : 'Log Check-In'}
            </PrimaryButton>
          </div>
        </div>
      </form>
    </Modal>
  );
}
