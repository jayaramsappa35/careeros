import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { authFetch } from '../lib/firebase.ts';
import {
  computeCurrentWindow,
  getNotificationPermission,
  isWithinActiveHours,
  isWithinQuietHours,
  requestNotificationPermission,
  showReminderNotification,
  syncNativeSchedule,
  type PermissionStateLabel,
} from '../lib/notifications.ts';
import { getLocalKV, queueMutation, setLocalKV } from '../lib/syncEngine.ts';
import type { HourlyCheckIn, ReminderPreferences } from '../types/career.ts';
import { useAuth } from './AuthContext.tsx';
import { useToast } from './ToastContext.tsx';

const DEFAULT_PREFS: ReminderPreferences = {
  enabled: true,
  paused: false,
  intervalMinutes: 60,
  activeStartHour: 8,
  activeEndHour: 22,
  quietStartHour: 22,
  quietEndHour: 8,
  dailyReviewEnabled: true,
  dailyReviewTime: '21:00',
};

interface CheckInSubmitPayload {
  category: 'Learning' | 'Coding' | 'DSA' | 'Projects' | 'Research' | 'Communication' | 'Other';
  summary: string;
  actualMinutes: number;
  estimatedMinutes: number | null;
  isSelfReported: boolean;
  alsoLogActivity: boolean;
}

interface ReminderContextValue {
  preferences: ReminderPreferences;
  permission: PermissionStateLabel;
  todayCheckIns: HourlyCheckIn[];
  currentWindow: { checkInDate: string; windowStart: string; windowEnd: string; label: string };
  modalOpen: boolean;
  dueBanner: boolean;
  openCheckIn: () => void;
  closeCheckIn: () => void;
  savePreferences: (patch: Partial<ReminderPreferences>) => Promise<void>;
  enableNotifications: () => Promise<PermissionStateLabel>;
  pauseReminders: () => Promise<void>;
  resumeReminders: () => Promise<void>;
  submitCheckIn: (payload: CheckInSubmitPayload) => Promise<void>;
  snoozeCheckIn: (minutes: number) => Promise<void>;
  skipCheckIn: () => Promise<void>;
  refreshCheckIns: () => Promise<void>;
}

const ReminderContext = createContext<ReminderContextValue | null>(null);

export function ReminderProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const userId = user?.uid || '';

  const [preferences, setPreferences] = useState<ReminderPreferences>(DEFAULT_PREFS);
  const [permission, setPermission] = useState<PermissionStateLabel>('default');
  const [todayCheckIns, setTodayCheckIns] = useState<HourlyCheckIn[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [dueBanner, setDueBanner] = useState(false);
  const [nowTick, setNowTick] = useState(() => new Date());
  const notifiedWindowRef = useRef<string>('');
  const notifiedReviewRef = useRef<string>('');

  const currentWindow = computeCurrentWindow(nowTick, preferences.intervalMinutes);

  const loadLocalAndRemote = useCallback(async () => {
    const perm = await getNotificationPermission();
    setPermission(perm);
    if (!userId) return;

    const cachedPrefs = await getLocalKV<ReminderPreferences>(userId, 'reminderPrefs');
    if (cachedPrefs) setPreferences({ ...DEFAULT_PREFS, ...cachedPrefs });

    const todayStr = new Date().toISOString().slice(0, 10);
    const cachedCheckIns = await getLocalKV<HourlyCheckIn[]>(userId, `checkIns:${todayStr}`);
    if (cachedCheckIns) setTodayCheckIns(cachedCheckIns);

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        const [pRes, cRes] = await Promise.all([
          authFetch('/api/v1/reminders/preferences'),
          authFetch(`/api/v1/reminders/check-ins?date=${todayStr}`),
        ]);
        if (pRes.ok) {
          const pData = await pRes.json();
          if (pData.preferences) {
            setPreferences({ ...DEFAULT_PREFS, ...pData.preferences });
            await setLocalKV(userId, 'reminderPrefs', pData.preferences);
            await syncNativeSchedule({ ...DEFAULT_PREFS, ...pData.preferences });
          }
        }
        if (cRes.ok) {
          const cData = await cRes.json();
          setTodayCheckIns(cData.items ?? []);
          await setLocalKV(userId, `checkIns:${todayStr}`, cData.items ?? []);
        }
      } catch {
        // Offline — stay on cached prefs and check-ins
      }
    }
  }, [userId]);

  useEffect(() => {
    loadLocalAndRemote();
  }, [loadLocalAndRemote]);

  // Periodic reminder evaluation (deduplicated per window, respects active & quiet hours)
  useEffect(() => {
    if (!userId) return;
    const check = async () => {
      const now = new Date();
      setNowTick(now);

      if (!preferences.enabled || preferences.paused) {
        setDueBanner(false);
        return;
      }

      const inQuiet = isWithinQuietHours(now, preferences.quietStartHour, preferences.quietEndHour);
      const inActive = isWithinActiveHours(now, preferences.activeStartHour, preferences.activeEndHour);
      if (inQuiet || !inActive) {
        setDueBanner(false);
        return;
      }

      const snoozeUntilIso = await getLocalKV<string>(userId, 'snoozeUntil');
      if (snoozeUntilIso && Date.parse(snoozeUntilIso) > now.getTime()) {
        setDueBanner(false);
        return;
      }

      const win = computeCurrentWindow(now, preferences.intervalMinutes);
      const alreadyHandled = todayCheckIns.some(
        (c) =>
          c.checkInDate === win.checkInDate &&
          c.windowStart === win.windowStart &&
          (c.status === 'completed' || c.status === 'skipped'),
      );
      const lastHandledKey = await getLocalKV<string>(userId, 'lastHandledWindow');
      if (alreadyHandled || lastHandledKey === `${win.checkInDate}:${win.windowStart}`) {
        setDueBanner(false);
        return;
      }

      const winKey = `${win.checkInDate}:${win.windowStart}`;
      if (notifiedWindowRef.current !== winKey) {
        notifiedWindowRef.current = winKey;
        setDueBanner(true);
        if (permission === 'granted') {
          await showReminderNotification(
            'CareerOS Check-In',
            `What did you accomplish from ${win.label}?`,
            `careeros-checkin-${winKey}`,
          );
        }
      }

      // Daily review notification trigger (once per day after configured HH:MM)
      if (preferences.dailyReviewEnabled) {
        const [rh, rm] = preferences.dailyReviewTime.split(':').map((x) => Number(x) || 0);
        const nowMins = now.getHours() * 60 + now.getMinutes();
        const targetMins = rh * 60 + rm;
        const todayStr = now.toISOString().slice(0, 10);
        if (nowMins >= targetMins && nowMins < targetMins + 60 && notifiedReviewRef.current !== todayStr) {
          notifiedReviewRef.current = todayStr;
          if (permission === 'granted') {
            await showReminderNotification(
              'CareerOS Daily Review',
              'Time to review what you learned, built, and plan next.',
              `careeros-review-${todayStr}`,
            );
          }
        }
      }
    };

    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, [userId, preferences, todayCheckIns, permission]);

  const savePreferences = useCallback(
    async (patch: Partial<ReminderPreferences>) => {
      const next = { ...preferences, ...patch };
      setPreferences(next);
      if (userId) await setLocalKV(userId, 'reminderPrefs', next);
      await syncNativeSchedule(next);

      if (typeof navigator !== 'undefined' && navigator.onLine && userId) {
        try {
          const r = await authFetch('/api/v1/reminders/preferences', {
            method: 'PATCH',
            body: JSON.stringify(patch),
          });
          if (!r.ok) throw new Error('Failed to save reminder preferences');
          toast.success('Reminder schedule updated');
        } catch {
          toast.info('Saved reminder settings locally');
        }
      } else {
        toast.info('Saved reminder settings locally');
      }
    },
    [preferences, userId, toast],
  );

  const enableNotifications = useCallback(async () => {
    const result = await requestNotificationPermission();
    setPermission(result);
    if (result === 'granted') {
      toast.success('Notifications enabled');
      await syncNativeSchedule(preferences);
    } else if (result === 'denied') {
      toast.error('Notifications are blocked in your browser/OS settings. In-app check-ins remain active.');
    } else {
      toast.info('Browser notifications are unavailable here. In-app check-ins remain active.');
    }
    return result;
  }, [preferences, toast]);

  const pauseReminders = useCallback(async () => {
    await savePreferences({ paused: true });
    setDueBanner(false);
  }, [savePreferences]);

  const resumeReminders = useCallback(async () => {
    await savePreferences({ paused: false });
  }, [savePreferences]);

  const persistCheckIn = useCallback(
    async (body: {
      checkInDate: string;
      windowStart: string;
      windowEnd: string;
      status: 'completed' | 'snoozed' | 'skipped';
      category: 'Learning' | 'Coding' | 'DSA' | 'Projects' | 'Research' | 'Communication' | 'Other';
      summary: string;
      actualMinutes: number;
      estimatedMinutes: number | null;
      isSelfReported: boolean;
      snoozedUntil?: string | null;
      alsoLogActivity?: boolean;
    }) => {
      const localItem: HourlyCheckIn = {
        id: `local-${Date.now()}`,
        checkInDate: body.checkInDate,
        windowStart: body.windowStart,
        windowEnd: body.windowEnd,
        status: body.status,
        category: body.category,
        summary: body.summary,
        actualMinutes: body.actualMinutes,
        estimatedMinutes: body.estimatedMinutes,
        isSelfReported: body.isSelfReported,
        snoozedUntil: body.snoozedUntil ?? null,
        createdAt: new Date().toISOString(),
      };

      const nextList = [localItem, ...todayCheckIns];
      setTodayCheckIns(nextList);
      if (userId) {
        await setLocalKV(userId, `checkIns:${body.checkInDate}`, nextList);
        if (body.status === 'completed' || body.status === 'skipped') {
          await setLocalKV(userId, 'lastHandledWindow', `${body.checkInDate}:${body.windowStart}`);
        }
      }

      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const r = await authFetch('/api/v1/reminders/check-ins', {
            method: 'POST',
            body: JSON.stringify(body),
          });
          if (r.ok) {
            await loadLocalAndRemote();
            return;
          }
        } catch {
          // Fall through to Dexie queue
        }
      }

      if (userId) {
        await queueMutation({
          userId,
          entityType: 'check_in',
          method: 'POST',
          label: `Check-in ${body.windowStart}–${body.windowEnd}`,
          payload: body,
        });
      }
    },
    [todayCheckIns, userId, loadLocalAndRemote],
  );

  const submitCheckIn = useCallback(
    async (payload: CheckInSubmitPayload) => {
      await persistCheckIn({
        ...currentWindow,
        status: 'completed',
        ...payload,
      });
      setDueBanner(false);
      setModalOpen(false);
      toast.success('Check-in recorded');
    },
    [currentWindow, persistCheckIn, toast],
  );

  const snoozeCheckIn = useCallback(
    async (minutes: number) => {
      const until = new Date(Date.now() + minutes * 60 * 1000).toISOString();
      if (userId) await setLocalKV(userId, 'snoozeUntil', until);
      await persistCheckIn({
        ...currentWindow,
        status: 'snoozed',
        category: 'Other',
        summary: `Snoozed ${minutes} min`,
        actualMinutes: 0,
        estimatedMinutes: null,
        isSelfReported: true,
        snoozedUntil: until,
      });
      setDueBanner(false);
      setModalOpen(false);
      toast.info(`Reminder snoozed for ${minutes} minutes`);
    },
    [userId, currentWindow, persistCheckIn, toast],
  );

  const skipCheckIn = useCallback(async () => {
    await persistCheckIn({
      ...currentWindow,
      status: 'skipped',
      category: 'Other',
      summary: 'Skipped interval',
      actualMinutes: 0,
      estimatedMinutes: null,
      isSelfReported: true,
    });
    setDueBanner(false);
    setModalOpen(false);
    toast.info('Check-in skipped for this interval');
  }, [currentWindow, persistCheckIn, toast]);

  return (
    <ReminderContext.Provider
      value={{
        preferences,
        permission,
        todayCheckIns,
        currentWindow,
        modalOpen,
        dueBanner,
        openCheckIn: () => setModalOpen(true),
        closeCheckIn: () => setModalOpen(false),
        savePreferences,
        enableNotifications,
        pauseReminders,
        resumeReminders,
        submitCheckIn,
        snoozeCheckIn,
        skipCheckIn,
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
