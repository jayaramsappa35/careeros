import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NativePopupPermissions {
  canDrawOverlays: boolean;
  canUseFullScreenIntent: boolean;
  canScheduleExactAlarms: boolean;
}

export interface NativeCheckInLaunchPayload {
  openCheckIn: boolean;
  windowStart?: string;
  windowEnd?: string;
  checkInDate?: string;
  windowLabel?: string;
  reason?: string;
  triggeredAtMs?: number;
}

export interface NativeHourSlotInput {
  triggerAtMs: number;
  checkInDate: string;
  windowStart: string;
  windowEnd: string;
  label: string;
}

interface CareerOSHourlyPopupPlugin {
  checkPermissions(): Promise<NativePopupPermissions>;
  openOverlaySettings(): Promise<{ opened: boolean }>;
  openFullScreenIntentSettings(): Promise<{ opened: boolean }>;
  scheduleEndOfHourPopups(options: {
    enabled: boolean;
    paused: boolean;
    autoPopupEnabled: boolean;
    delayMinutes: number;
    slots: NativeHourSlotInput[];
  }): Promise<{ scheduledCount: number }>;
  markWindowHandled(options: { windowKey: string }): Promise<{ ok: boolean }>;
  consumePendingLaunch(): Promise<NativeCheckInLaunchPayload>;
  testPopupNow(options: { delaySeconds?: number }): Promise<{ scheduled: boolean; canDrawOverlays: boolean }>;
  addListener(
    eventName: 'checkInLaunch',
    listenerFunc: (data: NativeCheckInLaunchPayload) => void,
  ): Promise<PluginListenerHandle>;
}

const CareerOSHourlyPopup = registerPlugin<CareerOSHourlyPopupPlugin>('CareerOSHourlyPopup');

function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function getNativePopupPermissions(): Promise<NativePopupPermissions> {
  if (!isNative()) {
    return { canDrawOverlays: false, canUseFullScreenIntent: false, canScheduleExactAlarms: false };
  }
  try {
    return await CareerOSHourlyPopup.checkPermissions();
  } catch {
    return { canDrawOverlays: false, canUseFullScreenIntent: false, canScheduleExactAlarms: false };
  }
}

export async function openOverlayPermissionSettings(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const res = await CareerOSHourlyPopup.openOverlaySettings();
    return Boolean(res?.opened);
  } catch {
    return false;
  }
}

export async function openFullScreenIntentSettings(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const res = await CareerOSHourlyPopup.openFullScreenIntentSettings();
    return Boolean(res?.opened);
  } catch {
    return false;
  }
}

export async function scheduleNativeEndOfHourPopups(options: {
  enabled: boolean;
  paused: boolean;
  autoPopupEnabled: boolean;
  delayMinutes: number;
  slots: NativeHourSlotInput[];
}): Promise<number> {
  if (!isNative()) return 0;
  try {
    const res = await CareerOSHourlyPopup.scheduleEndOfHourPopups(options);
    return res?.scheduledCount ?? 0;
  } catch {
    return 0;
  }
}

export async function markNativeWindowHandled(windowKey: string): Promise<void> {
  if (!isNative() || !windowKey) return;
  try {
    await CareerOSHourlyPopup.markWindowHandled({ windowKey });
  } catch {
    // Ignore on web or unavailable native plugin
  }
}

export async function consumePendingCheckInLaunch(): Promise<NativeCheckInLaunchPayload | null> {
  if (!isNative()) return null;
  try {
    const payload = await CareerOSHourlyPopup.consumePendingLaunch();
    return payload?.openCheckIn ? payload : null;
  } catch {
    return null;
  }
}

export function attachNativeCheckInLaunchListener(
  onLaunch: (payload: NativeCheckInLaunchPayload) => void,
): () => void {
  if (!isNative()) return () => {};
  let removed = false;
  let handle: PluginListenerHandle | null = null;

  CareerOSHourlyPopup.addListener('checkInLaunch', (payload) => {
    if (payload?.openCheckIn) {
      onLaunch(payload);
    }
  })
    .then((h) => {
      if (removed) {
        h.remove().catch(() => {});
      } else {
        handle = h;
      }
    })
    .catch(() => {});

  return () => {
    removed = true;
    handle?.remove().catch(() => {});
  };
}

export async function triggerNativePopupTest(
  delaySeconds = 3,
): Promise<{ scheduled: boolean; canDrawOverlays: boolean }> {
  if (!isNative()) {
    return { scheduled: false, canDrawOverlays: false };
  }
  try {
    return await CareerOSHourlyPopup.testPopupNow({ delaySeconds });
  } catch {
    return { scheduled: false, canDrawOverlays: false };
  }
}
