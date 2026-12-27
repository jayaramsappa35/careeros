import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  ExternalLink,
  FolderGit2,
  History,
  MessageSquare,
  NotebookPen,
  Pencil,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  CommTopicStats,
  ConceptAssessmentEntry,
  ConceptLearningNotes,
  ConceptStatus,
  DsaTopicStats,
  GoalConceptRecord,
  GoalVerificationRecord,
  PaperTrackingState,
} from '../../types/personalGoals.ts';
import { getDeepPracticeGuide } from '../../data/personalGoals/deepPractice.ts';
import { getGoalAssessmentProfile } from '../../lib/personalGoalsEngine.ts';
import { subtopicCheckKey } from '../../lib/skillProgress.ts';
import { getLocalIsoDate } from '../../lib/dateUtils.ts';
import {
  Field,
  Modal,
  PrimaryButton,
  SecondaryButton,
  inputClass,
  textareaClass,
} from '../ui/Primitives.tsx';

export function conceptStatusClass(status: ConceptStatus): string {
  switch (status) {
    case 'Completed':
      return 'text-[#3D7A00] dark:text-[#B9FF62]';
    case 'In Progress':
      return 'text-[#1D4ED8] dark:text-[#93C5FD]';
    case 'Practice Required':
      return 'text-[#4F46E5] dark:text-[#A5B4FC]';
    case 'Assessment Pending':
      return 'text-[#B45309] dark:text-[#FBBF24]';
    case 'Revision Due':
      return 'text-[#C2410C] dark:text-[#FF7A3D]';
    default:
      return 'text-[#6E7A70] dark:text-[#8E9890]';
  }
}

export function conceptDotClass(status: ConceptStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-[#63B000] dark:bg-[#B9FF62]';
    case 'In Progress':
      return 'bg-[#2563EB] dark:bg-[#60A5FA]';
    case 'Practice Required':
      return 'bg-[#6366F1] dark:bg-[#818CF8]';
    case 'Assessment Pending':
      return 'bg-[#D97706] dark:bg-[#FBBF24]';
    case 'Revision Due':
      return 'bg-[#EA580C] dark:bg-[#FF7A3D]';
    default:
      return 'bg-[#C9D2C8] dark:bg-[#313A32]';
  }
}

interface ConceptDetailModalProps {
  concept: GoalConceptRecord | null;
  goalKey: string;
  goalTitle: string;
  verifications: GoalVerificationRecord[];
  onClose: () => void;
  onPatchConcept: (id: string, patch: Record<string, unknown>) => Promise<void>;
  onDeleteConcept: (id: string) => Promise<void>;
  onVerifyConcept: (
    id: string,
    payload: {
      outcomesChecked: Record<string, boolean>;
      selectedOptionIndex: number | null;
      practiceNote: string;
      confidenceScore: number;
      minutesSpent: number;
    },
  ) => Promise<{
    resultingStatus?: ConceptStatus;
    checkPassed?: boolean;
    explanation?: string;
    error?: string;
  }>;
  prevConcept?: { id: string; title: string } | null;
  nextConcept?: { id: string; title: string } | null;
  conceptPositionLabel?: string;
  onNavigateConcept?: (id: string) => void;
}

export function ConceptDetailModal({
  concept,
  goalKey,
  goalTitle,
  verifications,
  onClose,
  onPatchConcept,
  onDeleteConcept,
  onVerifyConcept,
  prevConcept = null,
  nextConcept = null,
  conceptPositionLabel = '',
  onNavigateConcept,
}: ConceptDetailModalProps) {
  const [mode, setMode] = useState<'learn' | 'notes' | 'verify' | 'edit'>('learn');
  const [busy, setBusy] = useState(false);

  // Structured Learning Record notes state
  const [notesDraft, setNotesDraft] = useState<Omit<ConceptLearningNotes, 'noteHistory' | 'updatedAt'>>({
    whatILearned: '',
    conceptsUnderstood: '',
    examplesPractised: '',
    problemsSolved: '',
    mistakesMade: '',
    couldNotUnderstand: '',
    nextAction: '',
    evidenceLinks: '',
  });
  const [showNoteHistory, setShowNoteHistory] = useState(true);
  const [draftSavedHint, setDraftSavedHint] = useState('');

  // Study time / evidence
  const [addMins, setAddMins] = useState('30');
  const [evUrl, setEvUrl] = useState('');
  const [evNotes, setEvNotes] = useState('');

  // Done Verification state ("What you should be able to do now")
  const [outcomesChecked, setOutcomesChecked] = useState<Record<string, boolean>>({});
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [practiceNote, setPracticeNote] = useState('');
  const [confidence, setConfidence] = useState(3);
  const [verifyMins, setVerifyMins] = useState('20');
  const [verifyResult, setVerifyResult] = useState<{
    status: ConceptStatus;
    checkPassed: boolean;
    explanation?: string;
  } | null>(null);
  const [verifyError, setVerifyError] = useState('');

  // Edit mode
  const [editTitle, setEditTitle] = useState('');
  const [editExplain, setEditExplain] = useState('');
  const [editWhy, setEditWhy] = useState('');
  const [editOutcome, setEditOutcome] = useState('');
  const [editSmaller, setEditSmaller] = useState('');
  const [editExercises, setEditExercises] = useState('');
  const [editMistakes, setEditMistakes] = useState('');
  const [editCriteria, setEditCriteria] = useState('');
  const [editPrereqs, setEditPrereqs] = useState('');
  const [editEstMins, setEditEstMins] = useState('45');

  // Recorded custom assessments
  const [assessTitle, setAssessTitle] = useState('');
  const [assessScore, setAssessScore] = useState('');
  const [assessPassed, setAssessPassed] = useState(true);
  const [assessNotes, setAssessNotes] = useState('');

  // DSA stats
  const [dsa, setDsa] = useState<DsaTopicStats>({
    attempted: 0,
    solvedIndependently: 0,
    solvedWithHints: 0,
    requiredSolution: 0,
    timeTakenMinutes: 0,
    mistakes: '',
    timeComplexity: '',
    spaceComplexity: '',
    revisionHistory: [],
  });
  const [dsaRevNote, setDsaRevNote] = useState('');

  // Communication stats
  const [comm, setComm] = useState<CommTopicStats>({
    attempts: 0,
    durationMinutes: 0,
    grammarScore: 3,
    vocabularyNotes: '',
    clarityScore: 3,
    fluencyScore: 3,
    mistakes: '',
    improvements: '',
    sessionHistory: [],
  });
  const [commSessionMins, setCommSessionMins] = useState('10');
  const [commSessionNote, setCommSessionNote] = useState('');

  // Project milestones & Research Paper phase tracking (stored inside dsaStats JSON)
  const [milestoneChecks, setMilestoneChecks] = useState<Record<string, boolean>>({});
  const [paperTrack, setPaperTrack] = useState<PaperTrackingState>({
    read: false,
    understood: false,
    implemented: false,
    paperUrl: '',
  });

  useEffect(() => {
    if (!concept) return;
    setMode('learn');
    setVerifyResult(null);
    setVerifyError('');
    setOutcomesChecked({});
    setSelectedOpt(null);
    setPracticeNote('');
    setEvUrl(concept.evidenceUrl || '');
    setEvNotes(concept.evidenceNotes || '');
    setEditTitle(concept.title);
    setEditExplain(concept.simpleExplanation);
    setEditWhy(concept.whyLearn);
    setEditOutcome(concept.expectedOutcome);
    setEditSmaller(concept.smallerConcepts.join('\n'));
    setEditExercises(concept.exercises.join('\n'));
    setEditMistakes(concept.commonMistakes.join('\n'));
    setEditCriteria(concept.completionCriteria.join('\n'));
    setEditPrereqs((concept.prerequisites || []).join('\n'));
    setEditEstMins(String(concept.estimatedMinutes || 45));
    setNotesDraft({
      whatILearned: concept.learningNotes?.whatILearned || '',
      conceptsUnderstood: concept.learningNotes?.conceptsUnderstood || '',
      examplesPractised: concept.learningNotes?.examplesPractised || '',
      problemsSolved: concept.learningNotes?.problemsSolved || '',
      mistakesMade: concept.learningNotes?.mistakesMade || '',
      couldNotUnderstand: concept.learningNotes?.couldNotUnderstand || '',
      nextAction: concept.learningNotes?.nextAction || '',
      evidenceLinks: concept.learningNotes?.evidenceLinks || '',
    });
    setDraftSavedHint('');
    try {
      const rawDraft = window.localStorage.getItem(`careeros_note_draft_${concept.id}`);
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft) as Partial<Omit<ConceptLearningNotes, 'noteHistory' | 'updatedAt'>>;
        if (parsed && typeof parsed === 'object') {
          setNotesDraft((prev) => ({
            whatILearned: parsed.whatILearned ?? prev.whatILearned,
            conceptsUnderstood: parsed.conceptsUnderstood ?? prev.conceptsUnderstood,
            examplesPractised: parsed.examplesPractised ?? prev.examplesPractised,
            problemsSolved: parsed.problemsSolved ?? prev.problemsSolved,
            mistakesMade: parsed.mistakesMade ?? prev.mistakesMade,
            couldNotUnderstand: parsed.couldNotUnderstand ?? prev.couldNotUnderstand,
            nextAction: parsed.nextAction ?? prev.nextAction,
            evidenceLinks: parsed.evidenceLinks ?? prev.evidenceLinks,
          }));
          setDraftSavedHint('Restored unsaved draft');
        }
      }
    } catch {
      // ignore storage errors
    }
    setDsa({
      attempted: concept.dsaStats?.attempted ?? 0,
      solvedIndependently: concept.dsaStats?.solvedIndependently ?? 0,
      solvedWithHints: concept.dsaStats?.solvedWithHints ?? 0,
      requiredSolution: concept.dsaStats?.requiredSolution ?? 0,
      timeTakenMinutes: concept.dsaStats?.timeTakenMinutes ?? 0,
      mistakes: concept.dsaStats?.mistakes ?? '',
      timeComplexity: concept.dsaStats?.timeComplexity ?? '',
      spaceComplexity: concept.dsaStats?.spaceComplexity ?? '',
      revisionHistory: Array.isArray(concept.dsaStats?.revisionHistory)
        ? concept.dsaStats.revisionHistory
        : [],
    });
    setComm({
      attempts: concept.commStats?.attempts ?? 0,
      durationMinutes: concept.commStats?.durationMinutes ?? 0,
      grammarScore: concept.commStats?.grammarScore ?? 3,
      vocabularyNotes: concept.commStats?.vocabularyNotes ?? '',
      clarityScore: concept.commStats?.clarityScore ?? 3,
      fluencyScore: concept.commStats?.fluencyScore ?? 3,
      mistakes: concept.commStats?.mistakes ?? '',
      improvements: concept.commStats?.improvements ?? '',
      sessionHistory: Array.isArray(concept.commStats?.sessionHistory)
        ? concept.commStats.sessionHistory
        : [],
    });
    setMilestoneChecks(
      concept.dsaStats?.milestoneChecks && typeof concept.dsaStats.milestoneChecks === 'object'
        ? concept.dsaStats.milestoneChecks
        : {},
    );
    setPaperTrack({
      read: Boolean(concept.dsaStats?.paperTracking?.read),
      understood: Boolean(concept.dsaStats?.paperTracking?.understood),
      implemented: Boolean(concept.dsaStats?.paperTracking?.implemented),
      paperUrl: concept.dsaStats?.paperTracking?.paperUrl || '',
    });
  }, [concept]);

  useEffect(() => {
    if (!concept || !onNavigateConcept) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowLeft' && prevConcept) {
        e.preventDefault();
        onNavigateConcept(prevConcept.id);
      } else if (e.key === 'ArrowRight' && nextConcept) {
        e.preventDefault();
        onNavigateConcept(nextConcept.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [concept, prevConcept, nextConcept, onNavigateConcept]);

  // Auto-save unsaved learning notes draft locally so returning never loses typing
  useEffect(() => {
    if (!concept || mode !== 'notes') return;
    const t = window.setTimeout(() => {
      try {
        window.localStorage.setItem(`careeros_note_draft_${concept.id}`, JSON.stringify(notesDraft));
      } catch {
        // ignore storage errors
      }
    }, 600);
    return () => window.clearTimeout(t);
  }, [concept, mode, notesDraft]);

  if (!concept) return null;

  const isDsa = goalKey === 'goal-dsa-cpp';
  const isComm = goalKey === 'goal-communication';
  const isProjectConcept =
    concept.conceptKey.startsWith('ai-p-') ||
    concept.conceptKey.startsWith('fs-cp-') ||
    concept.title.toLowerCase().startsWith('build your own');
  const isPaperConcept = concept.conceptKey.startsWith('ai-rp-');
  const hasQuiz = Boolean(concept.miniCheckQuestion) && concept.miniCheckOptions.length > 0;
  const conceptHistory = verifications.filter((v) => v.conceptId === concept.id);
  const assessmentProfile = getGoalAssessmentProfile(goalKey);
  const noteHistory = Array.isArray(concept.learningNotes?.noteHistory)
    ? concept.learningNotes!.noteHistory
    : [];

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError('');
    if (hasQuiz && selectedOpt === null) {
      setVerifyError('Select an answer for the quick verification check first.');
      return;
    }
    await run(async () => {
      const res = await onVerifyConcept(concept.id, {
        outcomesChecked,
        selectedOptionIndex: selectedOpt,
        practiceNote: practiceNote.trim(),
        confidenceScore: confidence,
        minutesSpent: Math.max(0, Math.min(480, Number(verifyMins) || 0)),
      });
      if (res.error) setVerifyError(res.error);
      else if (res.resultingStatus) {
        setVerifyResult({
          status: res.resultingStatus,
          checkPassed: Boolean(res.checkPassed),
          explanation: res.explanation,
        });
      }
    });
  };

  const handleSaveDsa = async (addRevision = false) => {
    const today = getLocalIsoDate();
    const nextHistory =
      addRevision && dsaRevNote.trim()
        ? [{ date: today, note: dsaRevNote.trim() }, ...dsa.revisionHistory].slice(0, 30)
        : dsa.revisionHistory;
    const nextDsa = { ...dsa, revisionHistory: nextHistory };
    setDsa(nextDsa);
    setDsaRevNote('');
    await run(() => onPatchConcept(concept.id, { dsaStats: nextDsa }));
  };

  const handleLogCommSession = async () => {
    const today = getLocalIsoDate();
    const mins = Math.max(1, Math.min(180, Number(commSessionMins) || 10));
    const nextComm: CommTopicStats = {
      ...comm,
      attempts: comm.attempts + 1,
      durationMinutes: comm.durationMinutes + mins,
      sessionHistory: [
        { date: today, durationMinutes: mins, fluency: comm.fluencyScore, note: commSessionNote.trim() },
        ...comm.sessionHistory,
      ].slice(0, 30),
    };
    setComm(nextComm);
    setCommSessionNote('');
    await run(() => onPatchConcept(concept.id, { commStats: nextComm, addMinutes: mins }));
  };

  return (
    <Modal
      open={Boolean(concept)}
      onClose={onClose}
      title={mode === 'verify' ? 'What you should be able to do now' : concept.title}
      subtitle={`${goalTitle} · Status: ${concept.status} · Est. ${concept.estimatedMinutes}m`}
      wide
    >
      {/* ── Sequential Roadmap Navigation (Prev / Next Concept) ───── */}
      {onNavigateConcept && (prevConcept || nextConcept || conceptPositionLabel) && (
        <div className="flex items-center justify-between gap-2 pb-3.5 mb-4 border-b border-[#EAEEE9] dark:border-[#202621]">
          <button
            type="button"
            disabled={!prevConcept}
            onClick={() => prevConcept && onNavigateConcept(prevConcept.id)}
            title={prevConcept ? `Previous: ${prevConcept.title} (Alt + ←)` : undefined}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold text-[#3F4A41] dark:text-[#DCE4DD] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D] disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer max-w-[40%] min-w-0"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span className="truncate whitespace-nowrap">
              {prevConcept ? prevConcept.title : 'Start'}
            </span>
          </button>

          {conceptPositionLabel && (
            <span className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C] tabular-nums whitespace-nowrap shrink-0 hidden sm:inline">
              {conceptPositionLabel}
            </span>
          )}

          <button
            type="button"
            disabled={!nextConcept}
            onClick={() => nextConcept && onNavigateConcept(nextConcept.id)}
            title={nextConcept ? `Next: ${nextConcept.title} (Alt + →)` : undefined}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold text-[#3E6E00] dark:text-[#B9FF62] hover:bg-[#B9FF62]/15 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer max-w-[40%] min-w-0"
          >
            <span className="truncate whitespace-nowrap">
              {nextConcept ? nextConcept.title : 'End'}
            </span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      )}

      {/* ── VERIFICATION SCREEN ("DONE" FLOW) ───────────────────────── */}
      {mode === 'verify' && (
        <form onSubmit={handleSubmitVerify} className="space-y-6 text-[15px] sm:text-base leading-relaxed">
          <button
            type="button"
            onClick={() => setMode('learn')}
            className="inline-flex items-center gap-2 min-h-[44px] text-[15px] font-semibold text-[#556157] dark:text-[#A4AEA6] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to concept details</span>
          </button>

          <div className="rounded-xl bg-[#101412] text-[#F4F6F4] p-5 space-y-2.5">
            <div className="text-sm font-semibold uppercase tracking-wide text-[#B9FF62]">
              {assessmentProfile.methodTitle}
            </div>
            <p className="text-[17px] sm:text-lg leading-relaxed">{concept.expectedOutcome}</p>
            <p className="text-[15px] text-[#C7D2C9] leading-relaxed border-t border-[#232924] pt-2.5">
              {assessmentProfile.taskPrompt}
            </p>
          </div>

          {verifyError && (
            <div className="rounded-xl bg-[#FF7A3D]/12 border border-[#FF7A3D]/40 p-4 text-[15px] text-[#B43C08] dark:text-[#FF9D70]">
              {verifyError}
            </div>
          )}

          {verifyResult && (
            <div
              className={`rounded-xl border p-5 space-y-2 ${
                verifyResult.status === 'Completed'
                  ? 'bg-[#B9FF62]/12 border-[#6EA900]/40'
                  : 'bg-[#FF7A3D]/12 border-[#FF7A3D]/40'
              }`}
            >
              <div className="font-semibold text-lg">
                Updated Status: <span className={conceptStatusClass(verifyResult.status)}>{verifyResult.status}</span>
              </div>
              <p className="text-[15px] leading-relaxed text-[#3C463E] dark:text-[#D5DED6]">
                {verifyResult.status === 'Completed'
                  ? 'All outcomes confirmed, practice recorded, and check passed!'
                  : verifyResult.status === 'Revision Due'
                  ? 'Check answer was incorrect — marked Revision Due for tomorrow so weak areas are never hidden.'
                  : verifyResult.status === 'Practice Required'
                  ? 'Add a concrete practice note (at least 8 characters) to prove you applied this concept.'
                  : 'Check off every outcome you can independently perform to complete this concept.'}
              </p>
              {verifyResult.explanation && (
                <p className="text-[15px] italic pt-1">Explanation: {verifyResult.explanation}</p>
              )}
            </div>
          )}

          {/* Outcome self-evaluation checklist */}
          <div className="space-y-3">
            <div className="font-semibold text-lg">1. Evaluate each outcome honestly</div>
            {concept.outcomeChecklist.map((item, idx) => {
              const checked = Boolean(outcomesChecked[String(idx)]);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() =>
                    setOutcomesChecked((prev) => ({ ...prev, [String(idx)]: !prev[String(idx)] }))
                  }
                  className="w-full text-left flex items-start gap-3.5 p-4 min-h-[52px] rounded-xl border border-[#E2E7E1] dark:border-[#262C27] hover:border-[#6EA900]/60 transition cursor-pointer text-[15px] leading-relaxed"
                >
                  <span
                    className={`mt-0.5 w-6 h-6 rounded-md flex items-center justify-center border shrink-0 ${
                      checked
                        ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                        : 'border-[#C9D2C8] dark:border-[#343E36]'
                    }`}
                  >
                    {checked && <Check className="w-4 h-4" />}
                  </span>
                  <span>I can: {item}</span>
                </button>
              );
            })}
          </div>

          {/* Short assessment question */}
          {hasQuiz && (
            <div className="space-y-3 pt-4 border-t border-[#EAEEE9] dark:border-[#202621]">
              <div className="font-semibold text-lg">2. Quick Verification Check</div>
              <p className="font-medium text-[17px] leading-relaxed">{concept.miniCheckQuestion}</p>
              <div className="space-y-2.5">
                {concept.miniCheckOptions.map((opt, oi) => (
                  <label
                    key={oi}
                    className={`flex items-start gap-3.5 p-4 min-h-[52px] rounded-xl border cursor-pointer text-[15px] leading-relaxed transition ${
                      selectedOpt === oi
                        ? 'border-[#B9FF62] bg-[#B9FF62]/10'
                        : 'border-[#E2E7E1] dark:border-[#262C27]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="verify-opt"
                      checked={selectedOpt === oi}
                      onChange={() => setSelectedOpt(oi)}
                      className="mt-1 w-5 h-5 accent-[#B9FF62] shrink-0"
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Practical exercise proof */}
          <div className="space-y-3 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
            <Field label={`${hasQuiz ? '3' : '2'}. ${assessmentProfile.proofLabel}`}>
              <textarea
                className={`${textareaClass} min-h-[112px]`}
                value={practiceNote}
                onChange={(e) => setPracticeNote(e.target.value)}
                placeholder={assessmentProfile.proofPlaceholder}
              />
              <p className="text-sm text-[#58635A] dark:text-[#9AA39C] mt-1.5 leading-relaxed">
                {assessmentProfile.requiredHint}
              </p>
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Field label="Confidence (1–5)">
                <select
                  className={inputClass}
                  value={confidence}
                  onChange={(e) => setConfidence(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Minutes spent">
                <input
                  type="number"
                  min={0}
                  max={480}
                  className={`${inputClass} tabular-nums`}
                  value={verifyMins}
                  onChange={(e) => setVerifyMins(e.target.value)}
                />
              </Field>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
            <SecondaryButton type="button" onClick={() => setMode('learn')} className="w-full sm:w-auto">
              Cancel
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={busy} className="w-full sm:w-auto">
              <ShieldCheck className="w-4 h-4" />
              <span>{busy ? 'Checking…' : 'Verify & Update Status'}</span>
            </PrimaryButton>
          </div>
        </form>
      )}

      {/* ── EDIT CONCEPT MODE ───────────────────────────────────────── */}
      {mode === 'edit' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const splitLines = (v: string) =>
              v
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean);
            await run(() =>
              onPatchConcept(concept.id, {
                title: editTitle.trim() || concept.title,
                simpleExplanation: editExplain,
                whyLearn: editWhy,
                expectedOutcome: editOutcome,
                smallerConcepts: splitLines(editSmaller),
                exercises: splitLines(editExercises),
                commonMistakes: splitLines(editMistakes),
                completionCriteria: splitLines(editCriteria),
                prerequisites: splitLines(editPrereqs),
                estimatedMinutes: Math.max(5, Math.min(480, Number(editEstMins) || 45)),
              }),
            );
            setMode('learn');
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
            <div className="sm:col-span-3">
              <Field label="Concept Title">
                <input className={inputClass} value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
              </Field>
            </div>
            <Field label="Est. Minutes">
              <input type="number" min={5} max={480} className={`${inputClass} tabular-nums`} value={editEstMins} onChange={(e) => setEditEstMins(e.target.value)} />
            </Field>
          </div>
          <Field label="Simple Explanation">
            <textarea className={`${textareaClass} min-h-[112px]`} value={editExplain} onChange={(e) => setEditExplain(e.target.value)} />
          </Field>
          <Field label="Why I need to learn it">
            <textarea className={`${textareaClass} min-h-[112px]`} value={editWhy} onChange={(e) => setEditWhy(e.target.value)} />
          </Field>
          <Field label="What should I be able to do after completing this concept?">
            <textarea className={`${textareaClass} min-h-[112px]`} value={editOutcome} onChange={(e) => setEditOutcome(e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Smaller Concepts (one per line)">
              <textarea className={`${textareaClass} min-h-[112px]`} value={editSmaller} onChange={(e) => setEditSmaller(e.target.value)} />
            </Field>
            <Field label="Hands-on Exercises (one per line)">
              <textarea className={`${textareaClass} min-h-[112px]`} value={editExercises} onChange={(e) => setEditExercises(e.target.value)} />
            </Field>
            <Field label="Common Mistakes (one per line)">
              <textarea className={`${textareaClass} min-h-[112px]`} value={editMistakes} onChange={(e) => setEditMistakes(e.target.value)} />
            </Field>
            <Field label="Completion Criteria (one per line)">
              <textarea className={`${textareaClass} min-h-[112px]`} value={editCriteria} onChange={(e) => setEditCriteria(e.target.value)} />
            </Field>
          </div>
          <Field label="Prerequisites (one per line)">
            <textarea className={`${textareaClass} min-h-[112px]`} value={editPrereqs} onChange={(e) => setEditPrereqs(e.target.value)} placeholder="e.g. HTTP basics, SQL indexing" />
          </Field>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
            <SecondaryButton type="button" onClick={() => setMode('learn')} className="w-full sm:w-auto">
              Cancel
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={busy} className="w-full sm:w-auto">
              Save Changes
            </PrimaryButton>
          </div>
        </form>
      )}

      {/* ── MY LEARNING RECORD MODE (EDITABLE + IMMUTABLE HISTORY) ── */}
      {mode === 'notes' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await run(async () => {
              await onPatchConcept(concept.id, {
                learningNotes: notesDraft,
              });
              try {
                window.localStorage.removeItem(`careeros_note_draft_${concept.id}`);
              } catch {
                // ignore
              }
              setDraftSavedHint('Saved to learning history');
            });
          }}
          className="space-y-6 text-[15px] sm:text-base leading-relaxed"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#EAEEE9] dark:border-[#202621]">
            <button
              type="button"
              onClick={() => setMode('learn')}
              className="inline-flex items-center gap-2 min-h-[44px] text-[15px] font-semibold text-[#556157] dark:text-[#A4AEA6] hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to concept</span>
            </button>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-[#58635A] dark:text-[#9AA39C] tabular-nums">
                {concept.actualMinutes}m logged
              </span>
              <input
                type="number"
                min={5}
                max={240}
                className={`${inputClass} w-20 tabular-nums`}
                value={addMins}
                onChange={(e) => setAddMins(e.target.value)}
              />
              <SecondaryButton
                type="button"
                disabled={busy}
                onClick={() => run(() => onPatchConcept(concept.id, { addMinutes: Math.max(5, Number(addMins) || 30) }))}
              >
                +Min
              </SecondaryButton>
            </div>
          </div>

          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-4 sm:p-5 text-[15px] leading-relaxed text-[#4D584F] dark:text-[#B4BEB6]">
            Every time you update this record, your previous saved version is preserved below as a timestamped revision snapshot — original history is never deleted.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="What I learned">
              <textarea
                className={`${textareaClass} min-h-[112px]`}
                value={notesDraft.whatILearned}
                onChange={(e) => setNotesDraft((p) => ({ ...p, whatILearned: e.target.value }))}
                placeholder="Key takeaways in your own words..."
              />
            </Field>
            <Field label="What I practised">
              <textarea
                className={`${textareaClass} min-h-[112px]`}
                value={notesDraft.examplesPractised}
                onChange={(e) => setNotesDraft((p) => ({ ...p, examplesPractised: e.target.value }))}
                placeholder="Code snippets, dry runs, exercises, or speaking practice..."
              />
            </Field>
            <Field label="What I understood">
              <textarea
                className={`${textareaClass} min-h-[112px]`}
                value={notesDraft.conceptsUnderstood}
                onChange={(e) => setNotesDraft((p) => ({ ...p, conceptsUnderstood: e.target.value }))}
                placeholder="Sub-concepts you can confidently explain..."
              />
            </Field>
            <Field label="Problems I solved">
              <textarea
                className={`${textareaClass} min-h-[112px]`}
                value={notesDraft.problemsSolved}
                onChange={(e) => setNotesDraft((p) => ({ ...p, problemsSolved: e.target.value }))}
                placeholder="Problem names, difficulty, solo/hinted, time/space complexity..."
              />
            </Field>
            <Field label="Mistakes I made">
              <textarea
                className={`${textareaClass} min-h-[112px]`}
                value={notesDraft.mistakesMade}
                onChange={(e) => setNotesDraft((p) => ({ ...p, mistakesMade: e.target.value }))}
                placeholder="Bugs, wrong assumptions, edge cases missed, grammar slips..."
              />
            </Field>
            <Field label="What I need to learn next">
              <textarea
                className={`${textareaClass} min-h-[112px]`}
                value={notesDraft.couldNotUnderstand}
                onChange={(e) => setNotesDraft((p) => ({ ...p, couldNotUnderstand: e.target.value }))}
                placeholder="Unclear points or next topic to revisit..."
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Next action">
              <input
                className={inputClass}
                value={notesDraft.nextAction}
                onChange={(e) => setNotesDraft((p) => ({ ...p, nextAction: e.target.value }))}
                placeholder="e.g. Re-solve medium problem without hints tomorrow"
              />
            </Field>
            <Field label="Evidence / reference links">
              <input
                className={inputClass}
                value={notesDraft.evidenceLinks}
                onChange={(e) => setNotesDraft((p) => ({ ...p, evidenceLinks: e.target.value }))}
                placeholder="GitHub PR, commit, notes URL, recording ref..."
              />
            </Field>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
            <span className="text-sm text-[#58635A] dark:text-[#9AA39C] leading-relaxed">
              {draftSavedHint
                ? `${draftSavedHint}${concept.learningNotes?.updatedAt ? ` · Last saved: ${new Date(concept.learningNotes.updatedAt).toLocaleString()}` : ''}`
                : concept.learningNotes?.updatedAt
                  ? `Last saved: ${new Date(concept.learningNotes.updatedAt).toLocaleString()} (drafts auto-save locally)`
                  : 'Drafts auto-save locally — press Save to record in history'}
            </span>
            <div className="flex gap-2.5 w-full sm:w-auto">
              <SecondaryButton type="button" onClick={() => setMode('learn')} className="flex-1 sm:flex-initial">
                Cancel
              </SecondaryButton>
              <PrimaryButton type="submit" disabled={busy} className="flex-1 sm:flex-initial">
                <NotebookPen className="w-4 h-4" />
                <span>{busy ? 'Saving…' : 'Save Notes'}</span>
              </PrimaryButton>
            </div>
          </div>

          {noteHistory.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
              <button
                type="button"
                onClick={() => setShowNoteHistory((v) => !v)}
                className="inline-flex items-center gap-2 min-h-[44px] text-[15px] font-semibold text-[#3F4A41] dark:text-[#DCE4DD] cursor-pointer"
              >
                <History className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                <span>Immutable Revision History ({noteHistory.length})</span>
              </button>
              {showNoteHistory && (
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {noteHistory.map((snap, idx) => (
                    <div
                      key={`${snap.savedAt}-${idx}`}
                      className="rounded-xl border border-[#E2E7E1] dark:border-[#242A25] bg-[#FAFBF9] dark:bg-[#0E110F] p-4 sm:p-5 space-y-2 text-[15px] leading-relaxed"
                    >
                      <div className="text-sm font-semibold text-[#4B8200] dark:text-[#B9FF62] tabular-nums">
                        Revision saved {new Date(snap.savedAt).toLocaleString()}
                      </div>
                      {snap.whatILearned && <div><span className="font-semibold">Learned:</span> {snap.whatILearned}</div>}
                      {snap.conceptsUnderstood && <div><span className="font-semibold">Understood:</span> {snap.conceptsUnderstood}</div>}
                      {snap.examplesPractised && <div><span className="font-semibold">Examples:</span> {snap.examplesPractised}</div>}
                      {snap.problemsSolved && <div><span className="font-semibold">Solved:</span> {snap.problemsSolved}</div>}
                      {snap.mistakesMade && <div><span className="font-semibold">Mistakes:</span> {snap.mistakesMade}</div>}
                      {snap.couldNotUnderstand && <div><span className="font-semibold">Unclear:</span> {snap.couldNotUnderstand}</div>}
                      {snap.nextAction && <div><span className="font-semibold">Next:</span> {snap.nextAction}</div>}
                      {snap.evidenceLinks && <div className="break-all"><span className="font-semibold">Links:</span> {snap.evidenceLinks}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </form>
      )}

      {/* ── LEARN MODE ──────────────────────────────────────────────── */}
      {mode === 'learn' && (
        <div className="space-y-6 text-[15px] sm:text-base leading-relaxed">
          {/* Status bar + prominent Done button */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3.5 pb-4 border-b border-[#EAEEE9] dark:border-[#202621]">
            <div className="flex flex-wrap items-center gap-3.5">
              <label className="inline-flex items-center gap-2.5 text-[15px]">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${conceptDotClass(concept.status)}`} />
                <select
                  aria-label="Concept status"
                  disabled={busy}
                  value={concept.status}
                  onChange={(e) => {
                    const next = e.target.value as ConceptStatus;
                    if (next === 'Completed') {
                      setMode('verify');
                      return;
                    }
                    run(() => onPatchConcept(concept.id, { status: next }));
                  }}
                  className={`${inputClass} w-auto min-h-[44px] text-[15px] font-semibold cursor-pointer`}
                >
                  <option value="Not Started">Not Started</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Practice Required">Practice Required</option>
                  <option value="Assessment Pending">Assessment Pending</option>
                  <option value="Completed">Completed (Verify…)</option>
                  <option value="Revision Due">Revision Due</option>
                </select>
              </label>
              <span className="text-[#58635A] dark:text-[#9AA39C] tabular-nums inline-flex items-center gap-1.5 text-[15px]">
                <Clock className="w-4 h-4 shrink-0" /> {concept.actualMinutes}m logged
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <SecondaryButton
                type="button"
                disabled={busy}
                onClick={() => run(() => onPatchConcept(concept.id, { status: 'In Progress' }))}
              >
                Start Learning
              </SecondaryButton>
              <SecondaryButton
                type="button"
                onClick={() => setMode('notes')}
              >
                <NotebookPen className="w-4 h-4" />
                <span>My Learning Record{noteHistory.length > 0 ? ` (${noteHistory.length})` : ''}</span>
              </SecondaryButton>
              <button
                type="button"
                onClick={() => setMode('edit')}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] hover:bg-[#EAEEE9] dark:hover:bg-[#1C211D] transition cursor-pointer"
                aria-label="Edit concept"
              >
                <Pencil className="w-[18px] h-[18px]" />
              </button>
              {concept.isCustom && (
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteConcept(concept.id);
                    onClose();
                  }}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] text-red-500 hover:bg-red-500/10 transition cursor-pointer"
                  aria-label="Delete custom concept"
                >
                  <Trash2 className="w-[18px] h-[18px]" />
                </button>
              )}
              <PrimaryButton type="button" onClick={() => setMode('verify')} className="w-full sm:w-auto min-h-[46px]">
                <CheckCircle2 className="w-4 h-4" />
                <span>Done — Verify Outcome</span>
              </PrimaryButton>
            </div>
          </div>

          {/* Expected outcome highlighted */}
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-2">
            <div className="text-sm font-semibold text-[#4B8200] dark:text-[#B9FF62]">
              What should I be able to do after completing this concept?
            </div>
            <p className="text-[17px] sm:text-lg leading-relaxed text-[#1F2721] dark:text-[#E5ECE6]">
              {concept.expectedOutcome}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-2">
              <div className="text-lg font-semibold">Simple Explanation</div>
              <p className="text-[15px] text-[#4D584F] dark:text-[#B8C2BA] leading-relaxed">{concept.simpleExplanation || '—'}</p>
            </div>
            <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-2">
              <div className="text-lg font-semibold">Why I need to learn it</div>
              <p className="text-[15px] text-[#4D584F] dark:text-[#B8C2BA] leading-relaxed">{concept.whyLearn || '—'}</p>
            </div>
          </div>

          {Array.isArray(concept.prerequisites) && concept.prerequisites.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-sm font-semibold uppercase tracking-wide text-[#556157] dark:text-[#96A198]">
                Prerequisites
              </div>
              <div className="flex flex-wrap gap-2">
                {concept.prerequisites.map((pr, i) => (
                  <span
                    key={i}
                    className="px-3.5 py-1.5 rounded-lg text-sm font-medium border border-[#D4DBD3] dark:border-[#2C332D] text-[#3F4A41] dark:text-[#C5CFC7]"
                  >
                    {pr}
                  </span>
                ))}
              </div>
            </div>
          )}

          {concept.smallerConcepts.length > 0 && (() => {
            const subCheckedCount = concept.smallerConcepts.filter((_, i) =>
              Boolean(milestoneChecks[subtopicCheckKey(i)]),
            ).length;
            const subPct = Math.round((subCheckedCount / concept.smallerConcepts.length) * 100);
            const saveSubChecks = (nextChecks: Record<string, boolean>, advanceStatus = false) => {
              setMilestoneChecks(nextChecks);
              run(() =>
                onPatchConcept(concept.id, {
                  dsaStats: { ...(concept.dsaStats || {}), milestoneChecks: nextChecks },
                  ...(advanceStatus && concept.status === 'Not Started'
                    ? { status: 'In Progress' }
                    : {}),
                }),
              );
            };
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold uppercase tracking-wide text-[#556157] dark:text-[#96A198]">
                    Interactive Skill Checklist · {subCheckedCount}/{concept.smallerConcepts.length} ({subPct}%)
                  </div>
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <button
                      type="button"
                      disabled={busy || subCheckedCount === concept.smallerConcepts.length}
                      onClick={() => {
                        const nextChecks = { ...milestoneChecks };
                        concept.smallerConcepts.forEach((_, idx) => {
                          nextChecks[subtopicCheckKey(idx)] = true;
                        });
                        saveSubChecks(nextChecks, true);
                      }}
                      className="text-[#3E6E00] dark:text-[#B9FF62] hover:underline disabled:opacity-40 cursor-pointer"
                    >
                      Mark all
                    </button>
                    <span className="opacity-40">·</span>
                    <button
                      type="button"
                      disabled={busy || subCheckedCount === 0}
                      onClick={() => {
                        const nextChecks = { ...milestoneChecks };
                        concept.smallerConcepts.forEach((_, idx) => {
                          nextChecks[subtopicCheckKey(idx)] = false;
                        });
                        saveSubChecks(nextChecks, false);
                      }}
                      className="text-[#58635A] dark:text-[#9AA39C] hover:underline disabled:opacity-40 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-[#EAEEE9] dark:bg-[#232924] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#3B82F6] transition-all duration-300"
                    style={{ width: `${subPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {concept.smallerConcepts.map((sc, i) => {
                    const key = subtopicCheckKey(i);
                    const checked = Boolean(milestoneChecks[key]);
                    return (
                      <button
                        key={i}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const nextVal = !checked;
                          const nextChecks = { ...milestoneChecks, [key]: nextVal };
                          saveSubChecks(nextChecks, nextVal);
                        }}
                        className={`text-left flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border text-[15px] transition cursor-pointer ${
                          checked
                            ? 'border-[#6EA900]/50 bg-[#B9FF62]/10 text-[#2F5700] dark:text-[#D9FFAD]'
                            : 'border-[#E2E7E1] dark:border-[#232924] bg-[#EEF2ED]/70 dark:bg-[#1B201C] text-[#2C352E] dark:text-[#DCE4DD] hover:border-[#6EA900]/50'
                        }`}
                      >
                        <span
                          className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                            checked
                              ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                              : 'border-[#C9D2C8] dark:border-[#343E36]'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span className={checked ? 'line-through opacity-80' : ''}>{sc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* ── FROM-SCRATCH PROJECT MILESTONE & GITHUB TRACKER ────────── */}
          {isProjectConcept && (
            <div className="rounded-xl border border-[#6EA900]/45 bg-[#B9FF62]/8 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-lg font-semibold inline-flex items-center gap-2">
                  <FolderGit2 className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
                  <span>From-Scratch Project Milestones &amp; GitHub Repo</span>
                </div>
                <span className="text-sm font-semibold tabular-nums text-[#3E6E00] dark:text-[#B9FF62]">
                  {concept.outcomeChecklist.filter((_, i) => Boolean(milestoneChecks[String(i)])).length}/
                  {concept.outcomeChecklist.length} milestones built
                </span>
              </div>

              {concept.outcomeChecklist.length > 0 && (
                <div className="space-y-2">
                  {concept.outcomeChecklist.map((m, idx) => {
                    const checked = Boolean(milestoneChecks[String(idx)]);
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const nextChecks = { ...milestoneChecks, [String(idx)]: !checked };
                          setMilestoneChecks(nextChecks);
                          run(() =>
                            onPatchConcept(concept.id, {
                              dsaStats: { ...(concept.dsaStats || {}), milestoneChecks: nextChecks },
                              status: concept.status === 'Not Started' ? 'In Progress' : concept.status,
                            }),
                          );
                        }}
                        className="w-full text-left flex items-start gap-3 p-3.5 rounded-xl border border-[#D7E2D3] dark:border-[#2A332B] bg-white/75 dark:bg-[#0E110F]/70 hover:border-[#6EA900]/70 transition cursor-pointer text-[15px]"
                      >
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                            checked
                              ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                              : 'border-[#C9D2C8] dark:border-[#343E36]'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <span className={checked ? 'line-through opacity-75' : ''}>{m}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 sm:items-end pt-1">
                <div className="flex-1">
                  <Field label="GitHub Repository / Commit Link">
                    <input
                      type="url"
                      className={inputClass}
                      value={evUrl}
                      onChange={(e) => setEvUrl(e.target.value)}
                      placeholder="https://github.com/username/project-repo"
                    />
                  </Field>
                </div>
                <div className="flex gap-2">
                  <PrimaryButton
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(() =>
                        onPatchConcept(concept.id, {
                          evidenceUrl: evUrl.trim(),
                          evidenceNotes: evNotes.trim() || 'GitHub implementation linked',
                        }),
                      )
                    }
                  >
                    Save GitHub Link
                  </PrimaryButton>
                  {evUrl.trim() && (
                    <a
                      href={evUrl.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] hover:border-[#B9FF62] transition"
                      aria-label="Open GitHub repository"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── RESEARCH PAPER READING / UNDERSTANDING / IMPLEMENTATION TRACKER ── */}
          {isPaperConcept && (
            <div className="rounded-xl border border-[#60A5FA]/45 bg-[#3B82F6]/6 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-lg font-semibold inline-flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-[#2563EB] dark:text-[#93C5FD]" />
                  <span>Research Paper Study Tracker</span>
                </div>
                <span className="text-sm font-semibold tabular-nums text-[#1D4ED8] dark:text-[#93C5FD]">
                  {[paperTrack.read, paperTrack.understood, paperTrack.implemented].filter(Boolean).length}/3 phases completed
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    { key: 'read', label: '1. Paper Reading', sub: 'Read full sections & figures' },
                    { key: 'understood', label: '2. Understanding', sub: 'Math, intuition & tradeoffs clear' },
                    { key: 'implemented', label: '3. Implementation', sub: 'Code reproduction / experiment' },
                  ] as const
                ).map((phase) => {
                  const checked = Boolean(paperTrack[phase.key]);
                  return (
                    <button
                      key={phase.key}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const nextTrack: PaperTrackingState = {
                          ...paperTrack,
                          [phase.key]: !checked,
                        };
                        setPaperTrack(nextTrack);
                        run(() =>
                          onPatchConcept(concept.id, {
                            dsaStats: { ...(concept.dsaStats || {}), paperTracking: nextTrack },
                            status: concept.status === 'Not Started' ? 'In Progress' : concept.status,
                          }),
                        );
                      }}
                      className={`text-left p-3.5 rounded-xl border transition cursor-pointer flex items-start gap-2.5 ${
                        checked
                          ? 'bg-[#B9FF62]/15 border-[#6EA900]/60'
                          : 'bg-white/75 dark:bg-[#0E110F]/70 border-[#D4DBD3] dark:border-[#2A332B] hover:border-[#60A5FA]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                          checked
                            ? 'bg-[#B9FF62] border-[#6EA900] text-[#0B0D0C]'
                            : 'border-[#C9D2C8] dark:border-[#343E36]'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold">{phase.label}</span>
                        <span className="block text-xs text-[#58635A] dark:text-[#9AA39C] mt-0.5">{phase.sub}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 sm:items-end pt-1">
                <div className="flex-1">
                  <Field label="Paper PDF / ArXiv / Implementation Repo URL">
                    <input
                      type="url"
                      className={inputClass}
                      value={paperTrack.paperUrl || evUrl}
                      onChange={(e) => {
                        setPaperTrack((p) => ({ ...p, paperUrl: e.target.value }));
                        setEvUrl(e.target.value);
                      }}
                      placeholder="https://arxiv.org/abs/... or https://github.com/..."
                    />
                  </Field>
                </div>
                <div className="flex flex-wrap gap-2">
                  <SecondaryButton
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(() =>
                        onPatchConcept(concept.id, {
                          evidenceUrl: (paperTrack.paperUrl || evUrl).trim(),
                          dsaStats: {
                            ...(concept.dsaStats || {}),
                            paperTracking: { ...paperTrack, paperUrl: (paperTrack.paperUrl || evUrl).trim() },
                          },
                        }),
                      )
                    }
                  >
                    Save Link
                  </SecondaryButton>
                  <SecondaryButton type="button" onClick={() => setMode('notes')}>
                    <NotebookPen className="w-4 h-4" />
                    <span>Paper Notes</span>
                  </SecondaryButton>
                </div>
              </div>
            </div>
          )}

          {concept.practicalExamples.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-sm font-semibold uppercase tracking-wide text-[#556157] dark:text-[#96A198]">
                Practical Examples
              </div>
              <div className="space-y-2.5">
                {concept.practicalExamples.map((ex, i) => (
                  <div
                    key={i}
                    className="rounded-xl bg-[#0E110F] text-[#E3EBE4] font-mono text-sm leading-relaxed p-4 overflow-x-auto"
                  >
                    {ex}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {concept.exercises.length > 0 && (
              <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-2.5">
                <div className="text-lg font-semibold">Hands-on Exercises</div>
                <ul className="list-disc pl-5 space-y-2 text-[15px] leading-relaxed text-[#4D584F] dark:text-[#B8C2BA]">
                  {concept.exercises.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            {concept.commonMistakes.length > 0 && (
              <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-2.5">
                <div className="text-lg font-semibold inline-flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0" />
                  <span>Common Mistakes</span>
                </div>
                <ul className="space-y-2 text-[15px] leading-relaxed text-[#4D584F] dark:text-[#B8C2BA]">
                  {concept.commonMistakes.map((m, i) => (
                    <li key={i}>• {m}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {concept.completionCriteria.length > 0 && (
            <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-2.5">
              <div className="text-lg font-semibold">Completion Criteria</div>
              <ul className="space-y-2.5 text-[15px] leading-relaxed text-[#4D584F] dark:text-[#B8C2BA]">
                {concept.completionCriteria.map((cr, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#4B8200] dark:text-[#B9FF62]" />
                    <span>{cr}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* ── DEEP PRACTICE GUIDE (All Important Parts, Cheat Sheet, Code, Walkthrough, Interview, Mini-Build) ── */}
          {(() => {
            const guide = getDeepPracticeGuide(concept.conceptKey, goalKey, concept.title);
            return (
              <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] bg-[#FAFBF9] dark:bg-[#101311] p-5 space-y-5">
                <div className="text-sm font-bold uppercase tracking-wide text-[#4B8200] dark:text-[#B9FF62]">
                  {isComm
                    ? 'Speaking Drill & Delivery Cue'
                    : isDsa
                    ? 'Reference C++ Code, Dry Run & Edge Cases'
                    : 'All Important Parts · Reference Guide & Walkthrough'}
                </div>

                {guide.keyParts && guide.keyParts.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="font-semibold text-sm uppercase tracking-wide text-[#556157] dark:text-[#96A198]">
                      Important Parts &amp; Key Breakdown ({guide.keyParts.length})
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {guide.keyParts.map((kp, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] bg-white dark:bg-[#141715] p-3.5 space-y-1"
                        >
                          <div className="text-sm font-bold text-[#1F2721] dark:text-[#E8EDE9]">
                            {kp.label}
                          </div>
                          <p className="text-sm leading-relaxed text-[#4D584F] dark:text-[#B8C2BA]">
                            {kp.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {guide.cheatSheet && guide.cheatSheet.length > 0 && (
                  <div className="rounded-xl border border-[#6EA900]/35 bg-[#B9FF62]/8 p-4 space-y-2">
                    <div className="font-semibold text-xs uppercase tracking-wider text-[#3E6E00] dark:text-[#B9FF62]">
                      Key Rules, Formulas &amp; Commands Cheat Sheet
                    </div>
                    <ul className="space-y-1.5 text-sm leading-relaxed text-[#2C352E] dark:text-[#DCE4DD]">
                      {guide.cheatSheet.map((item, i) => (
                        <li key={i}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {guide.speakingPrompt && (
                  <div className="space-y-3">
                    <p className="text-[17px] sm:text-lg leading-relaxed text-[#1F2721] dark:text-[#E5ECE6]">
                      {guide.speakingPrompt}
                    </p>
                    <div className="flex flex-wrap gap-2 text-sm">
                      {guide.speakingDurationSec && (
                        <span className="px-3 py-1 rounded-md bg-[#F472B6]/15 text-[#BE185D] dark:text-[#F472B6] font-semibold tabular-nums">
                          Target: {guide.speakingDurationSec}s
                        </span>
                      )}
                      {guide.targetVocab?.map((v, i) => (
                        <span
                          key={i}
                          className="px-3 py-1 rounded-md bg-[#EEF2ED] dark:bg-[#1B201C] text-[#2C352E] dark:text-[#DCE4DD]"
                        >
                          {v}
                        </span>
                      ))}
                    </div>
                    {guide.deliveryCue && (
                      <p className="text-[15px] italic leading-relaxed text-[#556157] dark:text-[#A4AEA6]">
                        Cue: {guide.deliveryCue}
                      </p>
                    )}
                  </div>
                )}

                {guide.codeSnippet && (
                  <div className="space-y-2.5">
                    {guide.codeLabel && (
                      <div className="text-sm font-semibold text-[#556157] dark:text-[#A4AEA6]">
                        {guide.codeLabel}
                      </div>
                    )}
                    <pre className="rounded-xl bg-[#0B0D0C] text-[#D8E5DA] font-mono text-sm leading-relaxed p-4 overflow-x-auto border border-[#202621]">
                      <code>{guide.codeSnippet}</code>
                    </pre>
                    {(guide.timeComplexity || guide.spaceComplexity) && (
                      <div className="flex flex-wrap gap-5 text-sm font-mono text-[#556157] dark:text-[#A4AEA6]">
                        {guide.timeComplexity && <span>Time: {guide.timeComplexity}</span>}
                        {guide.spaceComplexity && <span>Space: {guide.spaceComplexity}</span>}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {guide.dryRunSteps && guide.dryRunSteps.length > 0 && (
                    <div className="space-y-2">
                      <div className="font-semibold text-sm uppercase tracking-wide text-[#556157] dark:text-[#96A198]">
                        Step-by-Step Dry Run
                      </div>
                      <ol className="list-decimal pl-5 space-y-2 text-[15px] leading-relaxed text-[#4D584F] dark:text-[#B8C2BA]">
                        {guide.dryRunSteps.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {guide.edgeCases && guide.edgeCases.length > 0 && (
                    <div className="space-y-2">
                      <div className="font-semibold text-sm uppercase tracking-wide text-[#556157] dark:text-[#96A198]">
                        Edge Cases to Check
                      </div>
                      <ul className="space-y-2 text-[15px] leading-relaxed text-[#4D584F] dark:text-[#B8C2BA]">
                        {guide.edgeCases.map((ec, i) => (
                          <li key={i}>• {ec}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {(guide.interviewPoints?.length || guide.miniProjectIdea) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#E2E7E1] dark:border-[#232924]">
                    {guide.interviewPoints && guide.interviewPoints.length > 0 && (
                      <div className="space-y-2">
                        <div className="font-semibold text-sm uppercase tracking-wide text-[#1D4ED8] dark:text-[#93C5FD]">
                          Interview Questions &amp; Checks
                        </div>
                        <ul className="space-y-1.5 text-sm leading-relaxed text-[#4D584F] dark:text-[#B8C2BA]">
                          {guide.interviewPoints.map((ip, i) => (
                            <li key={i}>• {ip}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {guide.miniProjectIdea && (
                      <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] bg-white dark:bg-[#141715] p-3.5 space-y-1.5">
                        <div className="font-semibold text-xs uppercase tracking-wider text-[#3E6E00] dark:text-[#B9FF62]">
                          Proof-of-Work Mini-Build
                        </div>
                        <p className="text-sm leading-relaxed text-[#2C352E] dark:text-[#DCE4DD]">
                          {guide.miniProjectIdea}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ── DEDICATED DSA TOPIC TRACKER (Goal 3) ──────────────────── */}
          {isDsa && (
            <div className="rounded-xl border border-[#FBBF24]/40 bg-[#FBBF24]/5 p-5 space-y-4">
              <div className="text-lg font-semibold inline-flex items-center gap-2">
                <Code2 className="w-5 h-5 text-[#D97706] dark:text-[#FBBF24]" />
                <span>DSA Problem-Solving Tracker</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <Field label="Attempted">
                  <input
                    type="number"
                    min={0}
                    className={`${inputClass} tabular-nums`}
                    value={dsa.attempted}
                    onChange={(e) => setDsa({ ...dsa, attempted: Number(e.target.value) || 0 })}
                  />
                </Field>
                <Field label="Solved Solo">
                  <input
                    type="number"
                    min={0}
                    className={`${inputClass} tabular-nums`}
                    value={dsa.solvedIndependently}
                    onChange={(e) => setDsa({ ...dsa, solvedIndependently: Number(e.target.value) || 0 })}
                  />
                </Field>
                <Field label="With Hints">
                  <input
                    type="number"
                    min={0}
                    className={`${inputClass} tabular-nums`}
                    value={dsa.solvedWithHints}
                    onChange={(e) => setDsa({ ...dsa, solvedWithHints: Number(e.target.value) || 0 })}
                  />
                </Field>
                <Field label="Needed Solution">
                  <input
                    type="number"
                    min={0}
                    className={`${inputClass} tabular-nums`}
                    value={dsa.requiredSolution}
                    onChange={(e) => setDsa({ ...dsa, requiredSolution: Number(e.target.value) || 0 })}
                  />
                </Field>
                <Field label="Time (min)">
                  <input
                    type="number"
                    min={0}
                    className={`${inputClass} tabular-nums`}
                    value={dsa.timeTakenMinutes}
                    onChange={(e) => setDsa({ ...dsa, timeTakenMinutes: Number(e.target.value) || 0 })}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Time Complexity">
                  <input
                    className={`${inputClass} font-mono`}
                    value={dsa.timeComplexity}
                    onChange={(e) => setDsa({ ...dsa, timeComplexity: e.target.value })}
                    placeholder="e.g. O(n log n)"
                  />
                </Field>
                <Field label="Space Complexity">
                  <input
                    className={`${inputClass} font-mono`}
                    value={dsa.spaceComplexity}
                    onChange={(e) => setDsa({ ...dsa, spaceComplexity: e.target.value })}
                    placeholder="e.g. O(n)"
                  />
                </Field>
              </div>
              <Field label="Mistakes & Edge Cases">
                <input
                  className={inputClass}
                  value={dsa.mistakes}
                  onChange={(e) => setDsa({ ...dsa, mistakes: e.target.value })}
                  placeholder="Off-by-one, negative weights, overflow..."
                />
              </Field>
              <div className="flex flex-col sm:flex-row gap-2.5 sm:items-end">
                <div className="flex-1 min-w-[200px]">
                  <Field label="Add revision history note">
                    <input
                      className={inputClass}
                      value={dsaRevNote}
                      onChange={(e) => setDsaRevNote(e.target.value)}
                      placeholder="e.g. Re-solved cleanly in 18m without hints"
                    />
                  </Field>
                </div>
                <SecondaryButton type="button" disabled={busy} onClick={() => handleSaveDsa(true)} className="w-full sm:w-auto">
                  Save DSA Progress
                </SecondaryButton>
              </div>
              {dsa.revisionHistory.length > 0 && (
                <div className="space-y-2 text-sm text-[#556157] dark:text-[#A4AEA6]">
                  {dsa.revisionHistory.slice(0, 5).map((r, i) => (
                    <div key={i}>
                      <span className="tabular-nums font-semibold">{r.date}:</span> {r.note}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── DEDICATED COMMUNICATION TRACKER (Goal 4) ──────────────── */}
          {isComm && (
            <div className="rounded-xl border border-[#F472B6]/40 bg-[#F472B6]/5 p-5 space-y-4">
              <div className="text-lg font-semibold inline-flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#DB2777] dark:text-[#F472B6]" />
                <span>Speaking Practice &amp; Fluency Tracker</span>
              </div>
              <div className="text-[15px] text-[#556157] dark:text-[#A4AEA6] tabular-nums">
                {comm.attempts} attempt(s) · {comm.durationMinutes} min practiced total
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Grammar (1–5)">
                  <select className={inputClass} value={comm.grammarScore} onChange={(e) => setComm({ ...comm, grammarScore: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </Field>
                <Field label="Clarity (1–5)">
                  <select className={inputClass} value={comm.clarityScore} onChange={(e) => setComm({ ...comm, clarityScore: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </Field>
                <Field label="Fluency (1–5)">
                  <select className={inputClass} value={comm.fluencyScore} onChange={(e) => setComm({ ...comm, fluencyScore: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Vocabulary practiced">
                  <input className={inputClass} value={comm.vocabularyNotes} onChange={(e) => setComm({ ...comm, vocabularyNotes: e.target.value })} placeholder="New words / connectors used" />
                </Field>
                <Field label="Mistakes noticed">
                  <input className={inputClass} value={comm.mistakes} onChange={(e) => setComm({ ...comm, mistakes: e.target.value })} placeholder="Filler words, tense slips..." />
                </Field>
              </div>
              <Field label="Improvements for next session">
                <input className={inputClass} value={comm.improvements} onChange={(e) => setComm({ ...comm, improvements: e.target.value })} placeholder="Pause 1s instead of saying 'basically'..." />
              </Field>
              <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:items-end">
                <Field label="Session min">
                  <input type="number" min={1} max={180} className={`${inputClass} w-24 tabular-nums`} value={commSessionMins} onChange={(e) => setCommSessionMins(e.target.value)} />
                </Field>
                <div className="flex-1 min-w-[180px]">
                  <Field label="What did you speak about?">
                    <input className={inputClass} value={commSessionNote} onChange={(e) => setCommSessionNote(e.target.value)} placeholder="e.g. 90s JAM on RAG vs Fine-Tuning" />
                  </Field>
                </div>
                <div className="flex gap-2.5">
                  <SecondaryButton type="button" disabled={busy} onClick={() => run(() => onPatchConcept(concept.id, { commStats: comm }))} className="flex-1 sm:flex-initial">
                    Save Notes
                  </SecondaryButton>
                  <PrimaryButton type="button" disabled={busy} onClick={handleLogCommSession} className="flex-1 sm:flex-initial">
                    Log Session
                  </PrimaryButton>
                </div>
              </div>
              {comm.sessionHistory.length > 0 && (
                <div className="space-y-2 text-sm text-[#556157] dark:text-[#A4AEA6] pt-2.5 border-t border-[#F472B6]/20">
                  {comm.sessionHistory.slice(0, 6).map((s, i) => (
                    <div key={i}>
                      <span className="tabular-nums font-semibold">{s.date}</span> · {s.durationMinutes}m · Fluency {s.fluency}/5
                      {s.note ? ` — ${s.note}` : ''}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Study time & evidence */}
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <Field label="Evidence URL (GitHub / notes)">
                <input type="url" className={inputClass} value={evUrl} onChange={(e) => setEvUrl(e.target.value)} placeholder="https://..." />
              </Field>
              <Field label="Evidence notes">
                <input className={inputClass} value={evNotes} onChange={(e) => setEvNotes(e.target.value)} placeholder="What you built/verified" />
              </Field>
              <div className="flex gap-2">
                <SecondaryButton
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => onPatchConcept(concept.id, { evidenceUrl: evUrl.trim(), evidenceNotes: evNotes.trim() }))}
                  className="flex-1 sm:flex-initial"
                >
                  Save Proof
                </SecondaryButton>
                <input type="number" min={5} max={240} className={`${inputClass} w-20 tabular-nums`} value={addMins} onChange={(e) => setAddMins(e.target.value)} />
                <SecondaryButton
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => onPatchConcept(concept.id, { addMinutes: Math.max(5, Number(addMins) || 30) }))}
                >
                  +Min
                </SecondaryButton>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E7E1] dark:border-[#232924]">
              <span className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C] mr-1">
                Quick log time:
              </span>
              {[15, 30, 60].map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => onPatchConcept(concept.id, { addMinutes: m }))}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-xs font-semibold tabular-nums text-[#2A332C] dark:text-[#DCE4DD] hover:border-[#6EA900] hover:text-[#3E6E00] dark:hover:text-[#B9FF62] disabled:opacity-40 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  +{m}m
                </button>
              ))}
              <span className="ml-auto text-xs font-medium tabular-nums text-[#58635A] dark:text-[#9AA39C]">
                Total logged: {concept.actualMinutes}m
              </span>
            </div>
          </div>

          {/* Recorded Assessments */}
          <div className="rounded-xl border border-[#E2E7E1] dark:border-[#232924] p-5 space-y-3.5">
            <div className="text-sm font-semibold uppercase tracking-wide text-[#556157] dark:text-[#96A198]">
              Recorded Assessments ({(concept.assessments || []).length})
            </div>
            {(concept.assessments || []).length > 0 && (
              <div className="space-y-2">
                {(concept.assessments || []).slice(0, 6).map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 text-[15px] rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] px-4 py-3">
                    <span className="truncate">
                      <span className={`font-semibold ${a.passed ? 'text-[#3D7A00] dark:text-[#B9FF62]' : 'text-[#C2410C] dark:text-[#FF9D70]'}`}>
                        {a.passed ? 'Passed' : 'Review'}
                      </span>
                      {' · '}{a.title}
                      {a.scorePct !== null ? ` (${a.scorePct}%)` : ''}
                      {a.notes ? ` — ${a.notes}` : ''}
                    </span>
                    <span className="text-sm text-[#58635A] dark:text-[#9AA39C] tabular-nums shrink-0">{a.date}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
                <input
                  className={inputClass}
                  value={assessTitle}
                  onChange={(e) => setAssessTitle(e.target.value)}
                  placeholder="Assessment title (e.g. Mock Quiz)"
                />
              </div>
              <div className="sm:col-span-2">
                <input
                  type="number"
                  min={0}
                  max={100}
                  className={`${inputClass} tabular-nums`}
                  value={assessScore}
                  onChange={(e) => setAssessScore(e.target.value)}
                  placeholder="Score %"
                />
              </div>
              <div className="sm:col-span-3">
                <input
                  className={inputClass}
                  value={assessNotes}
                  onChange={(e) => setAssessNotes(e.target.value)}
                  placeholder="Quick note"
                />
              </div>
              <div className="sm:col-span-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAssessPassed((p) => !p)}
                  className={`min-h-[46px] px-3.5 rounded-xl text-sm font-semibold border cursor-pointer shrink-0 ${
                    assessPassed ? 'border-[#6EA900] text-[#3D7A00] dark:text-[#B9FF62]' : 'border-[#FF7A3D] text-[#C2410C] dark:text-[#FF9D70]'
                  }`}
                >
                  {assessPassed ? 'Pass' : 'Fail'}
                </button>
                <SecondaryButton
                  type="button"
                  disabled={busy || !assessTitle.trim()}
                  onClick={() => {
                    const entry: ConceptAssessmentEntry = {
                      id: `as-${Date.now()}`,
                      date: getLocalIsoDate(),
                      title: assessTitle.trim(),
                      scorePct: assessScore.trim() === '' ? null : Math.max(0, Math.min(100, Number(assessScore) || 0)),
                      passed: assessPassed,
                      notes: assessNotes.trim(),
                    };
                    const nextAssessments = [entry, ...(concept.assessments || [])].slice(0, 50);
                    setAssessTitle('');
                    setAssessScore('');
                    setAssessNotes('');
                    run(() => onPatchConcept(concept.id, { assessments: nextAssessments }));
                  }}
                  className="flex-1 sm:flex-initial"
                >
                  Add
                </SecondaryButton>
              </div>
            </div>
          </div>

          {conceptHistory.length > 0 && (
            <div className="space-y-2.5 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
              <div className="text-sm font-semibold uppercase tracking-wide text-[#556157] dark:text-[#96A198]">
                Verification History ({conceptHistory.length})
              </div>
              {conceptHistory.slice(0, 5).map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-3 p-4 rounded-xl border border-[#E2E7E1] dark:border-[#232924] text-[15px]">
                  <span className="min-w-0 leading-relaxed">
                    <span className={`font-semibold ${conceptStatusClass(v.resultingStatus)}`}>{v.resultingStatus}</span>
                    {v.practiceNote ? ` · ${v.practiceNote.slice(0, 70)}` : ''}
                  </span>
                  <span className="text-sm tabular-nums text-[#58635A] dark:text-[#9AA39C] shrink-0">{new Date(v.createdAt).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
