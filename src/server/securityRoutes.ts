import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  accountabilityReports,
  achievements,
  activities,
  applications,
  careerGoals,
  communicationSessions,
  contacts,
  dailyReviews,
  education,
  evidenceItems,
  goalConcepts,
  goalDailyLogs,
  goalDailyPlans,
  goalMilestones,
  goalRoadmapStages,
  hourlyCheckIns,
  hourlyTimeEntries,
  knowledgeItems,
  learningRecords,
  learningSessions,
  mobileUsageRecords,
  mobileUsageSettings,
  opportunities,
  outreachRecords,
  profiles,
  projectMilestones,
  projects,
  projectUpdates,
  resumeVersions,
  skillAssessments,
  skills,
  uploadedFiles,
  userSecuritySettings,
  userSessions,
} from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { recordAudit } from './audit.ts';

export const securityRouter = Router();

// Server-only AES-256-GCM key derived from env var or ephemeral in-memory random fallback.
const FALLBACK_SECRET = crypto.randomBytes(32);
if (
  process.env.NODE_ENV === 'production' &&
  (process.env.SECURITY_ENCRYPTION_KEY || '').trim().length < 16
) {
  console.warn(
    '[CareerOS Security] SECURITY_ENCRYPTION_KEY is missing or shorter than 16 characters in production. Using an ephemeral key — saved 2FA/GitHub secrets will not survive server restarts.',
  );
}
function getServerEncryptionKey(): Buffer {
  const raw = (process.env.SECURITY_ENCRYPTION_KEY || '').trim();
  if (raw.length >= 16) {
    return crypto.createHash('sha256').update(raw).digest();
  }
  return FALLBACK_SECRET;
}

// Per-user TOTP brute-force lockout (5 failed attempts -> 10 minute cooldown)
const MAX_2FA_ATTEMPTS = 5;
const LOCKOUT_2FA_MS = 10 * 60 * 1000;
const twoFactorAttempts = new Map<string, { count: number; lockedUntil: number }>();

function check2faLockout(userId: string): number {
  const entry = twoFactorAttempts.get(userId);
  if (!entry) return 0;
  if (Date.now() >= entry.lockedUntil) {
    if (entry.lockedUntil > 0) twoFactorAttempts.delete(userId);
    return 0;
  }
  return Math.ceil((entry.lockedUntil - Date.now()) / 1000);
}

function record2faFailure(userId: string): void {
  const prev = twoFactorAttempts.get(userId) || { count: 0, lockedUntil: 0 };
  const nextCount = prev.count + 1;
  twoFactorAttempts.set(userId, {
    count: nextCount,
    lockedUntil: nextCount >= MAX_2FA_ATTEMPTS ? Date.now() + LOCKOUT_2FA_MS : 0,
  });
}

function clear2faFailures(userId: string): void {
  twoFactorAttempts.delete(userId);
}

export function encryptSecret(plaintext: string): string {
  const key = getServerEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(payload: string): string | null {
  try {
    const parts = payload.split(':');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const key = getServerEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const dec = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}

export function hashOpaqueToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// ── RFC 6238 TOTP (zero external deps, timing-safe comparison) ───────────────
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(numBytes = 20): string {
  const bytes = crypto.randomBytes(numBytes);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secretBase32: string, timestampMs = Date.now(), stepSeconds = 30): string {
  const key = decodeBase32(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, code: string, timestampMs = Date.now()): boolean {
  const clean = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  const inputBuf = Buffer.from(clean, 'utf8');
  for (let drift = -1; drift <= 1; drift++) {
    const expected = generateTotpCode(secretBase32, timestampMs + drift * 30_000);
    const expBuf = Buffer.from(expected, 'utf8');
    if (expBuf.length === inputBuf.length && crypto.timingSafeEqual(inputBuf, expBuf)) {
      return true;
    }
  }
  return false;
}

function generateRecoveryCodes(): { plain: string[]; hashed: string[] } {
  const plain: string[] = [];
  const hashed: string[] = [];
  for (let i = 0; i < 8; i++) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
    plain.push(formatted);
    hashed.push(hashOpaqueToken(formatted));
  }
  return { plain, hashed };
}

export function encryptBackupPayload(dataJson: string, passphrase: string): {
  format: 'careeros-encrypted-backup-v1';
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  authTagBase64: string;
  ciphertextBase64: string;
} {
  const iterations = 210_000;
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(passphrase, salt, iterations, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(dataJson, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    format: 'careeros-encrypted-backup-v1',
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltBase64: salt.toString('base64'),
    ivBase64: iv.toString('base64'),
    authTagBase64: tag.toString('base64'),
    ciphertextBase64: enc.toString('base64'),
  };
}

function maskIp(ipRaw: string): string {
  const ip = ipRaw.split(',')[0].trim();
  if (!ip) return '';
  if (ip.includes('.')) {
    const parts = ip.split('.');
    return parts.length === 4 ? `${parts[0]}.${parts[1]}.*.*` : '';
  }
  if (ip.includes(':')) {
    const parts = ip.split(':');
    return `${parts.slice(0, 2).join(':')}:*`;
  }
  return '';
}

function parseBrowserLabel(ua: string): { deviceLabel: string; browserOrOs: string } {
  const isAndroid = /Android/i.test(ua);
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isMac = /Macintosh|Mac OS/i.test(ua);
  const isWin = /Windows/i.test(ua);
  const isLinux = /Linux/i.test(ua) && !isAndroid;
  const os = isAndroid ? 'Android' : isIos ? 'iOS' : isMac ? 'macOS' : isWin ? 'Windows' : isLinux ? 'Linux' : 'Unknown OS';
  const browser = /Edg/i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
      ? 'Chrome'
      : /Firefox/i.test(ua)
        ? 'Firefox'
        : /Safari/i.test(ua)
          ? 'Safari'
          : 'Browser';
  return {
    deviceLabel: isAndroid && /wv\)/i.test(ua) ? 'CareerOS Android App' : `${browser} on ${os}`,
    browserOrOs: `${browser} · ${os}`,
  };
}

function handleError(res: Response, err: unknown, msg: string) {
  console.error(msg, err);
  res.status(500).json({ error: msg });
}

// ── GET /api/v1/security/overview ────────────────────────────────────────────
securityRouter.get('/security/overview', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [settingsRows, sessionRows] = await Promise.all([
      db
        .select()
        .from(userSecuritySettings)
        .where(eq(userSecuritySettings.userId, userId))
        .limit(1),
      db
        .select({
          id: userSessions.id,
          deviceLabel: userSessions.deviceLabel,
          browserOrOs: userSessions.browserOrOs,
          ipMasked: userSessions.ipMasked,
          isRevoked: userSessions.isRevoked,
          revokedAt: userSessions.revokedAt,
          lastActiveAt: userSessions.lastActiveAt,
          expiresAt: userSessions.expiresAt,
          createdAt: userSessions.createdAt,
        })
        .from(userSessions)
        .where(eq(userSessions.userId, userId))
        .orderBy(desc(userSessions.lastActiveAt))
        .limit(25),
    ]);

    const s = settingsRows[0];
    const remainingRecoveryCodes = Array.isArray(s?.recoveryCodesHashJson)
      ? (s.recoveryCodesHashJson as string[]).length
      : 0;
    const now = Date.now();
    const currentKeyHeader = typeof req.headers['x-careeros-session'] === 'string' ? req.headers['x-careeros-session'].trim() : '';
    const currentHash = currentKeyHeader ? hashOpaqueToken(currentKeyHeader) : '';
    let currentSessionId: string | null = null;
    if (currentHash) {
      const [match] = await db
        .select({ id: userSessions.id })
        .from(userSessions)
        .where(and(eq(userSessions.userId, userId), eq(userSessions.sessionKeyHash, currentHash)))
        .limit(1);
      currentSessionId = match?.id || null;
    }

    res.json({
      settings: {
        idleTimeoutMinutes: s?.idleTimeoutMinutes ?? 60,
        twoFactorEnabled: Boolean(s?.twoFactorEnabled),
        requireMfaForSensitive: Boolean(s?.requireMfaForSensitive),
        remainingRecoveryCodes,
        last2faVerifiedAt: s?.last2faVerifiedAt ? s.last2faVerifiedAt.toISOString() : null,
      },
      sessions: sessionRows.map((row) => ({
        ...row,
        isCurrent: currentSessionId === row.id,
        isExpired: row.expiresAt.getTime() < now,
        lastActiveAt: row.lastActiveAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      })),
      authProvider: req.user?.firebase?.sign_in_provider || 'firebase',
      emailVerified: Boolean(req.user?.email_verified),
      encryptionKeyConfigured: Boolean((process.env.SECURITY_ENCRYPTION_KEY || '').trim().length >= 16),
    });
  } catch (err) {
    handleError(res, err, 'Failed to load security settings.');
  }
});

// ── PATCH /api/v1/security/settings ──────────────────────────────────────────
const settingsSchema = z.object({
  idleTimeoutMinutes: z.number().int().min(5).max(1440).optional(),
  requireMfaForSensitive: z.boolean().optional(),
});

securityRouter.patch('/security/settings', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid security setting.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(userSecuritySettings)
      .where(eq(userSecuritySettings.userId, userId))
      .limit(1);

    const idleTimeoutMinutes = parsed.data.idleTimeoutMinutes ?? existing?.idleTimeoutMinutes ?? 60;
    const requireMfaForSensitive = parsed.data.requireMfaForSensitive ?? existing?.requireMfaForSensitive ?? false;

    await db
      .insert(userSecuritySettings)
      .values({
        userId,
        idleTimeoutMinutes,
        requireMfaForSensitive,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSecuritySettings.userId,
        set: {
          idleTimeoutMinutes,
          requireMfaForSensitive,
          updatedAt: new Date(),
        },
      });

    await recordAudit(userId, 'UPDATE', 'security_settings', userId, {
      idleTimeoutMinutes,
      requireMfaForSensitive,
    });
    res.json({ ok: true, idleTimeoutMinutes, requireMfaForSensitive });
  } catch (err) {
    handleError(res, err, 'Failed to update security settings.');
  }
});

// ── POST /api/v1/security/sessions/heartbeat ─────────────────────────────────
securityRouter.post('/security/sessions/heartbeat', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const rawKey =
      typeof req.body?.sessionKey === 'string' && req.body.sessionKey.trim().length >= 16
        ? req.body.sessionKey.trim().slice(0, 128)
        : '';
    if (!rawKey) {
      res.status(400).json({ error: 'Valid sessionKey is required.' });
      return;
    }

    const hash = hashOpaqueToken(rawKey);
    const [settings] = await db
      .select({ idleTimeoutMinutes: userSecuritySettings.idleTimeoutMinutes })
      .from(userSecuritySettings)
      .where(eq(userSecuritySettings.userId, userId))
      .limit(1);
    const timeoutMinutes = settings?.idleTimeoutMinutes ?? 60;
    const now = new Date();
    const nextExpiresAt = new Date(now.getTime() + timeoutMinutes * 60_000);

    const [existing] = await db
      .select()
      .from(userSessions)
      .where(and(eq(userSessions.userId, userId), eq(userSessions.sessionKeyHash, hash)))
      .limit(1);

    if (existing) {
      if (existing.isRevoked) {
        res.status(401).json({ revoked: true, error: 'This device session has been revoked.' });
        return;
      }
      if (existing.expiresAt.getTime() + 6 * 60_000 < now.getTime()) {
        res.status(401).json({ expired: true, error: 'Session expired due to inactivity.' });
        return;
      }
      await db
        .update(userSessions)
        .set({ lastActiveAt: now, expiresAt: nextExpiresAt })
        .where(and(eq(userSessions.id, existing.id), eq(userSessions.userId, userId)));
      res.json({ ok: true, sessionId: existing.id, expiresAt: nextExpiresAt.toISOString(), idleTimeoutMinutes: timeoutMinutes });
      return;
    }

    const ua = String(req.headers['user-agent'] || '');
    const { deviceLabel, browserOrOs } = parseBrowserLabel(ua);
    const customLabel = typeof req.body?.deviceLabel === 'string' && req.body.deviceLabel.trim()
      ? req.body.deviceLabel.trim().slice(0, 80)
      : deviceLabel;
    const ipMasked = maskIp(String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || ''));

    const [created] = await db
      .insert(userSessions)
      .values({
        userId,
        sessionKeyHash: hash,
        deviceLabel: customLabel,
        browserOrOs,
        ipMasked,
        lastActiveAt: now,
        expiresAt: nextExpiresAt,
      })
      .returning({ id: userSessions.id, expiresAt: userSessions.expiresAt });

    res.status(201).json({
      ok: true,
      sessionId: created.id,
      expiresAt: created.expiresAt.toISOString(),
      idleTimeoutMinutes: timeoutMinutes,
    });
  } catch (err) {
    handleError(res, err, 'Failed to register device session.');
  }
});

// ── DELETE /api/v1/security/sessions/:id ─────────────────────────────────────
securityRouter.delete('/security/sessions/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = String(req.params.id || '');
    if (!z.string().uuid().safeParse(id).success) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const [updated] = await db
      .update(userSessions)
      .set({ isRevoked: true, revokedAt: new Date() })
      .where(and(eq(userSessions.id, id), eq(userSessions.userId, userId)))
      .returning({ id: userSessions.id });
    if (!updated) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    await recordAudit(userId, 'REVOKE_SESSION', 'user_session', id, {});
    res.json({ ok: true, revokedId: id });
  } catch (err) {
    handleError(res, err, 'Failed to revoke session.');
  }
});

// ── POST /api/v1/security/sessions/revoke-all ────────────────────────────────
securityRouter.post('/security/sessions/revoke-all', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const now = new Date();
    await db
      .update(userSessions)
      .set({ isRevoked: true, revokedAt: now })
      .where(eq(userSessions.userId, userId));

    // Also revoke Firebase refresh tokens so tokens cannot be reused across devices
    if (req.user?.uid) {
      try {
        await adminAuth.revokeRefreshTokens(req.user.uid);
      } catch (e) {
        console.warn('Could not revoke Firebase refresh tokens:', e);
      }
    }

    await recordAudit(userId, 'REVOKE_ALL_SESSIONS', 'user_session', userId, {});
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err, 'Failed to sign out all devices.');
  }
});

// ── POST /api/v1/security/2fa/setup ──────────────────────────────────────────
securityRouter.post('/security/2fa/setup', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const secret = generateBase32Secret(20);
    const enc = encryptSecret(secret);
    const accountLabel = encodeURIComponent(req.user?.email || 'careeros-user');
    const otpauthUri = `otpauth://totp/CareerOS:${accountLabel}?secret=${secret}&issuer=CareerOS&algorithm=SHA1&digits=6&period=30`;

    await db
      .insert(userSecuritySettings)
      .values({
        userId,
        totpPendingSecretEnc: enc,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSecuritySettings.userId,
        set: {
          totpPendingSecretEnc: enc,
          updatedAt: new Date(),
        },
      });

    res.json({ secret, otpauthUri });
  } catch (err) {
    handleError(res, err, 'Failed to initialize two-factor setup.');
  }
});

// ── POST /api/v1/security/2fa/verify-enable ──────────────────────────────────
securityRouter.post('/security/2fa/verify-enable', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const [settings] = await db
      .select()
      .from(userSecuritySettings)
      .where(eq(userSecuritySettings.userId, userId))
      .limit(1);

    if (!settings?.totpPendingSecretEnc) {
      res.status(400).json({ error: 'Start 2FA setup first before verifying a code.' });
      return;
    }
    const secret = decryptSecret(settings.totpPendingSecretEnc);
    if (!secret) {
      res.status(400).json({ error: 'Pending 2FA secret expired. Restart setup.' });
      return;
    }
    if (!verifyTotpCode(secret, code)) {
      res.status(400).json({ error: 'Invalid 6-digit code. Check your authenticator app time and try again.' });
      return;
    }

    const { plain, hashed } = generateRecoveryCodes();
    await db
      .update(userSecuritySettings)
      .set({
        twoFactorEnabled: true,
        totpSecretEnc: settings.totpPendingSecretEnc,
        totpPendingSecretEnc: '',
        recoveryCodesHashJson: hashed,
        last2faVerifiedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(userSecuritySettings.userId, userId));

    await recordAudit(userId, 'ENABLE_2FA', 'security_settings', userId, {});
    res.json({ ok: true, recoveryCodes: plain });
  } catch (err) {
    handleError(res, err, 'Failed to enable two-factor authentication.');
  }
});

// ── POST /api/v1/security/2fa/disable ────────────────────────────────────────
securityRouter.post('/security/2fa/disable', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const lockedSec = check2faLockout(userId);
    if (lockedSec > 0) {
      res.status(429).json({ error: `Too many failed 2FA attempts. Try again in ${lockedSec}s.` });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const [settings] = await db
      .select()
      .from(userSecuritySettings)
      .where(eq(userSecuritySettings.userId, userId))
      .limit(1);

    if (!settings?.twoFactorEnabled) {
      res.json({ ok: true });
      return;
    }

    const secret = decryptSecret(settings.totpSecretEnc);
    const validTotp = secret ? verifyTotpCode(secret, code) : false;
    const recoveryHashes = Array.isArray(settings.recoveryCodesHashJson)
      ? (settings.recoveryCodesHashJson as string[])
      : [];
    const codeHash = hashOpaqueToken(code.toUpperCase());
    const validRecovery = recoveryHashes.includes(codeHash);

    if (!validTotp && !validRecovery) {
      record2faFailure(userId);
      res.status(400).json({ error: 'Enter a valid 6-digit authenticator code or unused recovery code.' });
      return;
    }

    clear2faFailures(userId);
    await db
      .update(userSecuritySettings)
      .set({
        twoFactorEnabled: false,
        totpSecretEnc: '',
        totpPendingSecretEnc: '',
        recoveryCodesHashJson: [],
        requireMfaForSensitive: false,
        updatedAt: new Date(),
      })
      .where(eq(userSecuritySettings.userId, userId));

    await recordAudit(userId, 'DISABLE_2FA', 'security_settings', userId, {
      method: validTotp ? 'totp' : 'recovery_code_consumed',
    });
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err, 'Failed to disable two-factor authentication.');
  }
});

// ── POST /api/v1/security/2fa/verify ─────────────────────────────────────────
securityRouter.post('/security/2fa/verify', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const lockedSec = check2faLockout(userId);
    if (lockedSec > 0) {
      res.status(429).json({ error: `Too many failed 2FA attempts. Try again in ${lockedSec}s.` });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const [settings] = await db
      .select()
      .from(userSecuritySettings)
      .where(eq(userSecuritySettings.userId, userId))
      .limit(1);

    if (!settings?.twoFactorEnabled) {
      res.json({ verified: true });
      return;
    }

    const secret = decryptSecret(settings.totpSecretEnc);
    if (secret && verifyTotpCode(secret, code)) {
      clear2faFailures(userId);
      await db
        .update(userSecuritySettings)
        .set({ last2faVerifiedAt: new Date(), updatedAt: new Date() })
        .where(eq(userSecuritySettings.userId, userId));
      res.json({ verified: true, method: 'totp' });
      return;
    }

    const recoveryHashes = Array.isArray(settings.recoveryCodesHashJson)
      ? (settings.recoveryCodesHashJson as string[])
      : [];
    const codeHash = hashOpaqueToken(code.toUpperCase());
    if (recoveryHashes.includes(codeHash)) {
      clear2faFailures(userId);
      const remaining = recoveryHashes.filter((h) => h !== codeHash);
      await db
        .update(userSecuritySettings)
        .set({
          recoveryCodesHashJson: remaining,
          last2faVerifiedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(userSecuritySettings.userId, userId));
      await recordAudit(userId, 'USE_RECOVERY_CODE', 'security_settings', userId, {
        remainingCount: remaining.length,
      });
      res.json({ verified: true, method: 'recovery', remainingRecoveryCodes: remaining.length });
      return;
    }

    record2faFailure(userId);
    res.status(401).json({ verified: false, error: 'Invalid verification code.' });
  } catch (err) {
    handleError(res, err, 'Failed to verify code.');
  }
});

// ── POST /api/v1/security/export-encrypted ───────────────────────────────────
securityRouter.post('/security/export-encrypted', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const passphrase = typeof req.body?.passphrase === 'string' ? req.body.passphrase : '';
    if (passphrase.length < 10) {
      res.status(400).json({ error: 'Use a backup passphrase of at least 10 characters.' });
      return;
    }

    const [secRow] = await db
      .select({
        twoFactorEnabled: userSecuritySettings.twoFactorEnabled,
        requireMfaForSensitive: userSecuritySettings.requireMfaForSensitive,
        last2faVerifiedAt: userSecuritySettings.last2faVerifiedAt,
      })
      .from(userSecuritySettings)
      .where(eq(userSecuritySettings.userId, userId))
      .limit(1);
    if (secRow?.twoFactorEnabled && secRow.requireMfaForSensitive) {
      const lastVerifiedMs = secRow.last2faVerifiedAt ? secRow.last2faVerifiedAt.getTime() : 0;
      if (Date.now() - lastVerifiedMs > 15 * 60 * 1000) {
        res.status(403).json({
          mfaRequired: true,
          error: 'Verify your 2FA code first before exporting an encrypted backup.',
        });
        return;
      }
    }

    const [
      prof,
      edu,
      goalsRows,
      goalMilestoneRows,
      stageRows,
      conceptRows,
      dailyLogRows,
      dailyPlanRows,
      timeRows,
      mobileRows,
      mobilePrefRows,
      skillRows,
      skillAssessRows,
      learnRows,
      learnSessRows,
      projRows,
      projMileRows,
      projUpdRows,
      actRows,
      achRows,
      oppRows,
      appRows,
      commRows,
      contactRows,
      outreachRows,
      knowledgeRows,
      resumeRows,
      evidenceRows,
      checkInRows,
      reviewRows,
      accReportRows,
      filesMetaRows,
    ] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.userId, userId)),
      db.select().from(education).where(eq(education.userId, userId)),
      db.select().from(careerGoals).where(eq(careerGoals.userId, userId)),
      db.select().from(goalMilestones).where(eq(goalMilestones.userId, userId)),
      db.select().from(goalRoadmapStages).where(eq(goalRoadmapStages.userId, userId)),
      db.select().from(goalConcepts).where(eq(goalConcepts.userId, userId)),
      db.select().from(goalDailyLogs).where(eq(goalDailyLogs.userId, userId)),
      db.select().from(goalDailyPlans).where(eq(goalDailyPlans.userId, userId)),
      db.select().from(hourlyTimeEntries).where(eq(hourlyTimeEntries.userId, userId)),
      db.select().from(mobileUsageRecords).where(eq(mobileUsageRecords.userId, userId)),
      db.select().from(mobileUsageSettings).where(eq(mobileUsageSettings.userId, userId)),
      db.select().from(skills).where(eq(skills.userId, userId)),
      db.select().from(skillAssessments).where(eq(skillAssessments.userId, userId)),
      db.select().from(learningRecords).where(eq(learningRecords.userId, userId)),
      db.select().from(learningSessions).where(eq(learningSessions.userId, userId)),
      db.select().from(projects).where(eq(projects.userId, userId)),
      db.select().from(projectMilestones).where(eq(projectMilestones.userId, userId)),
      db.select().from(projectUpdates).where(eq(projectUpdates.userId, userId)),
      db.select().from(activities).where(eq(activities.userId, userId)),
      db.select().from(achievements).where(eq(achievements.userId, userId)),
      db.select().from(opportunities).where(eq(opportunities.userId, userId)),
      db.select().from(applications).where(eq(applications.userId, userId)),
      db.select().from(communicationSessions).where(eq(communicationSessions.userId, userId)),
      db.select().from(contacts).where(eq(contacts.userId, userId)),
      db.select().from(outreachRecords).where(eq(outreachRecords.userId, userId)),
      db.select().from(knowledgeItems).where(eq(knowledgeItems.userId, userId)),
      db.select().from(resumeVersions).where(eq(resumeVersions.userId, userId)),
      db.select().from(evidenceItems).where(eq(evidenceItems.userId, userId)),
      db.select().from(hourlyCheckIns).where(eq(hourlyCheckIns.userId, userId)),
      db.select().from(dailyReviews).where(eq(dailyReviews.userId, userId)),
      db.select().from(accountabilityReports).where(eq(accountabilityReports.userId, userId)),
      db
        .select({
          id: uploadedFiles.id,
          entityType: uploadedFiles.entityType,
          entityId: uploadedFiles.entityId,
          fileName: uploadedFiles.fileName,
          mimeType: uploadedFiles.mimeType,
          sizeBytes: uploadedFiles.sizeBytes,
          createdAt: uploadedFiles.createdAt,
        })
        .from(uploadedFiles)
        .where(eq(uploadedFiles.userId, userId)),
    ]);

    const dataset = {
      schemaVersion: '3.0',
      exportedAt: new Date().toISOString(),
      accountEmail: req.user?.email || '',
      profile: prof[0] || null,
      education: edu,
      goals: goalsRows,
      goalMilestones: goalMilestoneRows,
      goalStages: stageRows,
      goalConcepts: conceptRows,
      goalDailyLogs: dailyLogRows,
      goalDailyPlans: dailyPlanRows,
      hourlyTimeEntries: timeRows,
      mobileUsageRecords: mobileRows,
      mobileUsageSettings: mobilePrefRows[0] || null,
      skills: skillRows,
      skillAssessments: skillAssessRows,
      learningRecords: learnRows,
      learningSessions: learnSessRows,
      projects: projRows,
      projectMilestones: projMileRows,
      projectUpdates: projUpdRows,
      activities: actRows,
      achievements: achRows,
      opportunities: oppRows,
      applications: appRows,
      communicationSessions: commRows,
      contacts: contactRows,
      outreachRecords: outreachRows,
      knowledgeItems: knowledgeRows,
      resumeVersions: resumeRows,
      evidenceItems: evidenceRows,
      hourlyCheckIns: checkInRows,
      dailyReviews: reviewRows,
      accountabilityReports: accReportRows,
      uploadedFilesMetadata: filesMetaRows,
    };

    const envelope = encryptBackupPayload(JSON.stringify(dataset), passphrase);
    await recordAudit(userId, 'EXPORT_ENCRYPTED_BACKUP', 'backup', userId, {
      recordCount:
        goalsRows.length + conceptRows.length + timeRows.length + mobileRows.length + actRows.length,
    });

    res.setHeader('Content-Type', 'application/json');
    const istToday = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="careeros-encrypted-backup-${istToday}.json"`,
    );
    res.send(JSON.stringify(envelope, null, 2));
  } catch (err) {
    handleError(res, err, 'Failed to generate encrypted backup.');
  }
});
