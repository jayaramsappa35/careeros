import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Mic, Pause, PictureInPicture2, Play, Timer } from 'lucide-react';
import { formatClock, useFocusTimer } from '../context/FocusTimerContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  closeTimerPipWindow,
  isDocumentPiPSupported,
  isTimerPipOpen,
  openTimerPipWindow,
  updateTimerPipWindow,
} from '../lib/timerPipWindow.ts';

const DOCK_COLLAPSED_KEY = 'careeros_timer_dock_collapsed_v1';

export function FloatingScreenTimerDock({
  onOpenVoice,
}: {
  onOpenVoice?: () => void;
}) {
  const { toast } = useToast();
  const {
    status,
    elapsedSeconds,
    displaySeconds,
    label,
    autoPauseOnScreenOff,
    pausedByScreenOff,
    setAutoPauseOnScreenOff,
    start,
    pause,
    openPanel,
    finishAndPrompt,
  } = useFocusTimer();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DOCK_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [pipOpen, setPipOpen] = useState<boolean>(() => isTimerPipOpen());

  const isRunning = status === 'running';
  const hasElapsed = elapsedSeconds > 0 || status === 'paused' || status === 'completed';
  const clockText = formatClock(displaySeconds);

  // Keep open Always-on-Top PiP popup synced live every tick
  useEffect(() => {
    if (!isTimerPipOpen()) {
      if (pipOpen) setPipOpen(false);
      return;
    }
    updateTimerPipWindow({
      clock: clockText,
      label: label.trim(),
      isRunning,
      pausedByScreenOff,
      hasElapsed,
      autoPause: autoPauseOnScreenOff,
    });
  }, [clockText, label, isRunning, pausedByScreenOff, hasElapsed, autoPauseOnScreenOff, pipOpen]);

  const handleTogglePip = async () => {
    if (isTimerPipOpen()) {
      closeTimerPipWindow();
      setPipOpen(false);
      return;
    }
    const res = await openTimerPipWindow(
      {
        clock: clockText,
        label: label.trim(),
        isRunning,
        pausedByScreenOff,
        hasElapsed,
        autoPause: autoPauseOnScreenOff,
      },
      {
        onToggleRun: () => {
          if (status === 'running') pause();
          else start();
        },
        onFinishLog: () => finishAndPrompt(),
        onOpenVoice: () => onOpenVoice?.(),
        onToggleAutoPause: () => setAutoPauseOnScreenOff(!autoPauseOnScreenOff),
        onClose: () => setPipOpen(false),
      },
    );
    if (res.opened) {
      setPipOpen(true);
      toast.success('Timer popped out — stays on top over VS Code and other apps!');
    } else {
      toast.info(res.reason || 'Always-on-top popup is supported in Chrome/Edge on desktop.');
    }
  };

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(DOCK_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  if (collapsed && !isRunning) {
    return (
      <div className="fixed left-3 sm:left-5 lg:left-[268px] bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-5 z-30 flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleCollapsed}
          title="Open floating learning timer shortcut"
          aria-label="Open floating learning timer shortcut"
          className="inline-flex items-center gap-1.5 h-11 px-3.5 rounded-2xl bg-[#101411] dark:bg-[#161B17] text-[#F4F6F4] border border-[#2C352E] shadow-xl hover:border-[#B9FF62] transition cursor-pointer"
        >
          <Timer className="w-4 h-4 text-[#B9FF62]" />
          <span className="text-xs font-semibold">Timer</span>
          <ChevronUp className="w-3.5 h-3.5 text-[#9AA39C]" />
        </button>
        {onOpenVoice && (
          <button
            type="button"
            onClick={onOpenVoice}
            title="Speak to update progress"
            aria-label="Speak to update progress"
            className="w-11 h-11 rounded-2xl bg-[#B9FF62] text-[#0B0D0C] shadow-xl flex items-center justify-center active:scale-95 transition cursor-pointer"
          >
            <Mic className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="Floating screen-on learning timer"
      className="fixed left-3 sm:left-5 lg:left-[268px] bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-5 z-30 max-w-[calc(100vw-5.5rem)] sm:max-w-md"
    >
      <div
        className={`rounded-2xl border shadow-2xl backdrop-blur-md px-3 py-2 flex items-center gap-1.5 transition ${
          isRunning
            ? 'bg-[#0F1410]/95 border-[#6EA900] text-[#F4F6F4]'
            : pausedByScreenOff
              ? 'bg-[#1A1510]/95 border-[#FF7A3D]/80 text-[#F4F6F4]'
              : 'bg-white/95 dark:bg-[#121613]/95 border-[#D8DFD7] dark:border-[#29312B] text-[#101411] dark:text-[#F4F6F4]'
        }`}
      >
        <button
          type="button"
          onClick={openPanel}
          className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
          title="Open full Focus Timer controls"
        >
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              isRunning
                ? 'bg-[#B9FF62] animate-pulse'
                : pausedByScreenOff
                  ? 'bg-[#FF7A3D]'
                  : 'bg-[#8E9990]'
            }`}
          />
          <div className="min-w-0">
            <div className="font-mono text-sm font-bold leading-none tabular-nums">
              {clockText}
            </div>
            <div className="text-[10px] leading-tight mt-0.5 text-[#647066] dark:text-[#9AA39C] truncate max-w-[100px] sm:max-w-[140px]">
              {isRunning
                ? label.trim() || (autoPauseOnScreenOff ? 'Screen-on tracking' : 'Running')
                : pausedByScreenOff
                  ? 'Paused (screen off)'
                  : hasElapsed
                    ? 'Paused · tap Log'
                    : 'Timer shortcut'}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 ml-1 shrink-0">
          {isRunning ? (
            <button
              type="button"
              onClick={pause}
              aria-label="Pause learning timer"
              title="Pause"
              className="w-8 h-8 rounded-xl bg-[#B9FF62] text-[#0B0D0C] flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={start}
              aria-label="Start learning timer"
              title={hasElapsed ? 'Resume' : 'Start learning timer'}
              className="w-8 h-8 rounded-xl bg-[#B9FF62] text-[#0B0D0C] flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
            </button>
          )}

          {onOpenVoice && (
            <button
              type="button"
              onClick={onOpenVoice}
              aria-label="Speak to update progress"
              title="Speak to log progress"
              className="w-8 h-8 rounded-xl border border-[#D8DFD7] dark:border-[#2C352E] bg-[#F4F6F3] dark:bg-[#1A211C] text-[#3B6B00] dark:text-[#B9FF62] flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
            </button>
          )}

          {isDocumentPiPSupported() && (
            <button
              type="button"
              onClick={handleTogglePip}
              aria-label={pipOpen ? 'Close always-on-top timer popup' : 'Pop out always-on-top timer popup'}
              title={pipOpen ? 'Close floating popup' : 'Pop out over VS Code & other apps'}
              className={`hidden sm:flex w-8 h-8 rounded-xl border items-center justify-center active:scale-95 transition cursor-pointer ${
                pipOpen
                  ? 'border-[#6EA900] bg-[#B9FF62]/20 text-[#B9FF62]'
                  : 'border-[#D8DFD7] dark:border-[#2C352E] bg-[#F4F6F3] dark:bg-[#1A211C] text-[#4D584F] dark:text-[#A4AEA6] hover:text-[#B9FF62]'
              }`}
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>
          )}

          {hasElapsed && (
            <button
              type="button"
              onClick={finishAndPrompt}
              aria-label="Stop and log session details"
              title="Finish & log details"
              className="h-8 px-2 rounded-xl bg-[#1F2721] text-[#B9FF62] border border-[#6EA900]/60 text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Log</span>
            </button>
          )}

          {!isRunning && (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Minimize floating timer"
              title="Minimize"
              className="w-7 h-8 rounded-lg flex items-center justify-center text-[#6E7A70] hover:text-[#101411] dark:hover:text-white cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
