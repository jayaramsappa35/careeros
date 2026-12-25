import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { authFetch } from '../lib/firebase.ts';
import {
  computeCurrentWindow,
  computeUpcomingHourEnds,
  DEFAULT_TIMEZONE,
  getNotificationPermission,
  getZonedDateParts,
  isNativeCapacitor,
  isWithinActiveHours,
  isWithinQuietHours,
  requestNotificationPermission,
  scheduleSnoozedNotification,
  showReminderNotification,
  syncNativeSchedule,
  type PermissionStateLabel,
} from '../lib/notifications.ts';
import {
  attachNativeCheckInLaunchListener,
  consumePendingCheckInLaunch,
  getNativePopupPermissions,
  markNativeWindowHandled,
  openFullScreenIntentSettings,
  openOverlayPermissionSettings,
  scheduleNativeEndOfHourPopups,
  triggerNativePopupTest,
  type NativeCheckInLaunchPayload,
  type NativePopupPermissions,
} from '../lib/nativePopup.ts';
import { getLocalKV, queueMutation, setLocalKV } from '../lib/syncEngine.ts';
import { offlineDb } from '../lib/offlineDb.ts';
import type {
  AccountabilityStatus,
  CheckInCompletionStatus,
  HourlyCheckIn,
  ReminderPreferences,
} from '../types/career.ts';
import { computeOverdueSlots, type OverdueSlot } from '../lib/personalGoalsEngine.ts';
import {
  normalizeToFixedCategory,
  parseHourSlotFromWindow,
  syncBlockToTimeTracker,
} from '../lib/timeTrackerSync.ts';
import { useAuth } from './AuthContext.tsx';
import { useToast } from './ToastContext.tsx';

export interface DevicePopupSettings {
  autoPopupOnEndOfHour: boolean;
  autoPopupDelayMinutes: number;
}

const DEFAULT_POPUP_SETTINGS: DevicePopupSettings = {
  autoPopupOnEndOfHour: true,
  autoPopupDelayMinutes: 1,
};

const DEFAULT_PREFS: ReminderPreferences = {
  enabled: true,
  paused: false,
  intervalMinutes: 60,
  followUpMinutes: 15,
  activeStartHour: 8,
  activeEndHour: 22,
  quietStartHour: 22,
  quietEndHour: 8,
  timezone: DEFAULT_TIMEZONE,
  dailyPlanEnabled: true,
  dailyPlanTime: '08:30',
  dailyReviewEnabled: true,
  dailyReviewTime: '21:30',
};

const PENDING_STATUSES = new Set<AccountabilityStatus>([
  'Awaiting response',
  'Evidence required',
  'Needs correction',
  'Snoozed',
  'On hold',
]);

export interface PendingCheckInFile {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

export type UnifiedCheckInCategory =
  | 'Communication'
  | 'Full-Stack Development'
  | 'AI Engineering'
  | 'DSA'
  | 'Others'
  | 'Learning'
  | 'Coding'
  | 'Projects'
  | 'Research'
  | 'Other';

export interface CheckInSubmitPayload {
  category: UnifiedCheckInCategory;
  activityPerformed: string;
  workCompleted: string;
  actualMinutes: number;
  estimatedMinutes: number | null;
  linkedSkillId: string | null;
  linkedProjectId: string | null;
  linkedGoalId: string | null;
  linkedConceptId?: string | null;
  linkedTrackSlug?: string | null;
  linkedTopicSlug?: string | null;
  evidenceType: string;
  evidenceUrl: string;
  noEvidenceReason: string;
  completionStatus: CheckInCompletionStatus;
  alsoLogActivity: boolean;
  attachment?: PendingCheckInFile | null;
}

interface PendingPopupMeta {
  windowKey: string;
  checkInDate: string;
  windowStart: string;
  windowEnd: string;
  notifiedAt: number;
  wasAwayWhenNotified: boolean;
}

interface ReminderContextValue {
  preferences: ReminderPreferences;
  popupSettings: DevicePopupSettings;
  nativePopupPerms: NativePopupPermissions;
  permission: PermissionStateLabel;
  todayCheckIns: HourlyCheckIn[];
  pendingCheckIns: HourlyCheckIn[];
  overdueSlots: OverdueSlot[];
  overdueCount: number;
  escalationLevel: 'none' | 'warning' | 'escalated';
  currentWindow: { checkInDate: string; windowStart: string; windowEnd: string; label: string; endMs?: number };
  targetCheckIn: HourlyCheckIn | null;
  modalOpen: boolean;
  dueBanner: boolean;
  openCheckIn: () => void;
  openCheckInFor: (record: HourlyCheckIn) => void;
  openOverdueSlot: (slot: OverdueSlot) => void;
  closeCheckIn: () => void;
  savePreferences: (patch: Partial<ReminderPreferences>) => Promise<void>;
  savePopupSettings: (patch: Partial<DevicePopupSettings>) => Promise<void>;
  refreshNativePopupPerms: () => Promise<NativePopupPermissions>;
  openOverlayPermission: () => Promise<void>;
  openFullScreenPermission: () => Promise<void>;
  enableNotifications: () => Promise<PermissionStateLabel>;
  sendTestNotification: () => Promise<void>;
  sendTestPopup: () => Promise<void>;
  pauseReminders: () => Promise<void>;
  resumeReminders: () => Promise<void>;
  submitCheckIn: (payload: CheckInSubmitPayload) => Promise<{ syncedTimelineMinutes: number; appliedGoalUpdate: boolean }>;
  snoozeCheckIn: (minutes: 15 | 30 | 60, record?: HourlyCheckIn | null, reason?: string) => Promise<void>;
  holdCheckIn: (reason: string, record?: HourlyCheckIn | null) => Promise<void>;
  updateCheckInStatus: (
    id: string,
    action: 'verify' | 'needs_correction' | 'mark_under_review' | 'snooze' | 'hold' | 'submit_evidence',
    extra?: { note?: string; snoozeMinutes?: number; holdReason?: string; evidenceUrl?: string; evidenceType?: string },
  ) => Promise<boolean>;
  refreshCheckIns: () => Promise<void>;
}

const ReminderContext = createContext<ReminderContextValue | null>(null);

export function ReminderProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const userId = user?.uid || '';

  const [preferences, setPreferences] = useState<ReminderPreferences>(DEFAULT_PREFS);
  const [popupSettings, setPopupSettings] = useState<DevicePopupSettings>(DEFAULT_POPUP_SETTINGS);
  const [nativePopupPerms, setNativePopupPerms] = useState<NativePopupPermissions>({
    canDrawOverlays: false,
    canUseFullScreenIntent: false,
    canScheduleExactAlarms: false,
  });
  const [permission, setPermission] = useState<PermissionStateLabel>('default');
  const [todayCheckIns, setTodayCheckIns] = useState<HourlyCheckIn[]>([]);
  const [pendingCheckIns, setPendingCheckIns] = useState<HourlyCheckIn[]>([]);
  const [targetCheckIn, setTargetCheckIn] = useState<HourlyCheckIn | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [dueBanner, setDueBanner] = useState(false);
  const [nowTick, setNowTick] = useState(() => new Date());
  const notifiedWindowRef = useRef<string>('');
  const notifiedReviewRef = useRef<string>('');
  const notifiedPlanRef = useRef<string>('');
  const notifiedSnoozeRef = useRef<string>('');
  const lastFollowUpAtRef = useRef<number>(0);
  const lastEscalationKeyRef = useRef<string>('');
  const autoPopupShownKeysRef = useRef<Set<string>>(new Set());
  const dismissedKeysRef = useRef<Set<string>>(new Set());
  const pendingPopupMetaRef = useRef<PendingPopupMeta | null>(null);
  const testPopupTimerRef = useRef<number | null>(null);

  const tz = preferences.timezone || DEFAULT_TIMEZONE;
  const currentWindow = computeCurrentWindow(
    nowTick,
    preferences.intervalMinutes,
    tz,
    preferences.activeStartHour,
  );
  const overdueSlots = computeOverdueSlots({
    date: getZonedDateParts(nowTick, tz).date,
    preferences,
    checkIns: todayCheckIns,
    now: nowTick,
  });
  const overdueCount = overdueSlots.length;
  const escalationLevel: 'none' | 'warning' | 'escalated' =
    overdueCount >= 2 ? 'escalated' : overdueCount === 1 ? 'warning' : 'none';

  const isWindowAlreadyHandled = useCallback(
    (checkInDate: string, windowStart: string, checkInsList: HourlyCheckIn[] = todayCheckIns) => {
      const existing = checkInsList.find(
        (c) => c.checkInDate === checkInDate && c.windowStart === windowStart,
      );
      if (!existing) return false;
      const nowMs = Date.now();
      return (
        existing.accountabilityStatus === 'Evidence submitted' ||
        existing.accountabilityStatus === 'Under review' ||
        existing.accountabilityStatus === 'Verified' ||
        existing.accountabilityStatus === 'Evidence required' ||
        existing.accountabilityStatus === 'Needs correction' ||
        existing.accountabilityStatus === 'On hold' ||
        (existing.accountabilityStatus === 'Snoozed' &&
          Boolean(existing.rescheduledFor) &&
          Date.parse(existing.rescheduledFor as string) > nowMs)
      );
    },
    [todayCheckIns],
  );

  const openWindowPopup = useCallback(
    (opts: {
      checkInDate?: string;
      windowStart?: string;
      windowEnd?: string;
      force?: boolean;
    } = {}) => {
      const winDate = opts.checkInDate || currentWindow.checkInDate;
      const winStart = opts.windowStart || currentWindow.windowStart;
      const winEnd = opts.windowEnd || currentWindow.windowEnd;
      const winKey = `${winDate}:${winStart}`;

      if (!opts.force) {
        if (dismissedKeysRef.current.has(winKey)) return;
        if (isWindowAlreadyHandled(winDate, winStart)) return;
        // Do not interrupt if user already has another dialog open
        if (document.querySelector('[role="dialog"]')) return;
      }

      autoPopupShownKeysRef.current.add(winKey);
      const existing =
        todayCheckIns.find((c) => c.checkInDate === winDate && c.windowStart === winStart) ||
        pendingCheckIns.find((c) => c.checkInDate === winDate && c.windowStart === winStart) ||
        null;

      if (existing) {
        setTargetCheckIn(existing);
        setModalOpen(true);
        return;
      }

      if (opts.windowStart && opts.windowStart !== currentWindow.windowStart) {
        setTargetCheckIn({
          id: `local-overdue-${winDate}-${winStart}`,
          checkInDate: winDate,
          windowStart: winStart,
          windowEnd: winEnd,
          status: 'awaiting',
          accountabilityStatus: 'Awaiting response',
          category: 'Others',
          summary: `End-of-hour check-in (${winStart}–${winEnd})`,
          activityPerformed: '',
          workCompleted: '',
          actualMinutes: preferences.intervalMinutes || 60,
          estimatedMinutes: preferences.intervalMinutes || 60,
          linkedSkillId: null,
          linkedProjectId: null,
          linkedGoalId: null,
          evidenceType: '',
          evidenceUrl: '',
          evidenceId: null,
          noEvidenceReason: '',
          completionStatus: 'Not Started',
          snoozeCount: 0,
          holdReason: '',
          rescheduledFor: null,
          historyJson: [
            {
              at: new Date().toISOString(),
              action: 'Auto-opened after end-of-hour notification',
              toStatus: 'Awaiting response',
            },
          ],
          isSelfReported: true,
          snoozedUntil: null,
          createdAt: new Date().toISOString(),
        });
      } else {
        setTargetCheckIn(null);
      }
      setModalOpen(true);
    },
    [
      currentWindow.checkInDate,
      currentWindow.windowStart,
      currentWindow.windowEnd,
      isWindowAlreadyHandled,
      pendingCheckIns,
      preferences.intervalMinutes,
      todayCheckIns,
    ],
  );

  const syncAllNativeAlarms = useCallback(
    async (
      prefs: ReminderPreferences,
      devPopup: DevicePopupSettings,
      checkInsList: HourlyCheckIn[] = todayCheckIns,
    ) => {
      if (!isNativeCapacitor()) return;
      await syncNativeSchedule(prefs);
      const upcoming = computeUpcomingHourEnds({
        now: new Date(),
        intervalMinutes: prefs.intervalMinutes,
        activeStartHour: prefs.activeStartHour,
        activeEndHour: prefs.activeEndHour,
        quietStartHour: prefs.quietStartHour,
        quietEndHour: prefs.quietEndHour,
        timezone: prefs.timezone || DEFAULT_TIMEZONE,
        count: 14,
      }).filter((slot) => !isWindowAlreadyHandled(slot.checkInDate, slot.windowStart, checkInsList));

      await scheduleNativeEndOfHourPopups({
        enabled: prefs.enabled,
        paused: prefs.paused,
        autoPopupEnabled: devPopup.autoPopupOnEndOfHour,
        delayMinutes: devPopup.autoPopupDelayMinutes,
        slots: upcoming,
      });
    },
    [isWindowAlreadyHandled, todayCheckIns],
  );

  const refreshNativePopupPerms = useCallback(async () => {
    const perms = await getNativePopupPermissions();
    setNativePopupPerms(perms);
    return perms;
  }, []);

  const loadLocalAndRemote = useCallback(async () => {
    const [perm, nativePerms] = await Promise.all([
      getNotificationPermission(),
      getNativePopupPermissions(),
    ]);
    setPermission(perm);
    setNativePopupPerms(nativePerms);
    if (!userId) return;

    const [cachedPrefs, cachedPopup, savedPendingMeta] = await Promise.all([
      getLocalKV<ReminderPreferences>(userId, 'reminderPrefs'),
      getLocalKV<DevicePopupSettings>(userId, 'devicePopupSettings'),
      getLocalKV<PendingPopupMeta | null>(userId, 'pendingPopupAfterNotif'),
    ]);

    const activePrefs = cachedPrefs ? { ...DEFAULT_PREFS, ...cachedPrefs } : DEFAULT_PREFS;
    const activePopup = cachedPopup ? { ...DEFAULT_POPUP_SETTINGS, ...cachedPopup } : DEFAULT_POPUP_SETTINGS;
    if (cachedPrefs) setPreferences(activePrefs);
    if (cachedPopup) setPopupSettings(activePopup);
    if (savedPendingMeta) pendingPopupMetaRef.current = savedPendingMeta;

    const activeTz = activePrefs.timezone || DEFAULT_TIMEZONE;
    const todayStr = getZonedDateParts(new Date(), activeTz).date;
    const cachedCheckIns = await getLocalKV<HourlyCheckIn[]>(userId, `checkIns:${todayStr}`);
    if (cachedCheckIns) setTodayCheckIns(cachedCheckIns);

    const cachedPending = await getLocalKV<HourlyCheckIn[]>(userId, 'pendingCheckIns');
    if (cachedPending) setPendingCheckIns(cachedPending);

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        const [pRes, cRes, pendRes] = await Promise.all([
          authFetch('/api/v1/reminders/preferences'),
          authFetch(`/api/v1/reminders/check-ins?date=${todayStr}`),
          authFetch('/api/v1/reminders/check-ins?status=pending'),
        ]);
        let nextPrefs = activePrefs;
        let nextTodayCheckIns = cachedCheckIns ?? [];
        if (pRes.ok) {
          const pData = await pRes.json();
          if (pData.preferences) {
            nextPrefs = { ...DEFAULT_PREFS, ...pData.preferences };
            setPreferences(nextPrefs);
            await setLocalKV(userId, 'reminderPrefs', nextPrefs);
          }
        }
        if (cRes.ok) {
          const cData = await cRes.json();
          nextTodayCheckIns = cData.items ?? [];
          setTodayCheckIns(nextTodayCheckIns);
          await setLocalKV(userId, `checkIns:${todayStr}`, nextTodayCheckIns);
        }
        if (pendRes.ok) {
          const pendData = await pendRes.json();
          setPendingCheckIns(pendData.items ?? []);
          await setLocalKV(userId, 'pendingCheckIns', pendData.items ?? []);
        }
        await syncAllNativeAlarms(nextPrefs, activePopup, nextTodayCheckIns);
      } catch {
        // Offline — stay on cached prefs and check-ins
      }
    } else {
      await syncAllNativeAlarms(activePrefs, activePopup, cachedCheckIns ?? []);
    }
  }, [userId, syncAllNativeAlarms]);

  useEffect(() => {
    loadLocalAndRemote();
  }, [loadLocalAndRemote]);

  // Keep native Android alarms in sync whenever schedule or popup settings change
  useEffect(() => {
    if (!userId || !isNativeCapacitor()) return;
    syncAllNativeAlarms(preferences, popupSettings, todayCheckIns).catch(() => {});
  }, [userId, preferences, popupSettings, todayCheckIns, syncAllNativeAlarms]);

  // Handle native Android alarm launches (cold start + warm onNewIntent) + web notification clicks
  useEffect(() => {
    if (!userId) return;

    const handleLaunchPayload = (payload: NativeCheckInLaunchPayload | null) => {
      if (!payload || !payload.openCheckIn) return;
      openWindowPopup({
        checkInDate: payload.checkInDate || currentWindow.checkInDate,
        windowStart: payload.windowStart || currentWindow.windowStart,
        windowEnd: payload.windowEnd || currentWindow.windowEnd,
        force: true,
      });
    };

    consumePendingCheckInLaunch().then(handleLaunchPayload).catch(() => {});
    const unsubNative = attachNativeCheckInLaunchListener(handleLaunchPayload);

    const onWebNotifClick = (ev: Event) => {
      const detail = (ev as CustomEvent<{ windowStart?: string; windowEnd?: string; checkInDate?: string }>).detail;
      openWindowPopup({
        checkInDate: detail?.checkInDate,
        windowStart: detail?.windowStart,
        windowEnd: detail?.windowEnd,
        force: true,
      });
    };
    window.addEventListener('careeros:open-checkin', onWebNotifClick);

    return () => {
      unsubNative();
      window.removeEventListener('careeros:open-checkin', onWebNotifClick);
    };
  }, [userId, openWindowPopup, currentWindow.checkInDate, currentWindow.windowStart, currentWindow.windowEnd]);

  // When returning to the app after an end-of-hour notification or missed hour, pop open the check-in modal
  useEffect(() => {
    if (!userId) return;

    const evaluateAutoPopupOnReturn = async () => {
      const now = new Date();
      setNowTick(now);
      const perms = await getNativePopupPermissions();
      setNativePopupPerms(perms);

      // Check if native pending launch arrived while returning
      const pendingLaunch = await consumePendingCheckInLaunch();
      if (pendingLaunch?.openCheckIn) {
        openWindowPopup({
          checkInDate: pendingLaunch.checkInDate,
          windowStart: pendingLaunch.windowStart,
          windowEnd: pendingLaunch.windowEnd,
          force: true,
        });
        return;
      }

      if (!preferences.enabled || preferences.paused || !popupSettings.autoPopupOnEndOfHour) return;
      const activeTz = preferences.timezone || DEFAULT_TIMEZONE;
      if (
        isWithinQuietHours(now, preferences.quietStartHour, preferences.quietEndHour, activeTz) ||
        !isWithinActiveHours(now, preferences.activeStartHour, preferences.activeEndHour, activeTz)
      ) {
        return;
      }

      const meta = pendingPopupMetaRef.current || (await getLocalKV<PendingPopupMeta | null>(userId, 'pendingPopupAfterNotif'));
      if (meta && !isWindowAlreadyHandled(meta.checkInDate, meta.windowStart)) {
        const delayMs = Math.max(0, popupSettings.autoPopupDelayMinutes) * 60_000;
        const elapsed = now.getTime() - meta.notifiedAt;
        if (meta.wasAwayWhenNotified || elapsed >= delayMs) {
          openWindowPopup({
            checkInDate: meta.checkInDate,
            windowStart: meta.windowStart,
            windowEnd: meta.windowEnd,
          });
          return;
        }
      }

      const win = computeCurrentWindow(now, preferences.intervalMinutes, activeTz, preferences.activeStartHour);
      const winKey = `${win.checkInDate}:${win.windowStart}`;
      if (!isWindowAlreadyHandled(win.checkInDate, win.windowStart) && !autoPopupShownKeysRef.current.has(winKey)) {
        openWindowPopup({
          checkInDate: win.checkInDate,
          windowStart: win.windowStart,
          windowEnd: win.windowEnd,
        });
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        evaluateAutoPopupOnReturn().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    let capRemoved = false;
    let capHandle: { remove: () => Promise<void> } | null = null;
    if (isNativeCapacitor()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          evaluateAutoPopupOnReturn().catch(() => {});
        }
      })
        .then((h) => {
          if (capRemoved) h.remove().catch(() => {});
          else capHandle = h;
        })
        .catch(() => {});
    }

    return () => {
      capRemoved = true;
      capHandle?.remove().catch(() => {});
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [
    userId,
    preferences,
    popupSettings.autoPopupOnEndOfHour,
    popupSettings.autoPopupDelayMinutes,
    isWindowAlreadyHandled,
    openWindowPopup,
  ]);

  // Periodic reminder evaluation (deduplicated per window & persisted across restarts)
  useEffect(() => {
    if (!userId) return;
    const check = async () => {
      const now = new Date();
      setNowTick(now);

      if (!preferences.enabled || preferences.paused) {
        setDueBanner(false);
        return;
      }

      const activeTz = preferences.timezone || DEFAULT_TIMEZONE;
      const zonedNow = getZonedDateParts(now, activeTz);

      // 1. Re-notify any snoozed check-in whose rescheduled time has arrived (never silently drop!)
      const dueSnoozed = pendingCheckIns.find(
        (c) =>
          c.accountabilityStatus === 'Snoozed' &&
          c.rescheduledFor &&
          Date.parse(c.rescheduledFor) <= now.getTime(),
      );
      if (dueSnoozed) {
        const snKey = `${dueSnoozed.id}:${dueSnoozed.rescheduledFor}`;
        const lastSnKey = await getLocalKV<string>(userId, 'lastNotifiedSnoozeKey');
        setDueBanner(true);
        if (notifiedSnoozeRef.current !== snKey && lastSnKey !== snKey) {
          notifiedSnoozeRef.current = snKey;
          await setLocalKV(userId, 'lastNotifiedSnoozeKey', snKey);
          const meta: PendingPopupMeta = {
            windowKey: `${dueSnoozed.checkInDate}:${dueSnoozed.windowStart}`,
            checkInDate: dueSnoozed.checkInDate,
            windowStart: dueSnoozed.windowStart,
            windowEnd: dueSnoozed.windowEnd,
            notifiedAt: now.getTime(),
            wasAwayWhenNotified: typeof document !== 'undefined' && document.visibilityState !== 'visible',
          };
          pendingPopupMetaRef.current = meta;
          await setLocalKV(userId, 'pendingPopupAfterNotif', meta);
          if (permission === 'granted') {
            await showReminderNotification(
              'CareerOS Snoozed Check-In Due',
              `Your snoozed check-in (${dueSnoozed.windowStart}–${dueSnoozed.windowEnd}) is waiting for your report.`,
              `careeros-snooze-${snKey}`,
              'checkin',
              {
                checkInDate: dueSnoozed.checkInDate,
                windowStart: dueSnoozed.windowStart,
                windowEnd: dueSnoozed.windowEnd,
                windowLabel: `${dueSnoozed.windowStart}–${dueSnoozed.windowEnd}`,
              },
            );
          }
          if (popupSettings.autoPopupOnEndOfHour && document.visibilityState === 'visible') {
            openWindowPopup({
              checkInDate: dueSnoozed.checkInDate,
              windowStart: dueSnoozed.windowStart,
              windowEnd: dueSnoozed.windowEnd,
            });
          }
        }
      }

      // 2a. Morning Daily Plan notification at configured time (default 08:30)
      if (preferences.dailyPlanEnabled) {
        const [ph, pm] = (preferences.dailyPlanTime || '08:30').split(':').map((x) => Number(x) || 0);
        const nowMins = zonedNow.hour * 60 + zonedNow.minute;
        const targetMins = ph * 60 + pm;
        const lastPlanNotif = await getLocalKV<string>(userId, 'lastNotifiedPlanDate');
        if (
          nowMins >= targetMins &&
          nowMins < targetMins + 90 &&
          notifiedPlanRef.current !== zonedNow.date &&
          lastPlanNotif !== zonedNow.date
        ) {
          notifiedPlanRef.current = zonedNow.date;
          await setLocalKV(userId, 'lastNotifiedPlanDate', zonedNow.date);
          if (permission === 'granted') {
            await showReminderNotification(
              'CareerOS Daily Study Plan Ready',
              'Review today’s 5-goal plan, priorities, and completion criteria.',
              `careeros-plan-${zonedNow.date}`,
              'daily-plan',
            );
          }
        }
      }

      // 2b. Daily Accountability Report notification at configured time (default 21:30 Asia/Kolkata)
      if (preferences.dailyReviewEnabled) {
        const [rh, rm] = (preferences.dailyReviewTime || '21:30').split(':').map((x) => Number(x) || 0);
        const nowMins = zonedNow.hour * 60 + zonedNow.minute;
        const targetMins = rh * 60 + rm;
        const lastReviewNotif = await getLocalKV<string>(userId, 'lastNotifiedReviewDate');
        if (
          nowMins >= targetMins &&
          nowMins < targetMins + 90 &&
          notifiedReviewRef.current !== zonedNow.date &&
          lastReviewNotif !== zonedNow.date
        ) {
          notifiedReviewRef.current = zonedNow.date;
          await setLocalKV(userId, 'lastNotifiedReviewDate', zonedNow.date);
          if (permission === 'granted') {
            await showReminderNotification(
              'CareerOS Daily Accountability Report (9:30 PM)',
              'Review completed check-ins, pending evidence, and finalize today’s accountability report.',
              `careeros-review-${zonedNow.date}`,
              'daily-review',
            );
          }
        }
      }

      // 3. Regular hourly accountability check-in & follow-up reminders for overdue slots
      const inQuiet = isWithinQuietHours(now, preferences.quietStartHour, preferences.quietEndHour, activeTz);
      const inActive = isWithinActiveHours(now, preferences.activeStartHour, preferences.activeEndHour, activeTz);
      if (inQuiet || !inActive) {
        if (!dueSnoozed) setDueBanner(false);
        return;
      }

      const overdueNow = computeOverdueSlots({
        date: zonedNow.date,
        preferences,
        checkIns: todayCheckIns,
        now,
      });
      const followUpMin = Math.max(0, preferences.followUpMinutes ?? 15);
      if (overdueNow.length >= 2) {
        const milestone = Math.floor(overdueNow.length / 2) * 2;
        const escKey = `${zonedNow.date}:${milestone}`;
        const savedEscKey = await getLocalKV<string>(userId, 'lastEscalationKey');
        if (lastEscalationKeyRef.current !== escKey && savedEscKey !== escKey) {
          lastEscalationKeyRef.current = escKey;
          await setLocalKV(userId, 'lastEscalationKey', escKey);
          setDueBanner(true);
          if (permission === 'granted') {
            await showReminderNotification(
              `ESCALATED: ${overdueNow.length} Missed Hours Today`,
              `Catch up on ${overdueNow[0].label}–${overdueNow[overdueNow.length - 1].label} before daily wrap-up.`,
              `careeros-escalation-${escKey}`,
            );
          }
        }
      }
      if (overdueNow.length > 0 && followUpMin > 0) {
        const msSinceLast = now.getTime() - lastFollowUpAtRef.current;
        if (lastFollowUpAtRef.current === 0 || msSinceLast >= followUpMin * 60 * 1000) {
          lastFollowUpAtRef.current = now.getTime();
          const latestOverdue = overdueNow[overdueNow.length - 1];
          if (permission === 'granted') {
            await showReminderNotification(
              overdueNow.length >= 2
                ? `Urgent Catch-Up: ${overdueNow.length} Overdue Hours`
                : `CareerOS Follow-Up: 1 Overdue Check-In`,
              `Catch up on missed window ${latestOverdue.label} with report or interruption reason.`,
              `careeros-followup-${zonedNow.date}-${Math.floor(now.getTime() / (followUpMin * 60 * 1000))}`,
              'checkin',
              {
                checkInDate: zonedNow.date,
                windowStart: latestOverdue.windowStart,
                windowEnd: latestOverdue.windowEnd,
                windowLabel: latestOverdue.label,
              },
            );
          }
        }
      }

      const win = computeCurrentWindow(now, preferences.intervalMinutes, activeTz, preferences.activeStartHour);
      if (isWindowAlreadyHandled(win.checkInDate, win.windowStart)) {
        if (!dueSnoozed) setDueBanner(false);
        return;
      }

      const winKey = `${win.checkInDate}:${win.windowStart}`;
      const lastNotifWin = await getLocalKV<string>(userId, 'lastNotifiedWindowKey');
      setDueBanner(true);
      const isHidden = typeof document !== 'undefined' && document.visibilityState !== 'visible';

      if (notifiedWindowRef.current !== winKey && lastNotifWin !== winKey) {
        notifiedWindowRef.current = winKey;
        await setLocalKV(userId, 'lastNotifiedWindowKey', winKey);
        const meta: PendingPopupMeta = {
          windowKey: winKey,
          checkInDate: win.checkInDate,
          windowStart: win.windowStart,
          windowEnd: win.windowEnd,
          notifiedAt: now.getTime(),
          wasAwayWhenNotified: isHidden,
        };
        pendingPopupMetaRef.current = meta;
        await setLocalKV(userId, 'pendingPopupAfterNotif', meta);

        if (permission === 'granted') {
          await showReminderNotification(
            `Hour Ended (${win.label}) — Check-In Due`,
            `Record ${win.label} under Communication, Full-Stack, AI Engineering, DSA, or Others.`,
            `careeros-checkin-${winKey}`,
            'checkin',
            {
              checkInDate: win.checkInDate,
              windowStart: win.windowStart,
              windowEnd: win.windowEnd,
              windowLabel: win.label,
            },
          );
        }

        // If user is currently in the app when hour ends, pop open immediately (if auto-popup is on)
        if (popupSettings.autoPopupOnEndOfHour && !isHidden && !autoPopupShownKeysRef.current.has(winKey)) {
          openWindowPopup({
            checkInDate: win.checkInDate,
            windowStart: win.windowStart,
            windowEnd: win.windowEnd,
          });
        }
      } else if (popupSettings.autoPopupOnEndOfHour && !autoPopupShownKeysRef.current.has(winKey)) {
        // Delayed fallback after notification if user still hasn't checked in or dismissed
        const meta = pendingPopupMetaRef.current;
        const delayMs = Math.max(0, popupSettings.autoPopupDelayMinutes) * 60_000;
        if (meta && meta.windowKey === winKey && now.getTime() - meta.notifiedAt >= delayMs && !isHidden) {
          openWindowPopup({
            checkInDate: win.checkInDate,
            windowStart: win.windowStart,
            windowEnd: win.windowEnd,
          });
        }
      }
    };

    check();
    const id = window.setInterval(check, 20_000);
    return () => window.clearInterval(id);
  }, [
    userId,
    preferences,
    popupSettings.autoPopupOnEndOfHour,
    popupSettings.autoPopupDelayMinutes,
    todayCheckIns,
    pendingCheckIns,
    permission,
    isWindowAlreadyHandled,
    openWindowPopup,
  ]);

  const savePreferences = useCallback(
    async (patch: Partial<ReminderPreferences>) => {
      const next = { ...preferences, ...patch };
      setPreferences(next);
      if (userId) await setLocalKV(userId, 'reminderPrefs', next);
      await syncAllNativeAlarms(next, popupSettings, todayCheckIns);

      if (typeof navigator !== 'undefined' && navigator.onLine && userId) {
        try {
          const r = await authFetch('/api/v1/reminders/preferences', {
            method: 'PATCH',
            body: JSON.stringify(patch),
          });
          if (!r.ok) throw new Error('Failed to save reminder preferences');
          toast.success('Accountability schedule updated');
        } catch {
          toast.info('Saved reminder settings locally');
        }
      } else {
        toast.info('Saved reminder settings locally');
      }
    },
    [preferences, popupSettings, todayCheckIns, syncAllNativeAlarms, userId, toast],
  );

  const savePopupSettings = useCallback(
    async (patch: Partial<DevicePopupSettings>) => {
      const next = { ...popupSettings, ...patch };
      setPopupSettings(next);
      if (userId) await setLocalKV(userId, 'devicePopupSettings', next);
      await syncAllNativeAlarms(preferences, next, todayCheckIns);
      toast.success(
        next.autoPopupOnEndOfHour
          ? `Screen pop-up active (${next.autoPopupDelayMinutes === 0 ? 'immediate' : `${next.autoPopupDelayMinutes}m after notification`})`
          : 'Auto screen pop-up turned off',
      );
    },
    [popupSettings, preferences, todayCheckIns, syncAllNativeAlarms, userId, toast],
  );

  const openOverlayPermission = useCallback(async () => {
    const opened = await openOverlayPermissionSettings();
    if (!opened) {
      toast.info('Open Android Settings → Apps → CareerOS → Display over other apps.');
    }
  }, [toast]);

  const openFullScreenPermission = useCallback(async () => {
    const opened = await openFullScreenIntentSettings();
    if (!opened) {
      toast.info('Open Android Settings → Apps → CareerOS → Notifications.');
    }
  }, [toast]);

  const enableNotifications = useCallback(async () => {
    const result = await requestNotificationPermission();
    setPermission(result);
    if (result === 'granted') {
      toast.success('Notifications enabled');
      await syncAllNativeAlarms(preferences, popupSettings, todayCheckIns);
    } else if (result === 'denied') {
      toast.error('Notifications are blocked in your browser/OS. Background delivery is unavailable; in-app prompts remain active.');
    } else {
      toast.info('Notifications are unavailable in this browser. In-app check-ins remain active.');
    }
    return result;
  }, [preferences, popupSettings, todayCheckIns, syncAllNativeAlarms, toast]);

  const sendTestNotification = useCallback(async () => {
    let activePerm = permission;
    if (activePerm === 'default') {
      activePerm = await requestNotificationPermission();
      setPermission(activePerm);
    }
    if (activePerm !== 'granted') {
      toast.info('Device push alerts are blocked or unsupported here. In-app hourly banner alerts remain active.');
      return;
    }
    const fired = await showReminderNotification(
      'CareerOS Test Notification',
      `Hourly reminders are active (${preferences.intervalMinutes}m interval, ${preferences.timezone || DEFAULT_TIMEZONE}).`,
      `careeros-test-${Date.now()}`,
    );
    if (fired) {
      toast.success('Test notification sent!');
    } else {
      toast.info('Notification triggered — check your browser/OS notification tray.');
    }
  }, [permission, preferences.intervalMinutes, preferences.timezone, toast]);

  const sendTestPopup = useCallback(async () => {
    if (isNativeCapacitor()) {
      const res = await triggerNativePopupTest(3);
      if (res.scheduled) {
        toast.info(
          res.canDrawOverlays
            ? 'Minimize or lock your phone — CareerOS check-in will pop up on screen in 3 seconds!'
            : 'Full-screen alarm scheduled in 3s. Grant "Display over other apps" to pop over other open apps.',
        );
      } else {
        openWindowPopup({ force: true });
      }
      return;
    }

    toast.info('Pop-up test will open Check-In on screen in 3 seconds…');
    if (testPopupTimerRef.current) window.clearTimeout(testPopupTimerRef.current);
    testPopupTimerRef.current = window.setTimeout(() => {
      openWindowPopup({ force: true });
    }, 3000);
  }, [openWindowPopup, toast]);

  const pauseReminders = useCallback(async () => {
    await savePreferences({ paused: true });
    setDueBanner(false);
  }, [savePreferences]);

  const resumeReminders = useCallback(async () => {
    await savePreferences({ paused: false });
  }, [savePreferences]);

  const mergeLocalCheckIn = useCallback(
    async (record: HourlyCheckIn) => {
      setTodayCheckIns((prev) => {
        const filtered = prev.filter(
          (c) => !(c.checkInDate === record.checkInDate && c.windowStart === record.windowStart),
        );
        const next = record.checkInDate === currentWindow.checkInDate ? [record, ...filtered] : prev;
        if (userId) setLocalKV(userId, `checkIns:${currentWindow.checkInDate}`, next).catch(() => {});
        return next;
      });
      setPendingCheckIns((prev) => {
        const filtered = prev.filter(
          (c) => !(c.checkInDate === record.checkInDate && c.windowStart === record.windowStart),
        );
        const next = PENDING_STATUSES.has(record.accountabilityStatus) ? [record, ...filtered] : filtered;
        if (userId) setLocalKV(userId, 'pendingCheckIns', next).catch(() => {});
        return next;
      });
    },
    [currentWindow.checkInDate, userId],
  );

  const uploadAttachment = useCallback(
    async (checkInId: string | null, attachment: PendingCheckInFile) => {
      const online = typeof navigator !== 'undefined' && navigator.onLine;
      const isServerUuid = checkInId && !checkInId.startsWith('local-');
      if (online && isServerUuid) {
        try {
          const r = await authFetch('/api/v1/files', {
            method: 'POST',
            body: JSON.stringify({
              entityType: 'check_in',
              entityId: checkInId,
              fileName: attachment.fileName,
              mimeType: attachment.mimeType,
              dataBase64: attachment.dataBase64,
            }),
          });
          if (r.ok) return true;
        } catch {
          // Fall back to Dexie offline queue
        }
      }
      if (userId) {
        await offlineDb.pendingFiles.add({
          clientMutationId: `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          userId,
          entityType: 'check_in',
          entityId: isServerUuid ? checkInId : null,
          fileName: attachment.fileName,
          mimeType: attachment.mimeType,
          sizeBytes: attachment.sizeBytes,
          dataBase64: attachment.dataBase64,
          status: 'pending',
          errorMessage: '',
          createdAt: new Date().toISOString(),
        });
      }
      return false;
    },
    [userId],
  );

  const submitCheckIn = useCallback(
    async (payload: CheckInSubmitPayload) => {
      const win = targetCheckIn
        ? {
            checkInDate: targetCheckIn.checkInDate,
            windowStart: targetCheckIn.windowStart,
            windowEnd: targetCheckIn.windowEnd,
          }
        : currentWindow;

      const hasProof = Boolean(payload.evidenceUrl.trim() || payload.attachment || targetCheckIn?.hasUploadedFile);
      const nextStatus: AccountabilityStatus = hasProof ? 'Evidence submitted' : 'Evidence required';

      const body = {
        checkInDate: win.checkInDate,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
        status: 'completed' as const,
        category: payload.category,
        summary: payload.activityPerformed.trim(),
        activityPerformed: payload.activityPerformed.trim(),
        workCompleted: payload.workCompleted.trim(),
        actualMinutes: payload.actualMinutes,
        estimatedMinutes: payload.estimatedMinutes,
        linkedSkillId: payload.linkedSkillId,
        linkedProjectId: payload.linkedProjectId,
        linkedGoalId: payload.linkedGoalId,
        linkedTrackSlug: payload.linkedTrackSlug || null,
        linkedTopicSlug: payload.linkedTopicSlug || null,
        evidenceType: payload.evidenceType,
        evidenceUrl: payload.evidenceUrl.trim(),
        noEvidenceReason: payload.noEvidenceReason.trim(),
        completionStatus: payload.completionStatus,
        isSelfReported: !hasProof,
        alsoLogActivity: payload.alsoLogActivity,
      };

      const optimistic: HourlyCheckIn = {
        id: targetCheckIn?.id || `local-${Date.now()}`,
        checkInDate: win.checkInDate,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
        status: 'completed',
        accountabilityStatus: nextStatus,
        category: payload.category,
        summary: body.summary,
        activityPerformed: body.activityPerformed,
        workCompleted: body.workCompleted,
        actualMinutes: body.actualMinutes,
        estimatedMinutes: body.estimatedMinutes,
        linkedSkillId: body.linkedSkillId,
        linkedProjectId: body.linkedProjectId,
        linkedGoalId: body.linkedGoalId,
        linkedTrackSlug: body.linkedTrackSlug,
        linkedTopicSlug: body.linkedTopicSlug,
        evidenceType: body.evidenceType,
        evidenceUrl: body.evidenceUrl,
        evidenceId: targetCheckIn?.evidenceId ?? null,
        noEvidenceReason: body.noEvidenceReason,
        completionStatus: body.completionStatus,
        snoozeCount: targetCheckIn?.snoozeCount ?? 0,
        holdReason: targetCheckIn?.holdReason ?? '',
        rescheduledFor: null,
        historyJson: [
          ...(targetCheckIn?.historyJson ?? []),
          {
            at: new Date().toISOString(),
            action: hasProof ? 'Report & evidence submitted' : 'Report submitted (evidence required)',
            fromStatus: targetCheckIn?.accountabilityStatus,
            toStatus: nextStatus,
          },
        ],
        hasUploadedFile: Boolean(payload.attachment || targetCheckIn?.hasUploadedFile),
        isSelfReported: !hasProof,
        snoozedUntil: null,
        createdAt: targetCheckIn?.createdAt || new Date().toISOString(),
      };

      await mergeLocalCheckIn(optimistic);
      const handledKey = `${win.checkInDate}:${win.windowStart}`;
      pendingPopupMetaRef.current = null;
      if (userId) setLocalKV(userId, 'pendingPopupAfterNotif', null).catch(() => {});
      markNativeWindowHandled(handledKey).catch(() => {});

      const syncCategory = normalizeToFixedCategory(payload.category, payload.activityPerformed);
      const syncSlot = parseHourSlotFromWindow(win.windowStart);
      const syncTimeTrackerNow = async () =>
        syncBlockToTimeTracker({
          userId,
          entryDate: win.checkInDate,
          hourSlot: syncSlot,
          category: syncCategory,
          activityName: payload.activityPerformed.trim(),
          description: payload.workCompleted.trim(),
          durationMinutes: payload.actualMinutes,
          linkedConceptId: payload.linkedConceptId || null,
          clientMutationIdPrefix: `checkin-${win.checkInDate}-${win.windowStart.replace(':', '')}`,
        });

      let syncedId: string | null = targetCheckIn?.id && !targetCheckIn.id.startsWith('local-') ? targetCheckIn.id : null;
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const r = syncedId
            ? await authFetch(`/api/v1/reminders/check-ins/${syncedId}`, {
                method: 'PATCH',
                body: JSON.stringify({ action: 'submit_report', ...body }),
              })
            : await authFetch('/api/v1/reminders/check-ins', {
                method: 'POST',
                body: JSON.stringify(body),
              });
          if (r.ok) {
            const d = await r.json();
            if (d.item?.id) syncedId = d.item.id;
            if (payload.attachment) {
              await uploadAttachment(syncedId, payload.attachment);
            }
            const ttSync = await syncTimeTrackerNow().catch(() => ({
              syncedMinutes: 0,
              appliedGoalUpdate: false,
            }));
            await loadLocalAndRemote();
            setTargetCheckIn(null);
            setDueBanner(false);
            setModalOpen(false);
            toast.success(
              ttSync.syncedMinutes > 0
                ? `Check-in & ${ttSync.syncedMinutes}m synced to 24h timeline`
                : hasProof
                ? 'Check-in saved — status: Evidence submitted (pending verification)'
                : 'Check-in saved — status: Evidence required',
            );
            return {
              syncedTimelineMinutes: ttSync.syncedMinutes,
              appliedGoalUpdate: ttSync.appliedGoalUpdate,
            };
          }
          const errBody = await r.json().catch(() => ({}));
          if (r.status >= 400 && r.status < 500) {
            toast.error(errBody.error || 'Could not save check-in');
            await loadLocalAndRemote();
            throw new Error(errBody.error || 'Could not save check-in');
          }
        } catch (err) {
          if (err instanceof Error && !err.message.includes('fetch')) {
            throw err;
          }
          // Network failure — queue offline
        }
      }

      if (payload.attachment) {
        await uploadAttachment(syncedId, payload.attachment);
      }
      if (userId) {
        await queueMutation({
          userId,
          entityType: 'check_in',
          method: syncedId ? 'PATCH' : 'POST',
          entityId: syncedId,
          label: `Check-in ${win.checkInDate} ${win.windowStart}–${win.windowEnd}`,
          payload: syncedId ? { action: 'submit_report', ...body } : body,
        });
      }
      const ttOfflineSync = await syncTimeTrackerNow().catch(() => ({
        syncedMinutes: 0,
        appliedGoalUpdate: false,
      }));
      setTargetCheckIn(null);
      setDueBanner(false);
      setModalOpen(false);
      toast.info(
        hasProof
          ? 'Saved offline & queued for 24h timeline — will sync when online'
          : 'Saved offline & queued for 24h timeline — will sync when online',
      );
      return {
        syncedTimelineMinutes: ttOfflineSync.syncedMinutes,
        appliedGoalUpdate: ttOfflineSync.appliedGoalUpdate,
      };
    },
    [targetCheckIn, currentWindow, mergeLocalCheckIn, uploadAttachment, loadLocalAndRemote, userId, toast],
  );

  const snoozeCheckIn = useCallback(
    async (minutes: 15 | 30 | 60, record?: HourlyCheckIn | null, reason?: string) => {
      const target = record ?? targetCheckIn;
      const win = target
        ? { checkInDate: target.checkInDate, windowStart: target.windowStart, windowEnd: target.windowEnd }
        : currentWindow;
      const untilIso = new Date(Date.now() + minutes * 60 * 1000).toISOString();

      await scheduleSnoozedNotification(
        minutes,
        `${win.windowStart}–${win.windowEnd}`,
        `snooze-${win.checkInDate}-${win.windowStart}`,
      );

      const optimistic: HourlyCheckIn = {
        id: target?.id || `local-${Date.now()}`,
        checkInDate: win.checkInDate,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
        status: 'snoozed',
        accountabilityStatus: 'Snoozed',
        category: target?.category || 'Other',
        summary: target?.summary || `Awaiting response (snoozed ${minutes}m)`,
        activityPerformed: target?.activityPerformed || '',
        workCompleted: target?.workCompleted || '',
        actualMinutes: target?.actualMinutes ?? 0,
        estimatedMinutes: target?.estimatedMinutes ?? null,
        linkedSkillId: target?.linkedSkillId ?? null,
        linkedProjectId: target?.linkedProjectId ?? null,
        linkedGoalId: target?.linkedGoalId ?? null,
        evidenceType: target?.evidenceType || '',
        evidenceUrl: target?.evidenceUrl || '',
        evidenceId: target?.evidenceId ?? null,
        noEvidenceReason: target?.noEvidenceReason || '',
        completionStatus: target?.completionStatus || 'Planned',
        snoozeCount: (target?.snoozeCount ?? 0) + 1,
        holdReason: target?.holdReason || '',
        rescheduledFor: untilIso,
        historyJson: [
          ...(target?.historyJson ?? []),
          {
            at: new Date().toISOString(),
            action: `Snoozed ${minutes} min`,
            fromStatus: target?.accountabilityStatus,
            toStatus: 'Snoozed',
            snoozeMinutes: minutes,
            note: reason,
          },
        ],
        hasUploadedFile: target?.hasUploadedFile,
        isSelfReported: true,
        snoozedUntil: untilIso,
        createdAt: target?.createdAt || new Date().toISOString(),
      };

      await mergeLocalCheckIn(optimistic);
      const handledKey = `${win.checkInDate}:${win.windowStart}`;
      pendingPopupMetaRef.current = null;
      if (userId) setLocalKV(userId, 'pendingPopupAfterNotif', null).catch(() => {});
      markNativeWindowHandled(handledKey).catch(() => {});

      const serverId = target?.id && !target.id.startsWith('local-') ? target.id : null;
      const body = {
        checkInDate: win.checkInDate,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
        status: 'snoozed' as const,
        action: 'snooze' as const,
        snoozeMinutes: minutes,
        snoozedUntil: untilIso,
        rescheduledFor: untilIso,
        note: reason,
      };

      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const r = serverId
            ? await authFetch(`/api/v1/reminders/check-ins/${serverId}`, {
                method: 'PATCH',
                body: JSON.stringify(body),
              })
            : await authFetch('/api/v1/reminders/check-ins', {
                method: 'POST',
                body: JSON.stringify(body),
              });
          if (r.ok) {
            await loadLocalAndRemote();
            setTargetCheckIn(null);
            setDueBanner(false);
            setModalOpen(false);
            toast.info(`Snoozed for ${minutes} min — original check-in preserved in Progress Monitor`);
            return;
          }
        } catch {
          // Fall through to offline queue
        }
      }

      if (userId) {
        await queueMutation({
          userId,
          entityType: 'check_in',
          method: serverId ? 'PATCH' : 'POST',
          entityId: serverId,
          label: `Snooze ${win.windowStart}–${win.windowEnd} (${minutes}m)`,
          payload: body,
        });
      }
      setTargetCheckIn(null);
      setDueBanner(false);
      setModalOpen(false);
      toast.info(`Snoozed ${minutes} min offline — original record kept pending`);
    },
    [targetCheckIn, currentWindow, mergeLocalCheckIn, loadLocalAndRemote, userId, toast],
  );

  const holdCheckIn = useCallback(
    async (reason: string, record?: HourlyCheckIn | null) => {
      const target = record ?? targetCheckIn;
      const win = target
        ? { checkInDate: target.checkInDate, windowStart: target.windowStart, windowEnd: target.windowEnd }
        : currentWindow;

      const optimistic: HourlyCheckIn = {
        id: target?.id || `local-${Date.now()}`,
        checkInDate: win.checkInDate,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
        status: 'hold',
        accountabilityStatus: 'On hold',
        category: target?.category || 'Other',
        summary: target?.summary || 'On hold — awaiting follow-up',
        activityPerformed: target?.activityPerformed || '',
        workCompleted: target?.workCompleted || '',
        actualMinutes: target?.actualMinutes ?? 0,
        estimatedMinutes: target?.estimatedMinutes ?? null,
        linkedSkillId: target?.linkedSkillId ?? null,
        linkedProjectId: target?.linkedProjectId ?? null,
        linkedGoalId: target?.linkedGoalId ?? null,
        evidenceType: target?.evidenceType || '',
        evidenceUrl: target?.evidenceUrl || '',
        evidenceId: target?.evidenceId ?? null,
        noEvidenceReason: target?.noEvidenceReason || '',
        completionStatus: target?.completionStatus || 'Planned',
        snoozeCount: target?.snoozeCount ?? 0,
        holdReason: reason.trim(),
        rescheduledFor: null,
        historyJson: [
          ...(target?.historyJson ?? []),
          {
            at: new Date().toISOString(),
            action: 'Placed on hold',
            fromStatus: target?.accountabilityStatus,
            toStatus: 'On hold',
            note: reason.trim() || undefined,
          },
        ],
        hasUploadedFile: target?.hasUploadedFile,
        isSelfReported: true,
        snoozedUntil: null,
        createdAt: target?.createdAt || new Date().toISOString(),
      };

      await mergeLocalCheckIn(optimistic);
      const handledKey = `${win.checkInDate}:${win.windowStart}`;
      pendingPopupMetaRef.current = null;
      if (userId) setLocalKV(userId, 'pendingPopupAfterNotif', null).catch(() => {});
      markNativeWindowHandled(handledKey).catch(() => {});

      const serverId = target?.id && !target.id.startsWith('local-') ? target.id : null;
      const body = {
        checkInDate: win.checkInDate,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
        status: 'hold' as const,
        action: 'hold' as const,
        holdReason: reason.trim(),
      };

      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const r = serverId
            ? await authFetch(`/api/v1/reminders/check-ins/${serverId}`, {
                method: 'PATCH',
                body: JSON.stringify(body),
              })
            : await authFetch('/api/v1/reminders/check-ins', {
                method: 'POST',
                body: JSON.stringify(body),
              });
          if (r.ok) {
            await loadLocalAndRemote();
            setTargetCheckIn(null);
            setDueBanner(false);
            setModalOpen(false);
            toast.info('Kept on Hold — still open in Progress Monitor');
            return;
          }
        } catch {
          // Queue offline
        }
      }

      if (userId) {
        await queueMutation({
          userId,
          entityType: 'check_in',
          method: serverId ? 'PATCH' : 'POST',
          entityId: serverId,
          label: `Hold ${win.windowStart}–${win.windowEnd}`,
          payload: body,
        });
      }
      setTargetCheckIn(null);
      setDueBanner(false);
      setModalOpen(false);
      toast.info('Kept on Hold offline — will remain open until submitted');
    },
    [targetCheckIn, currentWindow, mergeLocalCheckIn, loadLocalAndRemote, userId, toast],
  );

  const updateCheckInStatus = useCallback(
    async (
      id: string,
      action: 'verify' | 'needs_correction' | 'mark_under_review' | 'snooze' | 'hold' | 'submit_evidence',
      extra?: { note?: string; snoozeMinutes?: number; holdReason?: string; evidenceUrl?: string; evidenceType?: string },
    ): Promise<boolean> => {
      if (id.startsWith('local-')) {
        toast.info('Sync this offline check-in first before changing verification status.');
        return false;
      }
      try {
        const r = await authFetch(`/api/v1/reminders/check-ins/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ action, ...extra }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          toast.error(d.error || 'Status update rejected');
          return false;
        }
        await loadLocalAndRemote();
        toast.success(`Check-in status updated to ${d.item?.accountabilityStatus || 'saved'}`);
        return true;
      } catch {
        toast.error('Requires an internet connection to verify or update status');
        return false;
      }
    },
    [loadLocalAndRemote, toast],
  );

  return (
    <ReminderContext.Provider
      value={{
        preferences,
        popupSettings,
        nativePopupPerms,
        permission,
        todayCheckIns,
        pendingCheckIns,
        overdueSlots,
        overdueCount,
        escalationLevel,
        currentWindow,
        targetCheckIn,
        modalOpen,
        dueBanner,
        openCheckIn: () => {
          setTargetCheckIn(null);
          setModalOpen(true);
        },
        openCheckInFor: (record: HourlyCheckIn) => {
          setTargetCheckIn(record);
          setModalOpen(true);
        },
        openOverdueSlot: (slot: OverdueSlot) => {
          const checkInDate = getZonedDateParts(nowTick, tz).date;
          const synthetic: HourlyCheckIn = {
            id: `local-overdue-${checkInDate}-${slot.windowStart}`,
            checkInDate,
            windowStart: slot.windowStart,
            windowEnd: slot.windowEnd,
            status: 'awaiting',
            accountabilityStatus: 'Awaiting response',
            category: 'Others',
            summary: `Overdue catch-up (${slot.label})`,
            activityPerformed: '',
            workCompleted: '',
            actualMinutes: preferences.intervalMinutes || 60,
            estimatedMinutes: preferences.intervalMinutes || 60,
            linkedSkillId: null,
            linkedProjectId: null,
            linkedGoalId: null,
            evidenceType: '',
            evidenceUrl: '',
            evidenceId: null,
            noEvidenceReason: '',
            completionStatus: 'Not Started',
            snoozeCount: 0,
            holdReason: '',
            rescheduledFor: null,
            historyJson: [
              {
                at: new Date().toISOString(),
                action: 'Marked overdue — awaiting catch-up explanation',
                toStatus: 'Awaiting response',
              },
            ],
            isSelfReported: true,
            snoozedUntil: null,
            createdAt: new Date().toISOString(),
          };
          setTargetCheckIn(synthetic);
          setModalOpen(true);
        },
        closeCheckIn: () => {
          const activeWin = targetCheckIn
            ? `${targetCheckIn.checkInDate}:${targetCheckIn.windowStart}`
            : `${currentWindow.checkInDate}:${currentWindow.windowStart}`;
          dismissedKeysRef.current.add(activeWin);
          pendingPopupMetaRef.current = null;
          if (userId) setLocalKV(userId, 'pendingPopupAfterNotif', null).catch(() => {});
          setTargetCheckIn(null);
          setModalOpen(false);
        },
        savePreferences,
        savePopupSettings,
        refreshNativePopupPerms,
        openOverlayPermission,
        openFullScreenPermission,
        enableNotifications,
        sendTestNotification,
        sendTestPopup,
        pauseReminders,
        resumeReminders,
        submitCheckIn,
        snoozeCheckIn,
        holdCheckIn,
        updateCheckInStatus,
        refreshCheckIns: loadLocalAndRemote,
      }}
    >
      {children}
    </ReminderContext.Provider>
  );
}

export function useReminders(): ReminderContextValue {
  const ctx = useContext(ReminderContext);
  if (!ctx) throw new Error('useReminders must be used within ReminderProvider');
  return ctx;
}
