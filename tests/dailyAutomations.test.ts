import assert from 'node:assert/strict';
import {
  DEFAULT_AUTOMATION_SETTINGS,
  findBestProjectAndGoalMatch,
  getWeekDatesFromAnchor,
  isBedtimeReminderDue,
  pickMorningPlanTemplate,
  shouldAutoApplyMorningPlan,
} from '../src/lib/dailyAutomations.ts';
import { parseLocalBackupPayload } from '../src/lib/localBackupParser.ts';

function run() {
  // 1. Morning auto-apply gating
  assert.equal(
    shouldAutoApplyMorningPlan({
      settings: { ...DEFAULT_AUTOMATION_SETTINGS, autoApplyMorningPlan: true, lastAutoAppliedDate: '' },
      todayDate: '2027-01-01',
      hasExistingPlan: false,
      existingPlannedCount: 0,
    }),
    true,
  );
  assert.equal(
    shouldAutoApplyMorningPlan({
      settings: { ...DEFAULT_AUTOMATION_SETTINGS, autoApplyMorningPlan: true, lastAutoAppliedDate: '2027-01-01' },
      todayDate: '2027-01-01',
      hasExistingPlan: false,
    }),
    false,
    'Must not re-apply on the same date',
  );
  assert.equal(
    shouldAutoApplyMorningPlan({
      settings: { ...DEFAULT_AUTOMATION_SETTINGS, autoApplyMorningPlan: true, lastAutoAppliedDate: '' },
      todayDate: '2027-01-01',
      hasExistingPlan: true,
      existingPlannedCount: 5,
    }),
    false,
    'Must never overwrite an already-planned day',
  );

  // 2. Default template selection fallback
  const fallback = pickMorningPlanTemplate({ templates: [], fallbackPresetKey: 'deepwork' });
  assert.equal(fallback.name, 'Deep Work');
  assert.equal(fallback.templateId, null);
  assert.equal(fallback.blocks.length, 24);

  const customDef = pickMorningPlanTemplate({
    templates: [
      {
        id: 't1',
        name: 'My Sprint',
        description: '',
        blocks: fallback.blocks,
        isDefault: true,
        createdAt: '',
        updatedAt: '',
      },
    ],
    fallbackPresetKey: 'weekday',
  });
  assert.equal(customDef.name, 'My Sprint');
  assert.equal(customDef.templateId, 't1');

  // 3. Bedtime reminder window
  assert.equal(
    isBedtimeReminderDue({
      settings: { ...DEFAULT_AUTOMATION_SETTINGS, bedtimeReminderEnabled: true, bedtimeReminderTime: '22:00' },
      todayDate: '2027-01-01',
      nowMinutes: 21 * 60 + 30,
      isReviewFinalized: false,
    }),
    true,
    'Should trigger inside 45-min lead window before bedtime',
  );
  assert.equal(
    isBedtimeReminderDue({
      settings: { ...DEFAULT_AUTOMATION_SETTINGS, bedtimeReminderEnabled: true, bedtimeReminderTime: '22:00' },
      todayDate: '2027-01-01',
      nowMinutes: 14 * 60,
      isReviewFinalized: false,
    }),
    false,
    'Should not trigger mid-afternoon',
  );
  assert.equal(
    isBedtimeReminderDue({
      settings: { ...DEFAULT_AUTOMATION_SETTINGS, bedtimeReminderEnabled: true, bedtimeReminderTime: '22:00' },
      todayDate: '2027-01-01',
      nowMinutes: 22 * 60 + 10,
      isReviewFinalized: true,
    }),
    false,
    'Should stay quiet once review is finalized',
  );
  assert.equal(
    isBedtimeReminderDue({
      settings: {
        ...DEFAULT_AUTOMATION_SETTINGS,
        bedtimeReminderEnabled: true,
        bedtimeReminderTime: '22:00',
        lastBedtimeDismissedDate: '2027-01-01',
      },
      todayDate: '2027-01-01',
      nowMinutes: 22 * 60 + 10,
      isReviewFinalized: false,
    }),
    false,
    'Should stay quiet when dismissed today',
  );

  // 4. Smart project & goal auto-linking
  const match = findBestProjectAndGoalMatch({
    label: 'Building RAG vector pipeline in Python',
    category: 'AI Engineering',
    projects: [
      { id: 'p1', title: 'CareerOS Frontend', status: 'Active', category: 'Full-Stack Development' },
      { id: 'p2', title: 'RAG Support Copilot', status: 'Active', category: 'AI Engineering', techStack: ['Python'] },
    ],
    goals: [
      { id: 'g1', title: 'Master AI Engineering', category: 'AI Engineering', status: 'Active' },
      { id: 'g2', title: 'DSA Interview Prep', category: 'DSA', status: 'Active' },
    ],
  });
  assert.equal(match.projectId, 'p2');
  assert.equal(match.projectAutoMatched, true);
  assert.equal(match.goalId, 'g1');
  assert.equal(match.goalAutoMatched, true);

  // 5. Week date range helper (2027-01-01 is Friday)
  const week = getWeekDatesFromAnchor('2027-01-01');
  assert.equal(week.length, 7);
  assert.equal(week[0], '2026-12-28');
  assert.equal(week[6], '2027-01-03');

  // 6. Local backup payload validation
  assert.equal(parseLocalBackupPayload({ invalid: true }), null);
  const parsed = parseLocalBackupPayload({
    format: 'careeros-local-snapshot',
    schemaVersion: '3.0',
    exportedAt: '2027-01-01T10:00:00Z',
    userId: 'u1',
    snapshots: [{ key: 'u1:projects', collection: 'projects', data: { items: [{ id: '1' }, { id: '2' }] }, cachedAt: '' }],
    localKV: [{ key: 'u1:savedReports', value: [], updatedAt: '' }],
    localSettings: { careeros_theme: 'dark' },
  });
  assert.ok(parsed);
  assert.equal(parsed.estimatedRecords, 2);
  assert.equal(parsed.settingsCount, 1);

  console.log('PASS  Daily automations, bedtime reminders, auto-linking, week dates & local backup verified (6/6 checks)');
}

run();
