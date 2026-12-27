import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';

declare const __CAREEROS_COMMIT_SHA__: string;
declare const __CAREEROS_BUILD_TIME__: string;
declare const __CAREEROS_GITHUB_REPO__: string;
declare const __CAREEROS_OTA_MANIFEST_URL__: string;

const CUSTOM_MANIFEST_URL_KEY = 'careeros_ota_manifest_url';
const LAST_CHECK_KEY = 'careeros_ota_last_check_ms';
const LAST_ERROR_KEY = 'careeros_ota_last_error';
const AUTO_APPLY_KEY = 'careeros_ota_auto_apply';
export const CURRENT_NATIVE_VERSION = 1;

export interface LiveUpdateManifest {
  version: string;
  commitSha: string;
  shortSha?: string;
  commitMessage?: string;
  builtAt?: string;
  bundleUrl: string;
  sha256: string;
  sizeBytes?: number;
  minNativeVersion?: number;
}

export interface LiveBundleInfo {
  platform: 'android' | 'ios' | 'web';
  isNative: boolean;
  source: 'builtin' | 'ota' | 'web';
  version: string;
  commitSha: string;
  shortSha: string;
  builtAt: string;
  nativeVersion: number;
  activePath: string;
  pendingRestart?: boolean;
}

export interface LiveUpdateCheckResult {
  hasUpdate: boolean;
  reason?: string;
  current: LiveBundleInfo;
  latest?: LiveUpdateManifest;
  manifestUrl: string;
}

export interface LiveUpdateApplyResult {
  applied: boolean;
  reloading: boolean;
  version: string;
  commitSha: string;
  shortSha: string;
  error?: string;
}

interface CareerOSLiveUpdatePlugin {
  getCurrentBundle(): Promise<{
    source: string;
    version: string;
    commitSha: string;
    builtAt: string;
    nativeVersion: number;
    activePath: string;
    pendingRestart: boolean;
  }>;
  downloadAndApply(options: {
    bundleUrl: string;
    sha256: string;
    version: string;
    commitSha: string;
    builtAt: string;
    commitMessage: string;
    reloadNow: boolean;
  }): Promise<{
    applied: boolean;
    reloading: boolean;
    version: string;
    commitSha: string;
    activePath: string;
  }>;
  applyPending(): Promise<{ applied: boolean }>;
  resetToBuiltin(): Promise<{ reset: boolean }>;
  markBundleHealthy(): Promise<{ ok: boolean }>;
}

const CareerOSLiveUpdate = registerPlugin<CareerOSLiveUpdatePlugin>('CareerOSLiveUpdate');

function getCompileTimeSha(): string {
  try {
    return typeof __CAREEROS_COMMIT_SHA__ === 'string' ? __CAREEROS_COMMIT_SHA__.trim() : '';
  } catch {
    return '';
  }
}

function getCompileTimeBuiltAt(): string {
  try {
    return typeof __CAREEROS_BUILD_TIME__ === 'string' ? __CAREEROS_BUILD_TIME__.trim() : '';
  } catch {
    return '';
  }
}

function getCompileTimeRepo(): string {
  try {
    return typeof __CAREEROS_GITHUB_REPO__ === 'string' ? __CAREEROS_GITHUB_REPO__.trim() : '';
  } catch {
    return '';
  }
}

function getCompileTimeManifestUrl(): string {
  try {
    return typeof __CAREEROS_OTA_MANIFEST_URL__ === 'string' ? __CAREEROS_OTA_MANIFEST_URL__.trim() : '';
  } catch {
    return '';
  }
}

export function isNativeLiveUpdateSupported(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function shortCommit(sha?: string | null): string {
  if (!sha) return 'local';
  return sha.trim().slice(0, 7) || 'local';
}

export function buildGithubOtaManifestUrl(repoSlug?: string | null): string {
  const cleaned = (repoSlug || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  if (!cleaned || !cleaned.includes('/')) return '';
  return `https://github.com/${cleaned}/releases/download/ota-latest/live-update.json`;
}

export function getSavedCustomManifestUrl(): string {
  try {
    return localStorage.getItem(CUSTOM_MANIFEST_URL_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setSavedCustomManifestUrl(url: string): void {
  try {
    const trimmed = url.trim();
    if (!trimmed) {
      localStorage.removeItem(CUSTOM_MANIFEST_URL_KEY);
    } else {
      localStorage.setItem(CUSTOM_MANIFEST_URL_KEY, trimmed);
    }
  } catch {
    // ignore storage errors
  }
}

export function getLastOtaCheckError(): string {
  try {
    return localStorage.getItem(LAST_ERROR_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setLastOtaCheckError(message: string): void {
  try {
    const trimmed = message.trim();
    if (!trimmed) {
      localStorage.removeItem(LAST_ERROR_KEY);
    } else {
      localStorage.setItem(LAST_ERROR_KEY, trimmed);
    }
  } catch {
    // ignore storage errors
  }
}

export function getAutoApplyOta(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_APPLY_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setAutoApplyOta(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_APPLY_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function resolveOtaManifestUrl(fallbackRepoSlug?: string | null): string {
  const saved = getSavedCustomManifestUrl();
  if (saved) return saved;
  const envUrl = getCompileTimeManifestUrl();
  if (envUrl) return envUrl;
  const compiledRepoUrl = buildGithubOtaManifestUrl(getCompileTimeRepo());
  if (compiledRepoUrl) return compiledRepoUrl;
  return buildGithubOtaManifestUrl(fallbackRepoSlug);
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function getCurrentBundleInfo(): Promise<LiveBundleInfo> {
  const builtSha = getCompileTimeSha();
  const builtAt = getCompileTimeBuiltAt();

  if (!isNativeLiveUpdateSupported()) {
    return {
      platform: 'web',
      isNative: false,
      source: 'web',
      version: 'web-live',
      commitSha: builtSha,
      shortSha: shortCommit(builtSha),
      builtAt,
      nativeVersion: CURRENT_NATIVE_VERSION,
      activePath: '',
    };
  }

  try {
    const info = await CareerOSLiveUpdate.getCurrentBundle();
    const sha = info.commitSha || builtSha;
    const isOta = info.source === 'ota';
    return {
      platform: 'android',
      isNative: true,
      source: isOta ? 'ota' : 'builtin',
      version: info.version || (isOta ? 'ota' : 'builtin'),
      commitSha: sha,
      shortSha: shortCommit(sha),
      builtAt: info.builtAt || builtAt,
      nativeVersion: info.nativeVersion || CURRENT_NATIVE_VERSION,
      activePath: info.activePath || '',
      pendingRestart: Boolean(info.pendingRestart),
    };
  } catch {
    return {
      platform: 'android',
      isNative: true,
      source: 'builtin',
      version: 'builtin',
      commitSha: builtSha,
      shortSha: shortCommit(builtSha),
      builtAt,
      nativeVersion: CURRENT_NATIVE_VERSION,
      activePath: '',
    };
  }
}

export async function markLiveBundleHealthy(): Promise<void> {
  if (!isNativeLiveUpdateSupported()) return;
  try {
    await CareerOSLiveUpdate.markBundleHealthy();
  } catch {
    // older APK without live-update plugin — safely ignore
  }
}

export async function checkForLiveUpdate(options?: {
  manifestUrl?: string;
  repoSlug?: string;
  respectThrottle?: boolean;
}): Promise<LiveUpdateCheckResult> {
  const current = await getCurrentBundleInfo();
  const manifestUrl = (options?.manifestUrl?.trim() || resolveOtaManifestUrl(options?.repoSlug)).trim();

  if (!manifestUrl || !isSafeHttpsUrl(manifestUrl)) {
    return {
      hasUpdate: false,
      reason: 'Set a GitHub repository or HTTPS OTA manifest URL first.',
      current,
      manifestUrl,
    };
  }

  if (options?.respectThrottle) {
    try {
      const lastMs = Number(localStorage.getItem(LAST_CHECK_KEY) || '0');
      if (Number.isFinite(lastMs) && Date.now() - lastMs < 2 * 60 * 1000) {
        return {
          hasUpdate: false,
          reason: 'Recently checked.',
          current,
          manifestUrl,
        };
      }
    } catch {
      // ignore storage failure
    }
  }

  const separator = manifestUrl.includes('?') ? '&' : '?';
  const bustedUrl = `${manifestUrl}${separator}_t=${Date.now()}`;

  let raw: Partial<LiveUpdateManifest>;
  try {
    if (isNativeLiveUpdateSupported()) {
      const resp = await CapacitorHttp.get({
        url: bustedUrl,
        headers: {
          Accept: 'application/json',
          'Cache-Control': 'no-cache',
        },
        connectTimeout: 12000,
        readTimeout: 12000,
      });
      if (resp.status < 200 || resp.status >= 300) {
        throw new Error(
          resp.status === 404
            ? 'No live update release found yet (push to main to publish ota-latest, or check if repo is private).'
            : `Could not reach update manifest (HTTP ${resp.status}).`,
        );
      }
      if (typeof resp.data === 'string') {
        raw = JSON.parse(resp.data) as Partial<LiveUpdateManifest>;
      } else if (resp.data && typeof resp.data === 'object') {
        raw = resp.data as Partial<LiveUpdateManifest>;
      } else {
        throw new Error('Update manifest returned an unexpected response.');
      }
    } else {
      const resp = await fetch(bustedUrl, {
        method: 'GET',
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
      });
      if (!resp.ok) {
        throw new Error(
          resp.status === 404
            ? 'No live update release found yet (push to main to publish ota-latest, or check if repo is private).'
            : `Could not reach update manifest (HTTP ${resp.status}).`,
        );
      }
      raw = (await resp.json()) as Partial<LiveUpdateManifest>;
    }

    if (!raw.commitSha || !raw.bundleUrl || !raw.sha256) {
      throw new Error('Update manifest is missing required fields (commitSha, bundleUrl, sha256).');
    }
    if (!isSafeHttpsUrl(raw.bundleUrl)) {
      throw new Error('Update bundle URL must use HTTPS.');
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to check for updates.';
    setLastOtaCheckError(message);
    throw err instanceof Error ? err : new Error(message);
  }

  setLastOtaCheckError('');
  try {
    localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
  } catch {
    // ignore storage failure
  }

  const latest: LiveUpdateManifest = {
    version: String(raw.version || raw.commitSha.slice(0, 7)),
    commitSha: String(raw.commitSha).trim(),
    shortSha: String(raw.shortSha || raw.commitSha.slice(0, 7)).trim(),
    commitMessage: raw.commitMessage ? String(raw.commitMessage).trim() : '',
    builtAt: raw.builtAt ? String(raw.builtAt).trim() : '',
    bundleUrl: String(raw.bundleUrl).trim(),
    sha256: String(raw.sha256).trim().toLowerCase(),
    sizeBytes: typeof raw.sizeBytes === 'number' ? raw.sizeBytes : undefined,
    minNativeVersion: typeof raw.minNativeVersion === 'number' ? raw.minNativeVersion : 1,
  };

  if ((latest.minNativeVersion || 1) > current.nativeVersion) {
    return {
      hasUpdate: false,
      reason: `This update requires a newer APK native shell (v${latest.minNativeVersion}). Install the latest APK once from GitHub Releases.`,
      current,
      latest,
      manifestUrl,
    };
  }

  const sameCommit =
    Boolean(current.commitSha) &&
    current.commitSha.toLowerCase() === latest.commitSha.toLowerCase();

  return {
    hasUpdate: !sameCommit,
    reason: sameCommit ? 'You are already running the latest GitHub build.' : undefined,
    current,
    latest,
    manifestUrl,
  };
}

export async function downloadAndApplyLiveUpdate(
  manifest: LiveUpdateManifest,
  reloadNow = true,
): Promise<LiveUpdateApplyResult> {
  if (!isNativeLiveUpdateSupported()) {
    // On web/PWA, reload pulls the latest deployment from hosting automatically
    if (reloadNow) {
      window.location.reload();
    }
    return {
      applied: true,
      reloading: reloadNow,
      version: manifest.version,
      commitSha: manifest.commitSha,
      shortSha: shortCommit(manifest.commitSha),
    };
  }

  const res = await CareerOSLiveUpdate.downloadAndApply({
    bundleUrl: manifest.bundleUrl,
    sha256: manifest.sha256,
    version: manifest.version,
    commitSha: manifest.commitSha,
    builtAt: manifest.builtAt || new Date().toISOString(),
    commitMessage: manifest.commitMessage || '',
    reloadNow,
  });

  return {
    applied: Boolean(res?.applied),
    reloading: Boolean(res?.reloading),
    version: res?.version || manifest.version,
    commitSha: res?.commitSha || manifest.commitSha,
    shortSha: shortCommit(res?.commitSha || manifest.commitSha),
  };
}

export async function applyPendingLiveUpdate(): Promise<boolean> {
  if (!isNativeLiveUpdateSupported()) return false;
  try {
    const res = await CareerOSLiveUpdate.applyPending();
    return Boolean(res?.applied);
  } catch {
    return false;
  }
}

export async function resetToBuiltinBundle(): Promise<boolean> {
  if (!isNativeLiveUpdateSupported()) return false;
  try {
    const res = await CareerOSLiveUpdate.resetToBuiltin();
    return Boolean(res?.reset);
  } catch {
    return false;
  }
}
