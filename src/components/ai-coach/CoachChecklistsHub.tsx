import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  BookOpenCheck,
  Check,
  Clock,
  Copy,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext.tsx';
import {
  buildSpacedRevisionQueue,
  buildWeeklySkillGapDigest,
  computeNextSpacedState,
  extractFollowUpAlerts,
  type CoachSuiteDataset,
  type SpacedRevisionState,
  type SpacedTopicInput,
} from '../../lib/offlineCoachSuite.ts';
import { SurfaceCard } from '../ui/Primitives.tsx';

const SPACED_KEY = 'careeros_spaced_repetition_v1';
const FOLLOWUP_DONE_KEY = 'careeros_followup_done_v1';
const DIGEST_DONE_KEY = 'careeros_digest_checklist_v1';

export function CoachChecklistsHub({ dataset }: { dataset: CoachSuiteDataset }) {
  const { toast } = useToast();

  const [spacedMap, setSpacedMap] = useState<Record<string, SpacedRevisionState>>(() => {
    try {
      const raw = localStorage.getItem(SPACED_KEY);
      return raw ? (JSON.parse(raw) as Record<string, SpacedRevisionState>) : {};
    } catch {
      return {};
    }
  });

  const [doneFollowUps, setDoneFollowUps] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem(FOLLOWUP_DONE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });

  const [doneDigest, setDoneDigest] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(DIGEST_DONE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const topics: SpacedTopicInput[] = useMemo(() => {
    const list: SpacedTopicInput[] = [];
    for (const c of dataset.concepts) {
      list.push({
        id: c.id,
        title: c.title,
        source: 'concept',
        category: c.goalTitle,
        status: c.status,
        lastTouchedDate: c.updatedAt,
      });
    }
    for (const l of dataset.learningRecords) {
      list.push({
        id: l.id,
        title: l.title,
        source: 'learning',
        category: l.category,
        status: l.status,
        lastTouchedDate: l.updatedAt,
      });
    }
    for (const s of dataset.skills) {
      list.push({
        id: s.id,
        title: s.name,
        source: 'skill',
        category: s.category,
        status: s.stage,
      });
    }
    return list;
  }, [dataset]);

  const queue = useMemo(
    () => buildSpacedRevisionQueue(topics, spacedMap, dataset.todayDate),
    [topics, spacedMap, dataset.todayDate],
  );
  const dueTopics = queue.filter((q) => q.isDue);
  const upcomingTopics = queue.filter((q) => !q.isDue && !q.mastered).slice(0, 6);

  const followUps = useMemo(() => extractFollowUpAlerts(dataset, 7), [dataset]);
  const digest = useMemo(() => buildWeeklySkillGapDigest(dataset), [dataset]);

  const applySpacedAction = (itemKey: string, action: 'revised' | 'needs_review' | 'snooze' | 'mastered') => {
    const nextState = computeNextSpacedState(spacedMap[itemKey], action, itemKey, dataset.todayDate);
    const next = { ...spacedMap, [itemKey]: nextState };
    setSpacedMap(next);
    try {
      localStorage.setItem(SPACED_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (action === 'revised') toast.success(`Scheduled next review for ${nextState.nextReviewDate}`);
    if (action === 'needs_review') toast.info('Moved back to tomorrow for revision');
    if (action === 'snooze') toast.info('Snoozed 1 day');
    if (action === 'mastered') toast.success('Marked Mastered (next check in 30d)');
  };

  const toggleFollowUpDone = (id: string) => {
    const next = { ...doneFollowUps };
    if (next[id]) delete next[id];
    else next[id] = dataset.todayDate;
    setDoneFollowUps(next);
    try {
      localStorage.setItem(FOLLOWUP_DONE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const toggleDigestItem = (label: string) => {
    const next = { ...doneDigest, [label]: !doneDigest[label] };
    setDoneDigest(next);
    try {
      localStorage.setItem(DIGEST_DONE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const copyDigest = async () => {
    const text = [
      `Weekly Skill-Gap Digest (${dataset.todayDate})`,
      ...digest.summaryLines.map((l) => `- ${l}`),
      '',
      'Action Checklist:',
      ...digest.actionChecklist.map((a) => `[${doneDigest[a] ? 'x' : ' '}] ${a}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Weekly skill-gap digest copied!');
    } catch {
      toast.error('Could not copy digest.');
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Weekly Skill-Gap Digest Checklist */}
      <SurfaceCard className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold font-display flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>Weekly Skill-Gap Digest</span>
            </h3>
            <p className="text-xs text-[#58635A] dark:text-[#9AA39C] mt-0.5">
              {digest.targetRoleLabel} · <strong>{digest.readinessPct}%</strong> core skill match
            </p>
          </div>
          <button
            type="button"
            onClick={copyDigest}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] text-xs font-semibold hover:border-[#B9FF62] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> Copy Digest
          </button>
        </div>

        <div className="h-2 rounded-full bg-[#E6ECE5] dark:bg-[#232924] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#6EA900] dark:bg-[#B9FF62] transition-all"
            style={{ width: `${digest.readinessPct}%` }}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1.5">
            {digest.summaryLines.map((line) => (
              <div key={line} className="text-[#4D584F] dark:text-[#B4BEB6]">
                • {line}
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            {digest.actionChecklist.map((item) => {
              const checked = Boolean(doneDigest[item]);
              return (
                <label
                  key={item}
                  className="flex items-center gap-2 p-2 rounded-lg bg-[#F4F6F3] dark:bg-[#0E110F] cursor-pointer"
                >
                  <input type="checkbox" checked={checked} onChange={() => toggleDigestItem(item)} />
                  <span className={checked ? 'line-through text-[#6E7A70]' : 'font-medium'}>{item}</span>
                </label>
              );
            })}
          </div>
        </div>
      </SurfaceCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 2. Spaced-Repetition Review Queue (Simple Checklist) */}
        <SurfaceCard className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold font-display flex items-center gap-2">
                <BookOpenCheck className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                <span>Spaced-Repetition Revisions</span>
              </h3>
              <p className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                {dueTopics.length} due today · Intervals: 1d → 3d → 7d → 14d → 30d
              </p>
            </div>
          </div>

          {dueTopics.length === 0 ? (
            <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-4 text-xs text-[#58635A] dark:text-[#9AA39C]">
              All caught up! Add roadmap concepts, learning records, or skills to schedule automatic revisions.
            </div>
          ) : (
            <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
              {dueTopics.slice(0, 10).map((t) => (
                <div key={t.itemKey} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{t.title}</div>
                    <div className="text-[11px] text-[#647066] dark:text-[#8E9890]">
                      {t.source} {t.category ? `· ${t.category}` : ''} · rev #{t.reviewCount + 1}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => applySpacedAction(t.itemKey, 'revised')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#B9FF62] text-[#0B0D0C] text-[11px] font-bold cursor-pointer"
                    >
                      <Check className="w-3 h-3" /> Revised
                    </button>
                    <button
                      type="button"
                      onClick={() => applySpacedAction(t.itemKey, 'snooze')}
                      title="Snooze 1 day"
                      className="px-2 py-1.5 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] text-[11px] font-medium cursor-pointer"
                    >
                      <Clock className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applySpacedAction(t.itemKey, 'needs_review')}
                      title="Reset to 1-day review"
                      className="px-2 py-1.5 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] text-[11px] font-medium cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {upcomingTopics.length > 0 && (
            <div className="pt-2 border-t border-[#EAEEE9] dark:border-[#202621]">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E7A70] mb-1.5">
                Upcoming Scheduled
              </div>
              <div className="space-y-1 text-xs">
                {upcomingTopics.map((u) => (
                  <div key={u.itemKey} className="flex items-center justify-between gap-2 text-[#58635A] dark:text-[#9AA39C]">
                    <span className="truncate">{u.title}</span>
                    <span className="font-mono text-[11px] shrink-0">{u.nextReviewDate}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </SurfaceCard>

        {/* 3. Recruiter Follow-Ups & Deadlines Checklist */}
        <SurfaceCard className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold font-display flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#FF7A3D]" />
                <span>Follow-Ups &amp; Deadlines (Next 7 Days)</span>
              </h3>
              <p className="text-xs text-[#58635A] dark:text-[#9AA39C]">
                Recruiters, job applications, and due goal targets
              </p>
            </div>
          </div>

          {followUps.length === 0 ? (
            <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] p-4 text-xs text-[#58635A] dark:text-[#9AA39C] space-y-2">
              <p>No overdue follow-ups or deadlines in the next 7 days.</p>
              <div className="flex flex-wrap gap-3 font-semibold text-[#3E6E00] dark:text-[#B9FF62]">
                <Link to="/opportunities" className="hover:underline">Opportunities</Link>
                <Link to="/networking" className="hover:underline">Contacts</Link>
                <Link to="/goals" className="hover:underline">Goals</Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
              {followUps.map((f) => {
                const isDone = Boolean(doneFollowUps[f.id]);
                return (
                  <div key={f.id} className="py-2.5 flex items-start justify-between gap-2">
                    <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={() => toggleFollowUpDone(f.id)}
                        className="mt-1"
                      />
                      <div className="min-w-0">
                        <div className={`text-sm font-semibold truncate ${isDone ? 'line-through text-[#6E7A70]' : ''}`}>
                          {f.title}
                        </div>
                        <div className="text-[11px] text-[#647066] dark:text-[#8E9890] flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1">
                            <Target className="w-3 h-3" /> {f.subtitle}
                          </span>
                          <span className={f.overdue ? 'font-bold text-[#C24A10] dark:text-[#FF7A3D]' : ''}>
                            {f.overdue ? `Overdue ${Math.abs(f.daysDelta)}d` : f.daysDelta === 0 ? 'Due today' : `In ${f.daysDelta}d`}
                          </span>
                        </div>
                      </div>
                    </label>
                    <Link
                      to={f.route}
                      className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62] inline-flex items-center gap-0.5 shrink-0 hover:underline mt-0.5"
                    >
                      Open <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
