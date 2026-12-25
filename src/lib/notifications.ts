export type PermissionStateLabel = 'granted' | 'denied' | 'default' | 'unsupported';

interface CapacitorLocalNotificationItem {
  id: number;
  title: string;
  body: string;
  schedule?: { at: Date; repeats?: boolean; allowWhileIdle?: boolean };
  extra?: Record<string, unknown>;
}

interface CapacitorLocalNotificationsPlugin {
  checkPermissions: () => Promise<{ display: string }>;
  requestPermissions: () => Promise<{ display: string }>;
  schedule: (opts: { notifications: CapacitorLocalNotificationItem[] }) => Promise<void>;
  cancel: (opts: { notifications: { id: number }[] }) => Promise<void>;
  getPending: () => Promise<{ notifications: { id: number }[] }>;
}

function getCapacitorLocalNotifications(): CapacitorLocalNotificationsPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { LocalNotifications?: CapacitorLocalNotificationsPlugin } };
  }).Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.LocalNotifications) {
    return cap.Plugins.LocalNotifications;
  }
  return null;
}

export function isNativeCapacitor(): boolean {
  return Boolean(getCapacitorLocalNotifications());
}

export async function getNotificationPermission(): Promise<PermissionStateLabel> {
  const native = getCapacitorLocalNotifications();
  if (native) {
    try {
      const res = await native.checkPermissions();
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
  const native = getCapacitorLocalNotifications();
  if (native) {
    try {
      const res = await native.requestPermissions();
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

export async function showReminderNotification(title: string, body: string, tag: string): Promise<boolean> {
  const native = getCapacitorLocalNotifications();
  if (native) {
    try {
      const numericId = Math.abs(tag.split('').reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)) % 100000;
      await native.schedule({
        notifications: [
          {
            id: numericId,
            title,
            body,
            schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true },
            extra: { tag },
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

export async function syncNativeSchedule(params: {
  enabled: boolean;
  paused: boolean;
  intervalMinutes: number;
  activeStartHour: number;
  activeEndHour: number;
  quietStartHour: number;
  quietEndHour: number;
  dailyReviewEnabled: boolean;
  dailyReviewTime: string;
}): Promise<void> {
  const native = getCapacitorLocalNotifications();
  if (!native) return;
  try {
    const pending = await native.getPending();
    if (pending.notifications.length > 0) {
      await native.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    }
    if (!params.enabled || params.paused) return;

    const notifications: CapacitorLocalNotificationItem[] = [];
    const now = new Date();
    const stepMs = Math.max(15, params.intervalMinutes) * 60 * 1000;

    // Schedule next 12 valid check-in slots (respecting active/quiet hours)
    let cursor = new Date(Math.ceil(now.getTime() / stepMs) * stepMs);
    let slotId = 4100;
    let safety = 0;
    while (notifications.length < 12 && safety < 96) {
      safety++;
      if (!isWithinQuietHours(cursor, params.quietStartHour, params.quietEndHour) &&
          isWithinActiveHours(cursor, params.activeStartHour, params.activeEndHour)) {
        notifications.push({
          id: slotId++,
          title: 'CareerOS Check-In',
          body: 'What did you accomplish during the last interval?',
          schedule: { at: new Date(cursor), allowWhileIdle: true },
        });
      }
      cursor = new Date(cursor.getTime() + stepMs);
    }

    if (params.dailyReviewEnabled) {
      const [hh, mm] = params.dailyReviewTime.split(':').map((x) => Number(x) || 0);
      const reviewAt = new Date();
      reviewAt.setHours(hh, mm, 0, 0);
      if (reviewAt.getTime() <= now.getTime()) {
        reviewAt.setDate(reviewAt.getDate() + 1);
      }
      notifications.push({
        id: 4999,
        title: 'CareerOS Daily Review',
        body: 'Review what you learned, built, and plan to finish next.',
        schedule: { at: reviewAt, repeats: true, allowWhileIdle: true },
      });
    }

    if (notifications.length > 0) {
      await native.schedule({ notifications });
    }
  } catch {
    // Native scheduling may be restricted by battery optimization
  }
}

export function isWithinActiveHours(date: Date, startHour: number, endHour: number): boolean {
  const hour = date.getHours();
  if (startHour === endHour) return true;
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour;
  }
  return hour >= startHour || hour < endHour;
}

export function isWithinQuietHours(date: Date, quietStartHour: number, quietEndHour: number): boolean {
  if (quietStartHour === quietEndHour) return false;
  const hour = date.getHours();
  if (quietStartHour < quietEndHour) {
    return hour >= quietStartHour && hour < quietEndHour;
  }
  return hour >= quietStartHour || hour < quietEndHour;
}

export function computeCurrentWindow(date: Date, intervalMinutes: number): {
  checkInDate: string;
  windowStart: string;
  windowEnd: string;
  label: string;
} {
  const safeInterval = Math.max(15, Math.min(240, intervalMinutes || 60));
  const ms = safeInterval * 60 * 1000;
  const endMs = Math.floor(date.getTime() / ms) * ms;
  const startMs = endMs - ms;
  const start = new Date(startMs);
  const end = new Date(endMs);

  const fmt = (d: Date) =>
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const checkInDate = end.toISOString().slice(0, 10);
  return {
    checkInDate,
    windowStart: fmt(start),
    windowEnd: fmt(end),
    label: `${fmt(start)}–${fmt(end)}`,
  };
}
