import { ACTIVITY_CATEGORIES, type ActivityCategory } from '../types/timeTracker.ts';

export interface VoiceMatchProject {
  id: string;
  title: string;
  status?: string;
}

export interface VoiceMatchGoal {
  id: string;
  title: string;
  goalKey?: string;
}

export interface VoiceMatchConcept {
  id: string;
  goalId: string;
  title: string;
  status?: string;
}

export interface ParsedVoiceProgress {
  rawText: string;
  activityName: string;
  category: ActivityCategory;
  durationMinutes: number;
  hasExplicitDuration: boolean;
  linkedProjectId: string | null;
  linkedProjectTitle: string | null;
  linkedGoalId: string | null;
  linkedConceptId: string | null;
  linkedConceptTitle: string | null;
  markConceptCompleted: boolean;
  confidence: 'high' | 'medium' | 'low';
}

const CATEGORY_KEYWORDS: Array<{ category: ActivityCategory; words: string[] }> = [
  {
    category: 'AI Engineering',
    words: [
      'ai', 'ml', 'machine learning', 'deep learning', 'llm', 'rag', 'embedding', 'embeddings',
      'vector', 'pytorch', 'tensorflow', 'python', 'nlp', 'prompt', 'agent', 'neural', 'model',
      'transformer', 'openai', 'gemini', 'scikit', 'pandas', 'numpy', 'data science',
    ],
  },
  {
    category: 'DSA',
    words: [
      'dsa', 'leetcode', 'algorithm', 'algorithms', 'data structure', 'data structures',
      'array', 'arrays', 'linked list', 'tree', 'trees', 'graph', 'graphs', 'bfs', 'dfs',
      'dynamic programming', 'dp', 'binary search', 'recursion', 'sorting', 'stack', 'queue',
      'heap', 'trie', 'backtracking', 'hashmap', 'hash map', 'two pointers', 'sliding window',
    ],
  },
  {
    category: 'Communication',
    words: [
      'communication', 'english', 'speaking', 'speak', 'presentation', 'interview', 'pitch',
      'vocabulary', 'pronunciation', 'mock interview', 'discussion', 'reading aloud', 'debate',
      'soft skill', 'soft skills',
    ],
  },
  {
    category: 'Full-Stack Development',
    words: [
      'full stack', 'full-stack', 'fullstack', 'react', 'typescript', 'javascript', 'node',
      'express', 'api', 'backend', 'frontend', 'sql', 'postgres', 'postgresql', 'database',
      'drizzle', 'prisma', 'css', 'tailwind', 'html', 'next', 'vite', 'auth', 'coding', 'code',
      'project', 'app', 'feature', 'bug', 'fix', 'deploy', 'git', 'vs code', 'vscode', 'build',
      'debug', 'testing', 'test', 'component', 'server',
    ],
  },
];

function extractDuration(low: string): { minutes: number | null; explicit: boolean } {
  let total = 0;
  let found = false;

  if (/\ban hour and a half\b|\bone and a half hours?\b/.test(low)) {
    total += 90;
    found = true;
  } else if (/\bhalf an hour\b|\bhalf hour\b/.test(low)) {
    total += 30;
    found = true;
  } else if (/\bquarter (?:of an )?hour\b/.test(low)) {
    total += 15;
    found = true;
  } else {
    const hrMatch = low.match(/\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/);
    if (hrMatch) {
      total += Math.round(parseFloat(hrMatch[1]) * 60);
      found = true;
    } else if (/\b(?:an|one)\s+hour\b/.test(low)) {
      total += 60;
      found = true;
    }
  }

  const minMatch = low.match(/\b(\d+)\s*(?:minutes?|mins?|m)\b/);
  if (minMatch) {
    total += parseInt(minMatch[1], 10);
    found = true;
  }

  if (!found) {
    return { minutes: null, explicit: false };
  }
  return { minutes: Math.max(1, Math.min(720, total)), explicit: true };
}

function detectCategory(low: string): ActivityCategory {
  let best: ActivityCategory = 'Full-Stack Development';
  let bestScore = 0;
  for (const group of CATEGORY_KEYWORDS) {
    let score = 0;
    for (const w of group.words) {
      const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(low)) {
        score += w.includes(' ') ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = group.category;
    }
  }
  if (bestScore === 0 && ACTIVITY_CATEGORIES.includes('Others')) {
    return /\b(break|walk|lunch|dinner|gym|sleep|rest|meeting|college|lecture|personal)\b/.test(low)
      ? 'Others'
      : 'Full-Stack Development';
  }
  return best;
}

function cleanActivityTitle(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^(?:i\s+)?(?:just\s+)?(?:have\s+)?(?:studied|learned|practiced|practised|worked on|built|coded|finished|completed|done|did|spent|logged|attended|revised)\s+/i, '');
  s = s.replace(/\bfor\s+(?:an\s+hour\s+and\s+a\s+half|half\s+an\s+hour|an\s+hour|one\s+hour|\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?|m)(?:\s*(?:and\s*)?\d+\s*(?:minutes?|mins?|m))?)\b/gi, '');
  s = s.replace(/\b(?:in|under|category)\s+(?:ai engineering|full[- ]stack(?: development)?|dsa|communication|others)\b/gi, '');
  s = s.replace(/\s+(?:today|now|just now|please)\.?$/i, '');
  s = s.replace(/[.!?]+$/, '').replace(/\s+/g, ' ').trim();
  if (!s) return raw.trim().slice(0, 80) || 'Voice learning session';
  return s.charAt(0).toUpperCase() + s.slice(1, 120);
}

function bestTextMatch<T extends { title: string }>(low: string, items: T[]): T | null {
  let best: T | null = null;
  let bestLen = 0;
  for (const item of items) {
    const tLow = item.title.toLowerCase().trim();
    if (tLow.length < 3) continue;
    if (low.includes(tLow) && tLow.length > bestLen) {
      best = item;
      bestLen = tLow.length;
    }
  }
  return best;
}

export function parseVoiceProgressCommand(
  transcript: string,
  options: {
    defaultMinutes?: number;
    projects?: VoiceMatchProject[];
    goals?: VoiceMatchGoal[];
    concepts?: VoiceMatchConcept[];
  } = {},
): ParsedVoiceProgress {
  const raw = transcript.trim();
  const low = raw.toLowerCase();
  const { minutes, explicit } = extractDuration(low);
  const category = detectCategory(low);
  const activityName = cleanActivityTitle(raw);

  const matchedProject = bestTextMatch(low, options.projects || []);
  const matchedConcept = bestTextMatch(low, options.concepts || []);
  const matchedGoal =
    (matchedConcept ? (options.goals || []).find((g) => g.id === matchedConcept.goalId) || null : null) ||
    bestTextMatch(low, options.goals || []);

  const wantsCompleted = /\b(completed?|finished?|mastered|done with|marked? done)\b/.test(low);
  const markConceptCompleted = Boolean(wantsCompleted && matchedConcept);

  const durationMinutes = minutes ?? Math.max(1, Math.min(720, Math.round(options.defaultMinutes || 25)));
  const confidence: ParsedVoiceProgress['confidence'] =
    raw.length >= 8 && (explicit || matchedProject || matchedConcept)
      ? 'high'
      : raw.length >= 5
        ? 'medium'
        : 'low';

  return {
    rawText: raw,
    activityName,
    category,
    durationMinutes,
    hasExplicitDuration: explicit,
    linkedProjectId: matchedProject?.id || null,
    linkedProjectTitle: matchedProject?.title || null,
    linkedGoalId: matchedGoal?.id || null,
    linkedConceptId: matchedConcept?.id || null,
    linkedConceptTitle: matchedConcept?.title || null,
    markConceptCompleted,
    confidence,
  };
}
