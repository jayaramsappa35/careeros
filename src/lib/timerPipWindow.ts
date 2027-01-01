/**
 * Always-on-top mini timer popup powered by the Document Picture-in-Picture API
 * (Chrome/Edge desktop). Floats above VS Code and all other desktop apps without
 * using window.open or requiring any browser extension.
 */

export interface PipTimerSnapshot {
  clock: string;
  label: string;
  isRunning: boolean;
  pausedByScreenOff: boolean;
  hasElapsed: boolean;
  autoPause: boolean;
}

export interface PipCallbacks {
  onToggleRun: () => void;
  onFinishLog: () => void;
  onOpenVoice: () => void;
  onToggleAutoPause: () => void;
  onClose?: () => void;
}

interface DocumentPiPApi {
  requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
  window?: Window | null;
}

function getDocumentPiP(): DocumentPiPApi | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { documentPictureInPicture?: DocumentPiPApi }).documentPictureInPicture;
  return api && typeof api.requestWindow === 'function' ? api : null;
}

export function isDocumentPiPSupported(): boolean {
  return Boolean(getDocumentPiP());
}

let activePipWindow: Window | null = null;
let updateFn: ((snap: PipTimerSnapshot) => void) | null = null;

export function closeTimerPipWindow(): void {
  try {
    if (activePipWindow && !activePipWindow.closed) {
      activePipWindow.close();
    }
  } catch {
    // ignore
  }
  activePipWindow = null;
  updateFn = null;
}

export function updateTimerPipWindow(snap: PipTimerSnapshot): void {
  if (!activePipWindow || activePipWindow.closed) {
    activePipWindow = null;
    updateFn = null;
    return;
  }
  updateFn?.(snap);
}

export function isTimerPipOpen(): boolean {
  return Boolean(activePipWindow && !activePipWindow.closed);
}

export async function openTimerPipWindow(
  initial: PipTimerSnapshot,
  callbacks: PipCallbacks,
): Promise<{ opened: boolean; reason?: string }> {
  const api = getDocumentPiP();
  if (!api) {
    return {
      opened: false,
      reason: 'Always-on-top popup requires Chrome or Edge on desktop. Inside CareerOS the floating dock stays pinned on every screen.',
    };
  }

  if (activePipWindow && !activePipWindow.closed) {
    updateTimerPipWindow(initial);
    try {
      activePipWindow.focus();
    } catch {
      // ignore
    }
    return { opened: true };
  }

  try {
    const pipWin = await api.requestWindow({ width: 320, height: 150 });
    activePipWindow = pipWin;

    const doc = pipWin.document;
    doc.title = 'CareerOS Timer';
    doc.body.style.cssText =
      'margin:0;padding:12px;font-family:Inter,system-ui,-apple-system,sans-serif;background:#0F1410;color:#F4F6F4;height:100vh;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;user-select:none;overflow:hidden;';

    const topRow = doc.createElement('div');
    topRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;';

    const leftMeta = doc.createElement('div');
    leftMeta.style.cssText = 'display:flex;align-items:center;gap:8px;min-width:0;';

    const dot = doc.createElement('span');
    dot.style.cssText = 'width:10px;height:10px;border-radius:999px;flex-shrink:0;background:#B9FF62;';

    const clockEl = doc.createElement('div');
    clockEl.style.cssText = 'font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:28px;font-weight:700;letter-spacing:-0.02em;line-height:1;';

    leftMeta.appendChild(dot);
    leftMeta.appendChild(clockEl);

    const autoBtn = doc.createElement('button');
    autoBtn.type = 'button';
    autoBtn.style.cssText =
      'font-size:10px;font-weight:700;padding:4px 8px;border-radius:8px;border:1px solid #354137;background:#1A221C;color:#B9FF62;cursor:pointer;';
    autoBtn.onclick = () => callbacks.onToggleAutoPause();

    topRow.appendChild(leftMeta);
    topRow.appendChild(autoBtn);

    const labelEl = doc.createElement('div');
    labelEl.style.cssText = 'font-size:11px;color:#9AA39C;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:4px 0 8px;';

    const btnRow = doc.createElement('div');
    btnRow.style.cssText = 'display:flex;align-items:center;gap:6px;';

    const toggleBtn = doc.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.style.cssText =
      'flex:1;height:36px;border-radius:10px;border:none;background:#B9FF62;color:#0B0D0C;font-size:12px;font-weight:700;cursor:pointer;';
    toggleBtn.onclick = () => callbacks.onToggleRun();

    const micBtn = doc.createElement('button');
    micBtn.type = 'button';
    micBtn.textContent = 'Speak';
    micBtn.style.cssText =
      'height:36px;padding:0 12px;border-radius:10px;border:1px solid #354137;background:#1B241D;color:#F4F6F4;font-size:12px;font-weight:600;cursor:pointer;';
    micBtn.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      callbacks.onOpenVoice();
    };

    const logBtn = doc.createElement('button');
    logBtn.type = 'button';
    logBtn.textContent = 'Log';
    logBtn.style.cssText =
      'height:36px;padding:0 12px;border-radius:10px;border:1px solid #6EA900;background:#162018;color:#B9FF62;font-size:12px;font-weight:700;cursor:pointer;';
    logBtn.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      callbacks.onFinishLog();
    };

    btnRow.appendChild(toggleBtn);
    btnRow.appendChild(micBtn);
    btnRow.appendChild(logBtn);

    doc.body.appendChild(topRow);
    doc.body.appendChild(labelEl);
    doc.body.appendChild(btnRow);

    const render = (snap: PipTimerSnapshot) => {
      clockEl.textContent = snap.clock;
      dot.style.background = snap.isRunning ? '#B9FF62' : snap.pausedByScreenOff ? '#FF7A3D' : '#8E9990';
      autoBtn.textContent = snap.autoPause ? 'Auto' : '24/7';
      autoBtn.style.color = snap.autoPause ? '#B9FF62' : '#9AA39C';
      labelEl.textContent = snap.isRunning
        ? snap.label || (snap.autoPause ? 'Tracking active work' : 'Timer running')
        : snap.pausedByScreenOff
          ? 'Paused (screen off)'
          : snap.hasElapsed
            ? 'Paused — tap Log to save'
            : 'Ready to track your work';
      toggleBtn.textContent = snap.isRunning ? 'Pause' : snap.hasElapsed ? 'Resume' : 'Start';
      logBtn.style.display = snap.hasElapsed ? 'inline-block' : 'none';
    };

    updateFn = render;
    render(initial);

    pipWin.addEventListener('pagehide', () => {
      activePipWindow = null;
      updateFn = null;
      callbacks.onClose?.();
    });

    return { opened: true };
  } catch (err) {
    return {
      opened: false,
      reason: err instanceof Error ? err.message : 'Could not open floating popup window.',
    };
  }
}
