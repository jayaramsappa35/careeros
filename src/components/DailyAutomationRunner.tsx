import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlarmClock, MoonStar, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { getIstNowParts } from '../lib/timeTrackerUtils.ts';
import { showReminderNotification } from '../lib/notifications.ts';
import type { DailyPlan24hRecord, DayTemplate } from '../types/timeTracker.ts';
import {
  DAILY_AUTOMATIONS_EVENT,
  isBedtimeReminderDue,
  loadDailyAutomationSettings,
  pickMorningPlanTemplate,
  saveDailyAutomationSettings,
  shouldAutoApplyMorningPlan,
  type DailyAutomationSettings,
} from '../lib/dailyAutomations.ts';

/**
 * Runs silently inside Layout to handle:
 * 1) Auto-applying the user's default day template each morning (if today has no plan yet).
 * 2) Triggering a smart end-of-day wrap-up reminder before bedtime (banner + notification).
 */
export function DailyAutomationRunner() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const userId = user?.uid || null;

  const [settings, setSettings] = useState<DailyAutomationSettings>(() =>
    loadDailyAutomationSettings(userId),
  );
  const [bedtimeDue, setBedtimeDue] = useState(false);
  const [openHoursLeft, setOpenHoursLeft] = useState<number>(0);
  const notifiedDateRef = useRef<string>('');
  const applyingRef = useRef(false);

  useEffect(() => {
    setSettings(loadDailyAutomationSettings(userId));
    const onUpdated = () => setSettings(loadDailyAutomationSettings(userId));
    window.addEventListener(DAILY_AUTOMATIONS_EVENT, onUpdated);
    return () => window.removeEventListener(DAILY_AUTOMATIONS_EVENT, onUpdated);
  }, [userId]);

  const checkMorningAutoApply = useCallback(async () => {
    if (!userId || applyingRef.current) return;
    const current = loadDailyAutomationSettings(userId);
    const today = getIstNowParts().date;
    if (!current.autoApplyMorningPlan || current.lastAutoAppliedDate === today) return;

    applyingRef.current = true;
    try {
      const planRes = await authFetch(`/api/v1/time-tracker/plan-24h?date=${encodeURIComponent(today)}`);
      if (!planRes.ok) return;
      const planJson = (await planRes.json()) as { plan?: DailyPlan24hRecord | null };
      const existingBlocks = Array.isArray(planJson.plan?.blocks) ? planJson.plan!.blocks : [];
      const meaningfulCount = existingBlocks.filter((b) => (b.title || '').trim().length > 0).length;

      if (
        !shouldAutoApplyMorningPlan({
          settings: current,
          todayDate: today,
          hasExistingPlan: Boolean(planJson.plan && meaningfulCount > 0),
          existingPlannedCount: meaningfulCount,
        })
      ) {
        if (meaningfulCount > 0) {
          saveDailyAutomationSettings(userId, { lastAutoAppliedDate: today });
        }
        return;
      }

      const tplRes = await authFetch('/api/v1/time-tracker/templates');
      const tplJson = tplRes.ok ? ((await tplRes.json()) as { items?: DayTemplate[] }) : { items: [] };
      const templates = Array.isArray(tplJson.items) ? tplJson.items : [];
      const chosen = pickMorningPlanTemplate({
        templates,
        fallbackPresetKey: current.fallbackPresetKey,
      });

      const putRes = await authFetch(`/api/v1/time-tracker/plan-24h/${encodeURIComponent(today)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planDate: today,
          templateId: chosen.templateId,
          templateName: chosen.name,
          blocks: chosen.blocks,
          notes: `Auto-applied from ${chosen.name} morning template`,
        }),
      });

      if (putRes.ok) {
        saveDailyAutomationSettings(userId, { lastAutoAppliedDate: today });
        window.dispatchEvent(new Event('careeros-time-tracker-updated'));
        toast.info(`Morning plan ready — auto-applied "${chosen.name}" for today.`);
      }
    } catch {
      // silent non-blocking check
    } finally {
      applyingRef.current = false;
    }
  }, [userId, toast]);

  const checkBedtimeReminder = useCallback(async () => {
    if (!userId) {
      setBedtimeDue(false);
      return;
    }
    const current = loadDailyAutomationSettings(userId);
    const today = getIstNowParts().date;
    if (!current.bedtimeReminderEnabled || current.lastBedtimeDismissedDate === today) {
      setBedtimeDue(false);
      return;
    }
    if (current.bedtimeSnoozedUntilMs > Date.now()) {
      setBedtimeDue(false);
      return;
    }

    // Check time window first before hitting API
    if (
      !isBedtimeReminderDue({
        settings: current,
        todayDate: today,
        isReviewFinalized: false,
      })
    ) {
      setBedtimeDue(false);
      return;
    }

    try {
      const wrapRes = await authFetch(`/api/v1/time-tracker/wrap-up?date=${encodeURIComponent(today)}`);
      if (!wrapRes.ok) return;
      const wrap = (await wrapRes.json()) as {
        pendingHourSlots?: number[];
        existingReview?: { status?: string } | null;
      };
      const finalized = wrap.existingReview?.status === 'finalized';
      if (finalized) {
        setBedtimeDue(false);
        return;
      }
      const pendingCount = Array.isArray(wrap.pendingHourSlots) ? wrap.pendingHourSlots.length : 0;
      setOpenHoursLeft(pendingCount);
      setBedtimeDue(true);

      if (notifiedDateRef.current !== today) {
        notifiedDateRef.current = today;
        void showReminderNotification(
          'Bedtime Wrap-Up — Close Your Day',
          pendingCount > 0
            ? `${pendingCount} open hour(s) left today. Take 5 minutes to finalize and prep tomorrow.`
            : 'Take 2 minutes to lock today’s review and pick tomorrow’s template.',
          `bedtime-wrapup-${today}`,
          'daily-review',
        );
      }
    } catch {
      // ignore offline transient check
    }
  }, [userId]);

  useEffect(() => {
    void checkMorningAutoApply();
    void checkBedtimeReminder();
    const id = window.setInterval(() => {
      void checkMorningAutoApply();
      void checkBedtimeReminder();
    }, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkMorningAutoApply();
        void checkBedtimeReminder();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [checkMorningAutoApply, checkBedtimeReminder, settings.bedtimeReminderEnabled, settings.bedtimeReminderTime, settings.autoApplyMorningPlan]);

  if (!bedtimeDue) return null;

  const handleSnooze = () => {
    saveDailyAutomationSettings(userId, {
      bedtimeSnoozedUntilMs: Date.now() + 30 * 60 * 1000,
    });
    setBedtimeDue(false);
    toast.info('Bedtime reminder snoozed for 30 minutes.');
  };

  const handleDismiss = () => {
    saveDailyAutomationSettings(userId, {
      lastBedtimeDismissedDate: getIstNowParts().date,
    });
    setBedtimeDue(false);
  };

  return (
    <div className="bg-[#151A16] border-b border-[#3A4A2E] text-[#F4F6F4] px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 z-20">
      <div className="flex items-center gap-2 min-w-0">
        <MoonStar className="w-4 h-4 text-[#B9FF62] shrink-0" />
        <div className="text-xs sm:text-sm min-w-0 truncate">
          <span className="font-semibold text-[#B9FF62]">Bedtime Wrap-Up ({settings.bedtimeReminderTime})</span>
          <span className="ml-1.5 text-[#D1D8D2]">
            {openHoursLeft > 0
              ? `${openHoursLeft} open hour${openHoursLeft === 1 ? '' : 's'} left today`
              : 'Ready to finalize today & prep tomorrow'}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            setBedtimeDue(false);
            navigate('/my-day?wrapup=1');
          }}
          className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg bg-[#B9FF62] text-[#0B0D0C] text-xs font-bold hover:bg-[#a9f24e] cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>5-Min Wrap-Up</span>
        </button>
        <button
          type="button"
          onClick={handleSnooze}
          className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[#343E36] text-xs font-medium text-[#D1D8D2] hover:bg-[#222A24] cursor-pointer whitespace-nowrap"
        >
          <AlarmClock className="w-3.5 h-3.5" />
          <span>30m</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss bedtime reminder"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9AA39C] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
