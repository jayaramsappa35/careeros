import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Keyboard,
  Mic,
  PictureInPicture2,
  RefreshCw,
  Smartphone,
  Timer,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Modal, PrimaryButton, SecondaryButton, inputClass } from './ui/Primitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { isNativeCapacitorPlatform } from '../lib/nativeShell.ts';
import { safeGithubExternalUrl, type GithubSyncStatusResponse } from '../types/githubSync.ts';

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onInstallPwa: () => Promise<boolean>;
}

const STORAGE_REPO_KEY = 'careeros_apk_repo_slug_v1';

function normalizeRepoSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/');
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return `${parts[0]}/${parts[1]}`;
  }
  return '';
}

export function InstallAppModal({
  open,
  onClose,
  isInstallable,
  isInstalled,
  isIOS,
  onInstallPwa,
}: InstallAppModalProps) {
  const { user } = useAuth();
  const isNative = isNativeCapacitorPlatform();
  const [repoSlug, setRepoSlug] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_REPO_KEY) || '';
    } catch {
      return '';
    }
  });
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    authFetch('/api/v1/github-sync/status')
      .then(async (r) => (r.ok ? ((await r.json()) as GithubSyncStatusResponse) : null))
      .then((data) => {
        if (!data) return;
        const fromConfig =
          data.config.repoOwner && data.config.repoName
            ? `${data.config.repoOwner}/${data.config.repoName}`
            : data.suggestedRepository || '';
        const normalized = normalizeRepoSlug(fromConfig);
        if (normalized) {
          setRepoSlug(normalized);
          try {
            localStorage.setItem(STORAGE_REPO_KEY, normalized);
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {});
  }, [open, user]);

  const cleanSlug = normalizeRepoSlug(repoSlug);
  const apkReleaseUrl = cleanSlug
    ? safeGithubExternalUrl(`https://github.com/${cleanSlug}/releases/tag/apk-latest`) || ''
    : '';
  const apkDirectUrl = cleanSlug
    ? safeGithubExternalUrl(`https://github.com/${cleanSlug}/releases/download/apk-latest/app-debug.apk`) || ''
    : '';
  const actionsUrl = cleanSlug
    ? safeGithubExternalUrl(`https://github.com/${cleanSlug}/actions/workflows/build-apk.yml`) || ''
    : '';

  const handlePwaClick = async () => {
    setInstalling(true);
    try {
      const ok = await onInstallPwa();
      if (ok) onClose();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Install CareerOS (App & Android APK)"
      subtitle="Install on phone or desktop for offline access, live timers, and shortcuts."
    >
      <div className="space-y-4">
        {/* 1. Instant Web / PWA Install */}
        <div className="rounded-2xl border border-[#DCE1DB] dark:border-[#262E27] bg-[#F8FAF7] dark:bg-[#101411] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Download className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>Instant App Install (No Waiting)</span>
            </div>
            {(isInstalled || isNative) && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3E6E00] dark:text-[#B9FF62]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isNative ? 'Android APK' : 'Installed'}
              </span>
            )}
          </div>

          {isNative ? (
            <p className="text-xs text-[#58635A] dark:text-[#9AA39C] leading-relaxed">
              You are running the native CareerOS Android APK. Future UI updates arrive automatically inside the app via Live OTA without reinstalling.
            </p>
          ) : isInstallable ? (
            <>
              <p className="text-xs text-[#58635A] dark:text-[#9AA39C] leading-relaxed">
                Install CareerOS directly from your browser as a full-screen offline app with home-screen shortcuts.
              </p>
              <PrimaryButton type="button" onClick={handlePwaClick} disabled={installing} className="w-full min-h-[42px] text-xs">
                <Download className="w-3.5 h-3.5" />
                <span>{installing ? 'Opening installer…' : 'Install CareerOS Now'}</span>
              </PrimaryButton>
            </>
          ) : isIOS ? (
            <p className="text-xs text-[#58635A] dark:text-[#9AA39C] leading-relaxed">
              On iPhone/iPad: tap the <strong>Share</strong> button in Safari, then choose <strong>Add to Home Screen</strong>.
            </p>
          ) : (
            <p className="text-xs text-[#58635A] dark:text-[#9AA39C] leading-relaxed">
              Open CareerOS in <strong>Chrome or Edge</strong> (outside preview frame if needed), then click the install icon in the address bar or <strong>⋮ → Install app / Add to Home screen</strong>.
            </p>
          )}
        </div>

        {/* 2. Native Android APK Download */}
        <div className="rounded-2xl border border-[#DCE1DB] dark:border-[#262E27] bg-[#F8FAF7] dark:bg-[#101411] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Final Android APK (Focus Shield &amp; Alarms)</span>
          </div>
          <p className="text-xs text-[#58635A] dark:text-[#9AA39C] leading-relaxed">
            Android APKs are compiled automatically by GitHub Actions (since the web sandbox has no Android SDK). Push to GitHub, run the <strong>Build CareerOS Android APK</strong> workflow, and install the single <code className="font-mono">.apk</code> file directly from <code className="font-mono">apk-latest</code>.
          </p>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#647066] dark:text-[#8E9890]">
              Your GitHub Repository (owner/repo)
            </label>
            <input
              type="text"
              className={`${inputClass} font-mono text-xs`}
              value={repoSlug}
              onChange={(e) => {
                setRepoSlug(e.target.value);
                const n = normalizeRepoSlug(e.target.value);
                try {
                  if (n) localStorage.setItem(STORAGE_REPO_KEY, n);
                } catch {
                  // ignore
                }
              }}
              placeholder="your-username/careeros"
            />
          </div>

          {cleanSlug ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <a
                href={apkDirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-3 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-xs font-bold hover:bg-[#a9f24e] transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Latest APK</span>
              </a>
              <a
                href={apkReleaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-3 rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] bg-white dark:bg-[#141715] text-xs font-semibold hover:border-[#B9FF62] transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open apk-latest Release</span>
              </a>
              <a
                href={actionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="sm:col-span-2 inline-flex items-center justify-center gap-2 min-h-[40px] px-3 rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] text-xs font-medium text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EDF1EC] dark:hover:bg-[#1A201B] transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Run / View GitHub Actions APK Builder</span>
              </a>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/settings#github-sync"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-xs font-bold hover:bg-[#a9f24e] transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Connect GitHub in Settings</span>
              </Link>
              <SecondaryButton type="button" onClick={onClose} className="min-h-[40px] text-xs">
                Close
              </SecondaryButton>
            </div>
          )}
        </div>

        {/* 3. Fast Workflow Shortcuts */}
        <div className="rounded-2xl border border-[#EAEEE9] dark:border-[#222823] p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#3F4A41] dark:text-[#C5CFC7]">
            <Keyboard className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Quick Shortcuts (Any Screen)</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px] text-[#58635A] dark:text-[#9AA39C]">
            <div className="flex items-center gap-1.5">
              <Mic className="w-3 h-3 shrink-0" />
              <span><kbd className="font-mono font-semibold text-[#101411] dark:text-[#F4F6F4]">Alt+V</kbd> Voice log</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Timer className="w-3 h-3 shrink-0" />
              <span><kbd className="font-mono font-semibold text-[#101411] dark:text-[#F4F6F4]">Alt+T</kbd> Start/Pause timer</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Download className="w-3 h-3 shrink-0" />
              <span><kbd className="font-mono font-semibold text-[#101411] dark:text-[#F4F6F4]">Alt+L</kbd> Quick add log</span>
            </div>
            <div className="flex items-center gap-1.5">
              <PictureInPicture2 className="w-3 h-3 shrink-0" />
              <span>PiP pop-out on timer dock</span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
