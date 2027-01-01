import React, { useEffect, useMemo, useState } from 'react';
import { Copy, FolderPlus, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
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
  formatShortHour,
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
import { QuickAddProjectInline } from '../projects/QuickAddProjectInline.tsx';

export function HourEntryModal({
  open,
  onClose,
  date,
  slot,
  allSlots = [],
  recentTemplates = [],
  concepts,
  goals = [],
  projects = [],
  initialEditEntry,
  prefillTemplate,
  openBulkModeInitially = false,
  onSaveNew,
  onSaveBulk,
  onSaveEdit,
  onDeleteEntry,
  onMarkHour,
}: {
  open: boolean;
  onClose: () => void;
  date: string;
  slot: HourSlotSummary | null;
  allSlots?: HourSlotSummary[];
  recentTemplates?: HourlyTimeEntry[];
  concepts: TimeTrackerDayConceptOption[];
  goals?: Array<{ id: string; goalKey: string; title: string }>;
  projects?: Array<{ id: string; title: string; status: string }>;
  initialEditEntry?: HourlyTimeEntry | null;
  prefillTemplate?: HourlyTimeEntry | null;
  openBulkModeInitially?: boolean;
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
    linkedProjectId?: string | null;
    source?: 'manual' | 'automatic';
  }) => Promise<boolean>;
  onSaveBulk?: (payload: {
    entryDate: string;
    hourSlots: number[];
    category: ActivityCategory;
    activityName: string;
    description: string;
    durationMinutes: number;
    fillRemainingOnly: boolean;
    startTime?: string;
    endTime?: string;
    linkedGoalId?: string | null;
    linkedConceptId: string | null;
    linkedProjectId?: string | null;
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
      linkedProjectId?: string | null;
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
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [linkedGoalId, setLinkedGoalId] = useState('');
  const [linkedConceptId, setLinkedConceptId] = useState('');
  const [linkedProjectId, setLinkedProjectId] = useState('');
  const [localProjects, setLocalProjects] = useState<Array<{ id: string; title: string; status: string }>>(projects);
  const [showQuickAddProject, setShowQuickAddProject] = useState(false);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [hourSlot, setHourSlot] = useState(0);
  const [selectedSlots, setSelectedSlots] = useState<number[]>([]);
  const [showSlotGrid, setShowSlotGrid] = useState(false);
  const [fillRemainingOnly, setFillRemainingOnly] = useState(true);
  const [markReason, setMarkReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setLocalProjects((prev) => {
      const merged = [...projects];
      for (const p of prev) {
        if (!merged.some((m) => m.id === p.id)) merged.push(p);
      }
      return merged;
    });
  }, [projects]);

  const effectiveSlot = slot?.hourSlot ?? initialEditEntry?.hourSlot ?? prefillTemplate?.hourSlot ?? 0;

  const loggedEntries = useMemo(
    () => (slot?.entries || []).filter((e) => e.entryStatus === 'logged'),
    [slot],
  );

  const slotMap = useMemo(() => {
    const map = new Map<number, HourSlotSummary>();
    for (const s of allSlots) map.set(s.hourSlot, s);
    return map;
  }, [allSlots]);

  const maxAllowedForForm = useMemo(() => {
    if (selectedSlots.length > 1 && !editingId) return 60;
    const targetH = editingId ? hourSlot : selectedSlots[0] ?? effectiveSlot;
    const targetSlot = slotMap.get(targetH) || (targetH === slot?.hourSlot ? slot : null);
    if (!targetSlot) return 60;
    if (editingId) {
      const current = loggedEntries.find((e) => e.id === editingId);
      const isSameSlot = current && current.hourSlot === targetH;
      return Math.min(60, targetSlot.remainingMinutes + (isSameSlot ? current.durationMinutes : 0));
    }
    return targetSlot.remainingMinutes;
  }, [slot, slotMap, editingId, hourSlot, selectedSlots, effectiveSlot, loggedEntries]);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setMarkReason('');
    setFillRemainingOnly(true);
    setShowSlotGrid(openBulkModeInitially);
    setShowQuickAddProject(false);

    if (initialEditEntry) {
      setEditingId(initialEditEntry.id);
      setCategory(initialEditEntry.category);
      setActivityName(initialEditEntry.activityName);
      setDescription(initialEditEntry.description);
      setDurationMinutes(String(initialEditEntry.durationMinutes || 15));
      setLinkedGoalId(initialEditEntry.linkedGoalId || '');
      setLinkedConceptId(initialEditEntry.linkedConceptId || '');
      setLinkedProjectId(initialEditEntry.linkedProjectId || '');
      setStartTime(initialEditEntry.startTime || '');
      setEndTime(initialEditEntry.endTime || '');
      setHourSlot(initialEditEntry.hourSlot);
      setSelectedSlots([initialEditEntry.hourSlot]);
    } else if (prefillTemplate) {
      setEditingId(null);
      setCategory(prefillTemplate.category);
      setActivityName(prefillTemplate.activityName);
      setDescription(prefillTemplate.description);
      setDurationMinutes(String(Math.max(1, Math.min(60, prefillTemplate.durationMinutes || 60))));
      setLinkedGoalId(prefillTemplate.linkedGoalId || '');
      setLinkedConceptId(prefillTemplate.linkedConceptId || '');
      setLinkedProjectId(prefillTemplate.linkedProjectId || '');
      setStartTime('');
      setEndTime('');
      setHourSlot(effectiveSlot);
      setSelectedSlots([effectiveSlot]);
      setShowSlotGrid(true);
    } else {
      setEditingId(null);
      setCategory('AI Engineering');
      setActivityName('');
      setDescription('');
      const rem = slot ? slot.remainingMinutes : 60;
      setDurationMinutes(String(Math.max(1, Math.min(60, rem > 0 ? rem : 60))));
      setLinkedGoalId('');
      setLinkedConceptId('');
      setLinkedProjectId('');
      setStartTime('');
      setEndTime('');
      setHourSlot(effectiveSlot);
      setSelectedSlots([effectiveSlot]);
    }
  }, [open, initialEditEntry, prefillTemplate, slot, effectiveSlot, openBulkModeInitially]);

  const matchingConcepts = useMemo(() => {
    if (linkedGoalId) {
      return concepts.filter((c) => c.goalId === linkedGoalId);
    }
    const gKey = CATEGORY_TO_GOAL_KEY[category];
    if (!gKey) return concepts;
    return concepts.filter((c) => c.goalKey === gKey);
  }, [category, concepts, linkedGoalId]);

  const applyTemplate = (tpl: HourlyTimeEntry, keepMultiOpen = false) => {
    setEditingId(null);
    setCategory(tpl.category);
    setActivityName(tpl.activityName);
    setDescription(tpl.description || '');
    const mins = Math.max(1, Math.min(60, tpl.durationMinutes || 60));
    if (selectedSlots.length <= 1 && slot && slot.remainingMinutes > 0) {
      setDurationMinutes(String(Math.min(mins, slot.remainingMinutes)));
    } else {
      setDurationMinutes(String(mins));
    }
    setLinkedGoalId(tpl.linkedGoalId || '');
    setLinkedConceptId(tpl.linkedConceptId || '');
    setLinkedProjectId(tpl.linkedProjectId || '');
    setFormError('');
    if (keepMultiOpen) setShowSlotGrid(true);
  };

  const loadEntryForEdit = (entry: HourlyTimeEntry) => {
    setEditingId(entry.id);
    setCategory(entry.category);
    setActivityName(entry.activityName);
    setDescription(entry.description);
    setDurationMinutes(String(entry.durationMinutes));
    setLinkedGoalId(entry.linkedGoalId || '');
    setLinkedConceptId(entry.linkedConceptId || '');
    setLinkedProjectId(entry.linkedProjectId || '');
    setStartTime(entry.startTime || '');
    setEndTime(entry.endTime || '');
    setHourSlot(entry.hourSlot);
    setSelectedSlots([entry.hourSlot]);
    setFormError('');
  };

  const resetForAddAnother = () => {
    setEditingId(null);
    setActivityName('');
    setDescription('');
    setLinkedConceptId('');
    const rem = slot ? slot.remainingMinutes : 60;
    setDurationMinutes(String(Math.max(1, Math.min(60, rem || 60))));
    setSelectedSlots([effectiveSlot]);
    setFormError('');
  };

  const toggleSlot = (h: number) => {
    setSelectedSlots((prev) => {
      if (prev.includes(h)) {
        return prev.length > 1 ? prev.filter((x) => x !== h) : prev;
      }
      return [...prev, h].sort((a, b) => a - b);
    });
  };

  const selectConsecutive = (count: number) => {
    const start = effectiveSlot;
    const next: number[] = [];
    for (let i = 0; i < count; i++) {
      const h = start + i;
      if (h > 23) break;
      const info = slotMap.get(h);
      if (!info || info.remainingMinutes > 0) {
        next.push(h);
      }
    }
    if (next.length === 0) {
      setFormError('No free minutes in those consecutive hours.');
      return;
    }
    setSelectedSlots(next);
    setHourSlot(next[0]);
    if (count > 1) {
      setShowSlotGrid(true);
      setDurationMinutes('60');
    }
    setFormError('');
  };

  const estimatedTotalMinutes = useMemo(() => {
    const mins = Math.max(0, Math.round(Number(durationMinutes) || 0));
    if (editingId || selectedSlots.length <= 1) return mins;
    return selectedSlots.reduce((sum, h) => {
      const rem = slotMap.get(h)?.remainingMinutes ?? 60;
      if (rem <= 0) return sum;
      if (mins <= rem) return sum + mins;
      return sum + (fillRemainingOnly ? rem : 0);
    }, 0);
  }, [editingId, selectedSlots, durationMinutes, slotMap, fillRemainingOnly]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    const trimmedName = activityName.trim();
    const mins = Math.round(Number(durationMinutes));
    if (!trimmedName) {
      setFormError('Please enter an activity name.');
      return;
    }
    if (!Number.isFinite(mins) || mins < 1 || mins > 60) {
      setFormError('Duration must be between 1 and 60 minutes per hour.');
      return;
    }

    const targets = selectedSlots.length > 0 ? selectedSlots : [hourSlot];
    const resolvedConcept = isLearningCategory(category) || linkedGoalId ? linkedConceptId || null : null;

    if (!editingId && targets.length === 1 && mins > maxAllowedForForm) {
      setFormError(`Only ${maxAllowedForForm} minute(s) remaining in this hour.`);
      return;
    }
    if (editingId && mins > maxAllowedForForm) {
      setFormError(`Only ${maxAllowedForForm} minute(s) available in ${formatShortHour(hourSlot)}.`);
      return;
    }

    setSaving(true);
    try {
      let ok = false;
      if (editingId) {
        ok = await onSaveEdit(editingId, {
          hourSlot,
          category,
          activityName: trimmedName,
          description: description.trim(),
          durationMinutes: mins,
          startTime: startTime.trim() || undefined,
          endTime: endTime.trim() || undefined,
          linkedGoalId: linkedGoalId || null,
          linkedConceptId: resolvedConcept,
          linkedProjectId: linkedProjectId || null,
        });
      } else if (targets.length > 1 && onSaveBulk) {
        ok = await onSaveBulk({
          entryDate: date,
          hourSlots: targets,
          category,
          activityName: trimmedName,
          description: description.trim(),
          durationMinutes: mins,
          fillRemainingOnly,
          startTime: startTime.trim() || undefined,
          endTime: endTime.trim() || undefined,
          linkedGoalId: linkedGoalId || null,
          linkedConceptId: resolvedConcept,
          linkedProjectId: linkedProjectId || null,
          source: 'manual',
        });
      } else {
        ok = await onSaveNew({
          entryDate: date,
          hourSlot: targets[0],
          category,
          activityName: trimmedName,
          description: description.trim(),
          durationMinutes: mins,
          startTime: startTime.trim() || undefined,
          endTime: endTime.trim() || undefined,
          linkedGoalId: linkedGoalId || null,
          linkedConceptId: resolvedConcept,
          linkedProjectId: linkedProjectId || null,
          source: 'manual',
        });
      }
      if (ok) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleMark = async (status: 'unavailable' | 'unrecorded') => {
    if (saving) return;
    setSaving(true);
    try {
      const ok = await onMarkHour(date, effectiveSlot, status, markReason.trim());
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!slot && !initialEditEntry && !prefillTemplate && allSlots.length === 0) return null;

  const isMulti = !editingId && selectedSlots.length > 1;
  const titleLabel = editingId
    ? `Edit Entry · ${slot?.label || formatShortHour(hourSlot)}`
    : isMulti
      ? `Log Same Activity · ${selectedSlots.length} Hours`
      : prefillTemplate
        ? `Repeat Activity · ${formatShortHour(effectiveSlot)}`
        : `What did you do during ${slot?.label || formatShortHour(effectiveSlot)}?`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titleLabel}
      subtitle={`${date} (Asia/Kolkata) · ${
        isMulti
          ? `${selectedSlots.length} hour slots selected (~${estimatedTotalMinutes}m total)`
          : slot
            ? `${slot.loggedMinutes}m logged, ${slot.remainingMinutes}m remaining`
            : 'Log or update activity record'
      }`}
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
                  <div className="flex items-center gap-0.5 shrink-0">
                    <span className="font-mono text-xs font-bold tabular-nums mr-1">{ent.durationMinutes}m</span>
                    <button
                      type="button"
                      onClick={() => applyTemplate(ent, true)}
                      title="Repeat across multiple hours"
                      aria-label="Repeat entry across multiple hours"
                      className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#6E7A70] hover:text-[#4B8200] dark:hover:text-[#B9FF62] hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] cursor-pointer"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => loadEntryForEdit(ent)}
                      aria-label="Edit entry"
                      className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#6E7A70] hover:text-[#4B8200] dark:hover:text-[#B9FF62] hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteEntry(ent)}
                      aria-label="Delete entry"
                      className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#6E7A70] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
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
        {editingId || maxAllowedForForm > 0 || showSlotGrid || allSlots.some((s) => s.remainingMinutes > 0) ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/35 px-3.5 py-2.5 text-sm text-red-600 dark:text-red-300">
                {formError}
              </div>
            )}

            {/* One-tap Repeat Recent templates */}
            {!editingId && recentTemplates.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#58635A] dark:text-[#9AA39C] flex items-center gap-1.5">
                  <Copy className="w-3 h-3" /> Same as recent (1-tap fill)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentTemplates.map((tpl) => (
                    <button
                      key={`${tpl.category}-${tpl.activityName}`}
                      type="button"
                      onClick={() => applyTemplate(tpl)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] bg-[#F6F8F5] dark:bg-[#101311] hover:border-[#B9FF62] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${(CATEGORY_META[tpl.category] || CATEGORY_META.Others).barClass}`}
                      />
                      <span className="max-w-[160px] truncate">{tpl.activityName}</span>
                    </button>
                  ))}
                </div>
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
                  className="min-h-[38px] px-3 py-1 rounded-xl text-xs border border-[#E2E7E1] dark:border-[#2C332D] text-[#4D584F] dark:text-[#B4BEB6] hover:border-[#B9FF62] cursor-pointer"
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

            {/* Apply to Multiple Hours section (New entries only) */}
            {!editingId && allSlots.length > 0 && (
              <div className="rounded-xl border border-[#DCE1DB] dark:border-[#272E28] bg-[#F7F9F6] dark:bg-[#0E110F] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
                    <span>Apply same activity to multiple hours</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSlotGrid((v) => !v)}
                    className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:underline cursor-pointer"
                  >
                    {showSlotGrid ? 'Hide 24h grid' : `Pick hours (${selectedSlots.length})`}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5].map((count) => {
                    const label = count === 1 ? 'This hr' : `${count} hrs`;
                    const isActive =
                      selectedSlots.length === count &&
                      selectedSlots[0] === effectiveSlot &&
                      selectedSlots.every((h, i) => i === 0 || h === selectedSlots[i - 1] + 1);
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => selectConsecutive(count)}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                          isActive
                            ? 'bg-[#B9FF62] text-[#0B0D0C] border-[#6EA900]'
                            : 'border-[#D4DBD3] dark:border-[#2C332D] text-[#4D584F] dark:text-[#B4BEB6] hover:border-[#B9FF62]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {showSlotGrid && (
                  <>
                    <div className="grid grid-cols-6 gap-1.5 pt-1">
                      {allSlots.map((s) => {
                        const selected = selectedSlots.includes(s.hourSlot);
                        const full = s.remainingMinutes <= 0;
                        return (
                          <button
                            key={s.hourSlot}
                            type="button"
                            disabled={full}
                            onClick={() => toggleSlot(s.hourSlot)}
                            className={`rounded-lg border py-1.5 px-1 text-center transition text-[11px] font-mono tabular-nums cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                              selected
                                ? 'bg-[#B9FF62] text-[#0B0D0C] border-[#6EA900] font-bold'
                                : 'border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] hover:border-[#B9FF62]'
                            }`}
                          >
                            <div>{String(s.hourSlot).padStart(2, '0')}</div>
                            <div className={`text-[9px] ${selected ? 'text-[#233E00]' : 'text-[#6E7A70]'}`}>
                              {full ? 'Full' : `${s.remainingMinutes}m`}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[#4D584F] dark:text-[#A4AEA6] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={fillRemainingOnly}
                        onChange={(e) => setFillRemainingOnly(e.target.checked)}
                        className="accent-[#B9FF62]"
                      />
                      <span>Use remaining minutes if a selected hour is partially filled</span>
                    </label>
                  </>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field
                label={
                  isMulti
                    ? 'Minutes per selected hour (1–60m)'
                    : `Duration in minutes (max ${maxAllowedForForm}m)`
                }
              >
                <div className="space-y-2">
                  <input
                    type="number"
                    min={1}
                    max={isMulti ? 60 : Math.max(1, maxAllowedForForm)}
                    className={`${inputClass} tabular-nums`}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    required
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[15, 30, 45, 60]
                      .filter((m) => isMulti || m <= maxAllowedForForm)
                      .map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setDurationMinutes(String(m))}
                          className={`min-h-[40px] px-3.5 py-1 rounded-xl text-xs font-semibold tabular-nums border cursor-pointer ${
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
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#4D584F] dark:text-[#B4BEB6]">
                        Auto-link project (optional)
                      </label>
                      {!showQuickAddProject && (
                        <button
                          type="button"
                          onClick={() => setShowQuickAddProject(true)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3B6B00] dark:text-[#B9FF62] hover:underline cursor-pointer"
                        >
                          <FolderPlus className="w-3 h-3" /> + New Project
                        </button>
                      )}
                    </div>
                    {showQuickAddProject ? (
                      <QuickAddProjectInline
                        onCancel={() => setShowQuickAddProject(false)}
                        onCreated={(created) => {
                          setLocalProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
                          setLinkedProjectId(created.id);
                          setShowQuickAddProject(false);
                        }}
                      />
                    ) : (
                      <select
                        className={inputClass}
                        value={linkedProjectId}
                        onChange={(e) => setLinkedProjectId(e.target.value)}
                      >
                        <option value="">No project linked</option>
                        {localProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title} ({p.status})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#4D584F] dark:text-[#B4BEB6]">
                        Auto-link project (optional)
                      </label>
                      {!showQuickAddProject && (
                        <button
                          type="button"
                          onClick={() => setShowQuickAddProject(true)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3B6B00] dark:text-[#B9FF62] hover:underline cursor-pointer"
                        >
                          <FolderPlus className="w-3 h-3" /> + New Project
                        </button>
                      )}
                    </div>
                    {showQuickAddProject ? (
                      <QuickAddProjectInline
                        onCancel={() => setShowQuickAddProject(false)}
                        onCreated={(created) => {
                          setLocalProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
                          setLinkedProjectId(created.id);
                          setShowQuickAddProject(false);
                        }}
                      />
                    ) : (
                      <select
                        className={inputClass}
                        value={linkedProjectId}
                        onChange={(e) => setLinkedProjectId(e.target.value)}
                      >
                        <option value="">No project linked</option>
                        {localProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title} ({p.status})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3 text-xs text-[#58635A] dark:text-[#9AA39C] flex items-center">
                    Others tracks your time and history without adding minutes to your learning goals.
                  </div>
                </div>
              )}
            </div>

            {!isMulti && (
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
            )}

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
              Saving updates PostgreSQL and recalculates all category and goal totals. Time spent never marks a concept as Completed automatically.
            </p>

            <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2.5 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
              <SecondaryButton type="button" onClick={onClose} disabled={saving}>
                Cancel
              </SecondaryButton>
              <PrimaryButton type="submit" disabled={saving}>
                {saving
                  ? 'Saving…'
                  : editingId
                    ? 'Save Changes'
                    : isMulti
                      ? `Save to ${selectedSlots.length} Hours (${estimatedTotalMinutes}m)`
                      : 'Save Activity'}
              </PrimaryButton>
            </div>
          </form>
        ) : (
          <div className="rounded-xl bg-[#B9FF62]/10 border border-[#B9FF62]/35 p-4 text-sm text-[#2F5700] dark:text-[#B9FF62]">
            All 60 minutes in this hour are accounted for. Tap Edit on an entry above, or Copy to repeat it into other hours.
          </div>
        )}

        {/* Quick mark unavailable / unrecorded when no activities logged */}
        {slot && loggedEntries.length === 0 && !editingId && !isMulti && (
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
