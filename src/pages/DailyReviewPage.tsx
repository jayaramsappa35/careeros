import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, CheckCircle2, FileText, History, RefreshCw, Save, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { fetchWithOfflineCache, queueMutation } from '../lib/syncEngine.ts';
import { SafeMarkdown, CopyMarkdownButton } from '../components/SafeMarkdown.tsx';
import type { DailyReview, DailyReviewSnapshot } from '../types/career.ts';
import {
  SurfaceCard,
  Field,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  formatShortDate,
  inputClass,
  textareaClass,
  todayIso,
} from '../components/ui/Primitives.tsx';

export function DailyReviewPage({ onDataChanged, embedded = false }: { onDataChanged?: () => void; embedded?: boolean }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const userId = user?.uid || '';

  const initialDate = searchParams.get('date');
  const [selectedDate, setSelectedDate] = useState(
    initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? initialDate : todayIso(),
  );
  const [review, setReview] = useState<DailyReview | null>(null);
  const [snapshot, setSnapshot] = useState<DailyReviewSnapshot | null>(null);
  const [history, setHistory] = useState<DailyReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  const [learnedText, setLearnedText] = useState('');
  const [builtText, setBuiltText] = useState('');
  const [completedText, setCompletedText] = useState('');
  const [struggledText, setStruggledText] = useState('');
  const [nextPlanText, setNextPlanText] = useState('');
  const [reportMarkdown, setReportMarkdown] = useState('');

  const applyDraftFields = (r: DailyReview | null, drafts?: Record<string, string>) => {
    setLearnedText(r?.learnedText || drafts?.learnedText || '');
    setBuiltText(r?.builtText || drafts?.builtText || '');
    setCompletedText(r?.completedText || drafts?.completedText || '');
    setStruggledText(r?.struggledText || drafts?.struggledText || '');
    setNextPlanText(r?.nextPlanText || drafts?.nextPlanText || '');
    setReportMarkdown(r?.reportMarkdown || '');
  };

  const loadDay = useCallback(
    async (dateStr: string) => {
      if (!userId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [{ data: dayRes }, { data: histRes }] = await Promise.all([
          fetchWithOfflineCache<{
            review: DailyReview | null;
            liveSnapshot: DailyReviewSnapshot;
            suggestedDrafts: Record<string, string>;
          }>(userId, `dailyReview:${dateStr}`, `/api/v1/daily-reviews/${dateStr}`),
          fetchWithOfflineCache<{ items: DailyReview[] }>(
            userId,
            'dailyReviews:history',
            '/api/v1/daily-reviews',
          ),
        ]);
        setReview(dayRes.review);
        setSnapshot(dayRes.liveSnapshot);
        applyDraftFields(dayRes.review, dayRes.suggestedDrafts);
        setHistory(histRes.items ?? []);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not load daily review');
      } finally {
        setLoading(false);
      }
    },
    [userId, toast],
  );

  useEffect(() => {
    loadDay(selectedDate);
  }, [selectedDate, loadDay]);

  const generateFromRecords = async () => {
    setSaving(true);
    try {
      const r = await authFetch('/api/v1/daily-reviews/generate', {
        method: 'POST',
        body: JSON.stringify({ reviewDate: selectedDate }),
      });
      if (!r.ok) throw new Error('Could not generate report');
      const d = await r.json();
      setReview(d.review);
      setSnapshot(d.liveSnapshot);
      applyDraftFields(d.review);
      toast.success('Draft populated from your real records');
      loadDay(selectedDate);
    } catch {
      toast.error('Could not generate report from records');
    } finally {
      setSaving(false);
    }
  };

  const saveDraft = async (finalize = false) => {
    const payload = {
      reviewDate: selectedDate,
      learnedText,
      builtText,
      completedText,
      struggledText,
      nextPlanText,
      reportMarkdown: reportMarkdown.trim(),
      status: finalize ? 'finalized' : 'draft',
    };

    setSaving(true);
    try {
      // Ensure a draft exists first when finalizing
      if (finalize) {
        await authFetch(`/api/v1/daily-reviews/${selectedDate}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        const fRes = await authFetch(`/api/v1/daily-reviews/${selectedDate}/finalize`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (!fRes.ok) throw new Error('Could not finalize review');
        const fd = await fRes.json();
        setReview(fd.review);
        setSnapshot(fd.liveSnapshot);
        setReportMarkdown(fd.review.reportMarkdown || '');
        toast.success('Daily review finalized and archived');
      } else {
        const res = await authFetch(`/api/v1/daily-reviews/${selectedDate}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error('Could not save draft');
        const d = await res.json();
        setReview(d.review);
        setSnapshot(d.liveSnapshot);
        setReportMarkdown(d.review.reportMarkdown || '');
        toast.success('Daily review draft saved');
      }
      onDataChanged?.();
      loadDay(selectedDate);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {!embedded ? (
        <PageHeader
          title="Daily Accountability Report"
          subtitle="Scheduled at 9:30 PM (Asia/Kolkata). Review completed, snoozed, verified, and unverified work before finalizing."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                className={`${inputClass} w-auto tabular-nums`}
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
              <SecondaryButton type="button" onClick={generateFromRecords} disabled={saving}>
                <RefreshCw className={`w-4 h-4 ${saving ? 'animate-spin' : ''}`} />
                <span>Generate from Records</span>
              </SecondaryButton>
            </div>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#58635A] dark:text-[#96A198]">
            Daily report &amp; evening review (scheduled 9:30 PM Asia/Kolkata).
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              className={`${inputClass} w-auto tabular-nums`}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
            <SecondaryButton type="button" onClick={generateFromRecords} disabled={saving}>
              <RefreshCw className={`w-4 h-4 ${saving ? 'animate-spin' : ''}`} />
              <span>Generate from Records</span>
            </SecondaryButton>
          </div>
        </div>
      )}

      {snapshot && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <SurfaceCard className="p-4">
            <div className="text-xs text-[#6E7A70]">Actual Logged</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums">
              {(snapshot.actualMinutesTotal / 60).toFixed(1)}h
            </div>
            <div className="text-[11px] text-[#6E7A70] tabular-nums">
              {snapshot.actualMinutesTotal} min across {snapshot.activitiesCount + snapshot.studySessionsCount + snapshot.commSessionsCount} entries
            </div>
          </SurfaceCard>
          <SurfaceCard className="p-4">
            <div className="text-xs text-[#6E7A70]">Estimated Time</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums">
              {snapshot.estimatedMinutesTotal > 0 ? `${(snapshot.estimatedMinutesTotal / 60).toFixed(1)}h` : '—'}
            </div>
            <div className="text-[11px] text-[#6E7A70] tabular-nums">
              {snapshot.estimatedMinutesTotal > 0 ? `${snapshot.estimatedMinutesTotal} min planned` : 'No estimates recorded'}
            </div>
          </SurfaceCard>
          <SurfaceCard className="p-4">
            <div className="text-xs text-[#6E7A70]">Check-Ins & Hold</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums">
              {snapshot.checkInsCompleted}
            </div>
            <div className="text-[11px] text-[#6E7A70] tabular-nums">
              {snapshot.checkInsMissed} unanswered · {snapshot.checkInsSnoozedOrHold ?? 0} snoozed/hold
            </div>
          </SurfaceCard>
          <SurfaceCard className="p-4">
            <div className="text-xs text-[#6E7A70]">Evidence & Verification</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums">
              <span className="text-[#3E6E00] dark:text-[#B9FF62]">{snapshot.checkInsVerified ?? 0}</span>
              <span className="mx-1 text-sm font-normal text-[#6E7A70]">/</span>
              <span className="text-[#D15115] dark:text-[#FF7A3D]">{snapshot.checkInsUnverified ?? 0}</span>
            </div>
            <div className="text-[11px] text-[#6E7A70] tabular-nums">
              verified / unverified · {snapshot.checkInsEvidenceSubmitted ?? 0} submitted
            </div>
          </SurfaceCard>
        </div>
      )}

      {snapshot && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SurfaceCard className="p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#3E6E00] dark:text-[#B9FF62]" />
              <span>Verified Accomplishments ({snapshot.verifiedAccomplishments?.length ?? 0})</span>
            </div>
            {!snapshot.verifiedAccomplishments || snapshot.verifiedAccomplishments.length === 0 ? (
              <div className="text-xs text-[#6E7A70]">
                No independently verified accomplishments yet for this date.
              </div>
            ) : (
              <ul className="space-y-2 text-xs">
                {snapshot.verifiedAccomplishments.map((v) => (
                  <li
                    key={`${v.kind}-${v.id}`}
                    className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#B9FF62]/30 px-3 py-2"
                  >
                    <div className="font-medium">{v.title}</div>
                    <div className="text-[11px] text-[#3E6E00] dark:text-[#B9FF62]">
                      {v.kind} · {v.evidenceType || 'Verified proof'}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>

          <SurfaceCard className="p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShieldAlert className="w-4 h-4 text-[#D15115] dark:text-[#FF7A3D]" />
              <span>Unverified / Self-Reported ({snapshot.unverifiedAccomplishments?.length ?? 0})</span>
            </div>
            {!snapshot.unverifiedAccomplishments || snapshot.unverifiedAccomplishments.length === 0 ? (
              <div className="text-xs text-[#6E7A70]">
                No unverified accomplishments reported on this date.
              </div>
            ) : (
              <ul className="space-y-2 text-xs max-h-52 overflow-y-auto">
                {snapshot.unverifiedAccomplishments.map((u) => (
                  <li
                    key={`${u.kind}-${u.id}`}
                    className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3 py-2"
                  >
                    <div className="font-medium">{u.title}</div>
                    <div className="text-[11px] text-[#D15115] dark:text-[#FF7A3D]">
                      {u.kind} · {u.status}
                      {u.reason ? ` · ${u.reason}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>

          <SurfaceCard className="p-5 space-y-3">
            <div className="text-sm font-semibold">
              Completed Check-Ins ({snapshot.completedCheckInsList?.length ?? 0})
            </div>
            {!snapshot.completedCheckInsList || snapshot.completedCheckInsList.length === 0 ? (
              <div className="text-xs text-[#6E7A70]">No hourly check-ins reported on this date.</div>
            ) : (
              <ul className="space-y-2 text-xs max-h-52 overflow-y-auto">
                {snapshot.completedCheckInsList.map((ci) => (
                  <li
                    key={ci.id}
                    className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium truncate">{ci.activityPerformed}</span>
                      <span className="font-mono text-[11px] text-[#6E7A70] shrink-0 tabular-nums">
                        {ci.windowStart}–{ci.windowEnd}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6E7A70]">
                      {ci.category} · {ci.actualMinutes}m · {ci.accountabilityStatus}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>

          <SurfaceCard className="p-5 space-y-3">
            <div className="text-sm font-semibold">
              Unanswered, Snoozed & On Hold ({snapshot.unansweredOrSnoozedList?.length ?? 0})
            </div>
            {!snapshot.unansweredOrSnoozedList || snapshot.unansweredOrSnoozedList.length === 0 ? (
              <div className="text-xs text-[#6E7A70]">No snoozed or on-hold check-ins left open for this date.</div>
            ) : (
              <ul className="space-y-2 text-xs max-h-52 overflow-y-auto">
                {snapshot.unansweredOrSnoozedList.map((ci) => (
                  <li
                    key={ci.id}
                    className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#FF7A3D]/30 px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium tabular-nums">
                        {ci.windowStart}–{ci.windowEnd}
                      </span>
                      <span className="text-[#D15115] dark:text-[#FF7A3D] font-semibold">
                        {ci.accountabilityStatus}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6E7A70] tabular-nums">
                      Snoozed {ci.snoozeCount}×{ci.holdReason ? ` · ${ci.holdReason}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 space-y-5">
          <SurfaceCard className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#3E6E00] dark:text-[#B9FF62]" />
                <h2 className="text-sm font-semibold">
                  Reflection — {formatShortDate(selectedDate)}
                </h2>
                {review?.status === 'finalized' && (
                  <span className="text-xs font-semibold text-[#3E6E00] dark:text-[#B9FF62]">
                    · Finalized
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {reportMarkdown && <CopyMarkdownButton markdown={reportMarkdown} />}
                <button
                  type="button"
                  onClick={() => setPreviewMode((v) => !v)}
                  className="min-h-[34px] px-3 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] text-xs font-medium cursor-pointer"
                >
                  {previewMode ? 'Edit Fields' : 'Preview Report'}
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-10 text-center text-sm text-[#6E7A70]">Loading review…</div>
            ) : previewMode ? (
              <div className="space-y-4">
                <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-5">
                  <SafeMarkdown content={reportMarkdown || 'Click "Generate from Records" or save your draft to preview the formatted report.'} />
                </div>
                <Field label="Edit Report Markdown (optional)">
                  <textarea
                    className={`${textareaClass} font-mono text-xs min-h-[200px]`}
                    value={reportMarkdown}
                    onChange={(e) => setReportMarkdown(e.target.value)}
                  />
                </Field>
              </div>
            ) : (
              <div className="space-y-4">
                <Field label="What did you learn today?">
                  <textarea
                    className={textareaClass}
                    value={learnedText}
                    onChange={(e) => setLearnedText(e.target.value)}
                    placeholder="Concepts, debugging lessons, documentation notes…"
                  />
                </Field>
                <Field label="What did you build?">
                  <textarea
                    className={textareaClass}
                    value={builtText}
                    onChange={(e) => setBuiltText(e.target.value)}
                    placeholder="Features shipped, PRs, prototypes, scripts…"
                  />
                </Field>
                <Field label="What did you complete?">
                  <textarea
                    className={textareaClass}
                    value={completedText}
                    onChange={(e) => setCompletedText(e.target.value)}
                    placeholder="Finished milestones, assignments, practice sets…"
                  />
                </Field>
                <Field label="What did you struggle with?">
                  <textarea
                    className={textareaClass}
                    value={struggledText}
                    onChange={(e) => setStruggledText(e.target.value)}
                    placeholder="Blockers, confusion points, time drains…"
                  />
                </Field>
                <Field label="What do you plan to do next?">
                  <textarea
                    className={textareaClass}
                    value={nextPlanText}
                    onChange={(e) => setNextPlanText(e.target.value)}
                    placeholder="Top 1–3 priorities for tomorrow…"
                  />
                </Field>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
              <SecondaryButton type="button" onClick={() => saveDraft(false)} disabled={saving}>
                <Save className="w-4 h-4" />
                <span>Save Draft</span>
              </SecondaryButton>
              <PrimaryButton type="button" onClick={() => saveDraft(true)} disabled={saving}>
                <CheckCircle2 className="w-4 h-4" />
                <span>{review?.status === 'finalized' ? 'Update Finalized Report' : 'Finalize Daily Report'}</span>
              </PrimaryButton>
            </div>
          </SurfaceCard>
        </div>

        <div className="xl:col-span-4 space-y-5">
          {snapshot && (
            <SurfaceCard className="p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShieldAlert className="w-4 h-4 text-[#D15115] dark:text-[#FF7A3D]" />
                <span>Unfinished Tasks ({(snapshot.unfinishedTasks || []).length})</span>
              </div>
              {(snapshot.unfinishedTasks || []).length === 0 ? (
                <div className="text-xs text-[#6E7A70]">No overdue or incomplete items right now.</div>
              ) : (
                <ul className="space-y-2 text-xs">
                  {(snapshot.unfinishedTasks || []).slice(0, 8).map((t) => (
                    <li
                      key={`${t.kind}-${t.id}`}
                      className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3 py-2"
                    >
                      <div className="font-medium">{t.title}</div>
                      <div className="text-[11px] text-[#6E7A70] tabular-nums">
                        {t.kind} · {t.status} · {t.dueDate}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          )}

          {snapshot && (
            <SurfaceCard className="p-5 space-y-3">
              <div className="text-sm font-semibold">
                Missing Evidence ({(snapshot.missingEvidence || []).length})
              </div>
              {(snapshot.missingEvidence || []).length === 0 ? (
                <div className="text-xs text-[#6E7A70]">All tracked achievements have supporting proof attached.</div>
              ) : (
                <ul className="space-y-2 text-xs">
                  {(snapshot.missingEvidence || []).slice(0, 8).map((m) => (
                    <li
                      key={`${m.kind}-${m.id}`}
                      className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3 py-2"
                    >
                      <div className="font-medium">{m.title}</div>
                      <div className="text-[11px] text-[#D15115] dark:text-[#FF7A3D] tabular-nums">
                        {m.kind} · {m.status}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          )}

          <SurfaceCard className="p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <History className="w-4 h-4 text-[#6E7A70]" />
              <span>Historical Reviews</span>
            </div>
            {history.length === 0 ? (
              <div className="text-xs text-[#6E7A70]">No archived daily reviews yet.</div>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {history.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setSelectedDate(h.reviewDate)}
                    className={`w-full text-left flex items-center justify-between px-3 py-2 rounded-xl text-xs transition cursor-pointer ${
                      h.reviewDate === selectedDate
                        ? 'bg-[#B9FF62]/15 border border-[#B9FF62]/40'
                        : 'hover:bg-[#EEF2ED] dark:hover:bg-[#1B211C]'
                    }`}
                  >
                    <span className="flex items-center gap-2 font-medium tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-[#6E7A70]" />
                      {h.reviewDate}
                    </span>
                    <span className={h.status === 'finalized' ? 'text-[#3E6E00] dark:text-[#B9FF62] font-semibold' : 'text-[#6E7A70]'}>
                      {h.status === 'finalized' ? 'Finalized' : 'Draft'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}
