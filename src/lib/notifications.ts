import { Capacitor } from '@capacitor/core';
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';

export type PermissionStateLabel = 'granted' | 'denied' | 'default' | 'unsupported';

export function isNativeCapacitor(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function getNotificationPermission(): Promise<PermissionStateLabel> {
  if (isNativeCapacitor()) {
    try {
      const res = await LocalNotifications.checkPermissions();
      if (res.display === 'granted') return 'granted';
      if (res.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<PermissionStateLabel> {
  if (isNativeCapacitor()) {
    try {
      const res = await LocalNotifications.requestPermissions();
      if (res.display === 'granted') return 'granted';
      if (res.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export async function ensureNativeNotificationChannel(): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    await LocalNotifications.createChannel({
      id: 'careeros_hourly_urgent',
      name: 'CareerOS Hourly Accountability',
      description: 'End-of-hour check-ins and missed-hour screen alerts',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#B9FF62',
    });
  } catch {
    // Ignore on older Android APIs or restricted devices
  }
}

export async function showReminderNotification(
  title: string,
  body: string,
  tag: string,
  target: 'checkin' | 'daily-review' | 'daily-plan' = 'checkin',
  extraMeta?: { windowStart?: string; windowEnd?: string; checkInDate?: string; windowLabel?: string },
): Promise<boolean> {
  if (isNativeCapacitor()) {
    try {
      await ensureNativeNotificationChannel();
      const numericId =
        10000 +
        (Math.abs(tag.split('').reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)) % 35000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: numericId,
            title,
            body,
            channelId: 'careeros_hourly_urgent',
            schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true },
            extra: { tag, target, ...(extraMeta || {}) },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return false;
  }

  const dispatchOpenEvent = () => {
    try {
      window.focus();
      window.dispatchEvent(
        new CustomEvent('careeros:open-checkin', {
          detail: { target, ...(extraMeta || {}) },
        }),
      );
    } catch {
      // ignore
    }
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          tag,
          renotify: true,
          requireInteraction: true,
          icon: '/icon.svg',
          data: { target, ...(extraMeta || {}) },
        } as NotificationOptions);
        return true;
      }
    }
    const n = new Notification(title, {
      body,
      tag,
      requireInteraction: true,
      icon: '/icon.svg',
    });
    n.onclick = () => {
      dispatchOpenEvent();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export function safeTimeZone(tz?: string | null): string {
  const candidate = (tz || DEFAULT_TIMEZONE).trim();
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function getZonedDateParts(
  date: Date,
  timeZone: string = DEFAULT_TIMEZONE,
): { date: string; hour: number; minute: number; second: number; timeStr: string } {
  const tz = safeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const rawHour = Number(map.hour ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute ?? '0');
  const second = Number(map.second ?? '0');
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    hour,
    minute,
    second,
    timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

/**
 * Converts a wall-clock date ("YYYY-MM-DD") + total minutes since midnight in `timeZone`
 * into an exact UTC epoch timestamp in milliseconds.
 */
export function zonedWallTimeToEpochMs(
  dateStr: string,
  totalMinutes: number,
  timeZone: string = DEFAULT_TIMEZONE,
): number {
  const tz = safeTimeZone(timeZone);
  const [y, m, d] = dateStr.split('-').map((n) => Number(n) || 0);
  const dayOffset = Math.floor(totalMinutes / 1440);
  const minsInDay = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = Math.floor(minsInDay / 60);
  const mm = minsInDay % 60;
  const utcGuess = Date.UTC(y, (m || 1) - 1, (d || 1) + dayOffset, hh, mm, 0, 0);
  const p = getZonedDateParts(new Date(utcGuess), tz);
  const [py, pm, pd] = p.date.split('-').map((n) => Number(n) || 0);
  const gotUtc = Date.UTC(py, (pm || 1) - 1, pd || 1, p.hour, p.minute, 0, 0);
  return utcGuess + (utcGuess - gotUtc);
}

export interface UpcomingHourSlot {
  triggerAtMs: number;
  checkInDate: string;
  windowStart: string;
  windowEnd: string;
  label: string;
}

export function computeUpcomingHourEnds(params: {
  now?: Date;
  intervalMinutes: number;
  activeStartHour: number;
  activeEndHour: number;
  quietStartHour: number;
  quietEndHour: number;
  timezone?: string;
  count?: number;
}): UpcomingHourSlot[] {
  const now = params.now ?? new Date();
  const tz = safeTimeZone(params.timezone);
  const safeInterval = Math.max(15, Math.min(240, params.intervalMinutes || 60));
  const anchorMins = Math.max(0, Math.min(23, params.activeStartHour ?? 8)) * 60;
  const zonedNow = getZonedDateParts(now, tz);
  const nowMins = zonedNow.hour * 60 + zonedNow.minute;
  const stepIndex = Math.floor((nowMins - anchorMins) / safeInterval);
  let nextEndMins = anchorMins + (stepIndex + 1) * safeInterval;

  const targetCount = Math.max(1, Math.min(24, params.count ?? 12));
  const slots: UpcomingHourSlot[] = [];
  let safety = 0;

  while (slots.length < targetCount && safety < 120) {
    safety++;
    const endMs = zonedWallTimeToEpochMs(zonedNow.date, nextEndMins, tz);
    if (endMs > now.getTime() + 5_000) {
      const startDate = new Date(endMs - safeInterval * 60 * 1000);
      // Check active/quiet hours against the window start hour (matching computeOverdueSlots)
      if (
        !isWithinQuietHours(startDate, params.quietStartHour, params.quietEndHour, tz) &&
        isWithinActiveHours(startDate, params.activeStartHour, params.activeEndHour, tz)
      ) {
        const startParts = getZonedDateParts(startDate, tz);
        const endParts = getZonedDateParts(new Date(endMs), tz);
        slots.push({
          triggerAtMs: endMs,
          checkInDate: startParts.date,
          windowStart: startParts.timeStr,
          windowEnd: endParts.timeStr,
          label: `${startParts.timeStr}–${endParts.timeStr}`,
        });
      }
    }
    nextEndMins += safeInterval;
  }

  return slots;
}

export async function scheduleSnoozedNotification(
  minutes: number,
  windowLabel: string,
  tag: string,
): Promise<boolean> {
  if (!isNativeCapacitor()) return false;
  try {
    await ensureNativeNotificationChannel();
    const numericId =
      50000 +
      (Math.abs(tag.split('').reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)) % 40000);
    await LocalNotifications.schedule({
      notifications: [
        {
          id: numericId,
          title: 'CareerOS Snoozed Check-In Due',
          body: `Reminder for ${windowLabel} — please submit your hourly report and evidence.`,
          channelId: 'careeros_hourly_urgent',
          schedule: { at: new Date(Date.now() + Math.max(1, minutes) * 60 * 1000), allowWhileIdle: true },
          extra: { tag, target: 'checkin', windowLabel },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function syncNativeSchedule(params: {
  enabled: boolean;
  paused: boolean;
  intervalMinutes: number;
  activeStartHour: number;
  activeEndHour: number;
  quietStartHour: number;
  quietEndHour: number;
  timezone?: string;
  dailyPlanEnabled?: boolean;
  dailyPlanTime?: string;
  dailyReviewEnabled: boolean;
  dailyReviewTime: string;
}): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    await ensureNativeNotificationChannel();
    const tz = safeTimeZone(params.timezone);
    const pending = await LocalNotifications.getPending();
    const toCancel = pending.notifications.filter((n) => n.id >= 4100 && n.id < 5000);
    if (toCancel.length > 0) {
      await LocalNotifications.cancel({ notifications: toCancel.map((n) => ({ id: n.id })) });
    }
    if (!params.enabled || params.paused) return;

    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const notifications: LocalNotificationSchema[] = [];
    const now = new Date();
    const upcomingSlots = computeUpcomingHourEnds({
      now,
      intervalMinutes: params.intervalMinutes,
      activeStartHour: params.activeStartHour,
      activeEndHour: params.activeEndHour,
      quietStartHour: params.quietStartHour,
      quietEndHour: params.quietEndHour,
      timezone: tz,
      count: 12,
    });

    let slotId = 4100;
    for (const slot of upcomingSlots) {
      notifications.push({
        id: slotId++,
        title: `Hour Ended (${slot.label}) — Check-In Due`,
        body: `Log your ${slot.label} activity under Communication, Full-Stack, AI Engineering, DSA, or Others.`,
        channelId: 'careeros_hourly_urgent',
        schedule: { at: new Date(slot.triggerAtMs), allowWhileIdle: true },
        extra: {
          target: 'checkin',
          windowLabel: slot.label,
          windowStart: slot.windowStart,
          windowEnd: slot.windowEnd,
          checkInDate: slot.checkInDate,
        },
      });
    }

    if (params.dailyPlanEnabled) {
      const [ph, pm] = (params.dailyPlanTime || '08:30').split(':').map((x) => Number(x) || 0);
      const zonedNow = getZonedDateParts(now, tz);
      const targetMins = ph * 60 + pm;
      const nowMins = zonedNow.hour * 60 + zonedNow.minute;
      const deltaMins = targetMins > nowMins ? targetMins - nowMins : 1440 - nowMins + targetMins;
      const planAt = new Date(now.getTime() + deltaMins * 60 * 1000);
      notifications.push({
        id: 4998,
        title: 'CareerOS Daily Study Plan Ready',
        body: 'Review today’s 5-goal plan, priorities, and completion criteria before starting.',
        channelId: 'careeros_hourly_urgent',
        schedule: { at: planAt, repeats: true, allowWhileIdle: true },
        extra: { target: 'daily-plan' },
      });
    }

    if (params.dailyReviewEnabled) {
      const [hh, mm] = (params.dailyReviewTime || '21:30').split(':').map((x) => Number(x) || 0);
      const zonedNow = getZonedDateParts(now, tz);
      const targetMins = hh * 60 + mm;
      const nowMins = zonedNow.hour * 60 + zonedNow.minute;
      const deltaMins = targetMins > nowMins ? targetMins - nowMins : 1440 - nowMins + targetMins;
      const reviewAt = new Date(now.getTime() + deltaMins * 60 * 1000);
      notifications.push({
        id: 4999,
        title: 'CareerOS Daily Accountability Report',
        body: 'Review today’s check-ins, evidence status, and finalize your daily report.',
        channelId: 'careeros_hourly_urgent',
        schedule: { at: reviewAt, repeats: true, allowWhileIdle: true },
        extra: { target: 'daily-review' },
      });
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch {
    // Native scheduling may be restricted by OS battery optimization
  }
}

export function isWithinActiveHours(
  date: Date,
  startHour: number,
  endHour: number,
  timeZone: string = DEFAULT_TIMEZONE,
): boolean {
  const { hour } = getZonedDateParts(date, timeZone);
  if (startHour === endHour) return true;
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour;
  }
  return hour >= startHour || hour < endHour;
}

export function isWithinQuietHours(
  date: Date,
  quietStartHour: number,
  quietEndHour: number,
  timeZone: string = DEFAULT_TIMEZONE,
): boolean {
  if (quietStartHour === quietEndHour) return false;
  const { hour } = getZonedDateParts(date, timeZone);
  if (quietStartHour < quietEndHour) {
    return hour >= quietStartHour && hour < quietEndHour;
  }
  return hour >= quietStartHour || hour < quietEndHour;
}

export function computeCurrentWindow(
  date: Date,
  intervalMinutes: number,
  timeZone: string = DEFAULT_TIMEZONE,
  activeStartHour: number = 8,
): {
  checkInDate: string;
  windowStart: string;
  windowEnd: string;
  label: string;
  endMs: number;
} {
  const tz = safeTimeZone(timeZone);
  const safeInterval = Math.max(15, Math.min(240, intervalMinutes || 60));
  const anchorMins = Math.max(0, Math.min(23, activeStartHour ?? 8)) * 60;
  const zonedNow = getZonedDateParts(date, tz);
  const nowMins = zonedNow.hour * 60 + zonedNow.minute;
  const stepIndex = Math.floor((nowMins - anchorMins) / safeInterval);
  const endMins = anchorMins + stepIndex * safeInterval;

  const endMs = zonedWallTimeToEpochMs(zonedNow.date, endMins, tz);
  const startMs = endMs - safeInterval * 60 * 1000;
  const startParts = getZonedDateParts(new Date(startMs), tz);
  const endParts = getZonedDateParts(new Date(endMs), tz);

  return {
    checkInDate: startParts.date,
    windowStart: startParts.timeStr,
    windowEnd: endParts.timeStr,
    label: `${startParts.timeStr}–${endParts.timeStr}`,
    endMs,
  };
}
