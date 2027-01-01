/**
 * CareerOS On-Device Offline AI Engine
 * ------------------------------------------------------------------
 * Zero external API calls. Zero internet required. Zero 502 errors.
 * Runs identically in the browser (IndexedDB offline records) AND on
 * the Express server (PostgreSQL records fallback when no API key is set
 * or external AI is unavailable).
 *
 * Strict Integrity Rules:
 * - Every metric, project, skill, concept, and commit is computed strictly
 *   from the user's real persisted CareerOS records.
 * - Never fabricates achievements, metrics, test passes, or certifications.
 * - Clearly separates Learning Progress from Software Development Progress.
 */

export interface OfflineAiContext {
  todayDate?: string;
  profile?: {
    fullName?: string;
    headline?: string;
    targetRole?: string;
    bio?: string;
  } | null;
  skills?: Array<{
    name: string;
    category?: string;
    stage?: string;
    targetStage?: string;
  }>;
  projects?: Array<{
    id?: string;
    title: string;
    status?: string;
    technologies?: string[];
    summary?: string;
    description?: string;
    challenges?: string;
    outcomes?: string;
    testingNotes?: string;
    milestones?: Array<{ title: string; isCompleted?: boolean }>;
  }>;
  achievements?: Array<{
    title: string;
    type?: string;
    issuer?: string;
    date?: string;
  }>;
  recentActivities?: Array<{
    date?: string;
    category?: string;
    title: string;
    minutes?: number;
    isSelfReported?: boolean;
    accomplishments?: string;
  }>;
  learningRecords?: Array<{
    title: string;
    category?: string;
    status?: string;
  }>;
  roadmapConceptsSummary?: {
    totalLoaded?: number;
    completed?: string[];
    inProgress?: Array<{ title: string; status: string }>;
    notStarted?: string[];
    weak?: string[];
  };
  goals?: Array<{
    title: string;
    priority?: string;
    progressPct?: number;
    targetDate?: string;
    status?: string;
  }>;
  communicationPractice?: Array<{
    date?: string;
    type?: string;
    topic?: string;
    confidence?: number;
  }>;
  timeEntries?: Array<{
    entryDate: string;
    category: string;
    activityName: string;
    durationMinutes: number;
    entryStatus?: string;
    linkedProjectTitle?: string;
  }>;
  developmentIntelligence?: {
    todayCodingMinutes?: number;
    totalCodingMinutes?: number;
    commitsCount?: number;
    filesTouchedCount?: number;
    incompleteFeatures?: Array<{ projectTitle: string; title: string; status: string }>;
    recentSessions?: Array<{ date: string; projectTitle?: string; activeMinutes: number; commitsCount: number; filesTouchedCount: number; mappedCategory?: string }>;
    connectedWorkspaces?: number;
  } | null;
}

export type OfflineAiMode =
  | 'career_coach'
  | 'progress_summary'
  | 'skill_gap'
  | 'project_docs'
  | 'resume_bullets'
  | 'jd_compare';

const ROLE_SKILL_MATRICES: Record<string, { label: string; core: string[]; bonus: string[] }> = {
  ai: {
    label: 'AI / ML Engineer',
    core: ['Python', 'SQL', 'Machine Learning', 'Linear Algebra', 'Statistics', 'PyTorch', 'FastAPI', 'RAG', 'LLM', 'Embeddings', 'Evaluation', 'Docker', 'Git'],
    bonus: ['Kubernetes', 'Vector Database', 'Fine-tuning', 'TypeScript', 'LangGraph', 'Experiment Tracking'],
  },
  fullstack: {
    label: 'Full-Stack Software Engineer',
    core: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'Express', 'SQL', 'PostgreSQL', 'REST API', 'HTML', 'CSS', 'Tailwind', 'Git', 'Testing', 'Authentication'],
    bonus: ['Next.js', 'Docker', 'Redis', 'CI/CD', 'GraphQL', 'Cloud', 'System Design'],
  },
  backend: {
    label: 'Backend Engineer',
    core: ['Node.js', 'Python', 'Java', 'SQL', 'PostgreSQL', 'REST API', 'Authentication', 'Caching', 'Redis', 'Docker', 'Git', 'Testing', 'System Design', 'Security'],
    bonus: ['Kubernetes', 'Message Queues', 'Kafka', 'gRPC', 'Microservices', 'Observability'],
  },
  frontend: {
    label: 'Frontend Engineer',
    core: ['HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'Tailwind', 'Responsive Design', 'State Management', 'Accessibility', 'Git', 'Testing', 'Performance'],
    bonus: ['Next.js', 'Vite', 'Design Systems', 'GraphQL', 'PWA', 'Animation'],
  },
  data: {
    label: 'Data Scientist / Analyst',
    core: ['Python', 'SQL', 'Pandas', 'NumPy', 'Statistics', 'Data Visualization', 'Machine Learning', 'Scikit-learn', 'Jupyter', 'Feature Engineering'],
    bonus: ['Power BI', 'Tableau', 'Spark', 'DBT', 'A/B Testing', 'PostgreSQL'],
  },
  sde: {
    label: 'Software Development Engineer',
    core: ['Data Structures', 'Algorithms', 'Python', 'JavaScript', 'TypeScript', 'SQL', 'Git', 'Object-Oriented Programming', 'System Design', 'Testing', 'Debugging', 'REST API'],
    bonus: ['Docker', 'Linux', 'CI/CD', 'Cloud', 'Databases', 'Networking'],
  },
};

const TECH_VOCAB = [
  'python', 'javascript', 'typescript', 'react', 'next.js', 'nextjs', 'node.js', 'nodejs',
  'express', 'fastapi', 'django', 'flask', 'sql', 'postgresql', 'postgres', 'mysql', 'mongodb',
  'redis', 'docker', 'kubernetes', 'git', 'github', 'ci/cd', 'aws', 'gcp', 'azure', 'linux',
  'html', 'css', 'tailwind', 'graphql', 'rest', 'api', 'testing', 'jest', 'vitest', 'playwright',
  'pytest', 'pytorch', 'tensorflow', 'scikit-learn', 'pandas', 'numpy', 'machine learning', 'ml',
  'deep learning', 'llm', 'rag', 'nlp', 'embeddings', 'vector', 'java', 'c++', 'go', 'rust',
  'kotlin', 'android', 'capacitor', 'pwa', 'firebase', 'supabase', 'drizzle', 'prisma',
  'system design', 'dsa', 'data structures', 'algorithms', 'authentication', 'oauth', 'security',
  'microservices', 'kafka', 'communication', 'agile', 'figma', 'vite', 'accessibility',
];

const STAGE_RANK: Record<string, number> = {
  awareness: 1,
  foundations: 2,
  intermediate: 3,
  proficient: 4,
  advanced: 5,
  expert: 6,
};

function fmtMins(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9+#./ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function isoToday(fallback?: string): string {
  if (fallback) return fallback;
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function collectKnownTechCorpus(ctx: OfflineAiContext): Set<string> {
  const tokens = new Set<string>();
  const addText = (txt?: string) => {
    if (!txt) return;
    const low = norm(txt);
    for (const term of TECH_VOCAB) {
      if (low.includes(term)) tokens.add(term);
    }
  };
  for (const s of ctx.skills || []) {
    tokens.add(norm(s.name));
    addText(`${s.name} ${s.category || ''}`);
  }
  for (const p of ctx.projects || []) {
    for (const t of p.technologies || []) {
      tokens.add(norm(t));
      addText(t);
    }
    addText(`${p.title} ${p.summary || ''} ${p.description || ''}`);
  }
  for (const l of ctx.learningRecords || []) addText(`${l.title} ${l.category || ''}`);
  for (const c of ctx.roadmapConceptsSummary?.completed || []) addText(c);
  for (const c of ctx.roadmapConceptsSummary?.inProgress || []) addText(c.title);
  for (const a of ctx.recentActivities || []) addText(`${a.title} ${a.category || ''} ${a.accomplishments || ''}`);
  return tokens;
}

function termMatchesCorpus(term: string, corpus: Set<string>, skillNamesLower: string[]): { matched: boolean; source: string } {
  const t = norm(term);
  if (skillNamesLower.some((s) => s === t || s.includes(t) || t.includes(s))) {
    return { matched: true, source: 'recorded skill' };
  }
  if (corpus.has(t)) {
    return { matched: true, source: 'project/learning record' };
  }
  const aliases: Record<string, string[]> = {
    'rest api': ['rest', 'api', 'express', 'fastapi'],
    'node.js': ['nodejs', 'node', 'express'],
    'next.js': ['nextjs', 'next'],
    postgresql: ['postgres', 'postgresql', 'sql', 'drizzle'],
    'tailwind': ['tailwind', 'tailwindcss', 'css'],
    'data structures': ['dsa', 'data structures', 'arrays', 'trees', 'graphs'],
    algorithms: ['dsa', 'algorithms', 'dynamic programming', 'sorting'],
    'machine learning': ['ml', 'machine learning', 'scikit-learn', 'pytorch'],
    llm: ['llm', 'genai', 'ai', 'rag'],
    authentication: ['auth', 'oauth', 'firebase', 'jwt'],
    testing: ['test', 'vitest', 'jest', 'playwright', 'pytest'],
  };
  for (const alt of aliases[t] || []) {
    if (corpus.has(alt) || skillNamesLower.some((s) => s.includes(alt))) {
      return { matched: true, source: `related record (${alt})` };
    }
  }
  return { matched: false, source: '' };
}

function selectRoleMatrix(roleRaw: string) {
  const r = norm(roleRaw);
  if (/(ai|ml|machine learning|llm|nlp|genai)/.test(r)) return ROLE_SKILL_MATRICES.ai;
  if (/(data scientist|data analyst|analytics)/.test(r)) return ROLE_SKILL_MATRICES.data;
  if (/(front|ui|react|web designer)/.test(r)) return ROLE_SKILL_MATRICES.frontend;
  if (/(back|server|api|platform)/.test(r)) return ROLE_SKILL_MATRICES.backend;
  if (/(full.?stack|mern|pern)/.test(r)) return ROLE_SKILL_MATRICES.fullstack;
  return ROLE_SKILL_MATRICES.sde;
}

function computeTotals(ctx: OfflineAiContext) {
  const today = isoToday(ctx.todayDate);
  const weekCutoff = new Date(`${today}T12:00:00Z`);
  weekCutoff.setUTCDate(weekCutoff.getUTCDate() - 6);
  const weekStart = weekCutoff.toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;

  const timeEntries = (ctx.timeEntries || []).filter((e) => e.entryStatus !== 'unavailable' && e.entryStatus !== 'unrecorded');
  const activities = ctx.recentActivities || [];

  const todayTimeMins = timeEntries
    .filter((e) => e.entryDate === today)
    .reduce((s, e) => s + (e.durationMinutes || 0), 0);
  const weekTimeMins = timeEntries
    .filter((e) => e.entryDate >= weekStart && e.entryDate <= today)
    .reduce((s, e) => s + (e.durationMinutes || 0), 0);
  const monthTimeMins = timeEntries
    .filter((e) => e.entryDate >= monthStart && e.entryDate <= today)
    .reduce((s, e) => s + (e.durationMinutes || 0), 0);

  const todayActMins = activities
    .filter((a) => a.date === today)
    .reduce((s, a) => s + (a.minutes || 0), 0);
  const weekActMins = activities
    .filter((a) => (a.date || '') >= weekStart && (a.date || '') <= today)
    .reduce((s, a) => s + (a.minutes || 0), 0);

  const categoryMins = new Map<string, number>();
  for (const e of timeEntries) {
    categoryMins.set(e.category, (categoryMins.get(e.category) || 0) + (e.durationMinutes || 0));
  }
  if (categoryMins.size === 0) {
    for (const a of activities) {
      const cat = a.category || 'Others';
      categoryMins.set(cat, (categoryMins.get(cat) || 0) + (a.minutes || 0));
    }
  }

  const activeDaysSet = new Set<string>([
    ...timeEntries.filter((e) => e.entryDate >= weekStart).map((e) => e.entryDate),
    ...activities.filter((a) => (a.date || '') >= weekStart).map((a) => a.date || ''),
  ]);

  const codingToday = ctx.developmentIntelligence?.todayCodingMinutes || 0;
  const codingTotal = ctx.developmentIntelligence?.totalCodingMinutes || 0;
  const commitsTotal = ctx.developmentIntelligence?.commitsCount || 0;

  return {
    today,
    weekStart,
    monthStart,
    todayLearningMins: todayTimeMins > 0 ? todayTimeMins : todayActMins,
    weekLearningMins: weekTimeMins > 0 ? weekTimeMins : weekActMins,
    monthLearningMins: monthTimeMins,
    categoryMins: Array.from(categoryMins.entries()).sort((a, b) => b[1] - a[1]),
    activeDaysThisWeek: activeDaysSet.size,
    codingToday,
    codingTotal,
    commitsTotal,
    todayActivities: activities.filter((a) => a.date === today),
    todayEntries: timeEntries.filter((e) => e.entryDate === today),
    monthEntries: timeEntries.filter((e) => e.entryDate >= monthStart),
  };
}

function generateCareerCoach(ctx: OfflineAiContext, question: string, notes?: string): string {
  const t = computeTotals(ctx);
  const q = norm(`${question} ${notes || ''}`);
  const goals = ctx.goals || [];
  const projects = ctx.projects || [];
  const completedConcepts = ctx.roadmapConceptsSummary?.completed || [];
  const inProgressConcepts = ctx.roadmapConceptsSummary?.inProgress || [];
  const weakConcepts = ctx.roadmapConceptsSummary?.weak || [];
  const incompleteFeatures = ctx.developmentIntelligence?.incompleteFeatures || [];

  const lines: string[] = [];
  lines.push(`### CareerOS On-Device Coach *(Offline · No API)*`);
  if (question.trim()) {
    lines.push(`> **Question:** ${question.trim()}`);
  }
  lines.push('');

  // Intent: Today
  if (/today|accomplish|done today|logged/.test(q)) {
    lines.push(`#### Today's Learning Progress (${t.today})`);
    if (t.todayEntries.length > 0) {
      lines.push(`- **Total logged:** **${fmtMins(t.todayLearningMins)}** across ${t.todayEntries.length} session(s).`);
      for (const e of t.todayEntries.slice(0, 8)) {
        lines.push(`  - \`${e.category}\` — ${e.activityName} (**${fmtMins(e.durationMinutes)}**${e.linkedProjectTitle ? ` · linked to *${e.linkedProjectTitle}*` : ''})`);
      }
    } else if (t.todayActivities.length > 0) {
      lines.push(`- **Total logged:** **${fmtMins(t.todayLearningMins)}** across ${t.todayActivities.length} activity log(s).`);
      for (const a of t.todayActivities.slice(0, 6)) {
        lines.push(`  - \`${a.category || 'Activity'}\` — ${a.title} (**${fmtMins(a.minutes || 0)}**)`);
      }
    } else {
      lines.push(`- No manual learning sessions logged yet for **${t.today}**. Start the floating Screen-On Timer or log an hour slot in **24h Timeline**.`);
    }
    lines.push('');
    lines.push(`#### Today's Software Development Progress`);
    lines.push(`- **Auto-detected coding time:** **${fmtMins(t.codingToday)}** (Workspaces connected: ${ctx.developmentIntelligence?.connectedWorkspaces || 0}).`);
    if (t.codingToday === 0) {
      lines.push(`- *Tip:* Connect VS Code or the Universal Laptop Watcher under **Development Activity → Laptop & VS Code** to auto-track coding.`);
    }
    lines.push('');
  }

  // Intent: Incomplete features / projects / this month
  if (/incomplete|feature|missing|bug|month|build|project/.test(q) || !q) {
    lines.push(`#### Projects & Development Status`);
    if (projects.length === 0) {
      lines.push(`- No projects saved yet. Add one quickly from **Projects → New Project** or inline when stopping your timer.`);
    } else {
      const active = projects.filter((p) => p.status !== 'Completed' && p.status !== 'Archived');
      const completed = projects.filter((p) => p.status === 'Completed');
      lines.push(`- **Total Projects:** ${projects.length} (${active.length} active/in-progress, ${completed.length} completed).`);
      if (incompleteFeatures.length > 0) {
        lines.push(`- **Incomplete Features Detected (${incompleteFeatures.length}):**`);
        for (const f of incompleteFeatures.slice(0, 8)) {
          lines.push(`  - *${f.projectTitle}* — ${f.title} (\`${f.status}\`)`);
        }
      }
      for (const p of active.slice(0, 5)) {
        const msLeft = (p.milestones || []).filter((m) => !m.isCompleted).length;
        const tech = (p.technologies || []).slice(0, 4).join(', ');
        lines.push(`  - **${p.title}** (\`${p.status || 'Active'}\`)${tech ? ` — ${tech}` : ''}${msLeft > 0 ? ` · ${msLeft} milestone(s) pending` : ''}`);
      }
    }
    if (t.monthEntries.length > 0) {
      lines.push(`- **This month (${t.monthStart} → ${t.today}):** **${fmtMins(t.monthLearningMins)}** logged across ${t.monthEntries.length} timeline entries.`);
    }
    lines.push('');
  }

  // Intent: Python / AI / DSA / Full-Stack / concepts / weak
  if (/python|ai|dsa|full.?stack|comm|concept|practise|practice|learn|weak|roadmap/.test(q)) {
    lines.push(`#### Learning Roadmap & Category Breakdown`);
    if (t.categoryMins.length > 0) {
      for (const [cat, mins] of t.categoryMins.slice(0, 6)) {
        lines.push(`- **${cat}:** ${fmtMins(mins)}`);
      }
    } else {
      lines.push(`- No category time logs recorded yet.`);
    }
    if (completedConcepts.length > 0 || inProgressConcepts.length > 0) {
      lines.push(`- **Verified/Completed Concepts:** ${completedConcepts.length}${completedConcepts.length > 0 ? ` (latest: ${completedConcepts.slice(0, 5).join(', ')})` : ''}`);
      lines.push(`- **In Progress Concepts:** ${inProgressConcepts.length}${inProgressConcepts.length > 0 ? ` (${inProgressConcepts.slice(0, 5).map((c) => c.title).join(', ')})` : ''}`);
    }
    if (weakConcepts.length > 0) {
      lines.push(`- **Needs Revision:** ${weakConcepts.slice(0, 5).join(', ')}`);
    }
    lines.push('');
  }

  // Always give concrete next actions based on actual state
  lines.push(`#### Recommended Next Actions`);
  const recs: string[] = [];
  if (inProgressConcepts.length > 0) {
    recs.push(`Finish **${inProgressConcepts[0].title}** (\`${inProgressConcepts[0].status}\`) and mark it Completed after a quick verification check.`);
  }
  if (incompleteFeatures.length > 0) {
    recs.push(`Advance **${incompleteFeatures[0].title}** in *${incompleteFeatures[0].projectTitle}* and write at least one test case before marking it Verified.`);
  } else if (projects.length > 0) {
    const active = projects.find((p) => p.status !== 'Completed' && p.status !== 'Archived');
    if (active) {
      recs.push(`Log a focused 25–45m coding session linked to **${active.title}** so both project history and daily goals update together.`);
    }
  } else {
    recs.push(`Create your first active project inside **Projects** so your daily coding sessions and laptop watcher can map to it.`);
  }
  if (goals.length > 0) {
    const lowest = [...goals].sort((a, b) => (a.progressPct || 0) - (b.progressPct || 0))[0];
    recs.push(`Prioritize goal **${lowest.title}** (currently **${lowest.progressPct || 0}%**).`);
  }
  if (t.todayLearningMins === 0) {
    recs.push(`Start the floating Screen-On Learning Timer for one focused 25m block today to protect your weekly consistency (${t.activeDaysThisWeek}/7 active days).`);
  }
  if (recs.length === 0) {
    recs.push(`Keep logging daily hours in **24h Timeline** and connect VS Code or the Laptop Watcher for automatic coding sync.`);
  }
  recs.slice(0, 3).forEach((r, i) => lines.push(`${i + 1}. ${r}`));

  lines.push('');
  lines.push(`*Generated locally on-device from your real CareerOS records — no API key or internet used.*`);
  return lines.join('\n');
}

function generateProgressSummary(ctx: OfflineAiContext): string {
  const t = computeTotals(ctx);
  const goals = ctx.goals || [];
  const projects = ctx.projects || [];
  const achs = ctx.achievements || [];
  const completedConcepts = ctx.roadmapConceptsSummary?.completed || [];
  const inProgressConcepts = ctx.roadmapConceptsSummary?.inProgress || [];
  const incompleteFeatures = ctx.developmentIntelligence?.incompleteFeatures || [];

  const lines: string[] = [
    `### CareerOS Progress Summary (${t.today})`,
    `*Computed offline from persisted records. Learning and software development metrics are kept separate for accuracy.*`,
    '',
    `#### 1. Learning Progress`,
    `- **Today:** ${fmtMins(t.todayLearningMins)}`,
    `- **Last 7 days:** ${fmtMins(t.weekLearningMins)} across **${t.activeDaysThisWeek}/7** active day(s)`,
    `- **Roadmap Concepts:** ${completedConcepts.length} completed · ${inProgressConcepts.length} in progress`,
  ];

  if (t.categoryMins.length > 0) {
    lines.push(`- **Top Categories:** ${t.categoryMins.slice(0, 4).map(([c, m]) => `${c} (${fmtMins(m)})`).join(', ')}`);
  }

  lines.push('');
  lines.push(`#### 2. Software Development Progress`);
  lines.push(`- **Projects:** ${projects.length} total (${projects.filter((p) => p.status === 'Active').length} active, ${projects.filter((p) => p.status === 'Completed').length} completed)`);
  lines.push(`- **Coding Time (auto-tracked):** ${fmtMins(t.codingToday)} today · ${fmtMins(t.codingTotal)} total`);
  lines.push(`- **Commits Tracked:** ${t.commitsTotal} · **Workspaces Connected:** ${ctx.developmentIntelligence?.connectedWorkspaces || 0}`);
  if (incompleteFeatures.length > 0) {
    lines.push(`- **Open Features:** ${incompleteFeatures.slice(0, 5).map((f) => `${f.projectTitle}: ${f.title}`).join('; ')}`);
  }

  lines.push('');
  lines.push(`#### 3. Verified Achievements vs Self-Reported Activity`);
  lines.push(`- **Recorded Achievements/Certifications:** ${achs.length}${achs.length > 0 ? ` (${achs.slice(0, 3).map((a) => a.title).join(', ')})` : ' — none logged yet'}`);
  lines.push(`- **Active Career Goals:** ${goals.filter((g) => g.status !== 'Completed').length}${goals.length > 0 ? ` (avg ${Math.round(goals.reduce((s, g) => s + (g.progressPct || 0), 0) / goals.length)}%)` : ''}`);
  lines.push(`- **Communication Sessions:** ${(ctx.communicationPractice || []).length} recent session(s)`);

  lines.push('');
  lines.push(`#### 4. Three Practical Next Actions`);
  const next: string[] = [];
  if (inProgressConcepts.length > 0) next.push(`Complete and verify **${inProgressConcepts[0].title}** to raise roadmap completion.`);
  if (projects.some((p) => !p.outcomes?.trim())) {
    const p = projects.find((x) => !x.outcomes?.trim())!;
    next.push(`Add verified outcomes/metrics and testing notes to **${p.title}**.`);
  }
  if (t.codingTotal === 0) next.push(`Connect VS Code or run the Laptop Auto-Watcher in **Development Activity** so coding time syncs automatically across devices.`);
  if (next.length < 3) next.push(`Run a quick evening wrap-up inside **Today / My Day** to carry unfinished tasks into tomorrow.`);
  next.slice(0, 3).forEach((item, i) => lines.push(`${i + 1}. ${item}`));

  return lines.join('\n');
}

function generateSkillGap(ctx: OfflineAiContext, targetRole?: string): string {
  const roleName = targetRole?.trim() || ctx.profile?.targetRole || 'Software Development Engineer';
  const matrix = selectRoleMatrix(roleName);
  const skills = ctx.skills || [];
  const skillNamesLower = skills.map((s) => norm(s.name));
  const corpus = collectKnownTechCorpus(ctx);

  const matchedCore: string[] = [];
  const missingCore: string[] = [];
  for (const term of matrix.core) {
    const m = termMatchesCorpus(term, corpus, skillNamesLower);
    if (m.matched) matchedCore.push(`**${term}** (${m.source})`);
    else missingCore.push(term);
  }

  const matchedBonus = matrix.bonus.filter((term) => termMatchesCorpus(term, corpus, skillNamesLower).matched);
  const belowTarget = skills.filter((s) => {
    const cur = STAGE_RANK[norm(s.stage || '')] || 0;
    const tgt = STAGE_RANK[norm(s.targetStage || '')] || 0;
    return tgt > cur && cur > 0;
  });

  const matchPct = Math.round((matchedCore.length / Math.max(1, matrix.core.length)) * 100);

  const lines: string[] = [
    `### Skill-Gap Analysis — ${roleName}`,
    `*Benchmark matrix: ${matrix.label} · On-device offline analysis (no API used)*`,
    '',
    `- **Core Skill Coverage:** **${matchedCore.length}/${matrix.core.length} (${matchPct}%)**`,
    `- **Bonus Strengths Detected:** ${matchedBonus.length > 0 ? matchedBonus.join(', ') : 'None recorded yet'}`,
    '',
    `#### Demonstrated / Recorded Strengths`,
    ...(matchedCore.length > 0 ? matchedCore.map((m) => `- ${m}`) : ['- No matching core skills found in your Skills or Projects records yet.']),
    '',
    `#### Skills In Progress (Below Target Stage)`,
    ...(belowTarget.length > 0
      ? belowTarget.slice(0, 8).map((s) => `- **${s.name}:** ${s.stage} → target ${s.targetStage}`)
      : ['- All recorded skills are either at target or have no target stage set.']),
    '',
    `#### Missing Core Gaps to Prioritize`,
    ...(missingCore.length > 0
      ? missingCore.slice(0, 8).map((g, i) => `${i + 1}. **${g}** — Add a small practice project or roadmap concept to build real evidence.`)
      : ['- Great coverage across the core benchmark skills! Focus on testing, system design, and measurable project outcomes.']),
  ];

  return lines.join('\n');
}

function generateProjectDocs(ctx: OfflineAiContext, projectId?: string): string {
  const projects = ctx.projects || [];
  if (projects.length === 0) {
    return [
      `### Project Documentation Draft`,
      `No saved projects were found in your CareerOS records yet.`,
      `Add a project inside **Projects → New Project** (or inline while logging time), then run this tool again.`,
    ].join('\n');
  }

  const chosen = projectId ? projects.filter((p) => p.id === projectId) : projects.slice(0, 3);
  const targets = chosen.length > 0 ? chosen : projects.slice(0, 1);

  const sections = targets.map((p) => {
    const ms = p.milestones || [];
    const doneMs = ms.filter((m) => m.isCompleted);
    const openMs = ms.filter((m) => !m.isCompleted);
    return [
      `### ${p.title} (\`${p.status || 'Active'}\`)`,
      '',
      `**Overview**`,
      p.description?.trim() || p.summary?.trim() || '*[Add a concise problem statement and target user summary.]*',
      '',
      `**Technical Stack**`,
      p.technologies && p.technologies.length > 0
        ? p.technologies.map((t) => `- ${t}`).join('\n')
        : `- *[Add technologies used]*`,
      '',
      `**Milestones & Status**`,
      ms.length > 0
        ? `- Completed: ${doneMs.length}/${ms.length}` +
          (openMs.length > 0 ? `\n- Pending: ${openMs.slice(0, 6).map((m) => m.title).join(', ')}` : '')
        : `- *[No milestones recorded yet — break this project into testable milestones.]*`,
      '',
      `**Challenges & Architecture Notes**`,
      p.challenges?.trim() || '- *[Document key technical trade-offs or bugs solved.]*',
      '',
      `**Testing Notes**`,
      p.testingNotes?.trim() || '- *[Add unit/integration test results before claiming verified completion.]*',
      '',
      `**Measured Outcomes**`,
      p.outcomes?.trim() || '- [Add verified metric — e.g., latency, users, accuracy, or build reliability]',
    ].join('\n');
  });

  return `${sections.join('\n\n---\n\n')}\n\n*Drafted offline from persisted project records.*`;
}

function generateResumeBullets(ctx: OfflineAiContext): string {
  const projects = ctx.projects || [];
  const achs = ctx.achievements || [];
  const lines: string[] = [
    `### Resume Bullet Drafts *(Evidence-Grounded · Offline)*`,
    `*Placeholders like \`[add metric]\` prevent fabricated numbers — replace them only with verified results.*`,
    '',
  ];

  if (projects.length > 0) {
    lines.push(`#### Project Bullets`);
    for (const p of projects.slice(0, 5)) {
      const stack = (p.technologies || []).slice(0, 4).join(', ');
      const desc = (p.summary || p.description || 'full-stack software solution').trim().replace(/\.$/, '');
      const outcomePart = p.outcomes?.trim() ? p.outcomes.trim().replace(/\.$/, '') : 'achieving [add metric]';
      lines.push(`- **${p.title}:** Engineered ${desc}${stack ? ` using ${stack}` : ''}, ${outcomePart}.`);
      if (p.testingNotes?.trim()) {
        lines.push(`  - Validated reliability through ${p.testingNotes.trim().replace(/\.$/, '')} ([add pass rate/coverage metric]).`);
      }
      if (p.challenges?.trim()) {
        lines.push(`  - Resolved ${p.challenges.trim().replace(/\.$/, '')}, reducing [add metric].`);
      }
    }
    lines.push('');
  } else {
    lines.push(`- *No projects saved yet — add projects in CareerOS to generate grounded bullets.*`);
    lines.push('');
  }

  if (achs.length > 0) {
    lines.push(`#### Achievements & Certifications`);
    for (const a of achs.slice(0, 6)) {
      lines.push(`- Earned **${a.title}**${a.issuer ? ` (${a.issuer})` : ''}${a.date ? ` — ${a.date}` : ''}.`);
    }
  } else {
    lines.push(`#### Achievements & Certifications`);
    lines.push(`- *No verified achievements logged yet.*`);
  }

  return lines.join('\n');
}

function generateJdCompare(ctx: OfflineAiContext, jobDescription?: string): string {
  const jd = (jobDescription || '').trim();
  if (!jd) {
    return [
      `### Job Description Comparison`,
      `Paste a job description into the box on the left and click **Generate Draft** to match your real CareerOS skills, projects, and concepts offline.`,
    ].join('\n');
  }

  const jdLow = norm(jd);
  const requiredTerms = TECH_VOCAB.filter((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(jdLow);
  });

  const skills = ctx.skills || [];
  const skillNamesLower = skills.map((s) => norm(s.name));
  const corpus = collectKnownTechCorpus(ctx);

  const verifiedMatches: string[] = [];
  const partialMatches: string[] = [];
  const missing: string[] = [];

  for (const term of requiredTerms) {
    const m = termMatchesCorpus(term, corpus, skillNamesLower);
    if (m.matched && m.source === 'recorded skill') verifiedMatches.push(term);
    else if (m.matched) partialMatches.push(`${term} *(mentioned in ${m.source})*`);
    else missing.push(term);
  }

  const matchPct =
    requiredTerms.length > 0
      ? Math.round(((verifiedMatches.length + partialMatches.length * 0.6) / requiredTerms.length) * 100)
      : 0;

  return [
    `### Job Description Match Report *(Offline · Zero API)*`,
    `- **Estimated Keyword Alignment:** **${matchPct}%** (${verifiedMatches.length} direct, ${partialMatches.length} partial, ${missing.length} missing out of ${requiredTerms.length} detected tech terms)`,
    '',
    `#### 1. Verified Matches (Recorded Skills)`,
    ...(verifiedMatches.length > 0 ? verifiedMatches.map((t) => `- **${t}**`) : ['- None detected directly in Skills list yet.']),
    '',
    `#### 2. Partial / Unproven Matches`,
    ...(partialMatches.length > 0 ? partialMatches.map((t) => `- ${t}`) : ['- None.']),
    '',
    `#### 3. Missing Requirements`,
    ...(missing.length > 0 ? missing.slice(0, 12).map((t) => `- **${t}**`) : ['- No major keyword gaps found among standard tech terms.']),
    '',
    `#### 4. Tailored Preparation Plan`,
    `1. Add formal skill entries (with honest stage) for any partial matches you can defend in an interview.`,
    ...(missing.length > 0 ? [`2. Build a focused mini-project or complete roadmap notes covering **${missing.slice(0, 3).join(', ')}**.`] : [`2. Deepen testing and measurable outcomes on your strongest matching project.`]),
    `3. Update your resume draft bullets with verified metrics aligned to the top matched terms.`,
    `4. Practice explaining one matched project architecture aloud in **Communication**.`,
  ].join('\n');
}

export function runOfflineCareerAI(params: {
  mode: OfflineAiMode | string;
  question?: string;
  targetRole?: string;
  projectId?: string;
  jobDescription?: string;
  notes?: string;
  context: OfflineAiContext;
}): string {
  switch (params.mode) {
    case 'progress_summary':
      return generateProgressSummary(params.context);
    case 'skill_gap':
      return generateSkillGap(params.context, params.targetRole);
    case 'project_docs':
      return generateProjectDocs(params.context, params.projectId);
    case 'resume_bullets':
      return generateResumeBullets(params.context);
    case 'jd_compare':
      return generateJdCompare(params.context, params.jobDescription);
    case 'career_coach':
    default:
      return generateCareerCoach(params.context, params.question || params.notes || '', params.notes);
  }
}

export interface LocalFeatureEval {
  featureId: string;
  recommendedStatus: 'Not implemented' | 'Partially implemented' | 'Implemented' | 'Tested' | 'Verified' | 'Needs review';
  implementationScore: number;
  testingScore: number;
  verificationScore: number;
  confidence: 'Low' | 'Medium' | 'High';
  evidenceFilePath?: string;
  evidenceSymbol?: string;
  reasoning: string;
}

export interface LocalCodeAnalysisResult {
  summary: string;
  detectedStack: string[];
  detectedConcepts: string[];
  featureEvaluations: LocalFeatureEval[];
  identifiedIssues: Array<{ title: string; severity: 'Low' | 'Medium' | 'High' | 'Critical'; description: string }>;
  nextActions: string[];
}

/**
 * Deterministic, API-free static code intelligence analyzer.
 * Strictly conservative: never awards "Verified" without real test files.
 */
export function runLocalCodeAnalysis(input: {
  projectTitle: string;
  technologies: string[];
  fileTree: string[];
  codeSnippets: Array<{ path: string; content: string }>;
  features: Array<{ id: string; title: string; description?: string; status?: string }>;
}): LocalCodeAnalysisResult {
  const treeLow = input.fileTree.map((p) => p.toLowerCase());
  const allCode = input.codeSnippets.map((s) => `${s.path}\n${s.content}`).join('\n').toLowerCase();

  const testFiles = input.fileTree.filter((p) => /(\.test\.|\.spec\.|__tests__|\/tests\/)/i.test(p));
  const hasTests = testFiles.length > 0;

  const detectedStack = new Set<string>(input.technologies || []);
  const stackRules: Array<[string, RegExp]> = [
    ['TypeScript', /\.(ts|tsx)$/i],
    ['JavaScript', /\.(js|jsx|mjs|cjs)$/i],
    ['React', /\.(tsx|jsx)$/i],
    ['Python', /\.py$/i],
    ['Java', /\.java$/i],
    ['C++', /\.(cpp|cc|hpp)$/i],
    ['SQL', /\.sql$/i],
    ['CSS/Tailwind', /\.(css|scss)$/i],
    ['Docker', /dockerfile|docker-compose/i],
  ];
  for (const [label, rx] of stackRules) {
    if (treeLow.some((f) => rx.test(f))) detectedStack.add(label);
  }

  const detectedConcepts = new Set<string>();
  const conceptChecks: Array<[string, RegExp]> = [
    ['Authentication / Security', /(auth|token|jwt|firebase|bcrypt|rbac)/i],
    ['REST API / Routing', /(router\.|app\.(get|post|put|patch|delete)|@app\.route|fastapi)/i],
    ['Database & ORM', /(drizzle|prisma|select\s+from|create\s+table|sqlalchemy|mongoose)/i],
    ['Automated Testing', /(describe\(|it\(|test\(|expect\(|pytest|unittest)/i],
    ['Async / State Management', /(async\s+function|useeffect|usestate|promise\.all)/i],
    ['Error Handling & Validation', /(try\s*\{|zod|safeParse|catch\s*\()/i],
  ];
  for (const [concept, rx] of conceptChecks) {
    if (rx.test(allCode) || rx.test(treeLow.join('\n'))) detectedConcepts.add(concept);
  }

  const featureEvaluations: LocalFeatureEval[] = input.features.map((feat) => {
    const kws = norm(`${feat.title} ${feat.description || ''}`)
      .split(' ')
      .filter((w) => w.length >= 4 && !['with', 'that', 'from', 'user', 'page', 'data', 'this', 'feature'].includes(w));

    const matchedFile = input.fileTree.find((p) => {
      const low = p.toLowerCase();
      return kws.some((k) => low.includes(k));
    });
    const matchedSnippet = input.codeSnippets.find((s) => {
      const low = s.content.toLowerCase();
      return kws.some((k) => low.includes(k));
    });
    const matchedTest = testFiles.find((p) => {
      const low = p.toLowerCase();
      return kws.some((k) => low.includes(k));
    });

    const implScore = matchedSnippet ? 70 : matchedFile ? 40 : 0;
    const testScore = matchedTest ? 75 : hasTests && matchedSnippet ? 30 : 0;
    const recommendedStatus: LocalFeatureEval['recommendedStatus'] =
      matchedSnippet && matchedTest
        ? 'Tested'
        : matchedSnippet
          ? 'Partially implemented'
          : matchedFile
            ? 'Needs review'
            : 'Not implemented';

    return {
      featureId: feat.id,
      recommendedStatus,
      implementationScore: implScore,
      testingScore: testScore,
      verificationScore: 0, // Local heuristic never marks Verified automatically
      confidence: matchedSnippet ? 'Medium' : 'Low',
      evidenceFilePath: matchedSnippet?.path || matchedFile || undefined,
      reasoning: matchedSnippet
        ? `Offline heuristic matched keyword evidence in ${matchedSnippet.path}${matchedTest ? ` and test file ${matchedTest}` : ' (no dedicated test file matched)'}.`
        : matchedFile
          ? `Filename match found in ${matchedFile}, but no code snippet was analyzed yet — kept conservative.`
          : `No matching file or code evidence found in the scanned workspace yet.`,
    };
  });

  const identifiedIssues: LocalCodeAnalysisResult['identifiedIssues'] = [];
  if (!hasTests && input.fileTree.length >= 3) {
    identifiedIssues.push({
      title: 'No automated test files detected',
      severity: 'Medium',
      description: 'Add unit or integration tests so features can progress beyond Implemented to Tested/Verified.',
    });
  }
  if (/todo|fixme|hack/.test(allCode)) {
    identifiedIssues.push({
      title: 'Unresolved TODO/FIXME markers found',
      severity: 'Low',
      description: 'Scanned code snippets contain pending TODO/FIXME notes worth tracking as tasks.',
    });
  }

  const nextActions: string[] = [];
  if (!hasTests) nextActions.push('Add at least one test file covering core business logic.');
  if (featureEvaluations.some((e) => e.recommendedStatus === 'Not implemented')) {
    nextActions.push('Start implementing the unstarted features and sync commits via VS Code or the Laptop Watcher.');
  }
  nextActions.push('Run manual verification tests in CareerOS to promote Tested features to Verified.');

  return {
    summary: `Offline local analysis of **${input.projectTitle}** scanned ${input.fileTree.length} file path(s) and ${input.codeSnippets.length} snippet(s). Detected ${testFiles.length} test file(s) and evaluated ${featureEvaluations.length} feature(s) conservatively without any external API.`,
    detectedStack: Array.from(detectedStack),
    detectedConcepts: Array.from(detectedConcepts),
    featureEvaluations,
    identifiedIssues,
    nextActions,
  };
}
