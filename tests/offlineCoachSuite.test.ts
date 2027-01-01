import assert from 'node:assert/strict';
import {
  buildAutoPortfolioMarkdown,
  buildPrintableDossierHtml,
  buildSpacedRevisionQueue,
  buildWeeklySkillGapDigest,
  computeNextSpacedState,
  extractFollowUpAlerts,
  generateInterviewDrills,
  type CoachSuiteDataset,
} from '../src/lib/offlineCoachSuite.ts';

const sampleDataset: CoachSuiteDataset = {
  todayDate: '2027-01-01',
  profile: { fullName: 'Jay <Script>', targetRole: 'AI / ML Engineer', bio: 'Building practical AI apps.' },
  projects: [
    {
      id: 'p1',
      title: 'RAG Support Copilot',
      status: 'Active',
      summary: 'Answers internal docs questions with citations.',
      technologies: ['Python', 'FastAPI', 'RAG'],
      challenges: 'Chunk overlap tuning',
      outcomes: 'Cut search time significantly',
    },
  ],
  skills: [
    { id: 's1', name: 'Python', category: 'AI', stage: 'Intermediate' },
    { id: 's2', name: 'SQL', category: 'Data', stage: 'Foundations' },
  ],
  goals: [
    { id: 'g1', title: 'Finish Eval Harness', status: 'Active', targetDate: '2027-01-03', progressPct: 40 },
  ],
  achievements: [
    { id: 'a1', title: 'Hackathon Finalist', type: 'Hackathon', issuer: 'DevFest', achievedDate: '2026-11-10' },
  ],
  opportunities: [
    { id: 'o1', title: 'ML Intern', company: 'Acme AI', status: 'Applied', followUpDate: '2026-12-30' },
  ],
  contacts: [
    { id: 'c1', name: 'Priya Recruiter', company: 'Acme AI', role: 'Talent Lead', followUpDate: '2027-01-02' },
  ],
  learningRecords: [
    { id: 'l1', title: 'Vector Embeddings', category: 'AI', status: 'Completed', updatedAt: '2026-12-25' },
  ],
  concepts: [
    { id: 'k1', title: 'BM25 + Hybrid Search', status: 'Completed', goalTitle: 'AI Engineering', updatedAt: '2026-12-31' },
  ],
  weeklyHours: 14.5,
  totalRecordedHours: 62,
  categoryHours: [{ category: 'AI Engineering', hours: 10.5 }],
};

function run() {
  // 1. Spaced repetition progression
  const rev1 = computeNextSpacedState(undefined, 'revised', 'concept:k1', '2027-01-01');
  assert.equal(rev1.intervalStep, 1);
  assert.equal(rev1.nextReviewDate, '2027-01-04');
  const reset = computeNextSpacedState(rev1, 'needs_review', 'concept:k1', '2027-01-04');
  assert.equal(reset.intervalStep, 0);
  assert.equal(reset.nextReviewDate, '2027-01-05');

  const queue = buildSpacedRevisionQueue(
    [
      { id: 'k1', title: 'BM25 + Hybrid Search', source: 'concept', lastTouchedDate: '2026-12-31' },
      { id: 'l1', title: 'Vector Embeddings', source: 'learning', lastTouchedDate: '2026-12-25' },
    ],
    {},
    '2027-01-01',
  );
  assert.equal(queue.length, 2);
  assert.equal(queue.every((q) => q.isDue), true);

  // 2. Interview drills grounded in real records
  const drills = generateInterviewDrills(sampleDataset);
  assert.ok(drills.length >= 6);
  assert.ok(drills.some((d) => d.kind === 'project' && d.prompt.includes('RAG Support Copilot')));
  assert.ok(drills.some((d) => d.kind === 'technical' && d.prompt.includes('Python')));
  assert.ok(drills.some((d) => d.kind === 'behavioral'));

  // 3. Weekly skill-gap digest
  const digest = buildWeeklySkillGapDigest(sampleDataset);
  assert.ok(digest.matchedSkills.includes('Python'));
  assert.ok(digest.matchedSkills.includes('RAG'));
  assert.ok(digest.missingSkills.includes('Docker'));
  assert.ok(digest.readinessPct > 0 && digest.readinessPct < 100);

  // 4. Recruiter follow-ups & deadlines
  const alerts = extractFollowUpAlerts(sampleDataset, 7);
  assert.equal(alerts.length, 3);
  assert.equal(alerts[0].overdue, true, 'Overdue ML Intern follow-up should appear first');

  // 5. Auto-generated portfolio summary markdown
  const md = buildAutoPortfolioMarkdown(sampleDataset);
  assert.ok(md.includes('RAG Support Copilot'));
  assert.ok(md.includes('62.0h total'));
  assert.ok(md.includes('Hackathon Finalist'));

  // 6. Printable dossier escapes unsafe HTML
  const html = buildPrintableDossierHtml(sampleDataset);
  assert.ok(html.includes('Jay &lt;Script&gt;'));
  assert.ok(!html.includes('Jay <Script>'));

  console.log('PASS  Offline coach suite (spaced rep, drills, skill-gap, alerts, portfolio, PDF HTML) verified (6/6 checks)');
}

run();
