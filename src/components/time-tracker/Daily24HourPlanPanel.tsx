import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FolderKanban,
  Layers,
  MoonStar,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { formatHourSlot, formatMinutes, getIstNowParts, shiftIsoDate } from '../../lib/timeTrackerUtils.ts';
import { createTtMutationId, getCachedTimeTrackerDay, saveOfflineEntryLocally } from '../../lib/timeTrackerOffline.ts';
import type {
  ActivityCategory,
  DailyPlan24hRecord,
  DayPlanBlockItem,
  DayTemplate,
  TimeTrackerDayResponse,
} from '../../types/timeTracker.ts';
import { RealLiveMonitorBar } from './RealLiveMonitorBar.tsx';
import { Modal, PrimaryButton, SecondaryButton, SurfaceCard, inputClass } from '../ui/Primitives.tsx';

export type Plan24Category =
  | 'AI Engineering'
  | 'Full-Stack Development'
  | 'DSA'
  | 'Communication'
  | 'Work / College'
  | 'Sleep / Rest'
  | 'Meals / Health'
  | 'Break / Buffer'
  | 'Others';

export interface HourPlanBlock extends DayPlanBlockItem {
  category: Plan24Category;
}

const PLAN_CATEGORIES: Plan24Category[] = [
  'AI Engineering',
  'Full-Stack Development',
  'DSA',
  'Communication',
  'Work / College',
  'Sleep / Rest',
  'Meals / Health',
  'Break / Buffer',
  'Others',
];

const LEARNING_CATEGORIES = new Set<Plan24Category>([
  'AI Engineering',
  'Full-Stack Development',
  'DSA',
  'Communication',
]);

function mapToTrackerCategory(cat: Plan24Category): ActivityCategory {
  if (cat === 'AI Engineering') return 'AI Engineering';
  if (cat === 'Full-Stack Development') return 'Full-Stack Development';
  if (cat === 'DSA') return 'DSA';
  if (cat === 'Communication') return 'Communication';
  return 'Others';
}

export function buildPreset24hBlocks(preset: 'builder' | 'workday' | 'sprint' | 'blank'): HourPlanBlock[] {
  const make = (hourSlot: number, category: Plan24Category, title: string, plannedMinutes = 60): HourPlanBlock => ({
    hourSlot,
    title,
    category,
    plannedMinutes,
    done: false,
    loggedToTracker: false,
    linkedProjectId: null,
    linkedGoalId: null,
  });

  if (preset === 'blank') {
    return Array.from({ length: 24 }, (_, h) => make(h, h < 6 ? 'Sleep / Rest' : 'Others', '', 60));
  }

  if (preset === 'workday') {
    return Array.from({ length: 24 }, (_, h) => {
      if (h < 6 || h === 23) return make(h, 'Sleep / Rest', h === 23 ? 'Wind down & sleep' : 'Sleep');
      if (h === 6) return make(h, 'Meals / Health', 'Wake up, water & workout');
      if (h === 7) return make(h, 'DSA', 'Morning DSA problem (1–2 medium)');
      if (h === 8) return make(h, 'Meals / Health', 'Breakfast & commute prep');
      if (h >= 9 && h <= 12) return make(h, 'Work / College', 'Core work / college block');
      if (h === 13) return make(h, 'Meals / Health', 'Lunch & walk reset');
      if (h >= 14 && h <= 17) return make(h, 'Work / College', 'Afternoon work / delivery');
      if (h === 18) return make(h, 'Break / Buffer', 'Rest, snack & reset');
      if (h === 19) return make(h, 'AI Engineering', 'AI Engineer roadmap deep study');
      if (h === 20) return make(h, 'Full-Stack Development', 'Full-Stack build & hands-on coding');
      if (h === 21) return make(h, 'Meals / Health', 'Dinner & family time');
      return make(h, 'Communication', 'Speaking drill + daily review', 60);
    });
  }

  if (preset === 'sprint') {
    return Array.from({ length: 24 }, (_, h) => {
      if (h < 6 || h === 23) return make(h, 'Sleep / Rest', 'Sleep');
      if (h === 6) return make(h, 'Meals / Health', 'Morning exercise & hydration');
      if (h === 7) return make(h, 'Meals / Health', 'Breakfast & plan review');
      if (h >= 8 && h <= 10) return make(h, 'AI Engineering', 'Deep AI Engineer Master Curriculum sprint');
      if (h === 11) return make(h, 'DSA', 'Timed DSA problem solving');
      if (h === 12) return make(h, 'Break / Buffer', 'Reset & light walk');
      if (h === 13) return make(h, 'Meals / Health', 'Lunch & power nap', 60);
      if (h >= 14 && h <= 16) return make(h, 'Full-Stack Development', 'Ship real project milestone');
      if (h === 17) return make(h, 'Communication', 'Explain project / mock interview drill');
      if (h === 18) return make(h, 'Break / Buffer', 'Gym / evening walk');
      if (h === 19) return make(h, 'AI Engineering', 'Build AI/RAG/Agent experiment');
      if (h === 20) return make(h, 'Meals / Health', 'Dinner');
      if (h === 21) return make(h, 'DSA', 'Revision & weak-spot drill');
      return make(h, 'Others', 'Log progress, update tomorrow plan & sleep prep');
    });
  }

  // Default: AI + Full-Stack Builder Day
  return Array.from({ length: 24 }, (_, h) => {
    if (h < 6 || h === 23) return make(h, 'Sleep / Rest', h === 23 ? 'Sleep prep & rest' : 'Deep sleep');
    if (h === 6) return make(h, 'Meals / Health', 'Morning routine & movement');
    if (h === 7) return make(h, 'DSA', 'DSA pattern practice (C++)');
    if (h === 8) return make(h, 'Meals / Health', 'Breakfast & setup');
    if (h === 9 || h === 10) return make(h, 'AI Engineering', 'AI Engineer roadmap concepts + code');
    if (h === 11) return make(h, 'Break / Buffer', 'Short break & revision notes');
    if (h === 12) return make(h, 'Full-Stack Development', 'Full-Stack implementation block');
    if (h === 13) return make(h, 'Meals / Health', 'Lunch & recharge');
    if (h === 14 || h === 15) return make(h, 'Full-Stack Development', 'Project build & testing');
    if (h === 16) return make(h, 'AI Engineering', 'Hands-on AI/LLM mini-project');
    if (h === 17) return make(h, 'Break / Buffer', 'Walk / workout / snack');
    if (h === 18) return make(h, 'Communication', 'Speaking drill & tech explanation');
    if (h === 19) return make(h, 'DSA', 'Re-solve weak DSA problems');
    if (h === 20) return make(h, 'Meals / Health', 'Dinner & personal break');
    if (h === 21) return make(h, 'AI Engineering', 'Read paper / cheat-sheet revision');
    return make(h, 'Others', 'Daily review, checkboxes & tomorrow plan');
  });
}

function catBadgeClass(cat: Plan24Category): string {
  switch (cat) {
    case 'AI Engineering':
      return 'bg-[#B9FF62]/18 text-[#2F5700] dark:text-[#B9FF62] border-[#6EA900]/40';
    case 'Full-Stack Development':
      return 'bg-[#3B82F6]/15 text-[#1D4ED8] dark:text-[#93C5FD] border-[#3B82F6]/35';
    case 'DSA':
      return 'bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FCD34D] border-[#F59E0B]/35';
    case 'Communication':
      return 'bg-[#F472B6]/15 text-[#BE185D] dark:text-[#F9A8D4] border-[#F472B6]/35';
    case 'Sleep / Rest':
      return 'bg-[#6366F1]/12 text-[#4338CA] dark:text-[#A5B4FC] border-[#6366F1]/30';
    case 'Meals / Health':
      return 'bg-[#10B981]/12 text-[#047857] dark:text-[#6EE7B7] border-[#10B981]/30';
    default:
      return 'bg-[#EEF2ED] dark:bg-[#1C211D] text-[#556157] dark:text-[#9AA39C] border-[#DCE1DB] dark:border-[#2A312C]';
  }
}

export function Daily24HourPlanPanel({
  onLoggedEntry,
  onOpenWrapUp,
}: {
  onLoggedEntry?: () => void;
  onOpenWrapUp?: (date: string) => void;
}) {
  const { user } = useAuth();
  const userId = user?.uid || 'local';
  const { toast } = useToast();
  const nowIst = getIstNowParts();
  const [date, setDate] = useState(nowIst.date);
  const [blocks, setBlocks] = useState<HourPlanBlock[]>([]);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [activeTemplateName, setActiveTemplateName] = useState<string>('');
  const [savedTemplates, setSavedTemplates] = useState<DayTemplate[]>([]);
  const [filterMode, setFilterMode] = useState<'all' | 'learning' | 'pending'>('all');
  const [loggingHour, setLoggingHour] = useState<number | null>(null);
  const [bulkLogging, setBulkLogging] = useState(false);
  const [trackerDay, setTrackerDay] = useState<TimeTrackerDayResponse | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'offline'>('idle');

  // Save as Template modal
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplDefault, setTplDefault] = useState(false);
  const [tplSaving, setTplSaving] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const loadedDateRef = useRef<string>('');
  const storageKey = `careeros_24h_plan_${userId}_${date}`;

  const projects = trackerDay?.projects || [];

  const loadTemplates = useCallback(async () => {
    try {
      const res = await authFetch('/api/v1/time-tracker/templates');
      if (!res.ok || res.headers.get('x-careeros-source') === 'local-db') return;
      const data = (await res.json()) as { items?: DayTemplate[] };
      setSavedTemplates(Array.isArray(data.items) ? data.items : []);
    } catch {
      // Keep existing list when offline
    }
  }, []);

  const persistToDatabase = useCallback(
    async (
      targetDate: string,
      nextBlocks: HourPlanBlock[],
      templateId: string | null,
      templateName: string,
    ) => {
      try {
        setSaveState('saving');
        const res = await authFetch(`/api/v1/time-tracker/plan-24h/${encodeURIComponent(targetDate)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            templateId,
            templateName,
            blocks: nextBlocks,
            notes: '',
          }),
        });
        if (!res.ok || res.headers.get('x-careeros-source') === 'local-db') {
          setSaveState('offline');
          return;
        }
        setSaveState('saved');
      } catch {
        setSaveState('offline');
      }
    },
    [],
  );

  const scheduleDbSave = useCallback(
    (nextBlocks: HourPlanBlock[], templateId: string | null, templateName: string) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(nextBlocks));
      } catch {
        // ignore storage quota
      }
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        void persistToDatabase(date, nextBlocks, templateId, templateName);
      }, 650);
    },
    [date, persistToDatabase, storageKey],
  );

  const syncWithTrackerDb = useCallback(async () => {
    try {
      const res = await authFetch(`/api/v1/time-tracker/day?date=${encodeURIComponent(date)}`);
      if (!res.ok || res.headers.get('x-careeros-source') === 'local-db') return;
      const data = (await res.json()) as TimeTrackerDayResponse;
      setTrackerDay(data);
      const loggedSet = new Set(
        (data.slots || []).filter((s) => s.loggedMinutes > 0).map((s) => s.hourSlot),
      );
      setBlocks((prev) => {
        if (prev.length !== 24) return prev;
        let changed = false;
        const next = prev.map((b) => {
          const isLogged = loggedSet.has(b.hourSlot);
          if (b.loggedToTracker !== isLogged) {
            changed = true;
            return { ...b, loggedToTracker: isLogged, done: b.done || isLogged };
          }
          return b;
        });
        if (changed) {
          try {
            localStorage.setItem(storageKey, JSON.stringify(next));
          } catch {
            // ignore
          }
        }
        return changed ? next : prev;
      });
    } catch {
      // Keep current view offline
    }
  }, [date, storageKey]);

  // Load templates once
  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  // Load 24-hour plan for selected date from PostgreSQL (fallback to localStorage cache or default template)
  useEffect(() => {
    let cancelled = false;
    loadedDateRef.current = date;

    const loadPlan = async () => {
      // Instant local cache display while fetching from DB
      let localFallback: HourPlanBlock[] | null = null;
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as HourPlanBlock[];
          if (Array.isArray(parsed) && parsed.length === 24) {
            localFallback = parsed;
            if (!cancelled) setBlocks(parsed);
          }
        }
      } catch {
        // ignore
      }

      try {
        const res = await authFetch(`/api/v1/time-tracker/plan-24h?date=${encodeURIComponent(date)}`);
        if (!cancelled && res.ok && res.headers.get('x-careeros-source') !== 'local-db') {
          const data = (await res.json()) as { plan: DailyPlan24hRecord | null };
          if (data.plan && Array.isArray(data.plan.blocks) && data.plan.blocks.length === 24) {
            setBlocks(data.plan.blocks as HourPlanBlock[]);
            setActiveTemplateId(data.plan.templateId);
            setActiveTemplateName(data.plan.templateName || '');
            setSaveState('saved');
            try {
              localStorage.setItem(storageKey, JSON.stringify(data.plan.blocks));
            } catch {
              // ignore
            }
            return;
          }
          // No DB plan yet for this date — use local cache or default template
          if (!localFallback) {
            const defaultTpl = savedTemplates.find((t) => t.isDefault);
            if (defaultTpl && defaultTpl.blocks.length === 24) {
              setBlocks(defaultTpl.blocks.map((b) => ({ ...b, done: false, loggedToTracker: false })) as HourPlanBlock[]);
              setActiveTemplateId(defaultTpl.id);
              setActiveTemplateName(defaultTpl.name);
            } else {
              setBlocks(buildPreset24hBlocks('builder'));
              setActiveTemplateId(null);
              setActiveTemplateName('AI + FS Builder');
            }
          }
          setSaveState('idle');
          return;
        }
      } catch {
        if (!cancelled) setSaveState('offline');
      }

      if (!cancelled && !localFallback) {
        setBlocks(buildPreset24hBlocks('builder'));
        setActiveTemplateId(null);
        setActiveTemplateName('AI + FS Builder');
      }
    };

    void loadPlan();
    return () => {
      cancelled = true;
    };
    // Intentionally omit savedTemplates so renaming/adding templates doesn't clobber active edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, storageKey]);

  useEffect(() => {
    void syncWithTrackerDb();
    const handler = () => void syncWithTrackerDb();
    window.addEventListener('careeros-time-tracker-updated', handler);
    return () => window.removeEventListener('careeros-time-tracker-updated', handler);
  }, [syncWithTrackerDb]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const persistBlocks = (next: HourPlanBlock[], tplId = activeTemplateId, tplNameVal = activeTemplateName) => {
    setBlocks(next);
    scheduleDbSave(next, tplId, tplNameVal);
  };

  const applyPreset = (preset: 'builder' | 'workday' | 'sprint' | 'blank') => {
    const labelMap: Record<typeof preset, string> = {
      builder: 'AI + FS Builder',
      workday: 'Workday + Study',
      sprint: 'Deep Sprint',
      blank: 'Blank',
    };
    const next = buildPreset24hBlocks(preset);
    setActiveTemplateId(null);
    setActiveTemplateName(labelMap[preset]);
    setBlocks(next);
    void persistToDatabase(date, next, null, labelMap[preset]);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
    toast.success(`Applied "${labelMap[preset]}" template & saved`);
  };

  const applySavedTemplate = (tpl: DayTemplate) => {
    if (!Array.isArray(tpl.blocks) || tpl.blocks.length !== 24) return;
    const next = tpl.blocks.map((b) => ({
      ...b,
      done: false,
      loggedToTracker: false,
    })) as HourPlanBlock[];
    setActiveTemplateId(tpl.id);
    setActiveTemplateName(tpl.name);
    setBlocks(next);
    void persistToDatabase(date, next, tpl.id, tpl.name);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
    toast.success(`Applied saved template "${tpl.name}"`);
  };

  const handleSaveNewTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim()) {
      toast.error('Please enter a template name (e.g. Weekday, Sprint, Weekend).');
      return;
    }
    setTplSaving(true);
    try {
      const res = await authFetch('/api/v1/time-tracker/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: tplName.trim(),
          description: tplDesc.trim(),
          isDefault: tplDefault,
          blocks: blocks.map((b) => ({ ...b, done: false, loggedToTracker: false })),
        }),
      });
      if (!res.ok || res.headers.get('x-careeros-source') === 'local-db') {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(d.error || 'Could not save template while offline.');
        return;
      }
      const created = (await res.json()) as { id: string; template: DayTemplate };
      setActiveTemplateId(created.id);
      setActiveTemplateName(created.template.name);
      await loadTemplates();
      setTplModalOpen(false);
      setTplName('');
      setTplDesc('');
      setTplDefault(false);
      toast.success(`Saved reusable template "${created.template.name}"`);
    } catch {
      toast.error('Could not save template — check your connection.');
    } finally {
      setTplSaving(false);
    }
  };

  const handleDeleteTemplate = async (tpl: DayTemplate) => {
    try {
      const res = await authFetch(`/api/v1/time-tracker/templates/${tpl.id}`, { method: 'DELETE' });
      if (!res.ok) {
        toast.error('Could not delete template.');
        return;
      }
      setSavedTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
      if (activeTemplateId === tpl.id) {
        setActiveTemplateId(null);
      }
      toast.success(`Deleted template "${tpl.name}"`);
    } catch {
      toast.error('Failed to delete template.');
    }
  };

  const updateBlock = (hourSlot: number, patch: Partial<HourPlanBlock>) => {
    const next = blocks.map((b) => (b.hourSlot === hourSlot ? { ...b, ...patch } : b));
    persistBlocks(next);
  };

  const copyBlockToNext = (source: HourPlanBlock) => {
    if (source.hourSlot >= 23) return;
    const targetHour = source.hourSlot + 1;
    updateBlock(targetHour, {
      category: source.category,
      title: source.title,
      plannedMinutes: source.plannedMinutes,
      linkedProjectId: source.linkedProjectId ?? null,
    });
    toast.success(`Copied ${formatHourSlot(source.hourSlot)} → ${formatHourSlot(targetHour)}`);
  };

  const handleLogAllChecked = async () => {
    const targets = blocks.filter((b) => b.done && !b.loggedToTracker);
    if (targets.length === 0) {
      toast.info('Check off one or more unlogged hours first.');
      return;
    }
    setBulkLogging(true);
    let logged = 0;
    let queued = 0;
    let failed = 0;
    const nextBlocks = [...blocks];
    let baseDay = trackerDay || (await getCachedTimeTrackerDay(user?.uid || null, date));

    try {
      for (const block of targets) {
        const startTime = `${String(block.hourSlot).padStart(2, '0')}:00`;
        const endTime = `${String((block.hourSlot + 1) % 24).padStart(2, '0')}:00`;
        const mutId = createTtMutationId('plan24-bulk');
        const payload = {
          entryDate: date,
          hourSlot: block.hourSlot,
          category: mapToTrackerCategory(block.category),
          activityName: block.title.trim() || block.category,
          description: `Logged from 24-hour plan (${block.category})`,
          durationMinutes: Math.max(5, Math.min(60, block.plannedMinutes || 60)),
          startTime,
          endTime,
          linkedProjectId: block.linkedProjectId ?? null,
          clientMutationId: mutId,
        };
        try {
          const res = await authFetch('/api/v1/time-tracker/entries', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (res.headers.get('x-careeros-source') === 'local-db') {
            baseDay = await saveOfflineEntryLocally({
              userId: user?.uid || null,
              base: baseDay,
              ...payload,
              linkedConceptId: null,
            });
            queued++;
            continue;
          }
          const data = (await res.json().catch(() => ({}))) as { id?: string; entry?: { id?: string } };
          if (res.ok && (data.id || data.entry?.id)) {
            const idx = nextBlocks.findIndex((b) => b.hourSlot === block.hourSlot);
            if (idx >= 0) nextBlocks[idx] = { ...nextBlocks[idx], loggedToTracker: true };
            logged++;
          } else {
            failed++;
          }
        } catch {
          baseDay = await saveOfflineEntryLocally({
            userId: user?.uid || null,
            base: baseDay,
            ...payload,
            linkedConceptId: null,
          });
          queued++;
        }
      }
      persistBlocks(nextBlocks);
      if (logged > 0) {
        window.dispatchEvent(new Event('careeros-time-tracker-updated'));
        onLoggedEntry?.();
      }
      if (logged > 0) toast.success(`Logged ${logged} checked hour(s) to database${failed > 0 ? ` (${failed} full/skipped)` : ''}`);
      else if (queued > 0) toast.info(`Queued ${queued} hour(s) offline — will sync to database when online`);
      else toast.error('Could not log checked hours — some slots may already be full.');
    } finally {
      setBulkLogging(false);
    }
  };

  const handleLogToTimeTracker = async (block: HourPlanBlock) => {
    setLoggingHour(block.hourSlot);
    const startTime = `${String(block.hourSlot).padStart(2, '0')}:00`;
    const endTime = `${String((block.hourSlot + 1) % 24).padStart(2, '0')}:00`;
    const mutId = createTtMutationId('plan24');
    const payload = {
      entryDate: date,
      hourSlot: block.hourSlot,
      category: mapToTrackerCategory(block.category),
      activityName: block.title.trim() || block.category,
      description: `Logged from 24-hour plan (${block.category})`,
      durationMinutes: Math.max(5, Math.min(60, block.plannedMinutes || 60)),
      startTime,
      endTime,
      linkedProjectId: block.linkedProjectId ?? null,
      clientMutationId: mutId,
    };

    try {
      const res = await authFetch('/api/v1/time-tracker/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.headers.get('x-careeros-source') === 'local-db') {
        const base = trackerDay || (await getCachedTimeTrackerDay(user?.uid || null, date));
        const nextDay = await saveOfflineEntryLocally({
          userId: user?.uid || null,
          base,
          ...payload,
          linkedConceptId: null,
        });
        setTrackerDay(nextDay);
        updateBlock(block.hourSlot, { done: true });
        toast.info(`Queued ${formatHourSlot(block.hourSlot)} offline — will sync to database when online.`);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { id?: string; entry?: { id?: string }; error?: string };
      if (!res.ok) {
        toast.error(data.error || `Could not log ${formatHourSlot(block.hourSlot)} — slot may be full.`);
        return;
      }
      if (!(data.id || data.entry?.id)) {
        toast.error('Server did not return a confirmed database record ID.');
        return;
      }
      updateBlock(block.hourSlot, { done: true, loggedToTracker: true });
      window.dispatchEvent(new Event('careeros-time-tracker-updated'));
      onLoggedEntry?.();
      toast.success(`Saved ${formatHourSlot(block.hourSlot)} to 24h tracker database.`);
    } catch {
      const base = trackerDay || (await getCachedTimeTrackerDay(user?.uid || null, date));
      const nextDay = await saveOfflineEntryLocally({
        userId: user?.uid || null,
        base,
        ...payload,
        linkedConceptId: null,
      });
      setTrackerDay(nextDay);
      updateBlock(block.hourSlot, { done: true });
      toast.info(`Queued ${formatHourSlot(block.hourSlot)} offline — will sync when online.`);
    } finally {
      setLoggingHour(null);
    }
  };

  const stats = useMemo(() => {
    const plannedTotal = blocks.reduce((s, b) => s + (b.plannedMinutes || 0), 0);
    const doneTotal = blocks.filter((b) => b.done).reduce((s, b) => s + (b.plannedMinutes || 0), 0);
    const learningPlanned = blocks
      .filter((b) => LEARNING_CATEGORIES.has(b.category))
      .reduce((s, b) => s + (b.plannedMinutes || 0), 0);
    const learningDone = blocks
      .filter((b) => LEARNING_CATEGORIES.has(b.category) && b.done)
      .reduce((s, b) => s + (b.plannedMinutes || 0), 0);
    const sleepPlanned = blocks
      .filter((b) => b.category === 'Sleep / Rest')
      .reduce((s, b) => s + (b.plannedMinutes || 0), 0);
    const doneCount = blocks.filter((b) => b.done).length;
    return {
      plannedTotal,
      doneTotal,
      learningPlanned,
      learningDone,
      sleepPlanned,
      doneCount,
      pct: plannedTotal > 0 ? Math.round((doneTotal / plannedTotal) * 100) : 0,
    };
  }, [blocks]);

  const currentIst = getIstNowParts();
  const isToday = date === currentIst.date;
  const currentBlock = blocks.find((b) => b.hourSlot === currentIst.hour) || null;
  const weekly = trackerDay?.weeklySummary;

  const visibleBlocks = blocks.filter((b) => {
    if (filterMode === 'learning') return LEARNING_CATEGORIES.has(b.category);
    if (filterMode === 'pending') return !b.done;
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Live Real Monitoring Bar */}
      <RealLiveMonitorBar
        currentPlanBlock={currentBlock}
        todayLoggedMinutes={stats.doneTotal}
        todayPlannedMinutes={stats.plannedTotal}
        onSyncComplete={onLoggedEntry}
      />

      {/* Date Switcher + Saved Day Templates */}
      <SurfaceCard className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton
              type="button"
              className="min-w-[40px] min-h-[40px] px-2.5"
              onClick={() => setDate(shiftIsoDate(date, -1))}
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </SecondaryButton>
            <input
              type="date"
              className={`${inputClass} w-auto`}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <SecondaryButton
              type="button"
              className="min-w-[40px] min-h-[40px] px-2.5"
              onClick={() => setDate(shiftIsoDate(date, 1))}
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </SecondaryButton>
            {!isToday && (
              <SecondaryButton type="button" className="min-h-[40px] text-xs" onClick={() => setDate(currentIst.date)}>
                Today
              </SecondaryButton>
            )}
            <span className="text-[11px] font-semibold text-[#58635A] dark:text-[#9AA39C] ml-1">
              {saveState === 'saving'
                ? 'Saving plan…'
                : saveState === 'saved'
                  ? 'Synced to database'
                  : saveState === 'offline'
                    ? 'Saved locally (offline)'
                    : activeTemplateName
                      ? `Template: ${activeTemplateName}`
                      : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton
              type="button"
              onClick={() => {
                setTplName(activeTemplateName && activeTemplateName !== 'Blank' ? activeTemplateName : '');
                setTplModalOpen(true);
              }}
              className="min-h-[38px] py-1.5 px-3 text-xs"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
              Save as Template
            </SecondaryButton>
            <SecondaryButton
              type="button"
              onClick={() => void persistToDatabase(date, blocks, activeTemplateId, activeTemplateName)}
              className="min-h-[38px] py-1.5 px-3 text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              Save Plan
            </SecondaryButton>
            {onOpenWrapUp && (
              <PrimaryButton
                type="button"
                onClick={() => onOpenWrapUp(date)}
                className="min-h-[38px] py-1.5 px-3 text-xs"
              >
                <MoonStar className="w-3.5 h-3.5" />
                5-Min Wrap-Up
              </PrimaryButton>
            )}
          </div>
        </div>

        {/* Saved Templates Row */}
        <div className="space-y-2 pt-1 border-t border-[#E6EBE5] dark:border-[#202621]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-[#58635A] dark:text-[#9AA39C] mr-1 inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" /> Your Templates:
            </span>
            {savedTemplates.length === 0 ? (
              <span className="text-xs text-[#6B766D] dark:text-[#8E9890]">
                No custom templates yet — pick a starter below and click “Save as Template”.
              </span>
            ) : (
              savedTemplates.map((tpl) => {
                const active = activeTemplateId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className={`inline-flex items-center rounded-lg border text-xs font-semibold transition ${
                      active
                        ? 'border-[#6EA900] bg-[#B9FF62]/18 text-[#2F5700] dark:text-[#B9FF62]'
                        : 'border-[#DCE1DB] dark:border-[#2A312C] hover:border-[#6EA900]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => applySavedTemplate(tpl)}
                      className="px-2.5 py-1.5 cursor-pointer"
                      title={tpl.description || `Apply ${tpl.name}`}
                    >
                      {tpl.name}
                      {tpl.isDefault ? ' ★' : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTemplate(tpl)}
                      aria-label={`Delete template ${tpl.name}`}
                      className="pr-2 py-1.5 text-[#6B766D] hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#6B766D] dark:text-[#8E9890] mr-1">
              Starters:
            </span>
            <button
              type="button"
              onClick={() => applyPreset('builder')}
              className="px-2.5 py-1 rounded-lg border border-[#E2E7E1] dark:border-[#232924] text-xs font-semibold hover:border-[#6EA900] cursor-pointer"
            >
              AI + FS Builder
            </button>
            <button
              type="button"
              onClick={() => applyPreset('workday')}
              className="px-2.5 py-1 rounded-lg border border-[#E2E7E1] dark:border-[#232924] text-xs font-semibold hover:border-[#6EA900] cursor-pointer"
            >
              Workday + Study
            </button>
            <button
              type="button"
              onClick={() => applyPreset('sprint')}
              className="px-2.5 py-1 rounded-lg border border-[#E2E7E1] dark:border-[#232924] text-xs font-semibold hover:border-[#6EA900] cursor-pointer"
            >
              Deep Sprint
            </button>
            <button
              type="button"
              onClick={() => applyPreset('blank')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E2E7E1] dark:border-[#232924] text-xs text-[#58635A] hover:text-red-500 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
        </div>

        {/* 24-Hour KPI Summary */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
              Day Completion
            </div>
            <div className="text-xl font-bold tabular-nums mt-0.5 text-[#3E6E00] dark:text-[#B9FF62]">
              {stats.doneCount}/24 hrs ({stats.pct}%)
            </div>
            <div className="h-1.5 rounded-full bg-[#E2E7E1] dark:bg-[#232924] overflow-hidden mt-1.5">
              <div
                className="h-full rounded-full bg-[#63B000] dark:bg-[#B9FF62] transition-all duration-300"
                style={{ width: `${stats.pct}%` }}
              />
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
              Deep Study Plan
            </div>
            <div className="text-xl font-bold tabular-nums mt-0.5">
              {formatMinutes(stats.learningDone)} / {formatMinutes(stats.learningPlanned)}
            </div>
            <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C]">
              AI · Full-Stack · DSA · Comm
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
              Weekly Goal Payoff
            </div>
            <div className="text-xl font-bold tabular-nums mt-0.5">
              {weekly
                ? `${(weekly.loggedLearningMinutes / 60).toFixed(1)} / ${weekly.targetHours}h`
                : formatMinutes(stats.sleepPlanned)}
            </div>
            <div className="text-[11px] text-[#58635A] dark:text-[#9AA39C]">
              {weekly ? `${weekly.completionPct}% of weekly target` : 'Target: 7h–8h nightly sleep'}
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#58635A] dark:text-[#9AA39C]">
              Filter View
            </div>
            <div className="flex items-center gap-1 mt-1">
              {(['all', 'learning', 'pending'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFilterMode(m)}
                  className={`px-2 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                    filterMode === m
                      ? 'bg-[#B9FF62] text-[#0B0D0C]'
                      : 'text-[#556157] dark:text-[#9AA39C] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      </SurfaceCard>

      {/* Interactive 24-Hour Hour-by-Hour Rows */}
      <SurfaceCard className="p-4 sm:p-5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          <div className="flex items-center gap-2 text-base font-bold font-display">
            <CalendarClock className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Interactive 24-Hour Plan (00:00 – 23:59 IST)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#58635A] dark:text-[#9AA39C]">
              Edit inline, link a project, copy ↓ to next hour, or log checked hours.
            </span>
            <SecondaryButton
              type="button"
              disabled={bulkLogging}
              onClick={handleLogAllChecked}
              className="min-h-[34px] py-1 px-3 text-xs"
            >
              <Layers className="w-3.5 h-3.5" />
              {bulkLogging ? 'Logging…' : 'Log Checked Hours'}
            </SecondaryButton>
          </div>
        </div>

        <div className="space-y-2">
          {visibleBlocks.map((block) => {
            const isNow = isToday && block.hourSlot === currentIst.hour;
            const showProjectPicker = LEARNING_CATEGORIES.has(block.category) && projects.length > 0;
            return (
              <div
                key={block.hourSlot}
                className={`rounded-xl border p-3 transition flex flex-col lg:flex-row lg:items-center gap-2.5 ${
                  isNow
                    ? 'border-[#6EA900] bg-[#B9FF62]/10'
                    : block.done
                      ? 'border-[#6EA900]/35 bg-[#F4FAF0]/70 dark:bg-[#111711]/70'
                      : 'border-[#E2E7E1] dark:border-[#232924] bg-[#FAFBF9] dark:bg-[#0E110F]'
                }`}
              >
                <div className="flex items-center gap-2.5 lg:w-44 shrink-0">
                  <button
                    type="button"
                    aria-label={`Toggle hour ${block.hourSlot} complete`}
                    onClick={() => updateBlock(block.hourSlot, { done: !block.done })}
                    className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition cursor-pointer ${
                      block.done
                        ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                        : 'border-[#C9D2C8] dark:border-[#3A433C] hover:border-[#6EA900]'
                    }`}
                  >
                    {block.done && <Check className="w-4 h-4" />}
                  </button>
                  <div className="flex items-center gap-1.5 font-mono text-xs sm:text-sm font-bold tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[#58635A] dark:text-[#9AA39C]" />
                    <span>{formatHourSlot(block.hourSlot)}</span>
                    {isNow && (
                      <span className="px-1.5 py-0.5 rounded bg-[#B9FF62] text-[#0B0D0C] text-[10px] font-sans font-bold">
                        NOW
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <select
                    aria-label={`Category for hour ${block.hourSlot}`}
                    value={block.category}
                    onChange={(e) =>
                      updateBlock(block.hourSlot, { category: e.target.value as Plan24Category })
                    }
                    className={`sm:col-span-3 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${catBadgeClass(
                      block.category,
                    )}`}
                  >
                    {PLAN_CATEGORIES.map((c) => (
                      <option key={c} value={c} className="bg-white dark:bg-[#141715] text-[#101411] dark:text-[#F4F6F4]">
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={block.title}
                    onChange={(e) => updateBlock(block.hourSlot, { title: e.target.value })}
                    placeholder="Planned task or focus block…"
                    className={`${showProjectPicker ? 'sm:col-span-4' : 'sm:col-span-7'} ${inputClass} min-h-[36px] py-1.5 text-xs sm:text-sm ${
                      block.done ? 'line-through opacity-75' : ''
                    }`}
                  />
                  {showProjectPicker && (
                    <div className="sm:col-span-3 flex items-center gap-1">
                      <FolderKanban className="w-3.5 h-3.5 text-[#58635A] shrink-0" />
                      <select
                        aria-label={`Link project for hour ${block.hourSlot}`}
                        value={block.linkedProjectId || ''}
                        onChange={(e) =>
                          updateBlock(block.hourSlot, { linkedProjectId: e.target.value || null })
                        }
                        className={`${inputClass} min-h-[36px] py-1 text-xs`}
                      >
                        <option value="">No project</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <input
                    type="number"
                    min={5}
                    max={60}
                    aria-label={`Planned minutes for hour ${block.hourSlot}`}
                    value={block.plannedMinutes}
                    onChange={(e) =>
                      updateBlock(block.hourSlot, {
                        plannedMinutes: Math.max(5, Math.min(60, Number(e.target.value) || 60)),
                      })
                    }
                    className={`sm:col-span-2 ${inputClass} min-h-[36px] py-1.5 text-xs tabular-nums text-center`}
                  />
                </div>

                <div className="flex items-center justify-end gap-1.5 shrink-0">
                  {block.hourSlot < 23 && (
                    <button
                      type="button"
                      onClick={() => copyBlockToNext(block)}
                      title="Copy this hour down to the next hour"
                      aria-label={`Copy hour ${block.hourSlot} to next hour`}
                      className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] px-2 rounded-lg border border-[#DCE1DB] dark:border-[#2A312C] hover:border-[#6EA900] text-[#58635A] dark:text-[#9AA39C] hover:text-[#3E6E00] dark:hover:text-[#B9FF62] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={loggingHour === block.hourSlot}
                    onClick={() => handleLogToTimeTracker(block)}
                    className={`inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                      block.loggedToTracker
                        ? 'border-[#6EA900]/45 bg-[#B9FF62]/15 text-[#2F5700] dark:text-[#B9FF62]'
                        : 'border-[#DCE1DB] dark:border-[#2A312C] hover:border-[#6EA900] text-[#3F4A41] dark:text-[#C5CFC7]'
                    }`}
                  >
                    {block.loggedToTracker ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Logged
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" /> Log Hour
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </SurfaceCard>

      {/* Save as Reusable Day Template Modal */}
      <Modal
        open={tplModalOpen}
        onClose={() => !tplSaving && setTplModalOpen(false)}
        title="Save 24-Hour Schedule as Template"
      >
        <form onSubmit={handleSaveNewTemplate} className="space-y-4">
          <p className="text-xs text-[#58635A] dark:text-[#9AA39C]">
            Save all 24 hours (including linked projects) so you can apply this exact routine to any future day in one tap.
          </p>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Template Name</label>
            <input
              type="text"
              required
              maxLength={60}
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="e.g. Weekday, Sprint, Weekend"
              className={inputClass}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Short Note (optional)</label>
            <input
              type="text"
              maxLength={240}
              value={tplDesc}
              onChange={(e) => setTplDesc(e.target.value)}
              placeholder="e.g. Morning DSA + 3h deep project build"
              className={inputClass}
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={tplDefault}
              onChange={(e) => setTplDefault(e.target.checked)}
              className="rounded border-[#C9D2C8]"
            />
            <span>Use as my default template for blank days</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <SecondaryButton type="button" disabled={tplSaving} onClick={() => setTplModalOpen(false)}>
              Cancel
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={tplSaving}>
              {tplSaving ? 'Saving…' : 'Save Template'}
            </PrimaryButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
