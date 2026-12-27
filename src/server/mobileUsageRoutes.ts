import { Router, type Response } from 'express';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { mobileUsageRecords, mobileUsageSettings } from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { getDateRangeForPeriod, getIstNowParts } from '../lib/timeTrackerUtils.ts';
import {
  GUARDIAN_RESERVED_KEY,
  extractGuardianAndRules,
  normalizeGuardianConfig,
} from '../lib/nativeGuardian.ts';

export const mobileUsageRouter = Router();

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.');

const recordSchema = z.object({
  usageDate: dateSchema,
  hourSlot: z.number().int().min(0).max(23).nullable().optional(),
  packageName: z.string().trim().max(180).default(''),
  appName: z.string().trim().min(1, 'App name is required.').max(120),
  category: z.string().trim().min(1).max(80).default('Others'),
  isLearning: z.boolean().default(false),
  durationMinutes: z.number().int().min(1, 'Duration must be at least 1 minute.').max(1440),
  startTime: z.string().regex(/^(\d{2}:\d{2})?$/).default(''),
  endTime: z.string().regex(/^(\d{2}:\d{2})?$/).default(''),
  source: z.enum(['automatic', 'manual']).default('manual'),
  notes: z.string().trim().max(1000).default(''),
  linkedGoalId: z.string().uuid().nullable().optional(),
  clientMutationId: z.string().trim().max(120).optional(),
});

const guardianAppSchema = z.object({
  id: z.string().max(120),
  appName: z.string().trim().min(1).max(60),
  packageName: z.string().trim().max(140).default(''),
  enabled: z.boolean(),
});

const guardianConfigSchema = z.object({
  mode: z.enum(['off', 'nudge', 'shield', 'lockdown']).optional(),
  graceMinutes: z.number().int().min(1).max(30).optional(),
  distractionBudgetMinutes: z.number().int().min(10).max(480).optional(),
  guardedApps: z.array(guardianAppSchema).max(40).optional(),
  statsDate: z.string().max(16).optional(),
  rescuesCount: z.number().int().min(0).max(999).optional(),
  passesCount: z.number().int().min(0).max(999).optional(),
  minutesSaved: z.number().int().min(0).max(5000).optional(),
  lastPassReason: z.string().max(160).optional(),
  lastRescueApp: z.string().max(80).optional(),
  activePassUntilMs: z.number().nullable().optional(),
});

const settingsSchema = z.object({
  trackingEnabled: z.boolean().optional(),
  permissionStatus: z.enum(['granted', 'not-granted', 'unavailable-web']).optional(),
  autoSyncEnabled: z.boolean().optional(),
  dailyScreenLimitMinutes: z.number().int().min(15).max(1440).optional(),
  appCategoryRules: z
    .record(
      z.string().max(180),
      z.object({
        category: z.string().min(1).max(80),
        isLearning: z.boolean(),
      }),
    )
    .optional(),
  guardianConfig: guardianConfigSchema.optional(),
});

function handleError(res: Response, err: unknown, msg: string) {
  console.error(msg, err);
  res.status(500).json({ error: msg });
}

function defaultIsLearning(category: string): boolean {
  const lower = category.toLowerCase();
  return lower !== 'others' && lower !== 'social' && lower !== 'entertainment' && lower !== 'gaming';
}

function scopeMutationId(userId: string, rawId?: string | null): string | null {
  const trimmed = (rawId || '').trim();
  if (!trimmed) return null;
  return `${userId}:${trimmed}`;
}

// ── GET /api/v1/mobile-usage/summary?period=daily|weekly&date=YYYY-MM-DD ────
mobileUsageRouter.get('/mobile-usage/summary', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const nowIst = getIstNowParts();
    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : nowIst.date;
    const parsedDate = dateSchema.safeParse(rawDate);
    const anchorDate = parsedDate.success ? parsedDate.data : nowIst.date;
    const period: 'daily' | 'weekly' = req.query.period === 'weekly' ? 'weekly' : 'daily';
    const range = getDateRangeForPeriod(period, anchorDate);

    const [settingsRows, recordRows] = await Promise.all([
      db.select().from(mobileUsageSettings).where(eq(mobileUsageSettings.userId, userId)).limit(1),
      db
        .select()
        .from(mobileUsageRecords)
        .where(
          and(
            eq(mobileUsageRecords.userId, userId),
            gte(mobileUsageRecords.usageDate, range.start),
            lte(mobileUsageRecords.usageDate, range.end),
          ),
        )
        .orderBy(desc(mobileUsageRecords.usageDate), desc(mobileUsageRecords.durationMinutes)),
    ]);

    let totalMinutes = 0;
    let learningMinutes = 0;
    let nonLearningMinutes = 0;
    let automaticMinutes = 0;
    let manualMinutes = 0;

    const appMap = new Map<
      string,
      {
        appName: string;
        packageName: string;
        category: string;
        isLearning: boolean;
        minutes: number;
        automaticMinutes: number;
        manualMinutes: number;
      }
    >();
    const hourlyMap = new Map<number, { hourSlot: number; learningMinutes: number; nonLearningMinutes: number; totalMinutes: number }>();
    for (let h = 0; h < 24; h++) {
      hourlyMap.set(h, { hourSlot: h, learningMinutes: 0, nonLearningMinutes: 0, totalMinutes: 0 });
    }
    const categoryMap = new Map<string, { category: string; minutes: number; isLearning: boolean }>();
    const dailyMap = new Map<string, { date: string; label: string; learningMinutes: number; nonLearningMinutes: number; totalMinutes: number }>();
    for (const d of range.dates) {
      dailyMap.set(d, {
        date: d,
        label: d.slice(5).replace('-', '/'),
        learningMinutes: 0,
        nonLearningMinutes: 0,
        totalMinutes: 0,
      });
    }

    for (const r of recordRows) {
      const m = Math.max(0, r.durationMinutes);
      totalMinutes += m;
      if (r.isLearning) learningMinutes += m;
      else nonLearningMinutes += m;
      if (r.source === 'automatic') automaticMinutes += m;
      else manualMinutes += m;

      const appKey = (r.packageName || r.appName).toLowerCase();
      const existingApp = appMap.get(appKey) || {
        appName: r.appName,
        packageName: r.packageName,
        category: r.category,
        isLearning: r.isLearning,
        minutes: 0,
        automaticMinutes: 0,
        manualMinutes: 0,
      };
      existingApp.minutes += m;
      if (r.source === 'automatic') existingApp.automaticMinutes += m;
      else existingApp.manualMinutes += m;
      appMap.set(appKey, existingApp);

      const catEntry = categoryMap.get(r.category) || {
        category: r.category,
        minutes: 0,
        isLearning: r.isLearning,
      };
      catEntry.minutes += m;
      categoryMap.set(r.category, catEntry);

      if (r.hourSlot !== null && r.hourSlot >= 0 && r.hourSlot <= 23) {
        const hp = hourlyMap.get(r.hourSlot)!;
        hp.totalMinutes += m;
        if (r.isLearning) hp.learningMinutes += m;
        else hp.nonLearningMinutes += m;
      }

      const dp = dailyMap.get(r.usageDate);
      if (dp) {
        dp.totalMinutes += m;
        if (r.isLearning) dp.learningMinutes += m;
        else dp.nonLearningMinutes += m;
      }
    }

    const s = settingsRows[0];
    const extracted = extractGuardianAndRules(s?.appCategoryRulesJson, nowIst.date);
    res.json({
      period,
      anchorDate,
      rangeStart: range.start,
      rangeEnd: range.end,
      settings: {
        trackingEnabled: Boolean(s?.trackingEnabled),
        permissionStatus: s?.permissionStatus || 'not-granted',
        autoSyncEnabled: Boolean(s?.autoSyncEnabled),
        dailyScreenLimitMinutes: s?.dailyScreenLimitMinutes ?? 180,
        appCategoryRules: extracted.appCategoryRules,
        guardianConfig: extracted.guardianConfig,
        lastSyncedAt: s?.lastSyncedAt ? s.lastSyncedAt.toISOString() : null,
      },
      totals: {
        totalMinutes,
        learningMinutes,
        nonLearningMinutes,
        automaticMinutes,
        manualMinutes,
        learningPct: totalMinutes > 0 ? Math.round((learningMinutes / totalMinutes) * 100) : 0,
      },
      byApp: Array.from(appMap.values()).sort((a, b) => b.minutes - a.minutes),
      byCategory: Array.from(categoryMap.values()).sort((a, b) => b.minutes - a.minutes),
      hourlySeries: Array.from(hourlyMap.values()),
      dailySeries: range.dates.map((d) => dailyMap.get(d)!),
      records: recordRows.map((r) => ({
        id: r.id,
        usageDate: r.usageDate,
        hourSlot: r.hourSlot,
        packageName: r.packageName,
        appName: r.appName,
        category: r.category,
        isLearning: r.isLearning,
        durationMinutes: r.durationMinutes,
        startTime: r.startTime,
        endTime: r.endTime,
        source: r.source === 'automatic' ? 'automatic' : 'manual',
        notes: r.notes,
        linkedGoalId: r.linkedGoalId,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    handleError(res, err, 'Failed to load mobile usage summary.');
  }
});

// ── PUT /api/v1/mobile-usage/settings ────────────────────────────────────────
mobileUsageRouter.put('/mobile-usage/settings', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(mobileUsageSettings)
      .where(eq(mobileUsageSettings.userId, userId))
      .limit(1);

    const todayDate = getIstNowParts().date;
    const prevExtracted = extractGuardianAndRules(existing?.appCategoryRulesJson, todayDate);
    const mergedRules = parsed.data.appCategoryRules ?? prevExtracted.appCategoryRules;
    const mergedGuardian = parsed.data.guardianConfig
      ? normalizeGuardianConfig({ ...prevExtracted.guardianConfig, ...parsed.data.guardianConfig }, todayDate)
      : prevExtracted.guardianConfig;
    const storedRulesJson: Record<string, unknown> = {
      ...mergedRules,
      [GUARDIAN_RESERVED_KEY]: mergedGuardian,
    };

    const next = {
      trackingEnabled: parsed.data.trackingEnabled ?? existing?.trackingEnabled ?? false,
      permissionStatus: parsed.data.permissionStatus ?? existing?.permissionStatus ?? 'not-granted',
      autoSyncEnabled: parsed.data.autoSyncEnabled ?? existing?.autoSyncEnabled ?? false,
      dailyScreenLimitMinutes: parsed.data.dailyScreenLimitMinutes ?? existing?.dailyScreenLimitMinutes ?? 180,
      appCategoryRulesJson: storedRulesJson,
      updatedAt: new Date(),
    };

    const [saved] = await db
      .insert(mobileUsageSettings)
      .values({ userId, ...next })
      .onConflictDoUpdate({
        target: mobileUsageSettings.userId,
        set: next,
      })
      .returning();

    const savedExtracted = extractGuardianAndRules(saved.appCategoryRulesJson, todayDate);
    res.json({
      settings: {
        trackingEnabled: saved.trackingEnabled,
        permissionStatus: saved.permissionStatus,
        autoSyncEnabled: saved.autoSyncEnabled,
        dailyScreenLimitMinutes: saved.dailyScreenLimitMinutes,
        appCategoryRules: savedExtracted.appCategoryRules,
        guardianConfig: savedExtracted.guardianConfig,
        lastSyncedAt: saved.lastSyncedAt ? saved.lastSyncedAt.toISOString() : null,
      },
    });
  } catch (err) {
    handleError(res, err, 'Failed to update mobile usage settings.');
  }
});

// ── POST /api/v1/mobile-usage/records ────────────────────────────────────────
mobileUsageRouter.post('/mobile-usage/records', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = recordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid mobile usage record.' });
      return;
    }
    const d = parsed.data;
    const scopedMutId = scopeMutationId(userId, d.clientMutationId);
    if (scopedMutId) {
      const [existing] = await db
        .select()
        .from(mobileUsageRecords)
        .where(
          and(
            eq(mobileUsageRecords.userId, userId),
            eq(mobileUsageRecords.clientMutationId, scopedMutId),
          ),
        )
        .limit(1);
      if (existing) {
        res.json({ record: existing, deduplicated: true });
        return;
      }
    }

    const [created] = await db
      .insert(mobileUsageRecords)
      .values({
        userId,
        usageDate: d.usageDate,
        hourSlot: d.hourSlot ?? null,
        packageName: d.packageName,
        appName: d.appName,
        category: d.category,
        isLearning: d.isLearning,
        durationMinutes: d.durationMinutes,
        startTime: d.startTime,
        endTime: d.endTime,
        source: d.source,
        notes: d.notes,
        linkedGoalId: d.linkedGoalId ?? null,
        clientMutationId: scopedMutId,
      })
      .returning();

    res.status(201).json({ record: created });
  } catch (err) {
    handleError(res, err, 'Failed to save mobile usage record.');
  }
});

// ── POST /api/v1/mobile-usage/guardian/event (atomic counter increment) ─────
const guardianEventSchema = z.object({
  type: z.enum(['rescue', 'pass']),
  minutesSaved: z.number().int().min(0).max(240).optional(),
  appName: z.string().trim().max(80).optional(),
  passReason: z.string().trim().max(160).optional(),
  activePassUntilMs: z.number().nullable().optional(),
});

mobileUsageRouter.post('/mobile-usage/guardian/event', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = guardianEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid guardian event payload.' });
      return;
    }
    const todayDate = getIstNowParts().date;
    const savedConfig = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(mobileUsageSettings)
        .where(eq(mobileUsageSettings.userId, userId))
        .limit(1);
      const extracted = extractGuardianAndRules(existing?.appCategoryRulesJson, todayDate);
      const base = extracted.guardianConfig;
      const nextGuardian =
        parsed.data.type === 'rescue'
          ? normalizeGuardianConfig(
              {
                ...base,
                statsDate: todayDate,
                rescuesCount: (base.rescuesCount || 0) + 1,
                minutesSaved: (base.minutesSaved || 0) + (parsed.data.minutesSaved ?? 15),
                lastRescueApp: parsed.data.appName || base.lastRescueApp || 'Distraction',
              },
              todayDate,
            )
          : normalizeGuardianConfig(
              {
                ...base,
                statsDate: todayDate,
                passesCount: (base.passesCount || 0) + 1,
                lastPassReason: parsed.data.passReason || base.lastPassReason || '',
                lastRescueApp: parsed.data.appName || base.lastRescueApp || 'Distraction',
                activePassUntilMs:
                  parsed.data.activePassUntilMs !== undefined
                    ? parsed.data.activePassUntilMs
                    : Date.now() + 5 * 60 * 1000,
              },
              todayDate,
            );
      const nextRulesJson: Record<string, unknown> = {
        ...extracted.appCategoryRules,
        [GUARDIAN_RESERVED_KEY]: nextGuardian,
      };
      await tx
        .insert(mobileUsageSettings)
        .values({
          userId,
          trackingEnabled: existing?.trackingEnabled ?? false,
          permissionStatus: existing?.permissionStatus ?? 'not-granted',
          autoSyncEnabled: existing?.autoSyncEnabled ?? false,
          dailyScreenLimitMinutes: existing?.dailyScreenLimitMinutes ?? 180,
          appCategoryRulesJson: nextRulesJson,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: mobileUsageSettings.userId,
          set: { appCategoryRulesJson: nextRulesJson, updatedAt: new Date() },
        });
      return nextGuardian;
    });
    res.json({ guardianConfig: savedConfig });
  } catch (err) {
    handleError(res, err, 'Failed to record guardian event.');
  }
});

// ── POST /api/v1/mobile-usage/sync-batch (from Android UsageStats or CSV) ───
const syncBatchSchema = z.object({
  records: z.array(recordSchema).min(1).max(500),
});

mobileUsageRouter.post('/mobile-usage/sync-batch', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = syncBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid batch payload.' });
      return;
    }

    const [settings] = await db
      .select({ appCategoryRulesJson: mobileUsageSettings.appCategoryRulesJson })
      .from(mobileUsageSettings)
      .where(eq(mobileUsageSettings.userId, userId))
      .limit(1);
    const extracted = extractGuardianAndRules(settings?.appCategoryRulesJson);
    const rules = extracted.appCategoryRules;

    let inserted = 0;
    let skipped = 0;
    let updated = 0;

    for (const d of parsed.data.records) {
      const rule = d.packageName ? rules[d.packageName] : undefined;
      const category = rule?.category || d.category || 'Others';
      const isLearning = rule ? rule.isLearning : (d.isLearning ?? defaultIsLearning(category));

      const scopedMutId = scopeMutationId(userId, d.clientMutationId);
      if (scopedMutId) {
        const [dup] = await db
          .select({ id: mobileUsageRecords.id, durationMinutes: mobileUsageRecords.durationMinutes })
          .from(mobileUsageRecords)
          .where(
            and(
              eq(mobileUsageRecords.userId, userId),
              eq(mobileUsageRecords.clientMutationId, scopedMutId),
            ),
          )
          .limit(1);
        if (dup) {
          if (d.source === 'automatic' && d.durationMinutes !== dup.durationMinutes) {
            await db
              .update(mobileUsageRecords)
              .set({
                durationMinutes: d.durationMinutes,
                category,
                isLearning,
                startTime: d.startTime,
                endTime: d.endTime,
                updatedAt: new Date(),
              })
              .where(and(eq(mobileUsageRecords.id, dup.id), eq(mobileUsageRecords.userId, userId)));
            updated++;
          } else {
            skipped++;
          }
          continue;
        }
      }

      const [insertedRow] = await db
        .insert(mobileUsageRecords)
        .values({
          userId,
          usageDate: d.usageDate,
          hourSlot: d.hourSlot ?? null,
          packageName: d.packageName,
          appName: d.appName,
          category,
          isLearning,
          durationMinutes: d.durationMinutes,
          startTime: d.startTime,
          endTime: d.endTime,
          source: d.source,
          notes: d.notes,
          linkedGoalId: d.linkedGoalId ?? null,
          clientMutationId: scopedMutId,
        })
        .onConflictDoNothing({ target: mobileUsageRecords.clientMutationId })
        .returning({ id: mobileUsageRecords.id });
      if (insertedRow) inserted++;
      else skipped++;
    }

    await db
      .insert(mobileUsageSettings)
      .values({ userId, lastSyncedAt: new Date(), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: mobileUsageSettings.userId,
        set: { lastSyncedAt: new Date(), updatedAt: new Date() },
      });

    res.status(201).json({ ok: true, inserted, updated, skipped });
  } catch (err) {
    handleError(res, err, 'Failed to sync mobile usage batch.');
  }
});

// ── DELETE /api/v1/mobile-usage/records/:id ──────────────────────────────────
mobileUsageRouter.delete('/mobile-usage/records/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = String(req.params.id || '');
    if (!z.string().uuid().safeParse(id).success) {
      res.status(400).json({ error: 'Invalid record ID.' });
      return;
    }
    const [deleted] = await db
      .delete(mobileUsageRecords)
      .where(and(eq(mobileUsageRecords.id, id), eq(mobileUsageRecords.userId, userId)))
      .returning({ id: mobileUsageRecords.id });
    if (!deleted) {
      res.status(404).json({ error: 'Usage record not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    handleError(res, err, 'Failed to delete usage record.');
  }
});
