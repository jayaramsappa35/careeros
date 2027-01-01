import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext.tsx';
import {
  generateInterviewDrills,
  type CoachSuiteDataset,
  type DrillQuestion,
} from '../../lib/offlineCoachSuite.ts';
import { PrimaryButton, SecondaryButton, SurfaceCard, textareaClass } from '../ui/Primitives.tsx';

interface DrillLogEntry {
  drillId: string;
  prompt: string;
  rating: 'confident' | 'practice';
  checkedCount: number;
  totalRubric: number;
  secondsUsed: number;
  date: string;
}

const DRILL_STORAGE_KEY = 'careeros_interview_drills_v1';

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechCtor(): (new () => SpeechRecLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecLike;
    webkitSpeechRecognition?: new () => SpeechRecLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function InterviewDrillsPanel({ dataset }: { dataset: CoachSuiteDataset }) {
  const { toast } = useToast();
  const [kindFilter, setKindFilter] = useState<'all' | 'project' | 'technical' | 'behavioral'>('all');
  const [index, setIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(120);
  const [running, setRunning] = useState(false);
  const [answerText, setAnswerText] = useState('');
  const [checkedRubric, setCheckedRubric] = useState<Record<number, boolean>>({});
  const [listening, setListening] = useState(false);
  const [history, setHistory] = useState<DrillLogEntry[]>(() => {
    try {
      const raw = localStorage.getItem(DRILL_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as DrillLogEntry[]) : [];
    } catch {
      return [];
    }
  });
  const recRef = useRef<SpeechRecLike | null>(null);

  const allDrills = useMemo(() => generateInterviewDrills(dataset), [dataset]);
  const drills = useMemo(
    () => (kindFilter === 'all' ? allDrills : allDrills.filter((d) => d.kind === kindFilter)),
    [allDrills, kindFilter],
  );
  const current: DrillQuestion | null = drills[index] || drills[0] || null;

  useEffect(() => {
    setIndex(0);
  }, [kindFilter]);

  useEffect(() => {
    if (!current) return;
    setRunning(false);
    setSecondsLeft(current.suggestedSeconds);
    setCheckedRubric({});
    setAnswerText('');
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const toggleVoice = () => {
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      toast.info('Voice capture is not supported in this browser — type your practice answer instead.');
      return;
    }
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-IN';
      rec.onresult = (ev) => {
        let full = '';
        for (let i = 0; i < ev.results.length; i++) {
          full += `${ev.results[i][0].transcript} `;
        }
        setAnswerText(full.trim());
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
      if (!running) setRunning(true);
    } catch {
      toast.error('Could not start microphone.');
    }
  };

  const saveAttempt = (rating: 'confident' | 'practice') => {
    if (!current) return;
    const checkedCount = Object.values(checkedRubric).filter(Boolean).length;
    const entry: DrillLogEntry = {
      drillId: current.id,
      prompt: current.prompt.slice(0, 120),
      rating,
      checkedCount,
      totalRubric: current.rubric.length,
      secondsUsed: Math.max(0, current.suggestedSeconds - secondsLeft),
      date: dataset.todayDate,
    };
    const next = [entry, ...history.filter((h) => !(h.drillId === current.id && h.date === dataset.todayDate))].slice(0, 25);
    setHistory(next);
    try {
      localStorage.setItem(DRILL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    toast.success(rating === 'confident' ? 'Marked Confident — keep going!' : 'Flagged for another practice round');
    if (index < drills.length - 1) setIndex((i) => i + 1);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const confidentCount = history.filter((h) => h.rating === 'confident').length;

  return (
    <div className="space-y-4">
      {/* Filter & Progress Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {([
            { id: 'all', label: `All (${allDrills.length})` },
            { id: 'project', label: 'Projects' },
            { id: 'technical', label: 'Skills' },
            { id: 'behavioral', label: 'Behavioral / STAR' },
          ] as const).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setKindFilter(f.id)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
                kindFilter === f.id
                  ? 'bg-[#B9FF62] text-[#0B0D0C]'
                  : 'bg-white dark:bg-[#141715] border border-[#DCE3DB] dark:border-[#262E28] text-[#4D584F] dark:text-[#A4AEA6]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="text-xs text-[#58635A] dark:text-[#9AA39C] tabular-nums">
          Practiced: <strong className="text-[#101411] dark:text-[#F4F6F4]">{history.length}</strong> · Confident:{' '}
          <strong className="text-[#3E6E00] dark:text-[#B9FF62]">{confidentCount}</strong>
        </div>
      </div>

      {!current ? (
        <SurfaceCard className="p-6 text-center text-sm text-[#58635A] dark:text-[#9AA39C]">
          No drills match this filter yet. Add projects or skills in CareerOS to unlock grounded deep-dive questions.
        </SurfaceCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Active Question Card */}
          <SurfaceCard className="lg:col-span-8 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span className="px-2 py-0.5 rounded bg-[#B9FF62]/20 text-[#2F5700] dark:text-[#B9FF62] uppercase tracking-wider text-[10px]">
                  {current.kind}
                </span>
                <span className="text-[#58635A] dark:text-[#9AA39C]">{current.focusTag}</span>
                <span className="font-mono text-[#6E7A70] tabular-nums">
                  {index + 1}/{drills.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 font-mono text-sm font-bold px-2.5 py-1 rounded-lg tabular-nums ${
                    secondsLeft <= 15
                      ? 'bg-[#FF7A3D]/20 text-[#C24A10] dark:text-[#FF7A3D]'
                      : 'bg-[#F4F6F3] dark:bg-[#0E110F] text-[#101411] dark:text-[#F4F6F4]'
                  }`}
                >
                  <Timer className="w-3.5 h-3.5" />
                  {formatTimer(secondsLeft)}
                </span>
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="w-8 h-8 rounded-lg bg-[#B9FF62] text-[#0B0D0C] flex items-center justify-center cursor-pointer"
                  aria-label={running ? 'Pause drill timer' : 'Start drill timer'}
                >
                  {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunning(false);
                    setSecondsLeft(current.suggestedSeconds);
                  }}
                  className="w-8 h-8 rounded-lg border border-[#DCE3DB] dark:border-[#2A322C] flex items-center justify-center cursor-pointer"
                  aria-label="Reset drill timer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <h3 className="text-base sm:text-lg font-bold leading-snug text-[#101411] dark:text-[#F4F6F4]">
              {current.prompt}
            </h3>

            {/* Answer Transcript / Notes */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#58635A] dark:text-[#9AA39C]">
                  Your practice answer (speak or type — stays on device)
                </label>
                <button
                  type="button"
                  onClick={toggleVoice}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer border transition ${
                    listening
                      ? 'bg-[#FF7A3D]/20 border-[#FF7A3D] text-[#C24A10] dark:text-[#FF7A3D]'
                      : 'border-[#D4DBD3] dark:border-[#2C332D] text-[#2F5700] dark:text-[#B9FF62] hover:border-[#B9FF62]'
                  }`}
                >
                  {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>{listening ? 'Stop Mic' : 'Speak Answer'}</span>
                </button>
              </div>
              <textarea
                rows={4}
                className={textareaClass}
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                placeholder="Outline your key points or tap Speak Answer to transcribe your rehearsal..."
              />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EAEEE9] dark:border-[#202621]">
              <div className="flex items-center gap-1.5">
                <SecondaryButton
                  type="button"
                  disabled={index === 0}
                  onClick={() => setIndex((i) => Math.max(0, i - 1))}
                  className="min-h-[38px] text-xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </SecondaryButton>
                <SecondaryButton
                  type="button"
                  disabled={index >= drills.length - 1}
                  onClick={() => setIndex((i) => Math.min(drills.length - 1, i + 1))}
                  className="min-h-[38px] text-xs"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </SecondaryButton>
              </div>

              <div className="flex items-center gap-2">
                <SecondaryButton
                  type="button"
                  onClick={() => saveAttempt('practice')}
                  className="min-h-[38px] text-xs"
                >
                  Needs Practice
                </SecondaryButton>
                <PrimaryButton
                  type="button"
                  onClick={() => saveAttempt('confident')}
                  className="min-h-[38px] text-xs"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Confident
                </PrimaryButton>
              </div>
            </div>
          </SurfaceCard>

          {/* Simple Checklist Rubric & Talking Points */}
          <SurfaceCard className="lg:col-span-4 p-5 space-y-4">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#3E6E00] dark:text-[#B9FF62] mb-2">
                Self-Check Rubric
              </h4>
              <div className="space-y-2">
                {current.rubric.map((item, i) => (
                  <label
                    key={item}
                    className="flex items-start gap-2.5 text-xs p-2 rounded-lg bg-[#F4F6F3] dark:bg-[#0E110F] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(checkedRubric[i])}
                      onChange={(e) => setCheckedRubric((prev) => ({ ...prev, [i]: e.target.checked }))}
                      className="mt-0.5"
                    />
                    <span className={checkedRubric[i] ? 'line-through text-[#6E7A70]' : ''}>{item}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#647066] dark:text-[#8E9890] mb-2">
                Grounded Talking Points
              </h4>
              <ul className="space-y-1.5 text-xs text-[#4D584F] dark:text-[#B4BEB6] list-disc pl-4">
                {current.talkingPoints.map((pt) => (
                  <li key={pt}>{pt}</li>
                ))}
              </ul>
            </div>
          </SurfaceCard>
        </div>
      )}
    </div>
  );
}
