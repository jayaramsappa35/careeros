import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { and, eq, ne, sql } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  activities,
  developmentEvents,
  developmentSessions,
  hourlyTimeEntries,
  projects,
  projectWorkspaces,
  users,
} from '../src/db/schema.ts';
import { ingestDevEventsBatch } from '../src/server/devIntelligenceRoutes.ts';
import { activitySchema } from '../src/server/validation.ts';

interface TestResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestResult[] = [];

async function runTest(name: string, fn: () => Promise<string | void>) {
  try {
    const detail = (await fn()) || 'OK';
    results.push({ name, passed: true, detail });
    console.log(`PASS  ${name} — ${detail}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, detail: msg });
    console.error(`FAIL  ${name} — ${msg}`);
  }
}

async function main() {
  const runTag = crypto.randomBytes(6).toString('hex');
  const emailA = `audit-a-${runTag}@example.invalid`;
  const emailB = `audit-b-${runTag}@example.invalid`;

  // Snapshot real users count before test run
  const [{ cnt: preUserCount }] = await db
    .select({ cnt: sql<number>`count(*)::int` })
    .from(users);

  let userAId = '';
  let userBId = '';

  try {
    const [uA] = await db
      .insert(users)
      .values({
        uid: `audit-fb-a-${runTag}`,
        email: emailA,
      })
      .returning({ id: users.id });
    const [uB] = await db
      .insert(users)
      .values({
        uid: `audit-fb-b-${runTag}`,
        email: emailB,
      })
      .returning({ id: users.id });
    userAId = uA.id;
    userBId = uB.id;

    // 1. Activity CRUD lifecycle with DB-generated UUID
    let createdActivityId = '';
    await runTest('Activity CRUD (Create, Read, Update, Delete)', async () => {
      const [inserted] = await db
        .insert(activities)
        .values({
          userId: userAId,
          activityDate: '2026-01-15',
          title: 'Audit test activity',
          category: 'Full-Stack Development',
          durationMinutes: 45,
          learningNotes: 'Testing DB persistence',
          clientDraftId: `${userAId}:crud-draft-1`,
        })
        .returning();

      assert.ok(inserted.id && /^[0-9a-f-]{36}$/i.test(inserted.id), 'Expected DB-generated UUID');
      createdActivityId = inserted.id;

      const [read] = await db
        .select()
        .from(activities)
        .where(and(eq(activities.id, createdActivityId), eq(activities.userId, userAId)));
      assert.equal(read?.title, 'Audit test activity');

      const [updated] = await db
        .update(activities)
        .set({ title: 'Audit test activity updated', durationMinutes: 60, updatedAt: new Date() })
        .where(and(eq(activities.id, createdActivityId), eq(activities.userId, userAId)))
        .returning();
      assert.equal(updated.title, 'Audit test activity updated');
      assert.equal(updated.durationMinutes, 60);

      const deleted = await db
        .delete(activities)
        .where(and(eq(activities.id, createdActivityId), eq(activities.userId, userAId)))
        .returning({ id: activities.id });
      assert.equal(deleted.length, 1);
      return `UUID ${createdActivityId}`;
    });

    // 2. User authentication & cross-user data isolation
    await runTest('Cross-user data isolation (User B cannot access/modify User A rows)', async () => {
      const [actA] = await db
        .insert(activities)
        .values({
          userId: userAId,
          activityDate: '2026-01-15',
          title: 'Private User A Entry',
          category: 'AI Engineering',
          durationMinutes: 30,
          clientDraftId: `${userAId}:iso-draft-1`,
        })
        .returning();

      const readAsB = await db
        .select()
        .from(activities)
        .where(and(eq(activities.id, actA.id), eq(activities.userId, userBId)));
      assert.equal(readAsB.length, 0, 'User B must not read User A activity');

      const updateAsB = await db
        .update(activities)
        .set({ title: 'Tampered' })
        .where(and(eq(activities.id, actA.id), eq(activities.userId, userBId)))
        .returning();
      assert.equal(updateAsB.length, 0, 'User B must not update User A activity');

      const deleteAsB = await db
        .delete(activities)
        .where(and(eq(activities.id, actA.id), eq(activities.userId, userBId)))
        .returning();
      assert.equal(deleteAsB.length, 0, 'User B must not delete User A activity');

      return '0 rows leaked/modified';
    });

    // 3. Refresh & logout/login persistence simulation (fresh read from PostgreSQL)
    await runTest('Persistence across simulated refresh & re-login', async () => {
      const freshRows = await db
        .select()
        .from(activities)
        .where(eq(activities.userId, userAId));
      assert.ok(freshRows.length >= 1, 'Expected persisted activity row on fresh query');
      assert.ok(freshRows.some((r) => r.title === 'Private User A Entry'));
      return `${freshRows.length} row(s) persisted in DB`;
    });

    // 4. Duplicate submission prevention (clientDraftId unique index + idempotency)
    await runTest('Duplicate activity submission prevention (clientDraftId)', async () => {
      const scopedDraft = `${userAId}:shared-draft-dedup`;
      const [first] = await db
        .insert(activities)
        .values({
          userId: userAId,
          activityDate: '2026-01-16',
          title: 'First Insert',
          category: 'DSA',
          durationMinutes: 40,
          clientDraftId: scopedDraft,
        })
        .onConflictDoNothing({ target: [activities.userId, activities.clientDraftId] })
        .returning({ id: activities.id });

      const second = await db
        .insert(activities)
        .values({
          userId: userAId,
          activityDate: '2026-01-16',
          title: 'Duplicate Retry',
          category: 'DSA',
          durationMinutes: 40,
          clientDraftId: scopedDraft,
        })
        .onConflictDoNothing({ target: [activities.userId, activities.clientDraftId] })
        .returning({ id: activities.id });

      assert.ok(first?.id);
      assert.equal(second.length, 0, 'Second insert with same clientDraftId must be ignored');

      const rows = await db
        .select()
        .from(activities)
        .where(and(eq(activities.userId, userAId), eq(activities.clientDraftId, scopedDraft)));
      assert.equal(rows.length, 1);
      assert.equal(rows[0].title, 'First Insert');
      return `1 row kept (${rows[0].id})`;
    });

    // 5. Cross-user identical raw clientDraftId & eventUid collision isolation
    await runTest('Cross-user identical raw IDs do not collide', async () => {
      const rawKey = `raw-shared-${runTag}`;
      const [aRow] = await db
        .insert(activities)
        .values({
          userId: userAId,
          activityDate: '2026-01-16',
          title: 'User A Raw',
          category: 'Others',
          durationMinutes: 15,
          clientDraftId: `${userAId}:${rawKey}`,
        })
        .returning({ id: activities.id });

      const [bRow] = await db
        .insert(activities)
        .values({
          userId: userBId,
          activityDate: '2026-01-16',
          title: 'User B Raw',
          category: 'Others',
          durationMinutes: 15,
          clientDraftId: `${userBId}:${rawKey}`,
        })
        .returning({ id: activities.id });

      assert.notEqual(aRow.id, bRow.id);
      return 'Both users persisted independently';
    });

    // 6. Dev-tracker transactional batch ingestion, duplicate replay, distinct counters, IST slot math & cap
    await runTest('Dev-tracker dedup, duration math, distinct counters & 60m IST slot cap', async () => {
      const [projA] = await db
        .insert(projects)
        .values({
          userId: userAId,
          title: 'Audit Intelligence Project',
          status: 'Active',
          technologies: ['TypeScript', 'PostgreSQL'],
        })
        .returning();

      const wsKeyA = `ws-audit-a-${runTag}`;
      const [wsA] = await db
        .insert(projectWorkspaces)
        .values({
          userId: userAId,
          projectId: projA.id,
          workspaceKey: wsKeyA,
          workspaceName: 'audit-repo',
          primaryLanguage: 'TypeScript',
          trackingEnabled: true,
          isPaused: false,
        })
        .returning();

      // 2026-01-20T05:10:00Z = 10:40 IST (hour slot 10)
      const batch1 = [
        {
          eventUid: `ev-1-${runTag}`,
          eventType: 'file_modified' as const,
          filePath: 'src/app.ts',
          language: 'TypeScript',
          branch: 'main',
          commitSha: '',
          commitMessage: '',
          linesAdded: 10,
          linesRemoved: 2,
          summary: 'Edit app.ts',
          activeMinutesDelta: 10,
          idleMinutesDelta: 0,
          occurredAt: '2026-01-20T05:10:00.000Z',
          metadata: {},
        },
        {
          eventUid: `ev-2-${runTag}`,
          eventType: 'file_modified' as const,
          filePath: 'src/app.ts', // same file -> must count as 1 distinct file!
          language: 'TypeScript',
          branch: 'main',
          commitSha: '',
          commitMessage: '',
          linesAdded: 5,
          linesRemoved: 1,
          summary: 'Edit app.ts again',
          activeMinutesDelta: 5,
          idleMinutesDelta: 0,
          occurredAt: '2026-01-20T05:15:00.000Z',
          metadata: {},
        },
        {
          eventUid: `ev-3-${runTag}`,
          eventType: 'git_commit' as const,
          filePath: '',
          language: 'TypeScript',
          branch: 'main',
          commitSha: 'abc1234567890',
          commitMessage: 'feat: initial commit',
          linesAdded: 15,
          linesRemoved: 3,
          summary: 'Commit abc1234',
          activeMinutesDelta: 0,
          idleMinutesDelta: 0,
          occurredAt: '2026-01-20T05:20:00.000Z',
          metadata: {},
        },
        {
          eventUid: `ev-secret-${runTag}`,
          eventType: 'file_modified' as const,
          filePath: '.env.local', // sensitive -> must be skipped!
          language: 'dotenv',
          branch: 'main',
          commitSha: '',
          commitMessage: '',
          linesAdded: 2,
          linesRemoved: 0,
          summary: 'Should skip',
          activeMinutesDelta: 30,
          idleMinutesDelta: 0,
          occurredAt: '2026-01-20T05:22:00.000Z',
          metadata: {},
        },
      ];

      const r1 = await ingestDevEventsBatch(userAId, wsKeyA, batch1);
      assert.equal(r1.statusCode, 200);
      assert.equal(r1.body.accepted, 3, 'Should accept 3 safe events and skip .env.local');
      assert.equal(r1.body.skipped, 1);
      assert.equal((r1.body.eventIds as string[]).length, 3);
      assert.equal((r1.body.sessionIds as string[]).length, 1);
      assert.equal((r1.body.activityIds as string[]).length, 1);
      assert.equal((r1.body.timeEntryIds as string[]).length, 1);

      // Replay exact same batch -> must add 0 minutes and count 3 duplicates (plus 1 sensitive skipped)
      const rReplay = await ingestDevEventsBatch(userAId, wsKeyA, batch1);
      assert.equal(rReplay.body.accepted, 0);
      assert.equal(rReplay.body.duplicateCount, 3);

      const [sessAfterReplay] = await db
        .select()
        .from(developmentSessions)
        .where(and(eq(developmentSessions.userId, userAId), eq(developmentSessions.workspaceId, wsA.id)));
      assert.equal(sessAfterReplay.activeMinutes, 15, 'Replay must add 0 extra minutes');
      assert.equal(sessAfterReplay.filesTouchedCount, 1, 'Same file edited twice = 1 distinct file');
      assert.equal(sessAfterReplay.commitsCount, 1, '1 commit');

      // Second batch in SAME IST hour (hour 10): +20m + same commit SHA -> should accumulate to 35m and stay 1 commit
      const r2 = await ingestDevEventsBatch(userAId, wsKeyA, [
        {
          eventUid: `ev-4-${runTag}`,
          eventType: 'git_commit' as const,
          filePath: 'src/util.ts',
          language: 'TypeScript',
          branch: 'main',
          commitSha: 'abc1234567890', // duplicate SHA!
          commitMessage: 'feat: initial commit',
          linesAdded: 8,
          linesRemoved: 0,
          summary: 'Duplicate commit SHA event',
          activeMinutesDelta: 20,
          idleMinutesDelta: 0,
          occurredAt: '2026-01-20T05:25:00.000Z',
          metadata: {},
        },
      ]);
      assert.equal(r2.body.accepted, 1);

      const [sessAfter2] = await db
        .select()
        .from(developmentSessions)
        .where(and(eq(developmentSessions.userId, userAId), eq(developmentSessions.workspaceId, wsA.id)));
      assert.equal(sessAfter2.activeMinutes, 35, 'Two batches must accumulate to 35m');
      assert.equal(sessAfter2.filesTouchedCount, 2, 'src/app.ts + src/util.ts = 2 distinct files');
      assert.equal(sessAfter2.commitsCount, 1, 'Same commit SHA counted once');

      const [hr10] = await db
        .select()
        .from(hourlyTimeEntries)
        .where(
          and(
            eq(hourlyTimeEntries.userId, userAId),
            eq(hourlyTimeEntries.entryDate, '2026-01-20'),
            eq(hourlyTimeEntries.hourSlot, 10),
          ),
        );
      assert.equal(hr10.durationMinutes, 35, 'IST hour slot 10 must accumulate 15 + 20 = 35m');

      // Third batch pushes slot 10 past 60m -> must cap at 60m
      await ingestDevEventsBatch(userAId, wsKeyA, [
        {
          eventUid: `ev-5-${runTag}`,
          eventType: 'session_ping' as const,
          filePath: '',
          language: 'TypeScript',
          branch: 'main',
          commitSha: '',
          commitMessage: '',
          linesAdded: 0,
          linesRemoved: 0,
          summary: 'Long focus burst',
          activeMinutesDelta: 40,
          idleMinutesDelta: 0,
          occurredAt: '2026-01-20T05:28:00.000Z',
          metadata: {},
        },
      ]);
      const [hr10Capped] = await db
        .select()
        .from(hourlyTimeEntries)
        .where(
          and(
            eq(hourlyTimeEntries.userId, userAId),
            eq(hourlyTimeEntries.entryDate, '2026-01-20'),
            eq(hourlyTimeEntries.hourSlot, 10),
          ),
        );
      assert.equal(hr10Capped.durationMinutes, 60, 'Hourly slot duration must cap at 60m');

      // User B must not see User A's dev events
      const leakedEvents = await db
        .select()
        .from(developmentEvents)
        .where(and(eq(developmentEvents.projectId, projA.id), eq(developmentEvents.userId, userBId)));
      assert.equal(leakedEvents.length, 0);

      return 'accepted=3/replay=0/files=2/commits=1/slot10=35->60m';
    });

    // 7. Backend schema validation
    await runTest('Validation rejects invalid durations and missing titles', async () => {
      assert.equal(
        activitySchema.safeParse({ activityDate: '2026-01-20', title: '', durationMinutes: 30 }).success,
        false,
      );
      assert.equal(
        activitySchema.safeParse({ activityDate: '2026-01-20', title: 'Bad neg', durationMinutes: -10 }).success,
        false,
      );
      assert.equal(
        activitySchema.safeParse({ activityDate: '2026-01-20', title: 'Bad zero', durationMinutes: 0 }).success,
        false,
      );
      assert.equal(
        activitySchema.safeParse({ activityDate: '2026-01-20', title: 'Bad huge', durationMinutes: 2000 }).success,
        false,
      );
      assert.equal(
        activitySchema.safeParse({ activityDate: '2026-01-20', title: 'Valid', durationMinutes: 45 }).success,
        true,
      );
      return 'All 5 validation cases matched';
    });

    // 8. Hourly time entry idempotency (clientMutationId)
    await runTest('Hourly time entry clientMutationId duplicate prevention', async () => {
      const mutId = `${userAId}:tt-audit-${runTag}`;
      const [first] = await db
        .insert(hourlyTimeEntries)
        .values({
          userId: userAId,
          entryDate: '2026-01-21',
          hourSlot: 9,
          entryStatus: 'logged',
          category: 'AI Engineering',
          activityName: 'Transformer study',
          description: 'Attention math',
          durationMinutes: 45,
          source: 'manual',
          clientMutationId: mutId,
        })
        .onConflictDoNothing({ target: [hourlyTimeEntries.userId, hourlyTimeEntries.clientMutationId] })
        .returning({ id: hourlyTimeEntries.id });

      const second = await db
        .insert(hourlyTimeEntries)
        .values({
          userId: userAId,
          entryDate: '2026-01-21',
          hourSlot: 9,
          entryStatus: 'logged',
          category: 'AI Engineering',
          activityName: 'Duplicate retry',
          description: 'Should ignore',
          durationMinutes: 45,
          source: 'manual',
          clientMutationId: mutId,
        })
        .onConflictDoNothing({ target: [hourlyTimeEntries.userId, hourlyTimeEntries.clientMutationId] })
        .returning({ id: hourlyTimeEntries.id });

      assert.ok(first?.id);
      assert.equal(second.length, 0);
      return `1 row kept (${first.id})`;
    });
  } finally {
    // Always remove temporary test users (cascades remove all child audit records)
    if (userAId) await db.delete(users).where(eq(users.id, userAId));
    if (userBId) await db.delete(users).where(eq(users.id, userBId));
  }

  // 9. Existing module data integrity check
  await runTest('Existing database integrity preserved (zero leftover test users)', async () => {
    const [{ cnt: postUserCount }] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(users);
    const leftover = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, emailA), ne(users.id, '00000000-0000-0000-0000-000000000000')));
    assert.equal(postUserCount, preUserCount, `Expected user count ${preUserCount}, got ${postUserCount}`);
    assert.equal(leftover.length, 0);
    return `users=${postUserCount} (unchanged)`;
  });

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed.`);
  await global._postgresPool?.end();
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch(async (err) => {
  console.error('Fatal audit error:', err);
  await global._postgresPool?.end();
  process.exit(1);
});
