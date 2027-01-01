import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  KeyRound,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Webhook,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { fetchWithOfflineCache } from '../lib/syncEngine.ts';
import {
  checkForLiveUpdate,
  downloadAndApplyLiveUpdate,
  getAutoApplyOta,
  getCurrentBundleInfo,
  getLastOtaCheckError,
  getSavedCustomManifestUrl,
  isNativeLiveUpdateSupported,
  resetToBuiltinBundle,
  resolveOtaManifestUrl,
  setAutoApplyOta,
  setSavedCustomManifestUrl,
  type LiveBundleInfo,
  type LiveUpdateManifest,
} from '../lib/liveUpdate.ts';
import {
  formatBuildTimestamp,
  safeGithubExternalUrl,
  type GithubSyncStatusResponse,
} from '../types/githubSync.ts';
import {
  ErrorBanner,
  Field,
  PrimaryButton,
  SecondaryButton,
  SurfaceCard,
  inputClass,
} from './ui/Primitives.tsx';

export function GitHubSyncSettingsCard() {
  const { user } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();

  const [statusData, setStatusData] = useState<GithubSyncStatusResponse | null>(null);
  const [repository, setRepository] = useState('');
  const [branch, setBranch] = useState('main');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [pollIntervalMinutes, setPollIntervalMinutes] = useState(5);
  const [accessToken, setAccessToken] = useState('');
  const [clearAccessToken, setClearAccessToken] = useState(false);

  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testingHook, setTestingHook] = useState(false);
  const [generatingSecret, setGeneratingSecret] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Live OTA APK Update state (zero-reinstall updates from GitHub)
  const [bundleInfo, setBundleInfo] = useState<LiveBundleInfo | null>(null);
  const [manifestUrlInput, setManifestUrlInput] = useState(() => getSavedCustomManifestUrl());
  const [checkingOta, setCheckingOta] = useState(false);
  const [applyingOta, setApplyingOta] = useState(false);
  const [resettingOta, setResettingOta] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<LiveUpdateManifest | null>(null);
  const [otaMessage, setOtaMessage] = useState('');
  const [lastOtaError, setLastOtaError] = useState(() => getLastOtaCheckError());
  const [autoApplyOta, setAutoApplyOtaState] = useState(() => getAutoApplyOta());

  const applyResponse = useCallback((data: GithubSyncStatusResponse) => {
    setStatusData(data);
    const repoSlug =
      data.config.repoOwner && data.config.repoName
        ? `${data.config.repoOwner}/${data.config.repoName}`
        : '';
    setRepository(repoSlug);
    setBranch(data.config.branch || 'main');
    setAutoSyncEnabled(data.config.autoSyncEnabled);
    setPollIntervalMinutes(data.config.pollIntervalMinutes || 5);
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetchWithOfflineCache<GithubSyncStatusResponse>(
        userId,
        'github-sync-status',
        '/api/v1/github-sync/status',
      );
      if (res.data?.config) {
        applyResponse(res.data);
      }
      setError('');
    } catch {
      // Leave clean empty state if offline with no cache
    }
  }, [applyResponse, userId]);

  useEffect(() => {
    loadStatus();
    getCurrentBundleInfo().then(setBundleInfo).catch(() => {});
    setLastOtaError(getLastOtaCheckError());
  }, [loadStatus]);

  const effectiveManifestUrl =
    manifestUrlInput.trim() || resolveOtaManifestUrl(repository.trim() || statusData?.suggestedRepository);

  const handleCheckOtaUpdate = async () => {
    setCheckingOta(true);
    setOtaMessage('');
    setAvailableUpdate(null);
    try {
      setSavedCustomManifestUrl(manifestUrlInput.trim());
      const res = await checkForLiveUpdate({
        manifestUrl: manifestUrlInput.trim() || undefined,
        repoSlug: repository.trim() || statusData?.suggestedRepository,
      });
      setBundleInfo(res.current);
      setLastOtaError('');
      if (res.hasUpdate && res.latest) {
        setAvailableUpdate(res.latest);
        setOtaMessage(
          `New build ${res.latest.shortSha || res.latest.version} ready${res.latest.commitMessage ? `: ${res.latest.commitMessage}` : ''}`,
        );
        toast.info(`Update ${res.latest.shortSha || res.latest.version} available`);
      } else {
        setOtaMessage(res.reason || 'Already up to date.');
        toast.success(res.reason || 'Already on the latest GitHub build');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to check for updates.';
      setOtaMessage(msg);
      setLastOtaError(msg);
      toast.error(msg);
    } finally {
      setCheckingOta(false);
    }
  };

  const handleInstallOtaUpdate = async () => {
    if (!availableUpdate) return;
    setApplyingOta(true);
    try {
      await downloadAndApplyLiveUpdate(availableUpdate, true);
      toast.success(`Installed ${availableUpdate.shortSha || availableUpdate.version} — reloading app…`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not install update.';
      setOtaMessage(msg);
      toast.error(msg);
    } finally {
      setApplyingOta(false);
    }
  };

  const handleResetOta = async () => {
    setResettingOta(true);
    try {
      await resetToBuiltinBundle();
      toast.success('Reverted to built-in APK bundle — reloading…');
    } catch {
      toast.error('Could not reset to built-in bundle.');
    } finally {
      setResettingOta(false);
    }
  };

  const webhookUrl = statusData?.config.webhookToken
    ? `${window.location.origin}/api/v1/webhooks/github/${statusData.config.webhookToken}`
    : '';

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error('Copy failed — please select and copy manually.');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/v1/github-sync/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repository: repository.trim(),
          branch: branch.trim() || 'main',
          autoSyncEnabled,
          pollIntervalMinutes,
          accessToken: accessToken.trim() || undefined,
          clearAccessToken,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not save GitHub sync settings.');
      }
      applyResponse(body as GithubSyncStatusResponse);
      setAccessToken('');
      setClearAccessToken(false);
      window.dispatchEvent(new CustomEvent('careeros-github-sync-updated'));
      if (body.config?.lastError) {
        toast.info(`Saved settings, but GitHub reported: ${body.config.lastError}`);
      } else {
        toast.success('GitHub sync settings saved and refreshed');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setError('');
    try {
      const res = await authFetch('/api/v1/github-sync/sync', { method: 'POST' });
      const body = (await res.json().catch(() => ({}))) as GithubSyncStatusResponse & { error?: string };
      if (!res.ok) {
        throw new Error(body.error || 'Could not sync from GitHub.');
      }
      applyResponse(body);
      window.dispatchEvent(new CustomEvent('careeros-github-sync-updated'));
      if (body.syncWarning || body.config?.lastError) {
        toast.info(body.syncWarning || body.config.lastError);
      } else {
        toast.success('Latest commits & build logs synced');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSyncing(false);
    }
  };

  const handleGenerateSecret = async () => {
    setGeneratingSecret(true);
    setError('');
    try {
      const res = await authFetch('/api/v1/github-sync/webhook-secret', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Failed to generate webhook secret.');
      }
      setRevealedSecret(body.webhookSecret);
      await loadStatus();
      toast.success('New webhook secret generated — copy it into GitHub now');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not generate secret.';
      setError(msg);
      toast.error(msg);
    } finally {
      setGeneratingSecret(false);
    }
  };

  const handleTestWebhook = async () => {
    setTestingHook(true);
    setError('');
    try {
      const res = await authFetch('/api/v1/github-sync/test-webhook', { method: 'POST' });
      const body = (await res.json().catch(() => ({}))) as GithubSyncStatusResponse & {
        signatureVerified?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(body.error || 'Webhook test failed.');
      }
      applyResponse(body);
      window.dispatchEvent(new CustomEvent('careeros-github-sync-updated'));
      toast.success(
        body.signatureVerified
          ? 'Signed webhook test succeeded (HMAC-SHA256 verified)'
          : 'Webhook test event logged to Dashboard',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Webhook test failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setTestingHook(false);
    }
  };

  const cfg = statusData?.config;
  const safeCommitUrl = safeGithubExternalUrl(cfg?.lastCommitUrl);
  const safeBuildUrl = safeGithubExternalUrl(cfg?.lastBuildUrl);

  return (
    <SurfaceCard className="p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>GitHub Auto-Sync &amp; Webhook Status</span>
          </h2>
          <p className="mt-1 text-xs text-[#647066] dark:text-[#8E9890]">
            Connect your CareerOS GitHub repo to track commits and GitHub Actions APK build logs live on the Dashboard.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SecondaryButton
            type="button"
            className="min-h-[40px] text-xs"
            onClick={handleSyncNow}
            disabled={syncing || !cfg?.repoOwner || !cfg?.repoName}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing…' : 'Sync Now'}</span>
          </SecondaryButton>
        </div>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      <form onSubmit={handleSaveConfig} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="sm:col-span-2">
            <Field label="GitHub Repository (owner/repo or URL)">
              <input
                className={inputClass}
                value={repository}
                onChange={(e) => setRepository(e.target.value)}
                placeholder="username/careeros"
              />
            </Field>
            {statusData?.suggestedRepository && !repository && (
              <button
                type="button"
                onClick={() => setRepository(statusData.suggestedRepository)}
                className="mt-1.5 text-xs font-medium text-[#3E6E00] dark:text-[#B9FF62] hover:underline cursor-pointer"
              >
                Use profile link: {statusData.suggestedRepository}
              </button>
            )}
          </div>

          <Field label="Branch">
            <input
              className={inputClass}
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="main"
            />
          </Field>

          <Field label="Auto-Sync Interval">
            <select
              className={`${inputClass} tabular-nums text-sm`}
              value={autoSyncEnabled ? String(pollIntervalMinutes) : 'off'}
              onChange={(e) => {
                if (e.target.value === 'off') {
                  setAutoSyncEnabled(false);
                } else {
                  setAutoSyncEnabled(true);
                  setPollIntervalMinutes(Number(e.target.value) || 5);
                }
              }}
            >
              <option value="off">Manual / Webhook only</option>
              <option value="2">Every 2 min</option>
              <option value="5">Every 5 min</option>
              <option value="15">Every 15 min</option>
              <option value="30">Every 30 min</option>
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
          <Field label="Private Repo Access Token (optional, encrypted at rest)">
            <input
              type="password"
              className={inputClass}
              value={accessToken}
              onChange={(e) => {
                setAccessToken(e.target.value);
                setClearAccessToken(false);
              }}
              placeholder={
                cfg?.hasAccessToken
                  ? 'Saved encrypted token (enter new to replace)'
                  : 'ghp_... (only needed for private repos)'
              }
              autoComplete="off"
            />
          </Field>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
            {cfg?.hasAccessToken && (
              <SecondaryButton
                type="button"
                className="min-h-[42px] text-xs"
                onClick={() => {
                  setAccessToken('');
                  setClearAccessToken((v) => !v);
                }}
              >
                <span>{clearAccessToken ? 'Keep Saved Token' : 'Clear Saved Token'}</span>
              </SecondaryButton>
            )}
            <PrimaryButton type="submit" disabled={saving} className="min-h-[42px]">
              {saving ? 'Saving & Syncing…' : 'Save & Sync Repo'}
            </PrimaryButton>
          </div>
        </div>
      </form>

      {/* Incoming GitHub Webhook Receiver */}
      <div className="pt-4 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Webhook className="w-4 h-4 text-[#FF7A3D]" />
            <span>GitHub Webhook Endpoint (Push &amp; Workflow Events)</span>
          </div>
          <span className="text-xs font-medium text-[#58635A] dark:text-[#9AA39C]">
            {cfg?.hasWebhookSecret ? 'HMAC-SHA256 Secret Active' : 'Generate a secret to sign GitHub hooks'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            readOnly
            value={webhookUrl || 'Loading webhook endpoint…'}
            aria-label="GitHub Webhook URL"
            className={`${inputClass} font-mono text-xs flex-1`}
          />
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <SecondaryButton
              type="button"
              className="min-h-[42px] text-xs"
              disabled={!webhookUrl}
              onClick={() => copyText(webhookUrl, 'Webhook URL')}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy URL</span>
            </SecondaryButton>
            <SecondaryButton
              type="button"
              className="min-h-[42px] text-xs"
              disabled={generatingSecret}
              onClick={handleGenerateSecret}
            >
              <KeyRound className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>{cfg?.hasWebhookSecret ? 'Rotate Secret' : 'Generate Secret'}</span>
            </SecondaryButton>
            <SecondaryButton
              type="button"
              className="min-h-[42px] text-xs"
              disabled={testingHook}
              onClick={handleTestWebhook}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>{testingHook ? 'Testing…' : 'Test Webhook'}</span>
            </SecondaryButton>
          </div>
        </div>

        {revealedSecret && (
          <div className="rounded-xl bg-[#B9FF62]/14 border border-[#B9FF62]/45 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="space-y-1 min-w-0">
              <div className="font-semibold text-[#2F5700] dark:text-[#B9FF62]">
                Copy this Webhook Secret into GitHub (shown once):
              </div>
              <div className="font-mono break-all text-[#101411] dark:text-[#F4F6F4]">
                {revealedSecret}
              </div>
            </div>
            <SecondaryButton
              type="button"
              className="min-h-[38px] text-xs shrink-0"
              onClick={() => copyText(revealedSecret, 'Webhook Secret')}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Secret</span>
            </SecondaryButton>
          </div>
        )}

        <p className="text-xs text-[#647066] dark:text-[#8E9890]">
          In GitHub → <strong>Repo Settings → Webhooks → Add webhook</strong>, choose Content type{' '}
          <code className="font-mono">application/json</code>, paste the URL &amp; Secret above, and select{' '}
          <strong>Pushes</strong> + <strong>Workflow runs</strong>.
        </p>
      </div>

      {/* Live Status Snapshot */}
      {cfg && (cfg.lastCommitSha || cfg.lastSyncedAt || cfg.lastError) && (
        <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-4 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-[#101411] dark:text-[#F4F6F4]">
              <GitCommitHorizontal className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>
                Latest Commit:{' '}
                {cfg.lastCommitSha ? cfg.lastCommitSha.slice(0, 7) : 'None yet'}
              </span>
              {cfg.lastCommitMessage && (
                <span className="font-normal text-[#58635A] dark:text-[#9AA39C] truncate max-w-md">
                  — {cfg.lastCommitMessage}
                </span>
              )}
            </div>
            <span className="text-[#647066] dark:text-[#8E9890] tabular-nums">
              Synced {formatBuildTimestamp(cfg.lastSyncedAt)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              {cfg.lastBuildStatus === 'failure' ? (
                <XCircle className="w-3.5 h-3.5 text-[#C24A10] dark:text-[#FF7A3D]" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
              )}
              <span>
                Latest Build: <strong>{cfg.lastBuildName || 'Not run yet'}</strong>{' '}
                {cfg.lastBuildStatus ? `(${cfg.lastBuildStatus})` : ''}
              </span>
            </div>
            <div className="flex items-center gap-3">
              {safeCommitUrl && (
                <a
                  href={safeCommitUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#3E6E00] dark:text-[#B9FF62] font-semibold hover:underline"
                >
                  <span>Commit</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {safeBuildUrl && (
                <a
                  href={safeBuildUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#3E6E00] dark:text-[#B9FF62] font-semibold hover:underline"
                >
                  <span>Actions Log</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          {cfg.lastError && (
            <div className="text-[#C24A10] dark:text-[#FF9D70] font-medium pt-1">
              Note: {cfg.lastError}
            </div>
          )}
        </div>
      )}

      {/* Live OTA App Updates (No APK Reinstall Required) */}
      <div className="pt-4 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Live APK Updates (No Reinstall)</span>
          </div>
          {bundleInfo && (
            <span className="text-xs font-mono text-[#58635A] dark:text-[#9AA39C] tabular-nums">
              {bundleInfo.source === 'ota'
                ? `Live OTA · ${bundleInfo.shortSha}`
                : bundleInfo.source === 'builtin'
                  ? `Built-in APK · ${bundleInfo.shortSha}`
                  : `Web · ${bundleInfo.shortSha}`}
            </span>
          )}
        </div>

        <p className="text-xs text-[#647066] dark:text-[#8E9890] leading-relaxed">
          Every push to <code className="font-mono">main</code> publishes a verified web bundle to your repo&apos;s{' '}
          <code className="font-mono">ota-latest</code> GitHub Release. Installed APKs automatically download and apply it
          in-app without reinstalling. (Changes to native Android Java/permissions still need a one-time APK install.)
        </p>

        <Field label="OTA Manifest URL (optional — auto-filled from your GitHub repo)">
          <input
            type="url"
            className={`${inputClass} font-mono text-xs`}
            value={manifestUrlInput}
            onChange={(e) => setManifestUrlInput(e.target.value)}
            placeholder={
              effectiveManifestUrl ||
              'https://github.com/owner/repo/releases/download/ota-latest/live-update.json'
            }
          />
        </Field>

        <label className="flex items-start gap-2.5 text-xs text-[#3F4A41] dark:text-[#C5CFC7] cursor-pointer">
          <input
            type="checkbox"
            checked={autoApplyOta}
            onChange={(e) => {
              setAutoApplyOtaState(e.target.checked);
              setAutoApplyOta(e.target.checked);
              toast.info(
                e.target.checked
                  ? 'APKs will automatically download & stage new updates'
                  : 'Manual update approval enabled',
              );
            }}
            className="mt-0.5 rounded accent-[#63B000]"
          />
          <span>
            Automatically download &amp; stage updates on launch, resume, reconnect, and every 15m (applied in-app with no APK reinstall).
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <SecondaryButton
            type="button"
            className="min-h-[42px] text-xs"
            disabled={checkingOta || applyingOta}
            onClick={handleCheckOtaUpdate}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingOta ? 'animate-spin' : ''}`} />
            <span>{checkingOta ? 'Checking…' : 'Check for Update'}</span>
          </SecondaryButton>

          {availableUpdate && (
            <PrimaryButton
              type="button"
              className="min-h-[42px] text-xs"
              disabled={applyingOta}
              onClick={handleInstallOtaUpdate}
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {applyingOta
                  ? 'Downloading…'
                  : `Install ${availableUpdate.shortSha || availableUpdate.version} & Reload`}
              </span>
            </PrimaryButton>
          )}

          {isNativeLiveUpdateSupported() && bundleInfo?.source === 'ota' && (
            <SecondaryButton
              type="button"
              className="min-h-[42px] text-xs"
              disabled={resettingOta}
              onClick={handleResetOta}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resettingOta ? 'Resetting…' : 'Reset to Built-in'}</span>
            </SecondaryButton>
          )}

          {(repository.trim() || statusData?.suggestedRepository) && (() => {
            const cleaned = (repository.trim() || statusData?.suggestedRepository || '')
              .replace(/^https?:\/\/github\.com\//i, '')
              .replace(/\.git$/i, '')
              .replace(/^\/+|\/+$/g, '');
            const parts = cleaned.split('/');
            if (parts.length < 2) return null;
            const slug = `${parts[0]}/${parts[1]}`;
            const apkUrl = safeGithubExternalUrl(`https://github.com/${slug}/releases/tag/apk-latest`);
            const actionsUrl = safeGithubExternalUrl(`https://github.com/${slug}/actions/workflows/build-apk.yml`);
            if (!apkUrl || !actionsUrl) return null;
            return (
              <>
                <a
                  href={apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-xs font-bold hover:bg-[#a9f24e] transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download APK (apk-latest)</span>
                </a>
                <a
                  href={actionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] text-xs font-semibold hover:border-[#B9FF62] transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Build APK on GitHub</span>
                </a>
              </>
            );
          })()}
        </div>

        {otaMessage && (
          <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3.5 py-2.5 text-xs text-[#3F4A41] dark:text-[#C5CFC7]">
            {otaMessage}
          </div>
        )}
        {lastOtaError && lastOtaError !== otaMessage && (
          <div className="rounded-xl bg-[#FFF4EE] dark:bg-[#231510] border border-[#F5C7B0] dark:border-[#5C2C18] px-3.5 py-2.5 text-xs text-[#A63D0E] dark:text-[#FF9D70]">
            Last update check error: {lastOtaError}
          </div>
        )}
      </div>
    </SurfaceCard>
  );
}
