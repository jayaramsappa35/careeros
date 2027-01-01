/**
 * CareerOS Zero-API Offline Coach Suite
 * ------------------------------------------------------------------
 * Pure, internet-free, Node-testable utilities powering:
 * - Spaced-repetition revision queue (SM-2 lite intervals: 1, 3, 7, 14, 30 days)
 * - Grounded mock interview drills (projects, skills, behavioral STAR)
 * - Weekly skill-gap digest
 * - Auto-generated portfolio summary & bullet drafts
 * - Recruiter follow-up & deadline alert checklists
 * - Print-safe HTML Career Dossier builder
 */

export const SPACED_INTERVALS_DAYS = [1, 3, 7, 14, 30] as const;

export interface SpacedRevisionState {
  itemKey: string;
  intervalStep: number; // 0..4
  nextReviewDate: string; // YYYY-MM-DD
  lastReviewedDate: string;
  reviewCount: number;
  status: 'due' | 'scheduled' | 'mastered';
}

export interface SpacedTopicInput {
  id: string;
  title: string;
  source: 'concept' | 'skill' | 'learning';
  category?: string;
  status?: string;
  lastTouchedDate?: string;
}

export interface SpacedQueueItem extends SpacedTopicInput {
  itemKey: string;
  intervalDays: number;
  nextReviewDate: string;
  isDue: boolean;
  reviewCount: number;
  mastered: boolean;
}

export interface DrillQuestion {
  id: string;
  kind: 'project' | 'technical' | 'behavioral';
  prompt: string;
  focusTag: string;
  suggestedSeconds: number;
  talkingPoints: string[];
  rubric: string[];
}

export interface FollowUpAlertItem {
  id: string;
  kind: 'recruiter' | 'opportunity' | 'goal';
  title: string;
  subtitle: string;
  dueDate: string;
  overdue: boolean;
  daysDelta: number;
  route: string;
}

export interface CoachSuiteDataset {
  todayDate: string;
  profile?: {
    fullName?: string;
    headline?: string;
    targetRole?: string;
    bio?: string;
  } | null;
  projects: Array<{
    id: string;
    title: string;
    status?: string;
    summary?: string;
    description?: string;
    technologies?: string[];
    challenges?: string;
    outcomes?: string;
  }>;
  skills: Array<{
    id: string;
    name: string;
    category?: string;
    stage?: string;
    targetStage?: string;
  }>;
  goals: Array<{
    id: string;
    title: string;
    category?: string;
    status?: string;
    targetDate?: string;
    progressPct?: number;
  }>;
  achievements: Array<{
    id: string;
    title: string;
    type?: string;
    issuer?: string;
    achievedDate?: string;
  }>;
  opportunities: Array<{
    id: string;
    company?: string;
    title: string;
    status?: string;
    deadline?: string;
    followUpDate?: string;
    nextAction?: string;
  }>;
  contacts: Array<{
    id: string;
    name: string;
    role?: string;
    company?: string;
    followUpDate?: string;
    notes?: string;
  }>;
  learningRecords: Array<{
    id: string;
    title: string;
    category?: string;
    status?: string;
    updatedAt?: string;
  }>;
  concepts: Array<{
    id: string;
    title: string;
    status?: string;
    goalTitle?: string;
    updatedAt?: string;
  }>;
  weeklyHours: number;
  totalRecordedHours: number;
  categoryHours: Array<{ category: string; hours: number }>;
}

const ROLE_CORE_SKILLS: Record<string, { label: string; core: string[] }> = {
  fullstack: {
    label: 'Full-Stack Software Engineer',
    core: ['TypeScript', 'React', 'Node.js', 'SQL', 'REST API', 'Git', 'Testing', 'Authentication', 'System Design'],
  },
  ai: {
    label: 'AI / ML Engineer',
    core: ['Python', 'SQL', 'Machine Learning', 'LLM', 'RAG', 'Embeddings', 'FastAPI', 'Evaluation', 'Docker'],
  },
  backend: {
    label: 'Backend Engineer',
    core: ['Node.js', 'Python', 'SQL', 'PostgreSQL', 'REST API', 'Authentication', 'Caching', 'Testing', 'System Design'],
  },
  frontend: {
    label: 'Frontend Engineer',
    core: ['HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'Accessibility', 'Testing', 'Performance', 'Responsive Design'],
  },
  sde: {
    label: 'Software Development Engineer',
    core: ['Data Structures', 'Algorithms', 'Python', 'TypeScript', 'SQL', 'Git', 'Testing', 'System Design', 'Debugging'],
  },
};

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2027, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const f = Date.UTC(fy || 2027, (fm || 1) - 1, fd || 1);
  const t = Date.UTC(ty || 2027, (tm || 1) - 1, td || 1);
  return Math.round((t - f) / 86400000);
}

export function computeNextSpacedState(
  prev: SpacedRevisionState | undefined,
  action: 'revised' | 'needs_review' | 'snooze' | 'mastered',
  itemKey: string,
  todayDate: string,
): SpacedRevisionState {
  const baseStep = prev?.intervalStep ?? 0;
  const count = prev?.reviewCount ?? 0;

  if (action === 'mastered') {
    return {
      itemKey,
      intervalStep: SPACED_INTERVALS_DAYS.length - 1,
      nextReviewDate: addDaysIso(todayDate, 30),
      lastReviewedDate: todayDate,
      reviewCount: count + 1,
      status: 'mastered',
    };
  }
  if (action === 'needs_review') {
    return {
      itemKey,
      intervalStep: 0,
      nextReviewDate: addDaysIso(todayDate, 1),
      lastReviewedDate: todayDate,
      reviewCount: count + 1,
      status: 'scheduled',
    };
  }
  if (action === 'snooze') {
    return {
      itemKey,
      intervalStep: baseStep,
      nextReviewDate: addDaysIso(todayDate, 1),
      lastReviewedDate: prev?.lastReviewedDate || todayDate,
      reviewCount: count,
      status: 'scheduled',
    };
  }
  // 'revised' advances interval step
  const nextStep = Math.min(SPACED_INTERVALS_DAYS.length - 1, prev ? baseStep + 1 : 1);
  const days = SPACED_INTERVALS_DAYS[nextStep];
  return {
    itemKey,
    intervalStep: nextStep,
    nextReviewDate: addDaysIso(todayDate, days),
    lastReviewedDate: todayDate,
    reviewCount: count + 1,
    status: nextStep === SPACED_INTERVALS_DAYS.length - 1 ? 'mastered' : 'scheduled',
  };
}

export function buildSpacedRevisionQueue(
  topics: SpacedTopicInput[],
  savedMap: Record<string, SpacedRevisionState>,
  todayDate: string,
): SpacedQueueItem[] {
  const queue: SpacedQueueItem[] = [];
  const seen = new Set<string>();

  for (const t of topics) {
    if (!t.title?.trim()) continue;
    const itemKey = `${t.source}:${t.id}`;
    if (seen.has(itemKey)) continue;
    seen.add(itemKey);

    const saved = savedMap[itemKey];
    const intervalDays = SPACED_INTERVALS_DAYS[saved?.intervalStep ?? 0];
    const nextReviewDate =
      saved?.nextReviewDate ||
      (t.lastTouchedDate ? addDaysIso(t.lastTouchedDate.slice(0, 10), 1) : todayDate);
    const mastered = saved?.status === 'mastered';
    const isDue = !mastered && nextReviewDate <= todayDate;

    queue.push({
      ...t,
      itemKey,
      intervalDays,
      nextReviewDate,
      isDue,
      reviewCount: saved?.reviewCount ?? 0,
      mastered,
    });
  }

  return queue.sort((a, b) => {
    if (a.isDue !== b.isDue) return a.isDue ? -1 : 1;
    if (a.mastered !== b.mastered) return a.mastered ? 1 : -1;
    return a.nextReviewDate.localeCompare(b.nextReviewDate);
  });
}

export function generateInterviewDrills(dataset: CoachSuiteDataset): DrillQuestion[] {
  const drills: DrillQuestion[] = [];
  const roleLabel = dataset.profile?.targetRole?.trim() || 'Software Engineer';

  // Project Deep-Dive drills grounded strictly in real projects
  for (const p of dataset.projects.slice(0, 4)) {
    const techList = Array.isArray(p.technologies) && p.technologies.length > 0 ? p.technologies.slice(0, 5) : [];
    const techText = techList.length > 0 ? ` (${techList.join(', ')})` : '';
    const points: string[] = [];
    if (p.summary) points.push(`Problem & goal: ${p.summary.slice(0, 120)}`);
    if (techList.length > 0) points.push(`Why you chose: ${techList.join(', ')}`);
    if (p.challenges) points.push(`Hardest challenge: ${p.challenges.slice(0, 110)}`);
    if (p.outcomes) points.push(`Real outcome: ${p.outcomes.slice(0, 110)}`);
    if (points.length === 0) {
      points.push('State the user problem clearly in one sentence.');
      points.push('Describe the architecture and your direct contribution.');
      points.push('Share one technical trade-off and what you would improve next.');
    }

    drills.push({
      id: `proj:${p.id}`,
      kind: 'project',
      prompt: `Walk me through "${p.title}"${techText} — what problem did it solve, what key decision did you make, and what was the toughest bug or trade-off?`,
      focusTag: p.title,
      suggestedSeconds: 120,
      talkingPoints: points,
      rubric: [
        'Clear problem statement in under 20 seconds',
        'Explained architecture & trade-offs honestly',
        'Named concrete challenge and resolution',
        'Avoided fluff and stayed within 2 minutes',
      ],
    });
  }

  // Technical Skills drills grounded in user's skills
  const skillNames = dataset.skills.map((s) => s.name).filter(Boolean).slice(0, 5);
  for (const skill of dataset.skills.slice(0, 4)) {
    drills.push({
      id: `skill:${skill.id}`,
      kind: 'technical',
      prompt: `You listed ${skill.name}${skill.stage ? ` (${skill.stage})` : ''}. How have you applied it in real work, and what common pitfall do you watch out for?`,
      focusTag: skill.name,
      suggestedSeconds: 90,
      talkingPoints: [
        `Give one concrete example using ${skill.name} from a real project or practice session.`,
        'Explain one trade-off, edge case, or performance consideration.',
        'Briefly contrast it with an alternative approach.',
      ],
      rubric: [
        'Gave a real hands-on example',
        'Explained at least one pitfall or edge case',
        'Used clear, accurate terminology',
        'Kept explanation structured and concise',
      ],
    });
  }

  // Behavioral / STAR drills tailored to target role
  const behavioralPrompts = [
    {
      id: 'beh:ambiguity',
      tag: 'Ownership & Ambiguity',
      prompt: `Tell me about a time while preparing for ${roleLabel} roles when requirements were unclear or something broke unexpectedly. How did you unblock yourself?`,
    },
    {
      id: 'beh:learning',
      tag: 'Fast Learning',
      prompt: `Describe a recent technical concept${skillNames[0] ? ` like ${skillNames[0]}` : ''} that felt difficult at first. How did you learn and verify you understood it?`,
    },
    {
      id: 'beh:prioritization',
      tag: 'Prioritization',
      prompt: 'When you have limited study or build hours in a week, how do you decide what ships first and what gets deferred?',
    },
  ];

  for (const b of behavioralPrompts) {
    drills.push({
      id: b.id,
      kind: 'behavioral',
      prompt: b.prompt,
      focusTag: b.tag,
      suggestedSeconds: 90,
      talkingPoints: [
        'Situation: brief context in 1–2 sentences.',
        'Task: your specific responsibility or constraint.',
        'Action: concrete steps you personally took.',
        'Result: what changed or what you learned.',
      ],
      rubric: [
        'Followed Situation–Task–Action–Result flow',
        'Focused on personal actions ("I") not vague "we"',
        'Included a measurable or factual takeaway',
        'Delivered calmly within 90 seconds',
      ],
    });
  }

  return drills;
}

export function buildWeeklySkillGapDigest(dataset: CoachSuiteDataset): {
  targetRoleLabel: string;
  matchedSkills: string[];
  missingSkills: string[];
  readinessPct: number;
  summaryLines: string[];
  actionChecklist: string[];
} {
  const roleRaw = (dataset.profile?.targetRole || '').toLowerCase();
  const key = roleRaw.includes('ai') || roleRaw.includes('ml')
    ? 'ai'
    : roleRaw.includes('back')
    ? 'backend'
    : roleRaw.includes('front')
    ? 'frontend'
    : roleRaw.includes('sde') || roleRaw.includes('dsa')
    ? 'sde'
    : 'fullstack';
  const matrix = ROLE_CORE_SKILLS[key];

  const corpus = [
    ...dataset.skills.map((s) => s.name),
    ...dataset.projects.flatMap((p) => [...(p.technologies || []), p.title, p.summary || '']),
    ...dataset.learningRecords.map((l) => l.title),
  ]
    .join(' ')
    .toLowerCase();

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];
  for (const core of matrix.core) {
    const token = core.toLowerCase();
    if (corpus.includes(token) || (token === 'sql' && corpus.includes('postgres'))) {
      matchedSkills.push(core);
    } else {
      missingSkills.push(core);
    }
  }

  const readinessPct = Math.round((matchedSkills.length / Math.max(1, matrix.core.length)) * 100);
  const topCat = [...dataset.categoryHours].sort((a, b) => b.hours - a.hours)[0];

  const summaryLines = [
    `Target role: ${dataset.profile?.targetRole?.trim() || matrix.label}`,
    `Core skill coverage: ${matchedSkills.length}/${matrix.core.length} (${readinessPct}%)`,
    `Hours logged this week: ${dataset.weeklyHours.toFixed(1)}h${topCat ? ` · Top focus: ${topCat.category} (${topCat.hours.toFixed(1)}h)` : ''}`,
    missingSkills.length > 0
      ? `Top gaps to close next: ${missingSkills.slice(0, 3).join(', ')}`
      : 'Strong baseline across all core skills — focus on depth and interview drills.',
  ];

  const actionChecklist = [
    ...missingSkills.slice(0, 3).map((s) => `Build or log 1 focused session on ${s}`),
    'Run 2 offline mock interview drills and review weak rubrics',
    'Clear due spaced-repetition topics before starting new material',
  ];

  return {
    targetRoleLabel: dataset.profile?.targetRole?.trim() || matrix.label,
    matchedSkills,
    missingSkills,
    readinessPct,
    summaryLines,
    actionChecklist,
  };
}

export function extractFollowUpAlerts(
  dataset: CoachSuiteDataset,
  horizonDays = 7,
): FollowUpAlertItem[] {
  const alerts: FollowUpAlertItem[] = [];
  const today = dataset.todayDate;

  for (const o of dataset.opportunities) {
    if (o.status === 'Rejected' || o.status === 'Withdrawn' || o.status === 'Offer') continue;
    const targetDate = o.followUpDate || o.deadline || '';
    if (!targetDate) continue;
    const dateKey = targetDate.slice(0, 10);
    const delta = diffDaysIso(today, dateKey);
    if (delta <= horizonDays) {
      alerts.push({
        id: `opp:${o.id}`,
        kind: 'opportunity',
        title: `${o.title}${o.company ? ` @ ${o.company}` : ''}`,
        subtitle: o.followUpDate
          ? o.nextAction || 'Follow up on application'
          : `Application deadline (${o.status || 'Saved'})`,
        dueDate: dateKey,
        overdue: delta < 0,
        daysDelta: delta,
        route: '/opportunities',
      });
    }
  }

  for (const c of dataset.contacts) {
    if (!c.followUpDate) continue;
    const dateKey = c.followUpDate.slice(0, 10);
    const delta = diffDaysIso(today, dateKey);
    if (delta <= horizonDays) {
      alerts.push({
        id: `contact:${c.id}`,
        kind: 'recruiter',
        title: `Follow up with ${c.name}`,
        subtitle: [c.role, c.company].filter(Boolean).join(' · ') || 'Recruiter / network contact',
        dueDate: dateKey,
        overdue: delta < 0,
        daysDelta: delta,
        route: '/networking',
      });
    }
  }

  for (const g of dataset.goals) {
    if (g.status === 'Completed' || g.status === 'Archived' || !g.targetDate) continue;
    const dateKey = g.targetDate.slice(0, 10);
    const delta = diffDaysIso(today, dateKey);
    if (delta <= horizonDays) {
      alerts.push({
        id: `goal:${g.id}`,
        kind: 'goal',
        title: g.title,
        subtitle: `Goal target · ${g.progressPct ?? 0}% complete`,
        dueDate: dateKey,
        overdue: delta < 0,
        daysDelta: delta,
        route: '/goals',
      });
    }
  }

  return alerts.sort((a, b) => a.daysDelta - b.daysDelta);
}

export function buildAutoPortfolioMarkdown(dataset: CoachSuiteDataset): string {
  const name = dataset.profile?.fullName?.trim() || 'CareerOS Portfolio Summary';
  const role = dataset.profile?.targetRole?.trim() || dataset.profile?.headline?.trim() || 'Software Engineer';
  const lines: string[] = [
    `# ${name}`,
    `**Target Role:** ${role}`,
    `**Recorded Effort:** ${dataset.totalRecordedHours.toFixed(1)}h total (${dataset.weeklyHours.toFixed(1)}h this week) · **Projects:** ${dataset.projects.length} · **Skills:** ${dataset.skills.length} · **Achievements:** ${dataset.achievements.length}`,
    '',
  ];

  if (dataset.profile?.bio?.trim()) {
    lines.push('## Summary', dataset.profile.bio.trim(), '');
  }

  lines.push('## Skills');
  if (dataset.skills.length === 0) {
    lines.push('_No skills recorded yet._');
  } else {
    const byStage = new Map<string, string[]>();
    for (const s of dataset.skills) {
      const stage = s.stage || 'Active';
      byStage.set(stage, [...(byStage.get(stage) || []), s.name]);
    }
    for (const [stage, items] of byStage.entries()) {
      lines.push(`- **${stage}:** ${items.join(', ')}`);
    }
  }
  lines.push('');

  lines.push('## Projects');
  if (dataset.projects.length === 0) {
    lines.push('_No projects added yet._');
  } else {
    for (const p of dataset.projects) {
      const tech = p.technologies?.length ? ` · *${p.technologies.slice(0, 6).join(', ')}*` : '';
      lines.push(`### ${p.title} (${p.status || 'Active'})${tech}`);
      if (p.summary?.trim()) lines.push(p.summary.trim());
      if (p.outcomes?.trim()) lines.push(`- **Outcome:** ${p.outcomes.trim()}`);
      if (p.challenges?.trim()) lines.push(`- **Challenge Solved:** ${p.challenges.trim()}`);
      lines.push('');
    }
  }

  if (dataset.achievements.length > 0) {
    lines.push('## Verified Achievements');
    for (const a of dataset.achievements) {
      lines.push(
        `- **${a.title}**${a.type ? ` (${a.type})` : ''}${a.issuer ? ` — ${a.issuer}` : ''}${a.achievedDate ? ` · ${a.achievedDate}` : ''}`,
      );
    }
    lines.push('');
  }

  lines.push(`_Generated locally on ${dataset.todayDate} from real CareerOS records (zero external API)._`);
  return lines.join('\n');
}

export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPrintableDossierHtml(dataset: CoachSuiteDataset): string {
  const name = escapeHtml(dataset.profile?.fullName?.trim() || 'CareerOS Candidate Dossier');
  const role = escapeHtml(dataset.profile?.targetRole?.trim() || dataset.profile?.headline?.trim() || 'Software Engineer');
  const bio = escapeHtml(dataset.profile?.bio?.trim() || '');
  const digest = buildWeeklySkillGapDigest(dataset);

  const projectsHtml = dataset.projects.length
    ? dataset.projects
        .map(
          (p) => `
      <div class="card">
        <div class="card-head">
          <strong>${escapeHtml(p.title)}</strong>
          <span class="tag">${escapeHtml(p.status || 'Active')}</span>
        </div>
        ${p.technologies?.length ? `<div class="muted">${escapeHtml(p.technologies.join(' · '))}</div>` : ''}
        ${p.summary ? `<p>${escapeHtml(p.summary)}</p>` : ''}
        ${p.outcomes ? `<p><strong>Outcome:</strong> ${escapeHtml(p.outcomes)}</p>` : ''}
      </div>`,
        )
        .join('')
    : '<p class="muted">No projects logged yet.</p>';

  const skillsHtml = dataset.skills.length
    ? dataset.skills
        .map((s) => `<span class="chip">${escapeHtml(s.name)}${s.stage ? ` (${escapeHtml(s.stage)})` : ''}</span>`)
        .join('')
    : '<p class="muted">No skills recorded yet.</p>';

  const achHtml = dataset.achievements.length
    ? `<ul>${dataset.achievements
        .map(
          (a) =>
            `<li><strong>${escapeHtml(a.title)}</strong>${a.issuer ? ` — ${escapeHtml(a.issuer)}` : ''}${
              a.achievedDate ? ` (${escapeHtml(a.achievedDate)})` : ''
            }</li>`,
        )
        .join('')}</ul>`
    : '<p class="muted">No achievements logged yet.</p>';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${name} — Career Dossier</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111612; margin: 28px; line-height: 1.45; }
  h1 { margin: 0 0 4px; font-size: 24px; }
  h2 { margin: 22px 0 8px; font-size: 15px; text-transform: uppercase; letter-spacing: 0.05em; color: #365900; border-bottom: 1.5px solid #dce5d8; padding-bottom: 4px; }
  .sub { color: #546156; font-size: 13px; margin-bottom: 14px; }
  .kpis { display: flex; gap: 14px; flex-wrap: wrap; margin: 14px 0; }
  .kpi { border: 1px solid #d5ded2; border-radius: 8px; padding: 8px 12px; min-width: 110px; }
  .kpi b { display: block; font-size: 18px; }
  .kpi span { font-size: 11px; color: #5b685d; }
  .card { border: 1px solid #dfe6dc; border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; page-break-inside: avoid; }
  .card-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .tag { font-size: 11px; background: #eef6e4; color: #2f5700; padding: 2px 7px; border-radius: 4px; }
  .chip { display: inline-block; font-size: 11px; border: 1px solid #d5ded2; border-radius: 4px; padding: 2px 7px; margin: 2px 4px 2px 0; }
  .muted { color: #647066; font-size: 12px; }
  p { margin: 6px 0 0; font-size: 12.5px; }
  ul { margin: 6px 0 0; padding-left: 18px; font-size: 12.5px; }
  footer { margin-top: 26px; font-size: 11px; color: #6f7c71; border-top: 1px solid #e4e9e2; padding-top: 8px; }
</style>
</head>
<body>
  <h1>${name}</h1>
  <div class="sub">${role} · Generated ${escapeHtml(dataset.todayDate)}</div>
  ${bio ? `<p>${bio}</p>` : ''}
  <div class="kpis">
    <div class="kpi"><b>${dataset.totalRecordedHours.toFixed(1)}h</b><span>Total logged</span></div>
    <div class="kpi"><b>${dataset.weeklyHours.toFixed(1)}h</b><span>This week</span></div>
    <div class="kpi"><b>${digest.readinessPct}%</b><span>Core skill match</span></div>
    <div class="kpi"><b>${dataset.projects.length}</b><span>Projects</span></div>
    <div class="kpi"><b>${dataset.achievements.length}</b><span>Achievements</span></div>
  </div>
  <h2>Skills</h2>
  <div>${skillsHtml}</div>
  <h2>Projects</h2>
  ${projectsHtml}
  <h2>Achievements</h2>
  ${achHtml}
  <h2>Weekly Focus &amp; Gaps</h2>
  <ul>${digest.summaryLines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
  <footer>Generated offline from verified CareerOS records. No external AI API used.</footer>
</body>
</html>`;
}
