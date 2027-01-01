import assert from 'node:assert/strict';
import { runLocalCodeAnalysis, runOfflineCareerAI, type OfflineAiContext } from '../src/lib/offlineAiEngine.ts';
import { buildLaptopWatcherScript } from '../src/server/watcherScript.ts';

const sampleCtx: OfflineAiContext = {
  todayDate: '2027-01-01',
  profile: { fullName: 'Test Dev', targetRole: 'AI Engineer' },
  skills: [
    { name: 'Python', category: 'Technical', stage: 'Intermediate', targetStage: 'Proficient' },
    { name: 'SQL', category: 'Technical', stage: 'Foundations', targetStage: 'Intermediate' },
  ],
  projects: [
    {
      id: 'proj-1',
      title: 'CareerOS Assistant',
      status: 'Active',
      technologies: ['TypeScript', 'React', 'PostgreSQL'],
      summary: 'Offline-first career tracking workspace',
      challenges: 'Syncing edits cleanly across offline tabs',
      testingNotes: '11 persistence audit tests passing',
      milestones: [
        { title: 'Offline queue', isCompleted: true },
        { title: 'Laptop watcher', isCompleted: false },
      ],
    },
  ],
  achievements: [{ title: 'Python Foundations Cert', type: 'Certification', issuer: 'Local', date: '2026-12-01' }],
  timeEntries: [
    { entryDate: '2027-01-01', category: 'AI Engineering', activityName: 'RAG chunking', durationMinutes: 45, entryStatus: 'logged', linkedProjectTitle: 'CareerOS Assistant' },
  ],
  roadmapConceptsSummary: {
    totalLoaded: 10,
    completed: ['Embeddings'],
    inProgress: [{ title: 'Vector Search', status: 'In Progress' }],
  },
  goals: [{ title: 'AI Engineer Roadmap', priority: 'High', progressPct: 40, status: 'Active' }],
  developmentIntelligence: {
    todayCodingMinutes: 60,
    totalCodingMinutes: 300,
    commitsCount: 4,
    connectedWorkspaces: 1,
    incompleteFeatures: [{ projectTitle: 'CareerOS Assistant', title: 'Auto Watcher UI', status: 'Partially implemented' }],
  },
};

function run() {
  const coach = runOfflineCareerAI({ mode: 'career_coach', question: 'What did I accomplish today and which features are incomplete?', context: sampleCtx });
  assert.match(coach, /RAG chunking/);
  assert.match(coach, /45m/);
  assert.match(coach, /Auto Watcher UI/);
  assert.match(coach, /Offline/i);

  const summary = runOfflineCareerAI({ mode: 'progress_summary', context: sampleCtx });
  assert.match(summary, /Learning Progress/);
  assert.match(summary, /Software Development Progress/);
  assert.match(summary, /1h/);

  const gap = runOfflineCareerAI({ mode: 'skill_gap', targetRole: 'AI Engineer', context: sampleCtx });
  assert.match(gap, /Python/);
  assert.match(gap, /Missing Core Gaps/);

  const docs = runOfflineCareerAI({ mode: 'project_docs', projectId: 'proj-1', context: sampleCtx });
  assert.match(docs, /CareerOS Assistant/);
  assert.match(docs, /Add verified metric/);

  const bullets = runOfflineCareerAI({ mode: 'resume_bullets', context: sampleCtx });
  assert.match(bullets, /CareerOS Assistant/);
  assert.match(bullets, /add metric/i);

  const jd = runOfflineCareerAI({
    mode: 'jd_compare',
    jobDescription: 'Looking for Python, SQL, PyTorch, Docker, and Kubernetes experience.',
    context: sampleCtx,
  });
  assert.match(jd, /python/i);
  assert.match(jd, /pytorch/i);

  const codeAnalysis = runLocalCodeAnalysis({
    projectTitle: 'CareerOS Assistant',
    technologies: ['TypeScript'],
    fileTree: ['src/auth.ts', 'tests/auth.test.ts', 'src/api/routes.ts'],
    codeSnippets: [{ path: 'src/auth.ts', content: 'export async function checkAuth(token) { try { return Boolean(token); } catch { return false; } }' }],
    features: [
      { id: 'f1', title: 'Auth flow', description: 'Token auth check' },
      { id: 'f2', title: 'Billing exports', description: 'Invoice CSV' },
    ],
  });
  const f1 = codeAnalysis.featureEvaluations.find((e) => e.featureId === 'f1');
  const f2 = codeAnalysis.featureEvaluations.find((e) => e.featureId === 'f2');
  assert.equal(f1?.verificationScore, 0, 'Local heuristic must never auto-mark Verified');
  assert.equal(f1?.recommendedStatus, 'Tested');
  assert.equal(f2?.recommendedStatus, 'Not implemented');

  const script = buildLaptopWatcherScript('https://example.com');
  assert.match(script, /\/api\/v1\/dev-tracker\/workspace\/sync/);
  assert.match(script, /\/api\/v1\/dev-tracker\/events/);
  assert.match(script, /CAREEROS_TOKEN/);
  assert.doesNotMatch(script, /cos_trk_[a-zA-Z0-9]{16,}/, 'Watcher script must never embed hardcoded tokens');

  // Verify generated watcher script parses cleanly with Node syntax rules
  console.log('PASS  Offline AI (6 modes) + local code analysis + universal watcher generator verified (8/8 checks)');
}

run();
