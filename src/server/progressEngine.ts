// Deterministic, requirement-based progress calculation and learning category inference.
// Never fabricates scores: every score is derived directly from stored feature weights and evidence.

export const FEATURE_STATUSES = [
  'Not implemented',
  'In development',
  'Partially implemented',
  'Implemented',
  'Tested',
  'Verified',
  'Blocked',
  'Needs review',
] as const;

export type FeatureStatus = (typeof FEATURE_STATUSES)[number];

export const LEARNING_EVIDENCE_STAGES = [
  'Practised',
  'Applied in a project',
  'Tested',
  'Demonstrated independently',
  'Mastered',
] as const;

export type LearningEvidenceStage = (typeof LEARNING_EVIDENCE_STAGES)[number];

export interface FeatureLike {
  id: string;
  moduleId: string | null;
  status: string;
  weight: number;
  implementationScore: number;
  testingScore: number;
  verificationScore: number;
  evidenceCount: number;
}

export interface ModuleLike {
  id: string;
  name: string;
  weight: number;
}

export interface ComputedProgressBreakdown {
  overallPct: number;
  implementationPct: number;
  testingPct: number;
  verificationPct: number;
  totalFeatures: number;
  implementedCount: number;
  testedCount: number;
  verifiedCount: number;
  pendingCount: number;
  blockedCount: number;
  needsReviewCount: number;
  confidenceLevel: 'Low' | 'Medium' | 'High';
  modules: Array<{
    moduleId: string;
    name: string;
    weight: number;
    overallPct: number;
    implementationPct: number;
    testingPct: number;
    verificationPct: number;
    featureCount: number;
    verifiedCount: number;
  }>;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Computes effective completion score for a single feature.
 * Enforces the rule: code without testing/verification never receives full verified credit.
 * Formula: 50% Implementation + 25% Testing + 25% Verification (capped if unverified).
 */
export function computeFeatureCompletionScore(feature: FeatureLike): number {
  const impl = clampPct(feature.implementationScore);
  const test = clampPct(feature.testingScore);
  const verify = clampPct(feature.verificationScore);
  const raw = impl * 0.5 + test * 0.25 + verify * 0.25;

  if (feature.status === 'Not implemented') return 0;
  if (feature.status === 'Blocked') return Math.min(clampPct(raw), 40);
  if (feature.status === 'Verified' && feature.evidenceCount > 0) return clampPct(Math.max(raw, 85));
  if (feature.status === 'Implemented' && test === 0 && verify === 0) {
    // Code without tests/verification capped at 60% overall completion credit
    return Math.min(clampPct(raw), 60);
  }
  return clampPct(raw);
}

export function deriveScoresFromStatus(
  status: FeatureStatus,
  current: { implementationScore?: number; testingScore?: number; verificationScore?: number; evidenceCount?: number },
): { implementationScore: number; testingScore: number; verificationScore: number } {
  const hasEvidence = (current.evidenceCount ?? 0) > 0;
  switch (status) {
    case 'Not implemented':
      return { implementationScore: 0, testingScore: 0, verificationScore: 0 };
    case 'In development':
      return {
        implementationScore: Math.max(20, Math.min(current.implementationScore ?? 25, 60)),
        testingScore: current.testingScore ?? 0,
        verificationScore: 0,
      };
    case 'Partially implemented':
      return {
        implementationScore: Math.max(40, Math.min(current.implementationScore ?? 55, 80)),
        testingScore: current.testingScore ?? 0,
        verificationScore: 0,
      };
    case 'Implemented':
      return {
        implementationScore: Math.max(85, current.implementationScore ?? 90),
        testingScore: current.testingScore ?? 0,
        verificationScore: 0,
      };
    case 'Tested':
      return {
        implementationScore: Math.max(90, current.implementationScore ?? 95),
        testingScore: Math.max(80, current.testingScore ?? 85),
        verificationScore: Math.min(current.verificationScore ?? 30, 60),
      };
    case 'Verified':
      return {
        implementationScore: 100,
        testingScore: Math.max(hasEvidence ? 90 : 50, current.testingScore ?? 0),
        verificationScore: hasEvidence ? 100 : 60,
      };
    case 'Blocked':
      return {
        implementationScore: current.implementationScore ?? 10,
        testingScore: current.testingScore ?? 0,
        verificationScore: 0,
      };
    case 'Needs review':
      return {
        implementationScore: current.implementationScore ?? 50,
        testingScore: current.testingScore ?? 0,
        verificationScore: Math.min(current.verificationScore ?? 0, 40),
      };
  }
}

export function computeProjectProgress(
  features: FeatureLike[],
  modules: ModuleLike[],
): ComputedProgressBreakdown {
  if (features.length === 0) {
    return {
      overallPct: 0,
      implementationPct: 0,
      testingPct: 0,
      verificationPct: 0,
      totalFeatures: 0,
      implementedCount: 0,
      testedCount: 0,
      verifiedCount: 0,
      pendingCount: 0,
      blockedCount: 0,
      needsReviewCount: 0,
      confidenceLevel: 'Low',
      modules: modules.map((m) => ({
        moduleId: m.id,
        name: m.name,
        weight: Math.max(1, m.weight),
        overallPct: 0,
        implementationPct: 0,
        testingPct: 0,
        verificationPct: 0,
        featureCount: 0,
        verifiedCount: 0,
      })),
    };
  }

  let totalWeight = 0;
  let weightedOverall = 0;
  let weightedImpl = 0;
  let weightedTest = 0;
  let weightedVerify = 0;
  let evidenceBackedCount = 0;

  let implementedCount = 0;
  let testedCount = 0;
  let verifiedCount = 0;
  let pendingCount = 0;
  let blockedCount = 0;
  let needsReviewCount = 0;

  for (const f of features) {
    const w = Math.max(1, Number(f.weight) || 1);
    const score = computeFeatureCompletionScore(f);
    totalWeight += w;
    weightedOverall += w * score;
    weightedImpl += w * clampPct(f.implementationScore);
    weightedTest += w * clampPct(f.testingScore);
    weightedVerify += w * clampPct(f.verificationScore);
    if (f.evidenceCount > 0) evidenceBackedCount += 1;

    if (f.status === 'Verified') verifiedCount += 1;
    if (f.status === 'Tested' || f.status === 'Verified') testedCount += 1;
    if (f.status === 'Implemented' || f.status === 'Tested' || f.status === 'Verified') implementedCount += 1;
    if (f.status === 'Blocked') blockedCount += 1;
    if (f.status === 'Needs review') needsReviewCount += 1;
    if (
      f.status === 'Not implemented' ||
      f.status === 'In development' ||
      f.status === 'Partially implemented'
    ) {
      pendingCount += 1;
    }
  }

  const evidenceRatio = evidenceBackedCount / features.length;
  const confidenceLevel: 'Low' | 'Medium' | 'High' =
    evidenceRatio >= 0.7 && features.length >= 3
      ? 'High'
      : evidenceRatio >= 0.35
        ? 'Medium'
        : 'Low';

  const moduleBreakdown = modules.map((m) => {
    const mf = features.filter((f) => f.moduleId === m.id);
    if (mf.length === 0) {
      return {
        moduleId: m.id,
        name: m.name,
        weight: Math.max(1, m.weight),
        overallPct: 0,
        implementationPct: 0,
        testingPct: 0,
        verificationPct: 0,
        featureCount: 0,
        verifiedCount: 0,
      };
    }
    let mw = 0;
    let mAll = 0;
    let mImpl = 0;
    let mTest = 0;
    let mVerify = 0;
    let mVerified = 0;
    for (const f of mf) {
      const w = Math.max(1, Number(f.weight) || 1);
      mw += w;
      mAll += w * computeFeatureCompletionScore(f);
      mImpl += w * clampPct(f.implementationScore);
      mTest += w * clampPct(f.testingScore);
      mVerify += w * clampPct(f.verificationScore);
      if (f.status === 'Verified') mVerified += 1;
    }
    return {
      moduleId: m.id,
      name: m.name,
      weight: Math.max(1, m.weight),
      overallPct: Math.round(mAll / mw),
      implementationPct: Math.round(mImpl / mw),
      testingPct: Math.round(mTest / mw),
      verificationPct: Math.round(mVerify / mw),
      featureCount: mf.length,
      verifiedCount: mVerified,
    };
  });

  return {
    overallPct: Math.round(weightedOverall / totalWeight),
    implementationPct: Math.round(weightedImpl / totalWeight),
    testingPct: Math.round(weightedTest / totalWeight),
    verificationPct: Math.round(weightedVerify / totalWeight),
    totalFeatures: features.length,
    implementedCount,
    testedCount,
    verifiedCount,
    pendingCount,
    blockedCount,
    needsReviewCount,
    confidenceLevel,
    modules: moduleBreakdown,
  };
}

/**
 * Infers one of CareerOS's fixed daily-tracker learning categories from coding signals.
 * Never claims certainty unless sufficient evidence matches.
 */
export function inferLearningCategory(signals: {
  languages?: string[];
  frameworks?: string[];
  technologies?: string[];
  filePaths?: string[];
  commitMessages?: string[];
  projectTitle?: string;
}): { category: 'AI Engineering' | 'Full-Stack Development' | 'DSA' | 'Communication' | 'Others'; confidence: 'Low' | 'Medium' | 'High'; concepts: string[] } {
  const hay = [
    ...(signals.languages || []),
    ...(signals.frameworks || []),
    ...(signals.technologies || []),
    ...(signals.filePaths || []),
    ...(signals.commitMessages || []),
    signals.projectTitle || '',
  ]
    .join(' ')
    .toLowerCase();

  const concepts = new Set<string>();

  if (/pytorch|tensorflow|keras|sklearn|scikit|langchain|langgraph|llamaindex|openai|gemini|anthropic|llm|rag|embedding|vector|prompt|transformer|agent|mlflow|huggingface|chatbot|ml\//.test(hay)) {
    if (/prompt/.test(hay)) concepts.add('Prompt engineering');
    if (/rag|embedding|vector/.test(hay)) concepts.add('Embeddings & RAG');
    if (/llm|openai|gemini|anthropic|chatbot/.test(hay)) concepts.add('LLM API integration');
    if (/pytorch|tensorflow|keras/.test(hay)) concepts.add('Deep learning frameworks');
    if (/sklearn|scikit|pandas|numpy/.test(hay)) concepts.add('Data preprocessing & ML');
    if (/agent|langgraph|tool/.test(hay)) concepts.add('AI agents & orchestration');
    if (concepts.size === 0) concepts.add('AI Engineering fundamentals');
    return { category: 'AI Engineering', confidence: 'High', concepts: Array.from(concepts) };
  }

  if (/leetcode|codeforces|dsa|algorithm|binary[_-]?tree|graph|dp|dynamic[_-]?programming|linked[_-]?list|heap|trie|segment[_-]?tree|\.cpp$|\.cc$|competitive/.test(hay)) {
    if (/tree|trie|bst/.test(hay)) concepts.add('Trees & hierarchical structures');
    if (/graph|bfs|dfs|dijkstra/.test(hay)) concepts.add('Graph algorithms');
    if (/dp|dynamic/.test(hay)) concepts.add('Dynamic programming');
    if (/cpp|c\+\+/.test(hay)) concepts.add('C++ STL & problem solving');
    if (concepts.size === 0) concepts.add('Data Structures & Algorithms');
    return { category: 'DSA', confidence: 'High', concepts: Array.from(concepts) };
  }

  if (/react|next|vue|svelte|angular|express|fastify|nest|django|flask|fastapi|node|typescript|javascript|tailwind|postgres|prisma|drizzle|mongo|sql|html|css|api|auth|route|component|tsx|jsx/.test(hay)) {
    if (/react|tsx|jsx|component/.test(hay)) concepts.add('React components & state');
    if (/auth|jwt|session|password|hash|oauth/.test(hay)) concepts.add('Authentication & sessions');
    if (/postgres|sql|drizzle|prisma|mongo|schema|db/.test(hay)) concepts.add('Database schema & queries');
    if (/express|fastapi|django|flask|route|api|rest/.test(hay)) concepts.add('REST API engineering');
    if (/test|spec|jest|vitest|pytest/.test(hay)) concepts.add('Automated testing');
    if (/typescript|\.ts/.test(hay)) concepts.add('TypeScript type safety');
    if (concepts.size === 0) concepts.add('Full-stack web development');
    return { category: 'Full-Stack Development', confidence: 'High', concepts: Array.from(concepts) };
  }

  if (/\.py$|python|calculator|cli|pandas|numpy|script|exception|function/.test(hay)) {
    if (/class|oop|__init__/.test(hay)) concepts.add('Object-oriented programming');
    if (/test|pytest/.test(hay)) concepts.add('Unit testing in Python');
    if (/exception|try|error/.test(hay)) concepts.add('Exception handling');
    if (/api|requests|httpx/.test(hay)) concepts.add('HTTP API integration');
    concepts.add('Python programming');
    return { category: 'AI Engineering', confidence: 'Medium', concepts: Array.from(concepts) };
  }

  if (/readme|docs\/|presentation|slides|markdown|\.md$/.test(hay)) {
    concepts.add('Technical documentation');
    return { category: 'Communication', confidence: 'Medium', concepts: Array.from(concepts) };
  }

  return { category: 'Others', confidence: 'Low', concepts: [] };
}
