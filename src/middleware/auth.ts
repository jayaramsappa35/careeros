import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users, profiles, userSessions } from '../db/schema.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUserId?: string;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authorization token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authorization token.' });
    return;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
    return;
  }

  try {
    const email = decoded.email ?? '';
    const [userRow] = await db
      .insert(users)
      .values({ uid: decoded.uid, email })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning({ id: users.id });

    await db
      .insert(profiles)
      .values({
        userId: userRow.id,
        fullName: decoded.name ?? '',
      })
      .onConflictDoNothing({ target: profiles.userId });

    const rawSessionHeader = req.headers['x-careeros-session'];
    const sessionKey = typeof rawSessionHeader === 'string' ? rawSessionHeader.trim() : '';
    if (sessionKey.length >= 16) {
      const sessionKeyHash = crypto.createHash('sha256').update(sessionKey).digest('hex');
      const [sessionRow] = await db
        .select({ isRevoked: userSessions.isRevoked })
        .from(userSessions)
        .where(
          and(
            eq(userSessions.userId, userRow.id),
            eq(userSessions.sessionKeyHash, sessionKeyHash),
          ),
        )
        .limit(1);

      if (sessionRow?.isRevoked) {
        res.status(401).json({
          revoked: true,
          error: 'This device session has been revoked.',
        });
        return;
      }
    }

    req.user = decoded;
    req.dbUserId = userRow.id;
    next();
  } catch (error) {
    console.error('Failed to sync authenticated user record:', error);
    res.status(500).json({ error: 'Database unavailable. Please try again later.' });
  }
};
