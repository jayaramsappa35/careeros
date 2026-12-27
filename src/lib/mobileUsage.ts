import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeAppUsageItem {
  packageName: string;
  appName: string;
  durationMinutes: number;
  usageDate: string; // YYYY-MM-DD
  hourSlot?: number | null;
  startTime?: string;
  endTime?: string;
}

interface CareerOSUsageStatsPlugin {
  checkPermission(): Promise<{ granted: boolean }>;
  openUsageSettings(): Promise<{ opened: boolean }>;
  getDailyUsage(options: { date: string }): Promise<{ records: NativeAppUsageItem[] }>;
}

const CareerOSUsageStats = registerPlugin<CareerOSUsageStatsPlugin>('CareerOSUsageStats');

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function checkNativeUsagePermission(): Promise<'granted' | 'not-granted' | 'unavailable-web'> {
  if (!isNativeAndroid()) return 'unavailable-web';
  try {
    const res = await CareerOSUsageStats.checkPermission();
    return res.granted ? 'granted' : 'not-granted';
  } catch {
    return 'not-granted';
  }
}

export async function openNativeUsageSettings(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await CareerOSUsageStats.openUsageSettings();
    return Boolean(res.opened);
  } catch {
    return false;
  }
}

export async function fetchNativeDailyUsage(date: string): Promise<NativeAppUsageItem[]> {
  if (!isNativeAndroid()) return [];
  const res = await CareerOSUsageStats.getDailyUsage({ date });
  return Array.isArray(res?.records) ? res.records : [];
}

export const USAGE_PRIVACY_POINTS = [
  'Only aggregate foreground duration per app name and package is requested.',
  'Never collects passwords, private messages, keystrokes, browsing URLs, or screenshots.',
  'Only activates after you explicitly toggle tracking ON and approve Usage Access in Android Settings.',
  'Web browsers cannot read other apps’ usage; on web you can log manually or import a CSV/JSON export.',
] as const;

export function inferAppCategory(appName: string, packageName = ''): { category: string; isLearning: boolean } {
  const hay = `${appName} ${packageName}`.toLowerCase();
  if (/leetcode|codeforces|geeksforgeeks|hackerrank|cpp|dsa|algorithm|algoexpert/.test(hay)) {
    return { category: 'DSA', isLearning: true };
  }
  if (/chatgpt|claude|gemini|huggingface|colab|kaggle|pytorch|coursera|perplexity|openai/.test(hay)) {
    return { category: 'AI Engineering', isLearning: true };
  }
  if (/github|vscode|postman|stackoverflow|termux|mdn|replit|vercel|netlify/.test(hay)) {
    return { category: 'Full-Stack Development', isLearning: true };
  }
  if (/duolingo|elsa|cambly|grammarly|medium|substack|podcast|audible|kindle|notion|obsidian|youtube/.test(hay)) {
    if (/youtube/.test(hay)) return { category: 'Others', isLearning: false };
    return { category: 'Communication', isLearning: true };
  }
  return { category: 'Others', isLearning: false };
}

export interface ParsedImportRecord {
  usageDate: string;
  hourSlot: number | null;
  packageName: string;
  appName: string;
  category: string;
  isLearning: boolean;
  durationMinutes: number;
  source: 'automatic' | 'manual';
  clientMutationId: string;
}

/**
 * Parses a user-supplied JSON or CSV export of app usage (e.g. from Digital Wellbeing / custom sheet).
 * Always validates bounds and never invents missing durations.
 */
export function parseUsageImportText(text: string, fallbackDate: string): ParsedImportRecord[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const results: ParsedImportRecord[] = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.records) ? parsed.records : [];
    list.forEach((item: Record<string, unknown>, idx: number) => {
      const appName = String(item.appName || item.app || '').trim().slice(0, 120);
      const mins = Math.round(Number(item.durationMinutes ?? item.minutes ?? 0));
      if (!appName || !Number.isFinite(mins) || mins <= 0 || mins > 1440) return;
      const usageDate = /^\d{4}-\d{2}-\d{2}$/.test(String(item.usageDate || item.date || ''))
        ? String(item.usageDate || item.date)
        : fallbackDate;
      const packageName = String(item.packageName || '').trim().slice(0, 180);
      const inferred = inferAppCategory(appName, packageName);
      const category = typeof item.category === 'string' && item.category.trim() ? item.category.trim() : inferred.category;
      const isLearning = typeof item.isLearning === 'boolean' ? item.isLearning : inferred.isLearning;
      const rawHour = item.hourSlot !== undefined && item.hourSlot !== null ? Number(item.hourSlot) : null;
      const hourSlot = rawHour !== null && Number.isInteger(rawHour) && rawHour >= 0 && rawHour <= 23 ? rawHour : null;
      results.push({
        usageDate,
        hourSlot,
        packageName,
        appName,
        category,
        isLearning,
        durationMinutes: mins,
        source: 'automatic',
        clientMutationId: `imp-${usageDate}-${appName.toLowerCase().replace(/[^a-z0-9]/g, '')}-${hourSlot ?? 'day'}-${mins}-${idx}`,
      });
    });
    return results;
  }

  // CSV format: supports header-mapped columns (in any order) or positional rows
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim());
  const firstCols = (lines[0] || '').split(',').map((c) => c.trim().replace(/^"|"$/g, '').toLowerCase());
  const hasHeader = firstCols.some((c) => /app|duration|minutes/.test(c));
  const colIdx = (pattern: RegExp) => (hasHeader ? firstCols.findIndex((h) => pattern.test(h)) : -1);
  const hDate = colIdx(/^(usage_?date|date)$/);
  const hApp = colIdx(/^(app_?name|app|application)$/);
  const hPkg = colIdx(/^(package_?name|package|pkg)$/);
  const hMins = colIdx(/^(duration_?minutes|duration|minutes|mins)$/);
  const hCat = colIdx(/^(category|cat)$/);
  const hHour = colIdx(/^(hour_?slot|hour)$/);

  lines.forEach((line, idx) => {
    if (idx === 0 && hasHeader) return;
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    let usageDate = fallbackDate;
    let appName = '';
    let packageName = '';
    let mins = 0;
    let rawCategory = '';
    let rawHourStr: string | undefined;

    if (hasHeader && (hApp >= 0 || hMins >= 0)) {
      usageDate = hDate >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(cols[hDate] || '') ? cols[hDate] : fallbackDate;
      appName = (hApp >= 0 ? cols[hApp] : '').slice(0, 120);
      packageName = (hPkg >= 0 ? cols[hPkg] : '').slice(0, 180);
      mins = Math.round(Number(hMins >= 0 ? cols[hMins] : 0));
      rawCategory = hCat >= 0 ? cols[hCat] || '' : '';
      rawHourStr = hHour >= 0 ? cols[hHour] : undefined;
    } else {
      const isDateFirst = /^\d{4}-\d{2}-\d{2}$/.test(cols[0] || '');
      usageDate = isDateFirst ? cols[0] : fallbackDate;
      appName = (isDateFirst ? cols[1] : cols[0] || '').slice(0, 120);
      mins = Math.round(Number(isDateFirst ? cols[2] : cols[1] || 0));
      rawCategory = (isDateFirst ? cols[3] : cols[2]) || '';
      rawHourStr = isDateFirst ? cols[4] : cols[3];
    }

    if (!appName || !Number.isFinite(mins) || mins <= 0 || mins > 1440) return;
    const inferred = inferAppCategory(appName, packageName);
    const explicitCategory = rawCategory && !/^\d{4}-\d{2}-\d{2}$/.test(rawCategory) ? rawCategory.trim() : '';
    const category = explicitCategory || inferred.category;
    const isLearningFromCategory = !/^(others?|social|entertainment|gaming|distraction|reels|shorts)$/i.test(category);
    const isLearning = explicitCategory ? isLearningFromCategory : inferred.isLearning;
    const rawHour = rawHourStr !== undefined && rawHourStr !== '' ? Number(rawHourStr) : null;
    const hourSlot = rawHour !== null && Number.isInteger(rawHour) && rawHour >= 0 && rawHour <= 23 ? rawHour : null;
    results.push({
      usageDate,
      hourSlot,
      packageName,
      appName,
      category,
      isLearning,
      durationMinutes: mins,
      source: 'automatic',
      clientMutationId: `csv-${usageDate}-${appName.toLowerCase().replace(/[^a-z0-9]/g, '')}-${hourSlot ?? 'day'}-${mins}-${idx}`,
    });
  });

  return results;
}

const LAST_AUTO_USAGE_SYNC_KEY = 'careeros_last_auto_usage_sync_ms';

/**
 * Deterministic ID without duration so repeated daily/hourly automatic syncs
 * UPDATE the existing measured record instead of double-counting minutes.
 */
export function buildAutoUsageMutationId(
  usageDate: string,
  packageName: string,
  appName: string,
  hourSlot?: number | null,
): string {
  const pkgSlug = (packageName || appName).toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 64);
  return `auto-${usageDate}-${pkgSlug}-h${hourSlot ?? 'day'}`;
}

export async function runThrottledNativeUsageAutoSync(
  date: string,
  fetcher: (input: string, init?: RequestInit) => Promise<Response>,
  minIntervalMs = 5 * 60 * 1000,
): Promise<{ synced: boolean; count: number }> {
  if (!isNativeAndroid()) return { synced: false, count: 0 };
  try {
    const last = Number(localStorage.getItem(LAST_AUTO_USAGE_SYNC_KEY) || '0');
    if (Number.isFinite(last) && Date.now() - last < minIntervalMs) {
      return { synced: false, count: 0 };
    }
    const perm = await checkNativeUsagePermission();
    if (perm !== 'granted') return { synced: false, count: 0 };
    const items = await fetchNativeDailyUsage(date);
    if (items.length === 0) return { synced: false, count: 0 };
    const records = items.map((it) => {
      const inferred = inferAppCategory(it.appName, it.packageName);
      return {
        usageDate: it.usageDate || date,
        hourSlot: typeof it.hourSlot === 'number' ? it.hourSlot : null,
        packageName: it.packageName,
        appName: it.appName,
        category: inferred.category,
        isLearning: inferred.isLearning,
        durationMinutes: Math.max(1, Math.min(1440, Math.round(it.durationMinutes))),
        startTime: it.startTime || '',
        endTime: it.endTime || '',
        source: 'automatic' as const,
        clientMutationId: buildAutoUsageMutationId(
          it.usageDate || date,
          it.packageName,
          it.appName,
          typeof it.hourSlot === 'number' ? it.hourSlot : null,
        ),
      };
    });
    const res = await fetcher('/api/v1/mobile-usage/sync-batch', {
      method: 'POST',
      body: JSON.stringify({ records }),
    });
    if (res.ok) {
      localStorage.setItem(LAST_AUTO_USAGE_SYNC_KEY, String(Date.now()));
      return { synced: true, count: records.length };
    }
    return { synced: false, count: 0 };
  } catch {
    return { synced: false, count: 0 };
  }
}

