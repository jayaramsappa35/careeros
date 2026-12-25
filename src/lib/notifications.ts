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

export async function showReminderNotification(
  title: string,
  body: string,
  tag: string,
  target: 'checkin' | 'daily-review' | 'daily-plan' = 'checkin',
): Promise<boolean> {
  if (isNativeCapacitor()) {
    try {
      const numericId =
        10000 +
        (Math.abs(tag.split('').reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)) % 35000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: numericId,
            title,
            body,
            schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true },
            extra: { tag, target },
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

  try {
    // Prefer ServiceWorker notification when available for better desktop/mobile consistency
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          tag,
          renotify: false,
          icon: '/icon.svg',
        } as NotificationOptions);
        return true;
      }
    }
    new Notification(title, { body, tag, icon: '/icon.svg' });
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
): { date: string; hour: number; minute: number; timeStr: string } {
  const tz = safeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const rawHour = Number(map.hour ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute ?? '0');
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    hour,
    minute,
    timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

export async function scheduleSnoozedNotification(
  minutes: number,
  windowLabel: string,
  tag: string,
): Promise<boolean> {
  if (!isNativeCapacitor()) return false;
  try {
    const numericId =
      50000 +
      (Math.abs(tag.split('').reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)) % 40000);
    await LocalNotifications.schedule({
      notifications: [
        {
          id: numericId,
          title: 'CareerOS Snoozed Check-In Due',
          body: `Reminder for ${windowLabel} — please submit your hourly report and evidence.`,
          schedule: { at: new Date(Date.now() + Math.max(1, minutes) * 60 * 1000), allowWhileIdle: true },
          extra: { tag, target: 'checkin' },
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
    const stepMs = Math.max(15, params.intervalMinutes) * 60 * 1000;

    // Schedule next 12 valid check-in slots (respecting active/quiet hours in configured timezone)
    let cursor = new Date(Math.ceil(now.getTime() / stepMs) * stepMs);
    let slotId = 4100;
    let safety = 0;
    while (notifications.length < 12 && safety < 96) {
      safety++;
      if (
        !isWithinQuietHours(cursor, params.quietStartHour, params.quietEndHour, tz) &&
        isWithinActiveHours(cursor, params.activeStartHour, params.activeEndHour, tz)
      ) {
        const win = computeCurrentWindow(cursor, params.intervalMinutes, tz);
        notifications.push({
          id: slotId++,
          title: 'What did you do during the last hour?',
          body: `Log your ${win.label} activity under Communication, Full-Stack, AI Engineering, DSA, or Others.`,
          schedule: { at: new Date(cursor), allowWhileIdle: true },
          extra: { target: 'checkin', windowLabel: win.label },
        });
      }
      cursor = new Date(cursor.getTime() + stepMs);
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
): {
  checkInDate: string;
  windowStart: string;
  windowEnd: string;
  label: string;
} {
  const tz = safeTimeZone(timeZone);
  const safeInterval = Math.max(15, Math.min(240, intervalMinutes || 60));
  const ms = safeInterval * 60 * 1000;
  const endMs = Math.floor(date.getTime() / ms) * ms;
  const startMs = endMs - ms;
  const startParts = getZonedDateParts(new Date(startMs), tz);
  const endParts = getZonedDateParts(new Date(endMs), tz);

  return {
    checkInDate: startParts.date,
    windowStart: startParts.timeStr,
    windowEnd: endParts.timeStr,
    label: `${startParts.timeStr}–${endParts.timeStr}`,
  };
}
