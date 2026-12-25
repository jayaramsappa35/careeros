import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  ACTIVITY_CATEGORIES,
  type ActivityCategory,
  type HourlyTimeEntry,
  type HourSlotSummary,
  type TimeTrackerDayConceptOption,
} from '../../types/timeTracker.ts';
import {
  CATEGORY_EXAMPLES,
  CATEGORY_META,
  CATEGORY_TO_GOAL_KEY,
  isLearningCategory,
} from '../../lib/timeTrackerUtils.ts';
import {
  Field,
  Modal,
  PrimaryButton,
  SecondaryButton,
  inputClass,
  textareaClass,
} from '../ui/Primitives.tsx';

export function HourEntryModal({
  open,
  onClose,
  date,
  slot,
  concepts,
  goals = [],
  initialEditEntry,
  onSaveNew,
  onSaveEdit,
  onDeleteEntry,
  onMarkHour,
}: {
  open: boolean;
  onClose: () => void;
  date: string;
  slot: HourSlotSummary | null;
  concepts: TimeTrackerDayConceptOption[];
  goals?: Array<{ id: string; goalKey: string; title: string }>;
  initialEditEntry?: HourlyTimeEntry | null;
  onSaveNew: (payload: {
    entryDate: string;
    hourSlot: number;
    category: ActivityCategory;
    activityName: string;
    description: string;
    durationMinutes: number;
    startTime?: string;
    endTime?: string;
    linkedGoalId?: string | null;
    linkedConceptId: string | null;
    source?: 'manual' | 'automatic';
  }) => Promise<boolean>;
  onSaveEdit: (
    id: string,
    payload: {
      hourSlot: number;
      category: ActivityCategory;
      activityName: string;
      description: string;
      durationMinutes: number;
      startTime?: string;
      endTime?: string;
      linkedGoalId?: string | null;
      linkedConceptId: string | null;
      note?: string;
    },
  ) => Promise<boolean>;
  onDeleteEntry: (entry: HourlyTimeEntry) => void;
  onMarkHour: (entryDate: string, hourSlot: number, status: 'unavailable' | 'unrecorded', reason: string) => Promise<boolean>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<ActivityCategory>('AI Engineering');
  const [activityName, setActivityName] = useState('');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [linkedGoalId, setLinkedGoalId] = useState('');
  const [linkedConceptId, setLinkedConceptId] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [hourSlot, setHourSlot] = useState(0);
  const [markReason, setMarkReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const effectiveSlot = slot?.hourSlot ?? initialEditEntry?.hourSlot ?? 0;

  const loggedEntries = useMemo(
    () => (slot?.entries || []).filter((e) => e.entryStatus === 'logged'),
    [slot],
  );

  const maxAllowedForForm = useMemo(() => {
    if (!slot) return 60;
    if (editingId) {
      const current = loggedEntries.find((e) => e.id === editingId);
      return Math.min(60, slot.remainingMinutes + (current?.durationMinutes || 0));
    }
    return slot.remainingMinutes;
  }, [slot, editingId, loggedEntries]);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setMarkReason('');
    if (initialEditEntry) {
      setEditingId(initialEditEntry.id);
      setCategory(initialEditEntry.category);
      setActivityName(initialEditEntry.activityName);
      setDescription(initialEditEntry.description);
      setDurationMinutes(String(initialEditEntry.durationMinutes || 15));
      setLinkedGoalId(initialEditEntry.linkedGoalId || '');
      setLinkedConceptId(initialEditEntry.linkedConceptId || '');
      setStartTime(initialEditEntry.startTime || '');
      setEndTime(initialEditEntry.endTime || '');
      setHourSlot(initialEditEntry.hourSlot);
    } else {
      setEditingId(null);
      setCategory('AI Engineering');
      setActivityName('');
      setDescription('');
      const rem = slot ? slot.remainingMinutes : 60;
      setDurationMinutes(String(Math.max(1, Math.min(60, rem > 0 ? rem : 15))));
      setLinkedGoalId('');
      setLinkedConceptId('');
      setStartTime('');
      setEndTime('');
      setHourSlot(effectiveSlot);
    }
  }, [open, initialEditEntry, slot, effectiveSlot]);

  const matchingConcepts = useMemo(() => {
    if (linkedGoalId) {
      return concepts.filter((c) => c.goalId === linkedGoalId);
    }
    const gKey = CATEGORY_TO_GOAL_KEY[category];
    if (!gKey) return concepts;
    return concepts.filter((c) => c.goalKey === gKey);
  }, [category, concepts, linkedGoalId]);

  const loadEntryForEdit = (entry: HourlyTimeEntry) => {
    setEditingId(entry.id);
    setCategory(entry.category);
    setActivityName(entry.activityName);
    setDescription(entry.description);
    setDurationMinutes(String(entry.durationMinutes));
    setLinkedGoalId(entry.linkedGoalId || '');
    setLinkedConceptId(entry.linkedConceptId || '');
    setStartTime(entry.startTime || '');
    setEndTime(entry.endTime || '');
    setHourSlot(entry.hourSlot);
    setFormError('');
  };

  const resetForAddAnother = () => {
    setEditingId(null);
    setActivityName('');
    setDescription('');
    setLinkedConceptId('');
    const rem = slot ? slot.remainingMinutes : 60;
    setDurationMinutes(String(Math.max(1, Math.min(60, rem || 15))));
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const trimmedName = activityName.trim();
    const mins = Math.round(Number(durationMinutes));
    if (!trimmedName) {
      setFormError('Please enter an activity name.');
      return;
    }
    if (!Number.isFinite(mins) || mins < 1 || mins > 60) {
      setFormError('Duration must be between 1 and 60 minutes.');
      return;
    }
    if (hourSlot === effectiveSlot && mins > maxAllowedForForm) {
      setFormError(`Only ${maxAllowedForForm} minute(s) remaining in this hour.`);
      return;
    }

    setSaving(true);
    try {
      const ok = editingId
        ? await onSaveEdit(editingId, {
            hourSlot,
            category,
            activityName: trimmedName,
            description: description.trim(),
            durationMinutes: mins,
            startTime: startTime.trim() || undefined,
            endTime: endTime.trim() || undefined,
            linkedGoalId: linkedGoalId || null,
            linkedConceptId: isLearningCategory(category) || linkedGoalId ? linkedConceptId || null : null,
          })
        : await onSaveNew({
            entryDate: date,
            hourSlot,
            category,
            activityName: trimmedName,
            description: description.trim(),
            durationMinutes: mins,
            startTime: startTime.trim() || undefined,
            endTime: endTime.trim() || undefined,
            linkedGoalId: linkedGoalId || null,
            linkedConceptId: isLearningCategory(category) || linkedGoalId ? linkedConceptId || null : null,
            source: 'manual',
          });
      if (ok) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleMark = async (status: 'unavailable' | 'unrecorded') => {
    setSaving(true);
    try {
      const ok = await onMarkHour(date, effectiveSlot, status, markReason.trim());
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!slot && !initialEditEntry) return null;

  const titleLabel = editingId
    ? `Edit Entry · ${slot?.label || `${String(hourSlot).padStart(2, '0')}:00`}`
    : `What did you do during ${slot?.label || `${String(hourSlot).padStart(2, '0')}:00`}?`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titleLabel}
      subtitle={`${date} (Asia/Kolkata) · ${slot ? `${slot.loggedMinutes}m logged, ${slot.remainingMinutes}m remaining` : 'Edit activity record'}`}
    >
      <div className="space-y-4">
        {/* Existing activities in this hour */}
        {slot && loggedEntries.length > 0 && (
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#58635A] dark:text-[#9AA39C]">
                Recorded in this hour ({slot.loggedMinutes}/60m)
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForAddAnother}
                  className="text-xs font-semibold text-[#4B8200] dark:text-[#B9FF62] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add another
                </button>
              )}
            </div>
            <div className="space-y-2">
              {loggedEntries.map((ent) => (
                <div
                  key={ent.id}
                  className={`rounded-lg px-3 py-2 border flex items-center justify-between gap-3 text-sm ${
                    editingId === ent.id
                      ? 'border-[#B9FF62] bg-[#B9FF62]/10'
                      : 'border-[#E2E7E1] dark:border-[#262C27] bg-white dark:bg-[#141715]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded border ${CATEGORY_META[ent.category].badgeClass}`}>
                        {ent.category}
                      </span>
                      <span className="font-semibold truncate">{ent.activityName}</span>
                    </div>
                    {ent.description && (
                      <div className="text-xs text-[#58635A] dark:text-[#9AA39C] truncate mt-0.5">
                        {ent.description}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono text-xs font-bold tabular-nums mr-1">{ent.durationMinutes}m</span>
                    <button
                      type="button"
                      onClick={() => loadEntryForEdit(ent)}
                      aria-label="Edit entry"
                      className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#6E7A70] hover:text-[#4B8200] dark:hover:text-[#B9FF62] hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteEntry(ent)}
                      aria-label="Delete entry"
                      className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#6E7A70] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Entry form */}
        {(editingId || maxAllowedForForm > 0) ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/35 px-3.5 py-2.5 text-sm text-red-600 dark:text-red-300">
                {formError}
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#58635A] dark:text-[#9AA39C]">
                Category (5 fixed categories)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {ACTIVITY_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategory(cat);
                      setLinkedConceptId('');
                    }}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      category === cat
                        ? 'bg-[#B9FF62] text-[#0B0D0C] border-[#6EA900]'
                        : 'border-[#D4DBD3] dark:border-[#2C332D] text-[#3F4A41] dark:text-[#C5CFC7] hover:border-[#B9FF62]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <Field label="Activity name *">
              <input
                className={inputClass}
                value={activityName}
                onChange={(e) => setActivityName(e.target.value)}
                placeholder="e.g. Python Practice, College Lecture, English Speaking"
                required
              />
            </Field>

            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_EXAMPLES[category].map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setActivityName(ex)}
                  className="min-h-[40px] px-3 py-1 rounded-xl text-xs border border-[#E2E7E1] dark:border-[#2C332D] text-[#4D584F] dark:text-[#B4BEB6] hover:border-[#B9FF62] cursor-pointer"
                >
                  {ex}
                </button>
              ))}
            </div>

            <Field label="What did you actually do?">
              <textarea
                className={textareaClass}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Write what you learned, practiced, attended, or finished..."
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={`Duration in minutes (max ${hourSlot === effectiveSlot ? maxAllowedForForm : 60}m)`}>
                <div className="space-y-2">
                  <input
                    type="number"
                    min={1}
                    max={hourSlot === effectiveSlot ? Math.max(1, maxAllowedForForm) : 60}
                    className={`${inputClass} tabular-nums`}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    required
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[15, 30, 45, 60]
                      .filter((m) => m <= (hourSlot === effectiveSlot ? maxAllowedForForm : 60))
                      .map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setDurationMinutes(String(m))}
                          className={`min-h-[42px] px-3.5 py-1 rounded-xl text-xs font-semibold tabular-nums border cursor-pointer ${
                            Number(durationMinutes) === m
                              ? 'bg-[#B9FF62] text-[#0B0D0C] border-[#6EA900]'
                              : 'border-[#D4DBD3] dark:border-[#2C332D]'
                          }`}
                        >
                          {m}m
                        </button>
                      ))}
                  </div>
                </div>
              </Field>

              {isLearningCategory(category) || goals.length > 0 ? (
                <div className="space-y-2">
                  {goals.length > 0 && (
                    <Field label="Link learning goal (optional)">
                      <select
                        className={inputClass}
                        value={linkedGoalId}
                        onChange={(e) => {
                          setLinkedGoalId(e.target.value);
                          setLinkedConceptId('');
                        }}
                      >
                        <option value="">Default from category</option>
                        {goals.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.title}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <Field label="Link roadmap concept (optional)">
                    <select
                      className={inputClass}
                      value={linkedConceptId}
                      onChange={(e) => setLinkedConceptId(e.target.value)}
                    >
                      <option value="">None (adds time to goal total only)</option>
                      {matchingConcepts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({c.status})
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              ) : (
                <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3 text-xs text-[#58635A] dark:text-[#9AA39C] flex items-center">
                  Others tracks your time and history without adding minutes to your learning goals.
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Start time (optional)">
                <input
                  type="time"
                  className={inputClass}
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </Field>
              <Field label="End time (optional)">
                <input
                  type="time"
                  className={inputClass}
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </Field>
            </div>

            {editingId && (
              <Field label="Hour slot (00–23)">
                <select
                  className={inputClass}
                  value={hourSlot}
                  onChange={(e) => setHourSlot(Number(e.target.value))}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00–{h === 23 ? '23:59' : `${String(h + 1).padStart(2, '0')}:00`}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <p className="text-xs text-[#58635A] dark:text-[#9AA39C]">
              Saving adds time to the matching category total. Time spent never marks a concept as Completed automatically.
            </p>

            <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2.5 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
              <SecondaryButton type="button" onClick={onClose}>
                Cancel
              </SecondaryButton>
              <PrimaryButton type="submit" disabled={saving}>
                {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Save Activity'}
              </PrimaryButton>
            </div>
          </form>
        ) : (
          <div className="rounded-xl bg-[#B9FF62]/10 border border-[#B9FF62]/35 p-4 text-sm text-[#2F5700] dark:text-[#B9FF62]">
            All 60 minutes in this hour are accounted for. Click Edit on an entry above to adjust durations.
          </div>
        )}

        {/* Quick mark unavailable / unrecorded when no activities logged */}
        {slot && loggedEntries.length === 0 && !editingId && (
          <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621] space-y-2.5">
            <div className="text-xs font-semibold text-[#58635A] dark:text-[#9AA39C]">
              Or mark this hour without inventing an activity
            </div>
            <input
              className={inputClass}
              value={markReason}
              onChange={(e) => setMarkReason(e.target.value)}
              placeholder="Optional reason (e.g. asleep, busy, forgot to log)"
            />
            <div className="flex flex-wrap gap-2">
              <SecondaryButton type="button" disabled={saving} onClick={() => handleMark('unavailable')}>
                Mark Unavailable
              </SecondaryButton>
              <SecondaryButton type="button" disabled={saving} onClick={() => handleMark('unrecorded')}>
                Mark Not Recorded
              </SecondaryButton>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
