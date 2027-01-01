import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Copy,
  Layers,
  Sparkles,
  Star,
  Trash2,
  Zap,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { useToast } from '../../context/ToastContext.tsx';
import {
  BUILT_IN_DAY_TEMPLATES,
  LEARNING_PLAN_CATEGORIES,
  blocksFromLoggedDay,
  buildPreset24hBlocks,
  groupBlocksForBulkApply,
  planCategoryBarClass,
  summarizeTemplateBlocks,
} from '../../lib/dayTemplatePresets.ts';
import { createTtMutationId } from '../../lib/timeTrackerOffline.ts';
import { formatHourSlot, getIstNowParts, shiftIsoDate } from '../../lib/timeTrackerUtils.ts';
import type { DayPlanBlockItem, DayTemplate, HourlyTimeEntry, HourSlotSummary } from '../../types/timeTracker.ts';
import { Modal, PrimaryButton, SecondaryButton, SurfaceCard, inputClass } from '../ui/Primitives.tsx';

interface DayTemplatesBarProps {
  date: string;
  slots: HourSlotSummary[];
  entries: HourlyTimeEntry[];
  onApplied: () => void;
}

interface PreviewTarget {
  id: string;
  name: string;
  subtitle: string;
  blocks: DayPlanBlockItem[];
  templateId: string | null;
}

export function DayTemplatesBar({ date, slots, entries, onApplied }: DayTemplatesBarProps) {
  const { toast } = useToast();
  const [savedTemplates, setSavedTemplates] = useState<DayTemplate[]>([]);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [rangePreset, setRangePreset] = useState<'all' | 'past' | 'work' | 'custom'>('all');
  const [rangeStart, setRangeStart] = useState(0);
  const [rangeEnd, setRangeEnd] = useState(23);
  const [onlyOpenSlots, setOnlyOpenSlots] = useState(true);
  const [includeNonLearning, setIncludeNonLearning] = useState(true);
  const [applying, setApplying] = useState(false);
  const [loadingYesterday, setLoadingYesterday] = useState(false);

  // Save today as template modal
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveDesc, setSaveDesc] = useState('');
  const [saveDefault, setSaveDefault] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);

  const loadTemplates = useCallback(async () => {
    try {
      const res = await authFetch('/api/v1/time-tracker/templates');
      if (!res.ok) return;
      const data = (await res.json()) as { items?: DayTemplate[] };
      setSavedTemplates(Array.isArray(data.items) ? data.items : []);
    } catch {
      // Keep current list on failure
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const slotLoggedMinutes = useMemo(() => {
    const m = new Map<number, number>();
    for (const s of slots) m.set(s.hourSlot, s.loggedMinutes || 0);
    return m;
  }, [slots]);

  const openPreview = (target: PreviewTarget) => {
    const nowIst = getIstNowParts();
    setPreview(target);
    if (date === nowIst.date && nowIst.hour >= 1) {
      setRangePreset('all');
      setRangeStart(0);
      setRangeEnd(23);
    } else {
      setRangePreset('all');
      setRangeStart(0);
      setRangeEnd(23);
    }
    setOnlyOpenSlots(true);
    setIncludeNonLearning(true);
  };

  const applyRangePreset = (mode: 'all' | 'past' | 'work' | 'custom') => {
    setRangePreset(mode);
    const nowIst = getIstNowParts();
    if (mode === 'all') {
      setRangeStart(0);
      setRangeEnd(23);
    } else if (mode === 'past') {
      setRangeStart(0);
      setRangeEnd(date === nowIst.date ? Math.max(0, nowIst.hour) : 23);
    } else if (mode === 'work') {
      setRangeStart(9);
      setRangeEnd(21);
    }
  };

  const computedBatches = useMemo(() => {
    if (!preview) return [];
    return groupBlocksForBulkApply(preview.blocks, {
      rangeStart,
      rangeEnd,
      onlyOpenSlots,
      slotLoggedMinutes,
      includeNonLearning,
      templateName: preview.name,
    });
  }, [preview, rangeStart, rangeEnd, onlyOpenSlots, slotLoggedMinutes, includeNonLearning]);

  const totalHoursToLog = useMemo(
    () => computedBatches.reduce((s, b) => s + b.hourSlots.length, 0),
    [computedBatches],
  );

  const handleConfirmApply = async (planOnly: boolean) => {
    if (!preview) return;
    setApplying(true);
    try {
      // Save as day's 24h plan
      await authFetch(`/api/v1/time-tracker/plan-24h/${encodeURIComponent(date)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateId: preview.templateId,
          templateName: preview.name,
          blocks: preview.blocks.map((b) => ({ ...b, done: false, loggedToTracker: false })),
          notes: '',
        }),
      }).catch(() => {});

      if (planOnly) {
        toast.success(`Saved "${preview.name}" as ${date}'s 24-hour plan`);
        setPreview(null);
        onApplied();
        return;
      }

      if (computedBatches.length === 0) {
        toast.info('No open matching hours in the selected range — adjust range or uncheck "Open hours only".');
        return;
      }

      let createdTotal = 0;
      let skippedTotal = 0;
      let offlineCount = 0;
      const baseId = createTtMutationId('tpl-apply');

      for (let i = 0; i < computedBatches.length; i++) {
        const batch = computedBatches[i];
        const res = await authFetch('/api/v1/time-tracker/entries/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entryDate: date,
            hourSlots: batch.hourSlots,
            category: batch.category,
            activityName: batch.activityName,
            description: batch.description,
            durationMinutes: batch.durationMinutes,
            fillRemainingOnly: true,
            linkedProjectId: batch.linkedProjectId,
            linkedGoalId: batch.linkedGoalId,
            clientMutationId: `${baseId}-${i}`,
          }),
        });
        if (res.headers.get('x-careeros-source') === 'local-db') {
          offlineCount += batch.hourSlots.length;
        }
        const data = (await res.json().catch(() => ({}))) as {
          createdCount?: number;
          skippedCount?: number;
        };
        if (res.ok) {
          createdTotal += data.createdCount || 0;
          skippedTotal += data.skippedCount || 0;
        } else {
          skippedTotal += batch.hourSlots.length;
        }
      }

      window.dispatchEvent(new CustomEvent('careeros-time-tracker-updated'));
      onApplied();
      setPreview(null);

      if (createdTotal > 0) {
        toast.success(
          `Applied "${preview.name}": logged ${createdTotal} hour(s)${skippedTotal > 0 ? `, skipped ${skippedTotal} full` : ''}${offlineCount > 0 ? ' (saved offline)' : ''}`,
        );
      } else {
        toast.info('All selected hour slots were already full.');
      }
    } catch {
      toast.error('Could not apply template — please try again.');
    } finally {
      setApplying(false);
    }
  };

  const handleCopyYesterday = async () => {
    setLoadingYesterday(true);
    try {
      const yDate = shiftIsoDate(date, -1);
      const res = await authFetch(`/api/v1/time-tracker/day?date=${encodeURIComponent(yDate)}`);
      if (!res.ok) {
        toast.error('Could not load yesterday’s entries.');
        return;
      }
      const data = (await res.json()) as { entries?: HourlyTimeEntry[] };
      const logged = (data.entries || []).filter((e) => e.entryStatus === 'logged');
      if (logged.length === 0) {
        toast.info(`No logged hours found on ${yDate} to copy.`);
        return;
      }
      const yBlocks = blocksFromLoggedDay(logged);
      openPreview({
        id: `yesterday-${yDate}`,
        name: `Yesterday (${yDate})`,
        subtitle: `Copies ${logged.length} logged activity block(s) from ${yDate}`,
        blocks: yBlocks,
        templateId: null,
      });
    } catch {
      toast.error('Failed to read yesterday’s schedule.');
    } finally {
      setLoadingYesterday(false);
    }
  };

  const handleSaveTodayAsTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveName.trim()) {
      toast.error('Enter a template name.');
      return;
    }
    const logged = entries.filter((x) => x.entryStatus === 'logged');
    if (logged.length === 0) {
      toast.info('Log at least one hour today before saving as a template.');
      return;
    }
    setSavingTpl(true);
    try {
      const blocks = blocksFromLoggedDay(logged);
      const res = await authFetch('/api/v1/time-tracker/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: saveName.trim(),
          description: saveDesc.trim() || `Saved from ${date}`,
          isDefault: saveDefault,
          blocks,
        }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(d.error || 'Could not save template.');
        return;
      }
      await loadTemplates();
      setSaveOpen(false);
      setSaveName('');
      setSaveDesc('');
      setSaveDefault(false);
      toast.success(`Saved reusable template "${saveName.trim()}"`);
    } finally {
      setSavingTpl(false);
    }
  };

  const handleToggleDefault = async (tpl: DayTemplate) => {
    try {
      const res = await authFetch(`/api/v1/time-tracker/templates/${encodeURIComponent(tpl.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isDefault: !tpl.isDefault }),
      });
      if (res.ok) {
        await loadTemplates();
        toast.success(!tpl.isDefault ? `"${tpl.name}" set as default template` : `Removed default from "${tpl.name}"`);
      }
    } catch {
      toast.error('Could not update template default.');
    }
  };

  const handleDeleteTemplate = async (tpl: DayTemplate) => {
    try {
      const res = await authFetch(`/api/v1/time-tracker/templates/${encodeURIComponent(tpl.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setSavedTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
        toast.success(`Deleted "${tpl.name}"`);
      }
    } catch {
      toast.error('Could not delete template.');
    }
  };

  return (
    <>
      <SurfaceCard className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span className="text-sm font-bold font-display">Quick Day Templates</span>
            <span className="text-xs text-[#58635A] dark:text-[#9AA39C] hidden sm:inline">
              Fill all open hours in one tap
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <SecondaryButton
              type="button"
              disabled={loadingYesterday}
              onClick={handleCopyYesterday}
              className="min-h-[34px] py-1 px-2.5 text-xs"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{loadingYesterday ? 'Loading…' : 'Copy Yesterday'}</span>
            </SecondaryButton>
            <SecondaryButton
              type="button"
              onClick={() => setSaveOpen(true)}
              className="min-h-[34px] py-1 px-2.5 text-xs"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>Save Today as Template</span>
            </SecondaryButton>
          </div>
        </div>

        {/* Built-in Day Templates Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {BUILT_IN_DAY_TEMPLATES.map((tpl) => {
            const blocks = buildPreset24hBlocks(tpl.key);
            const sum = summarizeTemplateBlocks(blocks);
            return (
              <button
                key={tpl.key}
                type="button"
                onClick={() =>
                  openPreview({
                    id: `preset-${tpl.key}`,
                    name: tpl.name,
                    subtitle: tpl.tagline,
                    blocks,
                    templateId: null,
                  })
                }
                className="group text-left rounded-xl border border-[#E2E7E1] dark:border-[#232924] bg-[#FAFBF9] dark:bg-[#0E110F] hover:border-[#6EA900] dark:hover:border-[#B9FF62]/70 p-3 transition cursor-pointer space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#101411] dark:text-[#F4F6F4] flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${tpl.accentClass}`} />
                    {tpl.name}
                  </span>
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-[#3E6E00] dark:text-[#B9FF62]">
                    {sum.learningHoursLabel} study
                  </span>
                </div>
                {/* 24-hour color preview bar */}
                <div className="h-1.5 rounded-full overflow-hidden flex bg-[#E8EDE7] dark:bg-[#1E241F]">
                  {blocks.map((b) => (
                    <div
                      key={b.hourSlot}
                      className={`h-full flex-1 ${planCategoryBarClass(b.category)}`}
                      title={`${formatHourSlot(b.hourSlot)}: ${b.category}`}
                    />
                  ))}
                </div>
                <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C] line-clamp-1">
                  {tpl.tagline}
                </div>
              </button>
            );
          })}
        </div>

        {/* User's Saved Custom Templates */}
        {savedTemplates.length > 0 && (
          <div className="pt-2 border-t border-[#EAEEE9] dark:border-[#202621] flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#58635A] dark:text-[#9AA39C] mr-1 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#4B8200] dark:text-[#B9FF62]" /> Saved:
            </span>
            {savedTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="inline-flex items-center rounded-lg border border-[#DCE1DB] dark:border-[#2A312C] bg-white dark:bg-[#141715] text-xs font-semibold hover:border-[#6EA900] transition"
              >
                <button
                  type="button"
                  onClick={() =>
                    openPreview({
                      id: tpl.id,
                      name: tpl.name,
                      subtitle: tpl.description || 'Custom saved 24-hour template',
                      blocks: tpl.blocks,
                      templateId: tpl.id,
                    })
                  }
                  className="px-2.5 py-1.5 cursor-pointer"
                >
                  {tpl.name}
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleDefault(tpl)}
                  aria-label={`Set ${tpl.name} as default`}
                  title={tpl.isDefault ? 'Default template' : 'Set as default'}
                  className={`p-1 cursor-pointer ${
                    tpl.isDefault
                      ? 'text-[#63B000] dark:text-[#B9FF62]'
                      : 'text-[#8E9890] hover:text-[#63B000]'
                  }`}
                >
                  <Star className={`w-3 h-3 ${tpl.isDefault ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteTemplate(tpl)}
                  aria-label={`Delete ${tpl.name}`}
                  className="pr-2 pl-1 py-1 text-[#8E9890] hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>

      {/* Preview & Apply Template Modal */}
      <Modal
        open={Boolean(preview)}
        onClose={() => !applying && setPreview(null)}
        title={preview ? `Apply "${preview.name}" to ${date}` : 'Apply Template'}
        subtitle={preview?.subtitle}
      >
        {preview && (
          <div className="space-y-4">
            {/* Hour range selector */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#58635A] dark:text-[#9AA39C]">
                Which hours to fill?
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Full 24h' },
                    { id: 'work', label: '09:00–21:00' },
                    { id: 'past', label: 'Up to current hour' },
                    { id: 'custom', label: 'Custom range' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => applyRangePreset(opt.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                      rangePreset === opt.id
                        ? 'bg-[#B9FF62] text-[#0B0D0C] border-[#6EA900]'
                        : 'border-[#DCE1DB] dark:border-[#2A312C] hover:border-[#6EA900]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {rangePreset === 'custom' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="text-xs space-y-1">
                    <span className="text-[#58635A] dark:text-[#9AA39C]">From hour (0–23)</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={rangeStart}
                      onChange={(e) => setRangeStart(Math.max(0, Math.min(23, Number(e.target.value) || 0)))}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-[#58635A] dark:text-[#9AA39C]">To hour (0–23)</span>
                    <input
                      type="number"
                      min={rangeStart}
                      max={23}
                      value={rangeEnd}
                      onChange={(e) => setRangeEnd(Math.max(rangeStart, Math.min(23, Number(e.target.value) || 23)))}
                      className={inputClass}
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Safeguard toggles */}
            <div className="space-y-2 rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyOpenSlots}
                  onChange={(e) => setOnlyOpenSlots(e.target.checked)}
                  className="accent-[#63B000]"
                />
                <span>Keep already-logged hours untouched (recommended)</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeNonLearning}
                  onChange={(e) => setIncludeNonLearning(e.target.checked)}
                  className="accent-[#63B000]"
                />
                <span>Include sleep, meals, work/college &amp; breaks (Others)</span>
              </label>
            </div>

            {/* Compact preview of blocks */}
            <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
              {preview.blocks
                .filter((b) => b.hourSlot >= rangeStart && b.hourSlot <= rangeEnd)
                .filter((b) => includeNonLearning || LEARNING_PLAN_CATEGORIES.has(b.category))
                .map((b) => {
                  const used = slotLoggedMinutes.get(b.hourSlot) || 0;
                  const skipped = (onlyOpenSlots && used > 0) || used >= 60;
                  return (
                    <div
                      key={b.hourSlot}
                      className={`flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg border ${
                        skipped
                          ? 'opacity-45 border-[#E2E7E1] dark:border-[#232924]'
                          : 'border-[#E2E7E1] dark:border-[#232924] bg-white dark:bg-[#141715]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${planCategoryBarClass(b.category)}`} />
                        <span className="font-mono font-semibold tabular-nums shrink-0">
                          {formatHourSlot(b.hourSlot)}
                        </span>
                        <span className="truncate">{b.title || b.category}</span>
                      </div>
                      <span className="font-mono text-[11px] text-[#58635A] dark:text-[#9AA39C] shrink-0">
                        {skipped ? 'kept' : `${b.plannedMinutes}m`}
                      </span>
                    </div>
                  );
                })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EAEEE9] dark:border-[#202621]">
              <SecondaryButton
                type="button"
                disabled={applying}
                onClick={() => void handleConfirmApply(true)}
                className="min-h-[40px] text-xs"
              >
                Save as Plan Only
              </SecondaryButton>
              <PrimaryButton
                type="button"
                disabled={applying || totalHoursToLog === 0}
                onClick={() => void handleConfirmApply(false)}
                className="min-h-[40px] text-xs"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{applying ? 'Applying…' : `Log ${totalHoursToLog} Hour(s)`}</span>
              </PrimaryButton>
            </div>
          </div>
        )}
      </Modal>

      {/* Save Today as Reusable Template Modal */}
      <Modal
        open={saveOpen}
        onClose={() => !savingTpl && setSaveOpen(false)}
        title="Save Today as Day Template"
        subtitle={`Turn your logged hours on ${date} into a reusable one-tap template`}
      >
        <form onSubmit={handleSaveTodayAsTemplate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Template Name</label>
            <input
              type="text"
              required
              maxLength={60}
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="e.g. My Weekday, Exam Sprint, Weekend"
              className={inputClass}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Description (optional)</label>
            <input
              type="text"
              maxLength={240}
              value={saveDesc}
              onChange={(e) => setSaveDesc(e.target.value)}
              placeholder="e.g. Morning DSA + 3h deep project work"
              className={inputClass}
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={saveDefault}
              onChange={(e) => setSaveDefault(e.target.checked)}
              className="accent-[#63B000]"
            />
            <span>Make this my default template for new days</span>
          </label>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setSaveOpen(false)}>
              Cancel
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={savingTpl}>
              {savingTpl ? 'Saving…' : 'Save Template'}
            </PrimaryButton>
          </div>
        </form>
      </Modal>
    </>
  );
}
