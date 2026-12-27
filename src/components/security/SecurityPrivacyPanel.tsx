import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { getOrCreateDeviceSessionKey } from '../../lib/securityClient.ts';
import { getLocalIsoDate } from '../../lib/dateUtils.ts';
import {
  ConfirmModal,
  DangerButton,
  ErrorBanner,
  Field,
  PrimaryButton,
  SecondaryButton,
  SurfaceCard,
  formatShortDate,
  inputClass,
} from '../ui/Primitives.tsx';

interface SessionRow {
  id: string;
  deviceLabel: string;
  browserOrOs: string;
  ipMasked: string;
  isRevoked: boolean;
  isExpired: boolean;
  isCurrent: boolean;
  lastActiveAt: string;
  expiresAt: string;
  createdAt: string;
}

interface SecurityOverview {
  settings: {
    idleTimeoutMinutes: number;
    twoFactorEnabled: boolean;
    requireMfaForSensitive: boolean;
    remainingRecoveryCodes: number;
    last2faVerifiedAt: string | null;
  };
  sessions: SessionRow[];
  authProvider: string;
  emailVerified: boolean;
  encryptionKeyConfigured: boolean;
}

export function SecurityPrivacyPanel() {
  const { signOut } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<SecurityOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [timeoutMins, setTimeoutMins] = useState('60');

  // 2FA setup flow state
  const [setupSecret, setSetupSecret] = useState('');
  const [setupUri, setSetupUri] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Encrypted backup state
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [exportingEnc, setExportingEnc] = useState(false);

  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sessionKey = getOrCreateDeviceSessionKey();
      await authFetch('/api/v1/security/sessions/heartbeat', {
        method: 'POST',
        body: JSON.stringify({ sessionKey }),
      }).catch(() => {});

      const res = await authFetch('/api/v1/security/overview', {
        headers: { 'X-CareerOS-Session': sessionKey },
      });
      if (!res.ok) {
        setError(`Could not load security settings (HTTP ${res.status}).`);
        return;
      }
      const raw = (await res.json()) as Partial<SecurityOverview>;
      const normalized: SecurityOverview = {
        settings: {
          idleTimeoutMinutes: raw.settings?.idleTimeoutMinutes ?? 60,
          twoFactorEnabled: Boolean(raw.settings?.twoFactorEnabled),
          requireMfaForSensitive: Boolean(raw.settings?.requireMfaForSensitive),
          remainingRecoveryCodes: raw.settings?.remainingRecoveryCodes ?? 0,
          last2faVerifiedAt: raw.settings?.last2faVerifiedAt ?? null,
        },
        sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
        authProvider: raw.authProvider || 'password',
        emailVerified: Boolean(raw.emailVerified),
        encryptionKeyConfigured: Boolean(raw.encryptionKeyConfigured),
      };
      setData(normalized);
      setTimeoutMins(String(normalized.settings.idleTimeoutMinutes));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load security overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveTimeout = async () => {
    const mins = Math.max(5, Math.min(1440, Number(timeoutMins) || 60));
    const res = await authFetch('/api/v1/security/settings', {
      method: 'PATCH',
      body: JSON.stringify({ idleTimeoutMinutes: mins }),
    });
    if (res.ok) {
      toast.success(`Auto-expiry updated to ${mins} minutes`);
      await load();
    } else {
      toast.error('Could not update session timeout');
    }
  };

  const startTwoFactorSetup = async () => {
    const res = await authFetch('/api/v1/security/2fa/setup', { method: 'POST' });
    if (!res.ok) {
      toast.error('Could not start 2FA setup');
      return;
    }
    const json = await res.json();
    setSetupSecret(json.secret);
    setSetupUri(json.otpauthUri);
    setRecoveryCodes(null);
    setTotpCode('');
  };

  const verifyEnable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/v1/security/2fa/verify-enable', {
      method: 'POST',
      body: JSON.stringify({ code: totpCode.trim() }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || 'Invalid 6-digit code');
      return;
    }
    setRecoveryCodes(json.recoveryCodes || []);
    setSetupSecret('');
    setSetupUri('');
    setTotpCode('');
    toast.success('Two-factor authentication enabled');
    await load();
  };

  const disable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/v1/security/2fa/disable', {
      method: 'POST',
      body: JSON.stringify({ code: disableCode.trim() }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || 'Invalid code');
      return;
    }
    setDisableCode('');
    setRecoveryCodes(null);
    toast.success('Two-factor authentication disabled');
    await load();
  };

  const revokeSession = async (id: string) => {
    const res = await authFetch(`/api/v1/security/sessions/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('Device session revoked');
      await load();
    } else {
      toast.error('Could not revoke session');
    }
  };

  const revokeAllSessions = async () => {
    const res = await authFetch('/api/v1/security/sessions/revoke-all', { method: 'POST' });
    if (res.ok) {
      toast.success('Signed out from all devices');
      setConfirmRevokeAll(false);
      await signOut();
    } else {
      toast.error('Could not sign out all devices');
    }
  };

  const exportEncryptedBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (backupPassphrase.length < 10) {
      toast.error('Use a passphrase of at least 10 characters');
      return;
    }
    setExportingEnc(true);
    try {
      const res = await authFetch('/api/v1/security/export-encrypted', {
        method: 'POST',
        body: JSON.stringify({ passphrase: backupPassphrase }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        toast.error(j.error || 'Encrypted export failed');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `careeros-encrypted-backup-${getLocalIsoDate()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupPassphrase('');
      toast.success('Encrypted AES-256-GCM backup downloaded');
    } finally {
      setExportingEnc(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      <SurfaceCard className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62]" />
              Account Privacy & Security
            </h2>
            <p className="mt-1 text-sm text-[#5A665C] dark:text-[#98A39A]">
              Strict account isolation, optional authenticator-app 2FA, active device control, auto-expiration, and encrypted backups.
            </p>
          </div>
          {data?.settings && (
            <span
              className={`text-xs font-semibold px-3 py-1 rounded-lg ${
                data.settings.twoFactorEnabled
                  ? 'bg-[#B9FF62]/15 text-[#2F5700] dark:text-[#B9FF62]'
                  : 'bg-[#FF7A3D]/15 text-[#A83C09] dark:text-[#FF9D70]'
              }`}
            >
              {data.settings.twoFactorEnabled ? '2FA Active' : '2FA Optional · Off'}
            </span>
          )}
        </div>

        {/* Two-Factor Authentication */}
        <div className="pt-4 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                Two-Factor Authentication (TOTP Authenticator)
              </h3>
              <p className="text-xs text-[#647066] dark:text-[#8E9890] mt-0.5">
                Works with Google Authenticator, Authy, 1Password, or Bitwarden. Secrets are encrypted at rest.
              </p>
            </div>
            {!data?.settings?.twoFactorEnabled && !setupSecret && (
              <SecondaryButton onClick={startTwoFactorSetup} className="text-sm">
                Enable 2FA
              </SecondaryButton>
            )}
          </div>

          {data && !data.encryptionKeyConfigured && (
            <p className="text-xs text-[#A83C09] dark:text-[#FF9D70]">
              Set <span className="font-mono">SECURITY_ENCRYPTION_KEY</span> in your server environment so 2FA secrets persist across server restarts.
            </p>
          )}

          {setupSecret && (
            <form onSubmit={verifyEnable2FA} className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-4 space-y-3">
              <p className="text-sm">
                Add this setup key to your authenticator app, then enter the 6-digit code shown:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="px-3 py-2 rounded-lg bg-white dark:bg-[#161A17] border border-[#DCE1DB] dark:border-[#2B332C] font-mono text-sm select-all">
                  {setupSecret}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(setupSecret);
                    setCopiedSecret(true);
                    setTimeout(() => setCopiedSecret(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE1DB] dark:border-[#2B332C] text-xs font-semibold cursor-pointer"
                >
                  {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSecret ? 'Copied' : 'Copy Key'}
                </button>
              </div>
              {setupUri && (
                <p className="text-xs text-[#647066] dark:text-[#8E9890] break-all font-mono">
                  {setupUri}
                </p>
              )}
              <div className="flex flex-wrap items-end gap-3">
                <Field label="6-Digit Authenticator Code">
                  <input
                    className={`${inputClass} w-44 font-mono`}
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    required
                  />
                </Field>
                <PrimaryButton type="submit">Verify & Activate</PrimaryButton>
                <SecondaryButton type="button" onClick={() => setSetupSecret('')}>Cancel</SecondaryButton>
              </div>
            </form>
          )}

          {recoveryCodes && recoveryCodes.length > 0 && (
            <div className="rounded-xl bg-[#B9FF62]/10 border border-[#B9FF62]/40 p-4 space-y-2">
              <div className="text-sm font-semibold text-[#2F5700] dark:text-[#B9FF62]">
                Save these single-use recovery codes now (shown once):
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-sm">
                {recoveryCodes.map((c) => (
                  <div key={c} className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0E110F] border border-[#DCE1DB] dark:border-[#2B332C] text-center">
                    {c}
                  </div>
                ))}
              </div>
            </div>
          )}

          {data?.settings?.twoFactorEnabled && (
            <form onSubmit={disable2FA} className="flex flex-wrap items-end gap-3 pt-1">
              <Field label={`Disable 2FA (${data?.settings?.remainingRecoveryCodes ?? 0} recovery codes left)`}>
                <input
                  className={`${inputClass} w-52 font-mono`}
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  placeholder="6-digit or recovery code"
                  required
                />
              </Field>
              <DangerButton type="submit">Disable 2FA</DangerButton>
            </form>
          )}
        </div>

        {/* Auto Session Expiration */}
        <div className="pt-4 border-t border-[#EAEEE9] dark:border-[#202621] flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              Automatic Session Expiration
            </h3>
            <p className="text-xs text-[#647066] dark:text-[#8E9890] mt-0.5">
              Inactive device sessions automatically expire and require signing in again.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={timeoutMins}
              onChange={(e) => setTimeoutMins(e.target.value)}
              className={`${inputClass} w-40`}
            >
              <option value="15">15 minutes</option>
              <option value="30">30 minutes</option>
              <option value="60">1 hour</option>
              <option value="180">3 hours</option>
              <option value="480">8 hours</option>
              <option value="1440">24 hours</option>
            </select>
            <SecondaryButton onClick={saveTimeout}>Save</SecondaryButton>
          </div>
        </div>

        {/* Active Devices & Sessions */}
        <div className="pt-4 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Active Devices & Sessions</h3>
              <p className="text-xs text-[#647066] dark:text-[#8E9890]">
                Sign out individual devices or revoke all tokens across every browser and phone.
              </p>
            </div>
            <DangerButton onClick={() => setConfirmRevokeAll(true)} className="text-xs">
              <LogOut className="w-3.5 h-3.5" /> Sign Out All Devices
            </DangerButton>
          </div>

          {loading && !data ? (
            <p className="text-sm text-[#6E7A70]">Loading sessions…</p>
          ) : (data?.sessions || []).length === 0 ? (
            <p className="text-sm text-[#6E7A70]">No active session records yet.</p>
          ) : (
            <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
              {(data?.sessions || []).map((s) => {
                const isMobile = /android|ios/i.test(s.browserOrOs);
                return (
                  <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#F4F6F3] dark:bg-[#191F1B] flex items-center justify-center shrink-0">
                        {isMobile ? (
                          <Smartphone className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                        ) : (
                          <Laptop className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium flex flex-wrap items-center gap-2">
                          <span className="truncate">{s.deviceLabel}</span>
                          {s.isCurrent && (
                            <span className="text-xs font-semibold text-[#3B6B00] dark:text-[#B9FF62]">
                              This device
                            </span>
                          )}
                          {s.isRevoked && (
                            <span className="text-xs font-semibold text-red-500">Revoked</span>
                          )}
                          {!s.isRevoked && s.isExpired && (
                            <span className="text-xs font-semibold text-[#A83C09] dark:text-[#FF9D70]">Expired</span>
                          )}
                        </div>
                        <div className="text-xs text-[#647066] dark:text-[#8E9890]">
                          Last active {formatShortDate(s.lastActiveAt)}
                          {s.ipMasked ? ` · IP ${s.ipMasked}` : ''}
                        </div>
                      </div>
                    </div>
                    {!s.isRevoked && !s.isCurrent && (
                      <SecondaryButton onClick={() => revokeSession(s.id)} className="min-h-[44px] text-xs">
                        Revoke
                      </SecondaryButton>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Encrypted Backup Export */}
        <div className="pt-4 border-t border-[#EAEEE9] dark:border-[#202621] space-y-3">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Download className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              Encrypted Backup (AES-256-GCM)
            </h3>
            <p className="text-xs text-[#647066] dark:text-[#8E9890] mt-0.5">
              Downloads your full CareerOS dataset encrypted with your passphrase (PBKDF2-SHA256). CareerOS never stores this passphrase.
            </p>
          </div>
          <form onSubmit={exportEncryptedBackup} className="flex flex-wrap items-end gap-3">
            <Field label="Backup Passphrase (min 10 chars)">
              <input
                type="password"
                className={`${inputClass} w-64`}
                value={backupPassphrase}
                onChange={(e) => setBackupPassphrase(e.target.value)}
                placeholder="Choose a strong passphrase"
                minLength={10}
                required
              />
            </Field>
            <SecondaryButton type="submit" disabled={exportingEnc}>
              <Download className="w-4 h-4" />
              {exportingEnc ? 'Encrypting…' : 'Export Encrypted Backup'}
            </SecondaryButton>
          </form>
        </div>
      </SurfaceCard>

      <ConfirmModal
        open={confirmRevokeAll}
        title="Sign Out From All Devices?"
        message="This revokes every active CareerOS session and refreshes your account tokens immediately across all browsers and phones. You will need to sign in again."
        confirmLabel="Revoke All & Sign Out"
        onConfirm={revokeAllSessions}
        onClose={() => setConfirmRevokeAll(false)}
      />
    </div>
  );
}
