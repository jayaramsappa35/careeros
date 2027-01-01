import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { isNativeCapacitorPlatform } from '../lib/nativeShell.ts';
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
  autoPauseOnScreenOff: boolean;
  pausedByScreenOff: boolean;
  lastScreenOffAtMs: number | null;
  screenOffTotalMs: number;
  sessionStartedAtMs: number | null;
  pendingReturnPrompt: boolean;
  linkedProjectId: string;
  linkedGoalId: string;
}

const STORAGE_KEY = 'careeros_focus_timer_v1';

const DEFAULT_STATE: PersistedTimerState = {
  mode: 'stopwatch',
  presetMinutes: 25,
  isBreak: false,
  targetTab: 'activity',
  label: '',
  category: 'Full-Stack Development',
  status: 'idle',
  startedAtMs: null,
  accumulatedMs: 0,
  autoPauseOnScreenOff: true,
  pausedByScreenOff: false,
  lastScreenOffAtMs: null,
  screenOffTotalMs: 0,
  sessionStartedAtMs: null,
  pendingReturnPrompt: false,
  linkedProjectId: '',
  linkedGoalId: '',
};

function loadInitialState(): PersistedTimerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    if (!parsed || (parsed.mode !== 'pomodoro' && parsed.mode !== 'stopwatch')) {
      return DEFAULT_STATE;
    }
    const autoPause = parsed.autoPauseOnScreenOff !== false;
    const wasRunning = parsed.status === 'running' && typeof parsed.startedAtMs === 'number';
    let accumulatedMs =
      typeof parsed.accumulatedMs === 'number' && parsed.accumulatedMs >= 0 ? parsed.accumulatedMs : 0;
    let status: PersistedTimerState['status'] =
      parsed.status === 'running' || parsed.status === 'paused' || parsed.status === 'completed'
        ? parsed.status
        : 'idle';
    let startedAtMs = typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : null;
    let pausedByScreenOff = Boolean(parsed.pausedByScreenOff);
    let pendingReturnPrompt = Boolean(parsed.pendingReturnPrompt);
    let screenOffTotalMs =
      typeof parsed.screenOffTotalMs === 'number' && parsed.screenOffTotalMs >= 0 ? parsed.screenOffTotalMs : 0;

    // If the app was closed/killed while running with auto-pause enabled, freeze cleanly at last known screen-off or now
    if (wasRunning && autoPause && typeof parsed.lastScreenOffAtMs === 'number') {
      accumulatedMs += Math.max(0, parsed.lastScreenOffAtMs - (startedAtMs as number));
      screenOffTotalMs += Math.max(0, Date.now() - parsed.lastScreenOffAtMs);
      status = 'paused';
      startedAtMs = null;
      pausedByScreenOff = true;
      if (accumulatedMs >= 60_000) {
        pendingReturnPrompt = true;
      }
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
      category: normalizeToFixedCategory(
        typeof parsed.category === 'string' ? parsed.category : 'Full-Stack Development',
      ),
      status,
      startedAtMs,
      accumulatedMs,
      autoPauseOnScreenOff: autoPause,
      pausedByScreenOff,
      lastScreenOffAtMs: typeof parsed.lastScreenOffAtMs === 'number' ? parsed.lastScreenOffAtMs : null,
      screenOffTotalMs,
      sessionStartedAtMs: typeof parsed.sessionStartedAtMs === 'number' ? parsed.sessionStartedAtMs : null,
      pendingReturnPrompt,
      linkedProjectId: typeof parsed.linkedProjectId === 'string' ? parsed.linkedProjectId : '',
      linkedGoalId: typeof parsed.linkedGoalId === 'string' ? parsed.linkedGoalId : '',
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.setValueAtTime(659.25, now + 0.16);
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
    // Audio playback may be blocked; ignore safely.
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
  screenOffSeconds: number;
  sessionStartedAtMs: number | null;
  autoPauseOnScreenOff: boolean;
  pausedByScreenOff: boolean;
  pendingReturnPrompt: boolean;
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  setAutoPauseOnScreenOff: (v: boolean) => void;
  setMode: (mode: TimerMode) => void;
  setPreset: (minutes: number, isBreak?: boolean) => void;
  setTargetTab: (tab: TimerTargetTab) => void;
  setLabel: (label: string) => void;
  setCategory: (category: string) => void;
  linkedProjectId: string;
  linkedGoalId: string;
  setLinkedProjectId: (id: string) => void;
  setLinkedGoalId: (id: string) => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
  openPanel: () => void;
  closePanel: () => void;
  finishAndPrompt: () => void;
  dismissReturnPrompt: () => void;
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

  // Persist timer state across refreshes, screen locks, and navigation
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Screen-On / Screen-Off automatic pause & return-to-app details prompt
  useEffect(() => {
    const handleScreenOff = () => {
      const now = Date.now();
      setState((prev) => {
        if (prev.status !== 'running' || prev.startedAtMs === null) {
          return prev;
        }
        if (!prev.autoPauseOnScreenOff) {
          return { ...prev, lastScreenOffAtMs: now };
        }
        const added = Math.max(0, now - prev.startedAtMs);
        return {
          ...prev,
          status: 'paused',
          startedAtMs: null,
          accumulatedMs: prev.accumulatedMs + added,
          pausedByScreenOff: true,
          lastScreenOffAtMs: now,
        };
      });
    };

    const handleScreenOn = () => {
      const now = Date.now();
      setNowMs(now);
      setState((prev) => {
        if (prev.lastScreenOffAtMs === null) return prev;
        const offDelta = Math.max(0, now - prev.lastScreenOffAtMs);
        const shouldPrompt =
          prev.pausedByScreenOff && prev.status === 'paused' && prev.accumulatedMs >= 60_000;
        return {
          ...prev,
          lastScreenOffAtMs: null,
          screenOffTotalMs: prev.screenOffTotalMs + offDelta,
          pendingReturnPrompt: shouldPrompt ? true : prev.pendingReturnPrompt,
        };
      });
    };

    const onVisibility = () => {
      if (document.hidden) handleScreenOff();
      else handleScreenOn();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', handleScreenOff);
    window.addEventListener('pageshow', handleScreenOn);

    let capHandle: { remove: () => Promise<void> } | null = null;
    let cancelled = false;
    if (isNativeCapacitorPlatform()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (cancelled) return;
        if (!isActive) handleScreenOff();
        else handleScreenOn();
      })
        .then((h) => {
          if (cancelled) h.remove().catch(() => {});
          else capHandle = h;
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', handleScreenOff);
      window.removeEventListener('pageshow', handleScreenOn);
      capHandle?.remove().catch(() => {});
    };
  }, []);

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
            pendingReturnPrompt: true,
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
  const screenOffSeconds = Math.floor(state.screenOffTotalMs / 1000);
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

  const setAutoPauseOnScreenOff = useCallback((v: boolean) => {
    setState((prev) => ({ ...prev, autoPauseOnScreenOff: v }));
  }, []);

  const setMode = useCallback((mode: TimerMode) => {
    setState((prev) => ({
      ...prev,
      mode,
      isBreak: mode === 'stopwatch' ? false : prev.isBreak,
      status: 'idle',
      startedAtMs: null,
      accumulatedMs: 0,
      pausedByScreenOff: false,
      lastScreenOffAtMs: null,
      screenOffTotalMs: 0,
      sessionStartedAtMs: null,
      pendingReturnPrompt: false,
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
      pausedByScreenOff: false,
      lastScreenOffAtMs: null,
      screenOffTotalMs: 0,
      sessionStartedAtMs: null,
      pendingReturnPrompt: false,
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

  const setLinkedProjectId = useCallback((linkedProjectId: string) => {
    setState((prev) => ({ ...prev, linkedProjectId }));
  }, []);

  const setLinkedGoalId = useCallback((linkedGoalId: string) => {
    setState((prev) => ({ ...prev, linkedGoalId }));
  }, []);

  const start = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      if (prev.status === 'running') return prev;
      const isFresh = prev.status === 'idle' || prev.status === 'completed';
      return {
        ...prev,
        status: 'running',
        startedAtMs: now,
        accumulatedMs: isFresh ? 0 : prev.accumulatedMs,
        pausedByScreenOff: false,
        lastScreenOffAtMs: null,
        screenOffTotalMs: isFresh ? 0 : prev.screenOffTotalMs,
        sessionStartedAtMs: isFresh || !prev.sessionStartedAtMs ? now : prev.sessionStartedAtMs,
        pendingReturnPrompt: false,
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
        pausedByScreenOff: false,
      };
    });
  }, []);

  const finishAndPrompt = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setPanelOpen(false);
    setState((prev) => {
      const added =
        prev.status === 'running' && prev.startedAtMs !== null
          ? Math.max(0, now - prev.startedAtMs)
          : 0;
      const total = prev.accumulatedMs + added;
      if (total < 1000 && prev.status === 'idle') {
        return { ...prev, pendingReturnPrompt: true };
      }
      return {
        ...prev,
        status: 'paused',
        startedAtMs: null,
        accumulatedMs: total,
        pausedByScreenOff: false,
        pendingReturnPrompt: true,
      };
    });
  }, []);

  const dismissReturnPrompt = useCallback(() => {
    setState((prev) => ({ ...prev, pendingReturnPrompt: false }));
  }, []);

  const reset = useCallback(() => {
    setState((prev) => ({
      ...prev,
      status: 'idle',
      startedAtMs: null,
      accumulatedMs: 0,
      pausedByScreenOff: false,
      lastScreenOffAtMs: null,
      screenOffTotalMs: 0,
      sessionStartedAtMs: null,
      pendingReturnPrompt: false,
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

    setState((prev) => ({
      ...prev,
      status: 'idle',
      startedAtMs: null,
      accumulatedMs: 0,
      pausedByScreenOff: false,
      lastScreenOffAtMs: null,
      screenOffTotalMs: 0,
      sessionStartedAtMs: null,
      pendingReturnPrompt: false,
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
        screenOffSeconds,
        sessionStartedAtMs: state.sessionStartedAtMs,
        autoPauseOnScreenOff: state.autoPauseOnScreenOff,
        pausedByScreenOff: state.pausedByScreenOff,
        pendingReturnPrompt: state.pendingReturnPrompt,
        soundEnabled,
        setSoundEnabled,
        setAutoPauseOnScreenOff,
        setMode,
        setPreset,
        setTargetTab,
        setLabel,
        setCategory,
        linkedProjectId: state.linkedProjectId,
        linkedGoalId: state.linkedGoalId,
        setLinkedProjectId,
        setLinkedGoalId,
        start,
        pause,
        reset,
        openPanel,
        closePanel,
        finishAndPrompt,
        dismissReturnPrompt,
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
