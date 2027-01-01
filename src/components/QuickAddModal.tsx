import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { createMutationId, mutateWithOfflineQueue } from '../lib/syncEngine.ts';
import { useToast } from '../context/ToastContext.tsx';
import type { QuickAddPrefill } from '../context/FocusTimerContext.tsx';
import { ACTIVITY_CATEGORIES } from '../types/timeTracker.ts';
import { normalizeToFixedCategory, syncBlockToTimeTracker } from '../lib/timeTrackerSync.ts';
import { getIstNowParts } from '../lib/timeTrackerUtils.ts';
import {
  ErrorBanner,
  Field,
  inputClass,
  Modal,
  PrimaryButton,
  SecondaryButton,
  textareaClass,
  todayIso,
} from './ui/Primitives.tsx';

type Tab = 'activity' | 'learning' | 'communication' | 'achievement';

const COMM_TYPES = [
  'English Speaking',
  'GD',
  'JAM',
  'Seminar',
  'Presentation',
  'Mock Interview',
  'Storytelling',
] as const;

export function QuickAddModal({
  open,
  onClose,
  onSaved,
  prefill,
  onPrefillConsumed,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  prefill?: QuickAddPrefill | null;
  onPrefillConsumed?: () => void;
}) {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>('activity');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [offlineNote, setOfflineNote] = useState('');
  const [fromTimerNote, setFromTimerNote] = useState('');
  const [syncToTimeline, setSyncToTimeline] = useState(true);
  const [mutationKey, setMutationKey] = useState(() => createMutationId('qa'));

  // Activity state
  const [activityDate, setActivityDate] = useState(todayIso());
  const [actTitle, setActTitle] = useState('');
  const [actCategory, setActCategory] = useState<string>('Full-Stack Development');
  const [actMinutes, setActMinutes] = useState('45');
  const [actEstimatedMinutes, setActEstimatedMinutes] = useState('');
  const [actStatus, setActStatus] = useState<'Completed' | 'In Progress' | 'Incomplete'>('Completed');
  const [actSelfReported, setActSelfReported] = useState(true);
  const [actAccomplishments, setActAccomplishments] = useState('');
  const [actNotes, setActNotes] = useState('');

  // Achievement state
  const [achTitle, setAchTitle] = useState('');
  const [achType, setAchType] = useState('Certificate');
  const [achIssuer, setAchIssuer] = useState('');
  const [achDate, setAchDate] = useState(todayIso());
  const [achUrl, setAchUrl] = useState('');

  // Learning session state
  const [learnDate, setLearnDate] = useState(todayIso());
  const [learnTopic, setLearnTopic] = useState('');
  const [learnMinutes, setLearnMinutes] = useState('45');
  const [learnTakeaways, setLearnTakeaways] = useState('');

  // Communication session state
  const [commDate, setCommDate] = useState(todayIso());
  const [commType, setCommType] = useState<(typeof COMM_TYPES)[number]>('English Speaking');
  const [commTopic, setCommTopic] = useState('');
  const [commMinutes, setCommMinutes] = useState('20');
  const [commConfidence, setCommConfidence] = useState('3');
  const [commNotes, setCommNotes] = useState('');

  useEffect(() => {
    if (!open || !prefill) return;
    const today = todayIso();
    const mins = Math.max(1, Math.min(prefill.tab === 'communication' ? 600 : 1440, Math.round(prefill.durationMinutes)));
    setError('');
    setOfflineNote('');
    setTab(prefill.tab);
    setSyncToTimeline(true);
    setFromTimerNote(`Prefilled ${mins} min from Focus Timer. Review and save when ready.`);

    if (prefill.tab === 'activity') {
      setActivityDate(today);
      setActMinutes(String(mins));
      if (prefill.title) setActTitle(prefill.title);
      if (prefill.category) setActCategory(normalizeToFixedCategory(prefill.category, prefill.title));
    } else if (prefill.tab === 'learning') {
      setLearnDate(today);
      setLearnMinutes(String(mins));
      if (prefill.title) setLearnTopic(prefill.title);
    } else if (prefill.tab === 'communication') {
      setCommDate(today);
      setCommMinutes(String(mins));
      if (prefill.title) setCommTopic(prefill.title);
    }

    onPrefillConsumed?.();
  }, [open, prefill, onPrefillConsumed]);

  const resetAndClose = () => {
    setError('');
    setOfflineNote('');
    setFromTimerNote('');
    setMutationKey(createMutationId('qa'));
    setActTitle('');
    setActEstimatedMinutes('');
    setActStatus('Completed');
    setActSelfReported(true);
    setActAccomplishments('');
    setActNotes('');
    setAchTitle('');
    setAchIssuer('');
    setAchUrl('');
    setLearnTopic('');
    setLearnTakeaways('');
    setCommTopic('');
    setCommNotes('');
    onClose();
  };

  const submitActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    setOfflineNote('');
    if (!actTitle.trim()) {
      setError('Enter a short title for this activity.');
      return;
    }
    const payload = {
      activityDate,
      title: actTitle.trim(),
      category: actCategory,
      durationMinutes: Number(actMinutes) || 30,
      estimatedMinutes: actEstimatedMinutes.trim() ? Number(actEstimatedMinutes) : null,
      status: actStatus,
      isSelfReported: actSelfReported,
      evidenceStatus: actSelfReported ? 'Self-Reported' : 'Not Attached',
      learningNotes: actNotes.trim(),
      accomplishments: actAccomplishments.trim(),
      challenges: '',
      nextActions: '',
      clientDraftId: mutationKey,
    };

    setSaving(true);
    try {
      const result = await mutateWithOfflineQueue<{ id?: string; item?: { id?: string }; duplicate?: boolean }>({
        userId,
        entityType: 'activity',
        method: 'POST',
        url: '/api/v1/activities',
        payload,
        label: payload.title,
        clientMutationId: mutationKey,
      });

      let timelineSynced = 0;
      if (syncToTimeline) {
        const istNow = getIstNowParts();
        const syncRes = await syncBlockToTimeTracker({
          userId,
          entryDate: activityDate,
          hourSlot: activityDate === istNow.date ? istNow.hour : 12,
          category: normalizeToFixedCategory(actCategory, `${actTitle} ${actNotes}`),
          activityName: actTitle.trim(),
          description: actAccomplishments.trim() || actNotes.trim(),
          durationMinutes: payload.durationMinutes,
          source: 'manual',
        });
        timelineSynced = syncRes.syncedMinutes;
      }

      if (result.queued) {
        toast.info(
          timelineSynced > 0
            ? `Activity queued offline & ${timelineSynced}m queued to 24h timeline — will sync when online`
            : 'Activity queued offline — will sync to database when online',
        );
      } else {
        const confirmedId = result.data?.id || result.data?.item?.id;
        if (!confirmedId) {
          throw new Error('Server did not return a confirmed database record ID.');
        }
        toast.success(
          timelineSynced > 0
            ? `Activity saved to database & ${timelineSynced}m synced to 24h timeline`
            : 'Activity saved to database',
        );
      }
      onSaved();
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save activity.');
    } finally {
      setSaving(false);
    }
  };

  const submitLearning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    if (!learnTopic.trim()) {
      setError('Enter the topic you studied.');
      return;
    }
    const payload = {
      sessionDate: learnDate,
      topicCovered: learnTopic.trim(),
      durationMinutes: Number(learnMinutes) || 30,
      keyTakeaways: learnTakeaways.trim(),
    };
    setSaving(true);
    try {
      const result = await mutateWithOfflineQueue<{ id?: string; item?: { id?: string } }>({
        userId,
        entityType: 'learning_session',
        method: 'POST',
        url: '/api/v1/learning/sessions',
        payload,
        label: payload.topicCovered,
        clientMutationId: mutationKey,
      });
      let timelineSynced = 0;
      if (syncToTimeline) {
        const istNow = getIstNowParts();
        const syncRes = await syncBlockToTimeTracker({
          userId,
          entryDate: learnDate,
          hourSlot: learnDate === istNow.date ? istNow.hour : 12,
          category: normalizeToFixedCategory(undefined, `${learnTopic} ${learnTakeaways}`),
          activityName: learnTopic.trim(),
          description: learnTakeaways.trim(),
          durationMinutes: payload.durationMinutes,
          source: 'manual',
        });
        timelineSynced = syncRes.syncedMinutes;
      }
      if (result.queued) {
        toast.info('Study session queued offline — will sync to database when online');
      } else {
        const confirmedId = result.data?.id || result.data?.item?.id;
        if (!confirmedId) {
          throw new Error('Server did not return a confirmed database record ID.');
        }
        toast.success(
          timelineSynced > 0
            ? `Study session saved to database & ${timelineSynced}m synced to 24h timeline`
            : 'Study session saved to database',
        );
      }
      onSaved();
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save study session.');
    } finally {
      setSaving(false);
    }
  };

  const submitCommunication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    if (!commTopic.trim()) {
      setError('Enter the speaking or practice topic.');
      return;
    }
    const mins = Math.max(1, Math.min(600, Number(commMinutes) || 15));
    const confidence = Math.max(1, Math.min(5, Number(commConfidence) || 3));
    const payload = {
      sessionDate: commDate,
      type: commType,
      topic: commTopic.trim(),
      durationMinutes: mins,
      confidenceRating: confidence,
      clarityNotes: commNotes.trim(),
      feedback: '',
      nextFocus: '',
    };
    setSaving(true);
    try {
      const result = await mutateWithOfflineQueue<{ id?: string; item?: { id?: string } }>({
        userId,
        entityType: 'communication',
        method: 'POST',
        url: '/api/v1/communication',
        payload,
        label: `${commType}: ${payload.topic}`,
        clientMutationId: mutationKey,
      });
      let timelineSynced = 0;
      if (syncToTimeline) {
        const istNow = getIstNowParts();
        const syncRes = await syncBlockToTimeTracker({
          userId,
          entryDate: commDate,
          hourSlot: commDate === istNow.date ? istNow.hour : 12,
          category: 'Communication',
          activityName: `${commType}: ${commTopic.trim()}`,
          description: commNotes.trim(),
          durationMinutes: mins,
          source: 'manual',
        });
        timelineSynced = syncRes.syncedMinutes;
      }
      if (result.queued) {
        toast.info('Speaking session queued offline — will sync to database when online');
      } else {
        const confirmedId = result.data?.id || result.data?.item?.id;
        if (!confirmedId) {
          throw new Error('Server did not return a confirmed database record ID.');
        }
        toast.success(
          timelineSynced > 0
            ? `Speaking session saved to database & ${timelineSynced}m synced to 24h timeline`
            : 'Speaking session saved to database',
        );
      }
      onSaved();
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save speaking session.');
    } finally {
      setSaving(false);
    }
  };

  const submitAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    if (!achTitle.trim()) {
      setError('Enter the achievement title.');
      return;
    }
    const payload = {
      title: achTitle.trim(),
      type: achType,
      issuer: achIssuer.trim(),
      achievedDate: achDate,
      evidenceUrl: achUrl.trim(),
      evidenceStatus: achUrl.trim() ? 'Pending Verification' : 'Not Attached',
    };
    setSaving(true);
    try {
      const result = await mutateWithOfflineQueue<{ id?: string; item?: { id?: string } }>({
        userId,
        entityType: 'achievement',
        method: 'POST',
        url: '/api/v1/achievements',
        payload,
        label: payload.title,
        clientMutationId: mutationKey,
      });
      if (result.queued) {
        toast.info('Achievement queued offline — will sync to database when online');
      } else {
        const confirmedId = result.data?.id || result.data?.item?.id;
        if (!confirmedId) {
          throw new Error('Server did not return a confirmed database record ID.');
        }
        toast.success('Achievement saved to database');
      }
      onSaved();
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save achievement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={resetAndClose} title="Quick Log" subtitle="Capture real progress immediately. All tabs queue offline automatically when disconnected.">
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF2ED] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] mb-5 overflow-x-auto no-scrollbar">
        {([
          ['activity', 'Activity'],
          ['learning', 'Study'],
          ['communication', 'Speaking'],
          ['achievement', 'Achievement'],
        ] as [Tab, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => { setTab(key); setError(''); }}
            className={`flex-1 min-h-[44px] py-2 px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
              tab === key
                ? 'bg-[#B9FF62] text-[#0B0D0C]'
                : 'text-[#556157] dark:text-[#9AA39C] hover:text-[#101411] dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {fromTimerNote && (
        <div className="mb-4 rounded-xl bg-[#B9FF62]/12 border border-[#B9FF62]/35 px-4 py-2.5 text-xs font-medium text-[#2F5700] dark:text-[#B9FF62]">
          {fromTimerNote}
        </div>
      )}
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {offlineNote && (
        <div className="mb-4 rounded-xl bg-[#B9FF62]/15 border border-[#B9FF62]/40 px-4 py-2.5 text-xs font-medium text-[#101411] dark:text-[#B9FF62]">
          {offlineNote}
        </div>
      )}

      {tab === 'activity' && (
        <form onSubmit={submitActivity} className="space-y-4">
          <Field label="Activity Title">
            <input className={inputClass} value={actTitle} onChange={(e) => setActTitle(e.target.value)} placeholder="Built auth middleware and tested endpoints" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Date">
              <input type="date" className={inputClass} value={activityDate} onChange={(e) => setActivityDate(e.target.value)} />
            </Field>
            <Field label="Category">
              <select className={inputClass} value={actCategory} onChange={(e) => setActCategory(e.target.value)}>
                {ACTIVITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Actual (min)">
              <input type="number" min={1} max={1440} className={`${inputClass} tabular-nums`} value={actMinutes} onChange={(e) => setActMinutes(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Estimated (min, optional)">
              <input type="number" min={1} max={1440} className={`${inputClass} tabular-nums`} value={actEstimatedMinutes} onChange={(e) => setActEstimatedMinutes(e.target.value)} placeholder="e.g. 60" />
            </Field>
            <Field label="Status">
              <select className={inputClass} value={actStatus} onChange={(e) => setActStatus(e.target.value as 'Completed' | 'In Progress' | 'Incomplete')}>
                <option value="Completed">Completed</option>
                <option value="In Progress">In Progress</option>
                <option value="Incomplete">Incomplete</option>
              </select>
            </Field>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-[#2F5700] dark:text-[#B9FF62] cursor-pointer">
              <input type="checkbox" checked={syncToTimeline} onChange={(e) => setSyncToTimeline(e.target.checked)} className="accent-[#B9FF62]" />
              <span>Also log block into current hour on 24h Time Tracker</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-[#4D584F] dark:text-[#A4AEA6] cursor-pointer">
              <input type="checkbox" checked={actSelfReported} onChange={(e) => setActSelfReported(e.target.checked)} className="accent-[#B9FF62]" />
              <span>Self-reported private learning (no external proof required)</span>
            </label>
          </div>
          <Field label="Accomplishments">
            <textarea className={textareaClass} value={actAccomplishments} onChange={(e) => setActAccomplishments(e.target.value)} placeholder="What concrete outcome did you finish?" />
          </Field>
          <Field label="Learning Notes">
            <textarea className={textareaClass} value={actNotes} onChange={(e) => setActNotes(e.target.value)} placeholder="Key concepts or insights gained..." />
          </Field>
          <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2.5 pt-2">
            <SecondaryButton type="button" onClick={resetAndClose}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Activity'}</PrimaryButton>
          </div>
        </form>
      )}

      {tab === 'learning' && (
        <form onSubmit={submitLearning} className="space-y-4">
          <Field label="Topic Covered">
            <input className={inputClass} value={learnTopic} onChange={(e) => setLearnTopic(e.target.value)} placeholder="PostgreSQL indexing & query plans" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date">
              <input type="date" className={inputClass} value={learnDate} onChange={(e) => setLearnDate(e.target.value)} />
            </Field>
            <Field label="Duration (minutes)">
              <input type="number" min={1} max={1440} className={`${inputClass} tabular-nums`} value={learnMinutes} onChange={(e) => setLearnMinutes(e.target.value)} />
            </Field>
          </div>
          <Field label="Key Takeaways">
            <textarea className={textareaClass} value={learnTakeaways} onChange={(e) => setLearnTakeaways(e.target.value)} placeholder="Summarize what you can now apply..." />
          </Field>
          <label className="flex items-center gap-2 text-xs font-medium text-[#2F5700] dark:text-[#B9FF62] cursor-pointer">
            <input type="checkbox" checked={syncToTimeline} onChange={(e) => setSyncToTimeline(e.target.checked)} className="accent-[#B9FF62]" />
            <span>Also sync block to current hour on 24h Time Tracker</span>
          </label>
          <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2.5 pt-2">
            <SecondaryButton type="button" onClick={resetAndClose}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving...' : 'Log Session'}</PrimaryButton>
          </div>
        </form>
      )}

      {tab === 'communication' && (
        <form onSubmit={submitCommunication} className="space-y-4">
          <Field label="Topic / Prompt">
            <input className={inputClass} value={commTopic} onChange={(e) => setCommTopic(e.target.value)} placeholder="System design walkthrough for URL shortener" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Type">
              <select className={inputClass} value={commType} onChange={(e) => setCommType(e.target.value as (typeof COMM_TYPES)[number])}>
                {COMM_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input type="date" className={inputClass} value={commDate} onChange={(e) => setCommDate(e.target.value)} />
            </Field>
            <Field label="Minutes">
              <input type="number" min={1} max={600} className={`${inputClass} tabular-nums`} value={commMinutes} onChange={(e) => setCommMinutes(e.target.value)} />
            </Field>
          </div>
          <Field label="Confidence (1–5)">
            <select className={`${inputClass} tabular-nums`} value={commConfidence} onChange={(e) => setCommConfidence(e.target.value)}>
              <option value="1">1 — Hesitant</option>
              <option value="2">2 — Building fluency</option>
              <option value="3">3 — Steady</option>
              <option value="4">4 — Clear & composed</option>
              <option value="5">5 — Strong command</option>
            </select>
          </Field>
          <Field label="Clarity Notes">
            <textarea className={textareaClass} value={commNotes} onChange={(e) => setCommNotes(e.target.value)} placeholder="Pacing, filler words, structure, or key phrases to reuse..." />
          </Field>
          <label className="flex items-center gap-2 text-xs font-medium text-[#2F5700] dark:text-[#B9FF62] cursor-pointer">
            <input type="checkbox" checked={syncToTimeline} onChange={(e) => setSyncToTimeline(e.target.checked)} className="accent-[#B9FF62]" />
            <span>Also sync block to current hour on 24h Time Tracker (Communication)</span>
          </label>
          <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2.5 pt-2">
            <SecondaryButton type="button" onClick={resetAndClose}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving...' : 'Log Speaking'}</PrimaryButton>
          </div>
        </form>
      )}

      {tab === 'achievement' && (
        <form onSubmit={submitAchievement} className="space-y-4">
          <Field label="Achievement Title">
            <input className={inputClass} value={achTitle} onChange={(e) => setAchTitle(e.target.value)} placeholder="AWS Certified Cloud Practitioner" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Type">
              <select className={inputClass} value={achType} onChange={(e) => setAchType(e.target.value)}>
                {['Certificate', 'Hackathon', 'Award', 'Workshop', 'Event', 'Recognition', 'Publication'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input type="date" className={inputClass} value={achDate} onChange={(e) => setAchDate(e.target.value)} />
            </Field>
          </div>
          <Field label="Issuer / Organizer">
            <input className={inputClass} value={achIssuer} onChange={(e) => setAchIssuer(e.target.value)} placeholder="Amazon Web Services" />
          </Field>
          <Field label="Evidence URL (optional)">
            <input type="url" className={inputClass} value={achUrl} onChange={(e) => setAchUrl(e.target.value)} placeholder="https://..." />
          </Field>
          <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2.5 pt-2">
            <SecondaryButton type="button" onClick={resetAndClose}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Achievement'}</PrimaryButton>
          </div>
        </form>
      )}
    </Modal>
  );
}
