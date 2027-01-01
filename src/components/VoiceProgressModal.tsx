import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Mic, MicOff, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { useFocusTimer } from '../context/FocusTimerContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { createTtMutationId, getCachedTimeTrackerDay, saveOfflineEntryLocally } from '../lib/timeTrackerOffline.ts';
import { formatMinutes, getIstNowParts } from '../lib/timeTrackerUtils.ts';
import { parseVoiceProgressCommand } from '../lib/voiceProgressParser.ts';
import { ACTIVITY_CATEGORIES, type ActivityCategory } from '../types/timeTracker.ts';
import type { PersonalGoalsState } from '../types/personalGoals.ts';
import { Field, Modal, PrimaryButton, SecondaryButton, inputClass, textareaClass } from './ui/Primitives.tsx';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const AUTO_SAVE_KEY = 'careeros_voice_autosave_v1';

export function VoiceProgressModal({
  open,
  onClose,
  onLogged,
}: {
  open: boolean;
  onClose: () => void;
  onLogged?: () => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { elapsedSeconds, label: timerLabel } = useFocusTimer();

  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState('');
  const [saving, setSaving] = useState(false);
  const [autoSaveOnStop, setAutoSaveOnStop] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AUTO_SAVE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [projects, setProjects] = useState<Array<{ id: string; title: string; status: string }>>([]);
  const [pgState, setPgState] = useState<PersonalGoalsState | null>(null);

  // Manual override states once parsed
  const [overrideTitle, setOverrideTitle] = useState('');
  const [overrideCat, setOverrideCat] = useState<ActivityCategory>('Full-Stack Development');
  const [overrideMins, setOverrideMins] = useState('25');
  const [overrideProjectId, setOverrideProjectId] = useState('');
  const [overrideGoalId, setOverrideGoalId] = useState('');
  const [overrideConceptId, setOverrideConceptId] = useState('');
  const [overrideMarkDone, setOverrideMarkDone] = useState(false);

  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const autoSaveRef = useRef(autoSaveOnStop);
  autoSaveRef.current = autoSaveOnStop;
  const finalTranscriptRef = useRef('');

  const speechSupported = useMemo(() => Boolean(getSpeechCtor()), []);

  const defaultMinutes = useMemo(() => {
    if (elapsedSeconds >= 60) return Math.min(720, Math.ceil(elapsedSeconds / 60));
    return 25;
  }, [elapsedSeconds]);

  useEffect(() => {
    if (!open) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    setSpeechError('');
    setInterim('');
    finalTranscriptRef.current = '';
    setTranscript('');
    setOverrideTitle(timerLabel.trim());
    setOverrideMins(String(defaultMinutes));

    Promise.allSettled([
      authFetch('/api/v1/projects').then(async (r) => (r.ok ? r.json() : null)),
      authFetch('/api/v1/personal-goals/state').then(async (r) => (r.ok ? r.json() : null)),
    ]).then(([pRes, gRes]) => {
      if (pRes.status === 'fulfilled' && Array.isArray(pRes.value?.items)) {
        setProjects(pRes.value.items as Array<{ id: string; title: string; status: string }>);
      }
      if (gRes.status === 'fulfilled' && gRes.value) {
        setPgState(gRes.value as PersonalGoalsState);
      }
    });
  }, [open, defaultMinutes, timerLabel]);

  const parsed = useMemo(() => {
    const combined = `${transcript} ${interim}`.trim();
    if (!combined) return null;
    return parseVoiceProgressCommand(combined, {
      defaultMinutes,
      projects,
      goals: pgState?.goals || [],
      concepts: pgState?.concepts || [],
    });
  }, [transcript, interim, defaultMinutes, projects, pgState]);

  useEffect(() => {
    if (!parsed) return;
    setOverrideTitle(parsed.activityName);
    setOverrideCat(parsed.category);
    setOverrideMins(String(parsed.durationMinutes));
    setOverrideProjectId(parsed.linkedProjectId || '');
    setOverrideGoalId(parsed.linkedGoalId || '');
    setOverrideConceptId(parsed.linkedConceptId || '');
    setOverrideMarkDone(parsed.markConceptCompleted);
  }, [parsed]);

  const saveProgress = useCallback(
    async (payload: {
      activityName: string;
      category: ActivityCategory;
      durationMinutes: number;
      linkedProjectId: string | null;
      linkedGoalId: string | null;
      linkedConceptId: string | null;
      markConceptDone: boolean;
      rawTranscript: string;
    }) => {
      if (saving) return;
      const mins = Math.max(1, Math.min(720, Math.round(payload.durationMinutes || 25)));
      const title = payload.activityName.trim() || `${payload.category} session`;
      const istNow = getIstNowParts();
      setSaving(true);
      try {
        const slots: number[] = [];
        let rem = mins;
        let cursor = istNow.hour;
        while (rem > 0 && slots.length < 12) {
          slots.push(cursor);
          rem -= Math.min(60, rem);
          cursor = (cursor - 1 + 24) % 24;
        }
        const prefix = createTtMutationId('voice');
        const description = `Voice logged: "${payload.rawTranscript.slice(0, 220)}"`;

        if (slots.length === 1) {
          const res = await authFetch('/api/v1/time-tracker/entries', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              entryDate: istNow.date,
              hourSlot: slots[0],
              category: payload.category,
              activityName: title,
              description,
              durationMinutes: Math.min(60, mins),
              source: 'manual',
              linkedGoalId: payload.linkedGoalId || null,
              linkedConceptId: payload.linkedConceptId || null,
              linkedProjectId: payload.linkedProjectId || null,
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
              category: payload.category,
              activityName: title,
              description,
              durationMinutes: Math.min(60, mins),
              source: 'manual',
              linkedGoalId: payload.linkedGoalId || null,
              linkedConceptId: payload.linkedConceptId || null,
              linkedProjectId: payload.linkedProjectId || null,
              clientMutationId: prefix,
            });
            toast.info(`Voice update saved offline (${formatMinutes(mins)}) — will sync when online.`);
            onLogged?.();
            onClose();
            return;
          }

          if (!res.ok) {
            const d = (await res.json().catch(() => ({}))) as { error?: string };
            toast.error(d.error || 'Could not save voice update — check if this hour slot is full.');
            return;
          }
        } else {
          const res = await authFetch('/api/v1/time-tracker/entries/bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              entryDate: istNow.date,
              hourSlots: slots,
              category: payload.category,
              activityName: title,
              description,
              durationMinutes: 60,
              fillRemainingOnly: true,
              source: 'manual',
              linkedGoalId: payload.linkedGoalId || null,
              linkedConceptId: payload.linkedConceptId || null,
              linkedProjectId: payload.linkedProjectId || null,
              clientMutationIdPrefix: prefix,
            }),
          });
          if (!res.ok) {
            const d = (await res.json().catch(() => ({}))) as { error?: string };
            toast.error(d.error || 'Could not save multi-hour voice update.');
            return;
          }
        }

        let goalPctMsg = '';
        if (payload.markConceptDone && payload.linkedConceptId) {
          const cRes = await authFetch(`/api/v1/personal-goals/concepts/${encodeURIComponent(payload.linkedConceptId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'Completed' }),
          });
          if (cRes.ok) {
            const cData = (await cRes.json().catch(() => ({}))) as { progressPct?: number };
            if (typeof cData.progressPct === 'number') {
              goalPctMsg = ` · Goal now ${cData.progressPct}%`;
            }
          }
        }

        window.dispatchEvent(new Event('careeros-time-tracker-updated'));
        window.dispatchEvent(new Event('careeros-goals-updated'));
        window.dispatchEvent(new Event('careeros-projects-updated'));
        toast.success(`Updated progress from speech: ${title} (${formatMinutes(mins)})${goalPctMsg}`);
        onLogged?.();
        onClose();
      } catch {
        toast.error('Could not save voice update right now.');
      } finally {
        setSaving(false);
      }
    },
    [saving, user?.uid, toast, onLogged, onClose],
  );

  const startListening = () => {
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setSpeechError('Voice recognition is not supported in this browser. Type your update below and press Save.');
      return;
    }
    setSpeechError('');
    setInterim('');
    finalTranscriptRef.current = '';
    setTranscript('');

    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = 'en-IN';
    recRef.current = rec;

    rec.onresult = (event) => {
      let finals = '';
      let inter = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) finals += `${txt} `;
        else inter += txt;
      }
      if (finals.trim()) {
        finalTranscriptRef.current = finals.trim();
        setTranscript(finals.trim());
      }
      setInterim(inter.trim());
    };

    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setSpeechError('Microphone access was denied. Allow mic permission in browser settings, or type below.');
      } else if (e.error === 'no-speech') {
        setSpeechError('No speech heard — tap the mic and speak closer.');
      } else {
        setSpeechError(`Voice capture paused (${e.error || 'unknown'}). You can retry or edit text below.`);
      }
      setListening(false);
    };

    rec.onend = () => {
      setListening(false);
      const finalTxt = finalTranscriptRef.current.trim();
      if (autoSaveRef.current && finalTxt.length >= 6) {
        const quickParsed = parseVoiceProgressCommand(finalTxt, {
          defaultMinutes,
          projects,
          goals: pgState?.goals || [],
          concepts: pgState?.concepts || [],
        });
        if (quickParsed.confidence !== 'low') {
          void saveProgress({
            activityName: quickParsed.activityName,
            category: quickParsed.category,
            durationMinutes: quickParsed.durationMinutes,
            linkedProjectId: quickParsed.linkedProjectId,
            linkedGoalId: quickParsed.linkedGoalId,
            linkedConceptId: quickParsed.linkedConceptId,
            markConceptDone: quickParsed.markConceptCompleted,
            rawTranscript: finalTxt,
          });
        }
      }
    };

    try {
      rec.start();
      setListening(true);
    } catch {
      setSpeechError('Could not start microphone. Please try again.');
      setListening(false);
    }
  };

  const stopListening = () => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  };

  const toggleAutoSave = () => {
    setAutoSaveOnStop((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AUTO_SAVE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void saveProgress({
      activityName: overrideTitle,
      category: overrideCat,
      durationMinutes: Number(overrideMins) || defaultMinutes,
      linkedProjectId: overrideProjectId || null,
      linkedGoalId: overrideGoalId || null,
      linkedConceptId: overrideConceptId || null,
      markConceptDone: overrideMarkDone,
      rawTranscript: transcript || overrideTitle,
    });
  };

  const matchingConcepts = useMemo(() => {
    if (!pgState?.concepts || !overrideGoalId) return [];
    return pgState.concepts.filter((c) => c.goalId === overrideGoalId);
  }, [pgState, overrideGoalId]);

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title="Speak to Update Progress"
      subtitle="Zero-API on-device speech recognition. Say what you worked on, how long, and any project or concept."
    >
      <div className="space-y-4">
        {/* Mic Control */}
        <div className="rounded-2xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-4 flex flex-col items-center text-center gap-3">
          <button
            type="button"
            disabled={!speechSupported && listening}
            onClick={listening ? stopListening : startListening}
            aria-label={listening ? 'Stop listening' : 'Start speaking'}
            className={`w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition active:scale-95 cursor-pointer ${
              listening
                ? 'bg-[#FF7A3D] text-[#0B0D0C] ring-8 ring-[#FF7A3D]/25 animate-pulse'
                : 'bg-[#B9FF62] text-[#0B0D0C] hover:bg-[#a9f24e]'
            }`}
          >
            {listening ? <MicOff className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
          </button>
          <div>
            <div className="text-sm font-semibold">
              {listening ? 'Listening… speak naturally' : 'Tap mic & speak your progress'}
            </div>
            <div className="text-[11px] text-[#647066] dark:text-[#8E9890] mt-0.5">
              Example: &ldquo;I studied RAG chunking for 45 minutes&rdquo; or &ldquo;Completed Embeddings concept in 1 hour&rdquo;
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#4D584F] dark:text-[#A4AEA6] cursor-pointer">
            <input type="checkbox" checked={autoSaveOnStop} onChange={toggleAutoSave} className="accent-[#B9FF62]" />
            <span>Auto-update progress immediately when I finish speaking</span>
          </label>
        </div>

        {speechError && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
            {speechError}
          </div>
        )}

        <Field label="Spoken Transcript (editable)">
          <textarea
            rows={2}
            className={textareaClass}
            value={interim ? `${transcript} ${interim}`.trim() : transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Tap the microphone above or type e.g. 'Worked on CareerOS project for 1 hour'"
          />
        </Field>

        {/* Editable Parsed Preview */}
        <form onSubmit={handleSubmit} className="space-y-3 pt-2 border-t border-[#E6EBE5] dark:border-[#202621]">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#3B6B00] dark:text-[#B9FF62]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Auto-detected Progress Update</span>
          </div>

          <Field label="Activity">
            <input
              className={inputClass}
              value={overrideTitle}
              onChange={(e) => setOverrideTitle(e.target.value)}
              placeholder="e.g. RAG chunking practice"
              required
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Field label="Category">
                <select
                  className={inputClass}
                  value={overrideCat}
                  onChange={(e) => setOverrideCat(e.target.value as ActivityCategory)}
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
                value={overrideMins}
                onChange={(e) => setOverrideMins(e.target.value)}
                required
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Linked Project (optional)">
              <select
                className={inputClass}
                value={overrideProjectId}
                onChange={(e) => setOverrideProjectId(e.target.value)}
              >
                <option value="">No project linked</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Linked Goal (optional)">
              <select
                className={inputClass}
                value={overrideGoalId}
                onChange={(e) => {
                  setOverrideGoalId(e.target.value);
                  setOverrideConceptId('');
                  setOverrideMarkDone(false);
                }}
              >
                <option value="">Auto from category</option>
                {(pgState?.goals || []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title} ({g.progressPct}%)
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {overrideGoalId && matchingConcepts.length > 0 && (
            <div className="space-y-2">
              <Field label="Concept (optional)">
                <select
                  className={inputClass}
                  value={overrideConceptId}
                  onChange={(e) => setOverrideConceptId(e.target.value)}
                >
                  <option value="">Add minutes to goal total</option>
                  {matchingConcepts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.status})
                    </option>
                  ))}
                </select>
              </Field>
              {overrideConceptId && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#2F5700] dark:text-[#B9FF62] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overrideMarkDone}
                    onChange={(e) => setOverrideMarkDone(e.target.checked)}
                  />
                  <span>Mark this concept Completed (recalculates goal %)</span>
                </label>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <SecondaryButton type="button" disabled={saving} onClick={onClose}>
              Cancel
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={saving || !overrideTitle.trim()}>
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Updating…' : 'Update Progress Now'}
            </PrimaryButton>
          </div>
        </form>
      </div>
    </Modal>
  );
}
