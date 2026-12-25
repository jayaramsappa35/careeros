import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeToFixedCategory } from '../lib/timeTrackerSync.ts';

export type TimerMode = 'pomodoro' | 'stopwatch';
export type TimerTargetTab = 'activity' | 'learning' | 'communication';

export interface QuickAddPrefill {
  tab: TimerTargetTab;
  title: string;
  durationMinutes: number;
  category?: string;
}

interface PersistedTimerState {
  mode: TimerMode;
  presetMinutes: number;
  isBreak: boolean;
  targetTab: TimerTargetTab;
  label: string;
  category: string;
  status: 'idle' | 'running' | 'paused' | 'completed';
  startedAtMs: number | null;
  accumulatedMs: number;
}

const STORAGE_KEY = 'careeros_focus_timer_v1';

const DEFAULT_STATE: PersistedTimerState = {
  mode: 'pomodoro',
  presetMinutes: 25,
  isBreak: false,
  targetTab: 'activity',
  label: '',
  category: 'Full-Stack Development',
  status: 'idle',
  startedAtMs: null,
  accumulatedMs: 0,
};

function loadInitialState(): PersistedTimerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    if (!parsed || (parsed.mode !== 'pomodoro' && parsed.mode !== 'stopwatch')) {
      return DEFAULT_STATE;
    }
    return {
      mode: parsed.mode,
      presetMinutes: Math.max(1, Math.min(180, Number(parsed.presetMinutes) || 25)),
      isBreak: Boolean(parsed.isBreak),
      targetTab:
        parsed.targetTab === 'learning' || parsed.targetTab === 'communication'
          ? parsed.targetTab
          : 'activity',
      label: typeof parsed.label === 'string' ? parsed.label.slice(0, 140) : '',
      category: normalizeToFixedCategory(typeof parsed.category === 'string' ? parsed.category : 'Full-Stack Development'),
      status:
        parsed.status === 'running' || parsed.status === 'paused' || parsed.status === 'completed'
          ? parsed.status
          : 'idle',
      startedAtMs: typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : null,
      accumulatedMs: typeof parsed.accumulatedMs === 'number' && parsed.accumulatedMs >= 0 ? parsed.accumulatedMs : 0,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now); // C5
    osc.frequency.setValueAtTime(659.25, now + 0.16); // E5
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.7);
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Audio playback may be blocked in headless or restricted contexts; ignore safely.
  }
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface FocusTimerContextValue {
  mode: TimerMode;
  presetMinutes: number;
  isBreak: boolean;
  targetTab: TimerTargetTab;
  label: string;
  category: string;
  status: 'idle' | 'running' | 'paused' | 'completed';
  panelOpen: boolean;
  elapsedSeconds: number;
  displaySeconds: number;
  progressPct: number;
  suggestedMinutes: number;
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  setMode: (mode: TimerMode) => void;
  setPreset: (minutes: number, isBreak?: boolean) => void;
  setTargetTab: (tab: TimerTargetTab) => void;
  setLabel: (label: string) => void;
  setCategory: (category: string) => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
  openPanel: () => void;
  closePanel: () => void;
  buildPrefillAndReset: () => QuickAddPrefill;
}

const FocusTimerContext = createContext<FocusTimerContextValue | null>(null);

export function FocusTimerProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedTimerState>(loadInitialState);
  const [panelOpen, setPanelOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Persist timer state cleanly across refreshes & navigation
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Accurate clock tick anchored to Date.now()
  useEffect(() => {
    if (state.status !== 'running') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      setState((prev) => {
        if (prev.status !== 'running' || prev.mode !== 'pomodoro' || prev.startedAtMs === null) {
          return prev;
        }
        const totalElapsedMs = prev.accumulatedMs + (current - prev.startedAtMs);
        const targetMs = prev.presetMinutes * 60 * 1000;
        if (totalElapsedMs >= targetMs) {
          if (soundEnabledRef.current) {
            playGentleChime();
          }
          return {
            ...prev,
            status: 'completed',
            startedAtMs: null,
            accumulatedMs: targetMs,
          };
        }
        return prev;
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [state.status]);

  const elapsedMs = useMemo(() => {
    if (state.status === 'running' && state.startedAtMs !== null) {
      return state.accumulatedMs + Math.max(0, nowMs - state.startedAtMs);
    }
    return state.accumulatedMs;
  }, [state.status, state.startedAtMs, state.accumulatedMs, nowMs]);

  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const targetSeconds = state.presetMinutes * 60;

  const displaySeconds =
    state.mode === 'pomodoro' ? Math.max(0, targetSeconds - elapsedSeconds) : elapsedSeconds;

  const progressPct =
    state.mode === 'pomodoro'
      ? Math.min(100, Math.round((elapsedMs / Math.max(1000, targetSeconds * 1000)) * 100))
      : Math.min(100, Math.round(((elapsedSeconds % 3600) / 3600) * 100));

  const suggestedMinutes = useMemo(() => {
    if (elapsedSeconds <= 0) {
      return state.mode === 'pomodoro' && !state.isBreak ? state.presetMinutes : 15;
    }
    return Math.max(1, Math.min(1440, Math.ceil(elapsedSeconds / 60)));
  }, [elapsedSeconds, state.mode, state.isBreak, state.presetMinutes]);

  const setMode = useCallback((mode: TimerMode) => {
    setState((prev) => ({
      ...prev,
      mode,
      isBreak: mode === 'stopwatch' ? false : prev.isBreak,
      status: 'idle',
      startedAtMs: null,
      accumulatedMs: 0,
    }));
  }, []);

  const setPreset = useCallback((minutes: number, isBreak = false) => {
    const clamped = Math.max(1, Math.min(180, Math.round(minutes)));
    setState((prev) => ({
      ...prev,
      mode: 'pomodoro',
      presetMinutes: clamped,
      isBreak,
      status: 'idle',
      startedAtMs: null,
      accumulatedMs: 0,
    }));
  }, []);

  const setTargetTab = useCallback((targetTab: TimerTargetTab) => {
    setState((prev) => ({ ...prev, targetTab }));
  }, []);

  const setLabel = useCallback((label: string) => {
    setState((prev) => ({ ...prev, label: label.slice(0, 140) }));
  }, []);

  const setCategory = useCallback((category: string) => {
    setState((prev) => ({ ...prev, category }));
  }, []);

  const start = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      if (prev.status === 'running') return prev;
      const resetAccum = prev.status === 'completed' ? 0 : prev.accumulatedMs;
      return {
        ...prev,
        status: 'running',
        startedAtMs: now,
        accumulatedMs: resetAccum,
      };
    });
  }, []);

  const pause = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      if (prev.status !== 'running' || prev.startedAtMs === null) return prev;
      return {
        ...prev,
        status: 'paused',
        startedAtMs: null,
        accumulatedMs: prev.accumulatedMs + Math.max(0, now - prev.startedAtMs),
      };
    });
  }, []);

  const reset = useCallback(() => {
    setState((prev) => ({
      ...prev,
      status: 'idle',
      startedAtMs: null,
      accumulatedMs: 0,
    }));
  }, []);

  const openPanel = useCallback(() => setPanelOpen(true), []);
  const closePanel = useCallback(() => setPanelOpen(false), []);

  const buildPrefillAndReset = useCallback((): QuickAddPrefill => {
    const now = Date.now();
    const totalMs =
      state.status === 'running' && state.startedAtMs !== null
        ? state.accumulatedMs + Math.max(0, now - state.startedAtMs)
        : state.accumulatedMs;
    const secs = Math.floor(totalMs / 1000);
    const mins =
      secs > 0
        ? Math.max(1, Math.min(1440, Math.ceil(secs / 60)))
        : state.mode === 'pomodoro' && !state.isBreak
        ? state.presetMinutes
        : 15;

    const prefill: QuickAddPrefill = {
      tab: state.targetTab,
      title: state.label.trim(),
      durationMinutes: mins,
      category: state.category,
    };

    // Pause/reset timer cleanly once moved into Quick Add
    setState((prev) => ({
      ...prev,
      status: 'idle',
      startedAtMs: null,
      accumulatedMs: 0,
    }));
    setPanelOpen(false);
    return prefill;
  }, [state]);

  return (
    <FocusTimerContext.Provider
      value={{
        mode: state.mode,
        presetMinutes: state.presetMinutes,
        isBreak: state.isBreak,
        targetTab: state.targetTab,
        label: state.label,
        category: state.category,
        status: state.status,
        panelOpen,
        elapsedSeconds,
        displaySeconds,
        progressPct,
        suggestedMinutes,
        soundEnabled,
        setSoundEnabled,
        setMode,
        setPreset,
        setTargetTab,
        setLabel,
        setCategory,
        start,
        pause,
        reset,
        openPanel,
        closePanel,
        buildPrefillAndReset,
      }}
    >
      {children}
    </FocusTimerContext.Provider>
  );
}

export function useFocusTimer(): FocusTimerContextValue {
  const ctx = useContext(FocusTimerContext);
  if (!ctx) {
    throw new Error('useFocusTimer must be used within FocusTimerProvider');
  }
  return ctx;
}
