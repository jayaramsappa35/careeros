import assert from 'node:assert/strict';
import {
  blocksFromLoggedDay,
  buildPreset24hBlocks,
  groupBlocksForBulkApply,
  summarizeTemplateBlocks,
} from '../src/lib/dayTemplatePresets.ts';
import type { HourlyTimeEntry } from '../src/types/timeTracker.ts';

function run() {
  for (const key of ['weekday', 'sprint', 'deepwork', 'builder', 'blank'] as const) {
    const blocks = buildPreset24hBlocks(key);
    assert.equal(blocks.length, 24, `${key} should produce 24 hourly blocks`);
    assert.equal(blocks[0].hourSlot, 0);
    assert.equal(blocks[23].hourSlot, 23);
  }

  const weekdaySum = summarizeTemplateBlocks(buildPreset24hBlocks('weekday'));
  const sprintSum = summarizeTemplateBlocks(buildPreset24hBlocks('sprint'));
  const deepWorkSum = summarizeTemplateBlocks(buildPreset24hBlocks('deepwork'));
  assert.equal(weekdaySum.learningMinutes, 240, 'Weekday has 4h learning (7,19,20,22)');
  assert.equal(sprintSum.learningMinutes, 600, 'Sprint has 10h learning');
  assert.equal(deepWorkSum.learningMinutes, 480, 'Deep Work has 8h learning (8-10,14-16,18,19)');

  // Test bulk grouping + open-slot protection + range filter
  const sprintBlocks = buildPreset24hBlocks('sprint');
  const logged = new Map<number, number>([[8, 60], [9, 30]]);
  const batches = groupBlocksForBulkApply(sprintBlocks, {
    rangeStart: 8,
    rangeEnd: 11,
    onlyOpenSlots: true,
    slotLoggedMinutes: logged,
    includeNonLearning: true,
    templateName: 'Sprint',
  });
  const totalSlots = batches.flatMap((b) => b.hourSlots).sort((a, b) => a - b);
  assert.deepEqual(totalSlots, [10, 11], 'Should skip already-logged slots 8 and 9');

  // Test excluding non-learning blocks
  const learningOnly = groupBlocksForBulkApply(buildPreset24hBlocks('weekday'), {
    rangeStart: 0,
    rangeEnd: 23,
    onlyOpenSlots: false,
    slotLoggedMinutes: new Map(),
    includeNonLearning: false,
    templateName: 'Weekday',
  });
  assert.equal(
    learningOnly.flatMap((b) => b.hourSlots).length,
    4,
    'Weekday learning-only apply should include exactly 4 slots',
  );

  // Test converting logged entries into a reusable template
  const sampleEntries: HourlyTimeEntry[] = [
    {
      id: 'e1',
      entryDate: '2027-01-01',
      hourSlot: 10,
      entryStatus: 'logged',
      category: 'AI Engineering',
      activityName: 'Build RAG pipeline',
      description: '',
      durationMinutes: 45,
      linkedGoalId: 'g1',
      linkedConceptId: null,
      linkedProjectId: 'p1',
      clientMutationId: null,
      changeHistory: [],
      createdAt: '2027-01-01T10:00:00Z',
      updatedAt: '2027-01-01T10:00:00Z',
    },
  ];
  const converted = blocksFromLoggedDay(sampleEntries);
  assert.equal(converted.length, 24);
  assert.equal(converted[10].title, 'Build RAG pipeline');
  assert.equal(converted[10].category, 'AI Engineering');
  assert.equal(converted[10].plannedMinutes, 45);
  assert.equal(converted[10].linkedProjectId, 'p1');

  console.log('PASS  Reusable day templates (Weekday, Sprint, Deep Work, Builder) verified (6/6 checks)');
}

run();
