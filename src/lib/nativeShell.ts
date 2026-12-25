import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export type NotificationTapTarget = 'checkin' | 'daily-review';

export function isNativeCapacitorPlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function applyNativeSystemBars(): Promise<void> {
  if (!isNativeCapacitorPlatform()) return;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // Ignore on devices/OS versions that restrict status bar styling
  }
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
  } catch {
    // Android 15+ enforces edge-to-edge
  }
  try {
    await StatusBar.setBackgroundColor({ color: '#0B0D0C' });
  } catch {
    // Android 15+ manages bar background via edge-to-edge window
  }
}

export async function hideNativeSplash(): Promise<void> {
  if (!isNativeCapacitorPlatform()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 220 });
  } catch {
    // Ignore if splash screen was already hidden
  }
}

export function attachNativeBackButton(
  onBack: (canGoBack: boolean) => boolean,
): () => void {
  if (!isNativeCapacitorPlatform()) return () => {};
  let removed = false;
  let handle: { remove: () => Promise<void> } | null = null;

  CapApp.addListener('backButton', ({ canGoBack }) => {
    const handled = onBack(canGoBack);
    if (handled) return;
    if (canGoBack) {
      window.history.back();
    } else {
      CapApp.minimizeApp().catch(() => {
        CapApp.exitApp().catch(() => {});
      });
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

export function attachNotificationTapListener(
  onTap: (target: NotificationTapTarget, extra?: Record<string, unknown>) => void,
): () => void {
  if (!isNativeCapacitorPlatform()) return () => {};
  let removed = false;
  let handle: { remove: () => Promise<void> } | null = null;

  LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const extra = (event.notification?.extra ?? {}) as Record<string, unknown>;
    const rawTarget = typeof extra.target === 'string' ? extra.target : '';
    if (rawTarget === 'daily-review' || event.notification?.id === 4999) {
      onTap('daily-review', extra);
    } else {
      onTap('checkin', extra);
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
