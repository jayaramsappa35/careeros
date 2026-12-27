import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { getIstNowParts } from './timeTrackerUtils.ts';

export type GuardianMode = 'off' | 'nudge' | 'shield' | 'lockdown';

export interface GuardedAppRule {
  id: string;
  appName: string;
  packageName: string;
  enabled: boolean;
}

export interface FocusGuardianConfig {
  mode: GuardianMode;
  graceMinutes: number;
  distractionBudgetMinutes: number;
  guardedApps: GuardedAppRule[];
  statsDate: string;
  rescuesCount: number;
  passesCount: number;
  minutesSaved: number;
  lastPassReason: string;
  lastRescueApp: string;
  activePassUntilMs: number | null;
}

export interface NativeRescueLaunchPayload {
  openRescue: boolean;
  appName?: string;
  packageName?: string;
  continuousMinutes?: number;
  mode?: GuardianMode;
  reason?: string;
  triggeredAtMs?: number;
}

export const GUARDIAN_RESERVED_KEY = '__careeros_focus_guardian__';
export const OPEN_RESCUE_EVENT = 'careeros-open-rescue';

export const POPULAR_DISTRACTION_PRESETS: Array<{ appName: string; packageName: string }> = [
  { appName: 'Instagram', packageName: 'com.instagram.android' },
  { appName: 'YouTube', packageName: 'com.google.android.youtube' },
  { appName: 'X / Twitter', packageName: 'com.twitter.android' },
  { appName: 'Reddit', packageName: 'com.reddit.frontpage' },
  { appName: 'Facebook', packageName: 'com.facebook.katana' },
  { appName: 'Snapchat', packageName: 'com.snapchat.android' },
  { appName: 'Netflix', packageName: 'com.netflix.mediaclient' },
  { appName: 'TikTok', packageName: 'com.zhiliaoapp.musically' },
  { appName: 'WhatsApp', packageName: 'com.whatsapp' },
  { appName: 'BGMI / Games', packageName: 'com.pubg.imobile' },
];

export const DEFAULT_GUARDIAN_CONFIG: FocusGuardianConfig = {
  mode: 'off',
  graceMinutes: 3,
  distractionBudgetMinutes: 45,
  guardedApps: POPULAR_DISTRACTION_PRESETS.slice(0, 8).map((p, idx) => ({
    id: `preset-${idx}-${p.appName.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    appName: p.appName,
    packageName: p.packageName,
    enabled: idx < 6,
  })),
  statsDate: '',
  rescuesCount: 0,
  passesCount: 0,
  minutesSaved: 0,
  lastPassReason: '',
  lastRescueApp: '',
  activePassUntilMs: null,
};

export function normalizeGuardianConfig(raw: unknown, todayDate?: string): FocusGuardianConfig {
  const today = todayDate || getIstNowParts().date;
  const obj = raw && typeof raw === 'object' ? (raw as Partial<FocusGuardianConfig>) : {};
  const mode: GuardianMode =
    obj.mode === 'nudge' || obj.mode === 'shield' || obj.mode === 'lockdown' || obj.mode === 'off'
      ? obj.mode
      : 'off';
  const graceMinutes = Math.max(1, Math.min(30, Math.round(Number(obj.graceMinutes) || 3)));
  const distractionBudgetMinutes = Math.max(
    10,
    Math.min(480, Math.round(Number(obj.distractionBudgetMinutes) || 45)),
  );
  const guardedApps: GuardedAppRule[] = Array.isArray(obj.guardedApps)
    ? obj.guardedApps
        .filter((g) => g && typeof g === 'object' && typeof g.appName === 'string' && g.appName.trim())
        .slice(0, 40)
        .map((g, idx) => ({
          id: typeof g.id === 'string' && g.id.trim() ? g.id : `app-${idx}-${g.appName.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
          appName: g.appName.trim().slice(0, 60),
          packageName: typeof g.packageName === 'string' ? g.packageName.trim().slice(0, 140) : '',
          enabled: Boolean(g.enabled),
        }))
    : DEFAULT_GUARDIAN_CONFIG.guardedApps;

  const sameDay = obj.statsDate === today;
  return {
    mode,
    graceMinutes,
    distractionBudgetMinutes,
    guardedApps,
    statsDate: today,
    rescuesCount: sameDay ? Math.max(0, Math.round(Number(obj.rescuesCount) || 0)) : 0,
    passesCount: sameDay ? Math.max(0, Math.round(Number(obj.passesCount) || 0)) : 0,
    minutesSaved: sameDay ? Math.max(0, Math.round(Number(obj.minutesSaved) || 0)) : 0,
    lastPassReason: sameDay && typeof obj.lastPassReason === 'string' ? obj.lastPassReason.slice(0, 160) : '',
    lastRescueApp: sameDay && typeof obj.lastRescueApp === 'string' ? obj.lastRescueApp.slice(0, 80) : '',
    activePassUntilMs:
      typeof obj.activePassUntilMs === 'number' && obj.activePassUntilMs > Date.now()
        ? obj.activePassUntilMs
        : null,
  };
}

export function extractGuardianAndRules(rawRulesJson: unknown, todayDate?: string): {
  appCategoryRules: Record<string, { category: string; isLearning: boolean }>;
  guardianConfig: FocusGuardianConfig;
} {
  const source =
    rawRulesJson && typeof rawRulesJson === 'object' && !Array.isArray(rawRulesJson)
      ? (rawRulesJson as Record<string, unknown>)
      : {};
  const appCategoryRules: Record<string, { category: string; isLearning: boolean }> = {};
  for (const [k, v] of Object.entries(source)) {
    if (k === GUARDIAN_RESERVED_KEY) continue;
    if (v && typeof v === 'object' && typeof (v as { category?: unknown }).category === 'string') {
      const entry = v as { category: string; isLearning?: unknown };
      appCategoryRules[k] = {
        category: entry.category,
        isLearning: Boolean(entry.isLearning),
      };
    }
  }
  return {
    appCategoryRules,
    guardianConfig: normalizeGuardianConfig(source[GUARDIAN_RESERVED_KEY], todayDate),
  };
}

/**
 * Computes a transparent 0-100 Focus Score based strictly on real measured/logged minutes and rescues.
 */
export function computeFocusScore(params: {
  learningMinutes: number;
  nonLearningMinutes: number;
  distractionBudgetMinutes: number;
  rescuesCount: number;
  passesCount: number;
}): { score: number; grade: 'Locked In' | 'Steady' | 'At Risk' | 'Rescue Needed'; tone: 'lime' | 'amber' | 'coral' } {
  const { learningMinutes, nonLearningMinutes, distractionBudgetMinutes, rescuesCount, passesCount } = params;
  const total = learningMinutes + nonLearningMinutes;
  let score = 70;
  if (total > 0) {
    const learnRatio = learningMinutes / total;
    score = Math.round(learnRatio * 75 + 20);
  }
  if (nonLearningMinutes > distractionBudgetMinutes) {
    const overPct = (nonLearningMinutes - distractionBudgetMinutes) / Math.max(1, distractionBudgetMinutes);
    score -= Math.min(40, Math.round(overPct * 35));
  }
  score += Math.min(15, rescuesCount * 5);
  score -= Math.min(20, passesCount * 4);
  score = Math.max(5, Math.min(100, score));

  if (score >= 80) return { score, grade: 'Locked In', tone: 'lime' };
  if (score >= 58) return { score, grade: 'Steady', tone: 'lime' };
  if (score >= 38) return { score, grade: 'At Risk', tone: 'amber' };
  return { score, grade: 'Rescue Needed', tone: 'coral' };
}

export function triggerInAppRescue(payload?: Partial<NativeRescueLaunchPayload>): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<NativeRescueLaunchPayload>(OPEN_RESCUE_EVENT, {
      detail: {
        openRescue: true,
        appName: payload?.appName || 'Distraction check',
        packageName: payload?.packageName || '',
        continuousMinutes: payload?.continuousMinutes ?? 0,
        mode: payload?.mode || 'shield',
        reason: payload?.reason || 'manual_rescue',
        triggeredAtMs: Date.now(),
      },
    }),
  );
}

interface CareerOSFocusGuardianPlugin {
  getStatus(): Promise<{
    supported: boolean;
    running: boolean;
    mode: string;
    graceMinutes: number;
    hasUsageAccess: boolean;
    canDrawOverlays: boolean;
  }>;
  configureAndStart(options: {
    mode: GuardianMode;
    graceMinutes: number;
    dailyScreenLimitMinutes: number;
    distractionBudgetMinutes: number;
    guardedPackages: string[];
    guardedNames: Record<string, string>;
  }): Promise<{ running: boolean; mode: string }>;
  stop(): Promise<{ running: boolean }>;
  grantTemporaryPass(options: { minutes: number; reason: string }): Promise<{ ok: boolean; untilMs: number }>;
  consumePendingRescue(): Promise<NativeRescueLaunchPayload>;
  testRescueNow(options?: { appName?: string; delaySeconds?: number }): Promise<{ scheduled: boolean }>;
  addListener(
    eventName: 'rescueLaunch',
    listenerFunc: (data: NativeRescueLaunchPayload) => void,
  ): Promise<PluginListenerHandle>;
}

const CareerOSFocusGuardian = registerPlugin<CareerOSFocusGuardianPlugin>('CareerOSFocusGuardian');

function isAndroidNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function getNativeGuardianStatus(): Promise<{
  available: boolean;
  running: boolean;
  hasUsageAccess: boolean;
  canDrawOverlays: boolean;
}> {
  if (!isAndroidNative()) {
    return { available: false, running: false, hasUsageAccess: false, canDrawOverlays: false };
  }
  try {
    const res = await CareerOSFocusGuardian.getStatus();
    return {
      available: Boolean(res?.supported),
      running: Boolean(res?.running),
      hasUsageAccess: Boolean(res?.hasUsageAccess),
      canDrawOverlays: Boolean(res?.canDrawOverlays),
    };
  } catch {
    // Older APK shell without CareerOSFocusGuardian plugin — gracefully report unavailable
    return { available: false, running: false, hasUsageAccess: false, canDrawOverlays: false };
  }
}

export async function syncNativeGuardianConfig(
  config: FocusGuardianConfig,
  dailyScreenLimitMinutes: number,
): Promise<boolean> {
  if (!isAndroidNative()) return false;
  try {
    if (config.mode === 'off') {
      await CareerOSFocusGuardian.stop();
      return true;
    }
    const enabled = config.guardedApps.filter((a) => a.enabled && a.packageName.trim());
    const guardedPackages = enabled.map((a) => a.packageName.trim());
    const guardedNames: Record<string, string> = {};
    for (const a of enabled) {
      guardedNames[a.packageName.trim()] = a.appName;
    }
    await CareerOSFocusGuardian.configureAndStart({
      mode: config.mode,
      graceMinutes: config.graceMinutes,
      dailyScreenLimitMinutes,
      distractionBudgetMinutes: config.distractionBudgetMinutes,
      guardedPackages,
      guardedNames,
    });
    return true;
  } catch {
    return false;
  }
}

export async function grantNativeTemporaryPass(minutes: number, reason: string): Promise<number | null> {
  if (!isAndroidNative()) return null;
  try {
    const res = await CareerOSFocusGuardian.grantTemporaryPass({ minutes, reason });
    return typeof res?.untilMs === 'number' ? res.untilMs : null;
  } catch {
    return null;
  }
}

export async function consumePendingRescueLaunch(): Promise<NativeRescueLaunchPayload | null> {
  if (!isAndroidNative()) return null;
  try {
    const payload = await CareerOSFocusGuardian.consumePendingRescue();
    return payload?.openRescue ? payload : null;
  } catch {
    return null;
  }
}

export function attachNativeRescueListener(
  onRescue: (payload: NativeRescueLaunchPayload) => void,
): () => void {
  if (!isAndroidNative()) return () => {};
  let removed = false;
  let handle: PluginListenerHandle | null = null;

  CareerOSFocusGuardian.addListener('rescueLaunch', (payload) => {
    if (payload?.openRescue) {
      onRescue(payload);
    }
  })
    .then((h) => {
      if (removed) h.remove().catch(() => {});
      else handle = h;
    })
    .catch(() => {});

  return () => {
    removed = true;
    handle?.remove().catch(() => {});
  };
}

export async function triggerNativeRescueTest(appName = 'Instagram', delaySeconds = 2): Promise<boolean> {
  if (!isAndroidNative()) return false;
  try {
    const res = await CareerOSFocusGuardian.testRescueNow({ appName, delaySeconds });
    return Boolean(res?.scheduled);
  } catch {
    return false;
  }
}
