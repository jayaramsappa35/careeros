import assert from 'node:assert/strict';
import { parseVoiceProgressCommand } from '../src/lib/voiceProgressParser.ts';

function run() {
  const projects = [
    { id: 'p1', title: 'CareerOS Assistant' },
    { id: 'p2', title: 'AI Chatbot' },
  ];
  const goals = [
    { id: 'g1', title: 'AI Engineer Roadmap' },
    { id: 'g2', title: 'DSA Mastery' },
  ];
  const concepts = [
    { id: 'c1', goalId: 'g1', title: 'Vector Search' },
    { id: 'c2', goalId: 'g2', title: 'Binary Search' },
  ];

  // 1. Explicit hours + minutes + AI Engineering + project match
  const r1 = parseVoiceProgressCommand('I worked on AI Chatbot RAG embeddings for 1 hour 30 minutes', {
    projects,
    goals,
    concepts,
  });
  assert.equal(r1.durationMinutes, 90);
  assert.equal(r1.hasExplicitDuration, true);
  assert.equal(r1.category, 'AI Engineering');
  assert.equal(r1.linkedProjectId, 'p2');
  assert.equal(r1.markConceptCompleted, false);
  assert.equal(r1.confidence, 'high');

  // 2. Half an hour + DSA + concept match + completion intent
  const r2 = parseVoiceProgressCommand('Finished Binary Search leetcode problems for half an hour', {
    projects,
    goals,
    concepts,
  });
  assert.equal(r2.durationMinutes, 30);
  assert.equal(r2.hasExplicitDuration, true);
  assert.equal(r2.category, 'DSA');
  assert.equal(r2.linkedConceptId, 'c2');
  assert.equal(r2.linkedGoalId, 'g2');
  assert.equal(r2.markConceptCompleted, true);

  // 3. Fallback default timer duration when no explicit duration spoken
  const r3 = parseVoiceProgressCommand('Built API route for CareerOS Assistant', {
    defaultMinutes: 42,
    projects,
    goals,
    concepts,
  });
  assert.equal(r3.durationMinutes, 42);
  assert.equal(r3.hasExplicitDuration, false);
  assert.equal(r3.category, 'Full-Stack Development');
  assert.equal(r3.linkedProjectId, 'p1');
  assert.equal(r3.confidence, 'high');

  // 4. Quarter hour + Communication
  const r4 = parseVoiceProgressCommand('Practiced English mock interview for quarter of an hour', {
    projects,
    goals,
    concepts,
  });
  assert.equal(r4.durationMinutes, 15);
  assert.equal(r4.category, 'Communication');

  // 5. An hour and a half + Vector Search completed
  const r5 = parseVoiceProgressCommand('Completed Vector Search in Python for an hour and a half', {
    projects,
    goals,
    concepts,
  });
  assert.equal(r5.durationMinutes, 90);
  assert.equal(r5.category, 'AI Engineering');
  assert.equal(r5.linkedConceptId, 'c1');
  assert.equal(r5.linkedGoalId, 'g1');
  assert.equal(r5.markConceptCompleted, true);

  // 6. Minutes only + Others
  const r6 = parseVoiceProgressCommand('Walk break for 20 mins', {
    projects,
    goals,
    concepts,
  });
  assert.equal(r6.durationMinutes, 20);
  assert.equal(r6.category, 'Others');

  console.log('PASS  Voice-to-Progress parser verified (6/6 checks)');
}

run();
