import { authFetch } from './firebase.ts';
import {
  cacheTimeTrackerDay,
  createTtMutationId,
  getCachedTimeTrackerDay,
  saveOfflineEntryLocally,
} from './timeTrackerOffline.ts';
import { getIstNowParts } from './timeTrackerUtils.ts';
import { ACTIVITY_CATEGORIES, type ActivityCategory, type TimeTrackerDayResponse } from '../types/timeTracker.ts';

export function normalizeToFixedCategory(
  rawCategory?: string | null,
  hintText?: string | null,
): ActivityCategory {
  const clean = (rawCategory || '').trim();
  if ((ACTIVITY_CATEGORIES as readonly string[]).includes(clean)) {
    return clean as ActivityCategory;
  }

  const lower = clean.toLowerCase();
  const hint = (hintText || '').toLowerCase();

  if (lower === 'dsa' || /\b(dsa|c\+\+|cpp|leetcode|array|tree|graph|dp|algorithm|sorting|binary search)\b/.test(hint)) {
    return 'DSA';
  }
  if (
    lower === 'communication' ||
    /\b(english|speaking|vocabulary|gd|jam|presentation|fluency|communication|interview prep)\b/.test(hint)
  ) {
    return 'Communication';
  }
  if (
    lower === 'coding' ||
    lower === 'projects' ||
    lower === 'project' ||
    /\b(react|node|express|mongodb|mern|html|css|typescript|javascript|frontend|backend|fullstack|full-stack|api|sql)\b/.test(hint)
  ) {
    return 'Full-Stack Development';
  }
  if (
    lower === 'learning' ||
    lower === 'research' ||
    lower === 'study' ||
    lower === 'reading' ||
    /\b(python|machine learning|deep learning|rag|agent|llm|ai|neural|transformer|ml)\b/.test(hint)
  ) {
    return 'AI Engineering';
  }
  return 'Others';
}

export function parseHourSlotFromWindow(windowStart?: string | null, fallbackHour?: number): number {
  if (windowStart) {
    const match = windowStart.trim().match(/^(\d{1,2}):/);
    if (match) {
      const hr = Number(match[1]);
      if (Number.isInteger(hr) && hr >= 0 && hr <= 23) return hr;
    }
  }
  if (typeof fallbackHour === 'number' && Number.isInteger(fallbackHour)) {
    return Math.max(0, Math.min(23, fallbackHour));
  }
  return getIstNowParts().hour;
}

export async function syncBlockToTimeTracker(params: {
  userId: string | null;
  entryDate?: string;
  hourSlot?: number;
  category: ActivityCategory;
  activityName: string;
  description?: string;
  durationMinutes: number;
  linkedConceptId?: string | null;
  clientMutationIdPrefix?: string;
  source?: 'manual' | 'automatic';
}): Promise<{ syncedMinutes: number; appliedGoalUpdate: boolean; skippedReason?: string }> {
  const nowIst = getIstNowParts();
  const entryDate = params.entryDate || nowIst.date;
  const requestedSlot =
    typeof params.hourSlot === 'number'
      ? Math.max(0, Math.min(23, Math.floor(params.hourSlot)))
      : nowIst.hour;
  const totalMins = Math.max(1, Math.min(240, Math.round(params.durationMinutes)));
  const cleanName = params.activityName.trim().slice(0, 140) || `${params.category} session`;
  const cleanDesc = (params.description || '').trim().slice(0, 1200);
  const conceptId = params.category === 'Others' ? null : params.linkedConceptId || null;

  let dayData: TimeTrackerDayResponse | null = await getCachedTimeTrackerDay(params.userId, entryDate);
  const online = typeof navigator === 'undefined' || navigator.onLine;

  if (online) {
    try {
      const dayRes = await authFetch(`/api/v1/time-tracker/day?date=${encodeURIComponent(entryDate)}`);
      if (dayRes.ok && dayRes.headers.get('x-careeros-source') !== 'local-db') {
        const remote = (await dayRes.json()) as TimeTrackerDayResponse;
        dayData = remote;
        await cacheTimeTrackerDay(params.userId, remote);
      }
    } catch {
      // Fall back cleanly to cached snapshot
    }
  }

  // Pick a target slot with capacity (prefer requestedSlot, then overflow forward/backward cleanly if full)
  const slotRemaining = (slot: number): number => {
    const s = dayData?.slots.find((item) => item.hourSlot === slot);
    return s ? s.remainingMinutes : 60;
  };

  let remainingToLog = totalMins;
  let syncedMinutes = 0;
  let appliedGoalUpdate = false;

  const candidateSlots: number[] = [requestedSlot];
  if (totalMins > slotRemaining(requestedSlot)) {
    if (requestedSlot + 1 <= 23 && (entryDate < nowIst.date || requestedSlot + 1 <= nowIst.hour)) {
      candidateSlots.push(requestedSlot + 1);
    } else if (requestedSlot - 1 >= 0) {
      candidateSlots.push(requestedSlot - 1);
    }
  }

  for (let i = 0; i < candidateSlots.length && remainingToLog > 0; i++) {
    const slot = candidateSlots[i];
    const cap = slotRemaining(slot);
    if (cap <= 0) continue;

    const chunkMins = Math.min(remainingToLog, cap);
    const mutId = `${params.clientMutationIdPrefix || createTtMutationId('sync')}-h${slot}`;
    const payload = {
      entryDate,
      hourSlot: slot,
      category: params.category,
      activityName: cleanName,
      description: cleanDesc,
      durationMinutes: chunkMins,
      linkedConceptId: conceptId,
      source: params.source || 'manual',
      clientMutationId: mutId,
    };

    if (online) {
      try {
        const res = await authFetch('/api/v1/time-tracker/entries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok && res.headers.get('x-careeros-source') !== 'local-db') {
          syncedMinutes += chunkMins;
          remainingToLog -= chunkMins;
          if (params.category !== 'Others') {
            appliedGoalUpdate = true;
          }
          continue;
        }
        if (res.status >= 400 && res.status < 500) {
          continue;
        }
      } catch {
        // Network error -> save offline
      }
    }

    dayData = await saveOfflineEntryLocally({
      userId: params.userId,
      base: dayData,
      entryDate,
      hourSlot: slot,
      category: params.category,
      activityName: cleanName,
      description: cleanDesc,
      durationMinutes: chunkMins,
      linkedConceptId: conceptId,
      clientMutationId: mutId,
    });
    syncedMinutes += chunkMins;
    remainingToLog -= chunkMins;
  }

  if (syncedMinutes > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('careeros-time-tracker-updated'));
  }

  return {
    syncedMinutes,
    appliedGoalUpdate,
    skippedReason: syncedMinutes === 0 ? 'Target hour slot is already full (60/60m)' : undefined,
  };
}
